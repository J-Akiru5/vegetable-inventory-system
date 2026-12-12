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

async function inspect(theme, viewport, name) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addCookies([{ name: "vis_theme", value: theme, url: base }]);
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(`${base}/welcome`, { waitUntil: "networkidle" });
  await page.waitForSelector("h1");
  await page.waitForFunction(
    () => [...document.images].every((image) => image.complete && image.naturalWidth > 0),
    undefined,
    { timeout: 20_000 },
  );
  await page.evaluate(async () => {
    const step = Math.max(400, window.innerHeight * 0.75);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(300);
  const data = await page.evaluate(() => {
    const meta = (property) =>
      document
        .querySelector(`meta[property="${property}"], meta[name="${property}"]`)
        ?.getAttribute("content") ?? null;
    return {
      url: location.href,
      scrollWidth: document.scrollingElement?.scrollWidth ?? null,
      innerWidth,
      h1: document.querySelector("h1")?.textContent?.trim(),
      h2Count: document.querySelectorAll("h2").length,
      images: [...document.images].map((image) => ({
        src: image.getAttribute("src"),
        naturalWidth: image.naturalWidth,
        alt: image.alt,
      })),
      ogTitle: meta("og:title"),
      ogDescription: meta("og:description"),
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null,
    };
  });
  await page.screenshot({
    path: join(outDir, `${name}.png`),
    fullPage: theme === "light",
  });
  await context.close();
  return { ...data, errors };
}

results.desktopLight = await inspect("light", { width: 1440, height: 1000 }, "welcome-1440");
results.mobileLight = await inspect("light", { width: 390, height: 844 }, "welcome-390");
results.desktopDark = await inspect("dark", { width: 1440, height: 1000 }, "welcome-1440-dark");

{
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await page.goto(`${base}/welcome`, { waitUntil: "networkidle" });
  const links = await page
    .getByRole("link", { name: /open the ledger/i })
    .evaluateAll((elements) => elements.map((element) => element.getAttribute("href")));
  await page
    .getByRole("link", { name: /open the ledger/i })
    .first()
    .click();
  await page.waitForURL(`${base}/login`, { timeout: 20_000 });
  results.cta = { hrefs: links, finalUrl: page.url() };
  await context.close();
}

{
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(250);
  results.signedOutRoot = { finalUrl: page.url() };
  await page.goto(`${base}/inventory`, { waitUntil: "networkidle" });
  await page.waitForTimeout(250);
  results.signedOutProtected = { finalUrl: page.url() };
  const assets = {};
  for (const name of ["ledger-dashboard", "receive-delivery", "stall-phone"]) {
    const response = await context.request.get(`${base}/landing/${name}.png`);
    assets[name] = { status: response.status(), contentType: response.headers()["content-type"] };
  }
  results.assets = assets;
  await context.close();
}

console.log(JSON.stringify(results, null, 2));
await browser.close();
