import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const base = process.env.QA_BASE_URL ?? "http://localhost:3100";
const chrome =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const outDir = join(process.cwd(), "docs", "qa");
mkdirSync(outDir, { recursive: true });

async function makeContext(browser, { viewport, theme }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addCookies([
    { name: "vis_theme", value: theme, url: base },
    { name: "vis_locale", value: "en", url: base },
  ]);
  return context;
}

async function login(page) {
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.fill("#username", "admin");
  await page.fill("#pin", "2468");
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20_000 });
  await page.waitForLoadState("networkidle");
}

async function measure(page) {
  return page.evaluate(() => {
    const rgb = (value) => {
      const match = value.match(/[\d.]+/g);
      return match ? match.slice(0, 3).map(Number) : [0, 0, 0];
    };
    const luminance = ([r, g, b]) => {
      const channel = (v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const contrast = (foreground, background) => {
      const a = luminance(rgb(foreground));
      const b = luminance(rgb(background));
      return Number(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2));
    };

    const kpiGrid = document.querySelector(".ledger-kpi");
    const cells = [...(kpiGrid?.children ?? [])];
    const card = cells[0] ?? null;
    const label = card?.querySelector(".font-mono");
    const hint = card?.querySelector(".mt-auto");
    const sections = kpiGrid?.nextElementSibling;
    const section = sections?.querySelector("section");
    const sectionTitle = section?.querySelector("h2");
    const columns = [...(sections?.children ?? [])];
    const navItem =
      document.querySelector('aside nav a[aria-current="page"]') ??
      document.querySelector("aside nav a");
    const bottomNav = document.querySelector('nav.fixed[aria-label="Primary"]');
    const input =
      document.querySelector('input[type="search"]') ??
      document.querySelector('input:not([type="hidden"]), select, textarea');
    const cardStyle = card ? getComputedStyle(card) : null;
    const bodyStyle = getComputedStyle(document.body);
    const inputStyle = input ? getComputedStyle(input) : null;
    const inputBackground =
      inputStyle && inputStyle.backgroundColor !== "rgba(0, 0, 0, 0)"
        ? inputStyle.backgroundColor
        : bodyStyle.backgroundColor;
    const first = cells[0]?.getBoundingClientRect();
    const second = cells[1]?.getBoundingClientRect();
    const third = cells[2]?.getBoundingClientRect();
    const kpi = kpiGrid?.getBoundingClientRect();
    const sectionBox = sections?.getBoundingClientRect();
    const leftColumn = columns[0]?.getBoundingClientRect();
    const rightColumn = columns[1]?.getBoundingClientRect();

    return {
      viewport: { width: innerWidth, height: innerHeight },
      scrollWidth: document.scrollingElement?.scrollWidth ?? null,
      bodyFontSize: bodyStyle.fontSize,
      navFontSize: navItem ? getComputedStyle(navItem).fontSize : null,
      labelFontSize: label ? getComputedStyle(label).fontSize : null,
      hintFontSize: hint ? getComputedStyle(hint).fontSize : null,
      sectionTitleFontSize: sectionTitle ? getComputedStyle(sectionTitle).fontSize : null,
      labelContrast: label
        ? contrast(getComputedStyle(label).color, cardStyle.backgroundColor)
        : null,
      hintContrast: hint ? contrast(getComputedStyle(hint).color, cardStyle.backgroundColor) : null,
      borderColor: cardStyle?.borderRightColor ?? null,
      borderWidth: cardStyle?.borderRightWidth ?? null,
      inputBorderContrast: inputStyle ? contrast(inputStyle.borderTopColor, inputBackground) : null,
      placeholderContrast:
        input && inputStyle
          ? contrast(getComputedStyle(input, "::placeholder").color, inputBackground)
          : null,
      kpiCards: cells.length,
      sectionCards: sections?.querySelectorAll("section").length ?? 0,
      kpiColumnGap: first && second ? Math.round(second.left - first.right) : null,
      kpiRowGap:
        first && third && third.top >= first.bottom ? Math.round(third.top - first.bottom) : null,
      boardGap: kpi && sectionBox ? Math.round(sectionBox.top - kpi.bottom) : null,
      sectionColumnGap:
        leftColumn && rightColumn && rightColumn.left >= leftColumn.right
          ? Math.round(rightColumn.left - leftColumn.right)
          : null,
      bottomNavHeight: bottomNav ? Math.round(bottomNav.getBoundingClientRect().height) : null,
    };
  });
}

async function sweepRoutes(browser, viewport, label) {
  const context = await makeContext(browser, { viewport, theme: "dark" });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await login(page);
  const productId = await page.evaluate(async () => {
    const response = await fetch("/api/catalog");
    const body = await response.json();
    return body.products?.[0]?.id ?? null;
  });
  const routes = [
    "/",
    "/inventory",
    productId ? `/inventory/${productId}` : null,
    "/movements",
    "/receive",
    "/reorder",
    "/reports",
    "/settings",
    "/settings/members",
    "/more",
  ].filter(Boolean);
  const pages = {};
  for (const route of routes) {
    await page.goto(`${base}${route}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(250);
    pages[route] = await page.evaluate(() => {
      const nav = document.querySelector('nav.fixed[aria-label="Primary"]');
      return {
        scrollWidth: document.scrollingElement?.scrollWidth ?? null,
        innerWidth,
        overflow: (document.scrollingElement?.scrollWidth ?? 0) > innerWidth + 1,
        bottomNavHeight: nav ? Math.round(nav.getBoundingClientRect().height) : 0,
      };
    });
    if (label === "mobile" && (route === "/inventory" || route === "/settings")) {
      await page.screenshot({
        path: join(outDir, `a11y-${route.replaceAll("/", "-").slice(1)}-mobile.png`),
        fullPage: false,
      });
    }
  }
  await context.close();
  return { errors, pages };
}

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const results = {};

for (const theme of ["light", "dark"]) {
  const context = await makeContext(browser, {
    viewport: { width: 1440, height: 1000 },
    theme,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await login(page);
  await page.waitForSelector(".ledger-kpi > *", { state: "visible", timeout: 20_000 });
  await page.waitForTimeout(600);
  const file = join(outDir, `a11y-dashboard-${theme}.png`);
  await page.screenshot({ path: file, fullPage: true });
  results[`desktop-${theme}`] = {
    screenshot: file,
    errors,
    metrics: await measure(page),
  };
  await context.close();
}

{
  const context = await makeContext(browser, {
    viewport: { width: 1883, height: 930 },
    theme: "dark",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await login(page);
  await page.waitForSelector(".ledger-kpi > *", { state: "visible", timeout: 20_000 });
  await page.waitForTimeout(600);
  const file = join(outDir, "a11y-dashboard-wide-dark.png");
  await page.screenshot({ path: file, fullPage: true });
  results["wide-dark"] = { screenshot: file, errors, metrics: await measure(page) };
  await context.close();
}

for (const theme of ["light", "dark"]) {
  const context = await makeContext(browser, {
    viewport: { width: 390, height: 844 },
    theme,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await login(page);
  await page.waitForSelector(".ledger-kpi > *", { state: "visible", timeout: 20_000 });
  await page.waitForTimeout(600);
  const file = join(outDir, `a11y-dashboard-mobile-${theme}.png`);
  await page.screenshot({ path: file, fullPage: false });
  results[`mobile-${theme}`] = {
    screenshot: file,
    errors,
    metrics: await measure(page),
  };
  await context.close();
}

results["routes-mobile"] = await sweepRoutes(browser, { width: 390, height: 844 }, "mobile");
results["routes-desktop"] = await sweepRoutes(browser, { width: 1440, height: 1000 }, "desktop");

console.log(JSON.stringify(results, null, 2));
await browser.close();
