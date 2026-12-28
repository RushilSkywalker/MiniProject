# GraphQuery · Neo4j database design

**Phase 3 · VTU fifth-semester mini project**

The [Phase 4 guide](PHASE_4_AURA.md) records the subsequent Aura import and the persistent local read-only copy.

The Phase 2 catalog was imported twice into a temporary local Neo4j Community 5.26.12 database. The first import created **11,329 nodes and 17,338 relationships**. The second created zero additional records. All 19 reference searches passed through both the Python validator and the application's TypeScript database driver. The test instance was temporary. The web demo continues to use the eight-product fixture.

[Schema diagram](diagrams/catalog-schema.svg) · [Worked example](diagrams/product-example.svg) · [Reference queries](../database/sample_queries.cypher) · [Test parameters and answers](../database/search_cases.json)

## 1. Graph design

Each product represents one seller's listing. Its category, brand, seller, features and reviews have their own identities. Multiple products can point to the same brand or specification. A review belongs to exactly one listing.

![Catalog graph with directed relationships, cardinalities and property types](diagrams/catalog-schema.svg)

| Source | Directed relationship | Target | Links | Rule |
| --- | --- | --- | ---: | --- |
| Product | IN_CATEGORY | Category | 1,000 | One primary category per listing |
| Product | MANUFACTURED_BY | Brand | 1,000 | One manufacturer per listing |
| Product | SOLD_BY | Seller | 1,000 | One retailer per listing |
| Product | HAS_FEATURE | Feature | 4,338 | One or more specifications, at most one value per key on a listing |
| Product | HAS_REVIEW | Review | 10,000 | Zero or more per listing, one listing per review |

All relationships point out of Product and have no additional properties. A reverse traversal such as `(c:Category)<-[:IN_CATEGORY]-(p:Product)` follows the same stored link.

### Property dictionary

A question mark marks an optional field. Neo4j omits the property when the input is null. IDs are unique within their label. The six ID prefixes are distinct across this dataset.

| Node | Count | Properties by stored type |
| --- | ---: | --- |
| Product | 1,000 | **String** `id`, `name`, `description`, `categoryName` · **Integer** `originalPrice`, `price`, `reviewCount`, `warrantyMonths`, `ramGB?`, `storageGB?` · **Float** `discountPercent`, `rating?`, `capacityL?` · **Boolean** `inStock` |
| Category | 15 | **String** `id`, `name` |
| Brand | 50 | **String** `id`, `name` |
| Seller | 30 | **String** `id`, `name`, `city` · **Float** `rating` |
| Feature | 234 | **String** `id`, `name`, `key`, `textValue?`, `unit?` · **Float** `numberValue?` |
| Review | 10,000 | **String** `id`, `title`, `text` · **Integer** `rating` · **Boolean** `verifiedPurchase` |

The [trusted schema](../backend/config/live-schema.json) uses the application’s scalar types. Both Integer and Float map to `number`. Its descriptions explain missing values, units, category names and feature keys. The backend passes this same schema to generation and review. Import identifiers such as `brandId` become links. They are absent from the searchable product properties.

**Why copy four values?** The backend permits a single path with up to three directed hops. A category and two different feature nodes would form three branches around Product. The importer copies `categoryName` from Category and `ramGB`, `storageGB` and `capacityL` from corresponding numeric features when available. A path can now connect two features through Product and still filter the category. The source links remain present. The validator checks both the source links and copied values against the export. Any future update process must keep these values synchronized. Other unsupported patterns still require clarification or an unsupported response.

## 2. How to explain a search

![A Novexa Arc 8 phone connected to its category, manufacturer, seller, RAM and one review](diagrams/product-example.svg)

For “Which phones under ₹30k have at least 8 GB RAM, above 4.2 stars and over 500 reviews?”, the approved search should use the following pattern. This is Q02 in the reference file.

```cypher
MATCH (p:Product)
WHERE p.categoryName = $category AND p.price < $price AND p.ramGB >= $ram
  AND p.rating > $rating AND p.reviewCount > $reviews
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit
```

```json
{"category":"Smartphones","price":30000,"ram":8,"rating":4.2,"reviews":500,"limit":100}
```

The only match is Novexa Arc 8. Its ₹29,999 price passes the strict limit. Changing “under” to “up to” replaces `<` with `<=` in Q19 and adds Orivox Arc 8 at exactly ₹30,000. Both queries are valid Cypher. The distinction illustrates why independent review must check what the shopper meant.

### Reference searches

The first 18 numbered queries correspond to the [Phase 2 acceptance examples](PHASE_2_DATASET.md#validation-results). The [Cypher file](../database/sample_queries.cypher) holds one parameterized statement per ID. [The JSON file](../database/search_cases.json) provides inputs and expected ordered IDs or aggregate values. Select a single statement and its matching parameters when running manually. The validator runs the entire suite automatically.

| Query | Requirement | Verified result |
| --- | --- | --- |
| Q01 | Phones below ₹30k with 8 GB RAM or more | 40 |
| Q02 / Q19 | Add star and review thresholds, then include the price boundary | 1 / 2 |
| Q03 | Laptops at ₹50k–₹80k rated above 4.5 | 12 |
| Q04 | Same price range with an SSD and at least 16 GB RAM | 23 |
| Q05 | Noise-cancelling headphones with over 100 reviews | SoundWave Pro and QuietStudio Max |
| Q06 / Q09 | Cheapest GPS watches and cheapest wireless noise-cancelling headphones | Five ordered IDs each |
| Q07 | Count discounts above 30% | 261 |
| Q08 | Verified negative SoundWave Pro reviews | 13, with exact text checked |
| Q10 | Highest-rated watch below ₹10k | Wristova Mile |
| Q11 | Count available SSD laptops | 71 |
| Q12 / Q13 | Available headphones below ₹500 / count of 64 GB RAM tablets | Empty list / one row containing zero |
| Q14 | Waterproof backpacks meeting capacity and compartment limits | 5 |
| Q15 | Average TV price | ₹63,150.67 to two decimals |
| Q16 | Available headphones below ₹5k with at least 4 stars and 100 reviews | BeatLite Air and SoundWave Pro |
| Q17 | Brand, seller, category and warranty together | Novexa Arc 8 |
| Q18 | Compare price, RAM and storage | WorkBook 14 and CreatorBook 15 |

## 3. Reproduce the checks

Run commands from the repository root. The offline checks need Python 3.9+ and the existing Node dependencies. They never contact Neo4j or an LLM.

```sh
python3 scripts/import_neo4j.py
python3 scripts/validate_neo4j.py --offline
python3 -m unittest discover -s tests -p 'test_*.py'
npm test
```

The default import command is a dry run. It checks the Phase 2 CSV and JSON snapshot, the six labels, property types, relationship directions, totals and reference definitions. Only a connected run checks the database and Cypher results. The importer targets the original seed 2026, scale 1. Alternate catalogs require new expected counts and answers.

### Connected setup for a dedicated database

The following steps apply to a separate local test database or to Phase 4 after an Aura instance is available. Keep the small demo seed in its own database. The web server never invokes the importer.

1. Create an isolated Python environment and install the pinned database tools. On macOS or Linux, run the commands below. The Windows equivalent of `.venv/bin/python` is `.venv\Scripts\python.exe`.

   ```sh
   python3 -m venv .venv
   .venv/bin/python -m pip install -r database/requirements.txt
   ```

2. Copy [the importer template](../database/import.env.example) to `.env.import` in the repository root. Set `NEO4J_URI`, `NEO4J_DATABASE`, `NEO4J_IMPORT_USERNAME` and `NEO4J_IMPORT_PASSWORD`. Use an importer with read, write, constraint and index administration on the dedicated target. It must also be able to inspect schema and wait for indexes. Give it full visibility of that target for the initial inventory check.
3. Use the target’s secure `neo4j+s://` address for Aura. These Python tools allow unencrypted URIs only for loopback connections. An explicit settings file supplies the entire configuration. Omitting `--env-file` reads exported variables. [Neo4j connection options](https://neo4j.com/docs/python-manual/current/connect-advanced/)
4. Run the import once. Run it again to confirm that the second run reports zero new nodes and relationships.

   ```sh
   .venv/bin/python scripts/import_neo4j.py --env-file .env.import --apply
   ```

5. Configure the search account separately in the ignored `.env` using [the application template](../.env.example). Use the same target URI and database with `NEO4J_USERNAME` and `NEO4J_PASSWORD` for a database-enforced reader. Leave `APP_MODE=demo` for these checks. The database tests do not need an LLM key.

   ```sh
   .venv/bin/python scripts/validate_neo4j.py --env-file .env --check-reader
   GRAPHQUERY_TEST_DATABASE=1 node --env-file=.env node_modules/vitest/vitest.mjs run tests/graph-schema.test.ts
   ```

The optional application test uses the backend’s schema loader, allowlist parser, integer binding, `EXPLAIN`, driver read transactions and serialization. It passes known reference queries directly to the database service. It does not exercise model generation or review.

### Integrity and failure handling

- [The graph mapper](../scripts/graph_catalog.py) validates the saved input and prepares typed nodes and directed endpoint pairs. [The importer](../scripts/import_neo4j.py) refuses an unrelated, partial or altered target. A matching snapshot skips data writes. No automatic deletion or replacement is provided.
- [Six uniqueness constraints](../database/constraints.cypher) protect IDs. [Ten range indexes](../database/indexes.cypher) cover product name, price, rating, review count, discount percentage, category name, brand name, feature name and the two feature key/value combinations. Each statement uses `IF NOT EXISTS`. The importer verifies the actual definitions after creation. [Neo4j index syntax](https://neo4j.com/docs/cypher-manual/current/indexes/performance-indexes/create-indexes/)
- Schema changes commit separately. For this catalog, all nodes, relationships and verification queries share one explicit data transaction with a 180-second timeout. `UNWIND` processes 500 parameter maps per batch by default. `MERGE` identifies each record and link. An error before commit rolls back the data transaction. Constraints and indexes may remain. If a connection drops during commit, verify the database before retrying. [Neo4j Python transactions](https://neo4j.com/docs/python-manual/current/transactions/)
- [The validator](../scripts/validate_neo4j.py) uses [inspection queries](../database/validation_queries.cypher) to compare all IDs, types, values and directed endpoints, including duplicate and missing links. It recomputes counts and averages from reviews, checks query plans and compares results with the expected answers. Use a fresh dedicated target if an existing catalog differs. Preserve existing data for investigation.

### Access controls

Keep the importer credentials local and separate from the web runtime. Both credential files are ignored by Git. Only the trusted schema, examples and setup scripts belong in version control. The application retains the 100-row default, 10-second timeouts for planning and reading separately, strict parameter checks, independent review and the read-only plan check.

The `--check-reader` option accepts a database reporting read-only access or a reader-only role assignment with the standard public role. A custom role, changed privileges or restricted metadata access requires administrator verification. The option checks configuration and never attempts a write. Confirm effective permissions before enabling live searches. Read routing by itself cannot enforce permissions. [Neo4j roles](https://neo4j.com/docs/operations-manual/current/authentication-authorization/built-in-roles/) · [Database read-only settings](https://neo4j.com/docs/operations-manual/current/configuration/configuration-settings/#config_server.databases.read_only)

## 4. Local verification and limits

The local run used Neo4j Community 5.26.12, Java 21 and Python driver 5.28.2. After loading, the temporary instance was restarted with `server.databases.read_only=neo4j`. A controlled write attempt was refused. This exercised database-wide read-only mode using one local account.

- All six constraints and ten search indexes were online. Local `PROFILE` plans showed index seeks for 18 of 19 queries. Examples included the numeric feature index in Q01, price in Q03, product name in Q08 and brand name in Q17. Q13 used no index seek. The planner did not select the review-count index for this suite. Recheck plans against the target database before changing indexes.
- A changed price, a wrong numeric type, a missing link, an extra duplicate link and a reversed link each triggered validation failures in isolated transactions. Each test was rolled back and the full graph rechecked.
- Phase 3 verified the saved synthetic snapshot and manually written Cypher. Phase 4 repeated the searches against Aura. Actual model translation, review accuracy and production behavior require separate evaluation.

## 5. Viva preparation

**Why Neo4j?** Our search questions combine products with categories, specifications, sellers and reviews. A graph expresses those links directly. A relational design could answer the same questions with foreign keys and joins. We chose a graph to study natural-language translation into Cypher. We have no comparative speed benchmark.

**What is a node, property and relationship?** Novexa Arc 8 is a Product node. Its price is a property. Its HAS_FEATURE relationship connects it to the shared 8 GB RAM node.

**How do I read Cypher?** `MATCH` finds a pattern, `WHERE` applies conditions, `RETURN` selects columns, `ORDER BY` sets ranking and `LIMIT` caps rows. A dollar sign identifies a parameter supplied separately from query text.

**Why use both constraints and indexes?** The uniqueness constraints protect identities. Search indexes give the planner extra ways to locate matches. Validation also checks missing values, wrong types and links, which uniqueness alone cannot catch.

**What happens if the script runs twice?** The second run checks every existing record against the expected snapshot and skips data creation if it matches. The local rerun added zero records.

**Why does one review have five stars when the phone has 4.3?** An individual review stores one customer's score. The product stores the rounded mean of all 501 reviews. An unrated item has no average.

**How do you know the AI is right?** The team can compare the returned IDs, ranking and aggregate values with these reference answers. A successful database plan checks whether a query can run. Only a separate evaluation can measure how often generated queries preserve the shopper's intent.
