# GraphQuery · Phase 4 database integration

**The complete synthetic catalog is in Neo4j AuraDB Free.** Both the Python validator and the Node.js database service returned the expected answers for all 19 reference searches. The website still opens in demo mode. The connected tests use known Cypher, so their success measures database behavior. The [Phase 5 guide](PHASE_5_LIVE_SEARCH.md) covers subsequent live translation and independent review tests.

[Report views](aura-graph.html) · [Queries to run in Aura](../database/aura_report.cypher) · [All 19 searches](../database/sample_queries.cypher) · [Parameters and answers](../database/search_cases.json)

## 1. What we verified

| Check | Observed result |
| --- | --- |
| Initial inventory | Empty, dedicated Aura database reached over `neo4j+s` |
| Schema | 6 unique ID constraints and 10 online search indexes |
| First completed import | 11,329 nodes and 17,338 directed relationships |
| Second import | 0 new nodes and 0 new relationships |
| Independent check after commit | Every ID, property value, data type and directed endpoint matched. Recomputed review counts and ratings matched. |
| Python and Node.js | Both ran the 18 Phase 2 cases plus the inclusive ₹30,000 boundary case. All 19 passed on Aura and locally. |
| Web request with the Aura import account | HTTP 503 with `DATABASE_ACCESS` before either model call |
| Local database in read-only mode | Neo4j rejected a controlled write with `WriteOnReadOnlyAccessDatabase`. The test transaction was rolled back. |
| Local HTTP request using fixed model responses | The real API and Neo4j returned the two expected in-stock headphones in price order. |

The figures below are screenshots of GraphQuery's [offline report views](aura-graph.html) rendered from Aura query results. They group records for readability. The [seven report queries](../database/aura_report.cypher) reproduce the source data, including two graph views in Neo4j Query.

![Six node counts and five directed relationship counts in the cloud catalog](screenshots/aura-catalog.png)

## 2. Classroom demonstration

1. Open **Query** for the running instance in the [Aura console](https://console.neo4j.io/). Keep the connection settings off screen. Run one statement at a time from [the report queries](../database/aura_report.cypher).
2. Start with the last query. Ask which headphones are in stock below ₹5,000 with at least four stars and 100 reviews. The answer is **BeatLite Air** at ₹2,499 with 4.2 stars, then **SoundWave Pro** at ₹4,499 with 4.6 stars.
3. Run the fourth query and choose the graph view. Show how product `P0211` connects to its category, manufacturer, seller and five features. Each arrow represents a stored relationship.
4. Run the fifth and sixth queries. SoundWave Pro has 240 reviews. Of the 15 reviews with one or two stars, 13 are verified purchases. This explains how a high average can coexist with specific complaints.
5. If internet access fails, open [the saved report](aura-graph.html). The website's separate eight-product demo illustrates the question, review and results screens.

![SoundWave Pro features, seller and the distribution of all 240 reviews](screenshots/aura-reviews.png)

## 3. How access works

The import program runs separately from Express. The Aura login can write data and manage indexes. It lacks permission to create a separate database reader. AuraDB Free excludes role-based access control. A console viewer assignment alone would not establish read-only database access. [Neo4j plan comparison](https://neo4j.com/pricing/) · [Aura user management](https://neo4j.com/docs/aura/user-management/)

For the free development setup, the same snapshot was loaded into Neo4j Community 5.26.29 on this Mac. The catalog database was then restarted with `server.databases.read_only=neo4j`. Only local connections are accepted, with authentication enabled and both HTTP interfaces disabled. The database-wide setting protects the catalog. It does not turn the local account into a separately provisioned cloud reader. The copies are independent snapshots with no automatic synchronization. [Neo4j read-only configuration](https://neo4j.com/docs/operations-manual/current/configuration/configuration-settings/#config_server.databases.read_only)

| Location | Purpose |
| --- | --- |
| `.env.import` | Private Aura address, database name and importer login for maintenance only |
| `.env` | Private local connection settings for the read-only catalog, demo mode selected, model key blank |
| `.local-neo4j/` | Private database files, local Neo4j and Java 21 installation on this Mac |
| `.venv/` | Isolated Python tools from [the dependency list](../database/requirements.txt) |
| [Live schema](../backend/config/live-schema.json) | Trusted label, property and relationship definitions used by the backend |

Keep these private files and folders out of shared archives. Git and Vercel ignore them. For a future hosted API, provision a reachable read-only database or a separate reader with verified grants. The Mac's loopback address works only on this Mac. Keep the importer credentials out of the website and deployment settings.

### What the server checks

1. [Express](../backend/src/app.ts) limits requests, validates the question and loads the schema. In live mode it checks the selected database before creating a model client. The health endpoint checks configuration only.
2. [The Neo4j service](../backend/src/services/neo4j.ts) verifies database identity and access. It accepts a read-only catalog or a standard reader with only the permitted roles and grants. Missing evidence stops the request. Remote connections require certificate-verified encryption.
3. [The workflow](../backend/src/services/workflow.ts) checks generated Cypher against the grammar, binds parameters, limits results to 100 rows by default and requests an independent review. Only an approved candidate continues.
4. Neo4j plans the same query with `EXPLAIN`. The server checks for unknown schema identifiers and a read-only plan before executing a read transaction. Planning and execution each have a default 10-second timeout. Failures return an error without substituting sample rows.

## 4. Repeat the checks

Use the repository root. These commands need no model key. Keep `APP_MODE=demo`.

### Cloud catalog

Run this data audit while Aura is running. It selects the importer settings and opens read transactions. It does not grant the application permission to use that account.

```sh
.venv/bin/python scripts/validate_neo4j.py --env-file .env.import --audit-import
```

The importer is only needed to load or restore the saved dataset. For a fresh database, follow the [Phase 3 setup](PHASE_3_DATABASE.md#connected-setup-for-a-dedicated-database) and use the exact database name supplied by Aura. Check that the target is dedicated to this project before applying the load.

```sh
.venv/bin/python scripts/import_neo4j.py --env-file .env.import --apply
```

The script checks an existing catalog before changing it. A matching snapshot adds zero records. If data differs, preserve it for inspection and use a separate empty target. The validator recognizes both `UNIQUENESS` and `NODE_PROPERTY_UNIQUENESS` metadata across the two tested servers.

### Read-only backend on this Mac

In one terminal, run the following and wait until Neo4j reports **Started**. Leave the terminal open for the duration of testing.

```sh
sh scripts/local_neo4j.sh console
```

In a second terminal in the same project folder, verify the account and run both connected tests. The first exercises the 19 queries directly through the Node.js database service. The second sends Q16 through `POST /api/query` with fixed generation and approval responses. It exercises a real database connection without contacting an LLM.

```sh
.venv/bin/python scripts/validate_neo4j.py --env-file .env --check-reader
GRAPHQUERY_TEST_READER=1 GRAPHQUERY_TEST_DATABASE=1 node --env-file=.env node_modules/vitest/vitest.mjs run
sh scripts/local_neo4j.sh stop
```

The [launcher](../scripts/local_neo4j.sh) uses this Mac's private installation. A fresh clone needs its own database. On another computer, use the [Phase 3 import procedure](PHASE_3_DATABASE.md#connected-setup-for-a-dedicated-database) on a dedicated local instance, enable read-only mode in `neo4j.conf` after loading, restart and set the connection in a private `.env`. The validator and connected tests work independently of the launcher.

### Troubleshooting

- **Aura is paused.** Resume it with the play button and wait for Running before the cloud audit. AuraDB Free pauses after 72 hours of inactivity. Resume it before it spends 30 days paused to avoid deletion. The browser can stay closed between sessions. [Aura instance lifecycle](https://neo4j.com/docs/aura/managing-instances/instance-actions/)
- **Connection failure.** Check the instance state, target database name, URI and credentials for the chosen environment. For local tests, check `sh scripts/local_neo4j.sh status`. Keep your password out of screenshots and command arguments.
- **Access denied.** Confirm that the application points to the read-only copy or a verified reader. Run `--check-reader` again. The Aura import login is expected to fail this check.
- **Connection lost during import.** Run the cloud audit before retrying. Schema changes commit separately from the data transaction. The original [catalog](../dataset/products.csv) and related CSV files can rebuild a new instance.
- **No matching rows.** Distinguish a successful empty search from an error. An aggregate count of zero still produces one row. Both cases appear in the reference suite.

## 5. Viva questions

**How do you know the cloud data is correct?** We compared all values and directed links against the original files and recalculated rating averages. Matching totals alone could hide a review linked to the wrong product.

**How did you avoid duplicates?** Unique IDs and parameterized `MERGE` statements protect identity. The importer verifies an existing catalog and skips data creation when it matches. We repeated the import to measure the result.

**Why use a second copy?** The cloud login can modify the catalog. The local database enforces read-only access while we test the search API. The same 19 searches verify that both copies give the same answers.

**Why have both a row cap and a timeout?** A query returning one average may inspect thousands of reviews. A row cap controls response size. The timeout limits work inside each transaction.

**What can we claim about accuracy?** All 19 hand-written queries returned the expected results. The Phase 5 development results cover model-generated queries. The planned held-out evaluation will test how well the system generalizes.
