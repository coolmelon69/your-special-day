/**
 * Which stop the site calls "Up next": the first one not collected yet.
 *
 * The saved `isActive` started on the first built-in stop and moved one place on
 * with each check-in, which passes over a stop that sorts before it. This is for
 * showing only. What is saved and synced isn't changed.
 *
 * Client-free, so upNext.check.ts can run it under plain node.
 */
export const markUpNext = <T extends { isPast: boolean; isActive: boolean }>(stops: T[]): T[] => {
  const next = stops.findIndex((stop) => !stop.isPast);
  return stops.map((stop, i) => (stop.isActive === (i === next) ? stop : { ...stop, isActive: i === next }));
};
