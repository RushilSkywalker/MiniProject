// Shared checks for the built demo and the public storefront. No searches.
const assert = require("node:assert/strict");
const parsePrice = (s) => Number(s.replace(/[^0-9]/g, ""));
module.exports = async function checkShopping(page) {
  const cards = page.locator(".product");
  await cards.first().waitFor();
  assert.equal(
    await page.locator(".title-count span").innerText(),
    "1,000 sample items",
  );
  assert.equal(await cards.count(), 12);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll(".photo img"))
      .slice(0, 2)
      .every((i) => i.naturalWidth > 0),
  );
  await page
    .locator(".category-list")
    .getByRole("button", { name: "Headphones", exact: true })
    .click();
  await page.click(".tools button");
  await page.getByLabel("Maximum", { exact: true }).fill("5000");
  await page.getByLabel("Minimum reviews").fill("100");
  await page.getByLabel("In stock only").check();
  await page.locator(".rating-filter button").nth(2).click();
  await page.click(".filter-form .primary");
  const sort = page.getByLabel("Sort products");
  await sort.selectOption({ label: "Price: low to high" });
  assert.deepEqual(await cards.locator("h3").allTextContents(), [
    "BeatLite Air",
    "SoundWave Pro",
    "Timbrix One",
  ]);
  assert.deepEqual(
    (await cards.locator(".price b").allTextContents()).map(parsePrice),
    [2499, 4499, 5000],
  );
  const save = cards.first().locator(".save");
  await save.click();
  assert.equal(await save.getAttribute("aria-pressed"), "true");
  await save.click();
  await cards.nth(1).locator(".photo").click();
  assert.match(await page.locator(".specs").innerText(), /P0211/);
  await page.keyboard.press("Escape");
  await page.locator(".compare-toggle").first().click();
  await page.locator(".compare-toggle").nth(1).click();
  await page.click(".tray .primary");
  assert.equal(await page.locator(".shortlist thead th").count(), 3);
  await page.getByLabel("Show differences only").check();
  await page.keyboard.press("Escape");
  await page.click(".tray .text-btn");
  return cards;
};
