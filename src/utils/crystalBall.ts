/**
 * Whether the home page shows the crystal ball. A site owner switches it for
 * everyone on /site-lock.
 *
 * Deliberately free of imports so `crystalBall.check.ts` runs under plain node.
 */
const LAST_SEEN_KEY = "crystal-ball-on";

type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

/**
 * `on` is the switch as just read, or null when it couldn't be read. Then the
 * last answer this phone got stands, and with none it stays hidden: a missing
 * crystal ball is better than one that was meant to be off.
 */
export const crystalBallShows = (on: boolean | null, storage: Storage): boolean => {
  try {
    if (on === null) return storage.getItem(LAST_SEEN_KEY) === "true";
    storage.setItem(LAST_SEEN_KEY, String(on));
  } catch {
    // Storage blocked or full: go by what was just read.
  }
  return on ?? false;
};
