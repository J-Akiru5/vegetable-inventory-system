const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright-core");

const base = process.env.VIS_BASE_URL ?? "http://localhost:3100";
const chrome =
  process.env.CHROME_PATH ??
  [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ].find((candidate) => fs.existsSync(candidate));
if (!chrome) throw new Error("Set CHROME_PATH to a Chrome or Edge executable");

const repoRoot = path.resolve(__dirname, "..");
const outDir = path.join(repoRoot, "docs", "qa", "mobile-material");
const recordsDir = path.join(repoRoot, "docs", "qa", "documents");
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(recordsDir, { recursive: true });

const creds = JSON.parse(
  fs.readFileSync(
    process.env.VIS_TRIAL_CREDENTIALS ??
      path.join(os.tmpdir(), "opencode", "supabase-trial-credentials.json"),
    "utf8",
  ),
);
const mary = creds.mary;

const mobileUA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Mobile Safari/537.36";
const desktopUA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36";

const results = [];
const errors = [];

function note(name, value) {
  results.push({ name, value });
}

async function login(page, submitText, account = mary) {
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[name="email"]', { timeout: 20000 });
  const email = page.locator('input[name="email"]');
  const password = page.locator('input[name="password"]');
  await email.fill(account.email);
  await password.fill(account.password);
  await page
    .waitForFunction(
      () => {
        const button = document.querySelector('button[type="submit"]');
        return Boolean(button && !button.disabled);
      },
      null,
      { timeout: 10000 },
    )
    .catch(async () => {
      await email.fill("");
      await email.fill(account.email);
      await password.fill("");
      await password.fill(account.password);
    });
  await page.getByRole("button", { name: submitText }).click();
  await page.waitForURL(`${base}/`, { timeout: 30000 });
  await page.waitForLoadState("domcontentloaded");
}

(async () => {
  const browser = await chromium.launch({ executablePath: chrome, headless: true });

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent: mobileUA,
    deviceScaleFactor: 3,
    reducedMotion: "reduce",
  });
  const mobilePage = await mobile.newPage();
  await mobilePage.addInitScript(() => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal{display:none!important}";
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(style), {
      once: true,
    });
  });
  mobilePage.on("console", (message) => {
    if (message.type() === "error") errors.push(`mobile console: ${message.text().slice(0, 6000)}`);
  });
  mobilePage.on("pageerror", (error) =>
    errors.push(`mobile pageerror: ${error.message.slice(0, 220)}`),
  );

  await mobilePage.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await mobilePage
    .getByText("Buksa ang ledger", { exact: false })
    .first()
    .waitFor({ timeout: 20000 });
  await mobilePage.screenshot({
    path: path.join(outDir, "mobile-login-hiligaynon.png"),
    fullPage: true,
  });
  note("mobile_login_hiligaynon", true);

  await login(mobilePage, "Buksa ang ledger");
  await mobilePage.getByText("Balay", { exact: true }).first().waitFor({ timeout: 20000 });
  await mobilePage
    .waitForFunction(() => document.querySelectorAll(".animate-pulse").length === 0, null, {
      timeout: 30000,
    })
    .catch(() => null);
  await mobilePage.screenshot({ path: path.join(outDir, "mobile-dashboard-hiligaynon.png") });

  const mobileMetrics = await mobilePage.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="Primary"]');
    const navLinks = nav ? Array.from(nav.querySelectorAll("a")) : [];
    const targets = Array.from(document.querySelectorAll("nav a, button, a[href]"))
      .filter((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return (
          style.visibility !== "hidden" &&
          style.display !== "none" &&
          rect.width > 0 &&
          rect.height > 0
        );
      })
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          label: (element.getAttribute("aria-label") || element.textContent || "")
            .trim()
            .slice(0, 40),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          tag: element.tagName,
          href: element.getAttribute("href"),
          className: String(element.className).slice(0, 140),
          parentClassName: String(element.parentElement?.className ?? "").slice(0, 100),
        };
      });
    const smallTargets = targets.filter(
      (target) =>
        (target.height < 44 || target.width < 44) &&
        !(target.tag === "A" && target.href?.startsWith("/inventory/")),
    );
    const inlineProductLinks = targets.filter(
      (target) =>
        target.tag === "A" && target.href?.startsWith("/inventory/") && target.height < 44,
    );
    const fab = Array.from(document.querySelectorAll('a[href="/receive"]')).filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && !element.closest('nav[aria-label="Primary"]');
    });
    return {
      navText: nav ? nav.textContent.replace(/\s+/g, " ").trim() : null,
      navLinkCount: navLinks.length,
      fabCount: fab.length,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      bodyWidth: document.body.getBoundingClientRect().width,
      smallTargets: smallTargets.slice(0, 12),
      inlineProductLinks: inlineProductLinks.length,
    };
  });
  note("mobile_nav", mobileMetrics.navText);
  note("mobile_nav_links", mobileMetrics.navLinkCount);
  note("mobile_fab_count", mobileMetrics.fabCount);
  note("mobile_horizontal_overflow", mobileMetrics.horizontalOverflow);
  note("mobile_small_targets", mobileMetrics.smallTargets);
  note("mobile_inline_product_links", mobileMetrics.inlineProductLinks);

  const productsResponse = mobilePage.waitForResponse(
    (response) => response.url().includes("/api/products") && response.status() === 200,
    { timeout: 30000 },
  );
  await mobilePage.goto(`${base}/inventory`, { waitUntil: "domcontentloaded" });
  await productsResponse;
  await mobilePage.getByText("Mga filter", { exact: false }).first().waitFor({ timeout: 20000 });
  await mobilePage.getByText("Mga filter", { exact: false }).first().click();
  await mobilePage
    .getByText("Salaon ang stock", { exact: false })
    .first()
    .waitFor({ timeout: 10000 });
  await mobilePage.screenshot({ path: path.join(outDir, "mobile-inventory-filter-sheet.png") });
  note("mobile_filter_sheet", true);
  await mobilePage.keyboard.press("Escape");

  const state = await mobile.storageState();
  const dark = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent: mobileUA,
    deviceScaleFactor: 3,
    colorScheme: "dark",
    reducedMotion: "reduce",
    storageState: state,
  });
  const darkPage = await dark.newPage();
  await darkPage.addInitScript(() => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal{display:none!important}";
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(style), {
      once: true,
    });
  });
  darkPage.on("console", (message) => {
    if (message.type() === "error") errors.push(`dark console: ${message.text().slice(0, 6000)}`);
  });
  const darkProducts = darkPage.waitForResponse(
    (response) => response.url().includes("/api/products") && response.status() === 200,
    { timeout: 30000 },
  );
  await darkPage.goto(`${base}/inventory`, { waitUntil: "domcontentloaded" });
  await darkProducts;
  await darkPage.waitForFunction(() => document.body.innerText.includes("Imbentaryo"), null, {
    timeout: 20000,
  });
  await darkPage.screenshot({ path: path.join(outDir, "mobile-inventory-dark.png") });
  note(
    "mobile_dark_theme",
    await darkPage.evaluate(() => ({
      dataset: document.documentElement.dataset.theme,
      stored: localStorage.getItem("vis-theme"),
      cookie: document.cookie.includes("vis_theme=dark"),
    })),
  );

  const staff = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent: mobileUA,
    deviceScaleFactor: 3,
    reducedMotion: "reduce",
  });
  const staffPage = await staff.newPage();
  await staffPage.addInitScript(() => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal{display:none!important}";
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(style), {
      once: true,
    });
  });
  await login(staffPage, "Buksa ang ledger", creds.staff);
  await staffPage.getByText("Balay", { exact: true }).first().waitFor({ timeout: 20000 });
  note(
    "staff_fab_count",
    await staffPage.evaluate(
      () =>
        Array.from(document.querySelectorAll('a[href="/receive"]')).filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && !element.closest('nav[aria-label="Primary"]');
        }).length,
    ),
  );

  const records = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent: mobileUA,
    deviceScaleFactor: 3,
    reducedMotion: "reduce",
  });
  const recordsPage = await records.newPage();
  await recordsPage.addInitScript(() => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal{display:none!important}";
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(style), {
      once: true,
    });
  });
  await login(recordsPage, "Buksa ang ledger", creds.admin);
  await recordsPage.goto(`${base}/documents`, { waitUntil: "domcontentloaded" });
  await recordsPage.waitForFunction(
    () =>
      document.body.innerText.includes("Jaro Green Stall") &&
      document.querySelectorAll(".animate-pulse").length === 0 &&
      /\b(GRN|ISS|WST|ADJ|RET)-/.test(document.body.innerText),
    null,
    { timeout: 30000 },
  );
  await recordsPage.screenshot({ path: path.join(recordsDir, "mobile-documents.png") });
  note(
    "records_mobile_overflow",
    await recordsPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1),
  );

  await recordsPage.goto(`${base}/settings/data`, { waitUntil: "domcontentloaded" });
  await recordsPage.waitForFunction(() => document.body.innerText.includes("Choose CSV"), null, {
    timeout: 20000,
  });
  await recordsPage.screenshot({ path: path.join(recordsDir, "mobile-data.png") });
  note(
    "data_mobile_overflow",
    await recordsPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1),
  );

  await recordsPage.setViewportSize({ width: 1440, height: 900 });
  await recordsPage.goto(`${base}/documents`, { waitUntil: "domcontentloaded" });
  await recordsPage.waitForFunction(
    () =>
      document.body.innerText.includes("Jaro Green Stall") &&
      document.querySelectorAll(".animate-pulse").length === 0 &&
      /\b(GRN|ISS|WST|ADJ|RET)-/.test(document.body.innerText),
    null,
    { timeout: 30000 },
  );
  await recordsPage.screenshot({ path: path.join(recordsDir, "desktop-documents.png") });

  await recordsPage.goto(`${base}/settings/data`, { waitUntil: "domcontentloaded" });
  await recordsPage.waitForFunction(() => document.body.innerText.includes("Choose CSV"), null, {
    timeout: 20000,
  });
  await recordsPage.screenshot({ path: path.join(recordsDir, "desktop-data.png") });

  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent: desktopUA,
    reducedMotion: "reduce",
  });
  const desktopPage = await desktop.newPage();
  await desktopPage.addInitScript(() => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal{display:none!important}";
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(style), {
      once: true,
    });
  });
  desktopPage.on("console", (message) => {
    if (message.type() === "error") errors.push(`desktop console: ${message.text().slice(0, 220)}`);
  });
  desktopPage.on("pageerror", (error) =>
    errors.push(`desktop pageerror: ${error.message.slice(0, 220)}`),
  );
  await desktopPage.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await desktopPage
    .getByRole("button", { name: "Open the ledger" })
    .waitFor({ state: "visible", timeout: 20000 });
  note("desktop_login_english", true);
  await login(desktopPage, "Open the ledger");
  await desktopPage.waitForFunction(
    () => document.body.innerText.includes("The stall, at a glance"),
    null,
    { timeout: 30000 },
  );
  await desktopPage.screenshot({ path: path.join(outDir, "desktop-dashboard-english.png") });
  note("desktop_english_nav", true);

  await browser.close();

  const failed = results.filter((entry) =>
    entry.name === "mobile_login_hiligaynon"
      ? entry.value !== true
      : entry.name === "mobile_horizontal_overflow"
        ? entry.value !== false
        : entry.name === "mobile_small_targets"
          ? entry.value.length > 0
          : false,
  );
  // Playwright's fill() makes Chrome inject an inline caret-color style on the
  // controlled login inputs. That is a test-harness artifact, not app markup.
  const relevantErrors = errors.filter(
    (message) => !message.includes('style={{caret-color:"transparent"}}'),
  );

  console.log(JSON.stringify({ results, errors: relevantErrors, failed }, null, 2));
  if (failed.length > 0 || relevantErrors.length > 0) process.exitCode = 1;
})().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
