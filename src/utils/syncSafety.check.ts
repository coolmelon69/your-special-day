/**
 * Test cases for the four critical sync bugs (review items 7 to 10). Written
 * BEFORE the fixes, so this file fails until the modules it imports exist.
 *
 *   node src/utils/syncSafety.check.ts
 *
 *  7. Check-ins undone: the whole progress list was written back on every
 *     change, so a phone with a stale list un-checked the partner's stops.
 *     Fix: write only the stops that changed since the last sync.
 *  8. Lost photos: a cloud reload cleared the local photo store, deleting
 *     photos whose upload had failed. Fix: keep local photos the cloud has
 *     never seen.
 *  9. Profile overwritten: a failed profile read looked like "no profile",
 *     sent the user to first-time setup, and setup saved over their card.
 *     Fix: tell "no row" apart from "read failed", and never show setup on
 *     a failed read.
 * 10. Token refresh: the hourly token refresh handed the app a new user
 *     object, which reloaded everything and dropped unsynced check-ins.
 *     Fix: the same account keeps the same user object; reloads keep
 *     unsynced local changes.
 *
 * All modules here are client-free, like coupleScope.ts, so they run under
 * plain node with no Supabase or Vite.
 */
import assert from "node:assert/strict";
import { changedStops, mergeRemoteProgress, markSynced, type ProgressStop } from "./progressSync.ts";
import { mergeCloudPhotos, photosToRetry, type SyncPhoto } from "./photoMerge.ts";
import { nextProfile, profileGate } from "./profileLoad.ts";
import { nextAuthUser } from "./authUser.ts";

let passed = 0;
const test = (label: string, fn: () => void) => {
  try {
    fn();
    passed++;
  } catch (error) {
    console.error(`FAIL: ${label}`);
    console.error(error);
    process.exitCode = 1;
  }
};

const keyOf = (stop: { time: string; title: string }) => `${stop.time}-${stop.title}`;

const stop = (title: string, patch: Partial<ProgressStop> = {}): ProgressStop => ({
  time: "10:00",
  title,
  isActive: false,
  isPast: false,
  checkedAt: null,
  imageUrl: null,
  ...patch,
});

// ---------------------------------------------------------------------------
// 7. Only the stops that changed are written
// ---------------------------------------------------------------------------

test("7: nothing changed means nothing is written", () => {
  const list = [stop("A"), stop("B")];
  assert.deepEqual(changedStops(list, list.map((s) => ({ ...s })), keyOf), []);
});

test("7: checking one stop writes that stop only", () => {
  const baseline = [stop("A", { isActive: true }), stop("B"), stop("C")];
  const current = [stop("A", { isPast: true }), stop("B", { isActive: true }), stop("C")];
  const changed = changedStops(baseline, current, keyOf).map((s) => s.title);
  assert.deepEqual(changed, ["A", "B"]);
});

test("7: a stale phone does not write the partner's stop back", () => {
  // This phone last synced with C unchecked. The partner has since checked C
  // in the cloud. This phone now checks A. C did not change here, so it must
  // not be written, or the partner's check-in would be undone.
  const baseline = [stop("A"), stop("C")];
  const current = [stop("A", { isPast: true }), stop("C")];
  const changed = changedStops(baseline, current, keyOf).map((s) => s.title);
  assert.deepEqual(changed, ["A"]);
});

test("7: a photo added to a stop counts as a change", () => {
  const baseline = [stop("A", { isPast: true })];
  const current = [stop("A", { isPast: true, imageUrl: "https://x/a.jpg" })];
  assert.equal(changedStops(baseline, current, keyOf).length, 1);
});

test("7: a stop the baseline has never seen is written", () => {
  const baseline = [stop("A")];
  const current = [stop("A"), stop("New")];
  assert.deepEqual(changedStops(baseline, current, keyOf).map((s) => s.title), ["New"]);
});

test("7: markSynced moves only the written stops into the baseline", () => {
  const baseline = [stop("A"), stop("B")];
  const written = [stop("A", { isPast: true })];
  const next = markSynced(baseline, written, keyOf);
  assert.equal(next.find((s) => s.title === "A")?.isPast, true);
  assert.equal(next.find((s) => s.title === "B")?.isPast, false);
  // Nothing left to write once A is in the baseline.
  assert.deepEqual(changedStops(next, [stop("A", { isPast: true }), stop("B")], keyOf), []);
});

test("7: markSynced adds a newly written stop to the baseline", () => {
  const next = markSynced([stop("A")], [stop("New", { isPast: true })], keyOf);
  assert.equal(next.length, 2);
});

// ---------------------------------------------------------------------------
// 10 (and 7). A reload from the cloud keeps changes this phone hasn't synced
// ---------------------------------------------------------------------------

test("10: a reload with no local changes takes the cloud as is", () => {
  const baseline = [stop("A"), stop("B")];
  const local = [stop("A"), stop("B")];
  const remote = [stop("A"), stop("B", { isPast: true })];
  const merged = mergeRemoteProgress(remote, local, baseline, keyOf);
  assert.equal(merged.find((s) => s.title === "B")?.isPast, true);
});

test("10: an unsynced local check-in survives a reload", () => {
  const baseline = [stop("A"), stop("B")];
  const local = [stop("A", { isPast: true }), stop("B")];
  const remote = [stop("A"), stop("B", { isPast: true })];
  const merged = mergeRemoteProgress(remote, local, baseline, keyOf);
  assert.equal(merged.find((s) => s.title === "A")?.isPast, true, "local check-in kept");
  assert.equal(merged.find((s) => s.title === "B")?.isPast, true, "partner's check-in kept");
});

test("10: after a reload the kept local change is still waiting to be written", () => {
  const baseline = [stop("A"), stop("B")];
  const local = [stop("A", { isPast: true }), stop("B")];
  const remote = [stop("A"), stop("B", { isPast: true })];
  const merged = mergeRemoteProgress(remote, local, baseline, keyOf);
  // The remote list becomes the new baseline; only A differs from it.
  assert.deepEqual(changedStops(remote, merged, keyOf).map((s) => s.title), ["A"]);
});

test("10: the merge follows the cloud's stop list and order", () => {
  const baseline = [stop("A"), stop("B")];
  const local = [stop("A"), stop("B")];
  const remote = [stop("B"), stop("A"), stop("C")];
  const merged = mergeRemoteProgress(remote, local, baseline, keyOf);
  assert.deepEqual(merged.map((s) => s.title), ["B", "A", "C"]);
});

test("10: the merge keeps the cloud's stop details and only lays local progress on top", () => {
  const remote = [{ ...stop("A"), description: "new words" }];
  const local = [{ ...stop("A", { isPast: true }), description: "old words" }];
  const merged = mergeRemoteProgress(remote, local, [stop("A")], keyOf);
  assert.equal((merged[0] as { description?: string }).description, "new words");
  assert.equal(merged[0].isPast, true);
});

// ---------------------------------------------------------------------------
// 8. A cloud reload never deletes a photo the cloud has never seen
// ---------------------------------------------------------------------------

const photo = (id: string, patch: Partial<SyncPhoto> = {}): SyncPhoto => ({
  id,
  checkpointId: "10:00-A",
  src: `data:image/jpeg;base64,${id}`,
  timestamp: 1,
  ...patch,
});

test("8: a photo whose upload failed is kept after a cloud reload", () => {
  const local = [photo("failed")]; // no storageUrl: it never reached Storage
  const cloud = [photo("other", { storageUrl: "https://x/other.jpg", src: "https://x/other.jpg" })];
  const merged = mergeCloudPhotos(local, cloud);
  assert.deepEqual(merged.map((p) => p.id).sort(), ["failed", "other"]);
});

test("8: a photo uploaded but whose cloud row failed is kept", () => {
  const local = [photo("half", { storageUrl: "https://x/half.jpg", cloudSynced: false })];
  const merged = mergeCloudPhotos(local, []);
  assert.deepEqual(merged.map((p) => p.id), ["half"]);
});

test("8: a photo the cloud had and no longer has is removed (deleted on the other phone)", () => {
  const local = [photo("gone", { storageUrl: "https://x/gone.jpg", cloudSynced: true })];
  assert.deepEqual(mergeCloudPhotos(local, []), []);
});

test("8: photos from the cloud are marked as synced", () => {
  const merged = mergeCloudPhotos([], [photo("c", { storageUrl: "https://x/c.jpg" })]);
  assert.equal(merged[0].cloudSynced, true);
});

test("8: the cloud copy wins when both have the photo", () => {
  const local = [photo("same", { caption: "old" })];
  const cloud = [photo("same", { caption: "new", storageUrl: "https://x/s.jpg" })];
  const merged = mergeCloudPhotos(local, cloud);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].caption, "new");
});

test("8: a local-only photo keeps its developed flag after the cloud copy wins", () => {
  const local = [photo("dev", { isDeveloped: true })];
  const cloud = [photo("dev", { storageUrl: "https://x/d.jpg" })];
  assert.equal(mergeCloudPhotos(local, cloud)[0].isDeveloped, true);
});

test("8: only uploaded photos whose cloud row failed are offered for another row write", () => {
  // A photo that never reached Storage stays on this phone; uploading it
  // later is a separate choice (TimelineSection photos are local-only by design).
  const local = [
    photo("failed"),
    photo("half", { storageUrl: "https://x/half.jpg", cloudSynced: false }),
    photo("done", { storageUrl: "https://x/done.jpg", cloudSynced: true }),
  ];
  const cloud = [photo("done", { storageUrl: "https://x/done.jpg" })];
  assert.deepEqual(photosToRetry(mergeCloudPhotos(local, cloud)).map((p) => p.id), ["half"]);
});

// ---------------------------------------------------------------------------
// 9. A failed profile read never shows first-time setup
// ---------------------------------------------------------------------------

test("9: no profile row shows first-time setup", () => {
  assert.equal(profileGate({ ok: true, profile: null }), "onboarding");
});

test("9: a failed read shows the retry message, not setup", () => {
  assert.equal(profileGate({ ok: false }), "error");
});

test("9: a profile row shows the app", () => {
  assert.equal(profileGate({ ok: true, profile: { userId: "u" } }), "ready");
});

test("9: a failed refresh keeps the profile already on screen", () => {
  const current = { userId: "u", photoUrl: "https://x/me.jpg" };
  assert.equal(nextProfile(current, { ok: false }), current);
});

test("9: a good refresh replaces the profile", () => {
  const fresh = { userId: "u", photoUrl: null };
  assert.equal(nextProfile({ userId: "u", photoUrl: "old" }, { ok: true, profile: fresh }), fresh);
});

// ---------------------------------------------------------------------------
// 10. The hourly token refresh doesn't look like a new sign-in
// ---------------------------------------------------------------------------

test("10: the same account keeps the same user object", () => {
  const before = { id: "u1", email: "a@b" };
  const refreshed = { id: "u1", email: "a@b" };
  assert.equal(nextAuthUser(before, refreshed), before);
});

test("10: a different account is a new user", () => {
  const before = { id: "u1" };
  const other = { id: "u2" };
  assert.equal(nextAuthUser(before, other), other);
});

test("10: signing out and in still come through", () => {
  const u = { id: "u1" };
  assert.equal(nextAuthUser(u, null), null);
  assert.equal(nextAuthUser(null, u), u);
});

console.log(`${passed} passed`);
