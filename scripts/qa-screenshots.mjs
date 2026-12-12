import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const base = process.env.QA_BASE_URL ?? "http://localhost:3100";
const chrome =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const outDir = join(process.cwd(), "docs", "qa");
mkdirSync(outDir, { recursive: true });

const routes = [
  ["dashboard", "/"],
  ["inventory", "/inventory"],
  ["product", "/inventory/p-kangkong"],
  ["receive", "/receive"],
  ["movements", "/movements"],
  ["suppliers", "/suppliers"],
  ["reorder", "/reorder"],
  ["reports", "/reports"],
  ["settings", "/settings"],
  ["more", "/more"],
];

async function login(page) {
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.fill("#pin", "2468");
  await page.click('button[type="submit"]');
  await page.waitForURL(`${base}/`, { timeout: 20_000 });
  await page.waitForLoadState("networkidle");
}

async function capture(label, viewport) {
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await login(page);
  const saved = [];
  for (const [name, path] of routes) {
    await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(350);
    const file = join(outDir, `${label}-${name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    saved.push(file);
  }
  await browser.close();
  return saved;
}

const mobile = await capture("mobile", { width: 390, height: 844 });
const desktop = await capture("desktop", { width: 1440, height: 1000 });
console.log(JSON.stringify({ mobile, desktop }, null, 2));
