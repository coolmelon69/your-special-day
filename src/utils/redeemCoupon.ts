import { callRedeemCouponRpc, loadCouponAchievements, resetCoupons, type AchievementData } from "@/utils/supabaseSync";
import { redeemCouponWith, convertCouponId, type CouponRedeemOutcome } from "@/utils/couponRedemption";

export { convertCouponId };

/** Screen text for every way a redeem can stop with nothing changed. */
export const redeemStopMessage = (
  status: Exclude<CouponRedeemOutcome["status"], "redeemed" | "already">
): string => {
  switch (status) {
    case "not_enough_coins":
      return "Not enough coins for this coupon yet. Nothing was spent.";
    case "not_enough_stamps":
      return "This coupon needs more stamps. If you've just collected one, wait for it to sync and try again.";
    case "unknown_coupon":
      return "This coupon isn't in your book.";
    case "needs_update":
      return "Coupons are switched off until the app's database update is done. Nothing was spent.";
    case "no_answer":
      return "No answer yet. Check your connection and try again. It won't be spent twice.";
    default:
      return "The magic had a hiccup, try again!";
  }
};

/**
 * Redeem a coupon by its own id (number or string). Shared by the ticket and
 * the QR scanner. The database takes the price and checks the stamps, and its
 * answer is the new list: the screen shows it straight away.
 */
export const redeemCoupon = (coupon: { id: number | string }): Promise<CouponRedeemOutcome> =>
  redeemCouponWith(callRedeemCouponRpc, coupon);

type ResetResult = { status: "reset" | "already" | "error" };

const resetSpent = async (couponIds: number[] | null): Promise<ResetResult> => {
  try {
    const spent: AchievementData["redeemedCouponIds"] = (await loadCouponAchievements())?.data.redeemedCouponIds ?? [];
    if (!(couponIds ? couponIds.some((id) => spent.includes(id)) : spent.length > 0)) return { status: "already" };
    return { status: (await resetCoupons(couponIds)) ? "reset" : "error" };
  } catch (e) {
    console.error("Error resetting coupons:", e);
    return { status: "error" };
  }
};

/** Un-redeem a coupon, as if it had never been used. Leaves achievements as-is. */
export const resetCoupon = (couponId: number): Promise<ResetResult> => resetSpent([couponId]);

/** Un-redeem every coupon. Leaves achievements as-is. */
export const resetAllCoupons = (): Promise<ResetResult> => resetSpent(null);
