import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAdventure } from "@/contexts/AdventureContext";
import { useAccountQueries } from "@/hooks/useSignedInUser";
import { convertCouponId } from "@/utils/couponRedemption";
import { loadSpentCouponIds } from "@/utils/supabaseSync";
import { computeWrappedStats } from "@/utils/wrappedStats";
import type { WrappedStats } from "@/types/wrapped";

/**
 * The single point where /wrapped touches app data. Slides receive the result
 * as props and never read context themselves, which keeps each slide
 * independently viewable and safe to restyle.
 *
 * ItineraryItem and Photo satisfy StampLike and PhotoLike structurally, so
 * they pass through without a cast.
 */
export const useWrappedStats = (redeemedCount: number | null = 0): WrappedStats => {
  const { itineraryState, photos, livePlan } = useAdventure();
  const planDate = livePlan?.date ?? null;

  return useMemo(
    () => computeWrappedStats(itineraryState, photos, redeemedCount, planDate),
    [itineraryState, photos, redeemedCount, planDate],
  );
};

/**
 * How many coupons in the book are spent, as the coupon page counts them.
 * Null while it isn't known, so a failed read never reads as "none".
 */
export const useSpentCouponCount = (): number | null => {
  const { coupons, couponsStatus, user } = useAdventure();
  const { known, id: userId } = useAccountQueries("spent-coupons");
  const spent = useQuery({ queryKey: ["spent-coupons", userId], queryFn: loadSpentCouponIds, enabled: !!userId });

  if (known && !userId) return 0;
  // "ready" also describes the moment before the app has this account, when the book is still empty.
  if (user?.id !== userId || couponsStatus !== "ready") return null;
  return spent.data ? coupons.filter((c) => spent.data.includes(convertCouponId(c.id))).length : null;
};
