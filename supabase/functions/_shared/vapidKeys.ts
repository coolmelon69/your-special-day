/**
 * Push (VAPID) keys that the sender makes and keeps itself.
 *
 * The first time a key is needed, a fresh P-256 pair is made with WebCrypto
 * and saved in public.push_vapid_keys, a one-row table only the service role
 * can read. After that the saved pair is always reused, because a new pair
 * would silently break every phone that already turned notifications on.
 * The app only ever gets the public half.
 *
 * No imports: runs in the Edge Function (Deno) and under plain node
 * (checked by src/utils/vapidStore.check.ts).
 */

export interface VapidKeyPair {
  /** base64url, 65-byte uncompressed P-256 point. Safe to hand to the app. */
  publicKey: string;
  /** base64url, 32 bytes. Never leaves the server. */
  privateKey: string;
}

export interface VapidStore {
  load: () => Promise<VapidKeyPair | null>;
  /** Saves the pair only if none is saved yet; never replaces an existing one. */
  insertIfAbsent: (keys: VapidKeyPair) => Promise<void>;
}

/** The contact push services see. The site itself, so no one's email is shared. */
export const DEFAULT_VAPID_SUBJECT = "https://special-day-alpha.vercel.app";

const toBase64Url = (bytes: Uint8Array): string => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (s: string): Uint8Array => {
  const padded = (s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export const generateVapidKeyPair = async (): Promise<VapidKeyPair> => {
  const subtle = globalThis.crypto.subtle;
  const pair = (await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const raw = new Uint8Array(await subtle.exportKey("raw", pair.publicKey));
  const jwk = await subtle.exportKey("jwk", pair.privateKey);
  if (!jwk.d) throw new Error("could not export the private key");
  // JWK "d" is already base64url; normalise to exactly 32 bytes.
  const d = fromBase64Url(jwk.d);
  const d32 = new Uint8Array(32);
  d32.set(d, 32 - d.length);
  return { publicKey: toBase64Url(raw), privateKey: toBase64Url(d32) };
};

/** The saved pair, or a new one saved now. Two callers at once end on the same pair. */
export const ensureVapidKeys = async (
  store: VapidStore,
  generate: () => Promise<VapidKeyPair> = generateVapidKeyPair,
): Promise<VapidKeyPair> => {
  const existing = await store.load();
  if (existing) return existing;
  await store.insertIfAbsent(await generate());
  // Read back rather than trusting our own pair: if another call saved first, theirs wins.
  const saved = await store.load();
  if (!saved) throw new Error("push keys could not be saved");
  return saved;
};

export const isPublicKeyRequest = (body: unknown): boolean =>
  !!body && typeof body === "object" && (body as Record<string, unknown>).kind === "vapid_public_key";
