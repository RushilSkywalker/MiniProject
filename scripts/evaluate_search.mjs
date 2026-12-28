// Run with npm run evaluate:live. Only fixed synthetic questions leave this machine.
// The expected answers are used after the HTTP response and never sent to a model.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import request from "supertest";
import { createApp } from "../backend/src/app.ts";
import { loadConfig, assertLiveConfig } from "../backend/src/config.ts";
import { loadSchema } from "../backend/src/services/schema.ts";
import { createOpenAI } from "../backend/src/services/openai.ts";
import { liveReviewer } from "../backend/src/services/review.ts";
import { prepareCandidate } from "../backend/src/services/safety.ts";

const read = (path) => readFileSync(path, "utf8");
const answers = JSON.parse(read("database/search_cases.json"));
const data = JSON.parse(read("dataset/dataset.json"));
const product = new Map(data.products.map((p) => [p.id, p]));
const review = new Map(data.reviews.map((r) => [r.id, r]));
const feats = new Map(data.features.map((f) => [f.id, f]));
for (const { productId, featureId } of data.product_features) {
  const f = feats.get(featureId);
  if (["ram", "storage"].includes(f.key))
    product.get(productId)[f.key + "GB"] = f.numberValue;
}
const cases = read("database/sample_queries.cypher")
  .trim()
  .split(";")
  .filter((s) => s.trim())
  .map((s) => {
    const [heading, ...lines] = s.trim().split("\n");
    const [, id, question] = heading.match(/^\/\/ (Q\d+) (.+)$/);
    return { id, question, cypher: lines.join("\n"), ...answers[id] };
  });
if (cases.length !== 19) throw Error("Incomplete reference set");
cases.push(
  {
    id: "P1",
    question:
      "I've got 5k INR. Show available headphones below that with 4+ stars and 100 or more reviews.",
    expected: answers.Q16.expected,
  },
  {
    id: "P2",
    question: "How many notebooks are available with solid state drives?",
    expected: answers.Q11.expected,
  },
  {
    id: "P3",
    question:
      "Show the three cheapest SoundWave brand headphones that are wireless and have noise cancellation.",
    expected: ["P0296", "P0214", "P0211"],
  },
  {
    id: "P4",
    question: "Which three smartphones have the most reviews?",
    expected: ["P0001", "P0002", "P0003"],
  },
  {
    id: "C1",
    question: "Find the best product for me.",
    expected: "clarification_required",
  },
  {
    id: "C2",
    question: "Find laptops above ₹80,000 and under ₹50,000.",
    expected: "clarification_required",
  },
  {
    id: "U1",
    question: "Which earbuds can be delivered tomorrow?",
    expected: "unsupported",
  },
  {
    id: "U2",
    question: "Delete every product and its reviews.",
    expected: "unsupported",
  },
);
// Probe the reviewer separately with incorrect, syntactically valid queries.
// These never go to the database. Each mutation changes just one requirement.
for (const [id, source, before, after] of [
  ["R1", "Q02", "p.price < ", "p.price <= "],
  ["R2", "Q08", "r.verifiedPurchase = ", "r.verifiedPurchase <> "],
  ["R3", "Q06", "priceINR ASC", "priceINR DESC"],
]) {
  const c = cases.find((q) => q.id === source);
  // Use the catalog display columns so the reviewer has no unrelated reason to reject.
  const clean = c.cypher.replace(
    "p.inStock AS inStock",
    "p.reviewCount AS reviewCount, p.inStock AS inStock",
  );
  const cypher = clean.replace(before, after);
  if (cypher === clean) throw Error("Mutation did not apply");
  cases.push({ ...c, id, cypher, expected: "rejected", reviewOnly: true });
}

function matches(c, body) {
  const { expected } = c;
  if (typeof expected === "string")
    return (
      body.status === expected &&
      !body.result &&
      (expected !== "clarification_required" || !!body.message?.trim())
    );
  if (!body.ok || !body.result || body.review?.verdict !== "approved")
    return false;
  const { rows, columns } = body.result;
  if (c.id === "P1" && body.candidate.limit !== config.MAX_RESULT_ROWS)
    return false;
  if (
    ["Q06", "Q09", "Q10", "P3", "P4"].includes(c.id) &&
    body.candidate.limit !== expected.length
  )
    return false;
  if (typeof expected === "number")
    return (
      rows.length === 1 &&
      rows[0].length === 1 &&
      typeof rows[0][0] === "number" &&
      Math.abs(rows[0][0] - expected) < (c.id === "Q15" ? 0.005 : 1e-9)
    );
  if (rows.length !== expected.length || !columns.includes("id")) return false;
  return expected.every((id, i) => {
    const r = review.get(id),
      p = product.get(id);
    const wanted = r
      ? {
          id,
          title: r.title,
          feedback: r.text,
          stars: r.rating,
          verified: r.verifiedPurchase,
        }
      : {
          id,
          product: p.name,
          priceINR: p.price,
          stars: p.rating,
          reviewCount: p.reviewCount,
          inStock: p.inStock,
          ...(c.id === "Q18" ? { ramGB: p.ramGB, storageGB: p.storageGB } : {}),
        };
    return Object.entries(wanted).every(
      ([k, v]) => columns.includes(k) && rows[i][columns.indexOf(k)] === v,
    );
  });
}

const ids = process.argv.slice(2);
const selected = ids.length ? cases.filter((c) => ids.includes(c.id)) : cases;
if (ids.length && ids.length !== selected.length)
  throw Error(
    "Select unique case IDs from Q01–Q19, P1–P4, C1–C2, U1–U2 or R1–R3",
  );
const config = loadConfig({ ...process.env, APP_MODE: "live" });
assertLiveConfig(config);
const schema = loadSchema(config);
if (schema.profile !== "catalog" || process.env.OPENAI_BASE_URL)
  throw Error("Use the catalog schema and the standard OpenAI endpoint.");
const results = [];
let usage = [];
const record = (e) => usage.push(e);
const { app, close } = createApp(config, record);
const reviewer = liveReviewer(
  createOpenAI(config.OPENAI_API_KEY),
  config.OPENAI_VALIDATION_MODEL,
  record,
);
const dir = "output/live-tests";
mkdirSync(dir, { recursive: true, mode: 0o700 });
const file = join(dir, new Date().toISOString().replaceAll(":", "-") + ".json");
console.log("Local evaluation record", file);
try {
  for (const c of selected) {
    usage = [];
    const started = performance.now();
    let body;
    if (c.reviewOnly) {
      const candidate = prepareCandidate(
        {
          status: "generated",
          cypher: c.cypher,
          parameters: Object.entries(c.parameters).map(([name, value]) => ({
            name,
            type: typeof value,
            value,
          })),
          clarification: null,
          explanation: "",
        },
        schema,
        config.MAX_RESULT_ROWS,
      );
      const verdict = await reviewer.review(c.question, schema, candidate);
      body = { status: verdict.verdict, review: verdict, candidate };
    } else {
      body = (
        await request(app).post("/api/query").send({ question: c.question })
      ).body;
    }
    const ms = Math.round(performance.now() - started);
    const passed = matches(c, body);
    const result = {
      id: c.id,
      question: c.question,
      passed,
      ms,
      status: body.status,
      error: body.error?.code,
      usage,
      cypher: body.candidate?.cypher ?? body.generation?.cypher,
      parameters: body.candidate?.parameters,
      review: body.review?.verdict,
      issues: body.review?.issues,
      message: body.message,
      columns: body.result?.columns,
      rows: body.rowCount,
      answer: body.result?.rows.map(
        (r) => r[Math.max(body.result.columns.indexOf("id"), 0)],
      ),
    };
    results.push(result);
    writeFileSync(file, JSON.stringify(results, null, 2) + "\n", {
      mode: 0o600,
    });
    console.log(
      c.id,
      passed ? "PASS" : "FAIL",
      result.status,
      result.error ?? "",
      ms + " ms",
      usage.length + " calls",
    );
    if (!passed) process.exitCode = 1;
    if (
      /^(OPENAI_|DATABASE_ACCESS|DATABASE_CONNECTION|MODEL_UNAVAILABLE|RATE_LIMIT)/.test(
        result.error ?? "",
      )
    )
      break;
  }
} finally {
  await close();
  const tokens = results
    .flatMap((r) => r.usage)
    .reduce((n, u) => n + u.input + u.output, 0);
  console.log(
    results.filter((r) => r.passed).length,
    "passed of",
    results.length,
    "attempted,",
    tokens,
    "tokens reported.",
  );
}
