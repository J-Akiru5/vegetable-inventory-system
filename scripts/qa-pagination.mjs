import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const base = process.env.QA_BASE_URL ?? "http://localhost:3100";
const chrome =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const outDir = join(process.cwd(), "docs", "qa");
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const results = {};

async function makePage(viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return { context, page, errors };
}

async function login(page, username, pin) {
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.fill("#username", username);
  await page.fill("#pin", pin);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20_000 });
  await page.waitForLoadState("networkidle");
}

async function measure(page) {
  return page.evaluate(() => ({
    scrollWidth: document.scrollingElement?.scrollWidth ?? null,
    innerWidth,
  }));
}

{
  const { context, page, errors } = await makePage({ width: 1440, height: 1000 });
  await login(page, "admin", "2468");
  await page.goto(`${base}/movements?period=0`, { waitUntil: "networkidle" });
  const nav = page.locator('nav[aria-label="Pagination"]');
  await nav.waitFor({ state: "visible", timeout: 20_000 });
  const before = await nav.textContent();
  const firstPage = await page.locator("main").textContent();
  await page.screenshot({ path: join(outDir, "pagination-movements-1440.png"), fullPage: true });

  const next = nav.getByRole("button", { name: "Next", exact: true });
  const canPage = await next.isEnabled();
  let after = null;
  let secondPage = null;
  if (canPage) {
    await next.click();
    await page.waitForURL((url) => url.searchParams.get("page") === "2", { timeout: 20_000 });
    await page.waitForTimeout(500);
    after = await nav.textContent();
    secondPage = await page.locator("main").textContent();
    await page.screenshot({
      path: join(outDir, "pagination-movements-page-2-1440.png"),
      fullPage: true,
    });
  }

  await page.selectOption('select[aria-label="Filter movements by type"]', "waste");
  await page.waitForTimeout(700);
  const filterUrl = new URL(page.url());
  const filterPage = filterUrl.searchParams.get("page");
  const filterNav = await nav.textContent().catch(() => null);

  await page.goto(`${base}/settings/audit`, { waitUntil: "networkidle" });
  const auditNav = page.locator('nav[aria-label="Pagination"]');
  const auditVisible = await auditNav.isVisible().catch(() => false);
  const auditText = auditVisible ? await auditNav.textContent() : null;

  results.adminDesktop = {
    errors,
    movements: {
      before,
      after,
      canPage,
      rowsChanged: firstPage !== secondPage,
      filterPage,
      filterNav,
      metrics: await measure(page),
    },
    audit: { visible: auditVisible, text: auditText },
  };
  await context.close();
}

{
  const { context, page, errors } = await makePage({ width: 390, height: 844 });
  await login(page, "admin", "2468");
  await page.goto(`${base}/movements?period=0`, { waitUntil: "networkidle" });
  const nav = page.locator('nav[aria-label="Pagination"]');
  await nav.waitFor({ state: "visible", timeout: 20_000 });
  await page.screenshot({ path: join(outDir, "pagination-movements-390.png"), fullPage: false });
  results.adminMobile = {
    errors,
    text: await nav.textContent(),
    metrics: await measure(page),
  };
  await context.close();
}

{
  const { context, page, errors } = await makePage({ width: 1440, height: 1000 });
  await login(page, "superadmin", "9999");
  await page.goto(`${base}/superadmin`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Audit", exact: true }).click();
  const nav = page.locator('nav[aria-label="Pagination"]');
  await nav.waitFor({ state: "visible", timeout: 20_000 });
  const text = await nav.textContent();
  const next = nav.getByRole("button", { name: "Next", exact: true });
  const canPage = await next.isEnabled();
  await page.screenshot({
    path: join(outDir, "pagination-platform-audit-1440.png"),
    fullPage: true,
  });
  results.platform = { errors, auditText: text, canPage, metrics: await measure(page) };
  await context.close();
}

{
  const { context, page } = await makePage({ width: 1440, height: 1000 });
  await login(page, "admin", "2468");
  const response = await context.request.get(`${base}/api/movements?page=2&pageSize=25`);
  const body = await response.json().catch(() => null);
  results.api = {
    status: response.status(),
    count: body?.movements?.length ?? null,
    pagination: body?.pagination ?? null,
  };
  await context.close();
}

console.log(JSON.stringify(results, null, 2));
await browser.close();
