// Run after npm run build. No valid questions or model calls.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const checkShopping = require("../phase10/shopping.cjs");
const origin = "https://miniproject-one-pink.vercel.app";

async function check(browser, width) {
  const page = await browser.newPage({
    viewport: { width, height: 840 },
    reducedMotion: "reduce",
  });
  const issues = [];
  page.on("pageerror", (e) => issues.push(e.message));
  page.on("request", (req) => {
    if (new URL(req.url()).origin !== origin || req.method() !== "GET")
      issues.push("Unexpected request during browsing");
  });
  page.on("response", (res) => {
    if (res.status() >= 400) issues.push(res.status() + " " + res.url());
  });
  const [main, catalog, health] = await Promise.all([
    page.goto(origin),
    page.waitForResponse(/\/assets\/catalog-[a-f0-9]{12}\.json$/),
    page.waitForResponse(origin + "/api/health"),
  ]);
  assert.equal(main.status(), 200);
  assert.equal(health.status(), 200);
  const config = await health.json();
  assert.equal(config.ok, true);
  assert.equal(config.mode, "live");
  assert.equal(config.configured, true);
  assert.equal(config.requiresAccessCode, false);
  assert.equal(config.dailyLimit, 100);
  assert.equal(config.examples.length, 5);
  assert.equal(catalog.status(), 200);
  const snapshot = readFileSync(
    "dist/client" + new URL(catalog.url()).pathname,
  );
  assert(
    snapshot.equals(await catalog.body()),
    "Catalog differs from local build",
  );
  const products = JSON.parse(snapshot);
  assert.equal(products.length, 1000);
  assert.equal(new Set(products.map((p) => p.category)).size, 15);
  await page.locator(".all-examples").waitFor();
  assert.equal(await page.locator("#access-code").count(), 0);
  await checkShopping(page);
  assert.deepEqual(issues, []);
  if (width === 1366) {
    const invalid = await page.request.post(origin + "/api/query", {
      headers: { origin },
      data: {},
    });
    assert.equal(invalid.status(), 400);
    assert.equal((await invalid.json()).error.code, "INVALID_INPUT");
    console.log("Empty submission rejected before search (HTTP 400).");
  }
  console.log(
    width,
    "live catalog, health, images, filters, sort, save, details and comparison passed.",
  );
  await page.close();
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH,
  });
  try {
    for (const width of [1366, 390]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.stack.slice(0, 900));
  process.exitCode = 1;
});
