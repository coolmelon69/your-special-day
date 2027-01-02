/**
 * Self-check for the partner push sender. No test framework:
 *   node src/utils/diaryPush.check.ts
 *
 * Written BEFORE `supabase/functions/_shared/diaryPush.ts` existed (his rule:
 * test first). It imports the real module the Edge Function ships, so what
 * passes here is what runs on Supabase. The database and the push service are
 * handed in as plain functions, which is how the Edge Function wires them too.
 */
import {
  DIARY_PUSH_WINDOW_MS,
  buildDiaryPushPayload,
  handleNotify,
  isGoneStatus,
  partnerOf,
  shouldNotify,
  type NotifyDeps,
  type PushSubscriptionRow,
} from "../../supabase/functions/_shared/diaryPush.ts";

let failures = 0;
let total = 0;
const assert = (label: string, condition: boolean) => {
  total++;
  if (!condition) {
    failures++;
    console.error(`FAIL: ${label}`);
  }
};

const NOW = Date.parse("2026-12-20T08:00:00Z");
const A = "user-a";
const B = "user-b";
const COUPLE = { id: "couple-1", owner_id: A, partner_id: B };

// ── partnerOf ────────────────────────────────────────────────────────────────
assert("owner's partner is the partner", partnerOf(COUPLE, A) === B);
assert("partner's partner is the owner", partnerOf(COUPLE, B) === A);
assert("outsider has no partner", partnerOf(COUPLE, "user-c") === null);
assert(
  "a couple still waiting for its partner has no one to notify",
  partnerOf({ id: "c", owner_id: A, partner_id: null }, A) === null,
);
assert("a missing couple has no one to notify", partnerOf(null, A) === null);

// ── shouldNotify ─────────────────────────────────────────────────────────────
const entry = (over: Partial<{ user_id: string; couple_id: string | null; created_at: string }> = {}) => ({
  id: "entry-1",
  user_id: A,
  couple_id: COUPLE.id,
  created_at: new Date(NOW - 5_000).toISOString(),
  ...over,
});
assert("author's fresh couple entry notifies", shouldNotify(entry(), A, NOW));
assert("someone else's entry never notifies", !shouldNotify(entry(), B, NOW));
assert("a solo entry has no partner to notify", !shouldNotify(entry({ couple_id: null }), A, NOW));
assert(
  "an old entry does not notify (stops replays)",
  !shouldNotify(entry({ created_at: new Date(NOW - DIARY_PUSH_WINDOW_MS - 1).toISOString() }), A, NOW),
);
assert("a missing entry does not notify", !shouldNotify(null, A, NOW));
assert("the window is a few minutes, not hours", DIARY_PUSH_WINDOW_MS >= 5 * 60_000 && DIARY_PUSH_WINDOW_MS <= 60 * 60_000);

// ── payload: says who, never what ───────────────────────────────────────────
const p = buildDiaryPushPayload("Shafeeq");
assert("title names a diary entry", p.title === "New diary entry");
assert("body names the author", p.body === "From Shafeeq");
assert("tap opens the diary", p.url === "/diary");
assert("same tag so a burst of entries stacks into one notification", p.tag === "diary-entry");
assert("blank name falls back kindly", buildDiaryPushPayload("   ").body === "From your partner");
assert("missing name falls back kindly", buildDiaryPushPayload(null).body === "From your partner");
assert("very long names are cut", buildDiaryPushPayload("x".repeat(200)).body.length <= 45);

// ── gone subscriptions ──────────────────────────────────────────────────────
assert("410 means the phone unsubscribed", isGoneStatus(410));
assert("404 means the address is gone", isGoneStatus(404));
assert("429 is a slow-down, keep it", !isGoneStatus(429));
assert("500 is a push-service hiccup, keep it", !isGoneStatus(500));

// ── handleNotify end to end, with fake database and push service ─────────────
type World = {
  entry: ReturnType<typeof entry> | null;
  claimed: Set<string>;
  subs: PushSubscriptionRow[];
  sent: { endpoint: string; payload: string }[];
  deleted: string[];
  statusFor: Record<string, number>;
};

const makeWorld = (over: Partial<World> = {}): World => ({
  entry: entry(),
  claimed: new Set(),
  subs: [
    { id: "s1", user_id: B, endpoint: "https://push.example/b-phone", p256dh: "k1", auth: "a1" },
    { id: "s2", user_id: B, endpoint: "https://push.example/b-laptop", p256dh: "k2", auth: "a2" },
    { id: "s3", user_id: A, endpoint: "https://push.example/a-phone", p256dh: "k3", auth: "a3" },
  ],
  sent: [],
  deleted: [],
  statusFor: {},
  ...over,
});

const depsFor = (w: World): NotifyDeps => ({
  now: () => NOW,
  loadEntry: async (id) => (w.entry && w.entry.id === id ? w.entry : null),
  claimEvent: async (kind, refId) => {
    const key = `${kind}:${refId}`;
    if (w.claimed.has(key)) return false;
    w.claimed.add(key);
    return true;
  },
  loadCouple: async (id) => (id === COUPLE.id ? COUPLE : null),
  loadDisplayName: async (userId) => (userId === A ? "Shafeeq" : "Partner"),
  loadSubscriptions: async (userId) => w.subs.filter((s) => s.user_id === userId),
  sendPush: async (sub, payload) => {
    w.sent.push({ endpoint: sub.endpoint, payload });
    return { status: w.statusFor[sub.endpoint] ?? 201 };
  },
  deleteSubscription: async (id) => {
    w.deleted.push(id);
  },
});

const run = async () => {
  {
    const w = makeWorld();
    const r = await handleNotify(depsFor(w), A, { kind: "diary_entry", id: "entry-1" });
    assert("sends to every one of the partner's devices", w.sent.length === 2);
    assert("never sends to the author", !w.sent.some((s) => s.endpoint.includes("a-phone")));
    const body = JSON.parse(w.sent[0]?.payload ?? "{}");
    assert("payload carries the author's name", body.body === "From Shafeeq");
    assert("payload keeps the entry text off the lock screen", !JSON.stringify(body).includes("dear diary"));
    assert("reports what it sent", r.status === "sent" && r.sent === 2);
  }
  {
    const w = makeWorld();
    const asked: string[] = [];
    const deps = { ...depsFor(w), hasGift: async (id: string) => (asked.push(id), true) };
    await handleNotify(deps, A, { kind: "diary_entry", id: "entry-1" });
    const body = JSON.parse(w.sent[0]?.payload ?? "{}");
    assert("a page with a gift says so, and never which one", body.body === "From Shafeeq, with a gift" && asked[0] === "entry-1");
  }
  {
    const w = makeWorld();
    const deps = { ...depsFor(w), hasGift: async () => { throw new Error("no such table"); } };
    const r = await handleNotify(deps, A, { kind: "diary_entry", id: "entry-1" });
    assert("the notification still goes when gifts can't be read", r.status === "sent" && JSON.parse(w.sent[0]?.payload ?? "{}").body === "From Shafeeq");
  }
  {
    const w = makeWorld();
    w.entry = { ...entry(), body: "dear diary secret" } as World["entry"];
    await handleNotify(depsFor(w), A, { kind: "diary_entry", id: "entry-1" });
    assert("entry body never reaches the push service", !w.sent.some((s) => s.payload.includes("secret")));
  }
  {
    const w = makeWorld();
    await handleNotify(depsFor(w), A, { kind: "diary_entry", id: "entry-1" });
    const again = await handleNotify(depsFor(w), A, { kind: "diary_entry", id: "entry-1" });
    assert("a second call for the same entry sends nothing", w.sent.length === 2 && again.status === "already-sent");
  }
  {
    const w = makeWorld();
    const r = await handleNotify(depsFor(w), B, { kind: "diary_entry", id: "entry-1" });
    assert("the partner can't trigger a push for the author's entry", w.sent.length === 0 && r.status === "skipped");
    assert("a refused call doesn't use up the entry's one push", w.claimed.size === 0);
  }
  {
    const w = makeWorld();
    const r = await handleNotify(depsFor(w), A, { kind: "diary_entry", id: "nope" });
    assert("unknown entry sends nothing", w.sent.length === 0 && r.status === "skipped");
  }
  {
    const w = makeWorld();
    const r = await handleNotify(depsFor(w), A, { kind: "reaction", id: "entry-1" } as never);
    assert("kinds not built yet are refused", w.sent.length === 0 && r.status === "bad-request");
  }
  {
    const w = makeWorld();
    const r = await handleNotify(depsFor(w), A, { kind: "diary_entry" } as never);
    assert("a call with no id is refused", w.sent.length === 0 && r.status === "bad-request");
  }
  {
    const w = makeWorld({ subs: [] });
    const r = await handleNotify(depsFor(w), A, { kind: "diary_entry", id: "entry-1" });
    assert("partner with notifications off: nothing sent, no error", w.sent.length === 0 && r.status === "sent" && r.sent === 0);
  }
  {
    const w = makeWorld({ statusFor: { "https://push.example/b-laptop": 410 } });
    const r = await handleNotify(depsFor(w), A, { kind: "diary_entry", id: "entry-1" });
    assert("a gone device is removed", w.deleted.length === 1 && w.deleted[0] === "s2");
    assert("a gone device doesn't count as sent", r.status === "sent" && r.sent === 1);
  }
  {
    const w = makeWorld({ statusFor: { "https://push.example/b-laptop": 500 } });
    await handleNotify(depsFor(w), A, { kind: "diary_entry", id: "entry-1" });
    assert("a push-service hiccup keeps the device", w.deleted.length === 0);
  }
  {
    const w = makeWorld();
    const deps = depsFor(w);
    deps.sendPush = async (sub, payload) => {
      if (sub.endpoint.includes("b-phone")) throw new Error("network down");
      w.sent.push({ endpoint: sub.endpoint, payload });
      return { status: 201 };
    };
    const r = await handleNotify(deps, A, { kind: "diary_entry", id: "entry-1" });
    assert("one device failing doesn't stop the others", w.sent.length === 1 && r.status === "sent" && r.sent === 1);
  }

  console.log(`${total - failures}/${total} diary push checks passed`);
  if (failures > 0) process.exit(1);
};

run().catch((err) => {
  console.error("FAIL: diaryPush.check threw", err);
  process.exit(1);
});
