import { existsSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { buildCatalog } from "../frontend/catalog-build";
import { products } from "../backend/src/demo/fixtures";
import {
  featuredFirst,
  photoKey,
  visibleProducts,
  matchProducts,
  noFilters,
} from "../frontend/src/catalog";
const catalog = buildCatalog();
const items = featuredFirst(catalog);
const demoRows = products.map((p) => [
  p.name,
  p.price,
  p.rating,
  p.reviewCount,
]);
const demoCols = ["product", "priceINR", "rating", "reviewCount"];
describe("Shopping catalog", () => {
  it("preserves all listings, provides real assets, and never invents ratings or reviews", () => {
    expect(catalog).toHaveLength(1000);
    expect(new Set(items.map((p) => p.id))).toEqual(
      new Set(catalog.map((p) => p.id)),
    );
    expect(new Set(items.map((p) => p.category)).size).toBe(15);
    for (const key of new Set(items.map(photoKey))) {
      expect(existsSync("frontend/src/photos/" + key + ".webp"), key).toBe(
        true,
      );
    }
    for (const p of items) {
      expect(p.excerpts.length).toBe(Math.min(2, p.reviewCount));
      expect(p.rating === null).toEqual(p.reviewCount === 0);
      expect(p.originalPrice).toBeGreaterThanOrEqual(p.price);
    }
  });
  it("matches demo rows by verified name and preserves their order", () => {
    const found = matchProducts(
      { columns: demoCols, rows: demoRows },
      catalog,
      true,
    );
    expect(found?.map((p) => p.name)).toEqual(products.map((p) => p.name));
    expect(found?.map((p) => p.inStock)).toEqual(
      products.map((p) => p.inStock),
    );
  });
  it("uses live IDs and falls back to raw results on any disagreement", () => {
    const columns = [
      "id",
      "product",
      "priceINR",
      "stars",
      "reviewCount",
      "inStock",
    ];
    const row = ["P0211", "SoundWave Pro", 4499, 4.6, 240, true];
    const resolve = (...rows: unknown[][]) =>
      matchProducts({ columns, rows }, catalog, false);
    expect(resolve(row)?.[0].name).toBe("SoundWave Pro");
    for (const bad of [
      ["P0211", "Wrong"],
      ["P0211", "SoundWave Pro", 4500],
      ["P0111", ...row.slice(1)],
    ])
      expect(resolve(row, bad)).toBeNull();
    expect(resolve(row, row)).toBeNull();
    expect(
      matchProducts({ columns: ["total"], rows: [[44]] }, items, false),
    ).toBeNull();
    expect(
      matchProducts(
        { columns: ["id", "feedback"], rows: [["R00001", "Good"]] },
        items,
        false,
      ),
    ).toBeNull();
  });
  it("applies inclusive price, review, rating, stock, discount and brand filters without changing the source", () => {
    const selected = visibleProducts(
      catalog,
      "Headphones",
      {
        ...noFilters,
        low: "4499",
        high: "4499",
        rating: 4.6,
        reviews: "240",
        brand: "SoundWave",
        stock: true,
        discount: true,
      },
      "Top rated",
    );
    expect(selected.map((p) => p.id)).toEqual(["P0211"]);
    expect(
      visibleProducts(
        catalog,
        "",
        { ...noFilters, low: "100", high: "99" },
        "Featured",
      ),
    ).toEqual([]);
    const first = items[0].id;
    const sorted = visibleProducts(items, "", noFilters, "Price: low to high");
    expect(sorted[0].price).toBe(Math.min(...catalog.map((p) => p.price)));
    expect(items[0].id).toBe(first);
    expect(
      visibleProducts(items, "", noFilters, "Top rated").at(-1)?.rating,
    ).toBeNull();
  });
});
