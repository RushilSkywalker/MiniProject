// Run after npm run backup. No server, credentials or search credits needed.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");

async function check(browser, width) {
  const p = await browser.newPage({
    viewport: { width, height: 860 },
    offline: true,
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  p.on("request", (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url());
  });
  const fit = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Page overflow at " + width,
    );
  const cards = p.locator(".collection .product");
  const total = p.locator(".title-count span");
  const category = async (name) =>
    p
      .locator(".category-list")
      .getByRole("button", { name, exact: true })
      .click();
  const saved = p.getByRole("button", { name: /^Saved products/ });
  await p.goto(pathToFileURL(resolve("output/offline/GraphQuery.html")).href);
  await cards.first().waitFor();
  assert.equal(await total.innerText(), "1,000 sample items");
  assert.equal(await cards.count(), 12);
  await fit();
  await p.getByLabel("Next page").click();
  assert.match(await p.locator(".pagination").innerText(), /13–24/);
  await p.getByLabel("Previous page").click();
  if (width === 390) {
    let count = 0;
    for (let i = 1; i <= 15; i++) {
      await p.click(".more");
      const options = p.locator(".all-categories .category");
      assert.equal(await options.count(), 16);
      const name = await options.nth(i).innerText();
      await options.nth(i).click();
      assert.equal(await p.locator(".title-count h2").innerText(), name);
      count += parseInt(await total.innerText());
      await fit();
    }
    assert.equal(count, 1000);
  }
  await category("Headphones");
  await p.click(".tools button");
  const min = p.getByLabel("Minimum", { exact: true }),
    max = p.getByLabel("Maximum", { exact: true });
  await min.fill("4499");
  await max.fill("4498");
  assert(await p.locator(".filter-form .primary").isDisabled());
  await max.fill("4499");
  await p.getByLabel("Minimum reviews").fill("240");
  await p.getByLabel("In stock only").check();
  await p.getByLabel("Discounted products only").check();
  await p
    .getByRole("combobox", { name: "Brand" })
    .selectOption({ label: "SoundWave" });
  await p.locator(".rating-filter button").last().click();
  await p.click(".filter-form .primary");
  assert.equal(await cards.count(), 1);
  assert.equal(await cards.locator("h3").innerText(), "SoundWave Pro");
  await cards.locator(".photo").click();
  assert.match(await p.locator("dialog .specs").innerText(), /P0211/);
  assert.match(
    await p.locator("dialog .excerpts").innerText(),
    /Customer reviews/i,
  );
  await p.keyboard.press("Escape");
  await cards.locator(".save").click();
  await cards.locator(".compare-toggle").click();
  await p.click(".applied .text-btn");
  await p
    .getByLabel("Sort products")
    .selectOption({ label: "Price: low to high" });
  const prices = (await cards.locator(".price b").allInnerTexts()).map((s) =>
    Number(s.replace(/\D/g, "")),
  );
  assert(prices.length > 1);
  assert.deepEqual(
    prices,
    prices.slice().sort((a, b) => a - b),
  );
  await category("Laptops");
  const toggles = cards.locator(".compare-toggle");
  await toggles.nth(0).click();
  await toggles.nth(1).click();
  await fit();
  await toggles.nth(2).click();
  assert.match(
    await p.locator("dialog [role=status]").innerText(),
    /up to three/,
  );
  await p.keyboard.press("Escape");
  await p.click(".tray .primary");
  assert.equal(await p.locator(".shortlist thead th").count(), 4);
  const fields = p.locator(".shortlist tbody tr"),
    before = await fields.count();
  await p.getByLabel("Show differences only").check();
  assert((await fields.count()) < before);
  await p.locator(".shortlist button").last().click();
  assert.equal(await p.locator(".shortlist thead th").count(), 3);
  await p.keyboard.press("Escape");
  await p.click(".tray .text-btn");
  await p.reload();
  await saved.click();
  assert.equal(await cards.count(), 1);
  await cards.locator(".save").click();
  assert.equal(await cards.count(), 0);
  await p.click(".empty-state .primary");
  await p.fill("#question", "SoundWave Pro");
  await p.locator(".suggestions button").first().click();
  assert.equal(await p.locator(".detail-info h3").innerText(), "SoundWave Pro");
  await p.keyboard.press("Escape");
  await p.fill("#question", "x".repeat(1000));
  await fit();
  assert.deepEqual(errors, []);
  await p.close();
  console.log(width + "px offline shopping passed.");
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH,
  });
  try {
    for (const width of [1440, 390, 320, 820]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
