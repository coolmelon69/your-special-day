/**
 * Which check-ins to write, and how to take in a reload from the cloud
 * without losing what this phone hasn't written yet.
 *
 * The app used to upsert the whole progress list on every change. A phone
 * whose list was stale (the partner checked a stop since this phone last
 * loaded) then wrote that stop back unchecked. Writing only the stops that
 * changed since the last successful sync (the "baseline") stops that.
 *
 * Client-free, so syncSafety.check.ts can run it under plain node.
 */

/** The progress half of a stop: what stamps_progress stores per row. */
export interface ProgressStop {
  time: string;
  title: string;
  isActive: boolean;
  isPast: boolean;
  checkedAt?: string | null;
  imageUrl?: string | null;
}

type KeyOf = (stop: { time: string; title: string }) => string;

const sameProgress = (a: ProgressStop, b: ProgressStop): boolean =>
  a.isActive === b.isActive &&
  a.isPast === b.isPast &&
  (a.checkedAt ?? null) === (b.checkedAt ?? null) &&
  (a.imageUrl ?? null) === (b.imageUrl ?? null);

/**
 * Stops in `current` whose progress differs from the baseline (the list as it
 * was last written or read). A stop the baseline has never seen counts as
 * changed.
 */
export const changedStops = <T extends ProgressStop>(
  baseline: ProgressStop[],
  current: T[],
  keyOf: KeyOf,
): T[] => {
  const before = new Map(baseline.map((stop) => [keyOf(stop), stop]));
  return current.filter((stop) => {
    const old = before.get(keyOf(stop));
    return !old || !sameProgress(old, stop);
  });
};

/** The baseline after `written` reached the cloud: those stops move in, the rest stay. */
export const markSynced = <T extends ProgressStop>(
  baseline: T[],
  written: T[],
  keyOf: KeyOf,
): T[] => {
  const byKey = new Map(written.map((stop) => [keyOf(stop), stop]));
  const next = baseline.map((stop) => byKey.get(keyOf(stop)) ?? stop);
  const known = new Set(baseline.map(keyOf));
  for (const stop of written) if (!known.has(keyOf(stop))) next.push(stop);
  return next;
};

/**
 * Take in a fresh list from the cloud. The cloud decides which stops exist,
 * their order and their details; a stop this phone changed and hasn't written
 * yet (it differs from the baseline) keeps this phone's progress, so the
 * reload can't drop it. The caller then makes `remote` the new baseline, and
 * the kept change is written on the next sync.
 */
export const mergeRemoteProgress = <T extends ProgressStop>(
  remote: T[],
  local: ProgressStop[],
  baseline: ProgressStop[],
  keyOf: KeyOf,
): T[] => {
  const pending = new Map(changedStops(baseline, local, keyOf).map((stop) => [keyOf(stop), stop]));
  return remote.map((stop) => {
    const mine = pending.get(keyOf(stop));
    if (!mine) return stop;
    return {
      ...stop,
      isActive: mine.isActive,
      isPast: mine.isPast,
      checkedAt: mine.checkedAt ?? null,
      imageUrl: mine.imageUrl ?? null,
    };
  });
};
