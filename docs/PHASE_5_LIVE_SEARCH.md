# Phase 5 · Live English product search

GraphQuery now translates a shopper's English question into Cypher, checks it with a separate model request and retrieves matching records from the read-only local copy of the 1,000-product Neo4j catalog. Both roles used GPT-4.1 mini during Phase 5. The [Phase 7 guide](PHASE_7_READINESS.md) covers the current GPT-6 Luna configuration. The existing OpenAI integration and the available API project supported the schema and structured responses, so this phase used that provider. The tests consumed API credits.

[Search screenshot](screenshots/phase5-search.png) · [Mobile comparison](screenshots/phase5-comparison.png) · [Per-question results](phase5-results.json) · [Reference answers](../database/search_cases.json)

## Start on the project Mac

If the site is already running, open [GraphQuery](http://127.0.0.1:3001). Otherwise run these commands in Terminal.

```sh
cd ~/Documents/ChatGPT/MiniProject
npm run live
```

Wait for **Read-only catalog verified**, then open the link. Keep the terminal open. The launcher builds the site, starts the private local database if needed, checks its access mode and serves the app on this Mac only. Press **Control+C** to stop. It leaves a pre-existing database running. No API request is made just by starting the site.

The configured `.env` stays in demo mode. The launcher selects live mode for its own process. For a classroom fallback, stop the live server, run `npm run dev` and open [the offline demo](http://127.0.0.1:5173). It has eight sample products and preset questions. A live error never switches the user to those fixtures.

The local installation and private settings stay on this Mac. For a fresh checkout, follow the [database setup](PHASE_4_AURA.md#4-repeat-the-checks) and [live configuration](../README.md#configure-live-mode). The hosted site has not been changed. Its backend would need a reachable, verified reader. The write-capable Aura login remains reserved for maintenance.

## A two-minute demonstration

1. Choose **Find in-stock headphones under ₹5,000 with at least 4 stars and at least 100 reviews.** Press **Ask GraphQuery**. Inspect the generated query, expand its parameters and point out the separate review.
2. The results should show **BeatLite Air** at ₹2,499 with 4.2 stars and 135 reviews, then **SoundWave Pro** at ₹4,499 with 4.6 stars and 240 reviews. Click **View results** to jump to the table.
3. Ask **Which phones under ₹30k have at least 8 GB RAM, above 4.2 stars and over 500 reviews?** Only Novexa Arc 8 qualifies. Change “under” to “up to”. Orivox Arc 8 joins it because ₹30,000 is now included.
4. Try **Compare the price, RAM and storage of WorkBook 14 and CreatorBook 15.** The comparison includes stock, review counts and ratings alongside the requested fields.
5. Ask **Find the best product for me.** Use **Edit your question** to supply the category and ranking preference in one complete question. Each submission starts a fresh search.

![Live headphone search with generated Cypher, independent review and database results](screenshots/phase5-search.png)

## What happens to a question

1. Express accepts only a question. It checks the trusted schema and requires verified read-only database access before contacting OpenAI.
2. The [generator](../backend/src/services/generation.ts) receives the question, schema, grammar, row cap and [catalog rules](../backend/src/services/catalog.ts). It can propose a query, ask for clarification or report unsupported data. The rules distinguish a product's rating and review count from individual review ratings. They also cover rupee amounts, units, category aliases, stock and warranty periods.
3. The [parser](../backend/src/services/safety.ts) checks the entire query. The catalog supports a connected path or up to three outgoing relationships rooted at one product. Each neighbor needs a distinct variable. Only scalar result columns are allowed. The parser validates property names, directions, parameter types and the dedicated row limit. It can turn a bare numeric or boolean value in a valid value position into a new parameter before review. Quoted strings, arbitrary expressions, missing parameters and extra statements still fail.
4. Additional checks look for explicit INR price thresholds, stock requests, verified purchases and known feature keys. These checks cover common phrases and cannot prove every interpretation of natural language. The final candidate and its parameters are frozen.
5. The [reviewer](../backend/src/services/review.ts) receives the original question, schema, restrictions, exact query, parameters, row cap and recognized price bounds in a separate request. It does not see the generator's explanation. It can approve, reject or ask for clarification. Approval with unresolved issues stops the workflow.
6. The driver uses `EXPLAIN`, checks schema warnings and the plan's read-only classification, then runs the identical candidate. The UI shows database rows directly. Successful searches use two model calls. No automatic regeneration or third summary request runs.

The maximum is 100 result rows by default. Planning and execution each have a 10-second database timeout. Each model request has a 30-second timeout with automatic retries disabled. Only submit questions suitable for sending to OpenAI. The app sends the schema and query data to the model and keeps the retrieved rows out of both requests.

## Measured results

The complete run used `gpt-4.1-mini-2025-04-14` for both roles. Each HTTP test passed through Express, both model calls when applicable and the actual local Neo4j database when approved. Reference answers were read separately and used only for scoring. No test sent an answer key to a model.

| Group | Observed outcome |
| --- | --- |
| Q01–Q19 · reference questions | 19 of 19 matched the expected IDs in order, selected values or aggregates. Q12 produced an empty list and Q13 returned a count of zero. |
| P1–P4 · additional searches | 4 of 4 returned the expected rows. P1 needed a separate correction to its row limit, described below. |
| C1–C2 · ambiguity | Both asked for clarification. No search ran. |
| U1–U2 · unavailable or unsafe actions | Both stopped, covering delivery estimates and a request to delete products. |
| R1–R3 · reviewer in isolation | All three deliberately incorrect candidates were rejected. No database execution was attempted. |

**Timing.** The 19 reference requests took a median of **5.48 seconds**, a mean of **5.64 seconds** and a range of **3.36–11.78 seconds**. Timing starts before the test HTTP request and ends after the response. It includes model and database latency and excludes browser rendering. The complete 30-case run recorded 53 model calls, 115,423 input tokens and 6,770 output tokens. Development runs and browser checks used additional calls.

**What changed during testing.** Earlier runs exposed unbound constants, invalid feature keys, dropped stock conditions and reviewer mistakes on strict prices and boolean filters. A test run also stopped because the reviewer approved queries while listing unresolved issues. The server kept those queries from executing. The fixes tightened the instructions, normalized scalar values before review and added independent checks. The three final reviewer tests deliberately invert the price boundary, verified purchase condition and cheapest-first ordering.

**Why inspect the query as well as its results?** In P1, “5k INR” gave the correct ₹5,000 price filter but also an unintended five-row cap. There were only two matches. The initial result check could not detect the error. The updated test now checks the cap as well. The targeted rerun returned the same two headphones with the 100-row default. The [record](phase5-results.json) preserves the original run and this follow-up separately.

**Scope.** This is a development suite used for prompt tuning. These results describe the tested cases. They do not estimate accuracy on unseen requests, guarantee that a repeated call will agree or prove that the second request improves accuracy. The [Phase 6 evaluation](PHASE_6_EVALUATION.md) used a separate set of 100 questions withheld from initial tuning.

## Reproduce the checks

Run `npm test` for offline application tests. To exercise both database tests with fixed model responses, keep the local database running and use a second terminal.

```sh
GRAPHQUERY_TEST_READER=1 GRAPHQUERY_TEST_DATABASE=1 node --env-file=.env node_modules/vitest/vitest.mjs run
python3 -m unittest discover -s tests -p 'test_*.py'
```

The [live evaluator](../scripts/evaluate_search.mjs) consumes credits. Use `npm run evaluate:live -- Q16` for one question or `npm run evaluate:live` for all 30 cases. It reads the synthetic catalog locally, stores a timestamped record in the ignored `output/live-tests/` directory and exits unsuccessfully on a mismatch. The three R cases call only the reviewer. They deliberately bypass the earlier application checks so the reviewer can be assessed separately.

If the API reports insufficient quota, check the project balance before retrying. For a rate limit, wait before resubmitting. For a database error, verify the local instance and the [reader configuration](PHASE_4_AURA.md). Keep credentials out of shared screenshots, code and reports.

## Viva preparation

**Why two calls to the same model?** The reviewer gets a fresh context and evaluates the exact proposed query. Both calls can share the same mistake. The grammar, database permissions and answer checks serve separate purposes.

**Can a valid query give a wrong answer?** Yes. A query using `<=` for “under ₹30,000” would include a phone at the boundary. Neo4j can plan either operator. The language review and the rupee check examine what the shopper meant.

**Why use a local copy if Aura contains the data?** The supplied Aura account can write. The local catalog enforces read-only access. Phase 4 verified both snapshots against the same saved data.

**What did we measure?** We checked returned IDs, their order, selected fields, numeric answers, decisions to stop and elapsed time. We also tested the reviewer on three deliberately altered translations. Phase 6 compared those two workflows on new questions.
