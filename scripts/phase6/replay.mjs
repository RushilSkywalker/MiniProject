// Offline with respect to OpenAI. Revalidate saved outputs against the local reader.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { loadConfig } from "../../backend/src/config.ts";
import { loadSchema } from "../../backend/src/services/schema.ts";
import {
  createDriver,
  neo4jDatabase,
  requireReadOnlyAccess,
} from "../../backend/src/services/neo4j.ts";
import { runWorkflow } from "../../backend/src/services/workflow.ts";
import { outcome } from "./paired.ts";
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const key = json("evaluation/questions.json");
const original = json("docs/phase6/original.json").records;
const selected = new Map(original.map((r) => [r.id, r]));
for (const run of ["retest", "followup", "drive"]) {
  for (const row of json("docs/phase6/" + run + ".json").records)
    selected.set(row.id, row);
}
const config = loadConfig({ ...process.env, APP_MODE: "live" });
if (
  !/^bolt:\/\/127\.0\.0\.1:\d+$/.test(config.NEO4J_URI) ||
  config.MAX_RESULT_ROWS !== 100
)
  throw Error(
    "Replay requires the project Mac's local catalog with a 100-row limit.",
  );
const schema = loadSchema(config);
assert.equal(schema.profile, "catalog");
const driver = createDriver(config);
const database = neo4jDatabase(driver, config);
let reads = 0;
try {
  await requireReadOnlyAccess(driver, config);
  assert.equal(selected.size, 100);
  for (const { id, question, expected } of key) {
    const row = selected.get(id);
    assert.equal(row.question, question);
    const response = await runWorkflow(
      question,
      schema,
      {
        generator: { generate: async () => row.generation },
        reviewer: { review: async () => row.review },
        database,
      },
      "live",
      100,
    );
    const result = outcome(expected, response);
    assert.equal(result.score, "match", id + " " + result.score);
    assert.deepEqual(result.answer, row.reviewed.answer, id);
    if (response.result) {
      assert.deepEqual(
        JSON.parse(JSON.stringify(response.candidate)),
        row.candidate,
        id,
      );
      reads++;
    }
  }
  console.log(
    "Replayed the latest saved response for each question:",
    reads,
    "catalog reads,",
    key.length - reads,
    "early stops. Zero model calls.",
  );
} finally {
  await driver.close();
}
