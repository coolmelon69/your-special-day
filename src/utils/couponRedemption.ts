/**
 * The redeem decision, kept free of the Supabase client so
 * `couponRedemption.check.ts` can run it under plain `node`.
 *
 * The database does the redeeming in one step (`redeem_coupon`, in
 * sql/server-stamps/): it checks the coupon, its stamps and its coin price,
 * and adds it to the list. The browser can't write that list at all, so
 * there is no second way to redeem here.
 */
import type { AchievementData } from "./achievementData.ts";

// ---------------------------------------------------------------------------
// Coupon ids
// ---------------------------------------------------------------------------

/**
 * Maps a coupon's id (number for defaults, string for custom coupons) to the
 * numeric id used in `redeemedCouponIds`. Custom coupons hash into the 10000+
 * range so they never collide with default coupon ids (1-3).
 *
 * `coupon_number` in sql/2026-12-19-coupon-redeem.sql computes the same number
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
// Redeem through the database function
// ---------------------------------------------------------------------------

/** What `redeem_coupon` answered. "missing" means it isn't installed yet. */
export type ServerRedeem =
  | { status: "redeemed" | "already"; data: AchievementData }
  | { status: "not_enough_coins" | "not_enough_stamps" | "unknown_coupon" | "error" }
  | { status: "missing" };

export type CouponRedeemOutcome =
  | { status: "redeemed" | "already"; data: AchievementData }
  | { status: "not_enough_coins" | "not_enough_stamps" | "unknown_coupon" | "error" | "needs_update" | "no_answer" };

/** How long the button waits on a weak signal before it can be pressed again. */
const ANSWER_LIMIT_MS = 15_000;

/**
 * Redeem one coupon from the book. The server's answer carries the new list,
 * so nothing is read afterwards. If it takes too long this gives up waiting,
 * and trying again is safe: a coupon that went through answers "already".
 */
export const redeemCouponWith = async (
  server: (key: string) => Promise<ServerRedeem>,
  coupon: { id: number | string },
  limitMs: number = ANSWER_LIMIT_MS,
): Promise<CouponRedeemOutcome> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<CouponRedeemOutcome>((resolve) => {
    timer = setTimeout(() => resolve({ status: "no_answer" }), limitMs);
  });
  try {
    const answer = await Promise.race([server(couponKey(coupon.id)), limit]);
    return answer.status === "missing" ? { status: "needs_update" } : answer;
  } catch (e) {
    console.error("Error calling redeem_coupon:", e);
    return { status: "error" };
  } finally {
    clearTimeout(timer);
  }
};
