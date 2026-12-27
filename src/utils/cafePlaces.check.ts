/**
 * Self-check for the pure helpers in cafePlaces. No test framework needed:
 *   node src/utils/cafePlaces.check.ts
 * Node strips the TypeScript types natively.
 *
 * The lookups go through the places-proxy function, so a stand-in Supabase
 * client is enough to run them here. The Google key never reaches this code.
 */
import assert from "node:assert/strict";
import { fetchPlacePhoto, localityFromAddress, mapsUrlForPlace, searchCafePlaces } from "./cafePlaces.ts";
import { fetchPlace, getLocationShareUrl } from "./googlePlaces.ts";

// --- mapsUrlForPlace ---------------------------------------------------------

assert.equal(
  mapsUrlForPlace("ChIJ2fzCmcW7j4AR2JzfXBBoh6E"),
  "https://www.google.com/maps/place/?q=place_id:ChIJ2fzCmcW7j4AR2JzfXBBoh6E",
  "builds the place-ID share link"
);

assert.ok(
  !mapsUrlForPlace("a b&c=d").includes(" "),
  "escapes anything that would break the query string"
);

// --- localityFromAddress -----------------------------------------------------

assert.equal(
  localityFromAddress("12, Jalan SS2/24, SS 2, 47300 Petaling Jaya, Selangor, Malaysia"),
  "Petaling Jaya",
  "Malaysian address: town sits before the state, numeric postcode stripped"
);

assert.equal(
  localityFromAddress("10 Berwick St, Soho, London W1F 0PU, UK"),
  "Soho",
  "UK address: neighbourhood sits before the city, alphanumeric postcode stripped"
);

assert.equal(
  localityFromAddress("Lot 10, Bukit Bintang, 55100 Kuala Lumpur, Malaysia"),
  "Bukit Bintang",
  "three usable segments still resolve to the one before last"
);

assert.equal(
  localityFromAddress("Kuala Lumpur, Malaysia"),
  "Kuala Lumpur",
  "two segments: country dropped, the remainder stands alone"
);

assert.equal(
  localityFromAddress("Malaysia"),
  "Malaysia",
  "a lone segment is never dropped — better to prefill something than nothing"
);

assert.equal(localityFromAddress(null), null, "no address, no locality");
assert.equal(localityFromAddress(""), null, "empty address, no locality");
assert.equal(localityFromAddress("47300, 55100"), null, "postcodes only, nothing left to use");

// --- lookups through places-proxy ---------------------------------------------

/** A stand-in Supabase client: records calls, answers with what it was given. */
const fakeClient = (answer: unknown, signedIn = true) => {
  const calls: Array<{ name: string; body: unknown }> = [];
  return {
    calls,
    auth: {
      getSession: async () => ({ data: { session: signedIn ? { user: { id: "u1" } } : null } }),
    },
    functions: {
      invoke: async (name: string, options: { body: unknown }) => {
        calls.push({ name, body: options.body });
        return answer as { data: unknown; error: unknown };
      },
    },
  };
};
/** What supabase-js hands back when the function answers with an error code. */
const refusal = (status: number, error: string) => ({
  data: null,
  error: Object.assign(new Error("Edge Function returned a non-2xx status code"), {
    context: Response.json({ error }, { status }),
  }),
});

const PHOTO = { uri: "https://lh3.googleusercontent.com/a", attributions: [{ name: "Aida", uri: null }] };
const MATCH = { placeId: "p1", name: "Kopi", address: null, photo: PHOTO };

const search = fakeClient({ data: { places: [MATCH] }, error: null });
assert.deepEqual(await searchCafePlaces(search, "  kopi "), [MATCH], "search gives matches with photo credits");
assert.deepEqual(search.calls, [{ name: "places-proxy", body: { action: "search", query: "kopi" } }]);

const blank = fakeClient({ data: { places: [] }, error: null });
assert.deepEqual(await searchCafePlaces(blank, "   "), []);
assert.equal(blank.calls.length, 0, "an empty search costs nothing");

await assert.rejects(searchCafePlaces(fakeClient({}, false), "kopi"), /Sign in/, "signed out: search says to sign in");
await assert.rejects(searchCafePlaces(null, "kopi"), /isn't available/, "no Supabase: search says so");
await assert.rejects(searchCafePlaces(fakeClient(refusal(429, "daily_limit")), "kopi"), /today's limit/);
await assert.rejects(searchCafePlaces(fakeClient(refusal(503, "places_not_set_up")), "kopi"), /isn't available/);
await assert.rejects(
  searchCafePlaces(fakeClient({ data: null, error: new Error("Failed to fetch") }), "kopi"),
  /isn't available/,
  "a lost connection reads the same, not as an internal message"
);

const photo = fakeClient({ data: { photo: PHOTO }, error: null });
assert.deepEqual(await fetchPlacePhoto(photo, "p1"), PHOTO, "a linked place's photo keeps its credit");
assert.deepEqual(photo.calls, [{ name: "places-proxy", body: { action: "photo", placeId: "p1" } }]);

const signedOut = fakeClient({ data: { photo: PHOTO }, error: null }, false);
// A failure must not look like "this place has no photo", or the page would
// remember it and keep the photo hidden after signing in.
await assert.rejects(fetchPlacePhoto(signedOut, "p1"), /Sign in/);
assert.equal(signedOut.calls.length, 0, "signed out: no call");
await assert.rejects(fetchPlacePhoto(fakeClient(refusal(502, "places_unavailable")), "p1"), /isn't available/);
assert.equal(await fetchPlacePhoto(fakeClient({ data: { photo: null }, error: null }), "p1"), null, "no photo at Google");

// --- Fortune Teller cards ------------------------------------------------------

const find = fakeClient({ data: { placeId: "p9", photo: PHOTO }, error: null });
assert.deepEqual(await fetchPlace(find, "Putrajaya Lake"), { placeId: "p9", photo: PHOTO });
assert.deepEqual(find.calls, [{ name: "places-proxy", body: { action: "find", query: "Putrajaya Lake" } }]);
const NOTHING = { placeId: null, photo: null };
assert.deepEqual(await fetchPlace(fakeClient(refusal(429, "daily_limit")), "x"), NOTHING, "over the limit: the plain card");
assert.deepEqual(await fetchPlace(fakeClient({}, false), "x"), NOTHING, "signed out: the plain card");
assert.deepEqual(await fetchPlace(null, "x"), NOTHING);
assert.equal(getLocationShareUrl("KL Tower", "p9"), "https://www.google.com/maps/place/?q=place_id:p9");
assert.equal(getLocationShareUrl("KL Tower"), "https://www.google.com/maps/search/?api=1&query=KL%20Tower%20Malaysia");

console.log("cafePlaces: all checks passed");
