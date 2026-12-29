# GraphQuery
<!-- impeccable:product-schema 1 -->
## Platform
web
## Stack
User specified React/Vite, Tailwind, Express, TypeScript, OpenAI, Neo4j, and Zod.
## Users
E-commerce shoppers searching for products by budget, ratings, reviews, availability and required features. Also used as a VTU mini-project demonstration.
## Product Purpose
Search an e-commerce catalog with natural-language product requirements using an inspectable question → generation → query checks → planning → results workflow.
The [Phase 1 requirements](docs/PHASE_1_REQUIREMENTS.md) define the academic title, target scope and search rules.
## Capabilities and Constraints
Credential-free deterministic demo and explicitly configured live integrations. Public live search has a shared limit of 100 searches per UTC day. The server never seeds the database, silently switches modes or fabricates live results. The [Phase 3 schema and manual import](docs/PHASE_3_DATABASE.md) describe the full synthetic catalog. The demo keeps its own eight fictional products, INR prices, rating summaries, selected verified reviews, categories and features.
Live search uses editable examples, a single OpenAI generation request, a verified read-only Neo4j catalog and side-by-side product comparisons.
## Accessibility & Inclusion
Keyboard access, labeled controls, readable contrast, responsive layout, explicit asynchronous states.
## Decisions delegated in the brief
Proceed without credentials or clarification. Assumed use scene: a laptop in a classroom demonstration. Visual decisions are implementation choices, not user preferences.
