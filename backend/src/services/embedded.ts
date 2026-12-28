import { spawn } from "node:child_process";
import { mkdtemp, rm, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { createInterface } from "node:readline";
import { extract } from "tar";
import { z } from "zod";
import type { Database, Candidate } from "../contracts.js";
import { AppError } from "../errors.js";

const table = z.object({
  columns: z.array(z.string()),
  rows: z.array(z.array(z.unknown())),
});
const unavailable = () =>
  new AppError(
    "DATABASE_CONNECTION",
    "The read-only catalog could not start. Please retry shortly.",
    503,
  );

// One isolated, non-networked database per warm function. Concurrent HTTP
// requests share the boot promise. A worker processes messages in FIFO order.
export function embeddedCatalog(timeoutMs: number) {
  let worker: ReturnType<typeof start> | undefined;
  async function start() {
    const dir = await mkdtemp(join(tmpdir(), "graphquery-"));
    const cleanup = () =>
      rm(dir, { recursive: true, force: true }).catch(() => {});
    try {
      await extract({
        file: resolve("dist/catalog/neo4j.tgz"),
        cwd: dir,
        strict: true,
      });
      const java = join(dir, "runtime/bin/java");
      await chmod(java, 0o700);
      const child = spawn(
        java,
        [
          "-Xmx384m",
          "-XX:ActiveProcessorCount=2",
          "-XX:TieredStopAtLevel=1",
          "-Dfile.encoding=UTF-8",
          "-Djava.io.tmpdir=" + dir,
          "--add-opens=java.base/java.nio=ALL-UNNAMED",
          "--add-opens=java.base/java.io=ALL-UNNAMED",
          "--add-opens=java.base/sun.nio.ch=ALL-UNNAMED",
          "-cp",
          "classes:lib/*",
          "Catalog",
          "read",
          join(dir, "home"),
          String(timeoutMs),
        ],
        {
          cwd: dir,
          env: { HOME: dir, LANG: "C.UTF-8" },
          stdio: ["pipe", "pipe", "ignore"],
        },
      );
      const lines = createInterface({ input: child.stdout });
      const pending: { finish: (value: unknown) => void; fail: () => void }[] =
        [];
      let stopped = false;
      const stop = () => {
        if (stopped) return;
        stopped = true;
        worker = undefined;
        for (const item of pending.splice(0)) item.fail();
        if (child.exitCode === null) child.kill("SIGKILL");
      };
      child.on("error", stop);
      child.stdin.on("error", stop);
      child.once("close", () => {
        stop();
        void cleanup();
      });
      lines.on("line", (line) => {
        try {
          const value = JSON.parse(line);
          const item = pending.shift();
          if (!item) return stop();
          item.finish(value);
        } catch {
          stop();
        }
      });
      function receive(ms: number) {
        return new Promise<unknown>((done, fail) => {
          if (stopped) return fail(unavailable());
          const timer = setTimeout(stop, ms);
          pending.push({
            finish: (value) => {
              clearTimeout(timer);
              done(value);
            },
            fail: () => {
              clearTimeout(timer);
              fail(unavailable());
            },
          });
        });
      }
      const ready = await receive(30000);
      if (!z.object({ ready: z.literal(true) }).safeParse(ready).success) {
        stop();
        throw unavailable();
      }
      async function run(action: "explain" | "execute", candidate: Candidate) {
        if (stopped) throw unavailable();
        const response = receive(timeoutMs + 10000);
        child.stdin.write(JSON.stringify({ action, ...candidate }) + "\n");
        const value = await response;
        if (
          action === "explain" &&
          z.object({ planned: z.literal(true) }).safeParse(value).success
        )
          return { columns: [], rows: [] };
        const parsed = table.safeParse(value);
        if (
          action === "execute" &&
          parsed.success &&
          parsed.data.rows.length <= candidate.limit
        )
          return parsed.data;
        const err = z
          .object({
            error: z.enum([
              "QUERY_RESTRICTED",
              "SCHEMA_MISMATCH",
              "RESULT_LIMIT",
              "DATABASE_PLANNING",
              "DATABASE_EXECUTION",
            ]),
          })
          .safeParse(value);
        throw new AppError(
          err.success ? err.data.error : "DATABASE_EXECUTION",
          "Neo4j could not verify or run this search. Try a simpler question.",
          422,
        );
      }
      const database: Database = {
        explain: async (c) => {
          await run("explain", c);
        },
        execute: (c) => run("execute", c),
      };
      return { database, close: () => child.stdin.end() };
    } catch (error) {
      await cleanup();
      console.error(
        "Catalog startup failed",
        (error as NodeJS.ErrnoException)?.code ?? "BOOT",
      );
      throw unavailable();
    }
  }
  return {
    async connect() {
      worker ??= start().catch((err) => {
        worker = undefined;
        throw err;
      });
      return (await worker).database;
    },
    async close() {
      (await worker)?.close();
    },
  };
}
