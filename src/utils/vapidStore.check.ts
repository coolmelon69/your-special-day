/**
 * Self-check for push keys that Supabase makes and keeps itself:
 *   node src/utils/vapidStore.check.ts
 *
 * Written BEFORE supabase/functions/_shared/vapidKeys.ts existed (his rule:
 * test first). The sender makes its own key pair the first time it's needed,
 * keeps the private half in a table only the service role can read, and hands
 * the app only the public half. Nobody ever copies a key by hand.
 */
import {
  DEFAULT_VAPID_SUBJECT,
  ensureVapidKeys,
  generateVapidKeyPair,
  isPublicKeyRequest,
  type VapidKeyPair,
  type VapidStore,
} from "../../supabase/functions/_shared/vapidKeys.ts";
import { readPublicKey } from "./pushSupport.ts";

let failures = 0;
let total = 0;
const assert = (label: string, condition: boolean) => {
  total++;
  if (!condition) {
    failures++;
    console.error(`FAIL: ${label}`);
  }
};

const bytes = (b64url: string) => new Uint8Array(Buffer.from(b64url, "base64url"));
const B64URL = /^[A-Za-z0-9_-]+$/;

/** A fake table: one row at most, like the singleton key store. */
const memoryStore = (): VapidStore & { inserts: number } => {
  let row: VapidKeyPair | null = null;
  const store = {
    inserts: 0,
    load: async () => row,
    insertIfAbsent: async (keys: VapidKeyPair) => {
      store.inserts++;
      // Give the other caller a chance to race us.
      await new Promise((r) => setTimeout(r, 5));
      if (!row) row = keys;
    },
  };
  return store;
};

const run = async () => {
  // ── a fresh pair has the shape web-push and the browser need ────────────────
  const pair = await generateVapidKeyPair();
  assert("public key is base64url", B64URL.test(pair.publicKey));
  assert("public key is a 65-byte uncompressed P-256 point", bytes(pair.publicKey).length === 65 && bytes(pair.publicKey)[0] === 4);
  assert("private key is base64url", B64URL.test(pair.privateKey));
  assert("private key is 32 bytes", bytes(pair.privateKey).length === 32);
  const other = await generateVapidKeyPair();
  assert("each pair is new", other.privateKey !== pair.privateKey);

  // ── the two halves really belong together (sign with one, verify with other) ─
  {
    const pub = bytes(pair.publicKey);
    const jwk = {
      kty: "EC",
      crv: "P-256",
      x: Buffer.from(pub.slice(1, 33)).toString("base64url"),
      y: Buffer.from(pub.slice(33, 65)).toString("base64url"),
      d: pair.privateKey,
      ext: true,
    };
    const subtle = globalThis.crypto.subtle;
    const signKey = await subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const verifyKey = await subtle.importKey("raw", pub, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const msg = new TextEncoder().encode("diary push");
    const sig = await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signKey, msg);
    const ok = await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verifyKey, sig, msg);
    assert("private and public halves match (signature verifies)", ok);
  }

  // ── made once, then reused ──────────────────────────────────────────────────
  {
    const store = memoryStore();
    const first = await ensureVapidKeys(store);
    const second = await ensureVapidKeys(store);
    assert("first call makes and saves a pair", store.inserts === 1);
    assert("later calls reuse the saved pair", second.privateKey === first.privateKey && store.inserts === 1);
  }
  {
    const store = memoryStore();
    const [a, b] = await Promise.all([ensureVapidKeys(store), ensureVapidKeys(store)]);
    assert("two calls at once end up on the same pair (no split keys)", a.publicKey === b.publicKey && a.privateKey === b.privateKey);
  }
  {
    const saved = await generateVapidKeyPair();
    let generated = 0;
    const store: VapidStore = { load: async () => saved, insertIfAbsent: async () => {} };
    const got = await ensureVapidKeys(store, async () => {
      generated++;
      return generateVapidKeyPair();
    });
    assert("an existing pair is never replaced (phones keep working)", got.publicKey === saved.publicKey && generated === 0);
  }
  {
    const store: VapidStore = { load: async () => null, insertIfAbsent: async () => {} };
    let threw = false;
    try {
      await ensureVapidKeys(store);
    } catch {
      threw = true;
    }
    assert("a store that won't save is an error, not a silent new pair each time", threw);
  }

  // ── what the app may ask for ────────────────────────────────────────────────
  assert("the app can ask for the public key", isPublicKeyRequest({ kind: "vapid_public_key" }));
  assert("a diary ping is not a key request", !isPublicKeyRequest({ kind: "diary_entry", id: "x" }));
  assert("junk is not a key request", !isPublicKeyRequest(null) && !isPublicKeyRequest("vapid_public_key"));

  // ── the subject Apple and Google see: the site, not anyone's email ──────────
  assert("default subject is the site's https address", DEFAULT_VAPID_SUBJECT.startsWith("https://") && !DEFAULT_VAPID_SUBJECT.includes("@"));

  // ── the app's side: only a real public key is used ──────────────────────────
  assert("app reads the public key from the sender's answer", readPublicKey({ publicKey: pair.publicKey }) === pair.publicKey);
  assert("app refuses an answer without a key", readPublicKey({}) === null && readPublicKey(null) === null);
  assert("app refuses a key of the wrong size", readPublicKey({ publicKey: "AAAA" }) === null);
  assert("app never accepts a private key by mistake", readPublicKey({ publicKey: pair.privateKey }) === null);

  console.log(`${total - failures}/${total} push key store checks passed`);
  if (failures > 0) process.exit(1);
};

run().catch((err) => {
  console.error("FAIL: vapidStore.check threw", err);
  process.exit(1);
});
