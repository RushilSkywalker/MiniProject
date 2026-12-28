# Phase 8 · Free hosting and classroom demonstration

Use the [public website](https://miniproject-one-pink.vercel.app/) for the five sample questions. Use the live presentation link for new questions against the 1,000-product catalog. The two addresses serve different purposes.

| Option | How to start | What needs to be running | API usage |
| --- | --- | --- | --- |
| Public demo | Open the Vercel link | Internet access | None |
| Live on the project Mac | `npm run live` and open [localhost](http://127.0.0.1:3001) | The Mac, local Neo4j and internet | Up to two model calls per search |
| Shared live presentation | `npm run present` and use the printed HTTPS address | The Mac, local Neo4j and internet | Up to 40 accepted searches per session |
| Offline backup | Open `output/offline/GraphQuery.html` in a browser | Just the saved file | None |

## Start a live presentation

1. From the repository root on the project Mac, run `npm run present`. Keep the terminal open and the Mac awake. The launcher checks the read-only Neo4j catalog. It starts the local database if necessary. If you already started `npm run live`, keep that terminal open as well.
2. Wait for **Live presentation ready**. The launcher checks the public health response and requires HTTP 401 on an unauthenticated query before releasing a code. Open the printed HTTPS link. The page itself is accessible to anyone with the address. A search requires the code.
3. On the Mac, open `.local-graphquery/access-code.txt` from the project folder. In Finder, Command+Shift+G opens a path directly. Share the temporary code separately with the presenters. Never use the OpenAI key or a database password as a tester code.
4. Ask the first example. The expected answer is BeatLite Air at ₹2,499 and SoundWave Pro at ₹4,499. A different threshold such as ₹4,000 should exclude SoundWave Pro. Inspect the price condition, stock, rating and number of reviews in the generated query and parameters.
5. Press Control+C in the presentation terminal to end sharing. The launcher closes the tunnel and removes the local session details and code. It only shuts down Neo4j if it started the database. A fresh launch creates a new code and address.

The link can expire or rotate before the two-hour stop time. If it stops working, end the old session and run `npm run present` again. Shared bandwidth varies, so open the page before presenting. Use the local version on the classroom computer when the link is slow. A launch failure never switches live requests to simulated answers.

## Hosting design and limits

- The public website uses the existing Vercel GitHub integration, Vite build and two Express entry points. It runs in demo mode without model or database secrets. The Hobby plan supports noncommercial student projects within its limits. [Vercel Hobby](https://vercel.com/docs/plans/hobby)
- The default classroom link uses an anonymous SSH connection to [localhost.run](https://localhost.run/docs/free-tier). Its free addresses rotate and bandwidth is shared. The client checks the pinned [service host key](https://localhost.run/docs/security), ignores personal SSH configuration and opens only the presentation web port. A key mismatch stops the connection. Verify an announced rotation against the provider before updating the pinned public key.
- The optional command `npm run present -- --cloudflare` uses [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) and requires [cloudflared](https://developers.cloudflare.com/tunnel/downloads/). A local executable is available on the project Mac. DNS was intermittent during testing. The launcher retries a timed-out address once.
- HTTPS terminates at the chosen tunnel provider. Only use the fictional catalog and nonsensitive questions. OpenAI receives the question, schema and proposed query as required by the workflow. Neither provider receives the database password from the app. No database port or unprotected development server is shared.
- The launcher checks Vercel's versioned JavaScript and stylesheet against the local build. Matching assets load directly from Vercel with browser integrity checks. If the versions differ, the Mac serves its own files with compression. The browser sends searches and the access code only to the link it opened.
- Each session has a fresh random code, a two-hour timer and 40 accepted requests across all devices. Failures and cancellations can consume a slot. Additional protections include a 20-request minute limit per observed address and three concurrent searches. On the SSH link the address limit is shared. The code is independent from the API key and expires with the session. Live calls consume existing API credits. Hosting does not require a paid subscription.
- The existing Aura import account can write. It stays in the separate maintenance environment. The live service uses the [database-enforced read-only copy](PHASE_4_AURA.md#3-how-access-works). There is no continuously running public live database connection.

## Offline backup

Run `npm run backup` after installing dependencies to generate one portable HTML file. It bundles the interface, fonts and responses from the demo adapters. The saved questions include five shopping examples, an empty result, a clarification and a rejected query. Other input produces an unsupported message. Network access is disabled by the file's browser policy. Copy the file to the presentation computer before the viva.

## Release and recovery

The Vercel project builds the repository root with `npm ci` and `npm run build`. The output directory is `dist/client`. Keep `APP_MODE=demo` for the public site. Do not add any importer credentials, live access code or OpenAI key. A push to the connected main branch triggers deployment. Check the GitHub deployment status, the served asset filenames, the health response and the five preset searches. On a failed release, restore the previous working demo in the Vercel dashboard. The offline file and local search work independently of a release.

For regression checks use `npm test`, `python3 -m unittest discover -s tests -p 'test_*.py'` and the [connected checks](PHASE_7_READINESS.md#reproduce-checks). With Playwright on the Node module path, run `node scripts/phase8/check-browser.cjs offline` or substitute `demo` to check the public website. The `live` option is explicit because it runs two real searches through an active presentation. Set `BROWSER_PATH` to a Chromium executable when required.
