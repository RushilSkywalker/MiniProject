// Replay all saved cases through the hosted Neo4j runtime, without API calls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadConfig } from "../backend/src/config.ts";
import { loadSchema } from "../backend/src/services/schema.ts";
import { embeddedCatalog } from "../backend/src/services/embedded.ts";
import { runWorkflow } from "../backend/src/services/workflow.ts";
import { outcome } from "../scripts/phase6/paired.ts";

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const schema = loadSchema(loadConfig({ APP_MODE: "live" }));
const catalog = embeddedCatalog(10000);
try {
  const db = await catalog.connect();
  for (const [file, runs, size] of [
    [
      "questions",
      ["phase6/original", "phase6/retest", "phase6/followup", "phase6/drive"],
      100,
    ],
    ["phase7", ["phase7-results"], 20],
  ]) {
    const records = new Map();
    for (const run of runs)
      for (const row of json("docs/" + run + ".json").records)
        records.set(row.id, row);
    const questions = json("evaluation/" + file + ".json");
    assert.equal(records.size, size);
    assert.equal(questions.length, size);
    let reads = 0;
    for (const { id, question, expected } of questions) {
      const row = records.get(id);
      assert.equal(row.question, question);
      const response = await runWorkflow(
        question,
        schema,
        {
          generator: { generate: async () => row.generation },
          reviewer: { review: async () => row.review },
          database: db,
        },
        "live",
        100,
      );
      const result = outcome(expected, response);
      assert.equal(result.score, "match", id + " " + result.score);
      assert.deepEqual(result.answer, (row.reviewed ?? row).answer, id);
      if (response.result) reads++;
    }
    console.log(
      size,
      "saved cases passed,",
      reads,
      "catalog reads. No model calls.",
    );
  }
  await assert.rejects(
    db.explain({
      cypher: "CREATE (p:Product) RETURN p",
      parameters: {},
      limit: 1,
    }),
    (e) => ["DATABASE_PLANNING", "QUERY_RESTRICTED"].includes(e.code),
  );
  await assert.rejects(
    db.explain({
      cypher: "MATCH (p:UnknownLabel) RETURN p.name AS name",
      parameters: {},
      limit: 1,
    }),
    { code: "SCHEMA_MISMATCH" },
  );
  console.log("Write plan and unknown label rejected.");
} finally {
  await catalog.close();
}
