import { z } from "zod";
import { AppError } from "./errors.js";
const settings = z.object({
  APP_MODE: z.enum(["demo", "live"]).default("demo"),
  CATALOG_SOURCE: z.enum(["driver", "embedded"]).default("driver"),
  MAX_RESULT_ROWS: z.coerce.number().int().min(1).max(1000).default(100),
  NEO4J_QUERY_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(60000)
    .default(10000),
  LIVE_ACCESS_CODE: z.string().default(""),
  LIVE_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(3),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  FRONTEND_ORIGIN: z.string().url().default("http://127.0.0.1:5173"),
  OPENAI_API_KEY: z.string().default(""),
  OPENAI_GENERATION_MODEL: z.string().default("gpt-6-luna"),
  OPENAI_VALIDATION_MODEL: z.string().default("gpt-6-luna"),
  NEO4J_URI: z.string().default(""),
  NEO4J_USERNAME: z.string().default(""),
  NEO4J_PASSWORD: z.string().default(""),
  NEO4J_DATABASE: z.string().default(""),
  GRAPH_SCHEMA_PATH: z.string().default("backend/config/live-schema.json"),
});
export type Config = z.infer<typeof settings>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return settings.parse(env);
}
export function assertLiveConfig(config: Config, hosted = false) {
  if (
    config.CATALOG_SOURCE === "driver" &&
    (hosted || config.LIVE_ACCESS_CODE) &&
    (!/^[!-~]{24,128}$/.test(config.LIVE_ACCESS_CODE) ||
      [config.OPENAI_API_KEY, config.NEO4J_PASSWORD].includes(
        config.LIVE_ACCESS_CODE,
      ))
  ) {
    throw new AppError(
      "LIVE_CONFIGURATION",
      "Live access is not configured. Contact the project owner.",
      503,
    );
  }
  if (config.CATALOG_SOURCE === "embedded") {
    if (
      !hosted ||
      !config.OPENAI_API_KEY.trim() ||
      !config.OPENAI_GENERATION_MODEL.trim() ||
      !config.OPENAI_VALIDATION_MODEL.trim() ||
      config.GRAPH_SCHEMA_PATH !== "backend/config/live-schema.json" ||
      config.NEO4J_URI ||
      config.NEO4J_PASSWORD ||
      config.NEO4J_USERNAME ||
      config.NEO4J_DATABASE
    ) {
      throw new AppError(
        "LIVE_CONFIGURATION",
        "Check the hosted catalog settings.",
        503,
      );
    }
    return;
  }
  if (hosted && !isDatabaseUri(config.NEO4J_URI, true)) {
    throw new AppError(
      "LIVE_CONFIGURATION",
      "Hosted search requires a remote TLS-protected reader.",
      503,
    );
  }
  const keys = [
    "OPENAI_API_KEY",
    "OPENAI_GENERATION_MODEL",
    "OPENAI_VALIDATION_MODEL",
    "NEO4J_URI",
    "NEO4J_USERNAME",
    "NEO4J_PASSWORD",
    "NEO4J_DATABASE",
    "GRAPH_SCHEMA_PATH",
  ] as const;
  const missing = keys.filter((key) => !config[key].trim());
  if (missing.length)
    throw new AppError(
      "LIVE_CONFIGURATION",
      `Live mode needs: ${missing.join(", ")}. Configure server .env and restart.`,
      503,
    );
  if (config.NEO4J_DATABASE.trim().toLowerCase() === "system")
    throw new AppError(
      "LIVE_CONFIGURATION",
      "Select the catalog database.",
      503,
    );
  if (!isDatabaseUri(config.NEO4J_URI))
    throw new AppError(
      "LIVE_CONFIGURATION",
      "Use a Neo4j or Bolt URI with verified TLS outside localhost and separate credentials.",
      503,
    );
}

function isDatabaseUri(value: string, remoteOnly = false) {
  try {
    const uri = new URL(value);
    if (
      !uri.hostname ||
      uri.username ||
      uri.password ||
      uri.hash ||
      (uri.pathname && uri.pathname !== "/")
    )
      return false;
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(uri.hostname);
    if (remoteOnly && local) return false;
    return (
      ["neo4j+s:", "bolt+s:"].includes(uri.protocol) ||
      (local && ["neo4j:", "bolt:"].includes(uri.protocol))
    );
  } catch {
    return false;
  }
}
