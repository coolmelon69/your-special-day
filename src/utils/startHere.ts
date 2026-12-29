/**
 * The "Start here" card on the home page: what's left to set up for whoever
 * runs the date. Import-free, so startHere.check.ts can run it under plain node.
 */

export type StartStepId = "stops" | "partner" | "words";
export type StartStep = { id: StartStepId; title: string; body: string; to: string };

const STEPS: readonly StartStep[] = [
  {
    id: "stops",
    title: "Add your stops",
    body: "Choose where you're going. The ones there now are only examples.",
    to: "/admin#plans",
  },
  {
    id: "partner",
    title: "Link your partner",
    body: "Send them an invite code, so you both see the same day.",
    to: "/admin#partner",
  },
  {
    id: "words",
    title: "Personalise your page",
    body: "Write your own headline and greeting for the two of you.",
    to: "/admin#home",
  },
];

/**
 * The steps still to do, or none. None too while anything is still loading or
 * couldn't be read: a couple who is set up should never see this, even briefly.
 */
export const startSteps = (now: {
  /** Signed in, and the one who sets this date up (adminAccess.ts). */
  runsTheDate: boolean;
  stopsKnown: boolean;
  ownStops: boolean;
  linked: boolean;
  wordsKnown: boolean;
  personalised: boolean;
  dismissed: boolean;
}): StartStep[] => {
  if (!now.runsTheDate || !now.stopsKnown || !now.wordsKnown || now.dismissed) return [];
  const done: Record<StartStepId, boolean> = { stops: now.ownStops, partner: now.linked, words: now.personalised };
  return STEPS.filter((step) => !done[step.id]);
};

type Stop = { time: string; title: string };
const keyOf = (stop: Stop): string => `${stop.time}-${stop.title}`;

/** At least one stop that isn't a built-in example. */
export const hasOwnStops = (stops: Stop[], builtIn: Stop[]): boolean => {
  const examples = new Set(builtIn.map(keyOf));
  return stops.some((stop) => !examples.has(keyOf(stop)));
};

/* ── dismissed, per account on this device ──────────────────────────────── */

const dismissedKey = (userId: string): string => `start-here-dismissed:${userId}`;

export const isDismissed = (store: Pick<Storage, "getItem"> | null, userId: string): boolean => {
  try {
    return (store?.getItem(dismissedKey(userId)) ?? null) !== null;
  } catch {
    return false;
  }
};

export const dismiss = (store: Pick<Storage, "setItem"> | null, userId: string): void => {
  try {
    store?.setItem(dismissedKey(userId), "1");
  } catch {
    // Storage blocked: it goes for now and is back on the next visit.
  }
};
