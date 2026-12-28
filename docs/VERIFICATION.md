# Verification record

## Public search and daily quota

- The public catalog uses one shared Redis counter per UTC day. Tests simulate 100 accepted reservations from one address and verify that the next request from a different address reaches the global limit. Invalid requests and disallowed origins do not reserve slots.
- Against an isolated key on the free Redis service, three requests competed for the last slot. One reservation succeeded and two returned `DAILY_LIMIT`. The count stopped at 100. The test key was removed.
- Run `node scripts/phase8/check-browser.cjs production` to check two browser sizes, the absence of the access field and authorization header, and live results. This spends two daily slots and uses model credits.

## Earlier code-protected Phase 8 deployment

- The independent build verified 1,000 products and 10,000 linked reviews in a read-only Neo4j database. The embedded adapter replayed 120 saved cases including 108 database reads. It rejected a write plan and an unknown label. All 189 application tests, including the three connected tests, and 33 Python tests passed.
- On the [production domain](https://miniproject-one-pink.vercel.app/), the health endpoint reported live mode and required an access code. An unauthenticated query returned HTTP 401. A valid code with an empty payload returned HTTP 400.
- Brave at 1,366 CSS pixels submitted a custom request for in-stock headphones under ₹4,000 with at least four stars and 100 reviews. The approved query returned BeatLite Air at ₹2,499. At 375 pixels, the ₹5,000 search also returned SoundWave Pro at ₹4,499. The app reported 4.86 and 8.20 seconds for the workflow, excluding startup and network time. The shared counter registered the two staged and two production searches.
- With both the project Mac’s local server and local database stopped, the GitHub deployment answered “Which in-stock smartphones cost less than ₹31,000, have at least 4.3 stars and at least 500 reviews?” It returned the four products independently selected from the dataset. The counter advanced to five across both deployments.
- These are integration checks against a fixed synthetic catalog. They do not measure general accuracy for new questions.

## Earlier Phase 8 temporary presentation

- The temporary HTTPS endpoint required the project access code. Live browser checks at 1,366 and 375 CSS pixels sent the first question through OpenAI generation and independent review to the real local read-only Neo4j catalog. Both returned BeatLite Air at ₹2,499 followed by SoundWave Pro at ₹4,499. The app reported workflow times of 6.44 and 5.53 seconds. The initial page load over the shared connection was much slower, about 75 seconds before the static asset optimization.
- The [standalone backup](PHASE_8_DEPLOYMENT.md#offline-backup) passed five sample searches, the three special outcomes and an unsupported input at both widths, with networking disabled. No screenshots were required.
- Session tests cover code enforcement, the 40-search cap, origin checks, client address handling, and local fallback for changed or unavailable static assets. Replaying 120 saved cases succeeded without any model calls. The [Phase 8 guide](PHASE_8_DEPLOYMENT.md) includes repeatable release checks and shutdown instructions.

## Phase 7 readiness

- [Twenty new live questions](phase7-results.json) matched their independently generated answers on the first run. Median local HTTP duration was 5.00 seconds. The [readiness guide](PHASE_7_READINESS.md) distinguishes those results from offline replay and the Phase 6 comparison.
- All 178 application tests, including three connected tests, and all 33 Python tests passed. The server handled three concurrent HTTP requests against the local catalog with saved model responses. Separate tests exercised cancellation, overload, provider failure, malformed input, authorization and missing filters.
- Both database audits passed all 19 reference queries. The Phase 6 and Phase 7 replays matched all 120 saved outcomes after the final budget checks. Neither replay called OpenAI.
- The production build and dependency audit passed. A clean installation with no project secrets passed all five demo questions through the serverless handlers. The private launch verified its local reader and required a code. No new deployment was published.
- Automated browser checks at 320, 390 and 1,280 CSS pixels exercised the actual demo endpoint and simulated live responses, password-field behavior, keyboard submission, pagination, comparison, review text, empty results, cancellation and recovery. The document fit all three widths. No page errors or blocked font loads remained.

## Phase 6 paired evaluation

- The [original comparison](phase6/original.json) covered 100 new questions. Both versions matched 85 expected outcomes. Review stopped one incorrect answer, blocked no correct answers and raised the median workflow time from 3.18 to 4.70 seconds. The [evaluation guide](PHASE_6_EVALUATION.md) records the method, denominators and limitations.
- The three targeted rounds passed 15/18, 2/3 and 1/1. The latest saved translations and decisions replayed through the current application with 90 successful catalog reads and 10 correct stops. The replay made no new model calls.
- The original and retest source fingerprints were checked against their respective inputs. The independent answer key regenerated from CSV. The production build, type checks, 153 application tests including both connected tests, and 31 Python tests passed.
- A fresh 100-question evaluation of the updated model instructions remains open. Published results keep the original scores separate from the [targeted retests](phase6/questions.csv).

## Phase 5 live model and browser checks

- The [live run](phase5-results.json) recorded real GPT-4.1 mini responses and the read-only local Neo4j catalog. The 19 reference searches and four new searches returned the expected answers. Two unclear questions prompted clarification. Two unsupported actions stopped. The reviewer rejected all three deliberately incorrect candidates in isolation.
- A manual check found an unintended five-row cap on the paraphrased ₹5,000 question. A separate retest confirmed the same two results with a 100-row cap. The [evaluation notes](PHASE_5_LIVE_SEARCH.md#measured-results) explain the scope and limitations.
- A desktop browser returned both expected headphone prices and opened the parameter panel. The 390-pixel mobile layout showed all seven comparison fields for both laptops. Editing a clarification restored focus and retained the question. No browser errors occurred.
- A clean start verified that `npm run live` starts the local database and waits for read-only access before serving the site. Control+C stopped the server and the database it started. The default demo remained available without a model request.
- The production build and type checking passed. All 130 application tests including two connected database tests, and all 27 Python tests passed. Live model checks are separate from the automated unit tests.

## Phase 4 cloud and local database checks

The [integration guide](PHASE_4_AURA.md) contains the commands, report screenshots and permission findings.

- **AuraDB Free** held 11,329 nodes and 17,338 links after both imports. The second created zero additional records. A post-commit audit verified six constraints, ten online search indexes, every property and directed link, review summaries and all 19 answers. The seven [report queries](../database/aura_report.cypher) also matched the displayed results.
- **The Node.js driver** planned and executed all 19 reference queries against Aura and the local database. The connected driver test uses reviewed Cypher with bound parameters. The Aura web access check stopped the write-capable account with HTTP 503 before any model call.
- **Local Neo4j Community 5.26.29** rejected a write in database-wide read-only mode. The HTTP integration test used real Neo4j with fixed generator and reviewer responses and returned the two expected headphone IDs in order.
- **Automated checks** passed with 91 tests across seven Vitest suites including both connected tests, 27 Python tests and a successful production build with type checking. The two connected tests are opt-in.
- **After Phase 4**, the team still needed real model requests, translation and review tests, hosted reader access and production testing under load. The web demo still runs independently of both databases.

## Phase 3 local database

The [Phase 3 record](PHASE_3_DATABASE.md#4-local-verification-and-limits) covers a temporary Neo4j Community instance, both imports, a read-only restart, failure tests and all 19 reference searches. The connected test used the application's database service directly. No model or cloud service was called.

## Earlier demo checks

E-commerce demo update verified locally on 26 October 2026. Initial installation and browser checks were performed on 25 October 2026.

- `npm ci`: passed using the committed lockfile.
- `npm test`: 52 tests passed in four suites (Vitest 4.1.12).
- `npm run typecheck`: passed, also run as part of the build.
- `npm run build`: passed, frontend Vite 7.3.7 and TypeScript backend output.
- `npm audit`: zero known vulnerabilities reported at verification time.
- The updated HTTP demo tests verify exact product matches, price/rating sorting, verified review results, stock exclusion, row caps, and removal of the old college examples.
- Initial-version development and compiled-app browser checks verified submission, clarification, results, parameter expansion and copy. The catalog update was checked through the HTTP tests and production build; browser inspection was not repeated.
- UI inspected in the in-app browser's narrow 467px viewport. Mobile layout and output were visually checked; desktop responsiveness was checked in source, not through a separate desktop screenshot. A separate interface review found no material issue in that limited scope; copy status announcement and mobile textarea sizing were improved.

The earlier demo checks simulated both external services. Phase 4 subsequently verified database connectivity and permissions separately.

Demo results are computed from fictional fixtures. No accuracy percentages, performance benchmarks, or successful live-integration claims are made. Displayed elapsed time measures a request, not a benchmark.
