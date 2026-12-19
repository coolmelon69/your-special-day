/**
 * Test cases for "Duplicate" on stamps and coupons in the admin panel.
 * Written BEFORE the feature.
 *
 *   node src/utils/duplicateAdminItems.check.ts
 *
 * Plan
 * - Each stamp row and coupon row in the admin panel gets a Copy button,
 *   next to Edit. It works on default and custom items alike.
 * - Pressing it opens the usual Add form, already filled in from the original,
 *   with the title marked "(copy)". Nothing is saved until Save is pressed,
 *   so a stray tap creates nothing.
 * - Saving makes a brand new custom stamp or coupon (new id). It lands right
 *   under the original in the list order, and is visible (not hidden).
 * - What is NOT copied: id, created/updated times, collected/used state,
 *   photos, check-in time, coupon redemptions. The copy starts fresh.
 * - Stamp progress and XP are keyed by `${time}-${title}`, so the copy's title
 *   is made unique among all stamps; otherwise the copy would share the
 *   original's collected state. The original's XP override is carried over.
 * - No database change: copies use the existing custom stamps/coupons tables.
 *
 * `duplicateAdminItems.ts` does not exist yet, so this file fails until it is
 * built. Like datePlans.ts, the module must stay client-free so it runs under
 * plain `node` with no Supabase or Vite.
 */
import assert from "node:assert/strict";
import {
  copyTitle,
  duplicateStampDraft,
  duplicateCouponDraft,
  insertAfter,
  carryStampXp,
} from "./duplicateAdminItems.ts";

let passed = 0;
const test = (label: string, fn: () => void) => {
  try {
    fn();
    passed++;
  } catch (error) {
    console.error(`FAIL: ${label}`);
    throw error;
  }
};

const keyOf = (s: { time: string; title: string }) => `${s.time}-${s.title}`;

// A default itinerary stop, carrying runtime state that must not be copied.
const defaultStop = {
  time: "9:00 AM",
  title: "Coffee Date",
  description: "Start the day with coffee",
  sprite: "coffee",
  isActive: true,
  isPast: true,
  checkedAt: "2026-12-01T01:00:00Z",
  imageUrl: "https://example.test/photo.jpg",
  photos: [{ id: "p1" }],
  location: { latitude: 3.1, longitude: 101.6, radius: 100 },
};

const customStamp = {
  id: "stamp-1",
  time: "7:00 PM",
  title: "Rooftop Dinner",
  description: "Dinner with a view",
  sprite: "food",
  isActive: true,
  isPast: false,
  is_secret: true,
  hidden: true,
  createdAt: 1,
  updatedAt: 2,
};

const defaultCoupon = {
  id: 2,
  title: "Dinner Choice",
  description: "Pick any restaurant, my treat!",
  emoji: "🍽️",
  color: "from-amber-400 to-orange-500",
  requiredStamps: 2,
  category: "romantic",
};

const customCoupon = {
  id: "coupon-1",
  title: "Breakfast in Bed",
  description: "Pancakes, delivered",
  emoji: "🥞",
  color: "from-yellow-400 to-amber-500",
  requiredStamps: 3,
  category: "special",
  priceCoins: 50,
  hidden: true,
  createdAt: 1,
  updatedAt: 2,
};

// ---------- copyTitle ----------

test("copyTitle: first copy adds (copy)", () => {
  assert.equal(copyTitle("Movie Pick", ["Movie Pick"]), "Movie Pick (copy)");
});

test("copyTitle: second copy counts up instead of stacking", () => {
  assert.equal(copyTitle("Movie Pick", ["Movie Pick", "Movie Pick (copy)"]), "Movie Pick (copy 2)");
});

test("copyTitle: copying a copy does not give (copy) (copy)", () => {
  assert.equal(copyTitle("Movie Pick (copy)", ["Movie Pick", "Movie Pick (copy)"]), "Movie Pick (copy 2)");
});

test("copyTitle: skips numbers already taken", () => {
  const taken = ["A", "A (copy)", "A (copy 2)", "A (copy 3)"];
  assert.equal(copyTitle("A", taken), "A (copy 4)");
});

test("copyTitle: trims spaces around the title", () => {
  assert.equal(copyTitle("  Picnic  ", ["Picnic"]), "Picnic (copy)");
});

// ---------- duplicateStampDraft ----------

test("stamp: copies the content of a default stop", () => {
  const draft = duplicateStampDraft(defaultStop, [defaultStop]);
  assert.equal(draft.time, "9:00 AM");
  assert.equal(draft.title, "Coffee Date (copy)");
  assert.equal(draft.description, "Start the day with coffee");
  assert.equal(draft.sprite, "coffee");
  assert.deepEqual(draft.location, { latitude: 3.1, longitude: 101.6, radius: 100 });
});

test("stamp: copy starts uncollected", () => {
  const draft = duplicateStampDraft(defaultStop, [defaultStop]);
  assert.equal(draft.isActive, false);
  assert.equal(draft.isPast, false);
});

test("stamp: runtime and identity fields are not copied", () => {
  const draft = duplicateStampDraft(customStamp, [customStamp]) as Record<string, unknown>;
  for (const field of ["id", "createdAt", "updatedAt", "checkedAt", "imageUrl", "photos"]) {
    assert.equal(field in draft, false, `${field} should not be on the draft`);
  }
  const fromDefault = duplicateStampDraft(defaultStop, [defaultStop]) as Record<string, unknown>;
  for (const field of ["checkedAt", "imageUrl", "photos"]) {
    assert.equal(field in fromDefault, false, `${field} should not be on the draft`);
  }
});

test("stamp: copy of a hidden stamp is visible", () => {
  const draft = duplicateStampDraft(customStamp, [customStamp]);
  assert.notEqual(draft.hidden, true);
});

test("stamp: secret flag is kept", () => {
  assert.equal(duplicateStampDraft(customStamp, [customStamp]).is_secret, true);
  assert.equal(duplicateStampDraft(defaultStop, [defaultStop]).is_secret, false);
});

test("stamp: location is a fresh object, so editing the copy leaves the original alone", () => {
  const draft = duplicateStampDraft(defaultStop, [defaultStop]);
  assert.notEqual(draft.location, defaultStop.location);
  draft.location!.radius = 999;
  assert.equal(defaultStop.location.radius, 100);
});

test("stamp: no location stays no location", () => {
  const draft = duplicateStampDraft(customStamp, [customStamp]);
  assert.equal(draft.location, undefined);
});

test("stamp: progress key never clashes with an existing stamp", () => {
  const existing = [
    defaultStop,
    { time: "9:00 AM", title: "Coffee Date (copy)" },
  ];
  const draft = duplicateStampDraft(defaultStop, existing);
  assert.equal(draft.title, "Coffee Date (copy 2)");
  assert.equal(existing.map(keyOf).includes(keyOf(draft)), false);
});

test("stamp: same title at another time does not block (copy)", () => {
  const existing = [defaultStop, { time: "5:00 PM", title: "Coffee Date (copy)" }];
  const draft = duplicateStampDraft(defaultStop, existing);
  assert.equal(draft.title, "Coffee Date (copy)");
});

test("stamp: source is not changed", () => {
  const before = JSON.stringify(customStamp);
  duplicateStampDraft(customStamp, [customStamp]);
  assert.equal(JSON.stringify(customStamp), before);
});

// ---------- duplicateCouponDraft ----------

test("coupon: copies a default coupon into a custom draft", () => {
  const draft = duplicateCouponDraft(defaultCoupon, [defaultCoupon]);
  assert.equal(draft.title, "Dinner Choice (copy)");
  assert.equal(draft.description, defaultCoupon.description);
  assert.equal(draft.emoji, "🍽️");
  assert.equal(draft.color, "from-amber-400 to-orange-500");
  assert.equal(draft.requiredStamps, 2);
  assert.equal(draft.category, "romantic");
  assert.equal(draft.priceCoins, undefined);
});

test("coupon: copies the coin price of a custom coupon", () => {
  const draft = duplicateCouponDraft(customCoupon, [customCoupon]);
  assert.equal(draft.priceCoins, 50);
  assert.equal(draft.requiredStamps, 3);
  assert.equal(draft.category, "special");
});

test("coupon: identity fields are not copied, so redemptions don't carry over", () => {
  for (const source of [defaultCoupon, customCoupon]) {
    const draft = duplicateCouponDraft(source, [source]) as Record<string, unknown>;
    for (const field of ["id", "createdAt", "updatedAt"]) {
      assert.equal(field in draft, false, `${field} should not be on the draft`);
    }
  }
});

test("coupon: copy of a hidden coupon is visible", () => {
  assert.notEqual(duplicateCouponDraft(customCoupon, [customCoupon]).hidden, true);
});

test("coupon: title is unique among all coupons", () => {
  const existing = [customCoupon, { ...customCoupon, id: "coupon-2", title: "Breakfast in Bed (copy)" }];
  assert.equal(duplicateCouponDraft(customCoupon, existing).title, "Breakfast in Bed (copy 2)");
});

test("coupon: source is not changed", () => {
  const before = JSON.stringify(customCoupon);
  duplicateCouponDraft(customCoupon, [customCoupon]);
  assert.equal(JSON.stringify(customCoupon), before);
});

// ---------- insertAfter (list order) ----------

test("order: copy lands right under the original", () => {
  const order = ["default:1", "custom:a", "default:2"];
  assert.deepEqual(insertAfter(order, "custom:a", "custom:b"), ["default:1", "custom:a", "custom:b", "default:2"]);
});

test("order: copy of the last item goes at the end", () => {
  assert.deepEqual(insertAfter(["default:1", "default:2"], "default:2", "custom:b"), ["default:1", "default:2", "custom:b"]);
});

test("order: unknown original appends at the end", () => {
  assert.deepEqual(insertAfter(["default:1"], "custom:gone", "custom:b"), ["default:1", "custom:b"]);
});

test("order: works with stamp keys that contain colons and spaces", () => {
  const order = ["default:Coffee Date", "default:Lunch: Nasi Lemak"];
  assert.deepEqual(
    insertAfter(order, "default:Lunch: Nasi Lemak", "custom:x"),
    ["default:Coffee Date", "default:Lunch: Nasi Lemak", "custom:x"]
  );
});

test("order: the new key is never listed twice", () => {
  const order = ["custom:b", "default:1", "custom:a"];
  assert.deepEqual(insertAfter(order, "custom:a", "custom:b"), ["default:1", "custom:a", "custom:b"]);
});

test("order: input array is not changed", () => {
  const order = ["default:1", "custom:a"];
  insertAfter(order, "default:1", "custom:b");
  assert.deepEqual(order, ["default:1", "custom:a"]);
});

// ---------- carryStampXp ----------

test("xp: the original's XP override is carried to the copy", () => {
  const xp = { "9:00 AM-Coffee Date": 40 };
  assert.deepEqual(carryStampXp(xp, "9:00 AM-Coffee Date", "9:00 AM-Coffee Date (copy)"), {
    "9:00 AM-Coffee Date": 40,
    "9:00 AM-Coffee Date (copy)": 40,
  });
});

test("xp: zero XP is carried too", () => {
  const out = carryStampXp({ a: 0 }, "a", "b");
  assert.equal(out.b, 0);
});

test("xp: no override on the original means none on the copy", () => {
  assert.deepEqual(carryStampXp({ other: 10 }, "a", "b"), { other: 10 });
  assert.deepEqual(carryStampXp(undefined, "a", "b"), {});
});

test("xp: input map is not changed", () => {
  const xp = { a: 5 };
  carryStampXp(xp, "a", "b");
  assert.deepEqual(xp, { a: 5 });
});

console.log(`duplicateAdminItems: ${passed} passed`);
