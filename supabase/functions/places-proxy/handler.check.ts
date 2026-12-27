/**
 * Test cases for the places-proxy Edge Function. Written BEFORE the code.
 *   node supabase/functions/places-proxy/handler.check.ts
 *
 * The goal: the Google key lives only in the function. A signed-in person can
 * search for a cafe and see place photos, nobody can use the function as a free
 * pipe to Google, and no answer ever carries the key.
 *
 * handler.ts takes its key, its counter and its fetch as arguments, so the whole
 * request runs here under node with a stand-in Google. index.ts only wires Deno.
 */
import assert from "node:assert/strict";
import { DAILY_UNITS, UNITS, handlePlacesRequest, usageDay } from "./handler.ts";

let passed = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    passed++;
  } catch (error) {
    console.error(`FAIL: ${name}`);
    throw error;
  }
};

const KEY = "FAKE-GOOGLE-KEY-for-tests";
const SITE = "https://example-site.vercel.app";
const PLACE = "ChIJ2fzCmcW7j4AR2JzfXBBoh6E";

const token = (claims: Record<string, unknown>) =>
  `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
const SIGNED_IN = token({ sub: "user-1", role: "authenticated", is_anonymous: false });

const photoOf = (id: string, n: number) => ({
  name: `places/${id}/photos/photo${n}`,
  authorAttributions: [{ displayName: `Taker ${n}`, uri: `//maps.google.com/maps/contrib/${n}` }],
});

type GoogleCall = { url: string; method: string; headers: Headers; body: any };

/** A stand-in for Google that records what it was asked. */
const fakeGoogle = (override?: (url: string) => Response | Promise<Response> | undefined) => {
  const calls: GoogleCall[] = [];
  const fetchFn = async (input: any, init: any = {}) => {
    const url = String(input);
    calls.push({
      url,
      method: init.method ?? "GET",
      headers: new Headers(init.headers),
      body: init.body ? JSON.parse(init.body) : null,
    });
    const custom = await override?.(url);
    if (custom) return custom;
    if (url.endsWith("/v1/places:searchText")) {
      return Response.json({
        places: [
          { id: "place-one-0001", displayName: { text: "Kopi One" }, formattedAddress: "1 Jalan A, 47300 Petaling Jaya, Selangor, Malaysia", photos: [photoOf("place-one-0001", 1), photoOf("place-one-0001", 2)] },
          { id: "place-two-0002", displayName: { text: "Kopi Two" } },
        ],
      });
    }
    if (url.includes("/media?")) {
      const name = url.split("/v1/")[1].split("/media")[0];
      return Response.json({ name: `${name}/media`, photoUri: `https://lh3.googleusercontent.com/${name.split("/").pop()}` });
    }
    return Response.json({ photos: [photoOf(PLACE, 7)] });
  };
  return { calls, fetchFn: fetchFn as typeof fetch };
};

const run = async (
  body: unknown,
  opts: {
    auth?: string | null;
    origin?: string | null;
    method?: string;
    key?: string;
    used?: number | null;
    google?: ReturnType<typeof fakeGoogle>;
    raw?: string;
  } = {},
) => {
  const google = opts.google ?? fakeGoogle();
  const counted: Array<[string, string, number]> = [];
  const headers = new Headers({ "Content-Type": "application/json" });
  const auth = opts.auth === undefined ? SIGNED_IN : opts.auth;
  if (auth) headers.set("Authorization", `Bearer ${auth}`);
  const origin = opts.origin === undefined ? SITE : opts.origin;
  if (origin) headers.set("Origin", origin);
  const method = opts.method ?? "POST";
  const res = await handlePlacesRequest(
    new Request("https://functions.example/places-proxy", {
      method,
      headers,
      body: method === "POST" ? (opts.raw ?? JSON.stringify(body)) : undefined,
    }),
    {
      googleKey: opts.key ?? KEY,
      allowedOrigins: [SITE, "http://localhost:8080"],
      countUse: async (userId, day, units) => {
        counted.push([userId, day, units]);
        return opts.used === undefined ? units : opts.used;
      },
      fetch: google.fetchFn,
      now: () => new Date("2026-12-27T16:30:00Z"),
    },
  );
  const text = await res.text();
  return { status: res.status, text, json: text ? JSON.parse(text) : null, headers: res.headers, counted, calls: google.calls };
};

const refused = async (label: string, status: number, error: string, ...args: Parameters<typeof run>) =>
  test(label, async () => {
    const r = await run(...args);
    assert.equal(r.status, status);
    assert.deepEqual(r.json, { error });
    assert.equal(r.calls.length, 0, "Google must not be called");
  });

const SEARCH = { action: "search", query: "kopi" };

// ---------- 1. Who may call ----------
await refused("signed out is refused", 401, "sign_in_required", SEARCH, { auth: null });
await refused("the public anon key is refused", 401, "sign_in_required", SEARCH, { auth: token({ role: "anon" }) });
await refused("a broken token is refused", 401, "sign_in_required", SEARCH, { auth: "nonsense" });
await refused("an anonymous session is refused", 403, "account_required", SEARCH, {
  auth: token({ sub: "a", role: "authenticated", is_anonymous: true }),
});
await refused("another website is refused", 403, "origin_not_allowed", SEARCH, { origin: "https://evil.example" });
await refused("a look-alike of the site is refused", 403, "origin_not_allowed", SEARCH, { origin: `${SITE}.evil.com` });
await refused("GET is refused", 405, "method_not_allowed", null, { method: "GET" });

await test("the browser's preflight is answered for the site only", async () => {
  const ok = await run(null, { method: "OPTIONS", auth: null });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get("Access-Control-Allow-Origin"), SITE);
  assert.match(ok.headers.get("Access-Control-Allow-Headers") ?? "", /authorization/);
  const other = await run(null, { method: "OPTIONS", auth: null, origin: "https://evil.example" });
  assert.equal(other.headers.get("Access-Control-Allow-Origin"), null);
});

await test("answers and errors both reach the site through CORS", async () => {
  assert.equal((await run(SEARCH)).headers.get("Access-Control-Allow-Origin"), SITE);
  assert.equal((await run({})).headers.get("Access-Control-Allow-Origin"), SITE);
});

// ---------- 2. What may be asked ----------
for (const [label, body] of Object.entries({
  "no action": { query: "kopi" },
  "an unknown action": { action: "directions", query: "kopi" },
  "an empty query": { action: "search", query: "   " },
  "a query that isn't text": { action: "search", query: ["kopi"] },
  "a query over 120 characters": { action: "search", query: "x".repeat(121) },
  "an empty find": { action: "find", query: "" },
  "no place ID": { action: "photo" },
  "a place ID that changes the path": { action: "photo", placeId: "../../v1/places:searchText" },
  "a place ID with a query string": { action: "photo", placeId: `${PLACE}?fields=*` },
  "a list": [SEARCH],
})) {
  await refused(`${label} is a bad request`, 400, "bad_request", body);
}
await refused("a body that isn't JSON is a bad request", 400, "bad_request", null, { raw: "{" });

await test("a bad request isn't counted against the person", async () => {
  assert.deepEqual((await run({})).counted, []);
});

await test("the caller can't choose Google's fields, page size or address", async () => {
  const r = await run({ ...SEARCH, fields: "*", pageSize: 20, url: "https://evil.example", languageCode: "xx" });
  assert.deepEqual(r.calls[0].body, { textQuery: "kopi", regionCode: "my", languageCode: "en", pageSize: 5 });
  assert.equal(r.calls[0].headers.get("X-Goog-FieldMask"), "places.id,places.displayName,places.formattedAddress,places.photos");
  for (const call of r.calls) assert.equal(new URL(call.url).host, "places.googleapis.com");
});

// ---------- 3. Search ----------
await test("search returns name, address, photo and the photo's credit", async () => {
  const r = await run({ action: "search", query: "  kopi   ria\n" });
  assert.equal(r.status, 200);
  assert.equal(r.calls[0].body.textQuery, "kopi ria", "spaces and newlines are tidied");
  assert.deepEqual(r.json, {
    places: [
      {
        placeId: "place-one-0001",
        name: "Kopi One",
        address: "1 Jalan A, 47300 Petaling Jaya, Selangor, Malaysia",
        photo: {
          uri: "https://lh3.googleusercontent.com/photo1",
          attributions: [{ name: "Taker 1", uri: "https://maps.google.com/maps/contrib/1" }],
        },
      },
      { placeId: "place-two-0002", name: "Kopi Two", address: null, photo: null },
    ],
  });
});

await test("search asks for small photos, one per place", async () => {
  const media = (await run(SEARCH)).calls.filter((c) => c.url.includes("/media?"));
  assert.equal(media.length, 1);
  assert.match(media[0].url, /maxWidthPx=160/);
  assert.match(media[0].url, /skipHttpRedirect=true/);
});

await test("one broken photo doesn't lose the search results", async () => {
  const r = await run(SEARCH, { google: fakeGoogle((url) => (url.includes("/media?") ? new Response("no", { status: 500 }) : undefined)) });
  assert.equal(r.status, 200);
  assert.equal(r.json.places.length, 2);
  assert.equal(r.json.places[0].photo, null);
});

await test("nothing found is an empty list, not an error", async () => {
  const r = await run(SEARCH, { google: fakeGoogle(() => Response.json({})) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { places: [] });
});

await test("names in other scripts can be searched", async () => {
  assert.equal((await run({ action: "search", query: "茶室 café" })).calls[0].body.textQuery, "茶室 café");
});

// ---------- 4. Find (Fortune Teller cards) ----------
await test("find looks in Malaysia and returns the first place with its photo", async () => {
  const r = await run({ action: "find", query: "Putrajaya Lake" });
  assert.equal(r.status, 200);
  assert.equal(r.calls[0].body.textQuery, "Putrajaya Lake Malaysia");
  assert.equal(r.calls[0].body.pageSize, 1);
  assert.equal(r.calls[0].headers.get("X-Goog-FieldMask"), "places.id,places.photos");
  assert.deepEqual(r.json, {
    placeId: "place-one-0001",
    photo: {
      uri: "https://lh3.googleusercontent.com/photo1",
      attributions: [{ name: "Taker 1", uri: "https://maps.google.com/maps/contrib/1" }],
    },
  });
});

await test("find with no match says so without an error", async () => {
  const r = await run({ action: "find", query: "nowhere" }, { google: fakeGoogle(() => Response.json({ places: [] })) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { placeId: null, photo: null });
});

// ---------- 5. Photo of a linked place ----------
await test("photo returns a large photo and its credit for a place ID", async () => {
  const r = await run({ action: "photo", placeId: PLACE });
  assert.equal(r.status, 200);
  assert.equal(r.calls[0].url, `https://places.googleapis.com/v1/places/${PLACE}`);
  assert.equal(r.calls[0].headers.get("X-Goog-FieldMask"), "photos");
  assert.match(r.calls[1].url, /maxWidthPx=800/);
  assert.deepEqual(r.json, {
    photo: {
      uri: "https://lh3.googleusercontent.com/photo7",
      attributions: [{ name: "Taker 7", uri: "https://maps.google.com/maps/contrib/7" }],
    },
  });
});

await test("a place with no photo, or one Google no longer knows, gives no photo", async () => {
  const none = await run({ action: "photo", placeId: PLACE }, { google: fakeGoogle(() => Response.json({})) });
  assert.deepEqual([none.status, none.json], [200, { photo: null }]);
  const gone = await run({ action: "photo", placeId: PLACE }, { google: fakeGoogle(() => new Response("{}", { status: 404 })) });
  assert.deepEqual([gone.status, gone.json], [200, { photo: null }]);
});

await test("a photo link that isn't https is dropped", async () => {
  const google = fakeGoogle((url) => (url.includes("/media?") ? Response.json({ photoUri: "javascript:alert(1)" }) : undefined));
  assert.deepEqual((await run({ action: "photo", placeId: PLACE }, { google })).json, { photo: null });
});

await test("a credit link that isn't https is dropped but the name stays", async () => {
  const google = fakeGoogle((url) =>
    url.includes("/media?")
      ? undefined
      : Response.json({ photos: [{ name: `places/${PLACE}/photos/p`, authorAttributions: [{ displayName: "A", uri: "javascript:x" }] }] }),
  );
  assert.deepEqual((await run({ action: "photo", placeId: PLACE }, { google })).json.photo.attributions, [{ name: "A", uri: null }]);
});

// ---------- 6. Daily limit ----------
await test("each action counts the most Google lookups it can cause", async () => {
  assert.deepEqual(UNITS, { search: 6, find: 2, photo: 1 });
  assert.deepEqual((await run(SEARCH)).counted, [["user-1", "2026-12-28", 6]], "the day is Malaysia's");
  assert.deepEqual((await run({ action: "find", query: "a" })).counted[0][2], 2);
  assert.deepEqual((await run({ action: "photo", placeId: PLACE })).counted[0][2], 1);
});

await test("the last allowed lookup works, the next is refused before Google is called", async () => {
  assert.equal(DAILY_UNITS, 200);
  assert.equal((await run(SEARCH, { used: 200 })).status, 200);
  const over = await run(SEARCH, { used: 201 });
  assert.deepEqual([over.status, over.json, over.calls.length], [429, { error: "daily_limit" }, 0]);
});

await refused("if the counter can't be reached, nothing is spent", 500, "server_error", SEARCH, { used: null });

await test("the usage day turns over at midnight in Malaysia", () => {
  assert.equal(usageDay(new Date("2026-12-27T15:59:59Z")), "2026-12-27");
  assert.equal(usageDay(new Date("2026-12-27T16:00:00Z")), "2026-12-28");
});

// ---------- 7. The key stays inside ----------
await refused("no key set yet is a clear 503", 503, "places_not_set_up", SEARCH, { key: "" });

await test("the key goes to Google in a header, never in an address", async () => {
  for (const body of [SEARCH, { action: "find", query: "a" }, { action: "photo", placeId: PLACE }]) {
    const r = await run(body);
    assert.ok(r.calls.length > 0);
    for (const call of r.calls) {
      assert.equal(call.headers.get("X-Goog-Api-Key"), KEY);
      assert.ok(!call.url.includes(KEY));
    }
    assert.ok(!r.text.includes(KEY));
  }
});

await test("Google's own error text, which can name the key, never comes back", async () => {
  const leak = JSON.stringify({ error: { message: `API key ${KEY} is not authorized` } });
  for (const [status, expected, code] of [
    [400, 502, "places_unavailable"],
    [403, 502, "places_unavailable"],
    [429, 503, "places_busy"],
    [500, 502, "places_unavailable"],
  ] as const) {
    const r = await run(SEARCH, { google: fakeGoogle(() => new Response(leak, { status })) });
    assert.deepEqual([r.status, r.json], [expected, { error: code }]);
  }
});

await test("a photo link that carries the key is dropped", async () => {
  const google = fakeGoogle((url) => (url.includes("/media?") ? Response.json({ photoUri: `https://places.googleapis.com/x?key=${KEY}` }) : undefined));
  const r = await run({ action: "photo", placeId: PLACE }, { google });
  assert.deepEqual(r.json, { photo: null });
});

await test("a slow Google is a 504, a lost connection a 502", async () => {
  const slow = fakeGoogle(() => { throw new DOMException("timed out", "TimeoutError"); });
  assert.deepEqual([(await run(SEARCH, { google: slow })).status], [504]);
  const lost = fakeGoogle(() => { throw new TypeError("network"); });
  assert.deepEqual((await run(SEARCH, { google: lost })).json, { error: "places_unavailable" });
});

console.log(`places-proxy handler.check.ts: ${passed} test cases passed`);
