/**
 * The redeem decision, kept free of the Supabase client so
 * `couponRedemption.check.ts` can run it under plain `node`.
 *
 * Two rules, both learned the hard way:
 *
 * 1. Never write after a failed read. `coupon_achievements` keeps every
 *    redemption in one array, so a redeem that starts from "nothing loaded"
 *    and saves would replace the whole list with just the new coupon.
 *    A failed load now stops the redeem and the screen tells the user to try
 *    again; only a load that succeeds and finds no row starts a fresh list.
 *
 * 2. Only add the new coupon. The save is conditional on the row being the
 *    same version we read. If another device wrote in between, we re-read and
 *    add our coupon to *their* list, so neither device's redemption is lost.
 */
import type { AchievementData } from "./achievementData.ts";

/** One loaded row: its data and an opaque version (the row's `updated_at`). */
export type CouponRow = { data: AchievementData; version: string };

/** `ok: true, data: null` means the read worked and there is no row yet. */
export type LoadOutcome = { ok: true; data: CouponRow | null } | { ok: false };

export type WriteOutcome = "ok" | "conflict" | "error";

export interface RedemptionStore {
  load(): Promise<LoadOutcome>;
  /**
   * Save only if the row is still at `expectedVersion` (null: only if no row
   * exists yet). "conflict" means someone else wrote first; nothing was saved.
   */
  save(next: AchievementData, expectedVersion: string | null): Promise<WriteOutcome>;
}

export type RedeemOutcome =
  | { status: "redeemed"; data: AchievementData }
  | { status: "already"; data: AchievementData }
  | { status: "load_failed" }
  | { status: "error" };

const MAX_ATTEMPTS = 4;

const emptyData = (): AchievementData => ({
  redeemedCouponIds: [],
  achievementsUnlocked: [],
  achievementTimestamps: {},
});

/** Add one coupon to `current`, unlocking any achievements it earns. */
export const withRedeemed = (
  current: AchievementData,
  couponId: number,
  totalCoupons: number,
  now: number = Date.now(),
): AchievementData => {
  const redeemedCouponIds = [...current.redeemedCouponIds, couponId];
  const achievementsUnlocked = [...(current.achievementsUnlocked || [])];
  const achievementTimestamps = { ...(current.achievementTimestamps || {}) };

  const unlock = (id: string, threshold: number) => {
    if (redeemedCouponIds.length >= threshold && !achievementsUnlocked.includes(id)) {
      achievementsUnlocked.push(id);
      achievementTimestamps[id] = now;
    }
  };

  unlock("adventure-seeker", 1);
  unlock("romantic-explorer", 5);
  if (totalCoupons > 0) unlock("coupon-master", totalCoupons);

  return { redeemedCouponIds, achievementsUnlocked, achievementTimestamps };
};

const safeLoad = async (store: RedemptionStore): Promise<LoadOutcome> => {
  try {
    return await store.load();
  } catch (e) {
    console.error("Error loading coupon redemptions:", e);
    return { ok: false };
  }
};

export const redeemWith = async (
  store: RedemptionStore,
  couponId: number,
  totalCoupons: number,
  /** The screen's copy. Used only when the read worked and found no row. */
  fallbackData?: AchievementData,
): Promise<RedeemOutcome> => {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const loaded = await safeLoad(store);
    if (!loaded.ok) return { status: "load_failed" };

    const current = loaded.data?.data ?? (attempt === 0 ? fallbackData : undefined) ?? emptyData();
    const expectedVersion = loaded.data?.version ?? null;

    if (current.redeemedCouponIds.includes(couponId)) {
      return { status: "already", data: current };
    }

    const next = withRedeemed(current, couponId, totalCoupons);

    let outcome: WriteOutcome;
    try {
      outcome = await store.save(next, expectedVersion);
    } catch (e) {
      console.error("Error saving coupon redemption:", e);
      return { status: "error" };
    }

    if (outcome === "ok") return { status: "redeemed", data: next };
    if (outcome === "error") return { status: "error" };
    // "conflict": another device wrote first. Re-read and add to theirs.
  }
  return { status: "error" };
};

// ---------------------------------------------------------------------------
// Coupon ids
// ---------------------------------------------------------------------------

/**
 * Maps a coupon's id (number for defaults, string for custom coupons) to the
 * numeric id used in `redeemedCouponIds`. Custom coupons hash into the 10000+
 * range so they never collide with default coupon ids (1-3).
 *
 * `redeem_coupon` in sql/2026-12-19-coupon-redeem.sql computes the same number
 * on the server; `serverCouponNumber` below mirrors that SQL so the check can
 * prove the two agree.
 */
export const convertCouponId = (id: number | string): number => {
  if (typeof id === "number") return id;
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash << 5) - hash + id.charCodeAt(i);
    hash = hash & hash;
  }
  return 10000 + Math.abs(hash);
};

/** The key `redeem_coupon` takes: "default:<n>" or "custom:<id>". */
export const couponKey = (id: number | string): string =>
  typeof id === "number" ? `default:${id}` : `custom:${id}`;

/**
 * The SQL's arithmetic, step for step: hash = wrap32(hash * 31 + code).
 * Kept only so the check can compare it with `convertCouponId`.
 */
export const serverCouponNumber = (key: string): number => {
  if (key.startsWith("default:")) return Number(key.slice(8));
  const id = key.slice(7);
  const wrap32 = (x: bigint) =>
    ((((x + 2147483648n) % 4294967296n) + 4294967296n) % 4294967296n) - 2147483648n;
  let h = 0n;
  for (let i = 0; i < id.length; i++) h = wrap32(h * 31n + BigInt(id.charCodeAt(i)));
  return 10000 + Number(h < 0n ? -h : h);
};

// ---------------------------------------------------------------------------
// QR scans
// ---------------------------------------------------------------------------

export type BookCoupon = { id: number | string; requiredStamps: number; priceCoins?: number };

export type ScanResolution<C extends BookCoupon> =
  | { status: "ok"; coupon: C }
  | { status: "unknown" }
  | { status: "locked" };

/**
 * A QR carries only a number. It may redeem a coupon only if that number is a
 * coupon in this book and the stamps for it are done. The coupon (and its
 * price) then comes from the book, never from the QR.
 */
export const resolveScannedCoupon = <C extends BookCoupon>(
  scannedId: number,
  coupons: C[],
  completedStamps: number,
): ScanResolution<C> => {
  if (typeof scannedId !== "number" || !Number.isFinite(scannedId)) return { status: "unknown" };
  const coupon = coupons.find((c) => convertCouponId(c.id) === scannedId);
  if (!coupon) return { status: "unknown" };
  if (completedStamps < coupon.requiredStamps) return { status: "locked" };
  return { status: "ok", coupon };
};

// ---------------------------------------------------------------------------
// Redeem through the database function, with a safe fallback
// ---------------------------------------------------------------------------

/** What `redeem_coupon` answered. "missing" means it isn't installed yet. */
export type ServerRedeem =
  | { status: "redeemed" | "already"; data: AchievementData }
  | { status: "not_enough_coins" | "unknown_coupon" | "error" | "missing" };

export type CouponRedeemOutcome =
  | RedeemOutcome
  | { status: "not_enough_coins" }
  | { status: "unknown_coupon" }
  | { status: "needs_update" };

export interface CouponRedeemDeps {
  store: RedemptionStore;
  server(key: string, totalCoupons: number): Promise<ServerRedeem>;
}

/**
 * Redeem one coupon from the book. The database function does it in one step
 * (checks the coupon, takes its coin price, adds it to the list), so a price
 * can't be skipped from the browser.
 *
 * Until that function is installed, a free coupon falls back to the browser's
 * guarded write above; a priced one is refused rather than given away.
 */
export const redeemCouponWith = async (
  deps: CouponRedeemDeps,
  coupon: { id: number | string; priceCoins?: number },
  totalCoupons: number,
  fallbackData?: AchievementData,
): Promise<CouponRedeemOutcome> => {
  let answer: ServerRedeem;
  try {
    answer = await deps.server(couponKey(coupon.id), totalCoupons);
  } catch (e) {
    console.error("Error calling redeem_coupon:", e);
    return { status: "error" };
  }

  switch (answer.status) {
    case "redeemed":
    case "already":
      return { status: answer.status, data: answer.data };
    case "not_enough_coins":
    case "unknown_coupon":
    case "error":
      return { status: answer.status };
  }

  if ((coupon.priceCoins ?? 0) > 0) return { status: "needs_update" };
  return redeemWith(deps.store, convertCouponId(coupon.id), totalCoupons, fallbackData);
};
