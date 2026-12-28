import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Result } from "../../backend/src/contracts";

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const columnLabels = new Map(
  Object.entries({
    id: "ID",
    product: "Product",
    priceINR: "Price",
    stars: "Rating",
    rating: "Rating",
    reviewCount: "Reviews",
    inStock: "In stock",
    capacityL: "Capacity",
    ramGB: "RAM",
    storageGB: "Storage",
    warrantyMonths: "Warranty",
    discountPercent: "Discount",
    total: "Total",
    averageINR: "Average price",
    verified: "Verified",
    title: "Title",
    feedback: "Review",
  }),
);
function cellText(value: unknown, column: string) {
  if (value === null) return "Unavailable";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    if (column.endsWith("INR")) return inr.format(value);
    if (column === "ramGB" || column === "storageGB") return value + " GB";
    if (column === "capacityL") return value + " L";
    if (column === "discountPercent") return value + "%";
    if (column === "warrantyMonths") return value + " months";
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
const pageSize = 10;
const priority = [
  "product",
  "priceINR",
  "stars",
  "rating",
  "reviewCount",
  "inStock",
];
function cell(column: string, value: unknown) {
  if (column === "inStock" && typeof value === "boolean")
    return (
      <span className={value ? "stock-ok" : "stock-out"}>
        {value ? "In stock" : "Out of stock"}
      </span>
    );
  if ((column === "stars" || column === "rating") && typeof value === "number")
    return <span>{value} / 5</span>;
  return cellText(value, column);
}

export function ResultsTable({
  result: { columns, rows },
  comparison,
  catalog,
}: {
  result: Result;
  comparison: boolean;
  catalog: boolean;
}) {
  const [page, setPage] = useState(0);
  const [differences, setDifferences] = useState(false);
  const start = page * pageSize;
  const product = columns.indexOf("product");
  const indexes = columns.map((_, i) => i);
  const rank = (column: string) =>
    column === "id"
      ? 100
      : priority.includes(column)
        ? priority.indexOf(column)
        : 20;
  if (catalog && product >= 0)
    indexes.sort((a, b) => rank(columns[a]) - rank(columns[b]));
  const shown = indexes.filter(
    (i) =>
      i !== product && (!differences || !Object.is(rows[0][i], rows[1]?.[i])),
  );
  return (
    <>
      {comparison && (
        <label className="difference-toggle">
          <input
            type="checkbox"
            checked={differences}
            onChange={(e) => setDifferences(e.target.checked)}
          />
          Show differences only
        </label>
      )}
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Results table"
        key={page}
      >
        {comparison ? (
          <table className="comparison">
            <thead>
              <tr>
                <th scope="col">Specification</th>
                {rows.map((row, i) => (
                  <th scope="col" key={i}>
                    {String(row[product])}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((i) => (
                <tr key={columns[i]}>
                  <th scope="row">
                    {columnLabels.get(columns[i]) ?? columns[i]}
                  </th>
                  {rows.map((row, j) => (
                    <td key={j} data-column={columns[i]}>
                      {cell(columns[i], row[i])}
                    </td>
                  ))}
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={3}>All shown specifications match.</td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <table className={product >= 0 ? "listings" : undefined}>
            <thead>
              <tr>
                {indexes.map((i) => (
                  <th key={columns[i]} scope="col">
                    {columnLabels.get(columns[i]) ?? columns[i]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(start, start + pageSize).map((row, j) => (
                <tr key={start + j}>
                  {indexes.map((i) => (
                    <td key={columns[i]} data-column={columns[i]}>
                      {cell(columns[i], row[i])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {rows.length > pageSize && (
        <nav className="pagination" aria-label="Result pages">
          <button
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
            aria-label="Previous page"
          >
            <ChevronLeft size={17} />
          </button>
          <span role="status">
            {start + 1}–{Math.min(start + pageSize, rows.length)} of{" "}
            {rows.length}
          </span>
          <button
            disabled={start + pageSize >= rows.length}
            onClick={() => setPage(page + 1)}
            aria-label="Next page"
          >
            <ChevronRight size={17} />
          </button>
        </nav>
      )}
    </>
  );
}
