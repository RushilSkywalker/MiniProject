import type { Result } from "../../backend/src/contracts";

export type Excerpt = {
  title: string;
  text: string;
  rating: number;
  verifiedPurchase: boolean;
};
export type Product = {
  id: string;
  name: string;
  category: string;
  brand: string;
  seller: string;
  city: string;
  price: number;
  originalPrice: number;
  discountPercent: number;
  rating: number | null;
  reviewCount: number;
  inStock: boolean;
  warrantyMonths: number;
  features: Record<string, string>;
  excerpts: Excerpt[];
};
export type Sort =
  | "Featured"
  | "Search order"
  | "Price: low to high"
  | "Price: high to low"
  | "Top rated"
  | "Most reviews"
  | "Biggest discount";
export const sortOptions: Sort[] = [
  "Price: low to high",
  "Price: high to low",
  "Top rated",
  "Most reviews",
  "Biggest discount",
];
export const noFilters = {
  low: "",
  high: "",
  rating: 0,
  reviews: "",
  stock: false,
  discount: false,
  brand: "",
};
export type Filters = typeof noFilters;
export const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
}).format;
export const count = new Intl.NumberFormat("en-IN").format;
export const discount = (p: Product) =>
  Number(p.discountPercent.toFixed(1)) + "% off";

const featured = [
  "P0211",
  "P0111",
  "P0371",
  "P0001",
  "P0516",
  "P0307",
  "P0912",
  "P0743",
  "P0863",
  "P0689",
  "P0556",
  "P0448",
  "P0212",
  "P0112",
  "P0372",
  "P0002",
];
export function featuredFirst(items: Product[]) {
  const index = new Map(items.map((p) => [p.id, p]));
  const top = featured.flatMap((id) => index.get(id) ?? []);
  const buckets = new Map<string, Product[]>();
  for (const p of items) {
    if (featured.includes(p.id)) continue;
    if (!buckets.has(p.category)) buckets.set(p.category, []);
    buckets.get(p.category)!.push(p);
  }
  const rest = Array.from(buckets.values());
  for (let i = 0; top.length < items.length; i++) {
    for (const list of rest) if (list[i]) top.push(list[i]);
  }
  return top;
}

export function visibleProducts(
  source: Product[],
  category: string,
  filters: Filters,
  sort: Sort,
) {
  const { low, high, rating, reviews, stock, discount, brand } = filters;
  const matches = source.filter(
    (p) =>
      (!category || p.category === category) &&
      (!brand || p.brand === brand) &&
      (!low || p.price >= Number(low)) &&
      (!high || p.price <= Number(high)) &&
      (!rating || (p.rating ?? 0) >= rating) &&
      p.reviewCount >= Number(reviews) &&
      (!stock || p.inStock) &&
      (!discount || p.discountPercent > 0),
  );
  switch (sort) {
    case "Price: low to high":
      return matches.sort((a, b) => a.price - b.price);
    case "Price: high to low":
      return matches.sort((a, b) => b.price - a.price);
    case "Top rated":
      return matches.sort(
        (a, b) =>
          (b.rating ?? 0) - (a.rating ?? 0) || b.reviewCount - a.reviewCount,
      );
    case "Most reviews":
      return matches.sort((a, b) => b.reviewCount - a.reviewCount);
    case "Biggest discount":
      return matches.sort((a, b) => b.discountPercent - a.discountPercent);
    default:
      return matches;
  }
}

// The original rows are always available in the inspector. Never discard
// unmatched rows, convert reviews into listings, or override a live price.
export function matchProducts(
  result: Result,
  catalog: Product[],
  demo: boolean,
): Product[] | null {
  const { columns, rows } = result;
  const name = columns.indexOf("product"),
    id = columns.indexOf("id");
  if (!rows.length || name < 0 || (!demo && id < 0)) return null;
  const byKey = new Map(catalog.map((p) => [demo ? p.name : p.id, p]));
  const items: Product[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const p = byKey.get(String(row[demo ? name : id]));
    if (!p || seen.has(p.id) || row[name] !== p.name) return null;
    const fields: Record<string, unknown> = {
      priceINR: p.price,
      stars: p.rating,
      rating: p.rating,
      reviewCount: p.reviewCount,
      inStock: p.inStock,
      originalPriceINR: p.originalPrice,
      discountPercent: p.discountPercent,
    };
    if (
      Object.entries(fields).some(
        ([k, v]) => columns.includes(k) && row[columns.indexOf(k)] !== v,
      )
    )
      return null;
    items.push(p);
    seen.add(p.id);
  }
  return items;
}

const kindPhotos: Record<string, string> = {
  Gamepad: "controller",
  "Flight stick": "stick",
  "Racing wheel": "wheel",
  "Arcade stick": "arcade",
  "Number pad": "keypad",
  Trackball: "trackball",
  Webcam: "webcam",
  Mouse: "mouse",
  "USB hub": "hub",
  Keyboard: "keyboard",
  Dock: "dock",
  "Electric kettle": "kettle",
  "Air fryer": "fryer",
  Microwave: "microwave",
  Trainers: "shoe",
  Boots: "boot",
  Dumbbell: "dumbbell",
  "Resistance band": "bands",
  Kettlebell: "kettlebell",
};
const images: Record<string, string[]> = {
  Headphones: ["navy", "sage", "cream", "graphite"],
  Laptops: ["gold", "pro", "creator", "book"],
  Smartphones: ["phone-black", "phone"],
  Smartwatches: ["watch", "sport"],
  Earbuds: ["buds-black", "buds"],
  Cameras: ["camera", "compact"],
  Televisions: ["tv"],
  Tablets: ["tablet"],
  Speakers: ["speaker-light", "speaker"],
  Backpacks: ["pack", "pack-blue"],
};
export function photoKey(p: Product) {
  const key = kindPhotos[p.features.kind];
  if (key) return key;
  const choices = images[p.category];
  return choices[Number(p.id.slice(1)) % choices.length];
}
export const featureNames: Record<string, string> = {
  ram: "Memory",
  storage: "Storage",
  fiveG: "Network",
  screen: "Screen",
  panel: "Panel",
  drive: "Drive",
  processor: "Processor",
  fit: "Fit",
  wireless: "Wireless",
  noiseCancellation: "Noise cancellation",
  battery: "Battery",
  connector: "Connection",
  water: "Water resistance",
  gps: "GPS",
  heartRate: "Heart rate",
  resolution: "Resolution",
  refresh: "Refresh rate",
  sensor: "Sensor",
  megapixels: "Resolution",
  video: "Video",
  kind: "Type",
  platform: "Platform",
  color: "Colour",
  stylus: "Stylus",
  output: "Output",
  bluetooth: "Bluetooth",
  portable: "Portability",
  capacity: "Capacity",
  power: "Power",
  size: "Size",
  activity: "Activity",
  material: "Material",
  compartment: "Compartment",
  waterproof: "Waterproofing",
  weight: "Weight",
  resistance: "Resistance",
};
