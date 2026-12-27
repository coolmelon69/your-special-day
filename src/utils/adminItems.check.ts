/**
 * Test cases for what each admin row offers. Written BEFORE the code.
 *
 *   node src/utils/adminItems.check.ts
 *
 * Goal: a row shows one line and one "..." menu, and that menu holds every
 * action the old row had, no more and no less.
 */
import assert from "node:assert/strict";
import { moveBy, rowActions, sameDraft } from "./adminItems.ts";

const ids = (kind: Parameters<typeof rowActions>[0], state: Parameters<typeof rowActions>[1]) =>
  rowActions(kind, state).map((a) => a.id);
const middle = { index: 1, count: 3 };

// --- Stops and coupons -----------------------------------------------------
for (const kind of ["stop", "coupon"] as const) {
  // Custom: edit, hide, copy, reset and delete were buttons on the row; moving
  // was drag only, so up/down is the new way to do it without dragging.
  assert.deepEqual(ids(kind, { ...middle, custom: true, hidden: false }), ["edit", "hide", "copy", "up", "down", "reset", "delete"]);
  // Built in: never had edit or delete.
  assert.deepEqual(ids(kind, { ...middle, custom: false, hidden: false }), ["open", "hide", "copy", "up", "down", "reset"]);
  // Hidden offers to show it again instead.
  const hidden = ids(kind, { ...middle, custom: true, hidden: true });
  assert.ok(hidden.includes("show") && !hidden.includes("hide"));
}

// --- Extra Wrapped slides --------------------------------------------------
assert.deepEqual(ids("slide", { ...middle, custom: true, hidden: false }), ["edit", "up", "down", "delete"]);

// --- Gifts -----------------------------------------------------------------
assert.deepEqual(ids("gift", { index: 0, count: 1, claimed: false }), ["open", "print", "copyCode", "delete"]);
// An opened gift is in her book: the server refuses the delete, so the menu never offers it.
assert.deepEqual(ids("gift", { index: 0, count: 1, claimed: true }), ["open", "print", "copyCode"]);

// --- Shop items ------------------------------------------------------------
// The shelf sorts itself by price and its items are built in: no moving, no deleting.
assert.deepEqual(ids("item", { ...middle, hidden: false }), ["edit", "hide"]);
assert.deepEqual(ids("item", { ...middle, hidden: true }), ["edit", "show"]);

// --- The ends of a list can't move further ---------------------------------
const off = (index: number, count: number) =>
  rowActions("stop", { index, count, custom: true, hidden: false }).filter((a) => a.disabled).map((a) => a.id);
assert.deepEqual(off(0, 3), ["up"]);
assert.deepEqual(off(2, 3), ["down"]);
assert.deepEqual(off(1, 3), []);
assert.deepEqual(off(0, 1), ["up", "down"]);

// --- Only delete is red, and it is always last ------------------------------
for (const kind of ["stop", "coupon", "slide", "gift"] as const) {
  const actions = rowActions(kind, { ...middle, custom: true, hidden: false, claimed: false });
  assert.deepEqual(actions.filter((a) => a.danger).map((a) => a.id), ["delete"], kind);
  assert.equal(actions[actions.length - 1].id, "delete", kind);
}

// --- Moving ----------------------------------------------------------------
assert.deepEqual(moveBy(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
assert.deepEqual(moveBy(["a", "b", "c"], "b", 1), ["a", "c", "b"]);
assert.deepEqual(moveBy(["a", "b", "c"], "a", -1), ["a", "b", "c"]); // already first
assert.deepEqual(moveBy(["a", "b", "c"], "c", 1), ["a", "b", "c"]); // already last
assert.deepEqual(moveBy(["a", "b"], "zzz", 1), ["a", "b"]); // gone meanwhile
const original = ["a", "b"];
moveBy(original, "a", 1);
assert.deepEqual(original, ["a", "b"], "never changes the list it was given");

// --- "Not saved yet" only when something really changed ---------------------
assert.equal(sameDraft({ a: "1", b: false }, { a: "1", b: false }), true);
assert.equal(sameDraft({ a: "1", b: false }, { b: false, a: "1" }), true); // key order doesn't matter
assert.equal(sameDraft({ a: "1" }, { a: "2" }), false);
assert.equal(sameDraft({ a: "" }, {}), false);

console.log("adminItems.check: all assertions passed");
