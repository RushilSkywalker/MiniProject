# GraphQuery · Phase 7 readiness

**The live classroom version is ready on the project Mac.** Open [GraphQuery](http://127.0.0.1:3001) with `npm run live` running. The [public demo](https://miniproject-one-pink.vercel.app/) still serves the previous version and its five preset questions. This was the status at the end of Phase 7. See the [Phase 8 guide](PHASE_8_DEPLOYMENT.md) for the subsequent release.

## What to demonstrate

1. Ask “Show wireless noise-cancelling headphones priced below ₹7,500.” The synthetic catalog has 18 matches. The first page displays 10, with the product and price first. Move to the second page to see the last eight. The page controls reuse the received results.
2. Choose **View Cypher**. Explain how two different feature relationships and a strict price limit form the search. Open the parameters to show the bound values. During Phase 7 a separate model request reviewed the query. The current app runs server checks before Neo4j plans and executes it.
3. Ask “Compare CreatorBook 15 with WorkBook Edge on price, RAM and storage.” Select **Show differences only**. The comparison filters the displayed rows locally.
4. Ask “I need a camera under ₹20,000 but also above ₹60,000.” The expected action is to ask for clarification. The current catalog has no cameras under ₹800, so that simpler question should return an empty table. The two outcomes have different meanings.

New live searches use API credits and responses may vary. Control+Enter or Command+Enter submits the form. Cancel stops the browser request and signals pending model work. Work already processed may still be billed. If the provider is unavailable, use the explicitly labeled demo for the five preset questions.

## Results on 28 December 2026

We computed [20 new expected answers](../evaluation/phase7.json) from the CSV catalog using [SQLite](../scripts/phase7/references.py) before submitting the questions. We used the real Express query route, the local read-only database and GPT-6 Luna for both model calls. Each question was submitted once, sequentially. The [first run](phase7-results.json) records the key fingerprint, model outputs, bound queries, answer IDs or totals, timings and token usage.

| Measurement | Result |
| --- | --- |
| Exact outcomes | 20 of 20, including 17 nonempty answers, one empty answer, one clarification and one unsupported request |
| Local HTTP duration, including the access check | 5.00 s median, 5.93 s 95th percentile using nearest rank, 9.90 s maximum |
| Generation and review | 20 generation calls and 18 independent reviews |
| Model usage on the 20 questions | 64,721 input tokens including 21,413 cached, plus 10,885 output |
| Replay of the latest saved response per Phase 6 question | 90 reads and 10 early stops matched, no additional model calls |

The scorer compares ordered IDs, required result fields, applicable limits and the expected decision. It accepts averages within half a paisa. Extra columns are allowed. The questions were written for this project and several cover similar concepts to earlier tests. The [original Phase 6 comparison](PHASE_6_EVALUATION.md) remains **85/100** for both versions. A fresh, independently authored 100-question evaluation would be needed for a stronger comparison. Saved responses test the current parser and reader without testing fresh translations.

## Changes and API cost

- The default generator and reviewer now use `gpt-6-luna`. OpenAI lists 14 January 2027 as the shutdown date for GPT-4.1 mini and recommends GPT-6 Luna. [OpenAI retirement schedule](https://developers.openai.com/api/docs/deprecations)
- Both models passed the [same seven checks](phase7-model-checks.json), comprising Q04, Q08, Q16, Q18 and three deliberately incorrect reviewer inputs R1–R3. With GPT-4.1 mini, the shorter instructions and schema used 18,850 input tokens against 23,829 for the same cases in [Phase 5](phase5-results.json), a 21% reduction on this sample. GPT-6 Luna used 18,818 input tokens for these checks.
- The two model checks plus the 20-question run used 60 calls and 117,767 tokens. Estimated standard API cost was approximately US$0.02–0.03 across those runs. This uses reported input, cached input and output counts, allowing for cache writes. The provider's billing record determines the actual charge. [GPT-6 Luna pricing](https://developers.openai.com/api/docs/models/gpt-6-luna) and [GPT-4.1 mini pricing](https://developers.openai.com/api/docs/models/gpt-4.1-mini)
- The parser checks recognized budget, stock and verified-review conditions on each possible filter branch. It allows at most 32 combinations. The server checks database privileges before sending the question to OpenAI. It reuses the client, schema and driver. Defaults are three concurrent searches per process, 20 requests per minute per observed client address, 30 seconds per model request and 10 seconds per database operation. An 85-second cancellation timer stops pending model requests and prevents later stages from starting. Active database operations remain subject to their own timeout.
- The browser offers retry, editing, cancellation and access-code entry when required. The app keeps the code in the password field for the current page only. It sends the code in the Authorization header to this site's query endpoint. It does not store it in browser storage, send it to OpenAI or put it in a URL.

## Reproduce checks

Run from the project root after `npm ci`. The project Mac already has the private database and local settings. In one terminal start `npm run live`. Run the following in another terminal. These checks make **zero model calls**.

```sh
python3 scripts/phase7/references.py
python3 -m unittest discover -s tests -p 'test_*.py'
GRAPHQUERY_TEST_READER=1 GRAPHQUERY_TEST_DATABASE=1 node --env-file=.env node_modules/vitest/vitest.mjs run
npm run verify:local
npm run evaluate:replay
npm audit --audit-level=moderate
```

The optional [browser check](../scripts/phase7/browser.cjs) uses Playwright with a locally installed Chromium browser. With Playwright on the Node module path, run `node scripts/phase7/browser.cjs` after a build. Set `BROWSER_PATH` to the executable if necessary. The test starts an isolated demo server and uses saved responses for live interface states.

**Paid retest only.** `npm run evaluate:phase7 -- T02` submits one question. Omitting the ID runs all 20 again. The runner saves a new file in the ignored `output/live-tests/phase7/` directory. It leaves the original results intact.

## Hosting options

The existing Aura login has write privileges and lacks authority to provision a reader. Both Aura and the local database passed 19 reference queries and contained 11,329 nodes and 17,338 directed relationships. The Aura audit used a separate maintenance process. Keep `.env.import` outside the web environment. [Phase 4 access details](PHASE_4_AURA.md#3-how-access-works)

**Public demo.** Keep `APP_MODE=demo` and omit credentials. From a clean copy without local settings, the build and both API entry points passed all five preset questions. An unconfigured live serverless instance refused access. This was a local build check. The current public deployment independently returned a working home page, demo health and two products for its first example.

**Private presentation server.** The tested same-machine option uses the full repository, Node 22.12+, the installed development dependencies and an independently loaded local Neo4j instance. Follow the [dedicated database setup](PHASE_3_DATABASE.md#connected-setup-for-a-dedicated-database), then restart Neo4j with `server.databases.read_only=neo4j`, authentication enabled and all database ports restricted to loopback. Supply the live settings in the process environment, including `APP_MODE=live`, a loopback Bolt URI and a unique random `LIVE_ACCESS_CODE` of 24–128 visible ASCII characters. Run `npm run build`, then `npm run start:private`. It verifies read-only access and replays all 20 cases before starting Express on loopback. The launch and access check passed locally with a temporary test code. For any remote access, put an authenticated HTTPS proxy in front of Express, preserve the original Host header and keep the database private.

**Vercel live deployment.** A reachable database with verified read-only access is still required. The Mac's loopback address cannot serve a separate Vercel function. When a reader is available, complete these steps before a release.

1. Set the [live settings](../.env.example) as private process variables in a full checkout. Use an encrypted `neo4j+s://` or `bolt+s://` URI, the dedicated reader, a project-specific OpenAI key, a separate random access code and the 100-row cap. Run `npm run verify:hosted`. This checks configuration, privileges and the saved catalog answers without sending any questions to OpenAI.
2. Use the same private settings in a restricted preview. The serverless handler requires the code for every live query. The shared code suits a small test group. Add platform-level access control, rate limiting and spending monitoring for broader use. Instance-local limits cannot bound total spend across workers.
3. Check the home page and health response. A ready health response only confirms configuration. Verify an unauthenticated search returns 401, then submit the first example through the protected form. Confirm BeatLite Air at ₹2,499 and SoundWave Pro at ₹4,499. This last step consumes credits.
4. Publish only after the preview passes and the release is approved. To revert, restore the previous demo deployment and remove live secrets from the demo environment. Rotate any exposed credentials.
