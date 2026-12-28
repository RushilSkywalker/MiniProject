import express from "express";
import { timingSafeEqual } from "node:crypto";
import cors from "cors";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { isIP } from "node:net";
import { readFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";
import { resolve } from "node:path";
import { z } from "zod";
import type { Driver } from "neo4j-driver";
import { assertLiveConfig, type Config } from "./config.js";
import { AppError, publicError } from "./errors.js";
import { loadSchema } from "./services/schema.js";
import { demoAdapters } from "./demo/adapters.js";
import { examples, specialExamples } from "./demo/fixtures.js";
import { createOpenAI, type UsageObserver } from "./services/openai.js";
import { catalogExamples } from "./services/catalog.js";
import { liveGenerator } from "./services/generation.js";
import { liveReviewer } from "./services/review.js";
import {
  createDriver,
  neo4jDatabase,
  requireReadOnlyAccess,
} from "./services/neo4j.js";
import { runWorkflow } from "./services/workflow.js";
import { presentationPage } from "./presentation.js";
import { embeddedCatalog } from "./services/embedded.js";
import { dailyLimit, reserveSearch } from "./services/budget.js";
const requestSchema = z
  .object({
    question: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .refine((q) => !/[\p{Cc}]/u.test(q.replace(/[\r\n\t]/g, ""))),
  })
  .strict();
export function createApp(
  config: Config,
  onUsage?: UsageObserver,
  { hosted = false, presentation = false, cloudflare = false } = {},
) {
  const live = config.APP_MODE === "live";
  const embedded =
    hosted && live && config.CATALOG_SOURCE === "embedded"
      ? embeddedCatalog(config.NEO4J_QUERY_TIMEOUT_MS)
      : undefined;
  if (presentation) {
    if (
      !live ||
      hosted ||
      !config.LIVE_ACCESS_CODE ||
      !/^bolt:\/\/127\.0\.0\.1:\d+$/.test(config.NEO4J_URI)
    )
      throw new Error(
        "A presentation needs a project access code and the local live catalog.",
      );
    assertLiveConfig(config);
  }
  // Only the hosted snapshot reserves from the shared daily allowance.
  // Keep access controls on private connections to other databases.
  const restricted =
    live && !embedded && (hosted || presentation || !!config.LIVE_ACCESS_CODE);
  let searchesLeft = 40;
  let client: ReturnType<typeof createOpenAI> | undefined;
  let cachedSchema: ReturnType<typeof loadSchema> | undefined;
  let active = 0;
  const app = express();
  let driver: Driver | undefined;
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "no-referrer");
    res.set(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
    );
    next();
  });
  if (!hosted && !presentation)
    app.use(cors({ origin: config.FRONTEND_ORIGIN }));
  if (presentation)
    app.use((_req, res, next) => {
      res.set("X-Robots-Tag", "noindex, nofollow");
      res.set("Cache-Control", "no-store");
      next();
    });
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const errorBody = (code: string, message: string) => ({
    ok: false,
    mode: config.APP_MODE,
    status: "error",
    message,
    error: { code, message },
    elapsedMs: 0,
  });
  if (!embedded)
    app.use(
      "/api/query",
      rateLimit({
        windowMs: 60000,
        limit: 20,
        keyGenerator: (req) => {
          // Only trust the proxy belonging to the selected deployment target.
          const visitor = hosted
            ? req.get("x-vercel-forwarded-for")
            : presentation && cloudflare
              ? req.get("cf-connecting-ip")
              : undefined;
          return ipKeyGenerator(
            visitor && isIP(visitor)
              ? visitor
              : (req.socket.remoteAddress ?? "127.0.0.1"),
          );
        },
        standardHeaders: "draft-8",
        legacyHeaders: false,
        handler: (_req, res) => {
          res
            .status(429)
            .json(
              errorBody(
                "RATE_LIMIT",
                "Too many requests. Wait a minute and try again.",
              ),
            );
        },
      }),
    );
  app.use(
    "/api/query",
    (req, res, next) => {
      // Browser searches should originate from this site.
      const origin = req.get("origin");
      if (
        origin &&
        origin !== "https://" + req.get("host") &&
        (hosted ||
          presentation ||
          (origin !== config.FRONTEND_ORIGIN &&
            origin !== "http://" + req.get("host")))
      ) {
        res
          .status(403)
          .json(errorBody("ORIGIN", "Use the search form on this site."));
        return;
      }
      if (restricted) {
        const incoming = Buffer.from(req.get("authorization") ?? "");
        const expected = Buffer.from("Bearer " + config.LIVE_ACCESS_CODE);
        if (
          !config.LIVE_ACCESS_CODE ||
          incoming.length !== expected.length ||
          !timingSafeEqual(incoming, expected)
        ) {
          res
            .status(401)
            .json(
              errorBody(
                "ACCESS_CODE",
                "Enter the project access code and try again.",
              ),
            );
          return;
        }
      }
      next();
    },
    express.json({ limit: "16kb", inflate: false }),
  );
  function ready() {
    if (live) assertLiveConfig(config, hosted);
    return (cachedSchema ??= loadSchema(config));
  }
  app.get("/api/health", (_req, res) => {
    try {
      const schema = ready();
      res.json({
        ok: true,
        mode: config.APP_MODE,
        configured: true,
        requiresAccessCode: restricted,
        ...(embedded ? { dailyLimit } : {}),
        connectivity: "not_checked",
        schemaName: schema.name,
        maxRows: config.MAX_RESULT_ROWS,
        examples:
          config.APP_MODE === "demo"
            ? examples
            : schema.profile === "catalog"
              ? catalogExamples
              : [],
        specialExamples: config.APP_MODE === "demo" ? specialExamples : [],
      });
    } catch (error) {
      const safe = publicError(error);
      res
        .status(503)
        .json({ ...errorBody(safe.code, safe.message), configured: false });
    }
  });
  app.post("/api/query", async (req, res) => {
    const input = requestSchema.safeParse(req.body);
    if (!input.success) {
      res
        .status(400)
        .json(
          errorBody(
            "INVALID_INPUT",
            "Send only an English question between 1 and 1,000 characters.",
          ),
        );
      return;
    }
    if (presentation && searchesLeft === 0) {
      res
        .status(429)
        .json(
          errorBody(
            "SESSION_LIMIT",
            "This presentation has used all 40 searches. Ask the presenter to start a new session.",
          ),
        );
      return;
    }
    if (live && active >= config.LIVE_CONCURRENCY) {
      res
        .set("Retry-After", "5")
        .status(429)
        .json(
          errorBody(
            "BUSY",
            "All search slots are in use. Try again in a few seconds.",
          ),
        );
      return;
    }
    // Reserve before the first await. An aborted request may still have incurred usage.
    if (presentation) searchesLeft--;
    if (live) active++;
    const abort = new AbortController();
    const cancel = () => abort.abort();
    const deadline = setTimeout(cancel, 85000);
    res.once("close", cancel);
    try {
      const schema = ready();
      let services;
      if (config.APP_MODE === "demo") services = demoAdapters();
      else {
        let database;
        if (embedded) {
          await reserveSearch(abort.signal);
          database = await embedded.connect();
        } else {
          driver ??= createDriver(config);
          await requireReadOnlyAccess(driver, config);
          database = neo4jDatabase(driver, config);
        }
        if (abort.signal.aborted)
          throw new AppError(
            "REQUEST_TIMEOUT",
            "The database took too long to respond.",
            504,
          );
        client ??= createOpenAI(config.OPENAI_API_KEY);
        services = {
          generator: liveGenerator(
            client,
            config.OPENAI_GENERATION_MODEL,
            onUsage,
            abort.signal,
          ),
          reviewer: liveReviewer(
            client,
            config.OPENAI_VALIDATION_MODEL,
            onUsage,
            abort.signal,
          ),
          database,
        };
      }
      const response = await runWorkflow(
        input.data.question,
        schema,
        services,
        config.APP_MODE,
        config.MAX_RESULT_ROWS,
        abort.signal,
      );
      const status = response.error
        ? /TIMEOUT/.test(response.error.code)
          ? 504
          : /AUTH|UNAVAILABLE|CONNECTION|PLANNING|EXECUTION/.test(
                response.error.code,
              )
            ? 502
            : /RATE_LIMIT|QUOTA/.test(response.error.code)
              ? 429
              : 422
        : 200;
      if (!res.destroyed) res.status(status).json(response);
    } catch (error) {
      const safe = publicError(error);
      if (!res.destroyed)
        res.status(safe.httpStatus).json(errorBody(safe.code, safe.message));
    } finally {
      res.off("close", cancel);
      clearTimeout(deadline);
      if (live) active--;
    }
  });
  app.use("/api", (_req, res) => {
    res.status(404).json(errorBody("NOT_FOUND", "API endpoint not found."));
  });
  if (presentation) {
    let page: ReturnType<typeof presentationPage> | undefined;
    app.get("/", async (_req, res, next) => {
      const version = await (page ??= presentationPage());
      if (!version) return next();
      res
        .set("Content-Security-Policy", version.policy)
        .type("html")
        .send(version.html);
    });
    // Only compress public, content-hashed UI assets. No private responses.
    const compressed = new Map<string, Buffer>();
    app.get(
      /^\/assets\/(index-[A-Za-z0-9_-]+\.(?:js|css))$/,
      (req, res, next) => {
        if (
          !req.get("accept-encoding") ||
          req.acceptsEncodings("br", "identity") !== "br"
        )
          return next();
        const name = req.params[0];
        let data = compressed.get(name);
        if (!data) {
          try {
            data = brotliCompressSync(
              readFileSync(resolve("dist/client/assets", name)),
            );
            compressed.set(name, data);
          } catch {
            return next();
          }
        }
        res
          .vary("Accept-Encoding")
          .set("Content-Encoding", "br")
          .set("Cache-Control", "public, max-age=7200, immutable")
          .type(name.endsWith(".css") ? "css" : "js")
          .send(data);
      },
    );
  }
  app.use(express.static(resolve("dist/client")));
  app.get("/", (_req, res) => {
    res.sendFile(resolve("dist/client/index.html"));
  });
  app.use(
    (
      error: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status =
        typeof error === "object" && error && "status" in error
          ? error.status
          : undefined;
      res
        .status(status === 413 ? 413 : 400)
        .json(
          errorBody(
            "INVALID_REQUEST",
            status === 413
              ? "Request body is too large."
              : "Invalid JSON request.",
          ),
        );
    },
  );
  return {
    app,
    close: async () => {
      await embedded?.close();
      await driver?.close();
    },
  };
}
