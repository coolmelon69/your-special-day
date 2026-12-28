/**
 * The last stops this phone showed an account.
 *
 * Reading a couple's plan takes a few round trips. Until they're done the site
 * used to show the built-in stops, which most couples have hidden. Now a page
 * opens on this copy, the fresh plan replaces it when it lands, and with no
 * signal the copy stays up.
 *
 * One account's copy is kept at a time, under its id, and it goes when they
 * sign out: the next person on this phone must never see it. Check-ins still
 * waiting to be sent live in the offline queue, not here.
 *
 * Client-free, so lastStops.check.ts can run it under plain node.
 */
export const LAST_STOPS_KEY = "your-last-stops";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type AnyStop = { time: string; title: string };
export type LastStops<S, P> = { plan: P; stops: S[] };

export const readLastStops = <S extends AnyStop, P extends { id: string }>(
  store: Store | null,
  userId: string,
): LastStops<S, P> | null => {
  try {
    const saved = JSON.parse(store?.getItem(LAST_STOPS_KEY) || "null");
    if (!saved || saved.userId !== userId || typeof saved.plan?.id !== "string" || !Array.isArray(saved.stops)) return null;
    if (!saved.stops.every((s: AnyStop | null) => typeof s?.time === "string" && typeof s?.title === "string")) return null;
    return { plan: saved.plan, stops: saved.stops };
  } catch {
    return null;
  }
};

/** Photo links are left out: they open without a sign-in, and run out anyway. */
export const saveLastStops = <S extends AnyStop, P extends { id: string }>(
  store: Store | null,
  userId: string,
  { plan, stops }: LastStops<S, P>,
): void => {
  try {
    store?.setItem(LAST_STOPS_KEY, JSON.stringify({ userId, plan, stops: stops.map((s) => ({ ...s, imageUrl: undefined })) }));
  } catch (error) {
    console.warn("Could not keep the stops on this device:", error);
  }
};

export const forgetLastStops = (store: Store | null): void => {
  try {
    store?.removeItem(LAST_STOPS_KEY);
  } catch {
    // no storage, so no copy either
  }
};

export type StopsStatus = "loading" | "ready" | "failed";

/** Whether the list in hand belongs to whoever is looking at it. */
export const stopsStatusOf = (now: {
  userId: string | null;
  /** The account the list in hand was read for. */
  stopsFor: string | null;
  failedFor: string | null;
  /** We know nobody is signed in, and their own stamps are back on the list. */
  guestStopsShown: boolean;
}): StopsStatus => {
  if (!now.userId) return now.guestStopsShown ? "ready" : "loading";
  if (now.stopsFor === now.userId) return "ready";
  return now.failedFor === now.userId ? "failed" : "loading";
};
