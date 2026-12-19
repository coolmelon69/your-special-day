/**
 * Which date plan the app is showing right now.
 *
 * Stamps, photos and coin rewards are keyed per checkpoint. With several
 * plans, the same stop can appear in more than one, so the key has to carry
 * the plan. Rather than thread the plan through every component, the key
 * helpers (checkpointKey in wrappedStats.ts and memoryBookGenerator.ts) read
 * it from here. AdventureContext sets it when it picks the live plan.
 *
 * The original plan keeps the old `${time}-${title}` key, so nothing changes
 * for the journey that already exists. Client-free, so the .check.ts files
 * can import it under plain node.
 */
import { LEGACY_PLAN_ID, planProgressKey } from "./datePlans.ts";

let activePlanId: string = LEGACY_PLAN_ID;

export const getActivePlanId = (): string => activePlanId;

export const setActivePlanId = (id: string | null | undefined): void => {
  activePlanId = id || LEGACY_PLAN_ID;
};

/** The checkpoint key for a stop in the live plan. */
export const activeCheckpointKey = (stop: { time: string; title: string; stampKey?: string | null }): string =>
  planProgressKey({ id: activePlanId }, stop);
