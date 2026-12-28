/**
 * Test cases for weak signal mode. Written BEFORE the feature.
 *
 *   node src/utils/offlineQueue.check.ts
 *
 * On a date in a basement or a mall, collecting a stamp, taking a photo and
 * banking the drop and coins must still work. Each action is queued on the
 * phone and sent once the connection comes back. These cases pin down the
 * pure rules: what goes in the queue, how it is merged, the order it is sent
 * in, how failures are treated, and how a partner's newer change wins.
 * See docs/weak-signal-mode.md.
 *
 * `offlineQueue.ts` does not exist yet, so this file fails until it is built.
 * Like datePlans.ts, the module must stay client-free (no Supabase, no Vite,
 * no window) so it runs under plain `node`.
 */
import assert from "node:assert/strict";
import {
  emptyQueue,
  enqueue,
  parseQueue,
  serializeQueue,
  flushOrder,
  applyPendingStamps,
  keepUnsyncedPhotos,
  pendingPhotoIds,
  classifyFailure,
  nextRetryDelay,
  syncStatus,
  flushQueue,
  reconcileAfterFlush,
  removeStamps,
  removePhotos,
  retryPhotos,
  photoProblems,
  queueWaitingPhotos,
  PHOTO_MISSING,
  type QueueState,
  type QueuedOp,
  type Executors,
} from "./offlineQueue.ts";

let passed = 0;
const pending: Promise<void>[] = [];
const test = (label: string, fn: () => void | Promise<void>) => {
  const run = async () => {
    try {
      await fn();
      passed++;
    } catch (error) {
      console.error(`FAIL: ${label}`);
      throw error;
    }
  };
  pending.push(run());
};

const T0 = Date.UTC(2026, 11, 19, 12, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();

const stampOp = (stampKey: string, at: number, extra: Partial<QueuedOp> = {}): QueuedOp =>
  ({ id: `stamp:${stampKey}:${at}`, kind: "stamp", stampKey, checkedAt: iso(at), at, attempts: 0, ...extra }) as QueuedOp;
const photoOp = (photoId: string, stampKey: string, at: number): QueuedOp =>
  ({ id: `photo:${photoId}`, kind: "photo", photoId, checkpointId: stampKey, stampKey, at, attempts: 0 }) as QueuedOp;
const rewardOp = (reason: string, at: number): QueuedOp =>
  ({ id: `reward:${reason}`, kind: "reward", reason, at, attempts: 0 }) as QueuedOp;
const dropOp = (source: string, slug: string, at: number): QueuedOp =>
  ({ id: `drop:${source}`, kind: "drop", source, slug, rarity: "common", at, attempts: 0 }) as QueuedOp;

const queueOf = (...ops: QueuedOp[]): QueueState => ops.reduce((q, op) => enqueue(q, op), emptyQueue());

const stop = (title: string, time = "9:00 AM", isPast = false) => ({ time, title, isPast, isActive: false });
const keyOf = (s: { time: string; title: string }) => `${s.time}-${s.title}`;

// ---------------------------------------------------------------- enqueue

test("an empty queue has no ops", () => {
  assert.deepEqual(emptyQueue().ops, []);
});

test("enqueue keeps the action and does not change the old queue", () => {
  const before = emptyQueue();
  const after = enqueue(before, stampOp("9:00 AM-Cafe", T0));
  assert.equal(before.ops.length, 0);
  assert.equal(after.ops.length, 1);
  assert.equal(after.ops[0].kind, "stamp");
});

test("collecting the same stamp twice queues it once, earliest time kept", () => {
  const q = queueOf(stampOp("9:00 AM-Cafe", T0 + 5000), stampOp("9:00 AM-Cafe", T0));
  const stamps = q.ops.filter((o) => o.kind === "stamp");
  assert.equal(stamps.length, 1);
  assert.equal((stamps[0] as Extract<QueuedOp, { kind: "stamp" }>).checkedAt, iso(T0));
});

test("a later image url is merged into the queued stamp, not lost", () => {
  const q = queueOf(stampOp("9:00 AM-Cafe", T0), stampOp("9:00 AM-Cafe", T0 + 1000, { imageUrl: "https://x/p.jpg" } as Partial<QueuedOp>));
  const s = q.ops[0] as Extract<QueuedOp, { kind: "stamp" }>;
  assert.equal(s.imageUrl, "https://x/p.jpg");
  assert.equal(s.checkedAt, iso(T0));
});

test("different stamps (or the same stop in two plans) are queued separately", () => {
  const q = queueOf(stampOp("9:00 AM-Cafe", T0), stampOp("plan-b::9:00 AM-Cafe", T0), stampOp("1:00 PM-Park", T0));
  assert.equal(q.ops.length, 3);
});

test("a drop is never re-rolled: the first queued drop for a source wins", () => {
  const q = queueOf(dropOp("9:00 AM-Cafe", "potion", T0), dropOp("9:00 AM-Cafe", "master-ball", T0 + 1));
  assert.equal(q.ops.length, 1);
  assert.equal((q.ops[0] as Extract<QueuedOp, { kind: "drop" }>).slug, "potion");
});

test("a coin reward is queued once per reason", () => {
  const q = queueOf(rewardOp("stamp:9:00 AM-Cafe", T0), rewardOp("stamp:9:00 AM-Cafe", T0 + 1));
  assert.equal(q.ops.length, 1);
});

test("the same photo is queued once", () => {
  const q = queueOf(photoOp("photo-1", "9:00 AM-Cafe", T0), photoOp("photo-1", "9:00 AM-Cafe", T0 + 1));
  assert.equal(q.ops.length, 1);
});

// ---------------------------------------------------------- persistence

test("the queue survives a save and load round trip", () => {
  const q = queueOf(stampOp("9:00 AM-Cafe", T0), photoOp("photo-1", "9:00 AM-Cafe", T0));
  assert.deepEqual(parseQueue(serializeQueue(q)), q);
});

test("missing or broken saved data loads as an empty queue, never throws", () => {
  assert.deepEqual(parseQueue(null).ops, []);
  assert.deepEqual(parseQueue("").ops, []);
  assert.deepEqual(parseQueue("{not json").ops, []);
  assert.deepEqual(parseQueue('{"ops":"nope"}').ops, []);
});

test("unknown op kinds in saved data are dropped, known ones kept", () => {
  const raw = JSON.stringify({ ops: [{ id: "x", kind: "teleport", at: T0, attempts: 0 }, stampOp("9:00 AM-Cafe", T0)] });
  const q = parseQueue(raw);
  assert.equal(q.ops.length, 1);
  assert.equal(q.ops[0].kind, "stamp");
});

// ---------------------------------------------------------------- order

test("photos go first, then stamps, then drops, then coins", () => {
  const q = queueOf(rewardOp("photo:a", T0), dropOp("a", "potion", T0), stampOp("a", T0), photoOp("p1", "a", T0));
  assert.deepEqual(flushOrder(q).map((o) => o.kind), ["photo", "stamp", "drop", "reward"]);
});

test("within a kind, older actions go first", () => {
  const q = queueOf(stampOp("b", T0 + 10), stampOp("a", T0));
  assert.deepEqual(flushOrder(q).map((o) => (o as Extract<QueuedOp, { kind: "stamp" }>).stampKey), ["a", "b"]);
});

// ------------------------------------------------------ keep screen honest

test("a stamp collected offline stays collected after a cloud reload", () => {
  const fromCloud = [stop("Cafe"), stop("Park", "1:00 PM")];
  const shown = applyPendingStamps(fromCloud, queueOf(stampOp("9:00 AM-Cafe", T0)), keyOf);
  assert.equal(shown[0].isPast, true);
  assert.equal(shown[1].isPast, false);
});

test("applying pending stamps leaves the cloud list itself untouched", () => {
  const fromCloud = [stop("Cafe")];
  applyPendingStamps(fromCloud, queueOf(stampOp("9:00 AM-Cafe", T0)), keyOf);
  assert.equal(fromCloud[0].isPast, false);
});

test("a queued stamp for another plan does not show on this plan", () => {
  const shown = applyPendingStamps([stop("Cafe")], queueOf(stampOp("plan-b::9:00 AM-Cafe", T0)), keyOf);
  assert.equal(shown[0].isPast, false);
});

test("a photo waiting to upload is kept when the cloud photo list replaces local", () => {
  const local = [{ id: "p-cloud", checkpointId: "a" }, { id: "p-offline", checkpointId: "a" }, { id: "p-old", checkpointId: "a" }];
  const cloud = [{ id: "p-cloud", checkpointId: "a", storageUrl: "https://x/c.jpg" }];
  const kept = keepUnsyncedPhotos(local, cloud, pendingPhotoIds(queueOf(photoOp("p-offline", "a", T0))));
  assert.deepEqual(kept.map((p) => p.id).sort(), ["p-cloud", "p-offline"]);
});

test("the cloud copy wins over the local copy of the same photo", () => {
  type P = { id: string; checkpointId: string; storageUrl?: string };
  const local: P[] = [{ id: "p1", checkpointId: "a" }];
  const cloud: P[] = [{ id: "p1", checkpointId: "a", storageUrl: "https://x/1.jpg" }];
  const kept = keepUnsyncedPhotos(local, cloud, new Set(["p1"]));
  assert.equal(kept.length, 1);
  assert.equal(kept[0].storageUrl, "https://x/1.jpg");
});

// Two phones, and a reset while one was offline: decided by collect_stamp in
// the database, and tested there (sql/server-stamps/run-local.sh, part 3).

// -------------------------------------------------------------- failures

test("no connection, timeouts, 5xx and 429 are retried", () => {
  assert.equal(classifyFailure({ message: "TypeError: Failed to fetch" }), "retry");
  assert.equal(classifyFailure({ message: "NetworkError when attempting to fetch resource." }), "retry");
  assert.equal(classifyFailure({ message: "timeout" }), "retry");
  assert.equal(classifyFailure({ status: 503, message: "" }), "retry");
  assert.equal(classifyFailure({ status: 429, message: "" }), "retry");
  assert.equal(classifyFailure({ message: "no scope" }), "retry");
});

test("signed out waits for sign-in instead of giving up", () => {
  assert.equal(classifyFailure({ status: 401, message: "JWT expired" }), "wait-for-sign-in");
});

test("a refusal (403, 400, 409) gives up on that op", () => {
  assert.equal(classifyFailure({ status: 403, message: "row-level security" }), "give-up");
  assert.equal(classifyFailure({ status: 400, message: "bad" }), "give-up");
  assert.equal(classifyFailure({ status: 409, message: "conflict" }), "give-up");
});

test("retry waits 2s, 4s, 8s and never more than 60s", () => {
  assert.equal(nextRetryDelay(0), 2000);
  assert.equal(nextRetryDelay(1), 4000);
  assert.equal(nextRetryDelay(2), 8000);
  assert.equal(nextRetryDelay(10), 60000);
});

// ---------------------------------------------------------------- status

test("status: nothing waiting and online reads all synced", () => {
  assert.deepEqual(syncStatus(emptyQueue(), { online: true, flushing: false, failed: 0 }), { label: "all-synced", pending: 0 });
});

test("status: items waiting while offline reads saved on this phone", () => {
  const s = syncStatus(queueOf(stampOp("a", T0), photoOp("p", "a", T0)), { online: false, flushing: false, failed: 0 });
  assert.deepEqual(s, { label: "saved-on-phone", pending: 2 });
});

test("status: sending reads syncing, and a refusal reads needs attention", () => {
  assert.equal(syncStatus(queueOf(stampOp("a", T0)), { online: true, flushing: true, failed: 0 }).label, "syncing");
  assert.equal(syncStatus(emptyQueue(), { online: true, flushing: false, failed: 1 }).label, "needs-attention");
});

// ----------------------------------------------------------------- flush

const okAll = (calls: string[]): Executors => ({
  photo: async (o) => (calls.push(`photo:${o.photoId}`), { ok: true, imageUrl: `https://x/${o.photoId}.jpg` }),
  stamp: async (o) => (calls.push(`stamp:${o.stampKey}`), { ok: true }),
  drop: async (o) => (calls.push(`drop:${o.source}`), { ok: true }),
  reward: async (o) => (calls.push(`reward:${o.reason}`), { ok: true }),
});

test("a good connection sends everything in order and empties the queue", async () => {
  const calls: string[] = [];
  const q = queueOf(rewardOp("stamp:a", T0), stampOp("a", T0), photoOp("p1", "a", T0));
  const result = await flushQueue(q, okAll(calls), T0 + 1000);
  assert.deepEqual(calls, ["photo:p1", "stamp:a", "reward:stamp:a"]);
  assert.equal(result.queue.ops.length, 0);
  assert.equal(result.synced, 3);
  assert.deepEqual(result.gaveUp, []);
});

test("an uploaded photo's url reaches its queued stamp before the stamp is sent", async () => {
  let sentImage: string | null | undefined;
  const ex = okAll([]);
  ex.stamp = async (o) => ((sentImage = o.imageUrl), { ok: true });
  await flushQueue(queueOf(stampOp("a", T0), photoOp("p1", "a", T0)), ex, T0 + 1000);
  assert.equal(sentImage, "https://x/p1.jpg");
});

test("losing the connection mid-flush keeps the rest and stops trying", async () => {
  const calls: string[] = [];
  const ex = okAll(calls);
  ex.stamp = async (o) => (calls.push(`stamp:${o.stampKey}`), { ok: false, error: { message: "Failed to fetch" } });
  const q = queueOf(stampOp("a", T0), rewardOp("stamp:a", T0), photoOp("p1", "a", T0));
  const result = await flushQueue(q, ex, T0 + 1000);
  assert.deepEqual(calls, ["photo:p1", "stamp:a"]);
  assert.deepEqual(result.queue.ops.map((o) => o.kind).sort(), ["reward", "stamp"]);
  const kept = result.queue.ops.find((o) => o.kind === "stamp")!;
  assert.equal(kept.attempts, 1);
});

test("a refused op is dropped and reported; the others still go", async () => {
  const calls: string[] = [];
  const ex = okAll(calls);
  ex.drop = async () => ({ ok: false, error: { status: 403, message: "rls" } });
  const q = queueOf(dropOp("a", "potion", T0), rewardOp("stamp:a", T0));
  const result = await flushQueue(q, ex, T0 + 1000);
  assert.equal(result.queue.ops.length, 0);
  assert.deepEqual(result.gaveUp.map((o) => o.kind), ["drop"]);
  assert.ok(calls.includes("reward:stamp:a"));
});

test("an executor that throws is treated as a lost connection, not a crash", async () => {
  const ex = okAll([]);
  ex.stamp = async () => {
    throw new Error("Failed to fetch");
  };
  const result = await flushQueue(queueOf(stampOp("a", T0)), ex, T0 + 1000);
  assert.equal(result.queue.ops.length, 1);
});

test("an op still inside its retry wait is not sent yet", async () => {
  const calls: string[] = [];
  const waiting = { ...stampOp("a", T0), attempts: 2, lastTriedAt: T0 } as QueuedOp;
  await flushQueue(queueOf(waiting), okAll(calls), T0 + 1000); // 8s wait not over
  assert.deepEqual(calls, []);
  await flushQueue(queueOf(waiting), okAll(calls), T0 + 9000);
  assert.deepEqual(calls, ["stamp:a"]);
});


// ------------------------------------------- added with the build (Dec 19)

test("the next stop to light up survives a save and load round trip", () => {
  const q = queueOf(stampOp("a", T0, { nextKey: "b" } as Partial<QueuedOp>));
  const back = parseQueue(serializeQueue(q)).ops[0] as Extract<QueuedOp, { kind: "stamp" }>;
  assert.equal(back.nextKey, "b");
});

test("resetting stops removes their queued stamps, so they don't come back", () => {
  const q = queueOf(stampOp("a", T0), stampOp("b", T0), photoOp("p1", "a", T0));
  const after = removeStamps(q, ["a"]);
  assert.deepEqual(after.ops.map((o) => o.id).sort(), ["photo:p1", "stamp:b:" + T0]);
});

test("after a flush, ops that were sent are gone and new ones added meanwhile stay", () => {
  const sent = queueOf(stampOp("a", T0));
  const result = emptyQueue(); // "a" went through
  const latest = enqueue(sent, stampOp("b", T0 + 5)); // "b" collected during the flush
  const next = reconcileAfterFlush(sent, result, latest);
  assert.deepEqual(next.ops.map((o) => (o as Extract<QueuedOp, { kind: "stamp" }>).stampKey), ["b"]);
});

test("after a flush, a failed op keeps its new retry count", () => {
  const sent = queueOf(stampOp("a", T0));
  const result: QueueState = { ops: [{ ...sent.ops[0], attempts: 1, lastTriedAt: T0 } as QueuedOp] };
  const next = reconcileAfterFlush(sent, result, sent);
  assert.equal(next.ops[0].attempts, 1);
});

test("after a flush, an op changed during the flush is kept in its new form", () => {
  const sent = queueOf(stampOp("a", T0));
  const latest = enqueue(sent, stampOp("a", T0 + 9, { imageUrl: "https://x/new.jpg" } as Partial<QueuedOp>));
  const next = reconcileAfterFlush(sent, emptyQueue(), latest);
  assert.equal((next.ops[0] as Extract<QueuedOp, { kind: "stamp" }>).imageUrl, "https://x/new.jpg");
});

// ------------------------------------------- photos are never dropped quietly (Dec 28)

const allOk: Executors = {
  photo: async () => ({ ok: true }),
  stamp: async () => ({ ok: true }),
  drop: async () => ({ ok: true }),
  reward: async () => ({ ok: true }),
};
const online = { online: true, flushing: false, failed: 0 };

test("a photo the server refuses stays listed, is not counted as waiting, and lets the rest through", async () => {
  const q = queueOf(photoOp("p1", "a", T0), photoOp("p2", "a", T0 + 1));
  const refuseFirst: Executors = {
    ...allOk,
    photo: async (op) => (op.photoId === "p1" ? { ok: false, error: { status: 413, message: "too big" } } : { ok: true }),
  };
  const { queue, synced, gaveUp } = await flushQueue(q, refuseFirst, T0 + 10);
  assert.deepEqual([synced, gaveUp.length, queue.ops.length], [1, 0, 1]);
  assert.deepEqual(photoProblems(queue), { refused: 1, missing: 0 });
  assert.deepEqual(syncStatus(queue, online), { label: "needs-attention", pending: 0 });
  const again = await flushQueue(parseQueue(serializeQueue(queue)), allOk, T0 + 1e9);
  assert.equal(again.synced, 0, "not sent again until they ask");
});

test("after they tap the message, a refused photo is tried again and a missing one is let go", async () => {
  const q = queueOf(photoOp("p1", "a", T0), photoOp("p2", "a", T0 + 1));
  const { queue } = await flushQueue(
    q,
    { ...allOk, photo: async (op) => (op.photoId === "p1" ? { ok: false, error: { status: 413 } } : PHOTO_MISSING) },
    T0 + 10
  );
  assert.deepEqual(photoProblems(queue), { refused: 1, missing: 1 });
  const after = retryPhotos(queue);
  assert.deepEqual(after.ops.map((o) => o.id), ["photo:p1"]);
  assert.equal((await flushQueue(after, allOk, T0 + 20)).synced, 1);
});

test("a waiting photo the list missed is put back on it, once", () => {
  const photo = { id: "p1", checkpointId: "a", timestamp: T0 };
  const q = queueWaitingPhotos(emptyQueue(), [photo]);
  assert.deepEqual(q.ops.map((o) => o.id), ["photo:p1"]);
  assert.equal(queueWaitingPhotos(q, [photo]), q);
});

test("deleting a photo takes only that one out of the queue", () => {
  const q = queueOf(photoOp("p1", "a", T0), photoOp("p2", "a", T0), stampOp("a", T0));
  assert.deepEqual(removePhotos(q, ["p1"]).ops.map((o) => o.id), ["photo:p2", "stamp:a:" + T0]);
  assert.deepEqual(removePhotos(q).ops.map((o) => o.kind), ["stamp"]);
});

Promise.all(pending).then(
  () => console.log(`offlineQueue.check.ts: all ${passed} test cases passed`),
  () => process.exit(1)
);
