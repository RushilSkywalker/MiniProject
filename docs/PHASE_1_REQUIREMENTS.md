# GraphQuery: An LLM-Based Natural Language Interface for E-Commerce Product Search Using Neo4j

**VTU fifth-semester mini project · Phase 1 · Requirements and system design**

This document defines the final project target. The [current demo](../README.md) uses eight fictional products across Headphones and Laptops. It answers five preset searches and demonstrates three other outcomes. Live integration code exists, but the team still needs to verify it with the full catalog and real services.

## 1. Problem statement

A shopper asks, “Which in-stock headphones cost under ₹5,000 and have at least 4 stars from 100 or more reviews?” A keyword match can find headphones while missing the budget, stock status or minimum review count. A shopper should be able to express all four conditions in one question without knowing how the catalog is structured or how to write Cypher, Neo4j’s query language.

GraphQuery will translate the question into a read-only query. The central challenge is preserving the shopper’s meaning. For example, a query that includes a ₹5,000 product may run successfully while violating “under ₹5,000.” The project will test whether a separate review by a large language model (LLM) catches such errors before retrieval.

## 2. Objectives and scope

| Objective | How the team will check it |
| --- | --- |
| Represent products and related evidence in Neo4j | Trace a listing to its brand, category, seller, features and individual reviews. Reconcile counts and averages with the underlying reviews. |
| Translate unfamiliar English questions | Compare returned product IDs, ordering and aggregate values with independently prepared answers, including paraphrases and price boundaries. |
| Check meaning and restrict execution | Test a wrong comparison, missing filter, unknown property, rejected review and failed query plan. Record where each stops and whether retrieval ran. |
| Make results understandable | Show matching products and let a viewer inspect the query, bound values, verdict, rows and elapsed time. Distinguish no matches from failures. |
| Measure the value of independent review | Compare generation alone with generation plus review on the same 100 questions in an offline experiment. Report correct answers, errors caught, correct answers blocked and latency. Keep backend safeguards in both cases. |

**In scope.** Single-turn English searches, product details and comparison, filtered review excerpts, sorting, counts and averages. The web interface should work on a phone or laptop with labeled controls, keyboard navigation and visible progress. The classroom demo must work without external services.

**Outside this version.** Checkout, payments, order tracking, user accounts, personalized recommendations, live retailer feeds, inventory updates and arbitrary Cypher input. Prices and stock describe the loaded catalog at import time.

## 3. Catalog and categories

The Phase 2 target is a reproducible fictional dataset of **1,000 products, 15 categories, 50 brands, 30 sellers, at least 200 distinct features and 10,000 rated reviews**. A product represents one listing from one seller in one primary category. Each listing has a unique ID, name, description, original and current INR price, discount percentage, availability, warranty duration, average rating and review count.

| # | Category | Examples of searchable attributes |
| --- | --- | --- |
| 1 | Smartphones | RAM, storage, 5G support |
| 2 | Laptops | RAM, storage capacity, SSD, processor |
| 3 | Headphones | Over-ear or on-ear fit, wireless, noise cancellation |
| 4 | Earbuds | In-ear fit, water resistance, battery life |
| 5 | Smartwatches | GPS, heart-rate monitoring, battery life |
| 6 | Televisions | Screen size, resolution, refresh rate |
| 7 | Cameras | Sensor type, resolution, video recording mode |
| 8 | Gaming accessories | Controller type, platform compatibility |
| 9 | Computer accessories | Peripheral type, connector, wireless support |
| 10 | Tablets | Screen size, storage, stylus support |
| 11 | Speakers | Output power, Bluetooth, portability |
| 12 | Home appliances | Appliance type, capacity, power consumption |
| 13 | Footwear | UK size, intended activity, material |
| 14 | Backpacks | Capacity in litres, laptop compartment size |
| 15 | Fitness equipment | Equipment type, weight, resistance level |

Use the most specific category. A gaming headset belongs to Headphones, a game controller to Gaming accessories and a general-purpose keyboard to Computer accessories. Category-specific units keep a 15-inch laptop compartment distinct from a 15-litre backpack.

## 4. Search requirements

The following rules apply to the target catalog. A shopper can combine supported filters in one question. Preserve every required condition and apply alternatives only when the shopper asks for them.

| ID | Requirement | Expected behavior |
| --- | --- | --- |
| S1 | Product identity | Match product name, category, brand and seller. Recognize common aliases such as “phones” for Smartphones and “notebooks” for Laptops. Ask for clarification if a name has multiple plausible matches. |
| S2 | Price and discounts | Use current price in INR. Treat ₹30k, INR 30,000 and 30000 as equal. “Under” and “above” exclude the boundary. “At least,” “up to” and “between” include it. Filter discounts by percentage. |
| S3 | Rating and popularity | Distinguish average stars out of 5 from the number of reviews. Apply both when requested. An unrated product has zero reviews and no average. Exclude it from rating thresholds and rankings. |
| S4 | Stock and warranty | “Available” and “in stock” require stock. Without a stock filter, show availability for all matches. Compare warranties in months, so one year equals 12 months. |
| S5 | Features | Match named features and compare numeric specifications in compatible units. Require both features for “wireless with noise cancellation.” Treat “at least 8 GB RAM” as a minimum and “exactly 8 GB” as equality. |
| S6 | Reviews | Retrieve actual title, text, stars and verified-purchase status for a named product. Define negative as 1–2 stars, neutral as 3 and positive as 4–5. Apply verification to each review. |
| S7 | Ranking and summaries | Support cheapest, highest rated, most reviewed, top N, distinct product counts and average price. Filter first, count each listing once, then sort or aggregate. Break ranking ties by product ID. |
| S8 | Unclear or unavailable information | Ask a focused question for vague preferences or conflicting bounds. Mark absent data fields as unsupported. Return an empty result for a valid search with no matches. Never drop a filter to fill a result list. |
| S9 | Product comparison | For two named listings, show price, stock, rating, review count and comparable specifications side by side. Label any missing values as unavailable. |

### Acceptance examples for later testing

| Shopper’s question | What must happen |
| --- | --- |
| “Find in-stock headphones under INR 5000 with a rating of at least 4.” | In the current demo, return BeatLite Air (₹2,499) then SoundWave Pro (₹4,499). Exclude SoundWave Mini because it is out of stock. |
| “Show phones under ₹30k with at least 8 GB RAM, above 4.2 stars and over 500 reviews.” | ₹29,999, 8 GB, 4.3 stars and 501 reviews qualify. Changing just one value to ₹30,000, 7 GB, 4.2 stars or 500 reviews disqualifies the listing. |
| “Which laptops between ₹50k and ₹80k have at least 16 GB RAM and an SSD?” | Include both price endpoints. Every result must satisfy both specifications. |
| “Find the five cheapest wireless headphones with noise cancellation.” | Return up to five distinct qualifying listings ordered by ascending price, then ID. |
| “What is the highest-rated smartwatch under ₹10,000?” | Return one qualifying rated watch if available. A watch priced at exactly ₹10,000 cannot win. |
| “Show verified negative reviews for SoundWave Pro.” | Only verified 1–2 star reviews qualify. An empty set is valid even if the product has other reviews. |
| “How many in-stock laptops have an SSD?” | Return one count, including zero when appropriate. Multiple matching feature rows must never inflate the count. |
| “Find the best product for me.” / “Can it arrive tomorrow?” | Ask for the product type and ranking preference in the first case. Explain that the catalog lacks delivery estimates in the second. |

Only the first row gives a verified demo result. The remaining rows define future tests. Include boundary cases and uneven review counts in the full dataset so multi-filter questions have both matches and near misses.

## 5. System architecture

Use one TypeScript web application with a React, Vite and Tailwind interface, a Node.js and Express API, Zod validation and a single Neo4j database. The browser submits only the question. The server owns the schema, credentials, model calls and database driver. See the [workflow diagram and module guide](PROJECT_REPORT.md#architecture).

### Conceptual graph

```text
(Product) ┬─ IN_CATEGORY ──────▶ (Category)
          ├─ MANUFACTURED_BY ──▶ (Brand)
          ├─ SOLD_BY ──────────▶ (Seller)
          ├─ HAS_FEATURE ──────▶ (Feature)
          └─ HAS_REVIEW ───────▶ (Review)
```

Each listing links to one category, brand and seller, and can have many features and reviews. For the full catalog, calculate the rating and count from all linked reviews. The small demo stores summary snapshots and only selected excerpts. Phase 3 will define the physical schema, constraints, indexes and import procedure.

### Live request sequence

1. **Accept the question.** Allow only `{ question }` in `POST /api/query`. Trim whitespace and reject questions outside 1–1,000 characters. Rate-limit requests and load the trusted schema.
2. **Generate.** The first LLM request proposes one parameterized read-only Cypher query, asks for clarification or reports an unsupported request.
3. **Validate.** Check the response format, allowed syntax, schema references, directions and parameter types. Cap results at the configured maximum (100 by default) and freeze the exact query and values.
4. **Review.** A fresh second LLM request compares that candidate with the original question, schema and rules. Omit the generator’s explanation. The reviewer can approve, reject or ask for clarification. Only approval with zero unresolved issues advances.
5. **Plan and read.** Run Neo4j `EXPLAIN` with those values. Stop on a planning error, unknown schema reference or non-read plan. Execute the identical approved query through a database-enforced read-only account. Allow 10 seconds each for planning and execution by default.
6. **Present evidence.** Return database rows directly with query details, verdict and elapsed time. Use two model requests for a successful search. A failure stops the sequence and the interface reports the outcome without substituting demo data.

**Demo mode** uses the same workflow with deterministic generation, review, planning and retrieval. It makes no model or database calls. **Live mode** currently has an OpenAI adapter. Phase 5 will evaluate provider options against the project budget and structured response requirements.

**Implementation gap.** The current parser accepts a single connected path of up to three hops. A joint category, brand and multiple-feature search may require branches. During schema and translation work, test these combinations explicitly and support them through typed listing fields or narrowly validated patterns. Keep the same review and execution checks.

## 6. Team decisions

The team selected a synthetic catalog for Phase 2 and reported no specific restrictions on the model provider or evaluation metrics. The final report will follow the college format once supplied.
