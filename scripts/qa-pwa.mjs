import { chromium } from "playwright-core";

const base = process.env.QA_BASE_URL ?? "http://localhost:3000";
const chrome =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();

try {
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.fill("#pin", "2468");
  await page.click('button[type="submit"]');
  await page.waitForURL(`${base}/`, { timeout: 20_000 });

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload({ waitUntil: "networkidle" });
  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));

  await page.goto(`${base}/inventory`, { waitUntil: "networkidle" });
  await page.goto(`${base}/more`, { waitUntil: "networkidle" });
  await page.goto(`${base}/`, { waitUntil: "networkidle" });

  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  const offlineHeading = await page
    .getByRole("heading", { name: "The stall, at a glance" })
    .count();
  const offlineShell = offlineHeading > 0;

  await context.setOffline(false);
  console.log(
    JSON.stringify(
      {
        ok: controlled && offlineShell,
        serviceWorkerControlled: controlled,
        offlineDashboardRendered: offlineShell,
      },
      null,
      2,
    ),
  );
} finally {
  await context.setOffline(false).catch(() => undefined);
  await browser.close();
}
