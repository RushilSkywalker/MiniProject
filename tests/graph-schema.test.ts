import { readFileSync } from "node:fs";
import type OpenAI from "openai";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../backend/src/app.js";
import type { Generation } from "../backend/src/contracts.js";
import * as model from "../backend/src/services/openai.js";
import { loadConfig } from "../backend/src/config.js";
import { loadSchema } from "../backend/src/services/schema.js";
import { prepareCandidate } from "../backend/src/services/safety.js";
import { createDriver, neo4jDatabase } from "../backend/src/services/neo4j.js";

const schema = loadSchema(loadConfig({ APP_MODE: "live" }));
type Input = string | number | boolean | string[];
type Example = {
  parameters: Record<string, Input>;
  expected: string[] | number;
};
const examples: Record<string, Example> = JSON.parse(
  readFileSync("database/search_cases.json", "utf8"),
);
const queries = readFileSync("database/sample_queries.cypher", "utf8")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean)
  .map((block) => {
    const [question, ...lines] = block.split("\n");
    const id = question.split(" ")[1];
    return { id, cypher: lines.join("\n"), ...examples[id] };
  });

function parameterType(value: Input) {
  if (Array.isArray(value)) return "stringList";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "string";
}

function generation(example: (typeof queries)[number]): Generation {
  return {
    status: "generated",
    cypher: example.cypher,
    parameters: Object.entries(example.parameters).map(([name, value]) => ({
      name,
      type: parameterType(value),
      value,
    })),
    clarification: null,
    explanation: "Reviewed reference query",
  };
}

function candidate(example: (typeof queries)[number]) {
  return prepareCandidate(generation(example), schema, 100);
}

describe("Phase 3 catalog", () => {
  it("loads the checked-in live schema and the full search suite", () => {
    expect(schema.nodes.map((n) => n.label).sort()).toEqual([
      "Brand",
      "Category",
      "Feature",
      "Product",
      "Review",
      "Seller",
    ]);
    expect(schema.relationships).toHaveLength(5);
    expect(queries.map((q) => q.id)).toEqual(Object.keys(examples));
    expect(queries).toHaveLength(19);
  });
  it.each(queries)(
    "accepts $id unchanged under the app's read-only grammar",
    (example) => {
      const approved = candidate(example);
      expect(approved.parameters).toEqual(example.parameters);
      expect(approved.cypher).toBe(example.cypher);
    },
  );

  // Deliberately opt in. Normal test runs never open a database connection.
  it.runIf(process.env.GRAPHQUERY_TEST_DATABASE === "1")(
    "plans and reads the reference catalog through the application's driver",
    async () => {
      const config = loadConfig({ ...process.env, APP_MODE: "live" });
      const driver = createDriver(config);
      try {
        const db = neo4jDatabase(driver, config);
        for (const example of queries) {
          const query = candidate(example);
          await db.explain(query);
          const { rows } = await db.execute(query);
          if (Array.isArray(example.expected)) {
            expect(
              rows.map((row) => row[0]),
              example.id,
            ).toEqual(example.expected);
          } else {
            expect(rows, example.id).toHaveLength(1);
            expect(rows[0][0], example.id).toBeCloseTo(example.expected, 2);
          }
        }
      } finally {
        await driver.close();
      }
    },
    60000,
  );
});

describe("Phase 4 read-only backend", () => {
  it.runIf(process.env.GRAPHQUERY_TEST_READER === "1")(
    "runs the headphone search over HTTP using real Neo4j and two fixed model responses",
    async () => {
      const example = queries.find(({ id }) => id === "Q16")!;
      const parse = vi
        .fn()
        .mockResolvedValueOnce({
          status: "completed",
          output: [],
          output_parsed: generation(example),
        })
        .mockResolvedValueOnce({
          status: "completed",
          output: [],
          output_parsed: {
            verdict: "approved",
            issues: [],
            explanation: "Reviewed",
            clarification: null,
          },
        });
      const client = vi.spyOn(model, "createOpenAI").mockReturnValue({
        responses: { parse },
      } as unknown as OpenAI);
      const app = createApp(
        loadConfig({
          ...process.env,
          APP_MODE: "live",
          OPENAI_API_KEY: "unused-in-test",
        }),
      );
      try {
        const response = await request(app.app).post("/api/query").send({
          question:
            "Find in-stock headphones under ₹5,000 with at least 4 stars and at least 100 reviews.",
        });
        expect(response.status, response.body.error?.code).toBe(200);
        expect(response.body.mode).toBe("live");
        expect(parse).toHaveBeenCalledTimes(2);
        expect(
          response.body.result.rows.map((row: unknown[]) => row[0]),
        ).toEqual(example.expected);
      } finally {
        client.mockRestore();
        await app.close();
      }
    },
    30000,
  );
});
