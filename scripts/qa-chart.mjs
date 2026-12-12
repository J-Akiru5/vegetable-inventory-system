import { chromium } from "playwright-core";

const base = process.env.QA_BASE_URL ?? "http://localhost:3100";
const chrome =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
await page.goto(`${base}/login`, { waitUntil: "networkidle" });
await page.fill("#pin", "2468");
await page.click('button[type="submit"]');
await page.waitForURL(`${base}/`);
await page.goto(`${base}/movements`, { waitUntil: "networkidle" });
await page.locator('section[aria-labelledby="movement-flow-title"]').screenshot({
  path: "docs/qa/mobile-movement-chart.png",
});
await browser.close();
console.log("captured docs/qa/mobile-movement-chart.png");
