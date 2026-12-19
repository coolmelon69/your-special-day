import {
  syncCouponAchievements,
  loadCouponAchievements,
  loadCouponRowForRedeem,
  saveCouponRowIfUnchanged,
  callRedeemCouponRpc,
  type AchievementData,
} from "@/utils/supabaseSync";
import { redeemCouponWith, convertCouponId } from "@/utils/couponRedemption";

export { convertCouponId };

export type RedeemResult =
  | { status: "redeemed"; data: AchievementData }
  | { status: "already"; data: AchievementData }
  | { status: "error" };

/**
 * A redeem can also stop because the current list didn't load. Nothing is
 * saved then, so the screen should ask the user to try again rather than
 * report a failed write.
 */
export type RedeemCouponResult =
  | RedeemResult
  | { status: "load_failed" }
  | { status: "not_enough_coins" }
  | { status: "unknown_coupon" }
  | { status: "needs_update" };

/** What to show when a redeem stops because the list didn't load. */
export const LOAD_FAILED_MESSAGE =
  "We couldn't load your coupons, so nothing was redeemed. Check your connection and try again.";

/** Screen text for every way a redeem can stop with nothing changed. */
export const redeemStopMessage = (
  status: Exclude<RedeemCouponResult["status"], "redeemed" | "already">
): string => {
  switch (status) {
    case "load_failed":
      return LOAD_FAILED_MESSAGE;
    case "not_enough_coins":
      return "Not enough coins for this coupon yet. Nothing was spent.";
    case "unknown_coupon":
      return "This coupon isn't in your book.";
    case "needs_update":
      return "Paid coupons are switched off until the app's database update is done. Nothing was spent.";
    default:
      return "The magic had a hiccup, try again!";
  }
};

/**
 * Redeem a coupon against `coupon_achievements` — the single source of truth for
 * redemption. Shared by the ticket modal and the QR scanner so both write the
 * same row instead of drifting apart.
 *
 * Re-reads the DB first and refuses to write if that read fails (a failed read
 * used to be treated as an empty list, wiping every earlier redemption). The
 * save only lands if the row is unchanged since the read, so two devices
 * redeeming at once each add their own coupon. See `couponRedemption.ts`.
 */
/**
 * Coins: a priced coupon is charged by `redeem_coupon` in the database
 * (sql/2026-12-19-coupon-redeem.sql), which reads the price from
 * `custom_coupons.price_coins`, never from here. Before that function is
 * installed, priced coupons are refused instead of being given away free.
 */
export const redeemCoupon = async (
  /** The coupon as it is in the book: its own id (number or string) and price. */
  coupon: { id: number | string; priceCoins?: number },
  totalCoupons: number,
  fallbackData?: AchievementData
): Promise<RedeemCouponResult> => {
  try {
    const result = await redeemCouponWith(
      {
        store: { load: loadCouponRowForRedeem, save: saveCouponRowIfUnchanged },
        server: callRedeemCouponRpc,
      },
      coupon,
      totalCoupons,
      fallbackData
    );
    if (result.status !== "redeemed") return result;

    // Re-validate from the DB after a successful write.
    const refreshed = await loadCouponAchievements();
    return { status: "redeemed", data: refreshed?.data ?? result.data };
  } catch (e) {
    console.error("Error redeeming coupon:", e);
    return { status: "error" };
  }
};

/** Un-redeem a coupon, as if it had never been used. Leaves achievements as-is. */
export const resetCoupon = async (couponId: number): Promise<RedeemResult> => {
  try {
    const remote = await loadCouponAchievements();
    const current: AchievementData = remote?.data ?? {
      redeemedCouponIds: [],
      achievementsUnlocked: [],
      achievementTimestamps: {},
    };

    if (!current.redeemedCouponIds.includes(couponId)) {
      return { status: "already", data: current };
    }

    const nextData: AchievementData = {
      ...current,
      redeemedCouponIds: current.redeemedCouponIds.filter((id) => id !== couponId),
    };

    const ok = await syncCouponAchievements(nextData);
    if (!ok) return { status: "error" };

    const refreshed = await loadCouponAchievements();
    return { status: "redeemed", data: refreshed?.data ?? nextData };
  } catch (e) {
    console.error("Error resetting coupon:", e);
    return { status: "error" };
  }
};

/** Un-redeem every coupon. Leaves achievements as-is. */
export const resetAllCoupons = async (): Promise<RedeemResult> => {
  try {
    const remote = await loadCouponAchievements();
    const current: AchievementData = remote?.data ?? {
      redeemedCouponIds: [],
      achievementsUnlocked: [],
      achievementTimestamps: {},
    };

    if (current.redeemedCouponIds.length === 0) {
      return { status: "already", data: current };
    }

    const nextData: AchievementData = { ...current, redeemedCouponIds: [] };

    const ok = await syncCouponAchievements(nextData);
    if (!ok) return { status: "error" };

    const refreshed = await loadCouponAchievements();
    return { status: "redeemed", data: refreshed?.data ?? nextData };
  } catch (e) {
    console.error("Error resetting all coupons:", e);
    return { status: "error" };
  }
};
