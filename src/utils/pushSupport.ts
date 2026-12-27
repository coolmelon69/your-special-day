/**
 * Browser-side helpers for diary push. Client-free on purpose (no React, no
 * Supabase import) so `node src/utils/pushSupport.check.ts` runs the real code.
 */

export type PushAvailability = "ready" | "needs-install" | "blocked" | "unsupported";

export interface PushEnvironment {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  permission: NotificationPermission;
  isIOS: boolean;
  /** Opened from the Home Screen rather than a browser tab. */
  isStandalone: boolean;
}

/** iPhone, or an iPad that reports itself as a Mac (desktop mode) but has touch. */
export const isIOSDevice = (userAgent: string, maxTouchPoints: number): boolean =>
  /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);

/**
 * What the Notify me button can offer on this device.
 * iPhone only allows web push from a Home Screen web app (iOS 16.4+), so a
 * Safari tab gets "needs-install" rather than "unsupported".
 */
export const pushSupport = (env: PushEnvironment): PushAvailability => {
  if (env.isIOS && !env.isStandalone) return "needs-install";
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) return "unsupported";
  if (env.permission === "denied") return "blocked";
  return "ready";
};

/** Reads the live browser. Safe to call during render; never throws. */
export const readPushEnvironment = (): PushEnvironment => {
  const w = typeof window !== "undefined" ? window : undefined;
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  const standalone =
    !!w?.matchMedia?.("(display-mode: standalone)").matches ||
    (nav as Navigator & { standalone?: boolean } | undefined)?.standalone === true;
  return {
    hasServiceWorker: !!nav && "serviceWorker" in nav,
    hasPushManager: !!w && "PushManager" in w,
    hasNotification: !!w && "Notification" in w,
    permission: w && "Notification" in w ? Notification.permission : "default",
    isIOS: nav ? isIOSDevice(nav.userAgent, nav.maxTouchPoints ?? 0) : false,
    isStandalone: standalone,
  };
};

/** VAPID public keys are base64url; PushManager wants raw bytes. */
export const urlBase64ToUint8Array = (base64Url: string) => {
  const padded = (base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

export interface PushSubscriptionRowDraft {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Turns `subscription.toJSON()` into the columns push_subscriptions keeps. */
export const subscriptionToRow = (json: unknown): PushSubscriptionRowDraft | null => {
  if (!json || typeof json !== "object") return null;
  const j = json as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof j.endpoint !== "string" || !j.endpoint.startsWith("https://")) return null;
  const p256dh = j.keys?.p256dh;
  const auth = j.keys?.auth;
  if (typeof p256dh !== "string" || !p256dh || typeof auth !== "string" || !auth) return null;
  return { endpoint: j.endpoint, p256dh, auth };
};

type Invoke = (name: string, opts: { body: unknown }) => Promise<unknown>;

/**
 * After a diary entry saves, ask the notify-partner Edge Function to buzz the
 * partner. Fire and forget: the entry is already saved, so nothing here may
 * throw back into the save.
 */
export const notifyPartnerOfEntry = async (
  entry: { id: string; coupleId: string | null },
  invoke: Invoke | null,
): Promise<void> => {
  if (!entry.coupleId || !invoke) return;
  try {
    await invoke("notify-partner", { body: { kind: "diary_entry", id: entry.id } });
  } catch (err) {
    console.warn("Partner notification not sent:", err);
  }
};

const B64URL = /^[A-Za-z0-9_-]+$/;

/**
 * The public push key from the sender's answer, or null. A P-256 public key
 * is 65 bytes (87 base64url characters); anything else, including a 32-byte
 * private key sent by mistake, is refused.
 */
export const readPublicKey = (data: unknown): string | null => {
  if (!data || typeof data !== "object") return null;
  const key = (data as { publicKey?: unknown }).publicKey;
  if (typeof key !== "string" || key.length !== 87 || !B64URL.test(key)) return null;
  const bytes = urlBase64ToUint8Array(key);
  return bytes.length === 65 && bytes[0] === 4 ? key : null;
};
