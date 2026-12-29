# Phase 10 · Testing and experimental evaluation

**29 December 2026 · First run scored 98/100.** Two focused retests passed after changes to the translation guidance. No second AI review ran. Rushil’s independent checks and usability feedback remain pending.

[Two-page PDF](../output/pdf/GraphQuery_Phase_10_Evaluation.pdf) · [Browser report](phase10/report.html) · [Worksheet](phase10/checks.html) · [Question-level CSV](phase10/questions.csv) · [Metrics](phase10/metrics.json)

## First-pass outcomes

The [original questions and answer key](../evaluation/questions.json) were fixed before this run. The [independent SQLite calculation](../scripts/phase6/references.py) reproduced all 100 answers from the CSV tables. We used the normal single-generation workflow with GPT-6 Luna, two workers and read-only local Neo4j. The first request verified connectivity and counted as E001. The next invocation resumed at E002. There were no retries, AI reviews or public searches.

| Measurement | Observed | Interpretation |
| --- | ---: | --- |
| Exact outcomes | 98/100 | Includes correct requests for clarification and unsupported decisions |
| Correct answers to answerable questions | 88/90 | Two misses, one unnecessary clarification and one incorrect empty result |
| Correct early decisions | 10/10 | Five ambiguous and five unsupported requests |
| Proposed queries passing deterministic checks | 89/89 | One of those queries still gave the wrong answer |
| Database reads completed | 89/89 | Includes three empty results, two of which were expected |
| Correct outcomes among reads | 88/89 | Execution success alone cannot establish answer quality |
| First-pass workflow time | 2.218 s median, 2.422 s mean, 4.335 s p95 | Nearest-rank p95. The maximum was 5.490 s |

![Outcomes by group](phase10/outcomes.svg)

Each square is one question. Orange indicates a missed outcome. Product and review questions require the expected IDs in order, the required values and the expected row limit. Two-product comparisons allow the usual cap. Extra columns are accepted. Counts must match exactly and averages must be within half a paisa. The [scorer](../scripts/phase6/paired.ts) distinguishes an empty answer, a zero count and a clarification.

This is a result-based measure of translation quality on one graph. We did not measure exact Cypher string equality. Different queries can produce identical results, and omitted conditions can go undetected if they do not change the matching rows. The questions were used in earlier development. Results do not estimate performance on unseen customer traffic.

![Workflow time in seconds](phase10/latency.svg)

Timing starts when the workflow receives a question. It includes model generation, validation and any planning or execution. It excludes initial database access verification, HTTP transport to the browser, rendering and hosted cold starts. Two requests could run at once. The original code for the first run is in commit `80c9569` for the translation service. Source fingerprints are in the run records.

## Two misses and their fixes

| ID | First pass | Change | Separate retest |
| --- | --- | --- | --- |
| E010 | Asked whether Timbrix was a brand or a seller | Clarified how to distinguish a named maker from an explicit seller | All 22 expected headphones in order |
| E047 | Returned zero cameras because the sensor value used “Full Frame” | Provided exact sensor vocabulary and added a local check for mismatched sensor spelling | All 10 qualifying cameras in order using “Full frame” |

The changes are in [catalog.ts](../backend/src/services/catalog.ts). The previous sensor spelling now stops before database access. The brand guidance can still be misinterpreted. The interface also stopped displaying a misleading warning about additional rows on counts and averages.

The [first pass](phase10/first-pass.json) and [two retests](phase10/retest.json) are separate records. Replaying the 98 previously correct generations and the two corrected ones passed on both local Neo4j and the packaged hosting database. Each replay yielded 90 reads and 10 early decisions. The replay tests the saved translations against the current code. It does not measure fresh generation accuracy after the changes.

## Token usage and cost

| Run | Calls | Input | Cached portion of input | Output | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| First pass | 100 | 175,782 | 109,767 | 28,044 | 203,826 |
| Two targeted retests | 2 | 3,538 | 2,254 | 811 | 4,349 |
| Combined | 102 | 179,320 | 112,021 | 28,855 | 208,175 |

At [OpenAI’s published standard rates for GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna), the combined estimate is **US$0.0223–0.0240**, or approximately **US$0.000218–0.000235 per request**. Rates per million tokens are $0.10 for ordinary input, $0.125 for cache writes, $0.01 for cached input and $0.50 for output. The range prices all uncached input first as ordinary input, then as cache writes. It counts cached tokens once. The account billing record determines the actual charge.

## Regression and usability checks

| Check | Result |
| --- | --- |
| Build and data | TypeScript and production build passed. All 219 Vitest and 36 Python tests passed, including local read-only integration tests. |
| Invalid proposals | 13/13 controlled invalid cases were blocked before planning or execution. A valid control was planned and executed. Cases cover disallowed operations, identifiers, query structure, bindings, sensor spelling and omitted conditions. This is a finite test set. |
| Shared daily limit | Mocked hosting tests accepted slot 100, blocked the next attempt across IPs, reset at midnight UTC and stopped when the counter failed. Production quota was untouched. |
| Errors and recovery | Tests covered connection failures, timeouts, cancellation, malformed model output, missing configuration, invalid inputs and retries. The packaged database rejected a write plan and an unknown label. |
| Product data | All 1,000 listings were checked against the dataset. The 41 product illustrations decoded and were visually checked by type. Photos repeat and cannot verify exact model appearance or colour. |
| Shopping and failures | Chromium 159, Firefox 153 and WebKit 26.5 passed at 1,366 and 390 CSS pixels, including the price boundary, comparison, inspector and recovery from simulated quota and connection errors. |
| Browser replay | All 100 saved responses passed presentation checks in Chromium. The tests check visible card names and prices, comparison headings, review IDs, scalar results, empty states, early decisions and displayed Cypher. The backend scorer checks the full result set. |
| Offline and compatibility | The standalone copy passed at 320, 390, 820 and 1,440 pixels with network access disabled. Earlier example and error checks also passed. These are browser viewport tests, not physical-device tests. |
| Historical controls | All 120 previously saved Phase 6 and 7 cases passed on the packaged database. The original paired study remains 85/100 with and without review. Model and prompt changes prevent attributing the difference between studies to review removal. |

## Rushil’s remaining checks

Open the [independent verification worksheet](phase10/checks.html) locally. Record your answers before revealing the reference values. The five tasks cover six questions, including both sides of the ₹5,000 price boundary. They work with the [offline catalog](../output/offline/GraphQuery.html). Use the [product CSV](../dataset/products.csv) to cross-check the data independently. Complete the usability prompts and download your notes. No human responses or usability score have been assumed.

These are steps 89 and the human portion of 98. Steps 87, 88, 90–97 and 99 are documented here or in the [paired study](PHASE_6_EVALUATION.md). No GitHub push or Vercel deployment was part of this evaluation. Phase 11 covers release and testing on a separate physical device.

## Reproduce the evidence without credits

From the project root, the following commands use saved results. The opt-in database tests and local replay require the configured local read-only database to be running. Start it with `npm run live` in a separate terminal on the project Mac. Starting the app does not submit a search.

```sh
npm run build
npm run backup
python3 scripts/phase6/references.py
python3 scripts/phase10/metrics.py
python3 -m unittest discover -s tests -p 'test_*.py'
GRAPHQUERY_TEST_READER=1 GRAPHQUERY_TEST_DATABASE=1 node --env-file=.env node_modules/vitest/vitest.mjs run
node --env-file=.env --import tsx scripts/phase10/replay.mjs local
node --import tsx scripts/phase10/replay.mjs embedded
npm run verify:embedded
```

The embedded checks use the snapshot in `dist/catalog/neo4j.tgz`. On a clean machine, follow the [packaging instructions](PHASE_8_DEPLOYMENT.md) to build it first. With Playwright available to Node, set `BROWSER_PATH` to a Chromium executable if necessary. The cross-browser script also needs Playwright’s Firefox and WebKit. Pass `chromium` to run just that browser. The result-view test consumes the file produced by the local replay.

```sh
node scripts/phase7/browser.cjs
node scripts/phase8/check-browser.cjs offline
node scripts/phase9/check-browser.cjs
node scripts/phase10/browser.cjs
node scripts/phase10/results.cjs
node scripts/phase10/report.cjs
```

**Live runs consume API credits.** The [evaluation runner](../scripts/phase10/run.mjs) accepts a distinct run label and `--one`, `--all` or `--misses`. The last option selects only misses from the preserved first pass. A run saves each attempt under the ignored `output/live-tests/phase10/` folder and checks the source fingerprints before resuming. It never replaces the published evidence. To repeat the full experiment after a deliberate change, use a fresh label with `node --env-file=.env --import tsx scripts/phase10/run.mjs new-run --all`. No rerun is needed to read the report.
