/**
 * Self-check for the browser side of diary push. No test framework:
 *   node src/utils/pushSupport.check.ts
 *
 * Written BEFORE `pushSupport.ts` existed (his rule: test first). The module is
 * client-free on purpose (no React, no Supabase import), so plain `node` runs
 * the shipped logic here.
 */
import {
  isIOSDevice,
  notifyPartnerOfEntry,
  pushSupport,
  subscriptionToRow,
  urlBase64ToUint8Array,
} from "./pushSupport.ts";

let failures = 0;
let total = 0;
const assert = (label: string, condition: boolean) => {
  total++;
  if (!condition) {
    failures++;
    console.error(`FAIL: ${label}`);
  }
};

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP_MODE =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";

// ── device detection ─────────────────────────────────────────────────────────
assert("iPhone is iOS", isIOSDevice(IPHONE, 5));
assert("iPad in desktop mode (Mac UA + touch) is iOS", isIOSDevice(IPAD_DESKTOP_MODE, 5));
assert("a real Mac (no touch) is not iOS", !isIOSDevice(IPAD_DESKTOP_MODE, 0));
assert("Android is not iOS", !isIOSDevice(ANDROID, 5));

// ── what the Notify me button should offer ──────────────────────────────────
const full = {
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  permission: "default" as NotificationPermission,
  isIOS: false,
  isStandalone: false,
};
assert("Android Chrome can turn it on straight away", pushSupport(full) === "ready");
assert(
  "iPhone in Safari must add to Home Screen first",
  pushSupport({ ...full, isIOS: true, hasPushManager: false, hasNotification: false }) === "needs-install",
);
assert(
  "iPhone opened from the Home Screen can turn it on",
  pushSupport({ ...full, isIOS: true, isStandalone: true }) === "ready",
);
assert(
  "an old iPhone (no push even from Home Screen) is unsupported",
  pushSupport({ ...full, isIOS: true, isStandalone: true, hasPushManager: false }) === "unsupported",
);
assert("a blocked permission says so", pushSupport({ ...full, permission: "denied" }) === "blocked");
assert("a browser with no service worker is unsupported", pushSupport({ ...full, hasServiceWorker: false }) === "unsupported");

// ── VAPID key decoding ──────────────────────────────────────────────────────
// A real-shaped public key: 65 bytes, uncompressed P-256 point (starts 0x04).
const bytes = new Uint8Array(65);
bytes[0] = 4;
for (let i = 1; i < 65; i++) bytes[i] = (i * 37) % 256;
const b64url = Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decoded = urlBase64ToUint8Array(b64url);
assert("decodes a base64url VAPID key to 65 bytes", decoded.length === 65);
assert("decoded bytes match", decoded.every((b, i) => b === bytes[i]));

// ── subscription to table row ───────────────────────────────────────────────
const good = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  keys: { p256dh: "BPk", auth: "xyz" },
};
const row = subscriptionToRow(good);
assert("keeps endpoint and both keys", row?.endpoint === good.endpoint && row?.p256dh === "BPk" && row?.auth === "xyz");
assert("refuses a non-https endpoint", subscriptionToRow({ ...good, endpoint: "http://evil.example/x" }) === null);
assert("refuses missing keys", subscriptionToRow({ endpoint: good.endpoint, keys: {} }) === null);
assert("refuses junk", subscriptionToRow(null) === null && subscriptionToRow({}) === null);

// ── after a save: ping the partner, never break the save ─────────────────────
const run = async () => {
  const calls: { name: string; body: unknown }[] = [];
  const invoke = async (name: string, opts: { body: unknown }) => {
    calls.push({ name, body: opts.body });
    return { error: null };
  };
  await notifyPartnerOfEntry({ id: "e1", coupleId: "c1" }, invoke);
  assert(
    "a couple entry asks the sender to notify the partner",
    calls.length === 1 &&
      calls[0].name === "notify-partner" &&
      JSON.stringify(calls[0].body) === JSON.stringify({ kind: "diary_entry", id: "e1" }),
  );

  calls.length = 0;
  await notifyPartnerOfEntry({ id: "e2", coupleId: null }, invoke);
  assert("a solo entry calls nothing", calls.length === 0);

  let threw = false;
  try {
    await notifyPartnerOfEntry({ id: "e3", coupleId: "c1" }, async () => {
      throw new Error("offline");
    });
  } catch {
    threw = true;
  }
  assert("a failed ping never throws into the save", !threw);

  let threwNoClient = false;
  try {
    await notifyPartnerOfEntry({ id: "e4", coupleId: "c1" }, null);
  } catch {
    threwNoClient = true;
  }
  assert("no Supabase client (signed out / env missing) is a quiet no-op", !threwNoClient);

  console.log(`${total - failures}/${total} push support checks passed`);
  if (failures > 0) process.exit(1);
};

run().catch((err) => {
  console.error("FAIL: pushSupport.check threw", err);
  process.exit(1);
});
