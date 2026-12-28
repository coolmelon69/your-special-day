/**
 * Tests that the server, not the phone, decides what a stop drops. Written
 * before the change.
 *
 *   node src/utils/serverDrops.check.ts
 *
 * The database half is tested by sql/server-drops/run-local.sh. This is the
 * site's half: it sends which stop and nothing else, shows what the server
 * says, and still works on a weak signal. It also keeps the lists the database
 * now holds a copy of in step with the ones here.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CHECKPOINT_ITEM_MAP, COINS_BY_RARITY, ITEM_POOL, RARE_CHANCE, RARE_POOL } from "./pokeItems.ts";

const read = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const code = walk("src").filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".check.ts"));
const sql = read("sql/server-drops/2026-12-28-server-drops.sql");
/** my_drop_stops was replaced by this one, so this holds the list in use. */
const stopsSql = read("sql/stop-order/2026-12-28-stop-order.sql");
const offers = await import("./dropOffers.ts").catch(() => null);

let failed = 0;
let passed = 0;
const test = (label: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`  ok    ${label}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL  ${label}\n        ${(error as Error).message.split("\n")[0]}`);
  }
};

const OFFER = { source: "7:00PM-Barbecue", slug: "lucky-egg", rarity: "common" as const };
const WON = { slug: "shiny-charm", rarity: "rare", coins: 55, new: true };

// ─── what is sent ───
test("nothing in the site sends an item or a rarity to be banked", () => {
  const senders = code.filter((f) => /p_rarity|p_slug:\s*(op|drop)?\.?slug,\s*p_rarity|["']record_drop["']/.test(read(f)));
  assert.deepEqual(senders, []);
});
test("a claim sends the stop and nothing else", () => {
  const calls = code.flatMap((f) => [...read(f).matchAll(/rpc\(\s*["']claim_drop["']\s*,\s*(\{[^}]*\})/g)].map((m) => m[1].replace(/\s/g, "")));
  assert.ok(calls.length > 0, "claim_drop is never called");
  for (const call of calls) assert.match(call, /^\{p_source:[\w.]+,?\}$/);
});
test("the phone only rolls for someone who isn't signed in", () => {
  const context = read("src/contexts/AdventureContext.tsx");
  assert.match(context, /if \(!user\) return \{ drop: rollDrop\(/);
  assert.equal(context.match(/rollDrop\(/g)?.length, 1);
});

// ─── what is shown ───
test("what the server says is what is shown, whatever the phone expected", () => {
  assert.deepEqual(offers!.settleClaim({ data: WON, error: null, status: 200 }, OFFER), {
    status: "won", drop: { slug: "shiny-charm", rarity: "rare", coins: 55 },
  });
});
test("a no from the server shows no item", () => {
  assert.deepEqual(offers!.settleClaim({ data: null, error: null, status: 200 }, OFFER), { status: "refused" });
  assert.deepEqual(offers!.settleClaim({ data: null, error: { message: "bad" }, status: 400 }, OFFER), { status: "refused" });
});
test("an answer that makes no sense is a no", () => {
  for (const data of [true, "x", {}, { slug: "x", rarity: "legendary", coins: 1 }, { slug: 3, rarity: "rare", coins: 1 }]) {
    assert.deepEqual(offers!.settleClaim({ data, error: null, status: 200 }, OFFER), { status: "refused" });
  }
});

// ─── weak signal ───
test("no signal: the item the server already gave this phone is shown, and waits", () => {
  assert.deepEqual(offers!.settleClaim(null, OFFER), { status: "waiting", offer: OFFER });
  assert.deepEqual(offers!.settleClaim({ data: null, error: { message: "Failed to fetch" }, status: 0 }, OFFER), { status: "waiting", offer: OFFER });
});
test("a busy server or a lapsed sign-in waits too, rather than losing it", () => {
  for (const status of [401, 408, 429, 500, 503]) {
    assert.equal(offers!.settleClaim({ data: null, error: { message: "x" }, status }, OFFER).status, "waiting", String(status));
  }
});
test("no signal and nothing given yet: it still waits, with no item made up", () => {
  assert.deepEqual(offers!.settleClaim(null, null), { status: "waiting", offer: null });
});
test("offers are read safely from the server or the phone's storage", () => {
  assert.deepEqual(offers!.parseOffers([OFFER, { source: 1 }, null, { ...OFFER, rarity: "legendary" }]), [OFFER]);
  assert.deepEqual(offers!.parseOffers(JSON.stringify([OFFER])), [OFFER]);
  for (const bad of [null, undefined, "", "{", {}, 4]) assert.deepEqual(offers!.parseOffers(bad), []);
});
test("the phone asks ahead, and keeps each person's offers apart", () => {
  const sync = read("src/utils/offlineSync.ts");
  assert.match(sync, /rpc\(\s*["']my_drop_offers["']/);
  assert.match(sync, /ysd-drop-offers:/);
  assert.match(read("src/contexts/AdventureContext.tsx"), /refreshDropOffers\(user\.id\)/);
});
test("a queued drop goes by its stop, so ones saved by the old site still land", () => {
  const drop = read("src/utils/offlineSync.ts").match(/ {2}drop: asOwner\(userId, async \(op\) => \{[\s\S]*?\n {2}\}\),/)?.[0] ?? "";
  assert.match(drop, /claim_drop/);
  assert.match(drop, /op\.source/);
  assert.doesNotMatch(drop, /op\.(slug|rarity)/);
});
test("the reveal can be closed when there is no item to show", () => {
  const modal = read("src/components/PokeStopRevealModal.tsx");
  assert.match(modal, /note\?: string \| null/);
  assert.match(modal, /disabled=\{!isCoinsOnly && !item && !note\}/);
  for (const page of ["src/pages/StampsPage.tsx", "src/components/TimelineSection.tsx"]) {
    assert.match(read(page), /note=\{pendingReveal\.note\}/, page);
  }
});

// ─── the database's copies ───
test("the built-in stops in the database are the ones in the site", () => {
  const list = read("src/components/TimelineSection.tsx").match(/export const initialItinerary[\s\S]*?\n\];/)?.[0] ?? "";
  const site = [...list.matchAll(/time: "([^"]+)",\s*title: "([^"]+)"/g)].map((m) => `${m[1]}-${m[2]}`);
  const db = [...stopsSql.matchAll(/\(\d+(?:::bigint)?, '(\d+:\d\d [AP]M)', '([^']+)'\)/g)].map((m) => `${m[1]}-${m[2]}`);
  assert.equal(site.length, 6);
  assert.deepEqual(db, site);
  assert.equal(list.match(/location: \{/g)?.length, 6, "the database takes it that every built-in stop has a place");
});
test("so are the items", () => {
  const array = (name: string) => sql.match(new RegExp(`${name} +text\\[\\] := array\\[([^\\]]*)\\]`))?.[1].match(/[a-z-]+/g) ?? [];
  assert.deepEqual(array("v_common"), ITEM_POOL);
  assert.deepEqual(array("v_rares"), RARE_POOL);
  const titles = sql.match(/array_position\(array\[([^\]]*)\], x\.title\)/)?.[1].match(/'([^']+)'/g)?.map((t) => t.slice(1, -1));
  assert.deepEqual(titles, Object.keys(CHECKPOINT_ITEM_MAP));
});
test("so are the odds and coins it falls back on", () => {
  assert.equal(Number(sql.match(/'rare_chance'[^)]*\)\), (\d+)\) \/ 100\.0/)?.[1]), RARE_CHANCE * 100);
  const pay = sql.match(/case v_rarity when 'rare' then (\d+) else (\d+) end/);
  assert.deepEqual([Number(pay?.[1]), Number(pay?.[2])], [COINS_BY_RARITY.rare, COINS_BY_RARITY.common]);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
