# Phase 8 · Hosted GraphQuery

Open [GraphQuery Live](https://miniproject-one-pink.vercel.app/). The project Mac, Aura console and temporary sharing service can all be offline. Give the project code only to the people running the demonstration. The website is public and every search requires the code.

## Give a demonstration

1. On the project Mac open `.local-graphquery/production-access-code.txt` from the project folder. In Finder use Command+Shift+G to enter the path. Keep the code out of the report, slides and screen recordings. The code belongs in **Project access code**. Never enter an API key or database password in the form.
2. Ask **Find in-stock headphones under ₹4,000 with at least 4 stars and at least 100 reviews.** Expect BeatLite Air at ₹2,499.
3. Increase the budget to ₹5,000. SoundWave Pro at ₹4,499 now qualifies. Inspect the bound price, rating, stock and review count, the independent review, and the results.
4. Explain that questions go to OpenAI and that all product data is synthetic. After idle periods the first search may take longer while Neo4j starts. Search failures are reported explicitly.

## Hosting and limits

- **Web app.** [Vercel Hobby](https://vercel.com/docs/plans/hobby) hosts the student project. Vite builds the browser interface. Express handles `/api/health` and `/api/query` in Node.js functions. The public URL remains the same across deployments. Availability is subject to free plan limits.
- **Graph.** The [build script](../hosting/build.sh) checks the official Java and Neo4j archive hashes on Linux and validates the JSON and CSV data with the Phase 3 code. It builds the graph and indexes in a new directory. The packaged data contains 11,329 nodes and 17,338 relationships. No local data directory or administrator credentials are uploaded.
- **Search.** The function extracts a private copy and starts [embedded Neo4j Community](https://neo4j.com/docs/java-reference/current/java-embedded/setup/) with the catalog set to read-only and network connectors disabled. Startup checks database access and catalog counts. Each new question passes through model generation, server validation, independent review and Neo4j planning before retrieval. The same worker can serve later requests. A catalog change requires a rebuild. There is no synchronization with Aura or live store inventory.
- **Daily allowance.** The whole site shares 40 accepted searches per UTC day, resetting at 05:30 IST. A private [Vercel Blob](https://vercel.com/docs/vercel-blob/usage-and-pricing) stores only the daily count. Conditional updates prevent concurrent requests from claiming the last slot twice. A failed storage check stops the search. Invalid codes and malformed input use no slots. Cancellations, unsuccessful queries and clarifications can use a slot after reservation. The app also limits each running instance to three concurrent searches and 20 requests per observed IP per minute.
- **Credits.** OpenAI usage is separate from hosting. Each accepted request can invoke generation and review once each. These are request limits, not a guarantee of a specific API bill. If quota runs out the application reports an error. The offline version remains available.

## Production configuration

Use the repository root, the Vite preset and the checked-in [Vercel configuration](../vercel.json). Vercel installs dependencies with `npm ci`, runs `npm run build:vercel` and serves `dist/client`. The verified build used Linux, Node.js 26, Python 3, Corretto 21 and Neo4j Community 5.26.29. The repository allows Node.js 22.12 or later, so check the build log for the version selected by Vercel.

| Production setting | Value or purpose |
| --- | --- |
| `APP_MODE` | `live` |
| `CATALOG_SOURCE` | `embedded` |
| `OPENAI_API_KEY` | Server secret for the existing API project |
| `OPENAI_GENERATION_MODEL`, `OPENAI_VALIDATION_MODEL` | `gpt-6-luna` for both stages |
| `LIVE_ACCESS_CODE` | Independent random secret. The local copy is owner-readable and excluded from Git |
| Private Blob connection | Connect a private store to production for the shared counter. Vercel supplies storage credentials |

Keep production secrets out of previews and browser variables. Leave the Neo4j URI, username, password and database name unset for the embedded service. Development defaults to demo mode. The separate Phase 7 TLS reader checks apply to driver mode.

## Verify and recover

1. Run `npm run build`, `npm test` and `python3 -m unittest discover -s tests -p 'test_*.py'`. With the configured Phase 4 Mac or a supported Linux builder, run `bash hosting/build.sh` followed by `npm run verify:embedded` to replay 120 saved cases without API calls.
2. A push to the connected main branch deploys automatically. For staged releases use `vercel deploy --prod --skip-domain` before promotion. Confirm that health reports `live` and `requiresAccessCode: true`. A request without a code must return 401. Health alone does not check search connectivity.
3. Run the two searches above after promotion. With Playwright available to Node and `BROWSER_PATH` set to a Chromium browser, `node scripts/phase8/check-browser.cjs production` performs both checks using the private file on the Mac. This consumes two searches.
4. If a release fails, restore a known working deployment in Vercel. If an access code is exposed, replace the production secret and its private local copy, redeploy and restrict older releases. If the API key is compromised, revoke it through the API project owner.
5. For an independent local search, run `npm run live` on the configured Mac and open [localhost](http://127.0.0.1:3001/). Local searches use the Mac's own settings and credits. The optional `npm run present` command still creates a short-lived classroom link with a different code. It is unnecessary for the public site.

## Offline backup

Run `npm run backup` and open `output/offline/GraphQuery.html`. It contains five preset examples, empty results, a clarification and a rejected query. Other input returns an unsupported message. This separate demonstration works without a network, database or API credits. The `offline` browser check covers it with network access disabled.
