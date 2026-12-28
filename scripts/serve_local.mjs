// Development launcher for this Mac. Keep Java out of the terminal's
// foreground process group so Ctrl+C allows a clean Neo4j shutdown.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { parse } from "dotenv";
import { createApp } from "../dist/server/backend/src/app.js";
import {
  loadConfig,
  assertLiveConfig,
} from "../dist/server/backend/src/config.js";
import {
  createDriver,
  requireReadOnlyAccess,
} from "../dist/server/backend/src/services/neo4j.js";

const presentation = process.argv.includes("--present");
const config = loadConfig({
  ...parse(readFileSync(".env")),
  ...process.env,
  APP_MODE: "live",
  ...(presentation
    ? { LIVE_ACCESS_CODE: randomBytes(24).toString("base64url") }
    : {}),
});
assertLiveConfig(config);
if (
  !config.NEO4J_URI.startsWith("bolt://127.0.0.1:") ||
  config.NEO4J_DATABASE !== "neo4j"
)
  throw Error("Use npm run live with the Phase 4 local database settings.");

const helper = "scripts/local_neo4j.sh";
const { app, close } = createApp(config, undefined, {
  presentation,
  cloudflare: process.argv.includes("--cloudflare"),
});
let db, server;
const shutdown = new AbortController();
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(signal, () => shutdown.abort());

try {
  if (spawnSync("sh", [helper, "status"], { stdio: "ignore" }).status !== 0) {
    const { PATH, HOME, LANG } = process.env;
    db = spawn("sh", [helper, "console"], {
      detached: true,
      env: { PATH, HOME, LANG },
      stdio: ["ignore", "pipe", "pipe"],
    });
    db.stdout.resume();
    db.stderr.resume();
    db.on("exit", () => {
      if (!shutdown.signal.aborted) {
        console.error(
          "Neo4j stopped unexpectedly. Check the local database logs.",
        );
        process.exitCode = 1;
        shutdown.abort();
      }
    });
    console.log("Starting the local catalog…");
  }
  const driver = createDriver(config);
  try {
    for (let i = 0; !shutdown.signal.aborted; i++) {
      try {
        await requireReadOnlyAccess(driver, config);
        break;
      } catch (e) {
        if (e.code !== "DATABASE_CONNECTION" || i >= 29) throw e;
        await delay(1000);
      }
    }
  } finally {
    await driver.close();
  }
  if (!shutdown.signal.aborted) {
    server = app.listen(presentation ? 0 : config.PORT, "127.0.0.1");
    await once(server, "listening");
    if (presentation) {
      const { share } = await import("./phase8/share.mjs");
      await share(server.address().port, config.LIVE_ACCESS_CODE, shutdown);
    } else {
      console.log(
        `Read-only catalog verified. Open http://127.0.0.1:${config.PORT} (Ctrl+C to stop).`,
      );
      if (!shutdown.signal.aborted) await once(shutdown.signal, "abort");
    }
  }
} catch (err) {
  if (!shutdown.signal.aborted) {
    console.error(
      err.code === "EADDRINUSE"
        ? "The web port is busy. Stop the other GraphQuery server."
        : presentation
          ? "Could not start or maintain a protected link. Check the network, the catalog and any existing presentation. See docs/PHASE_8_DEPLOYMENT.md."
          : "Check your local database and read-only settings.",
    );
    process.exitCode = 1;
  }
} finally {
  shutdown.abort();
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
  await close();
  if (db && db.exitCode === null && db.signalCode === null) {
    console.log("Stopping the local catalog…");
    const exit = once(db, "exit");
    db.kill("SIGTERM");
    await exit;
  }
}
