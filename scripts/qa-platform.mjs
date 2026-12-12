import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const base = process.env.QA_BASE_URL ?? "http://localhost:3100";
const chrome =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const outDir = join(process.cwd(), "docs", "qa");
mkdirSync(outDir, { recursive: true });

async function makeContext(browser, { viewport, theme, locale }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addCookies([
    { name: "vis_theme", value: theme, url: base },
    { name: "vis_locale", value: locale, url: base },
  ]);
  return context;
}

async function login(page, username, pin) {
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.fill("#username", username);
  await page.fill("#pin", pin);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20_000 });
  await page.waitForLoadState("networkidle");
}

async function shot(page, name) {
  const file = join(outDir, `${name}.png`);
  await page.waitForTimeout(450);
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

async function adminCapture(browser) {
  const context = await makeContext(browser, {
    viewport: { width: 1440, height: 1000 },
    theme: "dark",
    locale: "hil",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await login(page, "admin", "2468");
  const saved = [];

  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  saved.push(await shot(page, "dark-hil-dashboard"));

  await page.goto(`${base}/inventory`, { waitUntil: "networkidle" });
  saved.push(await shot(page, "dark-hil-inventory"));

  await page.goto(`${base}/assistant`, { waitUntil: "networkidle" });
  const suggestion = page.getByRole("button", { name: "Ano ang kubos nga stock?" });
  if (await suggestion.count()) {
    await suggestion.first().click();
    await page.waitForTimeout(800);
  }
  saved.push(await shot(page, "dark-hil-assistant"));

  await page.goto(`${base}/settings/ai`, { waitUntil: "networkidle" });
  saved.push(await shot(page, "dark-hil-ai-settings"));

  await page.goto(`${base}/settings/members`, { waitUntil: "networkidle" });
  saved.push(await shot(page, "dark-hil-members"));
  const permissions = page.getByRole("button", { name: "Mga permiso" });
  if (await permissions.count()) {
    await permissions.first().click();
    await page.waitForTimeout(500);
    saved.push(await shot(page, "dark-hil-member-permissions"));
  }

  await page.goto(`${base}/more`, { waitUntil: "networkidle" });
  saved.push(await shot(page, "dark-hil-more"));

  await page.goto(`${base}/settings`, { waitUntil: "networkidle" });
  saved.push(await shot(page, "dark-hil-settings"));

  await context.close();
  return { saved, errors };
}

async function superadminCapture(browser) {
  const context = await makeContext(browser, {
    viewport: { width: 1440, height: 1000 },
    theme: "light",
    locale: "en",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await login(page, "superadmin", "9999");
  const saved = [];

  await page.goto(`${base}/superadmin`, { waitUntil: "networkidle" });
  saved.push(await shot(page, "platform-overview"));

  await page.getByRole("button", { name: "Organizations" }).first().click();
  await page.waitForTimeout(300);
  saved.push(await shot(page, "platform-organizations"));

  await page.getByRole("button", { name: "Users" }).first().click();
  await page.waitForTimeout(500);
  saved.push(await shot(page, "platform-users"));

  await page.getByRole("button", { name: "AI providers" }).first().click();
  await page.waitForTimeout(500);
  saved.push(await shot(page, "platform-ai"));

  await page.getByRole("button", { name: "Audit" }).first().click();
  await page.waitForTimeout(300);
  saved.push(await shot(page, "platform-audit"));

  await context.close();
  return { saved, errors };
}

async function mobileCapture(browser) {
  const context = await makeContext(browser, {
    viewport: { width: 390, height: 844 },
    theme: "light",
    locale: "tl",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await login(page, "admin", "2468");
  const saved = [];
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  saved.push(await shot(page, "mobile-tl-dashboard"));
  await page.goto(`${base}/assistant`, { waitUntil: "networkidle" });
  saved.push(await shot(page, "mobile-tl-assistant"));
  await page.goto(`${base}/more`, { waitUntil: "networkidle" });
  saved.push(await shot(page, "mobile-tl-more"));
  await context.close();
  return { saved, errors };
}

const browser = await chromium.launch({ executablePath: chrome, headless: true });
try {
  const admin = await adminCapture(browser);
  const platform = await superadminCapture(browser);
  const mobile = await mobileCapture(browser);
  console.log(JSON.stringify({ admin, platform, mobile }, null, 2));
} finally {
  await browser.close();
}
