// Build-time projection of the public synthetic dataset. Keep the raw graph,
// full review corpus and all server configuration out of the browser.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Product, Excerpt } from "./src/catalog";

type Dataset = {
  products: (Pick<
    Product,
    | "id"
    | "name"
    | "price"
    | "originalPrice"
    | "discountPercent"
    | "inStock"
    | "reviewCount"
    | "rating"
    | "warrantyMonths"
  > & {
    categoryId: string;
    brandId: string;
    sellerId: string;
    description: string;
  })[];
  categories: { id: string; name: string }[];
  brands: { id: string; name: string }[];
  sellers: { id: string; name: string; city: string }[];
  product_features: { productId: string; featureId: string }[];
  features: { id: string; name: string; key: string }[];
  reviews: (Excerpt & { productId: string })[];
};
export function buildCatalog(): Product[] {
  const data: Dataset = JSON.parse(
    readFileSync(resolve("dataset/dataset.json"), "utf8"),
  );
  const category = new Map(data.categories.map((x) => [x.id, x.name]));
  const brand = new Map(data.brands.map((x) => [x.id, x.name]));
  const seller = new Map(data.sellers.map((x) => [x.id, x]));
  const features = new Map(data.features.map((x) => [x.id, x]));
  const listings = new Map<string, Product>();
  for (const {
    categoryId,
    brandId,
    sellerId,
    description,
    ...p
  } of data.products) {
    const shop = seller.get(sellerId)!;
    listings.set(p.id, {
      ...p,
      category: category.get(categoryId)!,
      brand: brand.get(brandId)!,
      seller: shop.name,
      city: shop.city,
      features: {},
      excerpts: [],
    });
  }
  for (const { productId, featureId } of data.product_features) {
    const feature = features.get(featureId)!;
    listings.get(productId)!.features[feature.key] = feature.name;
  }
  for (const {
    productId,
    title,
    text,
    rating,
    verifiedPurchase,
  } of data.reviews) {
    const excerpts = listings.get(productId)!.excerpts;
    if (excerpts.length < 2)
      excerpts.push({ title, text, rating, verifiedPurchase });
  }
  return Array.from(listings.values());
}
