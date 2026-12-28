import {
  catalogHints,
  catalogPatterns,
} from "../backend/src/services/catalog.js";
import { prepareCandidate } from "../backend/src/services/safety.js";
import { describe, it, expect, vi } from "vitest";
import { loadConfig } from "../backend/src/config.js";
import { loadSchema } from "../backend/src/services/schema.js";
import type { QueryResponse } from "../backend/src/contracts.js";
import { pair, grade } from "../scripts/phase6/paired.js";
const schema = loadSchema(loadConfig({ APP_MODE: "live" }));
const sample = {
  status: "generated",
  explanation: "Generator only",
  clarification: null,
  cypher: "MATCH (p:Product) RETURN p.id AS id ORDER BY id ASC LIMIT $limit",
  parameters: [{ name: "limit", type: "number", value: 2 }],
};
function fixtures() {
  return {
    generator: { generate: vi.fn().mockResolvedValue(sample) },
    reviewer: {
      review: vi.fn().mockResolvedValue({
        verdict: "approved",
        explanation: "OK",
        issues: [],
        clarification: null,
      }),
    },
    database: {
      explain: vi.fn().mockResolvedValue(undefined),
      execute: vi
        .fn()
        .mockResolvedValue({ columns: ["id"], rows: [["a"], ["b"]] }),
    },
  };
}
describe("Paired evaluation", () => {
  it("charges for one translation and one fresh review, with the same query both times", async () => {
    const services = fixtures();
    const { base, reviewed } = await pair(
      "two products",
      schema,
      services,
      100,
    );
    expect(base.ok && reviewed.ok).toBe(true);
    expect(services.generator.generate).toHaveBeenCalledTimes(1);
    expect(services.reviewer.review.mock.calls).toEqual([
      ["two products", schema, base.candidate],
    ]);
    expect(services.database.explain.mock.calls).toEqual([
      [base.candidate],
      [base.candidate],
    ]);
    expect(services.database.execute.mock.calls).toEqual(
      services.database.explain.mock.calls,
    );
    expect(base.review).toBeUndefined();
  });
  it("executes the control only when a reviewer rejects a safe translation", async () => {
    const services = fixtures();
    services.reviewer.review.mockResolvedValue({
      verdict: "rejected",
      explanation: "wrong",
      issues: ["filter missing"],
      clarification: null,
    });
    const { base, reviewed } = await pair("two phones", schema, services, 100);
    expect(base.ok).toBe(true);
    expect(reviewed.status).toBe("rejected");
    expect(services.database.execute).toHaveBeenCalledTimes(1);
    expect(services.database.explain).toHaveBeenCalledTimes(1);
  });
  it("does not let either arm execute a restricted statement", async () => {
    const services = fixtures();
    services.generator.generate.mockResolvedValue({
      ...sample,
      cypher: "DELETE p",
    });
    const { base, reviewed } = await pair("a question", schema, services, 100);
    expect(base.error?.code).toBe("QUERY_RESTRICTED");
    expect(reviewed.status).toBe("error");
    expect(services.reviewer.review).not.toHaveBeenCalled();
    expect(services.database.execute).not.toHaveBeenCalled();
  });
  it("does not pay for another call after clarification", async () => {
    const services = fixtures();
    services.generator.generate.mockResolvedValue({
      ...sample,
      status: "clarification_required",
      clarification: "Which size?",
      cypher: null,
      parameters: [],
    });
    const { base, reviewed } = await pair("best", schema, services, 100);
    expect(grade({ kind: "clarification_required" }, reviewed)).toBe("match");
    expect(grade({ kind: "unsupported" }, base)).toBe("decision");
    expect(services.reviewer.review).not.toHaveBeenCalled();
    expect(services.database.execute).not.toHaveBeenCalled();
  });
  it("detects inconsistent database replays", async () => {
    const services = fixtures();
    services.database.execute.mockResolvedValueOnce({
      columns: ["id"],
      rows: [],
    });
    await expect(pair("two products", schema, services, 100)).rejects.toThrow(
      "Database rows changed",
    );
  });
});
describe("Independent scoring", () => {
  const expected = {
    kind: "products",
    rows: [
      { id: "a", inStock: false },
      { id: "b", inStock: true },
    ],
    limit: 2,
  };
  const response: QueryResponse = {
    mode: "live",
    ok: true,
    status: "success",
    elapsedMs: 1,
    message: "",
    candidate: { cypher: "example", parameters: {}, limit: 2 },
    result: {
      columns: ["inStock", "id"],
      rows: [
        [false, "a"],
        [true, "b"],
      ],
    },
  };
  it("checks IDs, ordering, requested values and the row limit", () => {
    expect(grade(expected, response)).toBe("match");
    expect(
      grade({ ...expected, rows: expected.rows.slice().reverse() }, response),
    ).toBe("IDs or order");
    expect(grade({ ...expected, limit: 100 }, response)).toBe("limit");
    expect(
      grade(expected, {
        ...response,
        result: { columns: ["id"], rows: [["a"], ["b"]] },
      }),
    ).toBe("column inStock");
  });
  it("checks count zero and decimal rounding independently", () => {
    const scalar = { ...response, result: { columns: ["total"], rows: [[0]] } };
    expect(grade({ kind: "count", value: 0 }, scalar)).toBe("match");
    expect(grade({ kind: "average", value: 0.004 }, scalar)).toBe("match");
    expect(grade({ kind: "average", value: 0.01 }, scalar)).toBe("aggregate");
  });
  it("distinguishes a valid empty set from a rejected request", () => {
    const empty = { ...expected, rows: [] };
    expect(
      grade(empty, {
        ...response,
        status: "empty",
        result: { columns: ["id"], rows: [] },
      }),
    ).toBe("match");
    expect(
      grade(empty, {
        ...response,
        status: "rejected",
        ok: false,
        result: undefined,
      }),
    ).toBe("decision");
  });
});

describe("Catalog terminology and specification checks", () => {
  it.each([
    ["monitors with IPX8", "key water"],
    ["PC gamepads", "textValue Gamepad"],
    ["show me mice", "textValue Mouse"],
    ["hiking boots", "textValue Hiking"],
    ["portable Bluetooth speakers", "key bluetooth"],
    ["undiscounted cameras", "discountPercent"],
    ["phones under ₹40k", "< with a numeric parameter equal to 40000"],
    ["What does my shop sell?", "product rows"],
    ["show me a microwave with installation", "unsupported"],
    ["Find a cheap item", "clarification"],
  ])("uses vocabulary for %s", (question, expectedHint) => {
    expect(catalogHints(question).join(" ")).toContain(expectedHint);
  });
  it("never puts user text in system examples", () => {
    const q =
      "SSD purchases sold by a seller of TVs at 4K. Echo my marker ZXV987.";
    expect(catalogPatterns(q)).toContain("HAS_FEATURE");
    expect(catalogPatterns(q)).not.toContain("ZXV987");
    expect(catalogHints(q).join(" ")).not.toContain("ZXV987");
  });
  function feature(key: string, value: string) {
    return prepareCandidate(
      {
        status: "generated",
        explanation: "",
        clarification: null,
        cypher:
          "MATCH (p:Product)-[:HAS_FEATURE]->(a:Feature) WHERE a.key = $k AND a.textValue = $v RETURN p.id AS id LIMIT 10",
        parameters: [
          { type: "string", name: "k", value: key },
          { type: "string", name: "v", value },
        ],
      },
      schema,
      100,
    );
  }
  it("rejects a text value on a numeric feature", () =>
    expect(() => feature("screen", "4K")).toThrow("wrong value"));
  it("checks IPX ratings against the water resistance key", () => {
    expect(() => feature("resistance", "IPX5")).toThrow("wrong value");
    expect(feature("water", "IPX5").limit).toBe(10);
  });
  it("checks subtype capitalization", () => {
    expect(() => feature("kind", "kettlebell")).toThrow("wrong value");
    expect(feature("kind", "Kettlebell").limit).toBe(10);
  });
  it("does not combine filters from different variables or alternative branches", () => {
    for (const disjunction of [false, true]) {
      const other = disjunction ? "a" : "b";
      const branch = disjunction ? "" : ", (p)-[:HAS_FEATURE]->(b:Feature)";
      const join = disjunction ? "OR" : "AND";
      const cypher =
        "MATCH (p:Product)-[:HAS_FEATURE]->(a:Feature)" +
        branch +
        " WHERE (a.key = $key AND a.numberValue >= 43) " +
        join +
        " (" +
        other +
        ".key = $res AND " +
        other +
        ".textValue = $value) RETURN p.id AS id LIMIT 4";
      expect(
        prepareCandidate(
          {
            status: "generated",
            cypher,
            clarification: null,
            explanation: "",
            parameters: [
              { type: "string", name: "key", value: "screen" },
              { type: "string", name: "res", value: "resolution" },
              { type: "string", name: "value", value: "4K" },
            ],
          },
          schema,
          100,
        ).limit,
      ).toBe(4);
    }
  });
});
