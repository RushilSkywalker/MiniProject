import { afterEach, describe, expect, it, vi } from "vitest";
import type { Driver } from "neo4j-driver";
import request from "supertest";
import { createApp } from "../backend/src/app.js";
import { loadConfig, assertLiveConfig } from "../backend/src/config.js";
import * as graph from "../backend/src/services/neo4j.js";
import * as model from "../backend/src/services/openai.js";

const config = loadConfig({
  APP_MODE: "live",
  NEO4J_URI: "neo4j+s://test.example.org",
  NEO4J_USERNAME: "test-reader",
  NEO4J_PASSWORD: "test-only",
  NEO4J_DATABASE: "catalog",
  OPENAI_API_KEY: "test-only",
});

function sessionMock(access: string, roles: string[], actions: string[] = []) {
  const run = vi.fn();
  for (const results of [["catalog"], [access], [roles], actions]) {
    run.mockResolvedValueOnce({
      records: results.map((item) => ({ get: () => item })),
    });
  }
  const close = vi.fn();
  const driver = {
    session: () => ({ run, close }),
    close: vi.fn(),
  } as unknown as Driver;
  return { driver, close, run };
}

afterEach(() => vi.restoreAllMocks());

describe("Live database access checks", () => {
  it("allows a read-only database and closes the session", async () => {
    const { driver, run, close } = sessionMock("read-only", []);
    await graph.requireReadOnlyAccess(driver, config);
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[1][1]).toEqual({ db: "catalog" });
    expect(close).toHaveBeenCalledOnce();
  });

  it("allows a reader with matching grants", async () => {
    const { driver, run } = sessionMock(
      "read-write",
      ["reader", "PUBLIC"],
      ["match", "access", "execute", "show_constraint", "show_index"],
    );
    await graph.requireReadOnlyAccess(driver, config);
    expect(run).toHaveBeenCalledTimes(4);
    for (const call of run.mock.calls)
      expect(call[2]).toEqual({ timeout: 10000 });
  });

  it.each([
    { roles: ["PUBLIC", "admin"], actions: ["match", "access"] },
    { roles: ["PUBLIC", "reader"], actions: ["match", "access", "write"] },
    { roles: ["reader", "editor"], actions: ["match", "access"] },
    { roles: ["reader"], actions: [] },
    { roles: [], actions: [] },
  ])("rejects unverified permissions %j", async ({ roles, actions }) => {
    const { driver, close } = sessionMock("read-write", roles, actions);
    await expect(
      graph.requireReadOnlyAccess(driver, config),
    ).rejects.toMatchObject({
      code: "DATABASE_ACCESS",
    });
    expect(close).toHaveBeenCalledOnce();
  });

  it("blocks the web request before creating the model client", async () => {
    const { driver } = sessionMock("read-write", [
      "PUBLIC",
      "console_admin_free_test",
    ]);
    vi.spyOn(graph, "createDriver").mockReturnValue(driver);
    const client = vi.spyOn(model, "createOpenAI");
    const app = createApp(config);
    try {
      const response = await request(app.app)
        .post("/api/query")
        .send({ question: "Show phones" });
      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe("DATABASE_ACCESS");
      expect(response.body.result).toBeUndefined();
      expect(client).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it.each([
    ["ServiceUnavailable", "DATABASE_CONNECTION"],
    ["Neo.ClientError.Transaction.TransactionTimedOut", "DATABASE_TIMEOUT"],
    ["Neo.ClientError.Statement.SyntaxError", "DATABASE_ACCESS"],
  ])("keeps %s errors private", async (code, expected) => {
    const close = vi.fn();
    const run = vi
      .fn()
      .mockRejectedValue(
        Object.assign(new Error("private settings"), { code }),
      );
    const driver = { session: () => ({ close, run }) } as unknown as Driver;
    const failure = graph.requireReadOnlyAccess(driver, config);
    await expect(failure).rejects.toMatchObject({ code: expected });
    await expect(failure).rejects.not.toThrow("private settings");
    expect(close).toHaveBeenCalledOnce();
  });

  it.each([
    "neo4j://db.example.org",
    "bolt+ssc://example.org",
    "neo4j+s://u:p@db.example.org",
  ])("rejects invalid remote settings %s", (uri) => {
    expect(() => assertLiveConfig({ ...config, NEO4J_URI: uri })).toThrow(
      "verified TLS",
    );
  });

  it("accepts encrypted Aura and local development targets", () => {
    assertLiveConfig(config);
    assertLiveConfig({ ...config, NEO4J_URI: "bolt://127.0.0.1:7687" });
  });
  it("rejects the system database even on a local server", () => {
    expect(() =>
      assertLiveConfig({ ...config, NEO4J_DATABASE: "SYSTEM" }),
    ).toThrow("catalog database");
  });
});
