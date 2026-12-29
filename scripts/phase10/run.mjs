// Reuse the frozen Phase 6 key, but run only the current single-call workflow.
// Never retry an attempted question or send reference rows to the model.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { loadConfig, assertLiveConfig } from "../../backend/src/config.ts";
import { loadSchema } from "../../backend/src/services/schema.ts";
import { createOpenAI } from "../../backend/src/services/openai.ts";
import { liveGenerator } from "../../backend/src/services/generation.ts";
import {
  createDriver,
  neo4jDatabase,
  requireReadOnlyAccess,
} from "../../backend/src/services/neo4j.ts";
import { runWorkflow } from "../../backend/src/services/workflow.ts";
import { outcome } from "../phase6/paired.ts";

const [label, opt] = process.argv.slice(2);
if (
  !label ||
  !/^[a-z0-9-]+$/.test(label) ||
  !["--one", "--all", "--misses"].includes(opt)
)
  throw Error(
    "Choose a run name and --one, --all or --misses. Live calls use credits.",
  );
const cfg = loadConfig({ ...process.env, APP_MODE: "live" });
assertLiveConfig(cfg);
assert(
  /^bolt:\/\/127\.0\.0\.1:\d+$/.test(cfg.NEO4J_URI) &&
    !process.env.OPENAI_BASE_URL,
);
const schema = loadSchema(cfg);
assert.equal(schema.profile, "catalog");
assert.equal(cfg.MAX_RESULT_ROWS, 100);
const keyFile = "evaluation/questions.json";
const cases = JSON.parse(readFileSync(keyFile, "utf8"));
assert.deepEqual(
  cases.map((q) => q.id),
  Array.from({ length: 100 }, (_, i) => "E" + String(i + 1).padStart(3, "0")),
);
const sources = [
  keyFile,
  "dataset/dataset.json",
  cfg.GRAPH_SCHEMA_PATH,
  "scripts/phase6/paired.ts",
  "backend/src/contracts.ts",
  ...[
    "generation",
    "catalog",
    "safety",
    "workflow",
    "schema",
    "openai",
    "neo4j",
  ].map((s) => "backend/src/services/" + s + ".ts"),
];
const conditions = {
  model: cfg.OPENAI_GENERATION_MODEL,
  limit: 100,
  parallel: 2,
  hashes: Object.fromEntries(
    sources.map((path) => [
      path,
      createHash("sha256").update(readFileSync(path)).digest("hex"),
    ]),
  ),
};
let selected = cases;
if (opt === "--misses") {
  const baseline = JSON.parse(
    readFileSync("docs/phase10/first-pass.json", "utf8"),
  );
  assert.equal(baseline.conditions.hashes[keyFile], conditions.hashes[keyFile]);
  assert.equal(baseline.records.length, 100);
  const missed = baseline.records
    .filter((r) => r.score !== "match")
    .map((r) => r.id);
  selected = cases.filter((q) => missed.includes(q.id));
  conditions.retest = missed;
}
const folder = "output/live-tests/phase10";
mkdirSync(folder, { recursive: true, mode: 0o700 });
const path = folder + "/" + label + ".json";
const run = existsSync(path)
  ? JSON.parse(readFileSync(path, "utf8"))
  : { conditions, started: new Date().toISOString(), records: [] };
assert.deepEqual(
  run.conditions,
  conditions,
  "Configuration or code changed since this run.",
);
assert(
  run.records.every((r) => r.status !== "pending"),
  "Inspect an interrupted call before resuming.",
);
const queue = selected
  .slice(0, opt === "--one" ? 1 : 100)
  .filter((q) => !run.records.some((r) => r.id === q.id));
function save() {
  writeFileSync(path + ".tmp", JSON.stringify(run, null, 2) + "\n", {
    mode: 0o600,
  });
  renameSync(path + ".tmp", path);
}
const client = createOpenAI(cfg.OPENAI_API_KEY);
const driver = createDriver(cfg);
const db = neo4jDatabase(driver, cfg);
let stopped = false;
async function worker() {
  while (queue.length && !stopped) {
    const { id, group, question, expected } = queue.shift();
    const row = {
      id,
      group,
      question,
      status: "pending",
      usage: [],
      planned: false,
      executed: false,
    };
    run.records.push(row);
    save();
    const generator = liveGenerator(client, cfg.OPENAI_GENERATION_MODEL, (u) =>
      row.usage.push(u),
    );
    const database = {
      async explain(q) {
        row.planned = true;
        await db.explain(q);
      },
      async execute(q) {
        row.executed = true;
        return db.execute(q);
      },
    };
    const result = await runWorkflow(
      question,
      schema,
      { generator, database },
      "live",
      100,
    );
    assert.equal(result.review, undefined);
    Object.assign(row, outcome(expected, result), {
      candidate: result.candidate,
      generation: result.generation,
    });
    assert(
      row.usage.length <= 1 &&
        row.usage.every((u) => u.stage === "cypher_generation"),
    );
    if (
      !row.usage.length ||
      /^(OPENAI_|DATABASE_CONNECTION|MODEL_UNAVAILABLE|REQUEST_TIMEOUT)/.test(
        row.error ?? "",
      )
    ) {
      stopped = true;
      process.exitCode = 1;
    }
    save();
    console.log(
      id,
      row.status,
      row.score,
      row.ms + "ms",
      row.usage.length,
      "calls",
    );
  }
}
try {
  await requireReadOnlyAccess(driver, cfg);
  await Promise.all(Array.from({ length: conditions.parallel }, worker));
  if (run.records.length === selected.length && !run.finished)
    run.finished = new Date().toISOString();
  run.records.sort((a, b) => a.id.localeCompare(b.id));
  save();
  console.log(
    run.records.filter((r) => r.score === "match").length,
    "matched of",
    run.records.length,
    "attempted.",
  );
} finally {
  await driver.close();
}
