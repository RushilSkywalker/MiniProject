// Offline uses no network. The production and live (temporary presentation)
// options each make two real searches. Only the temporary link uses a code.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const mode = process.argv[2] || "offline";
const offline = mode === "offline",
  production = mode === "production",
  live = mode === "live" || production;
assert(offline || live);
const origin = offline
  ? pathToFileURL(resolve("output/offline/GraphQuery.html")).href
  : !production
    ? JSON.parse(readFileSync(".local-graphquery/presentation.json", "utf8"))
        .url
    : "https://miniproject-one-pink.vercel.app";
if (mode === "live")
  assert(
    /^https:\/\/[a-z0-9-]+\.(?:trycloudflare\.com|(?:app\.)?lhr\.life)$/.test(
      origin,
    ),
  );
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH,
    headless: true,
  });
  try {
    for (const width of [1366, 375]) {
      const context = await browser.newContext({
        viewport: { width, height: 820 },
        offline,
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      const issues = [],
        requests = [];
      page.setDefaultTimeout(live ? 95000 : 10000);
      page.on("pageerror", () => issues.push("Page error"));
      page.on("console", (m) => {
        if (
          m.type() === "error" &&
          /Content Security Policy|Refused to/.test(m.text())
        )
          issues.push("Browser blocked a resource");
      });
      page.on("request", (r) => {
        if (!r.url().startsWith("http")) return;
        const u = new URL(r.url());
        if (
          live &&
          u.origin === "https://miniproject-one-pink.vercel.app" &&
          u.pathname.startsWith("/assets/") &&
          r.method() === "GET" &&
          !r.headers().authorization
        )
          return;
        requests.push(u.origin);
      });
      let submitted = 0;
      page.on("request", (r) => {
        if (r.url() === origin + "/api/query" && r.method() === "POST")
          submitted++;
      });
      const clock = Date.now();
      await page.goto(origin, {
        waitUntil: "domcontentloaded",
        timeout: 150000,
      });
      const checkWidth = async () =>
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      const ask = page.locator(".ask-button"),
        examples = page.locator(".example-options:not(.special) button");
      await page.locator(".all-examples").waitFor({ timeout: 40000 });
      console.log("Page ready", width, Date.now() - clock, "ms");
      await checkWidth();
      if (production) {
        assert.equal(await page.locator("#access-code").count(), 0);
      } else if (live) {
        assert(await page.locator("#access-code").isVisible());
        const code = readFileSync(
          ".local-graphquery/access-code.txt",
          "utf8",
        ).trim();
        const address = new URL(page.url());
        assert.equal(address.origin, origin);
        await page.locator("#access-code").fill(code);
      } else if (offline) await page.getByText("Offline Demo").waitFor();
      for (const i of live ? [0] : [0, 1, 2, 3, 4]) {
        await page.locator(".all-examples").click();
        assert.equal(await examples.count(), 5);
        await examples.nth(i).click();
        const custom = production && width === 1366;
        if (custom) {
          await page
            .locator("#question")
            .fill(
              "Find in-stock headphones under ₹4,000 with at least 4 stars and at least 100 reviews.",
            );
        }
        const changed = offline
          ? null
          : page.waitForResponse(
              (r) =>
                r.url() === origin + "/api/query" &&
                r.request().method() === "POST",
            );
        let candidate;
        await ask.click();
        if (changed) {
          const response = await changed;
          if (production) {
            assert.equal(response.request().headers().authorization, undefined);
            assert.equal(response.headers().ratelimit, undefined);
          }
          assert.equal(response.status(), 200);
          const data = await response.json();
          assert.equal(data.status, "success");
          assert.equal(data.generation.status, "generated");
          assert.equal(data.review, undefined);
          assert.equal(data.mode, live ? "live" : "demo");
          if (live) {
            candidate = data.candidate;
            const { columns, rows } = data.result;
            assert.deepEqual(
              rows.map((row) => [
                row[columns.indexOf("product")],
                row[columns.indexOf("priceINR")],
              ]),
              [
                ["BeatLite Air", 2499],
                ["SoundWave Pro", 4499],
              ].slice(0, custom ? 1 : 2),
            );
            console.log("Real HTTP search", data.elapsedMs, "ms");
          }
        }
        await page.locator(".has-inspector").waitFor();
        if (production) {
          assert.deepEqual(
            await page.locator(".collection .product h3").allTextContents(),
            ["BeatLite Air", "SoundWave Pro"].slice(0, custom ? 1 : 2),
          );
          assert.equal(
            await page.locator(".inspect-box").isVisible(),
            width > 800,
          );
        }
        if (width <= 800) await page.getByText("View Cypher").click();
        await page
          .locator(".inspect-box summary")
          .filter({ hasText: /Sample rows|Database rows/ })
          .click();
        assert.equal(
          await page.locator(".inspect-box tbody tr").count(),
          custom ? 1 : [2, 2, 2, 2, 4][i],
        );
        await page.locator("pre code").waitFor();
        if (production) {
          assert.equal(
            await page.locator("pre code").textContent(),
            candidate.cypher,
          );
          const bindings = await page
            .locator(".bindings div")
            .evaluateAll((pairs) =>
              Object.fromEntries(
                pairs.map((pair) => [
                  pair.querySelector("dt").textContent.slice(1),
                  JSON.parse(pair.querySelector("dd").textContent),
                ]),
              ),
            );
          assert.deepEqual(bindings, candidate.parameters);
        }
        assert.equal(await page.locator(".review").count(), 0);
        await checkWidth();
      }
      if (offline) {
        const specials = page.locator(".example-options.special button");
        for (let i = 0; i < 2; i++) {
          await page.locator(".all-examples").click();
          assert.equal(await specials.count(), 2);
          await specials.nth(i).click();
          await ask.click();
          await page
            .getByText(
              ["No matching records", "A little more detail, please"][i],
              { exact: true },
            )
            .waitFor();
          assert.equal(
            await page
              .locator(".collection table,.collection .product")
              .count(),
            0,
          );
          await checkWidth();
        }
        await page.locator("textarea").fill("Unlisted product");
        await ask.click();
        await page.getByText("Outside this demo or query scope").waitFor();
        assert.equal(requests.length, 0);
      } else {
        assert(requests.every((o) => o === origin));
        assert.equal(submitted, 1);
      }
      assert.deepEqual(issues, []);
      console.log(mode, width, "passed");
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(live ? e.message.split("\n")[0] : e.stack.slice(0, 420));
  process.exitCode = 1;
});
