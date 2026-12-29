# GraphQuery: An LLM-Based Natural Language Interface for E-Commerce Product Search Using Neo4j

A fifth-semester VTU mini project that searches an e-commerce product catalog through English questions. Each live search uses one AI call to generate Cypher. You can inspect the query, its parameters and the results. The code uses direct SDK calls and small service modules so its architecture can be explained in a viva.

The [Phase 1 requirements](docs/PHASE_1_REQUIREMENTS.md) define the target catalog, search rules, examples and architecture. The [one-page project brief](output/pdf/GraphQuery_Phase_1_Brief.pdf) summarizes the proposal for faculty review. The [hosted application](https://miniproject-one-pink.vercel.app/) accepts new questions about 1,000 synthetic products. The standalone demo lets you browse the same 1,000 listings. Its preset searches use a separate sample of eight products.

The [Phase 2 dataset guide](docs/PHASE_2_DATASET.md) covers the separate [synthetic catalog](dataset/products.csv) of 1,000 products, 10,000 reviews and 15 categories. It includes a walkthrough, reproducible generation instructions and expected results for 18 searches. Run `python3 scripts/validate_dataset.py` and `python3 tests/test_dataset.py` to check the files offline.

The [Phase 3 database guide](docs/PHASE_3_DATABASE.md) includes the [schema diagram](docs/diagrams/catalog-schema.svg), a [sample product graph](docs/diagrams/product-example.svg), import instructions and verification results. Run `python3 scripts/import_neo4j.py` for a credential-free dry run.

The [Phase 4 integration guide](docs/PHASE_4_AURA.md) covers the verified Aura catalog, the local read-only copy, [graph screenshots](docs/aura-graph.html) and the classroom demonstration. All 19 reference queries passed against both databases. The Aura import account can write and cannot serve as the web application's reader.

The [Phase 6 evaluation](docs/PHASE_6_EVALUATION.md) compares the same generated queries with and without an additional AI review. Both versions matched 85 of 100 expected outcomes. Review withheld one of eight incorrect results and raised median workflow time from 3.18 to 4.70 seconds. The app now uses the no-review policy. Only the paired benchmark and its saved replay include a review arm. See the [three-page report](output/pdf/GraphQuery_Phase_6_Evaluation.pdf) and [per-question results](docs/phase6/questions.csv). Run `npm run evaluate:replay` with the local catalog running to check saved responses without API calls.

The [Phase 7 readiness guide](docs/PHASE_7_READINESS.md) covers the updated interface, 20 new live questions, API costs and hosting checks. Run `npm run verify:local` with the local catalog running to replay all 20 cases without model calls.

## Phase 8 · Present the project

- Open [GraphQuery Live](https://miniproject-one-pink.vercel.app/) and ask an English product question directly. The five examples are editable. Hosting runs independently of the project Mac.
- As an optional fallback, run `npm run present` on the configured project Mac for a temporary, code-protected HTTPS link to the live catalog. Open `.local-graphquery/access-code.txt` locally. The Mac must stay awake. Control+C ends sharing.
- Run `npm run backup` and open `output/offline/GraphQuery.html` for the standalone demo. It works without a network, API key, database or local server.

The [Phase 8 deployment guide](docs/PHASE_8_DEPLOYMENT.md) explains the limits, checks and recovery steps. Live searches use OpenAI credits. Local demo mode and the standalone backup use no model credits.

## Phase 9 · Browse and compare products

The [shopping guide](docs/PHASE_9_STOREFRONT.md) covers the catalog, filters, product details, saved list, comparisons and Cypher inspector. Browsing and comparing products use no API credits.

## Phase 10 · Testing and evaluation

The single-call application matched **98 of 100** first-pass outcomes. Both misses passed separate targeted retests. See the [evaluation and test commands](docs/PHASE_10_EVALUATION.md), [two-page report](output/pdf/GraphQuery_Phase_10_Evaluation.pdf), [per-question results](docs/phase10/questions.csv) and [human verification worksheet](docs/phase10/checks.html). The Phase 6 research comparison remains unchanged.

## Phase 11 · Public release

Open [GraphQuery](https://miniproject-one-pink.vercel.app/) to browse the catalog or ask a new question. See the [release checklist](docs/PHASE_11_DEPLOYMENT.md) for the free hosting setup, automated checks, phone test, offline backup and recovery instructions.

## Live product search on the project Mac

Run `npm run live` and open [GraphQuery](http://127.0.0.1:3001) after the read-only check passes. This starts the private Phase 4 catalog and serves the compiled site locally. The live workflow uses one OpenAI call for a successful search and consumes API credits. Press Control+C to stop. The default demo configuration stays intact.

The [Phase 5 guide](docs/PHASE_5_LIVE_SEARCH.md) includes a walkthrough, [desktop search](docs/screenshots/phase5-search.png), [mobile comparison](docs/screenshots/phase5-comparison.png), [results](docs/phase5-results.json) and troubleshooting. Run `npm run evaluate:live -- Q16` to test a single live question with the database running. Keep API keys in the local server environment.

## Quick start — no credentials needed

Prerequisites: Node.js **22.12+** (Node 22 LTS recommended) and npm. Run every command from this repository root.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**. The API runs at http://127.0.0.1:3001. Choose an example, then click **Search**. You do not need an `.env` file for demo mode. Stop both development processes with Ctrl+C.

```sh
npm test            # focused Vitest tests
npm run typecheck  # frontend, backend, and tests
npm run build      # type checks + Vite frontend + compiled backend
npm start          # serves the built UI and API at http://127.0.0.1:3001
```

`npm install` is also supported; `npm ci` reproduces the committed lockfile. The development Vite proxy targets port 3001. If changing `PORT` for development, update the proxy in `vite.config.ts` too. Production uses the same Express origin. Express binds to localhost. The public catalog accepts anonymous searches. The [hosting checklist](docs/PHASE_7_READINESS.md#hosting-options) covers private driver-based deployments.

## Production on Vercel Hobby

The hosted app builds a read-only Neo4j Community snapshot from the validated catalog. A Vercel Function runs Cypher against that snapshot. No local server, tunnel or Aura login is needed. A private Upstash Redis counter allows 100 accepted searches across the entire site per UTC day, resetting at 05:30 IST. There is no IP or device limit, so one visitor can use all 100. Each accepted search makes at most one OpenAI request using existing credits.

See the [deployment guide](docs/PHASE_8_DEPLOYMENT.md) for configuration, verification, recovery and the offline backup. A clean checkout with no production settings defaults to demo mode.

## Stack and layout

React 19 + Vite + Tailwind CSS 4; Node.js + Express 5; TypeScript; official OpenAI and Neo4j SDKs; Zod validation; Vitest + Supertest. Manrope fonts are bundled locally, with Lucide icons. Public searches require no sign-in or project code.

| Location | Responsibility |
| --- | --- |
| `frontend/src/App.tsx` | Question form, examples, states, query, parameters, results |
| `frontend/catalog-build.ts` | Public catalog snapshot for the website and offline demo |
| `frontend/src/catalog.ts` and `frontend/src/Shop.tsx` | Product matching, filters, list, details and comparisons |
| `frontend/src/Inspector.tsx` | Cypher, parameters, server checks and source rows |
| `frontend/src/ResultsTable.tsx` | Product and review tables, comparisons, paging and display units |
| `frontend/src/style.css` | Responsive UI and Tailwind integration |
| `backend/src/config.ts` | Environment validation and live requirements |
| `backend/src/services/schema.ts` | Validated, replaceable trusted schema |
| `backend/src/services/generation.ts` | English to Cypher in one OpenAI request |
| `backend/src/services/review.ts` | Optional second request for the Phase 6 research comparison only |
| `backend/src/services/openai.ts` | Structured Outputs and SDK error handling |
| `backend/src/services/safety.ts` | Lexer, grammar parser, identifiers, types, limits |
| `backend/src/services/neo4j.ts` | Local and remote database driver, EXPLAIN, reads and serialization |
| `hosting/` and `backend/src/services/embedded.ts` | Build and query the hosted read-only Neo4j snapshot |
| `backend/src/services/budget.ts` | Shared daily limit for hosted snapshot searches |
| `backend/src/services/workflow.ts` | Ordered gates and common outcomes |
| `backend/src/demo/` | Fictional data and deterministic adapters |
| `backend/src/app.ts` | API routes, rate limits, errors, static frontend |
| `tests/` | Workflow, grammar, HTTP and mocked SDK tests |
| [Phase 1 requirements](docs/PHASE_1_REQUIREMENTS.md) | Objectives, scope, 15 categories and search acceptance criteria |
| [Phase 2 dataset](docs/PHASE_2_DATASET.md) | CSV and JSON files, Python scripts, relationships and search tests |
| [Phase 3 database](docs/PHASE_3_DATABASE.md) | Trusted schema, diagrams, local import, Cypher examples and validation |
| [Phase 4 integration](docs/PHASE_4_AURA.md) | Cloud verification, permissions, read-only backend tests and recovery |
| [Phase 5 live search](docs/PHASE_5_LIVE_SEARCH.md) | OpenAI translation, independent review, catalog checks and live results |
| [Phase 6 evaluation](docs/PHASE_6_EVALUATION.md) | Paired evaluation, accuracy, error analysis, latency and retests |
| [Project report](docs/PROJECT_REPORT.md) | Architecture, viva explanation, demonstration |

## Demo mode

The mode badge and results explicitly label simulation. Demo adapters use the same service contracts and safety parser as live adapters. They make **zero OpenAI or Neo4j network calls**, and return deterministic values derived from the sample data. They do not emulate arbitrary Cypher.

Supported questions (case-insensitive, one trailing punctuation mark optional):

1. **Find in-stock headphones under INR 5000 with a rating of at least 4.** — BeatLite Air (INR 2,499), SoundWave Pro (INR 4,499), cheapest first.
2. **Show available laptops priced between INR 40000 and INR 70000.** — WorkBook 14 (INR 54,999), CreatorBook 15 (INR 68,999). Price boundaries are inclusive.
3. **Which in-stock headphones have noise cancellation?** — SoundWave Pro, QuietStudio Max, cheapest first.
4. **Show verified customer reviews for SoundWave Pro.** — two selected review excerpts, highest rating first.
5. **Find in-stock products rated at least 4.5 with 100 or more reviews.** — QuietStudio Max, CreatorBook 15, SoundWave Pro, WorkBook 14, highest rating first.

All products, prices and reviews are fictional. Prices use INR and ratings are out of 5. Product `rating` and `reviewCount` are catalog summary snapshots. The Review nodes contain selected excerpts, **not** the full review corpus, so those excerpts are not used to recalculate catalog averages. Unavailable products are excluded from the availability-based examples.

Other outcomes, under **Explore other outcomes**:

- **Find in-stock headphones under INR 500.** — successful empty result.
- **Find the best product for me.** — asks for category, budget and must-have features.

Every other question gets an unsupported response, not invented results. The demo supports the listed exact examples rather than general paraphrasing. The optional `backend/config/demo-seed.cypher` can load the same fictional product catalog into a **separate development database**. Run it manually only if desired. The app never seeds or modifies any database automatically.

## Configure live mode with a Neo4j driver

1. If `.env` is missing, copy `.env.example` to `.env`. Preserve existing local settings.
2. Enter the OpenAI key, Neo4j URI, username, password, and database name.
3. For the GraphQuery catalog, follow the [import and validation guide](docs/PHASE_3_DATABASE.md) and keep the supplied `backend/config/live-schema.json`. For a different database, prepare a matching schema in the format below and set its path explicitly.
4. Set `GRAPH_SCHEMA_PATH` and `OPENAI_GENERATION_MODEL`. Choose a model available to your account that supports the Responses API and Structured Outputs.
5. Verify database-enforced **read-only** access using the [connected checks](docs/PHASE_4_AURA.md#4-repeat-the-checks). Remote URIs must use `neo4j+s` or `bolt+s`. Keep credentials in their separate fields.
6. Set `APP_MODE=live` and restart. `/api/health` reports configuration readiness, **not** successful authentication, connectivity, or semantic schema accuracy. Submit a known question to verify the real integration.

No frontend or orchestration changes are needed for a different domain. The supported grammar remains deliberately narrow; some questions will need clarification or be unsupported. A live failure **never** falls back to demo results.

### Environment variables

| Variable | Default / purpose |
| --- | --- |
| `APP_MODE` | Defaults to `demo`. Use `live` for new queries. |
| `CATALOG_SOURCE` | Defaults to `driver`. Use `embedded` for the hosted catalog. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Private Upstash Redis connection for the shared daily allowance |
| `OPENAI_API_KEY` | Required only in live; server secret |
| `OPENAI_GENERATION_MODEL` | `gpt-6-luna`; generation model, configurable |
| `NEO4J_URI` | Required for live driver mode, e.g. your `neo4j+s://...` URI |
| `NEO4J_USERNAME` | Required for live driver mode, read-only database user |
| `NEO4J_PASSWORD` | Required for live driver mode, server secret |
| `NEO4J_DATABASE` | Required for live driver mode, explicit target database |
| `GRAPH_SCHEMA_PATH` | `backend/config/live-schema.json`; relative to repository root or absolute |
| `MAX_RESULT_ROWS` | `100`; integer 1–1000 |
| `NEO4J_QUERY_TIMEOUT_MS` | `10000`; integer 100–60000, applied to planning and execution separately |
| `LIVE_CONCURRENCY` | Default 3 concurrent live requests per process, adjustable from 1 to 10 |
| `LIVE_ACCESS_CODE` | Only required for private hosted driver mode. Unused by the public embedded catalog. |
| `PORT` | `3001`; backend listening port |
| `FRONTEND_ORIGIN` | `http://127.0.0.1:5173`; development CORS origin |

Real `.env` and `.env.import` files are ignored in Git. The live schema contains only catalog definitions and belongs in the repository. Never put credentials in `VITE_` variables, browser storage, source files, or API responses. Live requests send the English question, schema, and generated parameters to OpenAI. Ensure these inputs are suitable for your intended use.

### Schema configuration format

```json
{
  "name": "Your graph",
  "nodes": [
    {
      "label": "Person",
      "description": "A person in the dataset",
      "properties": { "name": "string", "age": "number", "active": "boolean" }
    },
    {
      "label": "Team",
      "description": "A team",
      "properties": { "name": "string" }
    }
  ],
  "relationships": [
    {
      "type": "MEMBER_OF",
      "from": "Person",
      "to": "Team",
      "description": "Person belongs to Team, directed Person → Team",
      "properties": { "since": "number" }
    }
  ]
}
```

The supplied schema opts into the shopping rules with `"profile": "catalog"`. Omit this optional field for unrelated graphs.

Identifiers must start with an ASCII letter and contain only letters, digits, and underscores. Node labels and relationship patterns must be unique; relationship endpoints must exist. Use `{}` for no properties. The format supports scalar string, number, and boolean properties in this first version. Relationships are directed; list each supported pattern with a useful description. Temporal database values can be displayed, but temporal filter construction is outside the initial grammar. No schema is inferred from the demo or from a model. Unknown/invalid configuration blocks live queries.

## Query pipeline and safety

1. Validate an English question (1–1000 characters, no extra request fields).
2. Load the trusted schema for the selected mode. Live requests verify read-only database access before contacting the model.
3. Make a Structured Outputs generation request.
4. Validate its shape, typed parameters, identifiers and conservative query grammar. Bind the row limit to `min(requested, MAX_RESULT_ROWS)`.
5. Run `EXPLAIN` with the same query and parameters. Stop on planning errors, non-read plans or unknown labels, properties and relationships.
6. Execute the identical candidate in a read transaction with a timeout. Display the results directly.

A successful live query uses exactly one OpenAI request. SDK retries are disabled. Clarification requests, unsupported questions, refusals, incomplete responses, malformed output and missing parameters stop the workflow before retrieval.

The paired research script alone accepts an optional `OPENAI_VALIDATION_MODEL` override. It defaults to the generation model.

The safety service is a **full-consumption lexer and recursive-descent allowlist parser**, not a regex keyword blacklist. Its small language supports:

- `MATCH` one labeled node or a connected chain of at most three fixed, directed, typed relationships. Label each new node. The catalog also permits up to three one-hop branches from the same bound Product to distinct neighbor variables. Catalog results use scalar columns.
- Optional `WHERE` comparisons between known properties and parameters, joined with `AND`/`OR`, optionally grouped with parentheses.
- Comparisons `=`, `<>`, `<`, `<=`, `>`, `>=`, `IN`, `CONTAINS`, `STARTS WITH`, `ENDS WITH`.
- `RETURN` variables, properties, or non-nested `count`, `sum`, `avg`, `min`, `max`, `toLower`, `toUpper`. `count(*)` and `count(DISTINCT variable)` are supported. Each expression needs a unique `AS` alias. `RETURN DISTINCT` is supported.
- Optional `ORDER BY` returned aliases with `ASC`/`DESC`.
- Mandatory final `LIMIT $parameter`, a dedicated positive integer parameter. Smaller requested limits are preserved; oversized limits are capped before planning.

Catalog translation binds bare numeric and boolean constants in comparison or limit positions before planning. The checked candidate uses parameters throughout. No quoted filter literals, quoted identifiers, comments, write/admin clauses, arbitrary procedure calls, data loads, multiple statements, disconnected patterns, variable-length traversals, `WITH`, `UNION`, subqueries, arithmetic, `SKIP`, `OPTIONAL MATCH`, nested functions, or `collect`. Schema and parameter types are checked. Dynamic parameters are typed name/value entries converted to a safe map. LIMIT is never blindly appended. The UI reports when the limit is reached, which means additional matches **may** exist; it does not claim to know the full count.

**Defense in depth:** parser restrictions reduce the surface, but are not a substitute for database authorization. Driver read routing is a routing/access-mode hint; the database account must enforce read-only permissions. `LIMIT` caps returned rows, not graph traversal or aggregation cost; database timeouts remain necessary. A valid query can still misinterpret a shopper’s request. `EXPLAIN` checks syntax and planning, not intended meaning or data accuracy. The graph could change between planning and retrieval.

In driver mode the application reuses a Neo4j driver, closes per-call sessions in `finally`, and closes the driver on shutdown. Results preserve columns even for zero rows. Small integers become numbers, integers outside JavaScript's safe range become decimal strings, temporal values become strings, and nodes/relationships become structured objects with element IDs and properties. Lists, nulls, and nested maps are recursive. There is no integer truncation.

## API examples

```sh
curl http://127.0.0.1:3001/api/health
curl -X POST http://127.0.0.1:3001/api/query \
  -H 'Content-Type: application/json' \
  -d '{"question":"Which in-stock headphones have noise cancellation?"}'
```

A successful response contains these fields (elapsed time varies):

```json
{
  "ok": true,
  "mode": "demo",
  "status": "success",
  "message": "Query completed.",
  "elapsedMs": 2,
  "generation": {
    "status": "generated",
    "cypher": "MATCH (c:Category)<-[:IN_CATEGORY]-(p:Product)-[:HAS_FEATURE]->(f:Feature) WHERE c.name = $category AND p.inStock = $inStock AND f.name = $feature RETURN p.name AS product, p.price AS priceINR, p.rating AS rating, p.reviewCount AS reviewCount ORDER BY priceINR ASC, product ASC LIMIT $limit",
    "parameters": [
      {
        "name": "category",
        "type": "string",
        "value": "Headphones"
      },
      {
        "name": "inStock",
        "type": "boolean",
        "value": true
      },
      {
        "name": "feature",
        "type": "string",
        "value": "Noise cancellation"
      },
      {
        "name": "limit",
        "type": "number",
        "value": 100
      }
    ],
    "explanation": "Finds in-stock headphones with noise cancellation, cheapest first.",
    "clarification": null
  },
  "candidate": {
    "cypher": "MATCH (c:Category)<-[:IN_CATEGORY]-(p:Product)-[:HAS_FEATURE]->(f:Feature) WHERE c.name = $category AND p.inStock = $inStock AND f.name = $feature RETURN p.name AS product, p.price AS priceINR, p.rating AS rating, p.reviewCount AS reviewCount ORDER BY priceINR ASC, product ASC LIMIT $limit",
    "parameters": {
      "category": "Headphones",
      "inStock": true,
      "feature": "Noise cancellation",
      "limit": 100
    },
    "limit": 100
  },
  "result": {
    "columns": [
      "product",
      "priceINR",
      "rating",
      "reviewCount"
    ],
    "rows": [
      [
        "SoundWave Pro",
        4499,
        4.6,
        240
      ],
      [
        "QuietStudio Max",
        7999,
        4.8,
        320
      ]
    ]
  },
  "rowCount": 2,
  "limitReached": false
}
```

`generation` is the model output; `candidate` is the finalized query and bound parameters used for planning and execution. HTTP 200 can also carry `empty`, `unsupported`, or `clarification_required`; only successful retrieval has `ok: true`. Errors contain `ok:false`, `mode`, `status:error`, `message`, `elapsedMs`, and `error:{code,message}`; pipeline errors retain available query details. No credentials or internal stack traces are returned. Input errors use 400, invalid private presentation codes 401, disallowed origins 403, oversized requests 413, restrictions 422, request limits 429, configuration problems 503, upstream connection failures 502 and timeouts 504. The public catalog shares a global daily quota. JSON bodies are limited to 16 KB. No raw-Cypher execution route exists.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Cannot reach backend | Run `npm run dev` from repository root; ensure ports 3001/5173 are free |
| `DAILY_LIMIT` | The 100 shared searches have been used. Try again after 05:30 IST. |
| `BUDGET_UNAVAILABLE` | Check the production Redis connection before retrying. |
| `BUSY` | Wait five seconds, then try again. |
| Missing live configuration | Fill `.env`, set live schema path, restart backend |
| Invalid schema | Match the documented format and identifiers; ensure file exists |
| OpenAI authentication | Check server API key and project access |
| OpenAI rate limit | Wait before retrying. For insufficient quota, check the project balance. |
| Price, feature or stock check stopped a query | Restate the exact requirement, unit and price boundary. The failed translation was blocked. |
| Model unavailable / incomplete | Verify model access and Structured Outputs support; simplify the question |
| Query restricted | The requested structure is outside this intentionally small grammar |
| Neo4j connection failure | Verify URI, database name, network reachability, credentials, permissions |
| `DATABASE_ACCESS` | Check the catalog's access mode and the reader's effective privileges. Keep importer credentials separate. |
| Planning/schema mismatch | Compare the configured schema with actual labels, properties and directions |
| Query timeout | Narrow filters; inspect database indexing and workload |
| Empty results | Query ran; verify the requested values actually exist |
| Browser copy unavailable | Select the query text and copy manually |
| Port already in use | Stop the other service; or change backend port and development proxy together |

## Verification and remaining live checks

Automated tests cover gate ordering; exact candidate identity; rejected/ambiguous/invalid outputs; unsafe syntax; missing/type-invalid parameters; limits; all demo examples and edge cases; API input/rate limiting; missing live configuration; no silent fallback; one mocked generation request per successful live search; refusal/incomplete handling; mocked Neo4j planning and session closure; and serialization including large integers.

**Local live checks passed.** Phase 5 tested OpenAI generation and review against the read-only local catalog. The [verification record](docs/VERIFICATION.md) separates those tests from earlier direct Aura checks. Phase 6 recorded the first 100-question comparison and separate targeted retests. Phase 7 matched all 20 new questions in a separate live run. Phase 8 verified real custom searches on Vercel using the packaged read-only database.

Implementation references: [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses), [Neo4j JavaScript transactions](https://neo4j.com/docs/javascript-manual/current/transactions/), and [Neo4j data types](https://neo4j.com/docs/javascript-manual/current/data-types/). The implementation uses `responses.parse` with `text.format: zodTextFormat(...)`.
