/**
 * Test cases for the gifts sent with a diary page. Written BEFORE the code.
 *
 *   node src/utils/gifts.check.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GIFTS, coinsShort, giftByKey, giftRefusal, giftShelf, giftsByEntry, pageCoins, rowToGift } from "./gifts.ts";
import { BOX_ART, GIFT_ART, PARCEL_ART } from "./giftArt.ts";
import { DEFAULT_REWARDS, PAYABLE_KINDS, REWARD_KEYS, REWARD_LABELS } from "./coinRewardKeys.ts";

const sql = readFileSync(new URL("../../sql/diary-gifts/2027-01-02-diary-gifts.sql", import.meta.url), "utf8");
const row = { id: "g1", entry_id: "e1", gift: "rose", price: 8, sent_at: "2027-01-02T10:00:00Z", opened_at: null, mine: true };

const cases: Array<[string, () => void]> = [
  ["the eight gifts, cheapest first", () => {
    assert.deepEqual(GIFTS.map((g) => `${g.name} ${g.price}`), [
      "Daisy 4", "Heart balloon 6", "Rose 8", "Slice of cake 12", "Box of chocolates 15", "Teddy bear 25", "Bouquet 30", "Snow globe 40",
    ]);
  }],
  ["the database charges the same prices", () => {
    const prices = Object.fromEntries([...sql.matchAll(/when '([a-z-]+)' then (\d+)/g)].map((m) => [m[1], Number(m[2])]));
    assert.deepEqual(prices, Object.fromEntries(GIFTS.map((g) => [g.key, g.price])));
  }],
  ["every gift has one picture, and every picture is a gift", () => {
    assert.deepEqual(Object.keys(GIFT_ART).sort(), GIFTS.map((g) => g.key).sort());
  }],
  ["the pictures are plain drawings: no scripts, no addresses, no ids to clash", () => {
    for (const art of [PARCEL_ART, BOX_ART, ...Object.values(GIFT_ART).map((a) => a.drawing)]) {
      assert.match(art, /^<(path|g|circle|ellipse|rect)/);
      assert.doesNotMatch(art, /<script|href|url\(|\bid=|on\w+=/i);
    }
  }],
  ["a gift the app doesn't know is null, not a crash", () => {
    assert.equal(giftByKey("yacht"), null);
    assert.equal(giftByKey(null), null);
    assert.equal(giftByKey("rose")?.name, "Rose");
  }],
  ["coins still needed", () => {
    assert.equal(coinsShort(28, 40), 12);
    assert.equal(coinsShort(40, 40), 0);
    assert.equal(coinsShort(99, 40), 0);
  }],
  ["a row from the database, and a wrapped one", () => {
    assert.deepEqual(rowToGift(row), { id: "g1", entryId: "e1", gift: "rose", price: 8, sentAt: "2027-01-02T10:00:00Z", openedAt: null, mine: true });
    const wrapped = rowToGift({ ...row, gift: null, price: null, mine: false });
    assert.equal(wrapped.gift, null);
    assert.equal(wrapped.openedAt, null);
  }],
  ["gifts are found by their page, and one that lost its page isn't", () => {
    const map = giftsByEntry([rowToGift(row), rowToGift({ ...row, id: "g2", entry_id: null })]);
    assert.equal(map.size, 1);
    assert.equal(map.get("e1")?.id, "g1");
  }],
  ["the shelf: theirs and yours apart, newest first", () => {
    const list = [
      rowToGift({ ...row, id: "old", mine: false, sent_at: "2026-12-01T00:00:00Z" }),
      rowToGift({ ...row, id: "mine" }),
      rowToGift({ ...row, id: "new", mine: false, sent_at: "2027-01-01T00:00:00Z" }),
    ];
    assert.deepEqual(giftShelf(list, "received").map((g) => g.id), ["new", "old"]);
    assert.deepEqual(giftShelf(list, "given").map((g) => g.id), ["mine"]);
  }],
  ["every refusal says what to do, and none blames the reader", () => {
    for (const why of ["short", "price", "no_partner", "failed"] as const) assert.ok(giftRefusal(why).length > 20, why);
    assert.match(giftRefusal("failed"), /never pays twice/);
    assert.match(giftRefusal("price"), /price/i);
  }],
  ["coins for the day's page: what's left over once the gift is paid for", () => {
    assert.equal(pageCoins(50, 53, 0), 3);
    assert.equal(pageCoins(50, 45, 8), 3);
    assert.equal(pageCoins(50, 42, 8), 0);
    assert.equal(pageCoins(null, 42, 8), 0);
    assert.equal(pageCoins(50, null, 0), 0);
    assert.equal(pageCoins(50, 10, 0), 0);
  }],
  ["the couple can set what a page pays; 3 to start, and award_coins doesn't pay it", () => {
    assert.ok(REWARD_KEYS.includes("page"));
    assert.ok(!(PAYABLE_KINDS as string[]).includes("page"));
    assert.equal(DEFAULT_REWARDS.page, 3);
    assert.match(sql, /'page', 3 from public\.coin_rewards/);
    assert.match(REWARD_LABELS.page.blurb, /once a day/);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log(`pass  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${(e as Error).message.split("\n").slice(0, 6).join("\n      ")}`); }
}
console.log(`${cases.length - failed}/${cases.length} gift checks passed`);
if (failed) process.exit(1);
