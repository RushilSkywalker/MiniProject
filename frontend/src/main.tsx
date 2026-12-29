import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/manrope";
import "./style.css";
import App from "./App";
import type { Product } from "./catalog";

declare const __CATALOG_URL__: string;
const root = ReactDOM.createRoot(document.getElementById("root")!);

async function loadCatalog() {
  root.render(
    <main className="empty-state" role="status">
      Loading products…
    </main>,
  );
  try {
    const response = await fetch(__CATALOG_URL__, {
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw Error();
    const listings: Product[] = await response.json();
    if (!Array.isArray(listings) || listings.length === 0) throw Error();
    root.render(
      <React.StrictMode>
        <App listings={listings} />
      </React.StrictMode>,
    );
  } catch {
    root.render(
      <main className="empty-state" role="alert">
        <h1>Couldn’t load the catalog</h1>
        <p>Check your connection and try again.</p>
        <button className="primary" onClick={loadCatalog}>
          Retry
        </button>
      </main>,
    );
  }
}
void loadCatalog();
