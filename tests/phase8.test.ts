import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import type { Driver } from "neo4j-driver";
import { createApp } from "../backend/src/app.js";
import { loadConfig } from "../backend/src/config.js";
import { AppError } from "../backend/src/errors.js";
import * as graph from "../backend/src/services/neo4j.js";
import * as provider from "../backend/src/services/openai.js";

const settings = loadConfig({
  APP_MODE: "live",
  NEO4J_URI: "bolt://127.0.0.1:7687",
  NEO4J_DATABASE: "neo4j",
  NEO4J_USERNAME: "test",
  NEO4J_PASSWORD: "testing",
  OPENAI_API_KEY: "unused",
  LIVE_ACCESS_CODE: "temporary-test-value-1234567",
});
const local = () =>
  createApp(settings, undefined, { presentation: true, cloudflare: true });
afterEach(() => vi.restoreAllMocks());

describe("Classroom link", () => {
  it("requires a separate code, live mode and the local database", () => {
    for (const overrides of [
      { LIVE_ACCESS_CODE: "" },
      { APP_MODE: "demo" as const },
      { NEO4J_URI: "neo4j+s://example.org" },
    ]) {
      expect(() =>
        createApp({ ...settings, ...overrides }, undefined, {
          presentation: true,
        }),
      ).toThrow();
    }
    expect(() =>
      createApp(settings, undefined, { hosted: true, presentation: true }),
    ).toThrow();
  });
  it("never puts private credentials on the page or the health endpoint", async () => {
    const { app } = local();
    const health = await request(app).get("/api/health").expect(200);
    expect(health.body.requiresAccessCode).toBe(true);
    expect(health.headers["x-robots-tag"]).toContain("noindex");
    for (const secret of [
      settings.LIVE_ACCESS_CODE,
      settings.NEO4J_URI,
      settings.NEO4J_PASSWORD,
      settings.OPENAI_API_KEY,
    ])
      expect(health.text).not.toContain(secret);
    for (const path of [
      "/.env",
      "/.local-graphquery/access-code.txt",
      "/api/../.env.import",
      "/api/execute",
      "/backend/config/live-schema.json",
    ])
      await request(app).get(path).expect(404);
    const driver = vi.spyOn(graph, "createDriver");
    await request(app)
      .post("/api/query")
      .send({ question: "headphones" })
      .expect(401);
    await request(app)
      .post("/api/query")
      .set("Origin", "http://127.0.0.1:5173")
      .set("Authorization", "Bearer " + settings.LIVE_ACCESS_CODE)
      .send({ question: "headphones" })
      .expect(403);
    expect(driver).not.toHaveBeenCalled();
  });
  it("caps accepted requests for the whole session across visitors, including failed operations", async () => {
    const { app, close } = local();
    vi.spyOn(graph, "createDriver").mockReturnValue({
      close: async () => {},
    } as unknown as Driver);
    const db = vi
      .spyOn(graph, "requireReadOnlyAccess")
      .mockRejectedValue(
        new AppError("DATABASE_ACCESS", "Read-only access required.", 503),
      );
    const providerSpy = vi.spyOn(provider, "createOpenAI");
    const attempt = (i: number) =>
      request(app)
        .post("/api/query")
        .set("CF-Connecting-IP", "192.0.2." + i)
        .set("Host", "protected.example.org")
        .set("Origin", "https://protected.example.org")
        .set("Authorization", "Bearer " + settings.LIVE_ACCESS_CODE);
    await attempt(1).send({}).expect(400);
    for (let i = 1; i <= 40; i++)
      await attempt(i).send({ question: "headphones" }).expect(503);
    const blocked = await attempt(41).send({ question: "more" }).expect(429);
    expect(blocked.body.error.code).toBe("SESSION_LIMIT");
    expect(db).toHaveBeenCalledTimes(40);
    expect(providerSpy).not.toHaveBeenCalled();
    await close();
  });
  it("uses only the deployment's visitor header for the rate limit", async () => {
    const { app } = local();
    for (let i = 1; i <= 20; i++)
      await request(app)
        .post("/api/query")
        .set("CF-Connecting-IP", "192.0.2.1")
        .set("X-Forwarded-For", "192.0.2." + i)
        .send({})
        .expect(401);
    await request(app)
      .post("/api/query")
      .set("CF-Connecting-IP", "192.0.2.1")
      .send({})
      .expect(429);
    await request(app)
      .post("/api/query")
      .set("CF-Connecting-IP", "192.0.2.2")
      .send({})
      .expect(401);
  });
});

// Keep the first build usable before a release and after an unrelated update.
describe("Presentation page integrity", () => {
  const page =
    '<script type="module" crossorigin src="/assets/index-H1.js"></script><link rel="stylesheet" crossorigin href="/assets/index-H2.css">';
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("node:fs");
    vi.resetModules();
  });
  async function check(data: string, cors = "*") {
    vi.resetModules();
    vi.doMock("node:fs", () => ({
      readFileSync: (path: string) =>
        path.endsWith(".html") ? page : Buffer.from("known local build"),
    }));
    const fetch = vi.fn(
      async () =>
        new Response(data, {
          headers: { "Access-Control-Allow-Origin": cors },
        }),
    );
    vi.stubGlobal("fetch", fetch);
    const { presentationPage } = await import("../backend/src/presentation.js");
    const response = await presentationPage();
    expect(fetch).toHaveBeenCalledTimes(2);
    return response;
  }
  it("uses pinned scripts and styles, restricting API requests to the same site", async () => {
    const result = await check("known local build");
    expect(result?.html.match(/integrity="sha384-/g)).toHaveLength(2);
    expect(result?.policy).toContain("connect-src 'self'");
    expect(result?.html).toContain(
      'src="https://miniproject-one-pink.vercel.app/assets/',
    );
  });
  it("falls back to the local bundle on mismatched or inaccessible assets", async () => {
    expect(await check("different build")).toBeUndefined();
    expect(
      await check("known local build", "https://private.example.org"),
    ).toBeUndefined();
  });
});
