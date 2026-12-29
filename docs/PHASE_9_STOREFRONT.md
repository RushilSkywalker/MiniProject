# Phase 9 · Shopping and query inspection

## Review the interface

1. Open the local app with `npm run live` on the configured Mac, or open the [standalone demo](../output/offline/GraphQuery.html) after `npm run backup`. The second option works without a server or internet connection.
2. Choose **Headphones** and open **Filters**. Enter a maximum of ₹5,000 and a minimum of 100 reviews. Choose 4+ stars and select **In stock only**. Apply the filters and sort by price from low to high. Expect BeatLite Air, SoundWave Pro and Timbrix One.
3. Open **SoundWave Pro**. Check its ₹4,499 price, rating of 4.6 from 240 reviews, warranty and seller. The heart saves it in this browser. Select **Compare** for this product and a second one. Open the comparison and try **Show differences only**.
4. Choose the headphone example, then **Search**. In demo mode the results should be BeatLite Air at ₹2,499 and SoundWave Pro at ₹4,499. The demo runs against an eight-product sample. There is also a useful boundary case in the full catalog. Timbrix One costs exactly ₹5,000. A maximum of ₹5,000 includes it, while “under ₹5,000” excludes it.
5. On desktop, inspect the Cypher beside the results. On a phone, tap **View Cypher**. Expand **Query checks** and the original rows. Try a different price filter above the cards and verify that the original query and rows stay the same.
6. In the demo, open **All examples** to try the empty result and clarification cases. Use **All products** to return to browsing.

## What each mode does

| Action | Demo and offline | Live |
| --- | --- | --- |
| Browse before searching | 1,000 synthetic products in 15 categories | Same build-time catalog |
| Search in English | Five sample searches, two special outcomes, and an unsupported state for other questions | One AI translation followed by server checks and a read-only Neo4j query when the checks pass |
| Inspect a query | Simulated Cypher and sample rows when available | Generated Cypher, parameters, elapsed time, checks and returned rows when available |
| Sort, filter, save or compare | Local, no model calls | Local, no model calls |

The public deployment has a shared allowance of 100 searches per UTC day. The [release checklist](PHASE_11_DEPLOYMENT.md) covers the hosted version. A live model request can use API credits even if no products match.

## Where the data comes from

- [Catalog build](../frontend/catalog-build.ts) reads the project's synthetic dataset. It joins categories, brands, sellers and features and includes up to two review excerpts per product. Ratings and review counts come from the full dataset. The excerpts alone do not determine the averages.
- [Product matching](../frontend/src/catalog.ts) uses the live product ID and name, or the exact name for the small demo. It checks the returned price, rating, review count, availability and discount fields when present. An unmatched or duplicated listing falls back to the original table. Review text, totals, averages and named two-product comparisons have table views.
- The website caches the catalog as a versioned JSON file. The offline build includes it inside the HTML. Rebuild both copies when the dataset changes. The data represents a fixed snapshot, with no real seller feed or purchases.
- The [photo library](../frontend/src/photos/) contains a studio banner and 41 generated WebP product illustrations, prepared from two product sheets. Photos repeat across similar models and may differ from a listing's exact colour or design. Each image has a source record. No external image service runs during browsing.
- Saved items store only product IDs in browser storage when available. The comparison holds up to three products for the current page session. Asking another question keeps the comparison and resets the previous result filters. Name suggestions open product details directly.

## Layout and accessibility

The [shopping controls](../frontend/src/Shop.tsx) use Manrope, a white background, dark green actions, a mint banner and gold stars with numeric ratings. Product photos appear in four columns on wide screens, three at tablet widths and two on phones. Stock states have text labels. Dialogs support Escape and keyboard navigation.

The [query inspector](../frontend/src/Inspector.tsx) sits beside the results above 800 CSS pixels. At smaller widths the code opens on demand and collapses for each new request. Copy uses the original query. A query that passes the checks can still misinterpret a shopper's requirements. The app does not perform a second AI review.

## Reproduce the checks

From the repository root, run `npm run build`, `npm test` and `npm run backup`. The three database integration tests are opt-in and need the configured local reader. With that database running, use the following command for the full set.

```sh
GRAPHQUERY_TEST_READER=1 GRAPHQUERY_TEST_DATABASE=1 node --env-file=.env node_modules/vitest/vitest.mjs run
```

For browser checks, make Playwright available to Node and set `BROWSER_PATH` if using a local Chromium-based browser. These checks do not call the model.

| Command | What it checks |
| --- | --- |
| `node scripts/phase7/browser.cjs` | Demo server and saved live responses, result paging, comparison, reviews, query inspection, cancellation and errors |
| `node scripts/phase8/check-browser.cjs offline` | All five sample questions, two special outcomes, unsupported input and no network access |
| `node scripts/phase9/check-browser.cjs` | Browsing, category totals, combined filters, sorting, detail views, saved items, comparisons, suggestions and page width at 320, 390, 820 and 1,440 pixels |

The Phase 9 checks exercise the interface and local database. They do not establish a new model accuracy score or verify a new public deployment.
