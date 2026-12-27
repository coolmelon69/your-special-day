/**
 * Checks what visitors can download: the built site must hold no Google key and
 * must not call Google's lookups, or an outside proxy, from the browser.
 *
 *   npm run build && node scripts/built-site.check.mjs          (checks dist/)
 *   node scripts/built-site.check.mjs some/other/folder
 *
 * It names the file and the problem, never the key itself.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const RULES = [
  ["a Google key", /AIza[0-9A-Za-z_-]{30,}/],
  ["a call to corsproxy.io", /corsproxy\.io/i],
  ["a direct call to Google's Maps or Places API", /(?:maps|places)\.googleapis\.com/i],
  ["the old key setting's name", /VITE_GOOGLE_PLACES_API_KEY/],
];

const dir = process.argv[2] ?? "dist";
const files = readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(js|mjs|css|html|json|map|webmanifest|txt)$/.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name));

if (!files.some((file) => file.endsWith(".js"))) {
  console.error(`built-site.check: no built JavaScript in ${dir}. Run the build first.`);
  process.exit(2);
}

const problems = files.flatMap((file) => {
  const text = readFileSync(file, "utf8");
  return RULES.filter(([, pattern]) => pattern.test(text)).map(([label]) => `${file}: ${label}`);
});

if (problems.length > 0) {
  console.error(`built-site.check: ${problems.length} problems\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`built-site.check: ${files.length} files, no Google key and no outside proxy`);
