// Check how the UI presents the 100 saved translations, with the database
// responses from replay.mjs. The server is a demo instance even if interception fails.
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { chromium } = require("playwright");
const rows = require("../../output/live-tests/phase10/local-responses.json");
const expected = require("../../evaluation/questions.json");
const fmt = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
(async () => {
  const { createApp } = await import("../../dist/server/backend/src/app.js");
  const { loadConfig } = await import(
    "../../dist/server/backend/src/config.js"
  );
  const { app, close } = createApp(loadConfig({ APP_MODE: "demo" }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH,
  });
  try {
    assert.equal(rows.length, 100);
    const p = await browser.newPage({
      viewport: { width: 1366, height: 870 },
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(5500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/api/health", (r) =>
      r.fulfill({
        json: {
          configured: true,
          mode: "live",
          maxRows: 100,
          examples: [rows[0].question],
        },
      }),
    );
    const byPrompt = new Map(rows.map((r) => [r.question, r.response]));
    await p.route("**/api/query", (r) =>
      r.fulfill({ json: byPrompt.get(r.request().postDataJSON().question) }),
    );
    await p.goto("http://127.0.0.1:" + server.address().port);
    await p.locator(".example-list button").first().waitFor();
    const counts = {};
    for (const { id, question, expected: target } of expected) {
      const reply = byPrompt.get(question);
      await p.fill("#question", question);
      await p.locator("#question").press("Enter");
      await p.waitForFunction(
        (q) => document.querySelector(".question-summary p")?.textContent === q,
        question,
      );
      const got = await p.evaluate(() => {
        const list = document.querySelector(".collection");
        const texts = (sel) =>
          Array.from(list.querySelectorAll(sel), (el) => el.textContent);
        return {
          cypher: document.querySelector(".inspect-box pre code")?.textContent,
          overflow: document.documentElement.scrollWidth > innerWidth,
          names: texts(".product h3"),
          prices: texts(".price b"),
          summary: list.querySelector(".question-summary span").textContent,
          comparison: texts(".comparison thead th").slice(1),
          reviewIDs: texts('td[data-column="id"]'),
          values: texts("tbody td"),
          empty: list.querySelector(".empty-state h2")?.textContent,
        };
      });
      assert.equal(got.overflow, false, id + " horizontal overflow");
      assert.equal(
        got.cypher,
        reply.candidate?.cypher,
        id + " displayed query",
      );
      let kind = target.kind;
      if (target.rows?.length === 0) {
        kind = "empty";
        assert.equal(got.empty, "No matching records", id);
      } else if (kind === "products") {
        assert.deepEqual(
          got.names,
          target.rows.slice(0, 6).map((r) => r.product),
          id,
        );
        assert.deepEqual(
          got.prices,
          target.rows.slice(0, 6).map((r) => fmt.format(r.priceINR)),
          id,
        );
      } else if (kind === "comparison") {
        assert.deepEqual(
          got.comparison,
          target.rows.map((r) => r.product),
          id,
        );
      } else if (kind === "reviews") {
        assert.deepEqual(
          got.reviewIDs,
          target.rows.slice(0, 10).map((r) => r.id),
          id,
        );
      } else if (target.value !== undefined) {
        assert.deepEqual(
          got.values,
          [
            kind === "average"
              ? fmt.format(target.value)
              : String(target.value),
          ],
          id,
        );
        assert(
          !got.summary.includes("limit"),
          id + " misleading aggregate cap",
        );
      } else {
        assert.equal(
          got.empty,
          kind === "unsupported"
            ? "Outside this catalog"
            : "A little more detail, please",
          id,
        );
      }
      if (id === "E008")
        assert(got.summary.includes("More matches may exist."));
      counts[kind] = (counts[kind] || 0) + 1;
    }
    assert.deepEqual(errors, []);
    console.log("100 result views passed using replayed responses.", counts);
  } finally {
    await browser.close();
    server.closeAllConnections();
    server.close();
    await close();
  }
})().catch((e) => {
  console.error(e.stack.slice(0, 700));
  process.exitCode = 1;
});
