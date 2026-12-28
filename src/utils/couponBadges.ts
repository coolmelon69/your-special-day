/**
 * Which seals the coupon page shows as earned.
 *
 * "Coupon Master" says every coupon has been redeemed, so it is worked out from
 * the book on the page. The saved list has it for people who got it when the
 * coupons were miscounted, and keeps it when new coupons are added. It is left
 * as it is.
 *
 * Client-free, so couponBadges.check.ts can run it under plain node.
 */
const EVERY_COUPON = "coupon-master";

export const shownBadges = (saved: string[], book: number[], spent: number[]): string[] => {
  const others = saved.filter((id) => id !== EVERY_COUPON);
  const allSpent = book.length > 0 && book.every((id) => spent.includes(id));
  return allSpent ? [...others, EVERY_COUPON] : others;
};
