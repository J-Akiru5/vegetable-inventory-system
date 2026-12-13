import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Load local secrets before Turbo starts Next. Next normally reads .env.local
 * from its project directory, but a pnpm/Turbo monorepo can start the task from
 * a different working directory. Loading explicitly makes `pnpm dev` reliable.
 */
const candidates = [
  join(process.cwd(), ".env.local"),
  join(process.cwd(), "apps", "web", ".env.local"),
];
for (const file of candidates) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const key = match[1];
    const value = match[2].replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

// Postgres + Supabase Auth replaced the SQLite/PIN path. Warn early instead of
// letting the first login or data request fail with a generic server error.
const required = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_DB_URL"];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length > 0) {
  console.warn(
    `Missing ${missing.join(", ")}. Fill apps/web/.env.local (see .env.example), ` +
      "or set them in the shell, before signing in or loading data.",
  );
}

const args = ["exec", "turbo", "dev", "--filter=@vis/web"];
const pnpmCli = process.env.npm_execpath;
// On Windows, spawning pnpm.cmd directly can fail with EINVAL. Prefer the
// pnpm JavaScript entrypoint that npm/pnpm exposes, and fall back to a shell
// only when the script is run outside a package manager.
const child =
  pnpmCli && /\.(c?js|mjs)$/.test(pnpmCli)
    ? spawn(process.execPath, [pnpmCli, ...args], { stdio: "inherit", env: process.env })
    : spawn(process.platform === "win32" ? "pnpm.cmd" : "pnpm", args, {
        stdio: "inherit",
        env: process.env,
        shell: process.platform === "win32",
      });
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
