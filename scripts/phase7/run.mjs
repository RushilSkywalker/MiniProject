// One live Express request per question. Only fixed synthetic questions are sent.
import {
  readFileSync,
  mkdirSync,
  writeFileSync,
  renameSync,
  existsSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import request from "supertest";
import { createApp } from "../../backend/src/app.ts";
import { loadConfig, assertLiveConfig } from "../../backend/src/config.ts";
import { loadSchema } from "../../backend/src/services/schema.ts";
import { outcome } from "../phase6/paired.ts";

const cfg = loadConfig({ ...process.env, APP_MODE: "live" });
assertLiveConfig(cfg);
if (
  !/^bolt:\/\/127\.0\.0\.1:\d+$/.test(cfg.NEO4J_URI) ||
  cfg.MAX_RESULT_ROWS !== 100 ||
  loadSchema(cfg).profile !== "catalog" ||
  process.env.OPENAI_BASE_URL
)
  throw Error(
    "Use the local read-only catalog, standard endpoint and limit of 100.",
  );
const key = readFileSync("evaluation/phase7.json");
const questions = JSON.parse(key);
const ids = process.argv.slice(2);
const selected = questions.filter((q) => !ids.length || ids.includes(q.id));
if (questions.length !== 20 || (ids.length && ids.length !== selected.length))
  throw Error("Choose unique question IDs from T01 to T20.");
const usage = [];
const { app, close } = createApp(cfg, (u) => usage.push(u));
const run = {
  key: createHash("sha256").update(key).digest("hex"),
  started: new Date().toISOString(),
  records: [],
};
const dir = "output/live-tests/phase7";
mkdirSync(dir, { recursive: true, mode: 0o700 });
const file = dir + "/" + run.started.replaceAll(":", "-") + ".json";
if (existsSync(file)) throw Error("Duplicate run label");
console.log(file);
try {
  for (const { id, question, expected } of selected) {
    const start = performance.now();
    const call = request(app).post("/api/query");
    if (cfg.LIVE_ACCESS_CODE)
      call.set("Authorization", "Bearer " + cfg.LIVE_ACCESS_CODE);
    const { body, status } = await call.send({ question });
    const ms = Math.round(performance.now() - start);
    const row = {
      id,
      question,
      http: status,
      ...outcome(expected, body),
      httpMs: ms,
      usage: usage.splice(0),
      candidate: body.candidate,
      generation: body.generation,
      review: body.review,
    };
    run.records.push(row);
    writeFileSync(file + ".tmp", JSON.stringify(run, null, 2) + "\n", {
      mode: 0o600,
    });
    renameSync(file + ".tmp", file);
    console.log(id, row.score, ms + "ms", row.usage.length, "calls");
    if (row.score !== "match") process.exitCode = 1;
    if (status === 401 || status === 429 || status >= 500) break;
  }
} finally {
  await close();
}
console.log(
  run.records.filter((r) => r.score === "match").length,
  "correct of",
  run.records.length,
  "attempted.",
);
