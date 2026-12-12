import { chromium } from "playwright-core";

const base = process.env.QA_BASE_URL ?? "http://localhost:3100";
const chrome =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();

try {
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.fill("#pin", "2468");
  await page.click('button[type="submit"]');
  await page.waitForURL(`${base}/`);

  await page.goto(`${base}/inventory`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Add product" }).first().click();
  await page.fill("#product-name", "Bok choy");
  await page.fill("#product-sku", "VEG-013");
  await page.fill("#product-barcode", "4800000000999");
  await page.fill("#product-category", "Leafy greens");
  await page.fill("#product-reorder", "3");
  await page.fill("#product-shelf", "5");
  await page.fill("#product-cost", "8.50");
  await page.locator('button[form="product-form"]').click();
  await page.locator('[role="dialog"]').waitFor({ state: "hidden", timeout: 15_000 });
  const productLink = page.locator('a[href^="/inventory/"]').filter({ hasText: "Bok choy" });
  await productLink.first().waitFor({ timeout: 15_000 });

  const search = page.getByLabel("Search inventory");
  await search.fill("4800000000999");
  await page.waitForTimeout(300);
  const barcodeMatch = await productLink.count();

  await page.goto(`${base}/reorder`, { waitUntil: "networkidle" });
  const reorderHeading = await page.getByRole("heading", { name: "What to buy next" }).count();
  const reorderHasBokChoy = await page
    .locator('a[href^="/inventory/"]')
    .filter({ hasText: "Bok choy" })
    .count();
  await page.screenshot({ path: "docs/qa/desktop-reorder.png", fullPage: true });

  await page.goto(`${base}/inventory`, { waitUntil: "networkidle" });
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloadPromise;
  const csvName = download.suggestedFilename();

  await page.getByRole("button", { name: "Add product" }).first().click();
  await page.fill("#product-name", "Duplicate barcode");
  await page.fill("#product-sku", "VEG-014");
  await page.fill("#product-barcode", "4800000000999");
  await page.fill("#product-category", "Leafy greens");
  await page.locator('button[form="product-form"]').click();
  await page.getByText("Barcode already exists").waitFor({ timeout: 10_000 });
  const duplicateRejected = true;

  console.log(
    JSON.stringify(
      {
        ok: barcodeMatch > 0 && reorderHeading > 0 && reorderHasBokChoy > 0 && duplicateRejected,
        barcodeMatch,
        reorderHeading,
        reorderHasBokChoy,
        csvName,
        duplicateRejected,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
