import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { reserveSearch } from "../backend/src/services/budget.js";
import { createApp } from "../backend/src/app.js";
import { assertLiveConfig, loadConfig } from "../backend/src/config.js";
import * as models from "../backend/src/services/openai.js";

vi.mock("@vercel/blob", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vercel/blob")>()),
  get: vi.fn(),
  put: vi.fn(),
}));
const cfg = loadConfig({
  APP_MODE: "live",
  CATALOG_SOURCE: "embedded",
  OPENAI_API_KEY: "fixture",
  LIVE_ACCESS_CODE: "project-access-code-for-tests-only",
});
const count = (n: string) => ({
  statusCode: 200 as const,
  stream: new Response(n).body!,
  headers: new Headers(),
  blob: {
    etag: "v" + n,
    pathname: "",
    contentType: "text/plain",
    size: n.length,
    uploadedAt: new Date(),
    url: "",
    downloadUrl: "",
    contentDisposition: "",
    cacheControl: "no-store",
  },
});
const reserve = () => reserveSearch(new AbortController().signal);
beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});
describe("Daily allowance", () => {
  it("creates a private counter without overwriting another first request", async () => {
    vi.mocked(get).mockResolvedValueOnce(null);
    await reserve();
    expect(put).toHaveBeenCalledWith(
      expect.stringMatching(/^graphquery\/usage\/\d{4}-\d{2}-\d{2}\.txt$/),
      "1",
      expect.objectContaining({
        allowOverwrite: false,
        access: "private",
        addRandomSuffix: false,
      }),
    );
  });
  it("re-reads a concurrent update and cannot spend the last slot twice", async () => {
    vi.mocked(get)
      .mockResolvedValueOnce(count("39"))
      .mockResolvedValueOnce(count("40"));
    vi.mocked(put).mockRejectedValueOnce(new BlobPreconditionFailedError());
    await expect(reserve()).rejects.toMatchObject({ code: "DAILY_LIMIT" });
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith(
      expect.any(String),
      "40",
      expect.objectContaining({ ifMatch: "v39" }),
    );
    expect(get).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ useCache: false }),
    );
  });
  it("rejects a broken counter or storage outage", async () => {
    vi.mocked(get)
      .mockResolvedValueOnce(count("bad"))
      .mockRejectedValueOnce(Error());
    for (let n = 0; n < 2; n++)
      await expect(reserve()).rejects.toMatchObject({
        code: "BUDGET_UNAVAILABLE",
      });
    expect(put).not.toHaveBeenCalled();
  });
});
describe("Hosted Neo4j snapshot", () => {
  it("requires hosted access and rejects external database credentials", () => {
    expect(() => assertLiveConfig(cfg, true)).not.toThrow();
    expect(() => assertLiveConfig(cfg)).toThrow();
    for (const change of [
      { NEO4J_USERNAME: "importer" },
      { NEO4J_PASSWORD: "writer" },
      { NEO4J_URI: "neo4j+s://example.com" },
      { LIVE_ACCESS_CODE: "" },
      { OPENAI_API_KEY: "" },
    ])
      expect(() => assertLiveConfig({ ...cfg, ...change }, true)).toThrow();
  });
  it("checks identity and input before storage, storage before the model", async () => {
    const client = vi.spyOn(models, "createOpenAI");
    const { app, close } = createApp(cfg, undefined, { hosted: true });
    const send = () => request(app).post("/api/query");
    const valid = { question: "Find headphones under 4000" };
    const auth = "Bearer " + cfg.LIVE_ACCESS_CODE;
    await request(app)
      .get("/api/health")
      .expect(200)
      .expect((r) =>
        expect(r.body).toMatchObject({
          requiresAccessCode: true,
          mode: "live",
        }),
      );
    await send().send(valid).expect(401);
    await send().set("Authorization", auth).send({}).expect(400);
    expect(get).not.toHaveBeenCalled();
    vi.mocked(get)
      .mockResolvedValueOnce(count("40"))
      .mockRejectedValueOnce(Error());
    await send().set("Authorization", auth).send(valid).expect(429);
    await send().set("Authorization", auth).send(valid).expect(503);
    expect(client).not.toHaveBeenCalled();
    await close();
  });
});
