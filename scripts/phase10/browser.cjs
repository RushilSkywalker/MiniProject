// Real local UI and API in demo mode. Intercept only the failure scenarios.
const assert = require("node:assert/strict");
const { once } = require("node:events");
const engines = require("playwright");
const checkShopping = require("./shopping.cjs");
async function check(engine, browser, origin, width) {
  const page = await browser.newPage({
    viewport: { width, height: 840 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(6500);
  const failures = [];
  page.on("pageerror", (e) => failures.push(e.message));
  page.on("request", (r) => {
    if (new URL(r.url()).origin !== origin)
      failures.push("Unexpected external request");
  });
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/query")) requests++;
  });
  const fits = async () =>
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Page overflow",
    );
  await page.goto(origin);
  const cards = await checkShopping(page);
  assert.equal(requests, 0);
  const submit = page.locator(".ask-button");
  await page.locator(".example-list button").first().click();
  await submit.click();
  await page.locator(".has-inspector .product").first().waitFor();
  assert.equal(await cards.count(), 2);
  const box = page.locator(".inspect-box");
  assert.equal(await box.isVisible(), width > 800);
  if (width <= 800) await page.locator(".mobile-inspector").click();
  await box.locator("pre code").waitFor();
  assert.match(await box.locator("pre code").innerText(), /MATCH/);
  assert.match(await box.locator(".bindings").innerText(), /5000/);
  await box.locator("summary").filter({ hasText: "Sample rows" }).click();
  assert.equal(await box.locator("tbody tr").count(), 2);
  await fits();
  assert.equal(requests, 1);
  // Exercise the public error states without reserving slots or sending a question to OpenAI.
  await page.route(
    "**/api/query",
    (r) =>
      r.fulfill({
        status: 429,
        json: {
          ok: false,
          mode: "live",
          status: "error",
          error: { code: "DAILY_LIMIT" },
          message: "Please try again tomorrow.",
          elapsedMs: 0,
        },
      }),
    { times: 1 },
  );
  await submit.click();
  await page.getByText("Daily search limit reached").waitFor();
  assert.equal(await box.count(), 0);
  assert.equal(await cards.count(), 0);
  await page.route("**/api/query", (r) => r.abort(), { times: 1 });
  await submit.click();
  await page.getByText(/connection was interrupted/).waitFor();
  await submit.click();
  await page.locator(".has-inspector .product").first().waitFor();
  assert.equal(await box.isVisible(), width > 800);
  await fits();
  assert.deepEqual(failures, []);
  console.log(engine, browser.version(), width, "passed");
  await page.close();
}
(async () => {
  const { createApp } = await import("../../dist/server/backend/src/app.js");
  const { loadConfig } =
    await import("../../dist/server/backend/src/config.js");
  const { app, close } = createApp(loadConfig({ APP_MODE: "demo" }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const names = process.argv.slice(2);
    for (const engine of names.length
      ? names
      : ["chromium", "webkit", "firefox"]) {
      const browser = await engines[engine].launch({
        executablePath:
          engine === "chromium" ? process.env.BROWSER_PATH : undefined,
      });
      try {
        for (const width of [1366, 390]) {
          await check(
            engine,
            browser,
            "http://127.0.0.1:" + server.address().port,
            width,
          );
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.closeAllConnections();
    server.close();
    await close();
  }
})().catch((e) => {
  console.error(e.stack.slice(0, 900));
  process.exitCode = 1;
});
