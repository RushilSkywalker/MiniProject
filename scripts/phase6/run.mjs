// Explicit, local-only live experiment. Resume finished questions without recharging for them.
import {
  readFileSync,
  writeFileSync,
  existsSync,
  renameSync,
  mkdirSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { loadConfig, assertLiveConfig } from "../../backend/src/config.ts";
import { loadSchema } from "../../backend/src/services/schema.ts";
import { createOpenAI } from "../../backend/src/services/openai.ts";
import { liveGenerator } from "../../backend/src/services/generation.ts";
import { liveReviewer } from "../../backend/src/services/review.ts";
import {
  createDriver,
  requireReadOnlyAccess,
  neo4jDatabase,
} from "../../backend/src/services/neo4j.ts";
import { pair, outcome } from "./paired.ts";

const config = loadConfig({ ...process.env, APP_MODE: "live" });
assertLiveConfig(config);
const reviewModel =
  process.env.OPENAI_VALIDATION_MODEL?.trim() || config.OPENAI_GENERATION_MODEL;
const schema = loadSchema(config);
if (
  schema.profile !== "catalog" ||
  process.env.OPENAI_BASE_URL ||
  config.MAX_RESULT_ROWS !== 100 ||
  !/^bolt:\/\/127\.0\.0\.1:\d+$/.test(config.NEO4J_URI)
)
  throw Error(
    "Use the standard endpoint, local catalog reader, and a 100-row cap.",
  );
const file = "evaluation/questions.json";
const questions = JSON.parse(readFileSync(file, "utf8"));
const [name, ...ids] = process.argv.slice(2);
if (!name || !/^[a-z0-9-]+$/.test(name))
  throw Error("Choose a run label such as original or retest.");
const selected = questions.filter((q) => !ids.length || ids.includes(q.id));
if (questions.length !== 100 || (ids.length && ids.length !== selected.length))
  throw Error("Invalid test set");
const paths = [
  file,
  "dataset/dataset.json",
  config.GRAPH_SCHEMA_PATH,
  "scripts/phase6/paired.ts",
  ...[
    "catalog",
    "generation",
    "review",
    "openai",
    "neo4j",
    "workflow",
    "safety",
  ].map((s) => "backend/src/services/" + s + ".ts"),
];
const sources = Object.fromEntries(
  paths.map((path) => [
    path,
    createHash("sha256").update(readFileSync(path)).digest("hex"),
  ]),
);
const conditions = {
  sources,
  models: [config.OPENAI_GENERATION_MODEL, reviewModel],
  ids: selected.map((c) => c.id),
  parallel: 3,
};
const dir = "output/live-tests/phase6";
mkdirSync(dir, { recursive: true, mode: 0o700 });
const path = dir + "/" + name + ".json";
const data = existsSync(path)
  ? JSON.parse(readFileSync(path, "utf8"))
  : {
      conditions,
      started: new Date().toISOString(),
      records: [],
      interruptions: [],
    };
if (JSON.stringify(data.conditions) !== JSON.stringify(conditions))
  throw Error("Conditions changed. Use a new label.");
function save() {
  data.records.sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(path + ".tmp", JSON.stringify(data, null, 2) + "\n", {
    mode: 0o600,
  });
  renameSync(path + ".tmp", path);
}
const queue = selected.filter((q) => !data.records.some((r) => r.id === q.id));
const client = createOpenAI(config.OPENAI_API_KEY);
const driver = createDriver(config);
const database = neo4jDatabase(driver, config);
let stopped = false;
async function worker() {
  while (queue.length && !stopped) {
    const { id, question, group, expected } = queue.shift();
    await requireReadOnlyAccess(driver, config);
    const usage = [];
    const record = (u) => usage.push(u);
    const { base, reviewed, generationMs, reviewMs } = await pair(
      question,
      schema,
      {
        generator: liveGenerator(
          client,
          config.OPENAI_GENERATION_MODEL,
          record,
        ),
        reviewer: liveReviewer(client, reviewModel, record),
        database,
      },
      config.MAX_RESULT_ROWS,
    );
    const issue = [base, reviewed]
      .map((r) => r.error?.code)
      .find((code) =>
        /^(OPENAI_|MODEL_UNAVAILABLE|DATABASE_CONNECTION|DATABASE_ACCESS|INTERNAL_ERROR)/.test(
          code ?? "",
        ),
      );
    if (issue) {
      data.interruptions.push({ id, issue, usage, generationMs, reviewMs });
      stopped = true;
      process.exitCode = 1;
      save();
      console.error(id, issue);
      return;
    }
    const row = {
      id,
      question,
      group,
      generation: base.generation,
      candidate: base.candidate,
      review: reviewed.review,
      generationMs,
      reviewMs,
      usage,
      base: outcome(expected, base),
      reviewed: outcome(expected, reviewed),
    };
    data.records.push(row);
    save();
    console.log(
      id,
      row.base.score,
      row.reviewed.score,
      reviewed.review?.verdict ?? base.status,
      reviewed.elapsedMs + "ms",
    );
  }
}
try {
  await requireReadOnlyAccess(driver, config);
  save();
  const results = await Promise.allSettled(
    Array.from({ length: conditions.parallel }, worker),
  );
  if (results.some((r) => r.status === "rejected"))
    throw Error(
      "Worker interrupted. Check the local reader and paired results.",
    );
  if (!stopped && data.records.length === selected.length) {
    data.finished ??= new Date().toISOString();
    save();
  }
  console.log(
    path,
    data.records.length,
    "records",
    data.interruptions.length,
    "interrupted requests",
  );
} finally {
  await driver.close();
}
