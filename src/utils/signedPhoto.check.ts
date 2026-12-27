/**
 * Test cases for the private-bucket signed-URL helpers. Written BEFORE the code.
 *
 *   node src/utils/signedPhoto.check.ts
 *
 * The goal: once stamp-photos is a private bucket, photos must be shown through
 * short-lived signed URLs, for the owner and their partner only. These pure
 * helpers are what the rest of the app leans on:
 *   - storagePathFromValue: get the object path out of whatever was stored
 *     (an old public URL, a signed URL, or a bare path), so the 98 photos
 *     already saved as public URLs keep working after the bucket flips.
 *   - signedUrlIsFresh: decide whether a cached signed URL can be reused or
 *     must be re-signed, so a URL never shown past its expiry.
 *
 * signedPhoto.ts does not exist yet, so this file fails until it is built.
 * Client-free, like coupleScope.ts, so it runs under plain node.
 */
import assert from "node:assert/strict";
import {
  BUCKET,
  SIGNED_URL_TTL_SECONDS,
  storagePathFromValue,
  signedUrlIsFresh,
  type CachedSignedUrl,
} from "./signedPhoto.ts";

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

const BASE = "https://eeoofezqjkzkivqtbrue.supabase.co";
const UID = "11111111-1111-1111-1111-111111111111";
const PATH = `${UID}/9_00_AM-Breakfast_Quest/photo-1797584321000-abc123xyz.jpg`;

// --- 1. Parsing the object path out of a stored value --------------------------
test("1.1 public URL -> object path (the 98 already stored this way)", () => {
  assert.equal(storagePathFromValue(`${BASE}/storage/v1/object/public/${BUCKET}/${PATH}`), PATH);
});

test("1.2 signed URL -> object path, query dropped", () => {
  const signed = `${BASE}/storage/v1/object/sign/${BUCKET}/${PATH}?token=eyJhbGciOi.FAKE.sig`;
  assert.equal(storagePathFromValue(signed), PATH);
});

test("1.3 a bare object path is returned unchanged", () => {
  assert.equal(storagePathFromValue(PATH), PATH);
});

test("1.4 a cache-busting ?v= suffix is stripped (gift prints add one)", () => {
  assert.equal(storagePathFromValue(`${BASE}/storage/v1/object/public/${BUCKET}/${PATH}?v=1797`), PATH);
});

test("1.5 a diary photo path survives round-trip", () => {
  const diary = `${UID}/diary/entry-42/0.jpg`;
  assert.equal(storagePathFromValue(`${BASE}/storage/v1/object/public/${BUCKET}/${diary}`), diary);
});

test("1.6 a URL for a different bucket is not ours -> null", () => {
  assert.equal(storagePathFromValue(`${BASE}/storage/v1/object/public/other-bucket/${PATH}`), null);
});

test("1.7 a foreign http(s) URL (e.g. a local blob already replaced) -> null", () => {
  assert.equal(storagePathFromValue("https://example.com/not/ours.jpg"), null);
  assert.equal(storagePathFromValue("blob:https://app/local-only"), null);
});

test("1.8 empty, data URLs and non-strings -> null (never signed, shown as-is)", () => {
  assert.equal(storagePathFromValue(""), null);
  assert.equal(storagePathFromValue("data:image/jpeg;base64,/9j/4AAQ"), null);
  // Callers pass unknown shapes; the param is typed `unknown` on purpose.
  assert.equal(storagePathFromValue(null), null);
  assert.equal(storagePathFromValue(undefined), null);
});

test("1.9 a path is never allowed to escape its bucket via ..", () => {
  // Defence in depth: even if a stored value were tampered with, the parser
  // refuses a traversal segment rather than handing it to createSignedUrl.
  assert.equal(storagePathFromValue(`${BASE}/storage/v1/object/public/${BUCKET}/../secrets/x.jpg`), null);
  assert.equal(storagePathFromValue(`${UID}/../${UID}/x.jpg`), null);
});

// --- 2. Choosing a sensible TTL -------------------------------------------------
test("2.1 TTL is short but long enough for a session (15 min..2 h)", () => {
  assert.ok(SIGNED_URL_TTL_SECONDS >= 15 * 60 && SIGNED_URL_TTL_SECONDS <= 2 * 3600);
});

// --- 3. Reusing a cached signed URL vs re-signing -------------------------------
const makeEntry = (signedAtMs: number): CachedSignedUrl => ({
  url: `${BASE}/storage/v1/object/sign/${BUCKET}/${PATH}?token=x`,
  signedAt: signedAtMs,
});

test("3.1 a URL signed just now is fresh", () => {
  const now = 1_000_000_000_000;
  assert.equal(signedUrlIsFresh(makeEntry(now), now), true);
});

test("3.2 a URL past its TTL is not fresh (must re-sign)", () => {
  const now = 1_000_000_000_000;
  const old = now - (SIGNED_URL_TTL_SECONDS * 1000 + 1);
  assert.equal(signedUrlIsFresh(makeEntry(old), now), false);
});

test("3.3 a URL inside a safety margin before expiry is treated as stale", () => {
  // Re-sign a little early so a URL handed to an <img> never dies mid-view.
  const now = 1_000_000_000_000;
  const nearExpiry = now - (SIGNED_URL_TTL_SECONDS - 30) * 1000;
  assert.equal(signedUrlIsFresh(makeEntry(nearExpiry), now), false);
});

test("3.4 a missing cache entry is never fresh", () => {
  assert.equal(signedUrlIsFresh(undefined, Date.now()), false);
});

console.log(`signedPhoto.check.ts: all ${passed} test cases passed`);
