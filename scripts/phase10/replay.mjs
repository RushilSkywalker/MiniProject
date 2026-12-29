// A regression check, never a new translation score. Reuses saved generations.
// No API key or connection to the OpenAI service is needed.
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { loadConfig } from "../../backend/src/config.ts";
import { loadSchema } from "../../backend/src/services/schema.ts";
import { runWorkflow } from "../../backend/src/services/workflow.ts";
import { embeddedCatalog } from "../../backend/src/services/embedded.ts";
import {
  createDriver,
  requireReadOnlyAccess,
  neo4jDatabase,
} from "../../backend/src/services/neo4j.ts";
import { buildCatalog } from "../../frontend/catalog-build.ts";
import { matchProducts } from "../../frontend/src/catalog.ts";
import { outcome } from "../phase6/paired.ts";
const backend = process.argv[2];
assert(["local", "embedded"].includes(backend), "Use local or embedded");
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const cases = json("evaluation/questions.json");
const baseline = json("docs/phase10/first-pass.json");
const retest = json("docs/phase10/retest.json");
for (const run of [baseline, retest]) {
  for (const f of [
    "evaluation/questions.json",
    "dataset/dataset.json",
    "backend/config/live-schema.json",
    "scripts/phase6/paired.ts",
  ]) {
    assert.equal(
      run.conditions.hashes[f],
      createHash("sha256").update(readFileSync(f)).digest("hex"),
      f,
    );
  }
}
assert.deepEqual(
  retest.records.map((r) => r.id),
  baseline.records.filter((r) => r.score !== "match").map((r) => r.id),
);
const selected = new Map(
  [...baseline.records, ...retest.records].map((r) => [r.id, r]),
);
assert.equal(selected.size, 100);
const settings = loadConfig({
  ...(backend === "local" ? process.env : {}),
  APP_MODE: "live",
});
const schema = loadSchema(settings);
assert.equal(schema.profile, "catalog");
const listings = buildCatalog();
let driver, instance;
try {
  let db;
  if (backend === "local") {
    assert(/^bolt:\/\/127\.0\.0\.1:\d+$/.test(settings.NEO4J_URI));
    driver = createDriver(settings);
    await requireReadOnlyAccess(driver, settings);
    db = neo4jDatabase(driver, settings);
  } else {
    instance = embeddedCatalog(10000);
    db = await instance.connect();
  }
  const replies = [];
  let reads = 0,
    cards = 0;
  async function run(row) {
    return runWorkflow(
      row.question,
      schema,
      { generator: { generate: async () => row.generation }, database: db },
      "live",
      100,
    );
  }
  for (const { id, question, expected } of cases) {
    const row = selected.get(id);
    assert.equal(row.question, question);
    const response = await run(row);
    const graded = outcome(expected, response);
    assert.equal(response.review, undefined);
    assert.equal(graded.score, "match", id + " " + graded.score);
    assert.deepEqual(response.generation, row.generation, id);
    if (response.result) {
      reads++;
      assert.deepEqual(
        JSON.parse(JSON.stringify(response.candidate)),
        row.candidate,
        id,
      );
      if (expected.kind === "products" && expected.rows.length) {
        const products = matchProducts(response.result, listings, false);
        assert.deepEqual(
          products?.map((p) => p.id),
          graded.answer,
          id + " product cards",
        );
        cards++;
      }
    }
    replies.push({ id, question, response });
  }
  const previous = baseline.records.find((r) => r.id === "E047");
  const invalid = await run(previous);
  assert.equal(invalid.error?.code, "CATALOG_FEATURE");
  assert.equal(invalid.result, undefined);
  mkdirSync("output/live-tests/phase10", { recursive: true });
  writeFileSync(
    "output/live-tests/phase10/" + backend + "-responses.json",
    JSON.stringify(replies),
  );
  console.log(
    backend,
    cases.length,
    "replayed,",
    reads,
    "reads,",
    cards,
    "product lists. Old invalid sensor rejected. Zero model calls.",
  );
} finally {
  await driver?.close();
  await instance?.close();
}
