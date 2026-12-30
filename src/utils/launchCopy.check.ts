/**
 * Test cases for the public-launch copy list. Written BEFORE the change.
 *
 *   node src/utils/launchCopy.check.ts
 *
 * Wording only. What the screens do while loading or signed out is tested on
 * the running app in tests/launch-copy.spec.ts.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { ITEM_ACTIONS } from "./itemActions.ts";

const read = (file: string) => readFileSync(file, "utf8");
/** Comments are dropped, and tags and line breaks, so copy reads as one line. */
const text = (file: string) =>
  read(file)
    .replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/<\/?(?:em|strong|br)\b[^>]*>/g, "")
    .replace(/\s+/g, " ");
const shipped = (readdirSync("src", { recursive: true }) as string[])
  .map((f) => `src/${f.split("\\").join("/")}`)
  .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".check.ts"));
const none = (pattern: RegExp) => {
  const hits = shipped.filter((f) => pattern.test(text(f)));
  assert.deepEqual(hits, [], `still in: ${hits.join(", ")}`);
};
const has = (file: string, words: string) => assert.ok(text(file).includes(words), `${file} is missing: ${words}`);

let failed = 0;
let passed = 0;
const test = (label: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`  ok    ${label}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL  ${label}\n        ${(error as Error).message.split("\n")[0]}`);
  }
};

const PROMISES: Record<string, [string, boolean]> = {
  "fire-stone": ["I'll hold your hand and you pick the playlist for the drive home.", true],
  "water-stone": ["We drive out to the water for a sunset picnic, with snacks of your choice.", true],
  "love-ball": ["One extra-long goodbye hug before we head inside.", true],
  everstone: ["We find a quiet spot, share a snack and guess each other's favourite songs.", true],
  "sweet-heart": ["You get the first piece of chocolate on our next road trip.", true],
  "ultra-ball": ["I'll plan a big surprise day out around your favourite things.", true],
  "master-ball": ["You pick our next treat, and I'll bring two spoons.", true],
  "great-ball": ["One small treat of your choice.", true],
  "rare-candy": ["Pick a wish from our date-ideas list, and we'll plan it together.", true],
  "super-potion": ["A fifteen-minute shoulder massage with your favourite music on.", false],
  "pecha-berry": ["A fresh start: I bring snacks and we talk it through.", false],
  "amulet-coin": ["Double coins for a day, and dessert's on me.", false],
};
for (const [slug, [action, covered]] of Object.entries(PROMISES)) {
  test(`1 ${slug}: new line, same cover`, () => {
    assert.equal(ITEM_ACTIONS[slug]?.action, action);
    assert.equal(!!ITEM_ACTIONS[slug]?.spicy, covered);
  });
}
test("1 no item was added or removed", () => assert.equal(Object.keys(ITEM_ACTIONS).length, 45));

test("2 nothing on screen says Teasing", () => none(/\bTeasing\b/));
test("2 the Bag says Surprise", () => {
  has("src/components/BagTab.tsx", "Surprise </button>");
  has("src/components/BagTab.tsx", "Tap to reveal your surprise");
});
test("2 whoever had the covers off still does", () => has("src/utils/itemActions.ts", '"bag-reveal-teasing"'));

test("3 no Jangan malu-malu", () => none(/jangan malu/i));
test("3 the diary and gift lines", () => {
  has("src/components/diary/DiaryComposer.tsx", "Write about how your day went. This diary is just for you and your partner.");
  has("src/pages/MysteryGiftRevealPage.tsx", "Press the seal. A little surprise is waiting!");
});

/* Copy only: a line with code comments stripped, holding a gendered pronoun. */
test("4 no copy assumes the partner's gender", () => {
  const pronoun = /\b(she|her|hers|herself|he|him|his)\b/i;
  // The café score columns label saved ratings. The owner chose to keep HIM / HER.
  const hits = shipped.filter((f) => f !== "src/types/cafes.ts" && pronoun.test(text(f)));
  assert.deepEqual(hits, [], `still in: ${hits.join(", ")}`);
});
test("4 the three listed lines", () => {
  has("src/components/admin/CouponsManager.tsx", "Hiding takes a coupon out of your partner's book");
  has("src/components/admin/MysteryGiftsManager.tsx", "leave it where your partner will find it.");
  has("src/components/ShopTab.tsx", "You've got every cosmetic the shop has. Ready for the grand finale!");
});

test("7 the signed-out Memory Book offers a way in", () => has("src/pages/MemoryBookPage.tsx", "Log in or create an account"));
test("9 the launch page's link is just Cafés", () => {
  none(/Explore Caf/i);
  assert.match(text("src/components/landing/LandingCtaCard.tsx"), /> Cafés <\/a>/);
});
test("10 the launch page's example greets any occasion", () => {
  none(/Happy birthday, love/i);
  has("src/components/landing/HeroKeepsakeStage.tsx", "Our day together.");
});
test("11 no photo-lab jargon under the gallery", () => {
  none(/Photo finishing|Order 01|\} exp\b|\} printed\b/i);
  has("src/components/GallerySection.tsx", "Your photos");
});
test("12 the footer shows no version number", () => assert.doesNotMatch(read("src/components/Footer.tsx"), /version|package\.json/));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
