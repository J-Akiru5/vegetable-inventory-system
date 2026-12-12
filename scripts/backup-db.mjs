import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const source = process.env.DATABASE_PATH ?? join(process.cwd(), "data", "vegetable.db");
if (!existsSync(source)) {
  console.error(`No database at ${source}. Run pnpm db:reset first.`);
  process.exit(1);
}

const dir = join(process.cwd(), "data", "backups");
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const target = join(dir, `vegetable-${stamp}.db`);
copyFileSync(source, target);
console.log(`Backed up ${source} -> ${target}`);
console.log("Stop the app before copying if you need a guaranteed consistent snapshot.");
