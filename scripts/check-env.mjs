#!/usr/bin/env node
/**
 * Deployment environment gate for the Vercel + Supabase path.
 *
 * Reads only process.env. It never opens .env files and never prints a
 * variable value, so it is safe to run in build logs and CI.
 *
 * Usage:
 *   pnpm check:env
 *
 * Exit codes:
 *   0  every required production variable is present and plausible
 *   1  at least one required variable is missing, unsafe or a placeholder
 */
import process from "node:process";

const REQUIRED = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_DB_URL",
  "APP_SECRET",
  "NEXT_PUBLIC_APP_NAME",
  "NEXT_PUBLIC_DEMO_MODE",
];

const OPTIONAL = ["AI_SECRET_KEY", "NEXT_PUBLIC_SITE_URL"];

/** Values that show a variable was copied from an example instead of configured. */
const PLACEHOLDER_MARKERS = [
  "dev-only-change-this-secret",
  "change-me",
  "changeme",
  "replace-me",
  "replaceme",
  "your-project",
  "your_project",
  "your-anon-key",
  "your-service-role-key",
  "your-supabase",
  "example.com",
  "placeholder",
  "insert-your",
];

/** A public variable name that carries server-only material. */
const PUBLIC_LEAK_PATTERN = /(SECRET|SERVICE_ROLE|SERVICE_KEY|PASSWORD|DATABASE_URL|DB_URL)/i;

function trimmed(name) {
  const raw = process.env[name];
  return typeof raw === "string" ? raw.trim() : "";
}

function looksLikePlaceholder(input) {
  const text = input.toLowerCase();
  if (text.includes("<") || text.includes(">")) return true;
  return PLACEHOLDER_MARKERS.some((marker) => text.includes(marker));
}

function parseUrl(input) {
  try {
    return new URL(input);
  } catch {
    return null;
  }
}

function isLocalHost(hostname) {
  const host = hostname.toLowerCase();
  return (
    host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".localhost")
  );
}

/**
 * Reads the `role` claim from a JWT-shaped Supabase key without verifying it.
 * The value is never returned to the console, only compared.
 */
function jwtRole(input) {
  const parts = input.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

function checkSupabaseUrl(problems) {
  const urlValue = trimmed("NEXT_PUBLIC_SUPABASE_URL");
  if (!urlValue) {
    problems.push("NEXT_PUBLIC_SUPABASE_URL is missing.");
    return;
  }
  if (looksLikePlaceholder(urlValue)) {
    problems.push("NEXT_PUBLIC_SUPABASE_URL still contains a placeholder value.");
    return;
  }
  const url = parseUrl(urlValue);
  if (url?.protocol !== "https:") {
    problems.push("NEXT_PUBLIC_SUPABASE_URL must be an https:// URL.");
    return;
  }
  if (isLocalHost(url.hostname)) {
    problems.push("NEXT_PUBLIC_SUPABASE_URL must not point at localhost in a deployment.");
  }
  if (url.username || url.password) {
    problems.push("NEXT_PUBLIC_SUPABASE_URL must not embed credentials.");
  }
}

function checkAnonKey(problems) {
  const anonKey = trimmed("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!anonKey) {
    problems.push("NEXT_PUBLIC_SUPABASE_ANON_KEY is missing.");
    return;
  }
  if (anonKey.length < 20) {
    problems.push("NEXT_PUBLIC_SUPABASE_ANON_KEY is too short to be a Supabase key.");
    return;
  }
  if (looksLikePlaceholder(anonKey)) {
    problems.push("NEXT_PUBLIC_SUPABASE_ANON_KEY still contains a placeholder value.");
    return;
  }
  if (anonKey.startsWith("sb_secret_")) {
    problems.push(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY holds a secret key. Use the anon/publishable key; " +
        "server-only keys must never use a NEXT_PUBLIC_ name.",
    );
    return;
  }
  const role = jwtRole(anonKey);
  if (role && role !== "anon") {
    problems.push("NEXT_PUBLIC_SUPABASE_ANON_KEY does not carry the anon role.");
  }
}

function checkServiceKey(problems) {
  const serviceKey = trimmed("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = trimmed("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!serviceKey) {
    problems.push("SUPABASE_SERVICE_ROLE_KEY is missing.");
    return;
  }
  if (serviceKey.length < 20) {
    problems.push("SUPABASE_SERVICE_ROLE_KEY is too short to be a Supabase key.");
    return;
  }
  if (looksLikePlaceholder(serviceKey)) {
    problems.push("SUPABASE_SERVICE_ROLE_KEY still contains a placeholder value.");
    return;
  }
  if (serviceKey.startsWith("sb_publishable_")) {
    problems.push("SUPABASE_SERVICE_ROLE_KEY holds a publishable key, not a service-role key.");
    return;
  }
  if (anonKey && serviceKey === anonKey) {
    problems.push("SUPABASE_SERVICE_ROLE_KEY must differ from the anon key.");
    return;
  }
  const role = jwtRole(serviceKey);
  if (role && role !== "service_role") {
    problems.push("SUPABASE_SERVICE_ROLE_KEY does not carry the service_role role.");
  }
}

function checkDatabaseUrl(problems, warnings) {
  const dbUrl = trimmed("SUPABASE_DB_URL");
  if (!dbUrl) {
    problems.push("SUPABASE_DB_URL is missing.");
    return;
  }
  if (looksLikePlaceholder(dbUrl)) {
    problems.push("SUPABASE_DB_URL still contains a placeholder value.");
    return;
  }
  const url = parseUrl(dbUrl);
  if (!url || (url.protocol !== "postgres:" && url.protocol !== "postgresql:")) {
    problems.push("SUPABASE_DB_URL must be a postgres:// or postgresql:// connection string.");
    return;
  }
  if (isLocalHost(url.hostname)) {
    problems.push("SUPABASE_DB_URL must not point at localhost in a deployment.");
  }
  if (!url.username || !url.password) {
    problems.push("SUPABASE_DB_URL must include the database user and password.");
  }
  if (!/sslmode=(require|no-verify)/i.test(dbUrl)) {
    warnings.push(
      "SUPABASE_DB_URL does not set sslmode=no-verify; Supabase poolers require TLS.",
    );
  }
}

function checkSecrets(problems, warnings) {
  const appSecret = trimmed("APP_SECRET");
  if (!appSecret) {
    problems.push("APP_SECRET is missing.");
  } else if (looksLikePlaceholder(appSecret)) {
    problems.push("APP_SECRET still contains a development placeholder.");
  } else if (appSecret.length < 32) {
    problems.push("APP_SECRET must be at least 32 characters.");
  }

  const aiSecret = trimmed("AI_SECRET_KEY");
  if (!aiSecret) {
    warnings.push(
      "AI_SECRET_KEY is not set; AI provider keys fall back to APP_SECRET for encryption. " +
        "Set a dedicated key for a hosted deployment.",
    );
  } else if (looksLikePlaceholder(aiSecret)) {
    problems.push("AI_SECRET_KEY still contains a placeholder value.");
  } else if (aiSecret.length < 32) {
    problems.push("AI_SECRET_KEY must be at least 32 characters when it is set.");
  }
}

function checkPublicSettings(problems, warnings) {
  const appName = trimmed("NEXT_PUBLIC_APP_NAME");
  if (!appName) {
    problems.push("NEXT_PUBLIC_APP_NAME is missing.");
  } else if (appName.length > 80) {
    problems.push("NEXT_PUBLIC_APP_NAME must be 80 characters or fewer.");
  } else if (looksLikePlaceholder(appName)) {
    problems.push("NEXT_PUBLIC_APP_NAME still contains a placeholder value.");
  }

  const demoMode = trimmed("NEXT_PUBLIC_DEMO_MODE").toLowerCase();
  if (!demoMode) {
    problems.push("NEXT_PUBLIC_DEMO_MODE must be set to false in production.");
  } else if (demoMode !== "false") {
    problems.push(
      "NEXT_PUBLIC_DEMO_MODE must be false in production; demo shortcuts must stay off.",
    );
  }

  const siteUrlValue = trimmed("NEXT_PUBLIC_SITE_URL");
  if (!siteUrlValue) {
    warnings.push(
      "NEXT_PUBLIC_SITE_URL is not set; metadata and welcome links fall back to localhost. " +
        "Set the canonical public https URL.",
    );
    return;
  }
  if (looksLikePlaceholder(siteUrlValue)) {
    problems.push("NEXT_PUBLIC_SITE_URL still contains a placeholder value.");
    return;
  }
  const siteUrl = parseUrl(siteUrlValue);
  if (siteUrl?.protocol !== "https:") {
    problems.push("NEXT_PUBLIC_SITE_URL must be an https:// URL.");
    return;
  }
  if (isLocalHost(siteUrl.hostname)) {
    problems.push("NEXT_PUBLIC_SITE_URL must not point at localhost in a deployment.");
  }
}

function checkPublicLeaks(problems) {
  for (const name of Object.keys(process.env)) {
    if (!name.startsWith("NEXT_PUBLIC_")) continue;
    if (!PUBLIC_LEAK_PATTERN.test(name)) continue;
    problems.push(
      `${name} exposes a server-only value to the browser. ` +
        "Remove it from the deployment environment.",
    );
  }
}

function checkLegacySettings(warnings) {
  if (trimmed("DATABASE_PATH")) {
    warnings.push(
      "DATABASE_PATH is set; the hosted Supabase path uses SUPABASE_DB_URL and ignores the " +
        "SQLite file.",
    );
  }
  if (trimmed("APP_PIN") || trimmed("SUPERADMIN_PIN")) {
    warnings.push(
      "APP_PIN/SUPERADMIN_PIN are legacy PIN settings. Supabase Auth is the production login " +
        "path; remove them once the cutover is verified.",
    );
  }
}

function printHelp() {
  const lines = [
    "Usage: pnpm check:env",
    "",
    "Validates the production environment for the Vercel + Supabase deployment.",
    "Values are never printed; only variable names and failure reasons are shown.",
    "",
    "Required:",
    ...REQUIRED.map((name) => `  ${name}`),
    "",
    "Optional:",
    ...OPTIONAL.map((name) => `  ${name}`),
    "",
    "Run it with the deployment environment loaded. On Vercel it runs as part of the build.",
  ];
  console.log(lines.join("\n"));
}

function main() {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    printHelp();
    return;
  }

  const problems = [];
  const warnings = [];

  checkSupabaseUrl(problems);
  checkAnonKey(problems);
  checkServiceKey(problems);
  checkDatabaseUrl(problems, warnings);
  checkSecrets(problems, warnings);
  checkPublicSettings(problems, warnings);
  checkPublicLeaks(problems);
  checkLegacySettings(warnings);

  if (warnings.length > 0) {
    console.warn("Environment warnings:");
    for (const warning of warnings) console.warn(`  - ${warning}`);
  }

  if (problems.length > 0) {
    console.error(`Environment check failed with ${problems.length} problem(s):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error("No secret values were printed by this check.");
    process.exitCode = 1;
    return;
  }

  console.log(
    `Environment check passed: ${REQUIRED.length} required variables validated, ` +
      `${warnings.length} warning(s).`,
  );
}

main();
