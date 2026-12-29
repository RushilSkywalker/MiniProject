import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Check,
  Heart,
  X,
  ChevronDown,
  Star,
  BadgeCheck,
  Scale,
  SlidersHorizontal,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Headphones,
  Smartphone,
  Laptop,
  Watch,
  Camera,
  Headset,
  Gamepad2,
  Backpack,
  Tv,
  Speaker,
  Footprints,
  Dumbbell,
  CookingPot,
  Keyboard,
  Tablet,
  type LucideIcon,
} from "lucide-react";
import {
  type Filters,
  type Product,
  type Sort,
  count,
  inr,
  discount,
  photoKey,
  featureNames,
  noFilters,
  sortOptions,
} from "./catalog";

const photos = import.meta.glob<string>("./photos/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
export function Photo({ p }: { p: Product }) {
  return (
    <img
      src={photos["./photos/" + photoKey(p) + ".webp"]}
      alt={p.name}
      width={300}
      height={300}
      decoding="async"
      loading="lazy"
    />
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "wide-dialog" : ""}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-page">
        <header className="dialog-top">
          <h2 id="dialog-title">{title}</h2>
          <button
            className="icon"
            autoFocus
            aria-label="Close dialog"
            onClick={close}
          >
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export const categories: [string, LucideIcon][] = [
  ["", LayoutGrid],
  ["Headphones", Headphones],
  ["Laptops", Laptop],
  ["Smartphones", Smartphone],
  ["Smartwatches", Watch],
  ["Cameras", Camera],
  ["Earbuds", Headset],
  ["Speakers", Speaker],
  ["Tablets", Tablet],
  ["Televisions", Tv],
  ["Gaming accessories", Gamepad2],
  ["Computer accessories", Keyboard],
  ["Home appliances", CookingPot],
  ["Footwear", Footprints],
  ["Backpacks", Backpack],
  ["Fitness equipment", Dumbbell],
];

export function Categories({
  category,
  select,
}: {
  category: string;
  select: (c: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const choices = categories.slice(0, 8);
  if (category && !choices.slice(0, 4).some(([c]) => c === category)) {
    const current = categories.find(([c]) => c === category);
    if (current) {
      const previous = choices.indexOf(current);
      if (previous > 0) choices.splice(previous, 1);
      choices.splice(1, 0, current);
      choices.length = 8;
    }
  }
  const button = ([name, Icon]: [string, LucideIcon]) => (
    <button
      key={name}
      className="category"
      aria-pressed={category === name}
      onClick={() => {
        select(name);
        setOpen(false);
        if (name)
          requestAnimationFrame(() =>
            document
              .querySelector(".category-list .category[aria-pressed=true]")
              ?.scrollIntoView({ block: "nearest", inline: "nearest" }),
          );
      }}
    >
      <Icon size={18} />
      {name || "All products"}
    </button>
  );
  return (
    <nav aria-label="Browse categories" className="category-nav">
      <div className="category-list">{choices.map(button)}</div>
      <button
        className="more"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        More <ChevronDown size={16} />
      </button>
      {open && (
        <Modal title="All categories" close={() => setOpen(false)}>
          <div className="all-categories">{categories.map(button)}</div>
        </Modal>
      )}
    </nav>
  );
}
export function Stock({ p }: { p: Product }) {
  return (
    <span className={p.inStock ? "in-stock" : "unavailable"}>
      <i />
      {p.inStock ? "In stock" : "Out of stock"}
    </span>
  );
}
function Price({ p }: { p: Product }) {
  return (
    <div className="price">
      <b>{inr(p.price)}</b>
      {p.originalPrice > p.price && <s>{inr(p.originalPrice)}</s>}
    </div>
  );
}
function Rating({ p }: { p: Product }) {
  return (
    <div className="rating">
      {p.rating !== null ? (
        <>
          <Star size={15} fill="currentColor" aria-label="Rating" />
          <b>{p.rating.toFixed(1)}</b>{" "}
          <span>
            ({count(p.reviewCount)} {p.reviewCount === 1 ? "review" : "reviews"}
            )
          </span>
        </>
      ) : (
        <span>No ratings yet</span>
      )}
    </div>
  );
}

export type Actions = {
  saved: string[];
  compared: string[];
  save: (p: Product) => void;
  compare: (p: Product) => void;
  details: (p: Product) => void;
};
function Save({ p, a }: { p: Product; a: Actions }) {
  const on = a.saved.includes(p.id);
  return (
    <button
      className="icon save"
      aria-label={"Save " + p.name}
      aria-pressed={on}
      title={on ? "Remove from saved" : "Save product"}
      onClick={() => a.save(p)}
    >
      <Heart size={19} fill={on ? "currentColor" : "none"} />
    </button>
  );
}
function AddCompare({ p, a }: { p: Product; a: Actions }) {
  const on = a.compared.includes(p.id);
  return (
    <button
      className="compare-toggle"
      aria-pressed={on}
      aria-label={"Compare " + p.name}
      onClick={() => a.compare(p)}
    >
      <span>{on && <Check size={12} />}</span>
      {on ? "Added" : "Compare"}
    </button>
  );
}
export function ProductCard({ p, a }: { p: Product; a: Actions }) {
  return (
    <article className="product">
      <button
        className="photo"
        aria-label={"View details for " + p.name}
        onClick={() => a.details(p)}
      >
        <Photo p={p} />
        {p.discountPercent > 0 && <span className="deal">{discount(p)}</span>}
      </button>
      <Save p={p} a={a} />
      <div className="product-copy">
        <h3>
          <button onClick={() => a.details(p)}>{p.name}</button>
        </h3>
        <Rating p={p} />
        <Price p={p} />
        <div className="product-bottom">
          <Stock p={p} />
          <AddCompare p={p} a={a} />
        </div>
      </div>
    </article>
  );
}

function warranty(p: Product) {
  return p.warrantyMonths ? p.warrantyMonths + " months" : "None";
}
export function ProductDetails({
  p,
  a,
  close,
}: {
  p: Product;
  a: Actions;
  close: () => void;
}) {
  return (
    <Modal title="Product details" close={close} wide>
      <div className="detail-grid">
        <div className="detail-photo">
          <Photo p={p} />
          <Save p={p} a={a} />
        </div>
        <div className="detail-info">
          <h3>{p.name}</h3>
          <p className="secondary">
            {p.category} · {p.brand}
          </p>
          <Rating p={p} />
          <div className="detail-price">
            <Price p={p} />
            {p.discountPercent > 0 && (
              <span className="deal">{discount(p)}</span>
            )}
          </div>
          <div className="product-bottom">
            <Stock p={p} />
            <AddCompare p={p} a={a} />
          </div>
          <dl className="specs">
            {Object.entries(p.features).map(([key, value]) => (
              <div key={key}>
                <dt>{featureNames[key] ?? key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
            <div>
              <dt>Warranty</dt>
              <dd>{warranty(p)}</dd>
            </div>
            <div>
              <dt>Sold by</dt>
              <dd>
                {p.seller}, {p.city}
              </dd>
            </div>
            <div>
              <dt>Product ID</dt>
              <dd>{p.id}</dd>
            </div>
          </dl>
        </div>
      </div>
      <section className="excerpts">
        <h3>Customer reviews</h3>
        <p className="secondary">
          {p.excerpts.length
            ? "Selected excerpts from the synthetic catalog."
            : "There are no reviews for this product yet."}
        </p>
        {p.excerpts.map((x, i) => (
          <div className="excerpt" key={i}>
            <div>
              <Star size={15} fill="currentColor" />
              <b>
                {x.rating} · {x.title}
              </b>
              {x.verifiedPurchase && (
                <small>
                  <BadgeCheck size={14} />
                  Verified purchase
                </small>
              )}
            </div>
            <p>{x.text}</p>
          </div>
        ))}
      </section>
      <p className="fine-print">
        This listing is fictional. Photos illustrate product types and may
        differ in colour or design.
      </p>
    </Modal>
  );
}

export function Comparison({
  items,
  close,
  remove,
  limitNote,
}: {
  limitNote: boolean;
  items: Product[];
  close: () => void;
  remove: (p: Product) => void;
}) {
  const [diff, setDiff] = useState(false);
  const keys = Array.from(
    new Set(items.flatMap((p) => Object.keys(p.features))),
  );
  const fields: [string, (p: Product) => string][] = [
    ["Price", (p) => inr(p.price)],
    ["Discount", (p) => (p.discountPercent ? discount(p) : "None")],
    [
      "Rating",
      (p) => (p.rating === null ? "Unrated" : p.rating.toFixed(1) + " / 5"),
    ],
    ["Reviews", (p) => count(p.reviewCount)],
    ["Availability", (p) => (p.inStock ? "In stock" : "Out of stock")],
    ["Category", (p) => p.category],
    ["Brand", (p) => p.brand],
    ...keys.map((k): [string, (p: Product) => string] => [
      featureNames[k] || k,
      (p) => p.features[k] ?? "—",
    ]),
    ["Warranty", warranty],
    ["Seller", (p) => p.seller],
  ];
  return (
    <Modal title="Compare products" close={close} wide>
      {limitNote && (
        <p role="status">
          Remove a product before adding another. You can compare up to three.
        </p>
      )}
      {items.length < 2 && (
        <div className="empty-state">
          <Scale />
          <h3>
            {items.length
              ? "Choose one more product"
              : "Which products are you considering?"}
          </h3>
          <p>
            Use Compare on any two or three products to see their specifications
            side by side.
          </p>
          <button className="primary" onClick={close}>
            Continue browsing
          </button>
        </div>
      )}
      {items.length >= 2 && (
        <label className="check">
          <input
            type="checkbox"
            checked={diff}
            onChange={(e) => setDiff(e.target.checked)}
          />
          Show differences only
        </label>
      )}
      {items.length > 0 && (
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Product comparison"
        >
          <table className="comparison shortlist">
            <thead>
              <tr>
                <th>Product</th>
                {items.map((p) => (
                  <th key={p.id}>
                    <Photo p={p} />
                    {p.name}
                    <button
                      aria-label={"Remove " + p.name}
                      className="icon"
                      onClick={() => remove(p)}
                    >
                      <X size={16} />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            {items.length >= 2 && (
              <tbody>
                {fields
                  .filter(
                    ([, get]) => !diff || new Set(items.map(get)).size > 1,
                  )
                  .map(([name, get]) => (
                    <tr key={name}>
                      <th scope="row">{name}</th>
                      {items.map((p) => (
                        <td key={p.id}>{get(p)}</td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            )}
          </table>
        </div>
      )}
    </Modal>
  );
}

export function FiltersDialog({
  filters,
  brands,
  close,
  apply,
}: {
  filters: Filters;
  brands: string[];
  close: () => void;
  apply: (f: Filters) => void;
}) {
  const [f, set] = useState(filters);
  const invalid = !!(f.low && f.high && Number(f.low) > Number(f.high));
  return (
    <Modal title="Filters" close={close}>
      <form
        className="filter-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) apply(f);
        }}
      >
        <fieldset>
          <legend>Price range (₹)</legend>
          <div className="range">
            {(["low", "high"] as const).map((k, i) => (
              <label key={k}>
                {i ? "Maximum" : "Minimum"}
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={f[k]}
                  placeholder={i ? "No limit" : "0"}
                  onChange={(e) => set({ ...f, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          {invalid && (
            <p role="alert">The maximum must be at least the minimum.</p>
          )}
        </fieldset>
        <fieldset>
          <legend>Minimum rating</legend>
          <div className="rating-filter">
            {[0, 3, 4, 4.5].map((n) => (
              <button
                type="button"
                key={n}
                aria-pressed={f.rating === n}
                onClick={() => set({ ...f, rating: n })}
              >
                {n === 0 ? (
                  "Any"
                ) : (
                  <>
                    {n}+ <Star size={13} fill="currentColor" />
                  </>
                )}
              </button>
            ))}
          </div>
        </fieldset>
        <label>
          Minimum reviews
          <input
            type="number"
            min="0"
            value={f.reviews}
            placeholder="0"
            onChange={(e) => set({ ...f, reviews: e.target.value })}
          />
        </label>
        <label>
          Brand
          <select
            value={f.brand}
            onChange={(e) => set({ ...f, brand: e.target.value })}
          >
            <option value="">All brands</option>
            {brands.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={f.stock}
            onChange={(e) => set({ ...f, stock: e.target.checked })}
          />
          In stock only
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={f.discount}
            onChange={(e) => set({ ...f, discount: e.target.checked })}
          />
          Discounted products only
        </label>
        <div className="actions">
          <button
            type="button"
            className="text-btn"
            onClick={() => set(noFilters)}
          >
            Reset filters
          </button>
          <button className="primary" disabled={invalid}>
            Apply filters
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function Toolbar({
  title,
  length,
  open,
  filters,
  sort,
  setSort,
  search,
}: {
  title: string;
  length: number;
  open: () => void;
  filters: Filters;
  sort: Sort;
  setSort: (s: Sort) => void;
  search: boolean;
}) {
  const total = Object.values(filters).filter(Boolean).length;
  return (
    <div className="toolbar">
      <div className="title-count">
        <h2>{title}</h2>
        <span>
          {count(length)} {search ? "" : "sample "}
          {length === 1 ? "item" : "items"}
        </span>
      </div>
      <div className="tools">
        <button aria-haspopup="dialog" className="outline" onClick={open}>
          <SlidersHorizontal size={16} /> Filters {total > 0 && <b>{total}</b>}
        </button>
        <label className="sort outline">
          <ArrowUpDown size={16} />
          <span>Sort by</span> {sort} <ChevronDown size={15} />
          <select
            aria-label="Sort products"
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
          >
            <option>{search ? "Search order" : "Featured"}</option>
            {sortOptions.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
export function AppliedFilters({
  filters: f,
  change,
}: {
  filters: Filters;
  change: (v: Filters) => void;
}) {
  const summary: Record<keyof Filters, string> = {
    low: "From " + inr(Number(f.low)),
    high: "Up to " + inr(Number(f.high)),
    brand: f.brand,
    stock: "In stock",
    rating: f.rating + " stars & up",
    reviews: f.reviews + "+ reviews",
    discount: "On sale",
  };
  if (!Object.values(f).some(Boolean)) return null;
  return (
    <div className="applied">
      {(Object.keys(summary) as (keyof Filters)[]).map(
        (key) =>
          !!f[key] && (
            <button
              key={key}
              onClick={() => change({ ...f, [key]: noFilters[key] })}
            >
              {summary[key]}
              <X size={13} />
            </button>
          ),
      )}
      <button className="text-btn" onClick={() => change(noFilters)}>
        Clear all
      </button>
    </div>
  );
}
export function Pages({
  page,
  size,
  length,
  go,
}: {
  page: number;
  size: number;
  length: number;
  go: (n: number) => void;
}) {
  if (length <= size) return null;
  return (
    <nav className="pagination" aria-label="Product pages">
      <button
        className="icon"
        disabled={page === 0}
        aria-label="Previous page"
        onClick={() => go(page - 1)}
      >
        <ChevronLeft size={19} />
      </button>
      <span role="status">
        {count(page * size + 1)}–{count(Math.min(length, (page + 1) * size))} of{" "}
        {count(length)}
      </span>
      <button
        className="icon"
        disabled={(page + 1) * size >= length}
        aria-label="Next page"
        onClick={() => go(page + 1)}
      >
        <ChevronRight size={19} />
      </button>
    </nav>
  );
}
