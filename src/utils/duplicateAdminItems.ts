/**
 * Pure helpers for the admin "Copy" button on stamps and coupons.
 * Client-free on purpose: runs under plain `node` (see duplicateAdminItems.check.ts).
 */

type StampLike = {
  time: string;
  title: string;
  description: string;
  sprite: string;
  location?: { latitude: number; longitude: number; radius: number };
  is_secret?: boolean;
};

type CouponLike = {
  title: string;
  description: string;
  emoji: string;
  color: string;
  requiredStamps: number;
  category?: string;
  priceCoins?: number;
};

export type StampDraft = {
  time: string;
  title: string;
  description: string;
  sprite: string;
  isActive: boolean;
  isPast: boolean;
  is_secret: boolean;
  location?: { latitude: number; longitude: number; radius: number };
  hidden?: boolean;
};

export type CouponDraft = {
  title: string;
  description: string;
  emoji: string;
  color: string;
  requiredStamps: number;
  category?: string;
  priceCoins?: number;
  hidden?: boolean;
};

const COPY_SUFFIX = /\s*\(copy(?:\s+\d+)?\)\s*$/i;

/** "X" -> "X (copy)", then "X (copy 2)", ... skipping any title in `taken`. */
export const copyTitle = (title: string, taken: Iterable<string>): string => {
  const base = title.trim().replace(COPY_SUFFIX, "").trim();
  const used = new Set(Array.from(taken, (t) => t.trim()));
  let candidate = `${base} (copy)`;
  for (let n = 2; used.has(candidate); n++) candidate = `${base} (copy ${n})`;
  return candidate;
};

const stampKey = (s: { time: string; title: string }) => `${s.time}-${s.title}`;

/** A new custom stamp draft from any stamp, with a progress key no other stamp has. */
export const duplicateStampDraft = (
  source: StampLike,
  existing: { time: string; title: string }[]
): StampDraft => {
  const takenKeys = new Set(existing.map(stampKey));
  const titlesAtSameTime = existing.filter((s) => s.time === source.time).map((s) => s.title);
  let title = copyTitle(source.title, titlesAtSameTime);
  // Belt and braces: the key must be free even if titles differ only by spacing.
  const base = title.replace(COPY_SUFFIX, "").trim();
  for (let n = 2; takenKeys.has(stampKey({ time: source.time, title })); n++) {
    title = `${base} (copy ${n})`;
  }
  return {
    time: source.time,
    title,
    description: source.description,
    sprite: source.sprite,
    isActive: false,
    isPast: false,
    is_secret: Boolean(source.is_secret),
    location: source.location ? { ...source.location } : undefined,
  };
};

/** A new custom coupon draft from a default or custom coupon. */
export const duplicateCouponDraft = (
  source: CouponLike,
  existing: { title: string }[]
): CouponDraft => ({
  title: copyTitle(source.title, existing.map((c) => c.title)),
  description: source.description,
  emoji: source.emoji,
  color: source.color,
  requiredStamps: source.requiredStamps,
  category: source.category,
  priceCoins: source.priceCoins,
});

/** Place `newKey` right after `sourceKey` (or at the end), listed once. */
export const insertAfter = (order: string[], sourceKey: string, newKey: string): string[] => {
  const rest = order.filter((k) => k !== newKey);
  const at = rest.indexOf(sourceKey);
  if (at === -1) return [...rest, newKey];
  return [...rest.slice(0, at + 1), newKey, ...rest.slice(at + 1)];
};

/** Copy the original stamp's XP override (if any) onto the copy's key. */
export const carryStampXp = (
  stampXp: Record<string, number> | undefined,
  sourceKey: string,
  newKey: string
): Record<string, number> => {
  const next = { ...(stampXp ?? {}) };
  if (Object.prototype.hasOwnProperty.call(next, sourceKey)) next[newKey] = next[sourceKey];
  return next;
};
