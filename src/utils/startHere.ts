/**
 * "Start here" on the home page: the eight things that set up a new day, and
 * how far along someone is. Import-free, so startHere.check.ts can run it under
 * plain node.
 */

export type SetupStepId = "account" | "profile" | "stop" | "partner" | "checkin" | "coupon" | "photo" | "wrapped";
export type SetupState = "done" | "skipped" | "next" | "todo";

export interface SetupStep {
  id: SetupStepId;
  /** The title, with its last words apart: those are set in pink. */
  title: string;
  pink: string;
  body: string;
  /** The rest can be finished without it. */
  optional?: boolean;
  action?: { label: string; to: string };
  state: SetupState;
}

/** What this phone remembers about the card, per account. */
export interface DeviceMarks {
  dismissed: boolean;
  collapsed: boolean;
  /** They chose to plan on their own. */
  solo: boolean;
  couponOpened: boolean;
  wrappedOpened: boolean;
}

/** Everyone who signed up before the eight steps came. */
const STEPS_SINCE = Date.parse("2027-01-03T00:00:00+08:00");

/** The steps, or null for no card. */
export const setupSteps = (now: {
  /** Signed in, and the one who sets this date up (adminAccess.ts). */
  runsTheDate: boolean;
  /** Everything below has been read. Until then there's no card, so it never flashes at a couple who is set up. */
  known: boolean;
  /** When the account was made. */
  createdAt: string | undefined;
  hasProfile: boolean;
  ownStops: boolean;
  cafes: number;
  linked: boolean;
  checkedIn: number;
  couponReady: boolean;
  photos: number;
  device: DeviceMarks;
}): SetupStep[] | null => {
  if (!now.runsTheDate || !now.known || now.device.dismissed) return null;
  // The old card was gone by now for a couple with stops and a partner.
  const isNew = Date.parse(now.createdAt ?? "") >= STEPS_SINCE;
  if (!isNew && now.ownStops && now.linked) return null;

  const steps: (Omit<SetupStep, "state"> & { done: boolean; skipped?: boolean })[] = [
    { id: "account", title: "Sign up and", pink: "log in", body: "You're in. Your day is saved to your account.", done: true },
    {
      id: "profile",
      title: "Set up your",
      pink: "profile",
      body: "Your name, buddy and team are on your trainer card. You can change your details on your Profile.",
      done: now.hasProfile,
    },
    {
      id: "stop",
      title: "Add your first stop or",
      pink: "café",
      body: "The stops there now are only examples.",
      action: { label: "Add a stop", to: "/admin#plans" },
      done: now.ownStops || now.cafes > 0 || now.checkedIn > 0,
    },
    {
      id: "partner",
      title: "Invite your",
      pink: "partner",
      body: "Send them a link, so you both see the same day.",
      action: { label: "Invite", to: "/partner?do=invite" },
      done: now.linked,
      skipped: now.device.solo,
    },
    {
      id: "checkin",
      title: "Check in at",
      pink: "a stop",
      body: "When you get there, open the stop and check in for your stamp.",
      action: { label: "Check in", to: "/stamps" },
      done: now.checkedIn > 0,
    },
    {
      id: "coupon",
      title: "Pull your unlocked",
      pink: "coupon",
      body:
        now.checkedIn > 0 && now.couponReady
          ? "Your first check-in unlocked a coupon. Open it to see what you got."
          : "Stamps unlock coupons. Once one is open, pull it to see what you got.",
      action: { label: "Pull coupon", to: "/coupons" },
      done: now.device.couponOpened,
    },
    {
      id: "photo",
      title: "Add a photo at",
      pink: "check-in",
      body: "It goes in your Memory book.",
      optional: true,
      action: { label: "Add photo", to: "/stamps" },
      done: now.photos > 0,
    },
    {
      id: "wrapped",
      title: "See your day in",
      pink: "Wrapped",
      body: "Your stops, photos and coupons, played back once you've checked in.",
      action: { label: "Open Wrapped", to: "/wrapped" },
      done: now.device.wrappedOpened,
    },
  ];
  const next = steps.findIndex((step) => !step.done && !step.skipped);
  return steps.map(({ done, skipped, ...step }, i) => ({
    ...step,
    state: done ? "done" : skipped ? "skipped" : i === next ? "next" : "todo",
  }));
};

const isBehind = (step: SetupStep): boolean => step.state === "done" || step.state === "skipped";

/** How many are behind them, which comes next, and whether all that's needed is done. */
export const setupProgress = (steps: SetupStep[]) => {
  const next = steps.findIndex((step) => !isBehind(step));
  return {
    done: steps.filter(isBehind).length,
    total: steps.length,
    next: next === -1 ? null : next,
    finished: steps.every((step) => step.optional || isBehind(step)),
  };
};

type Stop = { time: string; title: string };
const keyOf = (stop: Stop): string => `${stop.time}-${stop.title}`;

/** At least one stop that isn't a built-in example. */
export const hasOwnStops = (stops: Stop[], builtIn: Stop[]): boolean => {
  const examples = new Set(builtIn.map(keyOf));
  return stops.some((stop) => !examples.has(keyOf(stop)));
};

/* ── remembered on this phone, per account ──────────────────────────────── */

const marksKey = (userId: string): string => `start-here:${userId}`;
/** Where the three-step card kept that it was dismissed. */
const oldDismissedKey = (userId: string): string => `start-here-dismissed:${userId}`;

const read = (store: Pick<Storage, "getItem"> | null, key: string): string | null => {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
};

export const readDevice = (store: Pick<Storage, "getItem"> | null, userId: string): DeviceMarks => {
  let saved: Partial<DeviceMarks> | null = null;
  try {
    saved = JSON.parse(read(store, marksKey(userId)) ?? "null");
  } catch {
    // Not ours, or cut short: start over.
  }
  return {
    dismissed: saved?.dismissed === true || read(store, oldDismissedKey(userId)) !== null,
    collapsed: saved?.collapsed === true,
    solo: saved?.solo === true,
    couponOpened: saved?.couponOpened === true,
    wrappedOpened: saved?.wrappedOpened === true,
  };
};

export const markDevice = (store: Pick<Storage, "getItem" | "setItem"> | null, userId: string, marks: Partial<DeviceMarks>): void => {
  try {
    store?.setItem(marksKey(userId), JSON.stringify({ ...readDevice(store, userId), ...marks }));
  } catch {
    // Storage blocked: it holds for now and is forgotten by the next visit.
  }
};
