/**
 * Test cases for "any couple can use this". Written BEFORE the change.
 *
 *   node src/utils/publicReadiness.check.ts
 *
 * Reads every file the app ships and looks for one couple's private words. What
 * a couple wrote itself lives in the database, so none of it belongs in here.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const LEFT_ALONE: Record<string, RegExp> = {
  // Nothing renders this file.
  "src/components/LoveNoteSection.tsx": /.*/,
  // Who runs the site, in the privacy policy (out of scope here).
  "src/utils/privacyPolicy.ts": /signs the site as Melon/,
  // The words an old save copied along, so they can be recognised.
  "src/components/wrapped/copy.ts": /OLD_FIXED_(EYEBROW|EMPHASIS)/,
};

const shipped = (readdirSync("src", { recursive: true }) as string[])
  .map((f) => `src/${f.split("\\").join("/")}`)
  .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".check.ts"));

/** Lines a visitor could see: comments are dropped. */
const linesOf = (file: string): string[] =>
  readFileSync(file, "utf8")
    .replace(/^\s*(\{\s*)?\/\*[\s\S]*?\*\//gm, "")
    .split("\n")
    .filter((line) => !/^\s*\/\//.test(line));

const find = (pattern: RegExp): string[] =>
  shipped.flatMap((file) =>
    linesOf(file)
      .filter((line) => pattern.test(line) && !LEFT_ALONE[file]?.test(line))
      .map((line) => `${file}: ${line.trim().slice(0, 90)}`),
  );

let failed = 0;
let passed = 0;
const test = (label: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`  ok    ${label}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL  ${label}\n        ${(error as Error).message.split("\n").slice(0, 4).join("\n        ")}`);
  }
};
const none = (pattern: RegExp) => {
  const hits = find(pattern);
  assert.equal(hits.length, 0, `${hits.length} left: ${hits.join(" | ")}`);
};
const read = (file: string) => readFileSync(file, "utf8");

test("no personal names anywhere in the app", () => none(/\b(mochi|melon)\b/i));
test("no fixed 2025 anywhere in the app", () => none(/\b2025\b/));
test("no private slang in the coupons or Wrapped words", () => none(/guna je|tau tau|kemuncak|makasih/i));
test("no built-in stop or page wishes a happy birthday", () => none(/happy birthday, (?!<)|birthday menu/i));

test("the footer has the product's name, the year and links, and nobody's name", () => {
  const footer = read("src/components/Footer.tsx");
  assert.match(footer, /Your Special Day/);
  assert.match(footer, /\{year\}/);
  assert.match(footer, /to: "\/privacy"/);
  assert.match(footer, /to: "\/cafes"/);
  assert.doesNotMatch(footer, /made by hand|built by/i);
});
test("the coupon page's line is the couple's own, from the same place as the header", () => {
  const page = read("src/components/GiftCouponsSection.tsx");
  assert.match(page, /useHeroCopy\(\)/);
  assert.match(page, /\.coupons/);
});
test("the memory book's receipt shows a date only when the couple wrote one, and shows it as text", () => {
  const book = read("src/utils/memoryBookGenerator.ts");
  assert.match(book, /receiptDate \? `<div class="receipt-est">\$\{escape\(receiptDate\)\}<\/div>` : ""/);
  assert.match(read("src/pages/MemoryBookPage.tsx"), /bookDate/);
});
test("both lines can be edited in Admin → Home page", () => {
  const editor = read("src/components/admin/HomePageEditor.tsx");
  assert.match(editor, /id: "coupons"/);
  assert.match(editor, /id: "bookDate"/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
