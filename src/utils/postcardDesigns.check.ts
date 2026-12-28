/**
 * Test cases for the diary's postcard designs. Written BEFORE the code.
 *
 *   node src/utils/postcardDesigns.check.ts
 *
 * The promise that matters most: every entry written before this feature, and
 * every entry whose card can't be found, still shows as the plain page.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  PLAIN, PRESETS, cardDate, cardNames, cardPhotos, cleanLayout, designFromRow, designProblem,
  designToSave, findDesign, lineSize, pickerDesigns, saveProblem,
} from "./postcardDesigns.ts";
import { POSTCARD_ART } from "./postcardArt.ts";
import type { PostcardDesignRow } from "../types/postcard.ts";

const ID = "3f0c8a52-5a53-4d0f-9a39-0f4c5f1f7b11";
const row = (over: Partial<PostcardDesignRow> = {}): PostcardDesignRow => ({
  id: ID, created_by: "me", name: "Kopi dulu", shared: false, width: 900, height: 600,
  front_path: "me/x/front.jpg", back_path: "me/x/back.jpg",
  layout: { boxes: { message: [5, 15, 55, 70], to: [65, 45, 28, 20] }, cover: { message: "rgb(250,245,230)" }, font: "serif", ink: "#1f5d4e" },
  created_at: "2026-12-27T00:00:00Z", retired_at: null, ...over,
});
const URLS = { front: "https://signed/front", back: "https://signed/back" };
const mine = designFromRow(row(), "me", URLS)!;

const cases: Array<[string, () => void]> = [
  // --- old entries, and anything that can't be resolved
  ["an entry with no design is a plain page", () => {
    assert.equal(findDesign(null, []), null);
    assert.equal(findDesign(undefined, []), null);
    assert.equal(findDesign(PLAIN, []), null);
  }],
  ["an entry whose design is gone falls back to the plain page", () => {
    assert.equal(findDesign(ID, []), null);
    assert.equal(findDesign("a-preset-we-dropped", [mine]), null);
  }],
  ["a design whose picture won't load falls back to the plain page", () => {
    assert.equal(designFromRow(row(), "me", { front: null, back: null }), null);
    assert.equal(designFromRow(row(), "me", { front: URLS.front, back: null }), null);
  }],

  // --- presets
  ["the five designs from the mockup are there", () =>
    assert.deepEqual(PRESETS.map((d) => d.name), ["Seaside", "Air mail", "Bunga raya", "Night drive", "Your photo"])],
  ["every preset has art for both sides, room to write, and fits the database's key rule", () => {
    for (const d of PRESETS) {
      assert.match(d.key, /^[a-z0-9-]{1,40}$/);
      assert.ok(POSTCARD_ART[d.front.art!]?.startsWith("<svg"), `${d.key} front`);
      assert.ok(POSTCARD_ART[d.back.art!]?.startsWith("<svg"), `${d.key} back`);
      assert.ok(d.back.boxes.message, `${d.key} has nowhere to write`);
      for (const side of [d.front, d.back]) for (const [k, b] of Object.entries(side.boxes))
        assert.ok(b[0] >= 0 && b[1] >= 0 && b[0] + b[2] <= 100 && b[1] + b[3] <= 100, `${d.key} ${k} hangs off the card`);
    }
    assert.equal(new Set(PRESETS.map((d) => d.key)).size, PRESETS.length);
  }],
  ["the art runs no script and loads nothing from outside", () => {
    for (const svg of Object.values(POSTCARD_ART)) {
      assert.doesNotMatch(svg, /<script|onload|href=|url\(|foreignObject/i);
      assert.doesNotMatch(svg.replace("http://www.w3.org/2000/svg", ""), /https?:/);
    }
  }],
  ["a preset is found by its key", () => assert.equal(findDesign("seaside", [])?.name, "Seaside")],

  // --- saving
  ["a plain page saves as nothing, so it looks like every old row", () => {
    assert.equal(designToSave(PLAIN), null);
    assert.equal(designToSave(null), null);
  }],
  ["a key the database would refuse is never sent", () => assert.equal(designToSave("<img>"), null)],
  ["a real key goes through", () => { assert.equal(designToSave("airmail"), "airmail"); assert.equal(designToSave(ID), ID); }],

  // --- the picker
  ["your own cards come first, then the presets", () => {
    const keys = pickerDesigns([mine], []).map((d) => d.key);
    assert.equal(keys[0], ID); assert.equal(keys.length, PRESETS.length + 1);
  }],
  ["a design you switched off is not offered", () => {
    assert.ok(!pickerDesigns([mine], ["seaside", ID]).some((d) => d.key === "seaside" || d.key === ID));
  }],
  ["a retired design is not offered but still shows on its entries", () => {
    const old = designFromRow(row({ retired_at: "2026-12-28T00:00:00Z" }), "me", URLS)!;
    assert.ok(!pickerDesigns([old], []).some((d) => d.key === ID));
    assert.equal(findDesign(ID, [old])?.name, "Kopi dulu");
  }],
  ["rewriting an entry still offers the card it came in, even switched off", () =>
    assert.ok(pickerDesigns([], ["seaside"], "seaside").some((d) => d.key === "seaside"))],

  // --- photo designs
  ["a photo design keeps its boxes, cover, lettering and ink", () => {
    assert.equal(mine.back.image, URLS.back); assert.equal(mine.front.image, URLS.front);
    assert.deepEqual(mine.back.boxes.message, [5, 15, 55, 70]);
    assert.equal(mine.back.cover?.message, "rgb(250,245,230)");
    assert.equal(mine.font, "serif"); assert.equal(mine.ink, "#1f5d4e"); assert.equal(mine.mine, true);
  }],
  ["your partner's card is not yours to retire", () => assert.equal(designFromRow(row(), "someone", URLS)!.mine, false)],
  ["with only the picture side, a plain writing side fills in", () => {
    const d = designFromRow(row({ back_path: null, layout: {} }), "me", { front: URLS.front, back: null })!;
    assert.equal(d.back.image, undefined); assert.ok(d.back.boxes.message);
  }],
  ["with only the writing side, the front shows your photo or the title", () => {
    const d = designFromRow(row({ front_path: null }), "me", { front: null, back: URLS.back })!;
    assert.ok(d.front.boxes.photo && d.front.boxes.title); assert.equal(designProblem(d, 0), null);
  }],
  ["a broken layout can't push words off the card or slip in styles", () => {
    const l = cleanLayout({ boxes: { message: [90, -20, 500, "x"], to: [90, 95, 50, 50], evil: [1, 1, 1, 1] }, cover: { to: "url(https://x)" }, font: "comic", ink: "red;background:url(x)" });
    assert.ok(l.boxes.message, "there is always somewhere to write");
    const [x, y, w, h] = l.boxes.to!;
    assert.ok(x + w <= 100 && y + h <= 100 && w >= 5 && h >= 3);
    assert.ok(!("evil" in l.boxes)); assert.deepEqual(l.cover, {}); assert.equal(l.font, "hand"); assert.match(l.ink, /^#[0-9a-f]{6}$/);
  }],
  ["junk instead of a layout still gives a usable card", () => {
    for (const junk of [null, undefined, 4, "x", [], { boxes: 3 }]) assert.ok(cleanLayout(junk).boxes.message);
  }],

  // --- photos
  ["a card with a photo spot takes the first photo, the rest go below", () => {
    const d = findDesign("your-photo", [])!;
    assert.deepEqual(cardPhotos(d, ["a", "b", "c"]), { onCard: "a", below: ["b", "c"] });
  }],
  ["a card without one leaves every photo below", () =>
    assert.deepEqual(cardPhotos(findDesign("seaside", []), ["a", "b"]), { onCard: null, below: ["a", "b"] })],
  ["'Your photo' can't be sent without a photo", () => {
    assert.match(designProblem(findDesign("your-photo", []), 0) ?? "", /photo/);
    assert.equal(designProblem(findDesign("your-photo", []), 1), null);
    assert.equal(designProblem(findDesign("seaside", []), 0), null);
    assert.equal(designProblem(null, 0), null);
  }],

  // --- words on the card
  ["the card is addressed from the writer to the other one", () => {
    const names = { me: "Aina", you: "Danish" };
    assert.deepEqual(cardNames("me", names), { to: "Danish", from: "Aina" });
    assert.deepEqual(cardNames("you", names), { to: "Aina", from: "Danish" });
  }],
  ["without names it still reads properly", () => {
    assert.deepEqual(cardNames("me", {}), { to: "you", from: "me" });
    assert.deepEqual(cardNames("me", { me: "Aina" }), { to: "you", from: "Aina" });
  }],
  ["the card's date is the day it's about, whatever the time zone", () => {
    assert.equal(cardDate("2026-12-27"), "27 Dec 2026"); assert.equal(cardDate("nonsense"), "nonsense");
  }],
  ["a long name gets smaller lettering and never fills more than its line", () => {
    const box: [number, number, number, number] = [65, 50, 29, 20];
    const short = lineSize(box, 1.5, 2, "From: Ali"), long = lineSize(box, 1.5, 2, "From: Muhammad Shahrizal");
    assert.ok(long < short); assert.ok(short <= (20 / 1.5) / 2); assert.ok(long >= 2.6);
  }],

  // --- adding one in admin
  ["a new card needs a side and a name", () => {
    assert.match(saveProblem("Kopi", false) ?? "", /photo/i); assert.match(saveProblem("  ", true) ?? "", /name/i);
    assert.match(saveProblem("x".repeat(25), true) ?? "", /24/); assert.equal(saveProblem("Kopi dulu", true), null);
  }],

  // --- the rest of the app
  ["the client's name limit and key rule match the database", () => {
    const f = "sql/diary-postcards/2026-12-27-diary-postcards.sql"; if (!existsSync(f)) return;
    const sql = readFileSync(f, "utf8"); assert.match(sql, /between 1 and 24/); assert.match(sql, /\[a-z0-9-\]\{1,40\}/);
  }],
  // Offering a card to every couple went on Dec 28: one couple's panel must not
  // change another's, and a site owner looks after the site lock only.
  ["a card made in admin is for that couple only", () => {
    const src = readFileSync("src/components/admin/postcards/PostcardsManager.tsx", "utf8");
    assert.doesNotMatch(src, /isSiteOwner|forEveryone|Every couple/);
    assert.doesNotMatch(readFileSync("src/utils/postcards.ts", "utf8"), /shared: input\.shared/);
  }],
  ["the diary reads and writes the design", () => {
    const src = readFileSync("src/utils/diary.ts", "utf8");
    assert.match(src, /design: row\.design \?\? null/); assert.match(src, /designToSave/);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n").slice(0, 4).join(" ")); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
