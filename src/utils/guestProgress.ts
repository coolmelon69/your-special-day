/**
 * Stamps collected while signed out.
 *
 * With no account there is nowhere in the cloud to keep them, so this phone
 * does. They have their own key: the older "birthday-adventure-progress" copy
 * is also written while someone is signed in, so showing it to a signed-out
 * person could show them an account's stamps on a shared phone. It goes the
 * other way too: signing in never copies these into the account.
 *
 * Only which stops are done is saved, never their text, so a stop that is
 * reworded or removed shows as it is now.
 *
 * Client-free, so guestProgress.check.ts can run it under plain node.
 */
import { stopBaseKey } from "./stopKey.ts";

export const GUEST_PROGRESS_KEY = "birthday-adventure-guest-progress";

type GuestStop = {
  time: string;
  title: string;
  isActive: boolean;
  isPast: boolean;
  checkedAt?: string | null;
  /** What this stop was called when an older visit was saved. */
  formerly?: string;
};
type GuestStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** This browser's storage, or null where even asking for it throws. */
export const deviceStore = (): GuestStore | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

/**
 * Whether what's on screen may be written to the signed-out copy. Not before
 * the saved stamps have been read back: that write is what used to wipe them.
 */
export const shouldSaveGuestProgress = (now: { signedIn: boolean; guestStopsShown: boolean }): boolean =>
  !now.signedIn && now.guestStopsShown;

export const saveGuestProgress = (store: GuestStore | null, stops: GuestStop[]): void => {
  const done: Record<string, string> = {};
  for (const stop of stops) if (stop.isPast) done[stopBaseKey(stop)] = stop.checkedAt ?? "";
  const active = stops.find((stop) => stop.isActive && !stop.isPast);
  try {
    store?.setItem(GUEST_PROGRESS_KEY, JSON.stringify({ done, active: active ? stopBaseKey(active) : null }));
  } catch (error) {
    console.warn("Could not save stamps on this device:", error);
  }
};

/** The journey with this phone's signed-out stamps put back on it. */
export const loadGuestProgress = <T extends GuestStop>(store: GuestStore | null, journey: T[]): T[] => {
  let saved: { done?: unknown; active?: unknown } | null = null;
  try {
    saved = JSON.parse(store?.getItem(GUEST_PROGRESS_KEY) || "null");
  } catch (error) {
    console.warn("Could not read the stamps saved on this device:", error);
  }
  if (!saved || typeof saved.done !== "object" || saved.done === null) return journey;

  const done = saved.done as Record<string, unknown>;
  const formerKey = (stop: T): string => stopBaseKey({ ...stop, title: stop.formerly ?? stop.title });
  const checkedAt = (stop: T): string | undefined => {
    const at = done[stopBaseKey(stop)] ?? done[formerKey(stop)];
    return typeof at === "string" ? at : undefined;
  };
  const left = journey.filter((stop) => checkedAt(stop) === undefined);
  // The stop that was active may have been removed since: the next one left is.
  const active = left.find((stop) => stopBaseKey(stop) === saved.active || formerKey(stop) === saved.active) ?? left[0];
  return journey.map((stop) => {
    const at = checkedAt(stop);
    if (at === undefined) return { ...stop, isPast: false, isActive: stop === active };
    return { ...stop, isPast: true, isActive: false, ...(at ? { checkedAt: at } : {}) };
  });
};
