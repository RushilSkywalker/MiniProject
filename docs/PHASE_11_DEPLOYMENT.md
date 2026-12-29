# Phase 11 · Public release and verification

[Open GraphQuery](https://miniproject-one-pink.vercel.app/) · [Health endpoint](https://miniproject-one-pink.vercel.app/api/health) · [Source](https://github.com/RushilSkywalker/MiniProject)

## Hosting and configuration (100–104)

Keep the existing Vercel project on [Hobby](https://vercel.com/docs/plans/hobby) and its Upstash Redis integration on [Free](https://upstash.com/pricing/redis). Keep plan upgrades off. The build packages Neo4j Community with the synthetic graph. The public site works while the project Mac is off. It needs neither an active Aura instance nor a temporary tunnel.

Check the [production settings](PHASE_8_DEPLOYMENT.md#production-configuration) in Vercel. Only the server needs the API and counter credentials. The public site accepts anonymous searches and shares 100 slots across everyone each UTC day. The allowance resets at 05:30 IST. Browsing, filtering, saving and comparing products use no AI credits. Each accepted question can use one OpenAI call, billed separately from hosting. The server checks the proposed query before executing it against the read-only graph.

## Build and publish (105–106)

On the configured project Mac or supported Linux builder, run these commands from a clean copy of the release.

```sh
npm ci
CATALOG_SOURCE=embedded npm run build:vercel
npm test
python3 -m unittest discover -s tests -p 'test_*.py'
npm run verify:embedded
node --import tsx scripts/phase10/replay.mjs embedded
npm run backup
```

The packaged database checks replay saved generations. They use no model calls and do not measure fresh accuracy. The [evaluation guide](PHASE_10_EVALUATION.md#reproduce-the-evidence-without-credits) covers the extra database and browser tests. Keep credentials, the paper draft and generated local backups outside Git. Check the staged files and push the tested commit to the connected `main` branch. Wait for Vercel to mark production **Ready** and confirm the public domain points to that commit.

## Verify the live site (107–108)

With Playwright available to Node, set `BROWSER_PATH` to a Chromium browser if required. Run the checks in order from the built release.

| Command | What passes | Live searches |
| --- | --- | ---: |
| `node scripts/phase11/check.cjs` | Live health, no code, daily limit, identical 1,000-item catalog, filters, save and compare at desktop and mobile widths. An empty submission returns HTTP 400. | 0 |
| `node scripts/phase8/check-browser.cjs production` | A custom ₹4,000 search and the ₹5,000 example return the expected cards, query, parameters and rows. The inspector appears alongside desktop results and opens on demand on mobile. | 2 |

Health alone checks configuration. A successful search verifies the shared counter, generation and database path together. Record the commit, deployment, time and observed outcomes in `output/live-tests/` without credentials.

## Physical phone check (109 · Rushil)

1. Turn off Wi-Fi on a separate phone. Open the public link using mobile data.
2. Confirm that photos and prices load and **Live search** appears without a code. Ask “Find in-stock headphones under ₹4,000 with at least 4 stars and at least 100 reviews.”
3. Expect **BeatLite Air at ₹2,499**. Tap **View Cypher** and check the budget parameter and the single database row. Record the phone, browser, date and result. This uses one search. A browser resized on the Mac cannot verify this step.

## Backup and recovery (110)

Open `output/offline/GraphQuery.html` directly after `npm run backup`. It includes all 1,000 browsable listings, five preset searches against a small sample, an empty result and a clarification. Free-form generation requires the live service. Verify the file with networking disabled using `node scripts/phase8/check-browser.cjs offline` and `node scripts/phase9/check-browser.cjs`.

If the public release breaks, use [Vercel rollback](https://vercel.com/docs/instant-rollback) on the existing project to restore the previous working production deployment. The pre-release commit is [80c9569](https://github.com/RushilSkywalker/MiniProject/commit/80c95690c8aab7f9f61ca284ce60fbaf0736bf1d). It has the earlier interface. Keep the same counter and credentials, confirm live health and repeat a known search. Fix the source before promoting another release. Use the offline file during outages.
