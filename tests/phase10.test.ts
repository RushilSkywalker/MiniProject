import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../backend/src/config.js";
import { loadSchema } from "../backend/src/services/schema.js";
import { runWorkflow } from "../backend/src/services/workflow.js";
import { translationHints } from "../backend/src/services/catalog.js";
import { buildCatalog } from "../frontend/catalog-build";
import { photoKey, visibleProducts, noFilters } from "../frontend/src/catalog";
import { readFileSync } from "node:fs";

const schema = loadSchema(loadConfig({ APP_MODE: "live" }));
const valid = {
  status: "generated",
  explanation: "List products.",
  clarification: null,
  cypher: "MATCH (p:Product) RETURN p.id AS id LIMIT $limit",
  parameters: [{ name: "limit", type: "number", value: 5 }],
};

describe("Phase 10 validation before any database call", () => {
  const bad = [
    [
      "write",
      "MATCH (p:Product) SET p.price = $limit RETURN p.id AS id LIMIT $limit",
    ],
    ["deletion", "MATCH (p:Product) DELETE p RETURN p.id AS id LIMIT $limit"],
    [
      "procedure",
      "CALL db.labels() YIELD label RETURN label AS id LIMIT $limit",
    ],
    ["multiple statements", valid.cypher + "; " + valid.cypher],
    ["unknown label", valid.cypher.replace("Product", "UnknownLabel")],
    ["unknown field", valid.cypher.replace("p.id", "p.missingField")],
    [
      "unbounded expansion",
      "MATCH (p:Product)-[:HAS_FEATURE*]->(f:Feature) RETURN p.id AS id LIMIT $limit",
    ],
    [
      "unconnected pattern",
      "MATCH (p:Product), (b:Brand) RETURN p.id AS id LIMIT $limit",
    ],
    ["missing limit", "MATCH (p:Product) RETURN p.id AS id"],
    [
      "missing binding",
      "MATCH (p:Product) WHERE p.price < $budget RETURN p.id AS id LIMIT $limit",
    ],
    [
      "incorrect sensor case",
      "MATCH (p:Product)-[:HAS_FEATURE]->(f:Feature) WHERE f.key = $key AND f.textValue = $value RETURN p.id AS id LIMIT $limit",
    ],
    ["omitted price condition", valid.cypher],
    ["omitted stock condition", valid.cypher],
  ];
  it.each(bad)("blocks %s", async (label, cypher) => {
    const extra =
      label === "incorrect sensor case"
        ? [
            { name: "key", type: "string", value: "sensor" },
            { name: "value", type: "string", value: "Full Frame" },
          ]
        : [];
    const question =
      label === "omitted price condition"
        ? "Products under ₹500"
        : label === "omitted stock condition"
          ? "List in-stock products"
          : "List products.";
    const generator = {
      generate: async () => ({
        ...valid,
        cypher,
        parameters: [...valid.parameters, ...extra],
      }),
    };
    const database = { explain: vi.fn(), execute: vi.fn() };
    const r = await runWorkflow(
      question,
      schema,
      { generator, database },
      "live",
      100,
    );
    expect(r.status).toBe("error");
    expect(r.error?.code).not.toBe("MODEL_INVALID");
    expect(database.explain).not.toHaveBeenCalled();
    expect(database.execute).not.toHaveBeenCalled();
    expect(r.result).toBeUndefined();
  });
  it("allows a valid read with a single generation and verified plan", async () => {
    const generator = { generate: vi.fn(async () => valid) };
    const database = {
      explain: vi.fn(),
      execute: vi.fn(async () => ({ columns: ["id"], rows: [["P0001"]] })),
    };
    const r = await runWorkflow(
      "List products.",
      schema,
      { generator, database },
      "live",
      100,
    );
    expect(r.status).toBe("success");
    expect(generator.generate).toHaveBeenCalledTimes(1);
    expect(database.explain).toHaveBeenCalledTimes(1);
    expect(database.execute).toHaveBeenCalledTimes(1);
    expect(r.review).toBeUndefined();
  });
});
describe("Phase 10 search regressions", () => {
  it.each([
    ["full-frame", "Full frame"],
    ["FULL FRAME", "Full frame"],
    ["Micro Four Thirds", "Micro Four Thirds"],
    ["aps c", "APS-C"],
    ["1-inch", "1-inch"],
  ])("maps %s to the sensor vocabulary", (phrase, value) => {
    expect(translationHints("Show " + phrase + " cameras").join(" ")).toContain(
      "sensor with case-sensitive textValue " + value + ".",
    );
  });
  it("distinguishes a maker from a seller without copying names into hints", () => {
    const hints = translationHints("Find headphones from ExampleCo").join(" ");
    expect(hints).toContain("MANUFACTURED_BY");
    expect(hints).toContain("SOLD_BY");
    expect(hints).not.toContain("ExampleCo");
  });
  it("matches every published product, price, photo mapping and review count to the dataset", () => {
    const raw = JSON.parse(readFileSync("dataset/dataset.json", "utf8"));
    const catalog = buildCatalog();
    const counts = new Map<string, number>();
    for (const review of raw.reviews)
      counts.set(review.productId, (counts.get(review.productId) || 0) + 1);
    const pictures = new Set<string>();
    for (const [i, p] of catalog.entries()) {
      const source = raw.products[i];
      expect([
        p.id,
        p.name,
        p.price,
        p.originalPrice,
        p.discountPercent,
        p.rating,
        p.inStock,
        p.reviewCount,
      ]).toEqual([
        source.id,
        source.name,
        source.price,
        source.originalPrice,
        source.discountPercent,
        source.rating,
        source.inStock,
        counts.get(p.id) || 0,
      ]);
      const key = photoKey(p);
      pictures.add(key);
      expect(key).toBeTruthy();
    }
    expect(pictures.size).toBe(41);
    const f = {
      ...noFilters,
      high: "5000",
      reviews: "100",
      stock: true,
      rating: 4,
    };
    expect(
      visibleProducts(catalog, "Headphones", f, "Price: low to high").map(
        (p) => p.price,
      ),
    ).toEqual([2499, 4499, 5000]);
  });
});
