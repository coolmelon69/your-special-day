/**
 * The three coupons that come with the site.
 *
 * The first used to be "Free Zoo Negara Entry" for everyone. Books started
 * before the swap keep it; newer ones start with a neutral coupon. The id and
 * the number of stamps are the same in both, because the database spends and
 * counts these by id (`redeem_coupon`), so nothing saved has to change.
 *
 * Pure, so `node src/utils/starterCoupons.check.ts` can test it.
 */
import { SAMPLE_COUPONS } from "./sampleDay.ts";

export interface StarterCoupon {
  id: number;
  title: string;
  description: string;
  emoji: string;
  color: string;
  requiredStamps: number;
  category: string;
}

/** Accounts made before this moment had the zoo coupon in their book. */
export const COUPON_SWAP_AT = Date.parse("2026-12-29T16:30:00Z");

const ZOO: StarterCoupon = {
  id: 1,
  title: "Free Zoo Negara Entry",
  description: "A fun day exploring the zoo together!",
  emoji: "🦁",
  color: "from-pink-400 to-rose-500",
  requiredStamps: 1,
  category: "adventure",
};

const NEUTRAL: StarterCoupon = {
  id: 1,
  title: SAMPLE_COUPONS[0].title,
  description: SAMPLE_COUPONS[0].description,
  emoji: SAMPLE_COUPONS[0].emoji,
  color: "from-pink-400 to-rose-500",
  requiredStamps: 1,
  category: "romantic",
};

const REST: StarterCoupon[] = [
  {
    id: 2,
    title: "Dinner Choice",
    description: "Pick any restaurant, my treat!",
    emoji: "🍽️",
    color: "from-amber-400 to-orange-500",
    requiredStamps: 2,
    category: "romantic",
  },
  {
    id: 3,
    title: "Movie Pick",
    description: "You choose the movie, no complaints!",
    emoji: "🎬",
    color: "from-purple-400 to-indigo-500",
    requiredStamps: 3,
    category: "romantic",
  },
];

export const starterCoupons = (keepsZoo: boolean): StarterCoupon[] => [keepsZoo ? ZOO : NEUTRAL, ...REST];

/** Not knowing counts as before: an unreadable date never changes someone's book. */
export const fromBeforeSwap = (at: string | number | null | undefined): boolean => {
  const time = typeof at === "number" ? at : Date.parse(at ?? "");
  return Number.isNaN(time) || time < COUPON_SWAP_AT;
};

interface Book {
  userId: string | undefined;
  accountCreatedAt: string | null | undefined;
  couple: { ownerId: string; partnerId: string | null; createdAt: string | null } | null;
  /** When the oldest of the couple's own coupons was written, if there are any. */
  oldestCouponAt?: number | null;
}

/**
 * Whether this person's book is one that had the zoo coupon.
 *
 * Linking gives a partner the owner's book, so the owner's age decides for
 * both. A partner can't read when the owner signed up, but a couple or a
 * coupon from before the swap can only belong to an account from before it.
 */
export const keepsZooCoupon = ({ userId, accountCreatedAt, couple, oldestCouponAt = null }: Book): boolean =>
  couple && couple.partnerId === userId
    ? fromBeforeSwap(couple.createdAt) || (oldestCouponAt !== null && fromBeforeSwap(oldestCouponAt))
    : fromBeforeSwap(accountCreatedAt);
