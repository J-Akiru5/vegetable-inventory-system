import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8").trim();

const version = read("VERSION");
const manifests = [
  "package.json",
  "apps/web/package.json",
  "packages/db/package.json",
  "packages/ui/package.json",
];

const problems = [];
for (const manifest of manifests) {
  const parsed = JSON.parse(read(manifest));
  if (parsed.version !== version) {
    problems.push(`${manifest}: ${parsed.version} !== VERSION ${version}`);
  }
}

const changelog = read("CHANGELOG.md");
if (!changelog.includes(`## [${version}]`)) {
  problems.push(`CHANGELOG.md: missing section ## [${version}]`);
}

if (problems.length > 0) {
  console.error("Release check failed:");
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}

console.log(`Release check passed for ${version}`);
