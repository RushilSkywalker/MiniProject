import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import request from "supertest";
import OpenAI from "openai";
import type { Driver } from "neo4j-driver";
import { createApp } from "../backend/src/app.js";
import { loadConfig, assertLiveConfig } from "../backend/src/config.js";
import { AppError } from "../backend/src/errors.js";
import * as graph from "../backend/src/services/neo4j.js";
import * as model from "../backend/src/services/openai.js";
import { loadSchema } from "../backend/src/services/schema.js";
import { prepareCandidate } from "../backend/src/services/safety.js";

const cfg = loadConfig({
  APP_MODE: "live",
  OPENAI_API_KEY: "provider-secret-for-test-only",
  NEO4J_URI: "neo4j+s://catalog.example.org",
  NEO4J_DATABASE: "neo4j",
  NEO4J_USERNAME: "reader",
  NEO4J_PASSWORD: "password-for-fixtures-only",
  LIVE_ACCESS_CODE: "private-test-code-for-testing-only",
});
const bearer = "Bearer " + cfg.LIVE_ACCESS_CODE;
const query = { question: "Show me some headphones" };
const hosted = () => createApp(cfg, undefined, { hosted: true });
function fakeConnection() {
  vi.spyOn(graph, "createDriver").mockReturnValue({
    close: async () => {},
  } as unknown as Driver);
  return vi.spyOn(graph, "requireReadOnlyAccess").mockResolvedValue(undefined);
}
afterEach(() => vi.restoreAllMocks());

describe("Hosted search", () => {
  it.each([
    "",
    "short",
    "two words with a very long space",
    "x".repeat(129),
    cfg.OPENAI_API_KEY,
    cfg.NEO4J_PASSWORD,
  ])("fails closed for an invalid or reused access code (#%#)", (code) => {
    expect(() =>
      assertLiveConfig({ ...cfg, LIVE_ACCESS_CODE: code }, true),
    ).toThrow("access");
  });
  it.each([
    "bolt://127.0.0.1:7687",
    "bolt+s://localhost:7687",
    "neo4j://catalog.example.org",
    "neo4j+ssc://catalog.example.org",
    "neo4j+s://user:pass@catalog.example.org",
  ])("requires a verified remote connection (%#)", (uri) => {
    expect(() => assertLiveConfig({ ...cfg, NEO4J_URI: uri }, true)).toThrow(
      "TLS",
    );
  });
  it("keeps hosted demo requests free of provider and reader dependencies", async () => {
    const client = vi.spyOn(model, "createOpenAI"),
      driver = vi.spyOn(graph, "createDriver");
    const { app } = createApp({ ...cfg, APP_MODE: "demo" }, undefined, {
      hosted: true,
    });
    const { body } = await request(app).get("/api/health").expect(200);
    expect(body.requiresAccessCode).toBe(false);
    const r = await request(app)
      .post("/api/query")
      .send({ question: body.examples[0] })
      .expect(200);
    expect(r.body.rowCount).toBe(2);
    expect(client).not.toHaveBeenCalled();
    expect(driver).not.toHaveBeenCalled();
  });
  it("reports the access requirement without exposing credentials", async () => {
    const { app } = hosted();
    const r = await request(app).get("/api/health").expect(200);
    expect(r.body).toMatchObject({
      configured: true,
      requiresAccessCode: true,
      connectivity: "not_checked",
    });
    expect(r.headers["cache-control"]).toBe("no-store");
    expect(r.headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'",
    );
    for (const secret of [
      cfg.OPENAI_API_KEY,
      cfg.NEO4J_PASSWORD,
      cfg.LIVE_ACCESS_CODE,
      cfg.NEO4J_URI,
    ])
      expect(r.text).not.toContain(secret);
  });
  it("denies cross-site and unauthenticated requests before any connections", async () => {
    const driver = vi.spyOn(graph, "createDriver");
    const { app } = hosted();
    const send = () => request(app).post("/api/query");
    await send().send(query).expect(401);
    await send()
      .set("Authorization", bearer + "X")
      .send(query)
      .expect(401);
    await send()
      .set("Authorization", bearer)
      .set("Origin", "https://unrelated.example.org")
      .send(query)
      .expect(403);
    expect(driver).not.toHaveBeenCalled();
  });
  it("rejects control characters, malformed and oversized bodies", async () => {
    const { app } = hosted();
    const send = () =>
      request(app)
        .post("/api/query")
        .set("Authorization", bearer)
        .set("Content-Type", "application/json");
    await send().send({ question: "two\0words" }).expect(400);
    await send().send("{").expect(400);
    await send()
      .send({ question: "a".repeat(17000) })
      .expect(413);
  });
  it("refuses a write-capable database before starting generation", async () => {
    const client = vi.spyOn(model, "createOpenAI");
    fakeConnection().mockRejectedValue(
      new AppError("DATABASE_ACCESS", "Reader required.", 503),
    );
    const { app, close } = hosted();
    const response = await request(app)
      .post("/api/query")
      .set("Host", "catalog.example.org")
      .set("Origin", "https://catalog.example.org")
      .set("Authorization", bearer)
      .send(query)
      .expect(503);
    expect(response.body.error.code).toBe("DATABASE_ACCESS");
    expect(client).not.toHaveBeenCalled();
    await close();
  });
  it("returns a retry delay when busy and releases the slot on failure", async () => {
    let reject!: (err: Error) => void;
    const gate = fakeConnection()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_, fail) => {
            reject = fail;
          }),
      )
      .mockRejectedValue(new AppError("DATABASE_CONNECTION", "Offline", 502));
    const { app, close } = createApp({ ...cfg, LIVE_CONCURRENCY: 1 });
    const send = () =>
      request(app).post("/api/query").set("Authorization", bearer).send(query);
    const held = send().then((r) => r);
    await vi.waitFor(() => expect(gate).toHaveBeenCalledOnce());
    const busy = await send().expect(429);
    expect(busy.body.error.code).toBe("BUSY");
    expect(busy.headers["retry-after"]).toBe("5");
    reject(new AppError("DATABASE_CONNECTION", "Offline", 502));
    expect((await held).status).toBe(502);
    await send().expect(502);
    expect(gate).toHaveBeenCalledTimes(2);
    await close();
  });
  it("stops after an upstream timeout", async () => {
    fakeConnection();
    const parse = vi
      .fn()
      .mockRejectedValue(new OpenAI.APIConnectionTimeoutError());
    vi.spyOn(model, "createOpenAI").mockReturnValue({
      responses: { parse },
    } as unknown as OpenAI);
    const { app, close } = hosted();
    const r = await request(app)
      .post("/api/query")
      .set("Authorization", bearer)
      .send(query)
      .expect(504);
    expect(r.body.error.code).toBe("OPENAI_TIMEOUT");
    expect(parse).toHaveBeenCalledOnce();
    expect(parse.mock.calls[0][0]).toMatchObject({
      store: false,
      max_output_tokens: 2200,
    });
    await close();
  });
  it("aborts a pending provider call on disconnect and skips review", async () => {
    fakeConnection();
    let signal: AbortSignal | undefined;
    const parse = vi.fn().mockImplementation(
      (_, options) =>
        new Promise((_, reject) => {
          signal = options.signal;
          signal!.addEventListener("abort", () => reject(Error("aborted")), {
            once: true,
          });
        }),
    );
    vi.spyOn(model, "createOpenAI").mockReturnValue({
      responses: { parse },
    } as unknown as OpenAI);
    const { app, close } = hosted();
    const call = request(app)
      .post("/api/query")
      .set("Authorization", bearer)
      .send(query);
    call.end(() => {});
    await vi.waitFor(() => expect(signal).toBeDefined());
    call.abort();
    await vi.waitFor(() => expect(signal?.aborted).toBe(true));
    expect(parse).toHaveBeenCalledOnce();
    await close();
  });
});

describe("Alternative filters", () => {
  const check = (where: string, question: string) =>
    prepareCandidate(
      {
        status: "generated",
        cypher:
          "MATCH (p:Product) WHERE " + where + " RETURN p.id AS id LIMIT 5",
        parameters: [],
        clarification: null,
        explanation: "test",
      },
      loadSchema(cfg),
      100,
      question,
    );
  it("requires stock on every alternative", () => {
    expect(() =>
      check(
        "p.rating > 4 AND p.inStock = true OR p.reviewCount > 90",
        "In-stock laptops",
      ),
    ).toThrow("stock");
    expect(
      check(
        "(p.rating > 4 OR p.reviewCount > 90) AND p.inStock = true",
        "In-stock laptops",
      ).limit,
    ).toBe(5);
  });
  it("keeps the same budget on every alternative", () => {
    expect(() =>
      check("p.price < 5000 OR p.reviewCount > 90", "Phones under ₹5000"),
    ).toThrow("price");
  });
  it("keeps both endpoints in each branch of a price range", () => {
    const q = "Phones or tablets between ₹10k and ₹20k";
    expect(() => check("p.price >= 10000 OR p.price <= 20000", q)).toThrow(
      "price",
    );
    expect(check("p.price >= 10000 AND p.price <= 20000", q).limit).toBe(5);
    expect(() =>
      check("p.price < 50000", "Laptops priced exactly ₹50,000"),
    ).toThrow("price");
  });
  it("allows two separate budgets only when both are present", () => {
    const q = "Phones under ₹10k or over ₹20k";
    expect(check("p.price < 10000 OR p.price > 20000", q).limit).toBe(5);
    expect(() =>
      check("p.price < 10000 OR p.price > 20000 OR p.price = 15000", q),
    ).toThrow("price");
  });
  it("bounds the number of filter combinations", () => {
    expect(() =>
      check(
        Array(6).fill("(p.rating >= 4 OR p.reviewCount > 90)").join(" AND "),
        "Find phones",
      ),
    ).toThrow("alternatives");
  });
});

it.runIf(process.env.GRAPHQUERY_TEST_READER === "1")(
  "handles three simultaneous HTTP searches against the real reader with saved model output",
  async () => {
    const fixture = JSON.parse(readFileSync("docs/phase7-results.json", "utf8"))
      .records[0];
    const parse = vi.fn().mockImplementation(async (payload) => ({
      status: "completed",
      output: [],
      output_parsed:
        payload.text.format.name === "cypher_review"
          ? fixture.review
          : fixture.generation,
    }));
    vi.spyOn(model, "createOpenAI").mockReturnValue({
      responses: { parse },
    } as unknown as OpenAI);
    const { app, close } = createApp(
      loadConfig({
        ...process.env,
        APP_MODE: "live",
        OPENAI_API_KEY: "unused",
        LIVE_ACCESS_CODE: cfg.LIVE_ACCESS_CODE,
        LIVE_CONCURRENCY: "3",
      }),
    );
    try {
      const responses = await Promise.all(
        [0, 1, 2].map(() =>
          request(app)
            .post("/api/query")
            .set("Authorization", bearer)
            .send({ question: fixture.question }),
        ),
      );
      for (const r of responses) {
        expect(r.status, r.body.error?.code).toBe(200);
        expect(r.body.result.rows.map((row: unknown[]) => row[0])).toEqual(
          fixture.answer,
        );
      }
      expect(parse).toHaveBeenCalledTimes(6);
    } finally {
      await close();
    }
  },
  30000,
);
