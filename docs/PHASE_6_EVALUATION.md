# Phase 6 · Does a second model call improve product search?

[Three-page report](../output/pdf/GraphQuery_Phase_6_Evaluation.pdf) · [Browser copy](phase6/report.html) · [All 100 results](phase6/questions.csv) · [Answer key](../evaluation/questions.json) · [Run metrics](phase6/metrics.json)

## Finding

Both versions matched the expected outcome on **85 of 100 questions**. The reviewer stopped one wrong answer and blocked zero correct answers. It asked the shopper to clarify an explicit request instead of returning the correct products. Median workflow time rose from 3.18 to 4.70 seconds. These results support a narrow claim that review prevented one incorrect result on this catalog. They do not demonstrate an increase in overall accuracy.

For example, E051 asks for portable Bluetooth speakers with at least 10 W output. The generated query checked only the category and output, so it returned 47 products instead of the expected 29. The reviewer identified both missing conditions and asked for clarification. Neither version supplied the correct answer. The first retest used separate predicates for portability, Bluetooth and wattage and returned the correct 29 products.

![Correct outcomes in the original evaluation](phase6/accuracy.svg)

## Experiment design

1. We wrote 100 unique English questions before testing and kept them separate from Phase 5. They cover all 15 categories. They share the catalog, vocabulary and some underlying concepts with earlier examples. They are synthetic questions written for this project, not a sample of customer traffic.
2. [Reference calculations](../scripts/phase6/references.py) read the seven CSV tables into an in-memory SQLite database. Each question has a separately written filter, ranking, comparison, aggregation or expected decision. No generated Cypher or model output enters the [answer key](../evaluation/questions.json). We checked the Neo4j copy against the same source data before the run.
3. [The experiment](../scripts/phase6/run.mjs) used GPT-4.1 mini (gpt-4.1-mini-2025-04-14) at temperature 0 and local read-only Neo4j Community 5.26.29. There were three workers and no interrupted requests. Each question had one generation call. Eligible proposals had one additional review call to the same model in a new context. Neither received expected answers or retrieved data.
4. [The paired workflow](../scripts/phase6/paired.ts) ran the translation through the normal parser, typed parameters, catalog checks, 100-row cap, EXPLAIN and read-only execution. Only the local benchmark substitutes an approval for the control. The web API still requires review. The second version reused the generation, verified identical Cypher and parameters, then asked the reviewer. Approved queries went through the database checks again. A replay mismatch stops the experiment. A pre-review stop is shared by both versions.
5. We compared the result with the expected product or review IDs in order, required fields and requested limits. The default order is price then ID, with ID for ties in other rankings. Reviews and comparisons use ID order. A comparison must show both requested listings and fields. We allow the normal cap on comparisons. We check counts exactly and accept mean prices with less than ₹0.005 difference. A valid empty result and a numeric zero are distinct. A correct early decision requires the expected status, no result rows and a nonempty prompt for clarification.
6. Each question receives one point for a correct outcome. Stopping an incorrect translation is useful for reliability but earns no point if the shopper requested an answer that the catalog could provide. We score execution results, not equivalence of Cypher on every possible dataset. We record safety failures separately. We did not change the key after seeing model results.

## Original measurements

| Measure | Without review | With review |
| --- | ---: | ---: |
| Correct outcomes | 85/100 | 85/100 |
| Correct answers on the 90 answerable requests | 78/90 | 78/90 |
| Correct early stops on the 10 other requests | 7/10 | 7/10 |
| Successful database reads per query attempted | 86/86 | 85/85 |
| Correct answers among completed reads | 78/86 (90.7%) | 78/85 (91.8%) |
| Incorrect database answers returned | 8 | 7 |
| Median workflow time | 3.178 s | 4.704 s |
| Mean workflow time | 3.423 s | 4.805 s |
| 95th percentile | 4.939 s | 6.529 s |
| Calls required for each version | 100 | 186 |
| Tokens required for each version | 241,967 | 426,779 |

Of 93 proposed queries, 86 passed the initial checks. Seven stopped before review, including two requests for unavailable information that should have produced an explicit unsupported response. All 86 queries attempted by the control ran successfully. The reviewer approved 85 and requested clarification once. Seven of the approved answers were wrong. Therefore **detection was 1/8 (12.5%)**, and **false rejection was 0/78 (0%)** among cases that reached review. The eight eligible mistakes form a small sample. The reviewer did not see the seven earlier failures.

![Review effectiveness among eligible queries](phase6/review.svg)

### Timing and token usage

Each version includes the shared generation time. Timing starts at the workflow, excludes initial access verification, Express and browser rendering, and includes any subsequent database read. The reviewed version adds the observed generation duration to its replay time. The control ran first, so a second read may benefit from caching. The reviewer took a median 1.527 seconds over its 86 calls. The 95th percentile uses the nearest rank.

![Median and 95th percentile time in seconds](phase6/latency.svg)

The original 186 calls used 404,130 input tokens and 22,649 output tokens, including 3,328 cached input tokens in the input total. The two versions shared their 100 generation calls. Three targeted retest rounds used 38 additional calls and 97,886 tokens. **Total Phase 6 usage was 224 model calls and 524,665 reported tokens.** Billing and remaining credit were not measured.

## Results by question type

| IDs | Group | Without review | With review |
| --- | --- | ---: | ---: |
| E001–E010 | Basic search | 9/10 | 9/10 |
| E011–E025 | Price and discount | 14/15 | 14/15 |
| E026–E040 | Rating and review | 15/15 | 15/15 |
| E041–E060 | Combined filters | 10/20 | 10/20 |
| E061–E070 | Product comparison | 10/10 | 10/10 |
| E071–E080 | Sorting and ranking | 10/10 | 10/10 |
| E081–E090 | Counts and averages | 10/10 | 10/10 |
| E091–E095 | Ambiguous | 4/5 | 4/5 |
| E096–E100 | Unsupported | 3/5 | 3/5 |

![Distribution of the 15 misses by question type](phase6/errors.svg)

## Corrections and retests

The original results above are frozen. We improved catalog guidance for generation and review, checked feature types on the same graph variable and displayed capacity in litres. Retests used the same expected answers. Each row below identifies the first round with a passing follow-up.

| Cases | Original problem | Change | Passed in round |
| --- | --- | --- | ---: |
| E004 | A seller search returned 14 category names instead of 31 listings. Both interpretations were plausible. | Document the inventory convention and show the product projection. | 2 |
| E024 | No discount produced unsupported null syntax. | Use numeric zero for the always-present discount. | 1 |
| E042 | The laptop filter used an unknown RAM feature. Later trials misplaced LIMIT and omitted the SSD. | Use product fields for memory and capacity and a separate drive feature. | 3 |
| E044 | The model used exercise resistance to check water resistance. | Map IPX codes to the water key and check the value type. | 1 |
| E046 | A 4K condition used the numeric screen feature and returned zero of 22 matches. | Give resolution, screen and refresh separate feature variables. | 2 |
| E048, E049 | Gamepad and computer accessory searches lost filters or used incorrect case and syntax. | Give exact subtype, platform, connector, colour and wireless terms. | 1 |
| E050 | RAM and storage were treated as nonexistent feature keys. | Match numeric product fields and a separate stylus feature. | 1 |
| E051 | The model omitted both portable and Bluetooth. | Require separate features for each requested attribute. | 1 |
| E052, E055 | Appliance power, air fryer type and kettlebell type were missing or misinterpreted. | Distinguish appliance power from speaker output and identify equipment subtypes. | 1 |
| E053 | Running was missing and “under” became inclusive. | Clarify activity, UK size and strict INR threshold. | 1 |
| E093 | An unspecified cheap item returned 100 products. | Ask for the category and budget. | 1 |
| E098, E100 | The model invented a return policy or installation feature. | Report these capabilities as unsupported. | 1 |

**Three additional inspections.** E043 omitted the wireless condition, E054 relied on a compartment feature without explicitly checking Backpacks, and E076 unnecessarily excluded products without reviews. All three matched the original answer key on this dataset. The first retest expressed the intended conditions. This is why answer matching alone cannot prove the translation correct for a different catalog.

| Run | Questions selected | Matches with review | Calls | Tokens |
| --- | --- | ---: | ---: | ---: |
| [Original](phase6/original.json) | All questions before changes | 85/100 | 186 | 426,779 |
| [Retest 1](phase6/retest.json) | 15 misses plus three inspections | 15/18 | 31 | 79,312 |
| [Retest 2](phase6/followup.json) | Seller, laptop and television | 2/3 | 5 | 13,163 |
| [Retest 3](phase6/drive.json) | Laptop drive and memory | 1/1 | 2 | 5,411 |

Each of the original 15 misses received a passing live retest at some point. A separate replay of the latest saved response for each question passed 90 database reads and 10 early decisions with the updated application. The replay does not regenerate translations. No fresh, unseen 100-question run took place after tuning. A future evaluation should freeze a different set of questions, involve independent shoppers and vary the underlying listings to test whether the same constraints still hold.

## Reproduce the checks

From the repository root, these commands use saved files without API calls.

```sh
python3 scripts/phase6/references.py
python3 scripts/phase6/metrics.py docs/phase6/original.json
python3 scripts/phase6/report.py
python3 -m unittest discover -s tests -p 'test_*.py'
npm test
```

The [reference script](../scripts/phase6/references.py) verifies the saved key. The report script regenerates the CSV, summary JSON and four SVGs. The [print layout](phase6/report.html) uses local charts and prints on three A4 pages with background graphics enabled and browser headers disabled. The CSV keeps the two original scores separate from each retest. Blank retest cells mean the question was skipped in that round.

With the [local catalog running](PHASE_5_LIVE_SEARCH.md#start-on-the-project-mac), use a second terminal for the saved replay. It does not contact OpenAI.

```sh
npm run evaluate:replay
```

**Live runs consume API credits.** Use a new label for a new run. The first command below would run one question and the second would run all 100. Both use the current prompts.

```sh
npm run evaluate:paired -- single-check E051
npm run evaluate:paired -- new-run
python3 scripts/phase6/metrics.py output/live-tests/phase6/new-run.json
```

Results go to the ignored output/live-tests/phase6 directory. Reusing the same label with identical conditions resumes unfinished cases. It does not overwrite the published evidence. The runner stops on provider or database connectivity failures and records interruptions. Model outputs may vary even with the same inputs.

Each published JSON file includes the source fingerprints, model version, question IDs, token counts, proposal, eligible review and compact answers. In a disposable copy of Phase 7, first restore the Phase 6 services with `git apply docs/phase7-to-phase6.patch`. Then apply only the patch for the desired run, e.g. `git apply docs/phase6/original.patch`. The [restoration patch](phase7-to-phase6.patch) was checked against every recorded source fingerprint for all four runs. The [original](phase6/original.patch), [first retest](phase6/retest.patch) and [second retest](phase6/followup.patch) patches each describe changes from the final Phase 6 source. The last retest used the final code.
