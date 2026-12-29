import type OpenAI from "openai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { reserveSearch } from "../backend/src/services/budget.js";
import { createApp } from "../backend/src/app.js";
import { assertLiveConfig, loadConfig } from "../backend/src/config.js";
import * as models from "../backend/src/services/openai.js";
import * as catalog from "../backend/src/services/embedded.js";
import { AppError } from "../backend/src/errors.js";

const cfg = loadConfig({
  APP_MODE: "live",
  CATALOG_SOURCE: "embedded",
  OPENAI_API_KEY: "fixture",
});
const reserve = () => reserveSearch(new AbortController().signal);
const store = vi.fn();
const endpoint = "https://test-only.upstash.io";
beforeEach(() => {
  vi.stubEnv("KV_REST_API_URL", endpoint);
  vi.stubEnv("KV_REST_API_TOKEN", "test-only");
  vi.stubGlobal("fetch", store);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  store.mockReset();
});
describe("Daily allowance", () => {
  it("accepts slot 100 and blocks the next request", async () => {
    store
      .mockResolvedValueOnce(Response.json({ result: 100 }))
      .mockResolvedValueOnce(Response.json({ result: 0 }));
    await reserve();
    await expect(reserve()).rejects.toMatchObject({
      code: "DAILY_LIMIT",
      httpStatus: 429,
    });
    const [url, options] = store.mock.calls[0];
    expect(url).toBe(endpoint);
    expect(JSON.parse(options.body)).toEqual([
      "EVAL",
      expect.any(String),
      1,
      expect.stringMatching(/^graphquery:usage:\d{4}-\d{2}-\d{2}$/),
      100,
    ]);
  });
  it("starts a fresh shared key at midnight UTC", async () => {
    store.mockImplementation(async () => Response.json({ result: 1 }));
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-31T23:59:59Z"));
      await reserve();
      vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));
      await reserve();
      expect(
        store.mock.calls.map(([, opts]) => JSON.parse(opts.body)[3]),
      ).toEqual(["graphquery:usage:2026-12-31", "graphquery:usage:2027-01-01"]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("stops on a malformed counter or storage outage without retrying", async () => {
    for (const result of [null, "1", 101, -1, 1.5]) {
      store.mockResolvedValueOnce(Response.json({ result }));
      await expect(reserve()).rejects.toMatchObject({
        code: "BUDGET_UNAVAILABLE",
      });
    }
    store.mockRejectedValueOnce(Error());
    await expect(reserve()).rejects.toMatchObject({
      code: "BUDGET_UNAVAILABLE",
    });
    expect(store).toHaveBeenCalledTimes(6);
  });
  it("never transmits credentials to an unrecognized host", async () => {
    vi.stubEnv("KV_REST_API_URL", "https://not.upstash.io.example.com");
    await expect(reserve()).rejects.toMatchObject({
      code: "BUDGET_UNAVAILABLE",
    });
    expect(store).not.toHaveBeenCalled();
  });
});
describe("Public hosted catalog", () => {
  it("uses one generation call and one daily slot for a public search", async () => {
    store.mockResolvedValueOnce(Response.json({ result: 1 }));
    const cypher =
      "MATCH (p:Product) RETURN p.id AS id ORDER BY id ASC LIMIT $limit";
    const parse = vi.fn().mockResolvedValueOnce({
      status: "completed",
      output: [],
      output_parsed: {
        status: "generated",
        cypher,
        parameters: [{ name: "limit", type: "number", value: 2 }],
        explanation: "First two product IDs.",
        clarification: null,
      },
    });
    vi.spyOn(models, "createOpenAI").mockReturnValue({
      responses: { parse },
    } as unknown as OpenAI);
    const db = {
      explain: vi.fn().mockResolvedValue(undefined),
      execute: vi.fn().mockResolvedValue({
        columns: ["id"],
        rows: [["P0001"], ["P0002"]],
      }),
    };
    vi.spyOn(catalog, "embeddedCatalog").mockReturnValue({
      connect: async () => db,
      close: async () => {},
    });
    const { app, close } = createApp(cfg, undefined, { hosted: true });
    try {
      const { body } = await request(app)
        .post("/api/query")
        .send({ question: "Show the first two product IDs in ascending order." })
        .expect(200);
      expect(store).toHaveBeenCalledOnce();
      expect(parse).toHaveBeenCalledOnce();
      expect(parse.mock.calls[0][0].text.format.name).toBe("cypher_generation");
      expect(body).not.toHaveProperty("review");
      expect(body.status).toBe("success");
      expect(body.rowCount).toBe(2);
      expect(db.explain).toHaveBeenCalledWith({
        cypher,
        parameters: { limit: 2 },
        limit: 2,
      });
      expect(db.execute).toHaveBeenCalledOnce();
      expect(db.execute.mock.calls[0][0]).toBe(db.explain.mock.calls[0][0]);
    } finally {
      await close();
    }
  });
  it("allows anonymous hosted search and rejects external database credentials", () => {
    expect(() => assertLiveConfig(cfg, true)).not.toThrow();
    expect(() => assertLiveConfig(cfg)).toThrow();
    for (const change of [
      { NEO4J_USERNAME: "importer" },
      { NEO4J_PASSWORD: "writer" },
      { NEO4J_URI: "neo4j+s://example.com" },
      { OPENAI_API_KEY: "" },
    ])
      expect(() => assertLiveConfig({ ...cfg, ...change }, true)).toThrow();
  });
  it("checks input and origin before the shared allowance and model", async () => {
    const client = vi.spyOn(models, "createOpenAI");
    const { app, close } = createApp(cfg, undefined, { hosted: true });
    const send = () => request(app).post("/api/query");
    const valid = { question: "Find headphones under 4000" };
    await request(app)
      .get("/api/health")
      .expect(200)
      .expect((r) =>
        expect(r.body).toMatchObject({
          requiresAccessCode: false,
          dailyLimit: 100,
          mode: "live",
        }),
      );
    await send()
      .set("Origin", "https://unrelated.example.org")
      .send(valid)
      .expect(403);
    await send().send({}).expect(400);
    expect(store).not.toHaveBeenCalled();
    store
      .mockResolvedValueOnce(Response.json({ result: 0 }))
      .mockRejectedValueOnce(Error());
    await send()
      .send(valid)
      .expect(429)
      .expect((r) => expect(r.body.error.code).toBe("DAILY_LIMIT"));
    await send().send(valid).expect(503);
    expect(client).not.toHaveBeenCalled();
    await close();
  });
  it("uses all 100 slots from one IP and shares the cap with other IPs", async () => {
    // Stop after the reservation. Never run Java or make a real model call.
    const connect = vi
      .fn()
      .mockRejectedValue(new AppError("DATABASE_CONNECTION", "Test stop", 502));
    vi.spyOn(catalog, "embeddedCatalog").mockReturnValue({
      connect,
      close: async () => {},
    });
    const { app, close } = createApp(cfg, undefined, { hosted: true });
    let used = 0;
    store.mockImplementation(async () =>
      Response.json({ result: used < 100 ? ++used : 0 }),
    );
    const send = (ip: string) =>
      request(app)
        .post("/api/query")
        .set("X-Vercel-Forwarded-For", ip)
        .send({ question: "headphones" });
    for (let i = 0; i < 100; i++) {
      const response = await send("192.0.2.1").expect(502);
      expect(response.headers.ratelimit).toBeUndefined();
    }
    const response = await send("192.0.2.2").expect(429);
    expect(response.body.error.code).toBe("DAILY_LIMIT");
    expect(connect).toHaveBeenCalledTimes(100);
    const commands = store.mock.calls.map(([, opts]) => opts.body);
    expect(new Set(commands).size).toBe(1);
    expect(commands[0]).not.toContain("192.0.2.");
    await close();
  });
});
