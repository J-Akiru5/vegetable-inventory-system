import { chromium } from "playwright-core";

const base = process.env.QA_BASE_URL ?? "http://localhost:3100";
const chrome =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

async function outboxCount(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("vis-offline");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const count = await new Promise((resolve, reject) => {
      const tx = db.transaction("outbox", "readonly");
      const request = tx.objectStore("outbox").count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return count;
  });
}

async function stockOf(page, id) {
  return page.evaluate(async (productId) => {
    const response = await fetch(`/api/products/${productId}`);
    if (!response.ok) throw new Error(`product fetch ${response.status}`);
    const body = await response.json();
    return body.product.stockMilli;
  }, id);
}

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();

try {
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.fill("#pin", "2468");
  await page.click('button[type="submit"]');
  await page.waitForURL(`${base}/`, { timeout: 20_000 });

  await page.goto(`${base}/more`, { waitUntil: "networkidle" });
  await page.goto(`${base}/inventory/p-kangkong`, { waitUntil: "networkidle" });
  console.log("offline check: logged in and product loaded");

  const before = await stockOf(page, "p-kangkong");

  await page.getByRole("button", { name: "Issue", exact: true }).first().click();
  await page.locator("#movement-quantity").fill("1");

  await context.setOffline(true);
  await page.getByRole("button", { name: "Record issue" }).click();
  await page.getByText("Saved for sync").waitFor({ timeout: 10_000 });

  const queued = await outboxCount(page);
  if (queued !== 1) throw new Error(`expected 1 queued movement, got ${queued}`);
  console.log("offline check: movement persisted in the IndexedDB outbox");

  await context.setOffline(false);
  await page.waitForTimeout(3500);

  const after = await stockOf(page, "p-kangkong");
  const remaining = await outboxCount(page);

  if (remaining !== 0) throw new Error(`outbox did not drain: ${remaining}`);
  if (after !== before - 1000) {
    throw new Error(`stock mismatch: before=${before} after=${after}`);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        before,
        after,
        queued,
        remaining,
      },
      null,
      2,
    ),
  );
} finally {
  await context.setOffline(false).catch(() => undefined);
  await browser.close();
}
