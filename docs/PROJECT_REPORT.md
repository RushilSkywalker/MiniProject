# GraphQuery: An LLM-Based Natural Language Interface for E-Commerce Product Search Using Neo4j

**Project report and viva notes** · See the [Phase 1 requirements](PHASE_1_REQUIREMENTS.md) for the full catalog and search rules. The demonstration below describes the current prototype.

## Problem statement and objectives

A shopper may want in-stock headphones under ₹5,000 with at least four stars and 100 reviews. A keyword search can miss one of those conditions, while writing a database query requires knowledge of the catalog and Cypher. GraphQuery lets shoppers express their requirements in English and inspect how the system interprets them.

The project aims to model the catalog in Neo4j, translate questions into parameterized read-only queries, check their meaning independently and show the resulting records. A 100-question evaluation measured how often review caught errors, how often it blocked correct queries and how much time it added. The classroom demo illustrates the workflow without external credentials.

## Synthetic dataset

Phase 2 produced a separate fictional catalog with 1,000 products across 15 categories, 50 brands, 30 sellers, 234 distinct features and 10,000 reviews. Each product’s rating and review count come from its linked reviews. The team can reproduce the catalog with a fixed seed and check 18 search examples against the saved files. The [dataset guide](PHASE_2_DATASET.md) explains the method, test results and limitations.

## Graph database

Phase 3 verified 11,329 nodes and 17,338 relationships in a temporary local Neo4j database. A repeated import created zero additional records. The [database guide](PHASE_3_DATABASE.md) includes the access model, validation results, an [example product](diagrams/product-example.svg) and questions for the viva.

![GraphQuery schema, property types and cardinality](diagrams/catalog-schema.svg)

## Cloud integration

In Phase 4 the team loaded the synthetic catalog into Neo4j AuraDB Free. An independent check after import compared every stored value and directed link against the input files. All 19 reference queries passed through the Node.js database service. A repeated import created zero new nodes or relationships.

The Aura account can write data and lacks permission to create a separate reader. The web API rejects this login before model generation. For local tests, a second copy of the same catalog runs in database-enforced read-only mode. An HTTP search using fixed model responses returned BeatLite Air and SoundWave Pro, the two in-stock headphones under ₹5,000 with at least four stars and 100 reviews. The [Phase 4 record](PHASE_4_AURA.md) describes how to reproduce the results and the limits of the test.

![GraphQuery view of the SoundWave Pro rating distribution from Aura](screenshots/aura-reviews.png)

## Live translation and review

Phase 5 connected the web interface to GPT-4.1 mini and the read-only local Neo4j catalog. The first request proposes parameterized Cypher or asks for clarification. A separate request reviews the proposed query. The backend checks explicit rupee boundaries, stock requirements and verified purchases, then permits only approved read queries. It shows prices in INR and compares two named products side by side.

The [development evaluation](PHASE_5_LIVE_SEARCH.md#measured-results) covered 19 reference questions, four additional searches, four clarification or unsupported requests and three deliberately incorrect queries for the reviewer. All 19 reference answers matched, with a median time of 5.48 seconds. One additional question returned the expected products with an unintended row cap. A stricter test confirmed the fix. These examples helped tune the system. Phase 6 reserved 100 new questions for comparison.

![Browser result for in-stock headphones under ₹5,000](screenshots/phase5-search.png)

## Performance evaluation

In Phase 6 we prepared independent expected answers from the catalog CSV files. We generated each query once and tested it with and without a separate AI review. Both versions retained the parser, parameter checks, execution planning and read-only access. Each version returned 78 correct database answers and made seven correct early decisions. Both matched **85 of 100** expected outcomes.

The reviewer identified one of the eight incorrect answers it received. It asked for clarification instead of returning 47 speakers when only 29 qualified. It blocked none of the 78 correct answers. The median workflow took 3.18 seconds without review and 4.70 seconds with review. This experiment shows a reduction of one incorrect answer with no measurable increase in the number of correct outcomes.

![Accuracy comparison](phase6/accuracy.svg)

Ten of the 15 misses involved combined filters. Following prompt and validation changes, each original miss passed a targeted retest. Those questions had already informed the changes, so we retain the original score. The [full analysis](PHASE_6_EVALUATION.md) includes the [results table](phase6/questions.csv), [charts and printable report](../output/pdf/GraphQuery_Phase_6_Evaluation.pdf), model usage, failure analysis and limitations.

## Phase 7 improvements

We moved product results above the technical details, added ten-row pages and let shoppers hide identical specifications when comparing two products. Users can cancel a search or edit an unclear question. The backend checks recognized filters across query alternatives and limits simultaneous requests.

We shortened the model instructions and switched both calls to GPT-6 Luna. We prepared 20 new questions using answers computed from the synthetic CSV files. The live workflow matched all 20 on the first attempt, including one empty result, one clarification and one unsupported request. The median local HTTP response time was 5.00 seconds. This smaller test used different questions and a different model from Phase 6. We report the experiments separately. See the [test evidence and deployment checks](PHASE_7_READINESS.md).

## Phase 8 deployment

The [hosted application](https://miniproject-one-pink.vercel.app/) accepts new questions in English. At deployment, the build checks the synthetic catalog and creates a Neo4j Community database containing 1,000 products and 10,000 reviews. The server opens this copy in read-only mode. It runs the approved Cypher query using embedded Neo4j without exposing any database ports. Each deployment captures a fixed catalog, so a catalog update requires a new deployment. The project computer can be switched off.

The public search API requires no access code and applies no IP or device quota. An atomic Redis counter reserves up to 100 searches per UTC day across all visitors before model calls. A single visitor can use the entire daily allowance. The free hosting plan has usage limits, and OpenAI requests use separate API credits. The desktop browser test found only BeatLite Air for a budget below ₹4,000. At the phone width a ₹5,000 threshold also included SoundWave Pro. The [deployment guide](PHASE_8_DEPLOYMENT.md) covers access, repeatable checks and the classroom backup.

## Architecture

```mermaid
flowchart TD
    U[React question form] --> A[Express API: input and capacity checks]
    A --> S[Mode-specific schema service]
    S -->|Hosted live| K{Daily search slot reserved?}
    K -->|Yes| L{Read-only access verified?}
    K -->|No| E
    S -->|Local live| L
    L -->|No| E[Show safe error]
    L -->|Yes| G[Generate candidate query]
    S -->|Demo| G
    G --> Q{Query generated?}
    Q -->|No| H[Clarify or report unsupported request]
    Q -->|Yes| P[Zod validation and Cypher grammar parser]
    P -->|Invalid| E
    P -->|Valid| B[Bind parameters and clamp row limit]
    B --> R[Independent reviewer: OpenAI request 2 or demo adapter]
    R --> V{Explicit approval?}
    V -->|No| N[Show rejection or clarification]
    V -->|Yes| X[Neo4j EXPLAIN or demo planning check]
    X --> C{Valid read-only plan and schema?}
    C -->|No| E
    C -->|Yes| D[Read transaction or deterministic demo retrieval]
    D --> J[Serialize columns and values]
    J --> T[Query, review and results table]
```

The browser submits only `{ question }`. The server manages credentials, prompts, schema loading, checks and database access. Demo and live modes implement the same Generator, Reviewer and Database interfaces. Both modes share the frontend and workflow. Invalid model responses or service errors stop processing at the affected step.

## Request flow in words

After input validation, live requests check the database's access mode or reader privileges. The generator then sees the English question, trusted schema and supported operations. Structured Outputs supplies a predictable JSON shape. Zod verifies that shape. The parser checks the whole query against a small grammar, verifies schema identifiers and parameter types, and caps the dedicated LIMIT parameter. This candidate is frozen before the independent reviewer sees it.

The reviewer receives a fresh request, not the generator's conversation or explanation. Only approval without outstanding issues proceeds. EXPLAIN plans the exact query and parameters; unknown-schema warnings and planning errors stop execution. A read transaction executes the same candidate. Results are serialized for JSON and displayed directly. At every failed gate, later stages do not run.

## Why two OpenAI calls?

Generation and review have different jobs. Generation proposes a translation. Review separately compares that exact translation with the user's intent, including direction, aggregation, ordering, parameter values and limits. Keeping the requests separate avoids treating the generator's explanation as evidence. The same key/model can be used, but each role has its own prompt and configurable model. This is independent context, not mathematical independence: both calls can share model biases and both can be wrong. There is no guaranteed accuracy improvement, automatic correction loop or third summarization call.

## Three different checks

| Check | What it establishes | What it does not establish |
| --- | --- | --- |
| Grammar and parameter validation | Query belongs to the supported read-only syntax, references known identifiers, and binds valid values/limits | That it answers the intended question or is cheap to run |
| AI review | A second model assessment of intended meaning | Guaranteed correctness or security |
| Neo4j EXPLAIN | Database can parse and plan the query; warnings checked | Correct interpretation of English or existence of matching records |

Database read-only authorization is another independent requirement. Driver read routing alone does not prevent writes under all configurations. A result row limit also does not cap intermediate traversal/aggregation work, so transactions have timeouts.

## Module responsibilities

- Configuration selects mode and validates settings.
- Schema service loads a trusted file and validates labels, property types and directed patterns.
- Generation service makes the first structured model request.
- Safety service tokenizes and parses an intentionally narrow Cypher language.
- Review service makes the second, fresh structured request.
- Workflow service owns ordering and early stopping.
- Neo4j service owns connections, EXPLAIN, read transactions, serialization and closure.
- Demo services derive consistent answers from fictional fixtures without external calls.
- API service handles English input, rate limits and safe errors.
- React interface presents query evidence and dynamic table columns.

## Five-minute demonstration

1. **0:00–0:45:** Start `npm run dev`. Explain the Demo Mode badge and fictional product catalog and INR prices. Say explicitly that no AI/database services are called in this mode.
2. **0:45–1:40:** Choose “Find in-stock headphones under INR 5000 with a rating of at least 4.” Submit, expand parameters, and explain price, rating and availability filters. Show the two matching products.
3. **1:40–2:30:** Choose the noise-cancellation example. Explain the Product → Category and Product → Feature relationships. Show the review verdict and direct results.
4. **2:30–3:20:** Show verified reviews for SoundWave Pro and explain the difference between review excerpts and catalog rating summaries. Then search for headphones under INR 500 to demonstrate an honest empty result.
5. **3:20–4:10:** Show “best product for me” clarification and the intentional rejection case. Explain that neither reaches retrieval. A question outside the fixtures is unsupported.
6. **4:10–5:00:** Show the architecture and `.env.example`. Explain the two live OpenAI requests, exact-candidate review, EXPLAIN, read-only authorization and testing boundaries. Run `npm test` if time allows.

## Likely viva questions

**Why use a graph database?** Relationships between products, categories, features and reviews are first-class graph edges. Pattern matching can traverse them directly.

**Why use parameters?** Values stay separate from query structure, reducing injection risk and preventing ad hoc string concatenation. This implementation also validates parameter types.

**Is Structured Outputs enough for safety?** No. It controls JSON shape, not the validity, security or semantics of the enclosed query.

**Why write a small parser?** A grammar allowlist can reject everything outside the operations this first version understands. A keyword blacklist is easy to evade and cannot establish complete query structure.

**Why not support all Cypher?** A narrow, teachable subset is easier to constrain and test. Unsupported questions are preferable to unsafe guesses.

**Why store schema separately?** The database domain was not supplied initially. A validated configuration file permits later schema changes without changing UI or business logic.

**Why can integers become strings?** Neo4j supports integers outside JavaScript's exact numeric range. Decimal strings preserve those values without precision loss.

**What has actually been tested?** We tested the demo, API, build, local and Aura catalogs, real model requests and browser results on desktop and mobile. The [case record](phase5-results.json) contains the tested questions, generated queries, decisions, result IDs and timings.

## Limitations and future improvements

- Natural-language ambiguity, hallucinations and shared model biases remain possible; review is fallible.
- The explicit schema can become stale; EXPLAIN warnings help detect some mismatches, not all.
- Demo mode supports fixed examples, not arbitrary language understanding.
- Scalar schema types and the supported grammar exclude many useful Cypher operations.
- Two model calls add latency and API cost. The development timings describe one local setup.
- LIMIT does not bound intermediate query cost, and row values can still be large.
- A shared tester code protects hosted live requests. Individual accounts, persistent history and multi-user permissions remain outside the current scope.
- Future work could add a second benchmark written by shoppers, richer type support, formally parsed Cypher ASTs, query cost policies, schema introspection reviewed by an administrator, export, graph visualization and authentication. These are future ideas, not implemented features.
