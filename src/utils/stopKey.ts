/**
 * The one key a stop is known by: in stamps_progress, on its photos, in the
 * XP overrides and in its coin reasons (stamp:<key>, photo:<key>, the drop).
 *
 * It used to be `${time}-${title}` and nothing else, so editing a custom
 * stop's time or title gave it a new key. Its stamp read as uncollected, its
 * photos dropped off it, and its coins could be earned a second time.
 *
 * Now a custom stop can carry `stampKey`: the key it had before its first
 * rename or retime, frozen for life. Every helper reads that first. Stops
 * never renamed have no `stampKey` and keep the old key, so progress that
 * already exists is untouched.
 *
 * Client-free, so the .check.ts files can import it under plain node.
 */

export type KeyedStop = { time: string; title: string; stampKey?: string | null };

const timeTitle = (stop: { time: string; title: string }): string => `${stop.time}-${stop.title}`;

/** The plan-free key for a stop (plans add their own prefix on top). */
export const stopBaseKey = (stop: KeyedStop): string => stop.stampKey || timeTitle(stop);

/**
 * The frozen key to save on a custom stop being edited, or undefined when it
 * doesn't need one (never renamed, and this edit keeps its time and title).
 */
export const frozenKeyForEdit = (
  original: KeyedStop,
  edited: { time: string; title: string },
): string | undefined => {
  if (original.stampKey) return original.stampKey;
  if (original.time === edited.time && original.title === edited.title) return undefined;
  return timeTitle(original);
};

/**
 * A new stop whose time and title match a renamed stop's frozen key would
 * pick up that stop's stamp and photos. Give it a key of its own in that case.
 */
export const keyForNewStamp = (
  stop: { time: string; title: string },
  existing: KeyedStop[],
): string | undefined => {
  const plain = timeTitle(stop);
  const taken = existing.some((s) => s.stampKey && s.stampKey === plain);
  if (!taken) return undefined;
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${plain}#${suffix}`;
};
