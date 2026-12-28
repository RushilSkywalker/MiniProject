// No provider calls. Use the same access gate, parser and database service as the app.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { loadConfig, assertLiveConfig } from "../../backend/src/config.ts";
import { loadSchema } from "../../backend/src/services/schema.ts";
import {
  createDriver,
  neo4jDatabase,
  requireReadOnlyAccess,
} from "../../backend/src/services/neo4j.ts";
import { runWorkflow } from "../../backend/src/services/workflow.ts";
import { outcome } from "../phase6/paired.ts";

const mode = process.argv[2];
let stage = "configuration";
let driver;
try {
  assert(["local", "hosted", "private"].includes(mode));
  const cfg = loadConfig({
    ...process.env,
    APP_MODE: mode === "local" ? "live" : process.env.APP_MODE,
  });
  assert.equal(cfg.APP_MODE, "live");
  if (mode !== "local") assert(cfg.LIVE_ACCESS_CODE);
  if (mode !== "hosted")
    assert(/^bolt:\/\/127\.0\.0\.1:\d+$/.test(cfg.NEO4J_URI));
  assertLiveConfig(cfg, mode === "hosted");
  const schema = loadSchema(cfg);
  assert.equal(schema.profile, "catalog");
  assert.equal(cfg.MAX_RESULT_ROWS, 100);

  stage = "saved questions";
  const bytes = readFileSync("evaluation/phase7.json");
  const questions = JSON.parse(bytes);
  const saved = JSON.parse(readFileSync("docs/phase7-results.json", "utf8"));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), saved.key);
  assert.equal(questions.length, 20);
  assert.equal(saved.records.length, questions.length);

  stage = "database connection and read-only privileges";
  driver = createDriver(cfg);
  await requireReadOnlyAccess(driver, cfg);
  const database = neo4jDatabase(driver, cfg);
  let reads = 0;
  for (const [index, { id, question, expected }] of questions.entries()) {
    const r = saved.records[index];
    stage = id;
    assert.equal(r.id, id);
    assert.equal(r.question, question);
    const result = await runWorkflow(
      question,
      schema,
      {
        generator: { generate: async () => r.generation },
        reviewer: { review: async () => r.review },
        database,
      },
      "live",
      cfg.MAX_RESULT_ROWS,
    );
    const scored = outcome(expected, result);
    assert.equal(scored.score, "match");
    assert.equal(scored.status, r.status);
    assert.deepEqual(scored.answer, r.answer);
    if (result.result) {
      assert.deepEqual(
        JSON.parse(JSON.stringify(result.candidate)),
        r.candidate,
      );
      reads++;
    }
  }
  console.log(
    mode,
    "read-only catalog verified. 20/20 saved cases passed,",
    reads,
    "reads. No model calls. Provider access is untested by this command.",
  );
} catch {
  console.error(
    "Verification failed at " +
      stage +
      ". Check the Phase 7 guide before enabling live traffic.",
  );
  process.exitCode = 1;
} finally {
  await driver?.close();
}
