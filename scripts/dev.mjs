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

const command = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const child = spawn(command, ["exec", "turbo", "dev", "--filter=@vis/web"], {
  stdio: "inherit",
  env: process.env,
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
