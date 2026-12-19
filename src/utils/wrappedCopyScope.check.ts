/**
 * Self-check for per-couple Wrapped text (critical issue #2). No test framework:
 *   node src/utils/wrappedCopyScope.check.ts
 * Node strips the TypeScript types natively.
 *
 * Fails until src/utils/wrappedCopyScope.ts exists. Plan:
 * docs/per-couple-wrapped-text.md
 */
import assert from "node:assert/strict";
import {
  wrappedCopyRowId,
  wrappedCopyCacheKey,
  wrappedCopyRow,
  canEditWrappedCopy,
  pickWrappedCopy,
} from "./wrappedCopyScope.ts";

const A = "user-a"; // setter (couples.owner_id)
const B = "user-b"; // receiver (couples.partner_id)
const C = "user-c"; // stranger, solo
const COUPLE = "couple-1";

const linkedA = { coupleId: COUPLE, userId: A } as const;
const linkedB = { coupleId: COUPLE, userId: B } as const;
const soloC = { coupleId: null, userId: C } as const;

// 1-3. Row id: one row per couple, one per solo account.
assert.equal(wrappedCopyRowId(linkedA), "couple:couple-1");
assert.equal(wrappedCopyRowId(linkedB), "couple:couple-1"); // both partners share it
assert.equal(wrappedCopyRowId(soloC), "user:user-c");

// 4-6. Device cache key follows the scope, so a shared phone never mixes them.
assert.equal(wrappedCopyCacheKey(linkedA), "template:couple:couple-1");
assert.equal(wrappedCopyCacheKey(soloC), "template:user:user-c");
assert.notEqual(wrappedCopyCacheKey(linkedA), wrappedCopyCacheKey(soloC));

// 7-11. The row written on save matches the RLS shape exactly.
const now = 1_766_160_000_000;
const content = { intro: { eyebrow: "Our day" } };
assert.deepEqual(wrappedCopyRow(linkedA, content, now), {
  id: "couple:couple-1",
  user_id: A,
  couple_id: COUPLE,
  content,
  updated_at: new Date(now).toISOString(),
});
const soloRow = wrappedCopyRow(soloC, content, now);
assert.equal(soloRow.id, "user:user-c");
assert.equal(soloRow.user_id, C);
assert.equal(soloRow.couple_id, null);
assert.equal(soloRow.updated_at, new Date(now).toISOString());

// 12-16. Only the setter edits a couple's text; solo accounts edit their own.
assert.equal(canEditWrappedCopy(linkedA, A), true);
assert.equal(canEditWrappedCopy(linkedB, A), false); // receiver: read-only
assert.equal(canEditWrappedCopy(soloC, null), true);
assert.equal(canEditWrappedCopy(linkedA, null), false); // owner unknown: fail closed
assert.equal(canEditWrappedCopy(null, A), false); // signed out

// 17-24. Which text to show. Order: own row, then own device cache if newer,
// then the old global text as a starter, then null (built-in defaults).
const mine = { content: { v: "mine" }, updatedAt: 200 };
const cacheOlder = { content: { v: "cache" }, updatedAt: 100 };
const cacheNewer = { content: { v: "cache" }, updatedAt: 300 };
const starter = { content: { v: "global" }, updatedAt: 50 };

assert.deepEqual(pickWrappedCopy({ mine, cache: cacheOlder, starter }), mine.content);
assert.deepEqual(pickWrappedCopy({ mine, cache: cacheNewer, starter }), cacheNewer.content);
assert.deepEqual(pickWrappedCopy({ mine: null, cache: cacheOlder, starter }), cacheOlder.content);
assert.deepEqual(pickWrappedCopy({ mine: null, cache: null, starter }), starter.content);
assert.equal(pickWrappedCopy({ mine: null, cache: null, starter: null }), null);
// The global text is only a starter: it never beats the couple's own text,
// even when someone edited the global row more recently.
assert.deepEqual(
  pickWrappedCopy({ mine, cache: null, starter: { content: { v: "global" }, updatedAt: 999 } }),
  mine.content,
);
assert.deepEqual(
  pickWrappedCopy({ mine: null, cache: cacheOlder, starter: { content: { v: "global" }, updatedAt: 999 } }),
  cacheOlder.content,
);
// Equal timestamps: the server row wins over the device cache.
assert.deepEqual(
  pickWrappedCopy({ mine, cache: { content: { v: "cache" }, updatedAt: 200 }, starter }),
  mine.content,
);

console.log("wrappedCopyScope.check.ts: all assertions passed");
