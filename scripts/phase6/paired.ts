import { performance } from "node:perf_hooks";
import { isDeepStrictEqual } from "node:util";
import type {
  Database,
  Generator,
  GraphSchema,
  QueryResponse,
  Reviewer,
} from "../../backend/src/contracts.js";
import { runWorkflow } from "../../backend/src/services/workflow.js";

type Row = Record<string, string | number | boolean | null>;
export type Expected = {
  kind: string;
  rows?: Row[];
  limit?: number;
  value?: number;
};

export function grade(expected: Expected, response: QueryResponse): string {
  if (response.status === "error") return response.error?.code ?? "error";
  if (!response.ok || !response.result) {
    if (response.status !== expected.kind || response.result) return "decision";
    if (
      response.status === "clarification_required" &&
      !response.message.trim()
    )
      return "decision";
    return "match";
  }
  const { columns, rows } = response.result;
  if (expected.value !== undefined) {
    const value = rows[0]?.[0];
    return rows.length === 1 &&
      columns.length === 1 &&
      typeof value === "number" &&
      (expected.kind === "average"
        ? Math.abs(value - expected.value) < 0.005
        : value === expected.value)
      ? "match"
      : "aggregate";
  }
  if (!expected.rows) return "decision";
  // Two explicitly named products suffice even if the default cap is left in place.
  if (
    expected.kind !== "comparison" &&
    response.candidate?.limit !== expected.limit
  )
    return "limit";
  if (rows.length !== expected.rows.length) return "row count";
  for (const [i, target] of expected.rows.entries()) {
    if (rows[i][columns.indexOf("id")] !== target.id) return "IDs or order";
    for (const [column, value] of Object.entries(target)) {
      if (rows[i][columns.indexOf(column)] !== value) return "column " + column;
    }
  }
  return "match";
}

// Only the command-line benchmark has a no-review arm. There is no HTTP flag.
// Both arms go through runWorkflow, including parameter checks, the grammar,
// EXPLAIN, and the verified read-only adapter. No row or answer enters review.
export async function pair(
  question: string,
  schema: GraphSchema,
  services: { generator: Generator; reviewer: Reviewer; database: Database },
  maxRows: number,
) {
  let generationMs = 0,
    reviewMs = 0,
    proposed: unknown;
  const base = await runWorkflow(
    question,
    schema,
    {
      generator: {
        async generate(...args) {
          const started = performance.now();
          try {
            return (proposed = await services.generator.generate(...args));
          } finally {
            generationMs = performance.now() - started;
          }
        },
      },
      reviewer: {
        async review() {
          return {
            verdict: "approved",
            issues: [],
            clarification: null,
            explanation: "Benchmark control only",
          };
        },
      },
      database: services.database,
    },
    "live",
    maxRows,
  );
  delete base.review;
  if (!base.candidate)
    return {
      base,
      reviewed: base,
      generationMs: Math.round(generationMs),
      reviewMs: 0,
    };
  const reviewed = await runWorkflow(
    question,
    schema,
    {
      generator: {
        async generate() {
          return proposed;
        },
      },
      reviewer: {
        async review(q, s, candidate) {
          if (!isDeepStrictEqual(base.candidate, candidate))
            throw Error("Candidate changed during replay");
          const started = performance.now();
          try {
            return await services.reviewer.review(q, s, candidate);
          } finally {
            reviewMs = performance.now() - started;
          }
        },
      },
      database: services.database,
    },
    "live",
    maxRows,
  );
  if (!isDeepStrictEqual(base.candidate, reviewed.candidate))
    throw Error("Replay mismatch");
  if (
    base.result &&
    reviewed.result &&
    !isDeepStrictEqual(base.result, reviewed.result)
  )
    throw Error("Database rows changed during replay");
  reviewed.elapsedMs += Math.round(generationMs);
  return {
    base,
    reviewed,
    generationMs: Math.round(generationMs),
    reviewMs: Math.round(reviewMs),
  };
}

export function outcome(expected: Expected, r: QueryResponse) {
  const i = r.result?.columns.indexOf("id") ?? -1;
  return {
    status: r.status,
    score: grade(expected, r),
    ms: r.elapsedMs,
    error: r.error?.code,
    columns: r.result?.columns,
    answer: r.result?.rows.map((row) => row[Math.max(i, 0)]),
  };
}
