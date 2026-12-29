// Optional browser check. Only the local credential-free demo server is started.
// Live UI cases use frozen responses and never contact the provider or database.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const records = JSON.parse(fs.readFileSync("docs/phase7-results.json")).records;
const key = JSON.parse(fs.readFileSync("evaluation/phase7.json"));
function reply(n) {
  const { review, ...r } = records[n - 1],
    e = key[n - 1].expected;
  const rows = e.rows?.map((item) => r.columns.map((col) => item[col] ?? null));
  return {
    ...r,
    ok: true,
    mode: "live",
    message: "Test response",
    elapsedMs: r.ms,
    result: rows ? { columns: r.columns, rows } : undefined,
    rowCount: rows?.length,
  };
}
(async () => {
  const { createApp } = await import(
    process.cwd() + "/dist/server/backend/src/app.js"
  );
  const { loadConfig } = await import(
    process.cwd() + "/dist/server/backend/src/config.js"
  );
  const demo = createApp(loadConfig({}));
  const s = demo.app.listen(0, "127.0.0.1");
  await require("node:events").once(s, "listening");
  const url = "http://127.0.0.1:" + s.address().port;
  const b = await chromium.launch({
    executablePath: process.env.BROWSER_PATH,
    headless: true,
  });
  try {
    for (const width of [1280, 390, 320]) {
      const p = await b.newPage({
        viewport: { width, height: 800 },
        reducedMotion: "reduce",
      });
      p.setDefaultTimeout(7000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (m) => {
        if (m.text().includes("Content Security Policy"))
          errors.push(m.text().slice(0, 80));
      });
      const fits = async (tag) => {
        const w = await p.evaluate(() => document.documentElement.scrollWidth);
        assert(w <= width, tag + " " + w + " > " + width);
      };
      const input = p.locator("textarea"),
        ask = p.getByRole("button", { name: "Search", exact: true }),
        example = p.locator(".example-list button").first();
      await p.goto(url);
      await example.click();
      await ask.click();
      await p.waitForSelector(".has-inspector .product");
      assert.equal(await p.locator(".product").count(), 2);
      await fits("demo");
      const token = "only-for-the-browser-test";
      let counter = 0,
        mode = 2,
        auth = "";
      await p.route("**/api/health", (r) =>
        r.fulfill({
          json: {
            mode: "live",
            configured: true,
            requiresAccessCode: true,
            examples: [records[1].question],
            schemaName: "Synthetic catalog",
          },
        }),
      );
      await p.route("**/api/query", async (r) => {
        counter++;
        auth = r.request().headers().authorization;
        if (mode === 0) {
          await new Promise((done) => setTimeout(done, 1250));
          return r.abort().catch(() => {});
        }
        if (mode === -1)
          return r.fulfill({
            status: 401,
            json: {
              ok: false,
              mode: "live",
              status: "error",
              message: "Try a project code",
              error: { code: "ACCESS_CODE" },
            },
          });
        return r.fulfill({ json: reply(mode) });
      });
      await p.reload();
      await example.click();
      await p.fill("#access-code", token);
      await input.press("Control+Enter");
      await p.waitForSelector(".has-inspector .product");
      assert.equal(auth, "Bearer " + token);
      assert.equal(await p.locator(".product").count(), 6);
      await fits("live");
      await p.locator(".collection").getByLabel("Next page").click();
      await p.getByText("7–12 of 18").waitFor();
      await p.locator(".collection").getByLabel("Previous page").click();
      await p.getByText("1–6 of 18").waitFor();
      if (width <= 800) await p.getByText("View Cypher").click();
      await p.waitForSelector("pre");
      await p.locator("summary").filter({ hasText: "Database rows" }).click();
      assert.equal(await p.locator(".inspector tbody tr").count(), 10);
      await p.locator(".inspector").getByLabel("Next page").click();
      assert.equal(await p.locator(".inspector tbody tr").count(), 8);
      await fits("cypher");
      const run = async (n) => {
        mode = n;
        await input.fill(records[Math.max(n - 1, 0)].question);
        await ask.click();
      };
      await run(17);
      await p.waitForSelector("table.comparison");
      const count = await p.locator(".comparison tbody tr").count();
      await p.getByLabel("Show differences only").check();
      assert((await p.locator(".comparison tbody tr").count()) < count);
      await fits("comparison");
      await run(18);
      await p.waitForSelector('td[data-column="feedback"]');
      await fits("reviews");
      await run(14);
      await p.getByText("No matching records").waitFor();
      assert.equal(
        await p.locator(".collection table,.collection .product").count(),
        0,
      );
      await run(19);
      await p.getByText("Edit your question").click();
      assert(await input.evaluate((el) => el === document.activeElement));
      await run(20);
      await p.getByText("Outside this catalog").waitFor();
      await fits("unsupported");
      await run(0);
      await p.getByText("Cancel search").waitFor();
      assert(await input.isDisabled());
      await p.getByText("Cancel search").click();
      await p.getByText(/Search cancelled/).waitFor();
      assert(await input.isEnabled());
      await run(-1);
      await p.getByText("Enter access code").click();
      assert.equal(await p.inputValue("#access-code"), "");
      assert.equal(
        await p.evaluate(() => localStorage.length + sessionStorage.length),
        0,
      );
      assert.equal(counter, 8);
      assert.deepEqual(errors, []);
      console.log(width, "passed");
      await p.close();
    }
  } finally {
    await b.close();
    s.closeAllConnections();
    s.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
