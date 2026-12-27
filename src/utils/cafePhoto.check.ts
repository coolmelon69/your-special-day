/**
 * Test cases for cafe photos after stamp-photos went private. Written BEFORE the fix.
 *
 *   node src/utils/cafePhoto.check.ts
 *
 * The bug: since Dec 20 the stamp-photos bucket is private, but the cafe pages
 * (PlaceRow, PlaceDetailSheet, PlaceSheet's preview) put cafe_places.photo_url
 * straight into <img src>. That value is either an old public URL (all 38 rows
 * saved before Dec 20), which the private bucket now refuses, or a bare object
 * path (every upload since), which is not a URL at all. Either way: no photo.
 *
 * The goal: a cafe photo is shown through a signed URL, built from the object
 * path inside whatever was stored, and never through the stored value itself.
 * Google's photo still fills in only when the place has no photo of its own.
 *
 * cafePhoto.ts does not exist yet, so this file fails until it is built.
 */
import assert from "node:assert/strict";
import { cafePhotoView, signCafePhoto } from "./cafePhoto.ts";
import { BUCKET, clearSignedPhotoCache } from "./signedPhoto.ts";

let passed = 0;
// Cases run one after another (they share the signed-URL cache).
let chain: Promise<void> = Promise.resolve();
const test = (label: string, fn: () => void | Promise<void>) => {
  chain = chain.then(async () => {
    try {
      await fn();
      passed++;
    } catch (error) {
      console.error(`FAIL: ${label}`);
      throw error;
    }
  });
};

const BASE = "https://eeoofezqjkzkivqtbrue.supabase.co";
const UID = "7e86d802-96ac-4d9b-a6d7-7381be66bd08";
const PATH = `${UID}/cafes/vspace-cafe-1797384974507.jpg`;
const OLD_PUBLIC = `${BASE}/storage/v1/object/public/${BUCKET}/${PATH}`;
const SIGNED = `${BASE}/storage/v1/object/sign/${BUCKET}/${PATH}?token=FAKE`;
const GOOGLE = "https://places.googleapis.com/v1/photo/abc";
const CREDITS = [{ name: "Someone on Google", uri: "https://maps.google.com/x" }];

/** A stand-in Supabase client that signs one known path and records the calls. */
const fakeClient = () => {
  const calls: Array<{ bucket: string; path: string }> = [];
  let currentBucket = "";
  return {
    calls,
    storage: {
      from: (bucket: string) => {
        currentBucket = bucket;
        return {
          createSignedUrl: async (path: string, _expiresIn: number) => {
            calls.push({ bucket: currentBucket, path });
            return path === PATH
              ? { data: { signedUrl: SIGNED }, error: null }
              : { data: null, error: new Error("Object not found") };
          },
          createSignedUrls: async (paths: string[], _expiresIn: number) => ({
            data: paths.map((p) => ({ path: p, signedUrl: p === PATH ? SIGNED : null })),
            error: null,
          }),
        };
      },
    },
  };
};

// --- 1. Signing what is stored ------------------------------------------------
test("1.1 an old public URL (the 38 saved before Dec 20) is signed from its path", async () => {
  clearSignedPhotoCache();
  const client = fakeClient();
  assert.equal(await signCafePhoto(client, OLD_PUBLIC), SIGNED);
  assert.deepEqual(client.calls, [{ bucket: BUCKET, path: PATH }]);
});

test("1.2 a bare object path (every upload since Dec 20) is signed too", async () => {
  clearSignedPhotoCache();
  assert.equal(await signCafePhoto(fakeClient(), PATH), SIGNED);
});

test("1.3 no photo means nothing to sign and no storage call", async () => {
  clearSignedPhotoCache();
  const client = fakeClient();
  assert.equal(await signCafePhoto(client, null), null);
  assert.equal(client.calls.length, 0);
});

test("1.4 a local preview (data: URL) is shown as-is, never sent for signing", async () => {
  clearSignedPhotoCache();
  const client = fakeClient();
  assert.equal(await signCafePhoto(client, "data:image/jpeg;base64,AAAA"), "data:image/jpeg;base64,AAAA");
  assert.equal(client.calls.length, 0);
});

test("1.5 a missing object gives null, not the dead public URL", async () => {
  clearSignedPhotoCache();
  const gone = `${BASE}/storage/v1/object/public/${BUCKET}/${UID}/cafes/deleted.jpg`;
  assert.equal(await signCafePhoto(fakeClient(), gone), null);
});

// --- 2. What the cafe page puts in <img src> -----------------------------------
test("2.1 own photo: the signed URL is shown, never the stored public URL", () => {
  const view = cafePhotoView({ stored: OLD_PUBLIC, signed: SIGNED, google: { uri: GOOGLE, attributions: CREDITS } });
  assert.equal(view.src, SIGNED);
  assert.notEqual(view.src, OLD_PUBLIC);
  assert.deepEqual(view.credits, []);
});

test("2.2 own photo still signing: show nothing yet rather than a broken image", () => {
  const view = cafePhotoView({ stored: OLD_PUBLIC, signed: undefined, google: { uri: GOOGLE, attributions: CREDITS } });
  assert.equal(view.src, null);
});

test("2.3 own photo that could not be signed: no broken image, and Google does not take its place", () => {
  const view = cafePhotoView({ stored: OLD_PUBLIC, signed: null, google: { uri: GOOGLE, attributions: CREDITS } });
  assert.equal(view.src, null);
  assert.deepEqual(view.credits, []);
});

test("2.4 no own photo: Google's photo fills the gap, with its credits", () => {
  const view = cafePhotoView({ stored: null, signed: null, google: { uri: GOOGLE, attributions: CREDITS } });
  assert.equal(view.src, GOOGLE);
  assert.deepEqual(view.credits, CREDITS);
});

test("2.5 no own photo and no Google photo: nothing shown", () => {
  assert.equal(cafePhotoView({ stored: null, signed: null, google: undefined }).src, null);
});

chain.then(
  () => console.log(`cafePhoto.check: all ${passed} cases passed`),
  () => process.exit(1),
);
