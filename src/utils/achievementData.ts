/**
 * The shape of one `coupon_achievements` row as the app uses it. Lives in its
 * own client-free file so pure logic (and its `node` self-checks) can use it
 * without importing `supabaseSync.ts`, which needs Vite.
 */
export interface AchievementData {
  redeemedCouponIds: number[];
  achievementsUnlocked: string[];
  achievementTimestamps: Record<string, number>;
}
