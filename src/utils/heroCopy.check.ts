/**
 * Test cases for the admin-editable main page header. Written BEFORE the code.
 *
 *   node src/utils/heroCopy.check.ts
 *
 * The goal: whoever set up the couple rewrites the words in Admin → Home page.
 * Only the two of them see the new words; every other couple keeps its own.
 * Until a couple writes its own, the page reads like a product any couple can
 * use: no names, no birthday (public readiness, Dec 29 2026).
 */
import assert from "node:assert/strict";
import {
  HERO_DEFAULTS,
  cleanHeroForSave,
  heroDescription,
  heroPageTitle,
  isPersonalised,
  loadHeroCopy,
  pinkIsMissing,
  readCachedHero,
  resolveHeroCopy,
  saveHeroCopy,
  splitHeading,
  writeCachedHero,
} from "./heroCopy.ts";

const own = (over: object = {}) => ({ ...HERO_DEFAULTS, ...over });
const kinds = (heading: string, pink: string) =>
  splitHeading(heading, pink).map((p) => `${p.kind}:${p.text}`);

// ── 1. Nothing saved: neutral words that fit any couple ────────────────────
assert.deepEqual(resolveHeroCopy(null), HERO_DEFAULTS);
assert.deepEqual(resolveHeroCopy(undefined), HERO_DEFAULTS);
assert.equal(HERO_DEFAULTS.eyebrow, "Today's issue");
assert.equal(HERO_DEFAULTS.heading, "Plan your day together.");
assert.deepEqual(kinds(HERO_DEFAULTS.heading, HERO_DEFAULTS.pink), [
  "plain:Plan your day ",
  "pink:together",
  "dot:.",
]);
assert.doesNotMatch(JSON.stringify(HERO_DEFAULTS), /mochi|melon|birthday|jangan|2025/i);
assert.equal(heroPageTitle(HERO_DEFAULTS), "Your Special Day", "the tab is the product's name, not a person's");

// ── 1b. The two other lines a couple can make its own ──────────────────────
assert.equal(HERO_DEFAULTS.coupons, "Tap a coupon to use it and your partner will see it.");
assert.equal(HERO_DEFAULTS.bookDate, "", "no date on the memory book receipt until a couple writes one");
assert.equal(resolveHeroCopy({ coupons: "guna je!" }).coupons, "guna je!", "a couple's own coupon line stays");
assert.equal(resolveHeroCopy({ coupons: "" }).coupons, "", "cleared on purpose stays cleared");
assert.equal(resolveHeroCopy({ bookDate: "Est. 19 Nov 2025" }).bookDate, "Est. 19 Nov 2025");
assert.equal(
  resolveHeroCopy({ heading: "Hi, Mochi.", pink: "Mochi", intro: "x", eyebrow: "halo" }).coupons,
  HERO_DEFAULTS.coupons,
  "words saved before these lines existed still work"
);
// The only change is the coupon line: it is saved, and the header is untouched.
{
  const c = cleanHeroForSave(own({ coupons: " Guna   je " }));
  assert.ok(c.ok && c.value);
  assert.equal(c.value.coupons, "Guna je");
  assert.equal(c.value.heading, HERO_DEFAULTS.heading);
  assert.equal(heroPageTitle(c.value), "Your Special Day");
}

// ── 1c. Whether a couple has made the page its own (the Start here card) ───
assert.equal(isPersonalised(HERO_DEFAULTS), false);
assert.equal(isPersonalised(own({ heading: "Hi, you." })), true);
assert.equal(isPersonalised(own({ coupons: "Guna je" })), true);

// ── 2. Saved words replace the built-in ones ───────────────────────────────
const saved = { eyebrow: "Year two", heading: "Happy anniversary, Mochi!", pink: "anniversary", intro: "Hi.", coupons: "Guna je.", bookDate: "Est. 2024" };
assert.deepEqual(resolveHeroCopy(saved), saved);
assert.equal(heroPageTitle(resolveHeroCopy(saved)), "Happy anniversary, Mochi - Your Special Day");

// ── 3. Cleared on purpose hides a line; missing or broken falls back ───────
assert.equal(resolveHeroCopy({ ...saved, eyebrow: "" }).eyebrow, "", "a cleared small line stays hidden");
assert.equal(resolveHeroCopy({ ...saved, intro: "" }).intro, "");
assert.equal(resolveHeroCopy({ ...saved, pink: "" }).pink, "", "no pink word is a valid choice");
assert.equal(resolveHeroCopy({ ...saved, heading: "  " }).heading, HERO_DEFAULTS.heading, "never an empty headline");
assert.equal(resolveHeroCopy({ heading: "Hello" }).eyebrow, HERO_DEFAULTS.eyebrow);
assert.equal(resolveHeroCopy({ heading: 42 }).heading, HERO_DEFAULTS.heading);
assert.deepEqual(resolveHeroCopy("nonsense"), HERO_DEFAULTS);
assert.deepEqual(resolveHeroCopy([1, 2]), HERO_DEFAULTS);

// ── 4. The pink words ──────────────────────────────────────────────────────
assert.deepEqual(kinds("Hello mochi", "Mochi"), ["plain:Hello ", "pink:mochi"], "capitals don't matter");
assert.deepEqual(kinds("Annabel and Ann", "Ann"), ["plain:Annabel and ", "pink:Ann"], "whole word first");
assert.deepEqual(kinds("生日快乐小美", "小美"), ["plain:生日快乐", "pink:小美"], "scripts without spaces");
assert.deepEqual(kinds("It’s Mochi's day", "mochi’s"), ["plain:It’s ", "pink:Mochi's", "plain: day"], "either apostrophe");
assert.deepEqual(kinds("What? (Yes)", "(yes)"), ["plain:What? ", "pink:(Yes)"], "symbols are not a pattern");
assert.deepEqual(kinds("Hello", ""), ["plain:Hello"]);
assert.deepEqual(kinds("Hello you", "Mochi"), ["plain:Hello you"]);
assert.equal(pinkIsMissing("Hello you", "Mochi"), true, "the admin is warned");
assert.equal(pinkIsMissing("Hello you", ""), false, "no pink word, no warning");
assert.equal(pinkIsMissing("Hello Mochi", "mochi"), false);

// ── 5. The rose full stop: only a single one at the very end ───────────────
assert.deepEqual(kinds("Hi.", ""), ["plain:Hi", "dot:."]);
assert.deepEqual(kinds("Hi...", ""), ["plain:Hi..."]);
assert.deepEqual(kinds("Hi!", ""), ["plain:Hi!"]);
assert.deepEqual(kinds("Hi Mochi.", "Mochi."), ["plain:Hi ", "pink:Mochi."], "never the full stop twice");

// Whatever is typed comes back as text, all of it, in order.
for (const [h, p] of [["<script>alert(1)</script>.", "script"], ["a *b* **c**.", "*b*"], ["İstanbul Mochi", "Mochi"]]) {
  assert.equal(splitHeading(h, p).map((x) => x.text).join(""), h);
}

// ── 6. Tidying before saving ───────────────────────────────────────────────
const cleaned = cleanHeroForSave(own({ heading: "  Hello\n  Mochi\u00a0! ", eyebrow: " " }));
assert.ok(cleaned.ok && cleaned.value);
assert.equal(cleaned.value.heading, "Hello Mochi !");
assert.equal(cleaned.value.eyebrow, "");
assert.equal(cleanHeroForSave(own({ heading: " \n " })).ok, false, "an empty headline can't be saved");
assert.deepEqual(cleanHeroForSave(own()), { ok: true, value: null }, "the original words are stored as 'nothing changed'");
const long = cleanHeroForSave(own({ heading: "x".repeat(500), intro: "y".repeat(5000) }));
assert.ok(long.ok && long.value && long.value.heading.length === 120 && long.value.intro.length === 300);

// ── 7. Browser tab and description ─────────────────────────────────────────
assert.equal(heroPageTitle(own({ heading: "Hello you" })), "Hello you - Your Special Day");
assert.ok(heroPageTitle(own({ heading: "word ".repeat(24).trim() })).length <= 80);
assert.equal(
  heroDescription(HERO_DEFAULTS),
  "Plan your day together and keep the stops, photos and coupons in one place.",
  "nothing saved: the same description as the rest of the site"
);
assert.equal(heroDescription(own({ intro: "Come in." })), "Come in.");
assert.equal(heroDescription(own({ heading: "Hello", intro: "" })), "Hello");

// ── 8. Remembered per account, so the old words never flash first ──────────
const box = new Map<string, string>();
const storage = {
  getItem: (k: string) => box.get(k) ?? null,
  setItem: (k: string, v: string) => void box.set(k, v),
};
assert.equal(readCachedHero(storage, "ann"), null, "first ever visit: unknown, so the page waits");
writeCachedHero(storage, "ann", saved);
assert.deepEqual(readCachedHero(storage, "ann"), saved);
assert.equal(readCachedHero(storage, "bob"), null, "another account on this device never sees Ann's words");
writeCachedHero(storage, "bob", { ...saved, heading: "Bob's page" });
assert.deepEqual(readCachedHero(storage, "ann"), saved, "and can't change them");
writeCachedHero(storage, "ann", null);
assert.deepEqual(readCachedHero(storage, "ann"), HERO_DEFAULTS, "going back to the original words clears the old ones");
box.set([...box.keys()][0], "{broken");
assert.equal(readCachedHero(storage, "ann"), null);
const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };
assert.equal(readCachedHero(blocked, "ann"), null);
writeCachedHero(blocked, "ann", saved); // must not throw

// ── 9. Reading and saving through Supabase ─────────────────────────────────
type Reply = { data: unknown; error: { code?: string; message?: string } | null };
const fakeDb = (reply: Reply | "hang" | "throw") => {
  const calls: { method: string; args: unknown[] }[] = [];
  const chain: Record<string, unknown> = {
    then: (ok: (r: Reply) => void, bad: (e: unknown) => void) =>
      reply === "hang" ? undefined : reply === "throw" ? bad(new Error("offline")) : ok(reply),
  };
  for (const method of ["from", "rpc", "select", "upsert"]) {
    chain[method] = (...args: unknown[]) => (calls.push({ method, args }), chain);
  }
  return { db: chain as never, calls };
};

// The server decides whose words these are; the app never names a couple.
const reading = fakeDb({ data: saved, error: null });
assert.deepEqual(await loadHeroCopy(reading.db), { ok: true, saved });
assert.deepEqual(reading.calls, [{ method: "rpc", args: ["my_hero_copy"] }]);
assert.deepEqual(await loadHeroCopy(fakeDb({ data: null, error: null }).db), { ok: true, saved: null }, "this couple hasn't written any");
assert.deepEqual(await loadHeroCopy(fakeDb({ data: null, error: { code: "PGRST202" } }).db), { ok: false, reason: "not-set-up" }, "live before the database change");
assert.deepEqual(await loadHeroCopy(fakeDb("throw").db), { ok: false, reason: "failed" });
assert.deepEqual(await loadHeroCopy(fakeDb("hang").db, 20), { ok: false, reason: "failed" }, "a stuck request gives up");
assert.deepEqual(await loadHeroCopy(null), { ok: false, reason: "failed" });

const good = fakeDb({ data: [{ owner_id: "ann" }], error: null });
assert.deepEqual(await saveHeroCopy(good.db, "ann", saved), { ok: true });
assert.deepEqual(good.calls[0], { method: "from", args: ["couple_hero_copy"] }, "never the whole-site settings");
const [sent, how] = good.calls.find((c) => c.method === "upsert")!.args as [Record<string, unknown>, object];
assert.deepEqual(Object.keys(sent).sort(), ["content", "owner_id", "updated_at"]);
assert.equal(sent.owner_id, "ann");
assert.deepEqual(how, { onConflict: "owner_id" });

assert.deepEqual(await saveHeroCopy(fakeDb({ data: [], error: null }).db, "ann", saved), { ok: false, reason: "not-allowed" }, "refused with no error is still a refusal");
assert.deepEqual(await saveHeroCopy(fakeDb({ data: null, error: { code: "42501" } }).db, "ann", saved), { ok: false, reason: "not-allowed" }, "the partner who joined can read, not write");
assert.deepEqual(await saveHeroCopy(fakeDb({ data: null, error: { code: "PGRST205" } }).db, "ann", saved), { ok: false, reason: "not-set-up" });
assert.deepEqual(await saveHeroCopy(fakeDb("throw").db, "ann", saved), { ok: false, reason: "failed" });
assert.deepEqual(await saveHeroCopy(fakeDb("hang").db, "ann", saved, 20), { ok: false, reason: "failed" });

const nobody = fakeDb({ data: [{}], error: null });
assert.deepEqual(await saveHeroCopy(nobody.db, null, saved), { ok: false, reason: "signed-out" });
assert.equal(nobody.calls.length, 0);

console.log("heroCopy.check.ts: all assertions passed");
