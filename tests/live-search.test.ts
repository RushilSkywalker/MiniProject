import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import OpenAI from "openai";
import { createApp } from "../backend/src/app.js";
import { loadConfig } from "../backend/src/config.js";
import type { Generation } from "../backend/src/contracts.js";
import {
  catalogExamples,
  translationHints,
  priceBounds,
} from "../backend/src/services/catalog.js";
import { liveGenerator } from "../backend/src/services/generation.js";
import { loadSchema } from "../backend/src/services/schema.js";
import { prepareCandidate } from "../backend/src/services/safety.js";
import { runWorkflow } from "../backend/src/services/workflow.js";

const cfg = loadConfig({
  APP_MODE: "live",
  OPENAI_API_KEY: "test-only",
  NEO4J_URI: "bolt://localhost",
  NEO4J_USERNAME: "reader",
  NEO4J_PASSWORD: "test-only",
  NEO4J_DATABASE: "catalog",
});
const schema = loadSchema(cfg);
function generate(
  cypher: string,
  parameters: Generation["parameters"] = [],
): Generation {
  return {
    status: "generated",
    explanation: "Test translation",
    cypher,
    parameters,
    clarification: null,
  };
}
const prepare = (cypher: string, question?: string) =>
  prepareCandidate(generate(cypher), schema, 100, question);
const tail = " RETURN p.id AS id LIMIT 3";
const head = "MATCH (p:Product) WHERE ";
const star =
  "MATCH (p:Product)-[:MANUFACTURED_BY]->(b:Brand), (p)-[:HAS_FEATURE]->(a:Feature), (p:Product)-[:HAS_FEATURE]->(f:Feature)";

describe("Live catalog translation", () => {
  it("offers editable catalog examples without disclosing secrets or using the database", async () => {
    const { app, close } = createApp(cfg);
    try {
      const { body } = await request(app).get("/api/health");
      expect(body.examples).toEqual(catalogExamples);
      expect(body.specialExamples).toEqual([]);
      expect(JSON.stringify(body)).not.toContain("test-only");
    } finally {
      await close();
    }
  });
  it("binds only scalar value tokens before review and executes that same candidate", async () => {
    const raw = generate(
      head +
        "p.price < $bound0 AND p.inStock = true AND p.rating >= 4.2 RETURN p.id AS id LIMIT 300",
      [{ name: "bound0", type: "number", value: 30000 }],
    );
    const reviewer = {
      review: vi
        .fn()
        .mockResolvedValue({
          issues: [],
          verdict: "approved",
          clarification: null,
          explanation: "Matches",
        }),
    };
    const database = {
      explain: vi.fn(),
      execute: vi.fn().mockResolvedValue({ rows: [], columns: ["id"] }),
    };
    const result = await runWorkflow(
      "Available phones under ₹30k with at least 4.2 stars",
      schema,
      { generator: { generate: async () => raw }, reviewer, database },
      "live",
      100,
    );
    expect(result.status).toBe("empty");
    expect(result.candidate?.cypher).toBe(
      head +
        "p.price < $bound0 AND p.inStock = $bound1 AND p.rating >= $bound2 RETURN p.id AS id LIMIT $bound3",
    );
    expect(result.candidate?.parameters).toEqual({
      bound0: 30000,
      bound1: true,
      bound2: 4.2,
      bound3: 100,
    });
    expect(reviewer.review.mock.calls[0][2]).toBe(result.candidate);
    expect(database.explain.mock.calls[0][0]).toBe(result.candidate);
    expect(database.execute.mock.calls[0][0]).toBe(result.candidate);
  });
  it("only accepts anchored branches for the same product", () => {
    expect(prepare(star + tail).limit).toBe(3);
    expect(prepare(star.replace("(p)-", "(p:Product)-") + tail).limit).toBe(3);
  });
  it.each([
    star.replace("(p)-", "(z)-") + tail,
    star.replace("(p)-", "(z:Product)-") + tail,
    star.replace("(a:Feature)", "(f:Feature)") + tail,
    star + ", (p)-[:SOLD_BY]->(s:Seller)" + tail,
    star + "<-[:HAS_FEATURE]-(h:Product)" + tail,
    "MATCH (p:Product), (f:Feature)" + tail,
    "MATCH (p:Product)-[:IN_CATEGORY]->(c:Category)<-[:IN_CATEGORY]-(q:Product)" +
      tail,
    "MATCH (p:Product) RETURN p AS raw LIMIT 1",
    head + "p.price < 2000.9e3" + tail,
    head + "p.price < 100+1" + tail,
    head + "p.price = 1.2.3" + tail,
    head + "p.price < 9007199254740992" + tail,
    head + "p.price < $bound0 AND p.rating >= 2" + tail,
    head + "p.price < 50" + tail + "; DELETE p",
    head + "p.inStock = 1" + tail,
    head + "p.rating > true" + tail,
    head + "p.name = 'SoundWave Pro'" + tail,
    head + "p.price < 5000" + tail + " // comment",
  ])("blocks invalid input %s", (cypher) =>
    expect(() => prepare(cypher)).toThrow(),
  );
  it("checks the feature key vocabulary", () => {
    const g = generate(
      "MATCH (p:Product)-[:HAS_FEATURE]->(f:Feature) WHERE f.key = $key" + tail,
      [{ name: "key", type: "string", value: "ramGB" }],
    );
    expect(() => prepareCandidate(g, schema, 100)).toThrow(
      "unknown specification",
    );
  });
  it.each([
    ["Phones under ₹30k", "p.price <= 30000"],
    ["Phones up to INR 30,000", "p.price < 30000"],
    ["Phones over ₹10k", "p.price > 10"],
    ["Phones at least ₹1.5 lakh", "p.price > 150000"],
    [
      "Show available headphones with 100 or more reviews",
      "p.reviewCount >= 100",
    ],
    ["In-stock laptops", "p.inStock = false"],
    ["Out-of-stock laptops", "p.inStock = true"],
  ])("rejects missing or incorrect filters for %s", (q, pred) =>
    expect(() => prepare(head + pred + tail, q)).toThrow(),
  );
  it("rejects inverted or absent verification", () => {
    const base =
      "MATCH (p:Product)-[:HAS_REVIEW]->(r:Review) WHERE r.verifiedPurchase ";
    expect(() =>
      prepare(base + "<> true" + tail, "Verified negative reviews"),
    ).toThrow("verified purchase");
    expect(prepare(base + "= false" + tail, "Unverified reviews").limit).toBe(
      3,
    );
  });
  it("does not force a filter on availability questions or non-monetary numbers", () => {
    expect(translationHints("Is SoundWave Pro in stock?")).toEqual([]);
    expect(
      translationHints("Include both in-stock and out-of-stock listings"),
    ).toEqual([]);
    expect(priceBounds("with at least 4 stars and over 100 reviews")).toEqual(
      [],
    );
  });
  it("keeps demo and custom grammars strict", () => {
    expect(() =>
      prepareCandidate(
        generate(head + "p.price < 50" + tail),
        { ...schema, profile: undefined },
        100,
      ),
    ).toThrow();
    expect(() =>
      prepareCandidate(
        generate(star + tail),
        { ...schema, profile: undefined },
        100,
      ),
    ).toThrow();
  });
});

describe("Provider failures", () => {
  it.each([
    [401, "invalid_api_key", "OPENAI_AUTH"],
    [403, "denied", "OPENAI_AUTH"],
    [429, "insufficient_quota", "OPENAI_QUOTA"],
    [429, "rate_limit_exceeded", "OPENAI_RATE_LIMIT"],
    [404, "model_not_found", "MODEL_UNAVAILABLE"],
    [500, "unknown_error", "OPENAI_UNAVAILABLE"],
  ] as const)("maps %s %s safely", async (status, code, expected) => {
    const cause = OpenAI.APIError.generate(
      status,
      { error: { code, message: "private-message" } },
      "private-message",
      new Headers(),
    );
    const parse = vi.fn().mockRejectedValue(cause);
    const client = { responses: { parse } } as unknown as OpenAI;
    const call = liveGenerator(client, "gpt-4.1-mini").generate(
      "Show phones",
      schema,
      100,
    );
    await expect(call).rejects.toMatchObject({ code: expected });
    await expect(call).rejects.not.toThrow("private-message");
    expect(parse).toHaveBeenCalledTimes(1);
  });
  it("reports timeouts without making a second generation attempt", async () => {
    const parse = vi
      .fn()
      .mockRejectedValue(new OpenAI.APIConnectionTimeoutError());
    const client = { responses: { parse } } as unknown as OpenAI;
    await expect(
      liveGenerator(client, "gpt-4.1-mini").generate("Phones", schema, 100),
    ).rejects.toMatchObject({ code: "OPENAI_TIMEOUT" });
    expect(parse).toHaveBeenCalledOnce();
  });
});
