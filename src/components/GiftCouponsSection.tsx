import { useState, useEffect, useRef, useCallback } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Lock, Trophy, Heart, Compass } from "lucide-react";
import { Link } from "react-router-dom";
import type { ItineraryItem } from "./TimelineSection";
import TicketVoucher from "./TicketVoucher";
import GiftClaimSlip from "./GiftClaimSlip";
import VoucherModal, { FINE_PRINT } from "./VoucherModal";
import { NotReady } from "./StopsNotReady";
import { DisplayHeading } from "@/components/editorial";
import { cn } from "@/lib/utils";
import { useAdventure } from "@/contexts/AdventureContext";
import { useHeroCopy } from "@/hooks/useHeroCopy";
import { HERO_DEFAULTS } from "@/utils/heroCopy";
import { redeemErrorMessage } from "@/utils/couponMessages";
import {
  readCouponAchievements,
  subscribeToCouponAchievements,
  type AchievementData as AchievementDataType,
} from "@/utils/supabaseSync";
import { redeemCoupon, convertCouponId, redeemStopMessage } from "@/utils/redeemCoupon";
import { shownBadges } from "@/utils/couponBadges";
import type { StopsStatus } from "@/utils/lastStops";

export interface Coupon {
  id: number;
  title: string;
  description: string;
  emoji: string;
  color: string;
  requiredStamps: number;
  category?: string;
  /** Coin price to unlock this coupon. Undefined/0 means free. */
  priceCoins?: number;
}

// The built-in coupons, for someone who isn't signed in
const defaultCoupons: Coupon[] = [
  {
    id: 1,
    title: "Free Zoo Negara Entry",
    description: "A fun day exploring the zoo together!",
    emoji: "🦁",
    color: "from-pink-400 to-rose-500",
    requiredStamps: 1,
    category: "adventure",
  },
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

interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  unlockedAt?: number;
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: "adventure-seeker",
    name: "Adventure Seeker",
    description: "Redeemed your first coupon!",
    icon: <Compass className="h-[1.375rem] w-[1.375rem]" />,
  },
  {
    id: "romantic-explorer",
    name: "Romantic Explorer",
    description: "Redeemed at least 5 coupons",
    icon: <Heart className="h-[1.375rem] w-[1.375rem]" />,
  },
  {
    id: "coupon-master",
    name: "Coupon Master",
    description: "Redeemed all available coupons!",
    icon: <Trophy className="h-[1.375rem] w-[1.375rem]" />,
  },
];

const ACHIEVEMENT_STORAGE_KEY = "coupon-achievements";

interface AchievementData {
  redeemedCouponIds: number[];
  achievementsUnlocked: string[];
  achievementTimestamps: Record<string, number>;
}

interface AchievementSealProps {
  achievement: Achievement;
  isUnlocked: boolean;
  isNewlyUnlocked: boolean;
  /** Each seal is pressed by hand, so none of them land straight. */
  tilt: number;
}

/** A milestone as a seal pressed into the book's cover — inked when earned,
    blind-embossed while it is still to come. */
const AchievementSeal = ({
  achievement,
  isUnlocked,
  isNewlyUnlocked,
  tilt,
}: AchievementSealProps) => {
  const reduceMotion = useReducedMotion();

  return (
    <div className="flex max-w-[13rem] items-start gap-3.5">
      <motion.span
        className={cn("ticket-seal shrink-0", !isUnlocked && "ticket-seal--blind")}
        style={{ rotate: tilt }}
        initial={
          isNewlyUnlocked && !reduceMotion
            ? { scale: 2.4, opacity: 0, rotate: tilt - 18 }
            : false
        }
        animate={{ scale: 1, opacity: 1, rotate: tilt }}
        transition={{ type: "spring", stiffness: 620, damping: 24, mass: 0.8 }}
      >
        <span className={cn(isUnlocked && "stamp-ink-texture")}>{achievement.icon}</span>
      </motion.span>

      <div className="pt-1.5">
        <h3
          className={cn(
            "font-mono text-[11px] uppercase leading-tight tracking-[0.14em]",
            isUnlocked ? "text-rose" : "text-muted-foreground"
          )}
        >
          {achievement.name}
        </h3>
        <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">
          {achievement.description}
        </p>
        <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          {isUnlocked ? (
            achievement.unlockedAt ? (
              new Date(achievement.unlockedAt).toLocaleDateString(undefined, {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })
            ) : (
              "pressed"
            )
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-2.5 w-2.5" /> not yet
            </span>
          )}
        </p>
      </div>
    </div>
  );
};

const SEAL_TILTS = [-7, 4, -3];

/** How long the page says "loading" before it says the coupons aren't coming. */
const BOOK_PATIENCE_MS = 15000;
const NOTHING_SPENT: AchievementDataType = { redeemedCouponIds: [], achievementsUnlocked: [], achievementTimestamps: {} };

interface GiftCouponsSectionProps {
  itineraryState: ItineraryItem[];
}

const GiftCouponsSection = ({ itineraryState }: GiftCouponsSectionProps) => {
  const { coupons: contextCoupons, couponsStatus, refreshCoupons, refreshProfile, user, profile } = useAdventure();
  const words = useHeroCopy();
  const [redeemedCoupons, setRedeemedCoupons] = useState<number[]>([]);
  const [selectedCoupon, setSelectedCoupon] = useState<Coupon | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [achievementData, setAchievementData] = useState<AchievementData>({
    redeemedCouponIds: [],
    achievementsUnlocked: [],
    achievementTimestamps: {},
  });
  const [newlyUnlockedAchievements, setNewlyUnlockedAchievements] = useState<string[]>([]);
  const [processingCouponId, setProcessingCouponId] = useState<number | null>(null);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  
  /** The account `redeemedCoupons` was read for. */
  const [spentFor, setSpentFor] = useState<string | null>(null);
  const [spentFailed, setSpentFailed] = useState(false);
  const [spentTry, setSpentTry] = useState(0);
  // Realtime subscription cleanup ref
  const unsubscribeCouponsRef = useRef<(() => void) | null>(null);
  // Track previous unlocked achievements to animate newly unlocked (DB-driven)
  const prevUnlockedRef = useRef<string[]>([]);

  /** Put a read (not a new win) on the page: nothing it holds is celebrated. */
  const showAchievements = useCallback((data: AchievementDataType) => {
    setRedeemedCoupons(data.redeemedCouponIds);
    setAchievementData(data);
    prevUnlockedRef.current = data.achievementsUnlocked;
  }, []);

  // The built-in ones only stand in for someone who isn't signed in: a couple
  // may have hidden them, and theirs can be spent.
  const coupons: Coupon[] = user || contextCoupons.length > 0
    ? contextCoupons.map(c => ({
        id: convertCouponId(c.id),
        title: c.title,
        description: c.description,
        emoji: c.emoji,
        color: c.color,
        requiredStamps: c.requiredStamps,
        category: c.category,
        priceCoins: c.priceCoins,
      }))
    : defaultCoupons;

  const walletCoins = profile?.coins ?? 0;

  // Refresh coupons when component mounts
  useEffect(() => {
    refreshCoupons();
  }, [refreshCoupons]);

  // Subscribe to realtime coupon achievements changes
  useEffect(() => {
    if (!user) {
      // Unsubscribe if user logs out
      if (unsubscribeCouponsRef.current) {
        unsubscribeCouponsRef.current();
        unsubscribeCouponsRef.current = null;
      }
      return;
    }

    // Subscribe to realtime changes
    console.log("Setting up realtime subscription for coupon achievements");
    let stillHere = true;
    const unsubscribe = subscribeToCouponAchievements(user.id, (updatedData) => {
      if (!stillHere) return;
      console.log("Realtime coupon achievements update received:", updatedData);
      
      // Update state with the new data from another device
      setRedeemedCoupons(updatedData.redeemedCouponIds);
      setAchievementData(updatedData);
    });

    unsubscribeCouponsRef.current = unsubscribe;

    // Cleanup on unmount or user change
    return () => {
      stillHere = false;
      if (unsubscribeCouponsRef.current) {
        unsubscribeCouponsRef.current();
        unsubscribeCouponsRef.current = null;
      }
    };
  }, [user]);

  // What's spent comes from the database only, and the book waits for it: a
  // spent coupon must never look like one still to spend. Read last, once the
  // coupons are in, since the partner may have spent one meanwhile.
  const couponsIn = couponsStatus === "ready";
  useEffect(() => {
    setSpentFailed(false);
    if (!user) {
      showAchievements(NOTHING_SPENT);
      setSpentFor(null);
      return;
    }
    if (!couponsIn) {
      setSpentFor(null);
      return;
    }

    let cancelled = false;
    const readSpent = async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        if (cancelled) return;
        try {
          const data = await readCouponAchievements();
          if (cancelled) return;
          showAchievements(data);
          setSpentFor(user.id);
          try {
            localStorage.setItem(ACHIEVEMENT_STORAGE_KEY, JSON.stringify(data));
          } catch (err) {
            console.error("Error saving to localStorage:", err);
          }
          return;
        } catch (error) {
          console.error("Error loading achievement data:", error);
        }
      }
      if (!cancelled) setSpentFailed(true);
    };
    void readSpent();
    return () => {
      cancelled = true;
    };
  }, [user, spentTry, couponsIn, showAchievements]);

  const readStatus: StopsStatus =
    !user ? "ready"
    : couponsStatus === "failed" || (spentFailed && spentFor !== user.id) ? "failed"
    : couponsIn && spentFor === user.id ? "ready"
    : "loading";

  // A connection that never answers ends in the message too.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    setGaveUp(false);
    if (readStatus !== "loading") return;
    const patience = setTimeout(() => setGaveUp(true), BOOK_PATIENCE_MS);
    return () => clearTimeout(patience);
  }, [readStatus, spentTry]);
  const bookStatus = readStatus === "loading" && gaveUp ? "failed" : readStatus;

  const retryBook = useCallback(() => {
    void refreshCoupons();
    setSpentTry((n) => n + 1);
  }, [refreshCoupons]);

  // Try by itself once the signal is back.
  useEffect(() => {
    if (bookStatus === "ready") return;
    window.addEventListener("online", retryBook);
    return () => window.removeEventListener("online", retryBook);
  }, [bookStatus, retryBook]);

  // DB-driven celebration: a newly earned milestone gets pressed into the cover.
  useEffect(() => {
    const prev = prevUnlockedRef.current;
    const current = achievementData.achievementsUnlocked || [];
    const newly = current.filter((id) => !prev.includes(id));
    if (newly.length === 0) {
      prevUnlockedRef.current = current;
      return;
    }

    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate([16, 40, 22]);
    }

    setNewlyUnlockedAchievements(newly);
    const reset = window.setTimeout(() => setNewlyUnlockedAchievements([]), 5000);
    prevUnlockedRef.current = current;
    return () => clearTimeout(reset);
  }, [achievementData.achievementsUnlocked]);

  // Calculate completed stamps
  const completedStamps = itineraryState.filter(item => item.isPast).length;

  // Achievements are persisted and loaded from the DB (single source of truth)

  const handleCouponClick = (coupon: Coupon) => {
    setRedeemError(null);
    setSelectedCoupon(coupon);
    setIsModalOpen(true);
  };

  const handleRedeem = async (id: number): Promise<boolean> => {
    if (!user) {
      // Signed out is not a hiccup, and trying again can't fix it.
      setRedeemError(redeemErrorMessage("signed-out"));
      return false;
    }
    if (processingCouponId != null) return false;

    setProcessingCouponId(id);
    setRedeemError(null);
    try {
      // Redeem by the coupon's own id (custom coupons are strings) so the
      // database can look up its price; the ticket only knows the number.
      const source = contextCoupons.find((c) => convertCouponId(c.id) === id);
      const result = await redeemCoupon({ id: source?.id ?? id });

      if (result.status !== "redeemed" && result.status !== "already") {
        setRedeemError(redeemStopMessage(result.status));
        return false;
      }

      setRedeemedCoupons(result.data.redeemedCouponIds);
      setAchievementData(result.data);
      prevUnlockedRef.current = result.data.achievementsUnlocked;
      // The coins left, read again without keeping the ticket waiting.
      if (source?.priceCoins) void refreshProfile();

      return true;
    } finally {
      setProcessingCouponId(null);
    }
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setSelectedCoupon(null);
  };

  // Check if coupon is unlocked
  const isCouponUnlocked = (coupon: Coupon) => {
    return completedStamps >= coupon.requiredStamps;
  };

  const issued = coupons.length;
  const spent = coupons.filter((c) => redeemedCoupons.includes(c.id)).length;
  const unspent = issued - spent;
  const badges = shownBadges(
    achievementData.achievementsUnlocked,
    coupons.map((c) => c.id),
    redeemedCoupons,
  );
  const selectedSerial = selectedCoupon
    ? coupons.findIndex((c) => c.id === selectedCoupon.id) + 1
    : undefined;

  if (bookStatus !== "ready") {
    return <NotReady status={bookStatus} what="your coupons" onRetry={retryBook} className="min-h-[70vh]" />;
  }

  return (
    <section className="ticketbook bg-background py-14 md:py-20">
      <div className="container px-6">
        {/* ─── the book's cover ─── */}
        <div className="relative mx-auto max-w-[52rem]">
          <motion.div
            className="ticket-stock relative overflow-hidden rounded-3xl border border-[hsl(var(--stock-shade))] px-6 pb-11 pt-10 shadow-[0_2px_2px_hsl(272_30%_30%_/_0.05),0_30px_60px_-40px_hsl(272_44%_28%_/_0.5)] sm:px-10 sm:pb-12 sm:pt-12"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="ticket-guilloche absolute inset-x-0 top-0 h-3" aria-hidden="true" />

            <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
              Book of promises
              <span className="mx-2 text-rose">·</span>
              Series one
              <span className="mx-2 text-rose">·</span>
              Issued for you
            </p>

            <DisplayHeading className="mt-5">
              Little <em>promises</em>, printed and <strong>numbered</strong>
              <span className="dot-accent">.</span>
            </DisplayHeading>

            <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-muted-foreground">
              Every stamp you collect unlocks one. Each ticket is a promise I'll keep.{" "}
              {/* The couple's own line. Until it's in, the usual one holds its space unseen. */}
              <span className={cn("break-words", !words && "invisible")}>{(words ?? HERO_DEFAULTS).coupons}</span>
            </p>

            <p className="mt-7 border-t border-dashed border-[hsl(var(--stock-shade))] pt-4 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Issued {String(issued).padStart(3, "0")}
              <span className="mx-2.5 text-[hsl(var(--stock-shade))]">/</span>
              <span className="text-rose">Unspent {String(unspent).padStart(3, "0")}</span>
              <span className="mx-2.5 text-[hsl(var(--stock-shade))]">/</span>
              Spent {String(spent).padStart(3, "0")}
              <span className="mx-2.5 text-[hsl(var(--stock-shade))]">/</span>
              Stamps {String(completedStamps).padStart(3, "0")}
            </p>

            {/* the seals pressed into the cover */}
            <div className="mt-9 flex flex-wrap gap-x-10 gap-y-7">
              {ACHIEVEMENTS.map((achievement, i) => (
                <AchievementSeal
                  key={achievement.id}
                  achievement={{
                    ...achievement,
                    unlockedAt: achievementData.achievementTimestamps?.[achievement.id],
                  }}
                  isUnlocked={badges.includes(achievement.id)}
                  isNewlyUnlocked={badges.includes(achievement.id) && newlyUnlockedAchievements.includes(achievement.id)}
                  tilt={SEAL_TILTS[i % SEAL_TILTS.length]}
                />
              ))}
            </div>
          </motion.div>

          {/* the cover's perforated bottom edge — the strip tears from here */}
          <div className="relative h-9" aria-hidden="true">
            <span className="ticket-perf ticket-perf--h absolute inset-x-8 top-[1.0625rem] h-[3px]" />
            <span className="ticket-notch -left-[0.5625rem] top-2" />
            <span className="ticket-notch -right-[0.5625rem] top-2" />
          </div>
        </div>

        {/* ─── the strip ─── */}
        <div className="mx-auto mt-4 max-w-[52rem]">
          <header className="flex items-end justify-between gap-6 pb-7">
            <DisplayHeading as="h2">
              Promises <em>yours to spend</em>.
            </DisplayHeading>
            <span className="hidden shrink-0 pb-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground sm:block">
              {String(issued).padStart(3, "0")} tickets
            </span>
          </header>

          <div className="flex flex-col gap-6">
            {coupons.length === 0 && (
              <p className="text-[15px] text-muted-foreground">There are no coupons in the book yet.</p>
            )}
            {coupons.map((coupon, index) => {
              const isRedeemed = redeemedCoupons.includes(coupon.id);
              const isUnlocked = isCouponUnlocked(coupon);
              const isLocked = !isUnlocked && !isRedeemed;
              const isProcessing = processingCouponId === coupon.id;
              // Priced coupons show a Coins badge; if the wallet is short they
              // read as locked too, even once the stamp requirement is met.
              // The coins are taken by redeem_coupon in the database.
              const coinsShort = !!coupon.priceCoins && walletCoins < coupon.priceCoins;

              return (
                <motion.div
                  key={coupon.id}
                  initial={{ opacity: 0, y: 26, rotate: index % 2 ? 0.5 : -0.5 }}
                  whileInView={{ opacity: 1, y: 0, rotate: index % 2 ? 0.35 : -0.35 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{ duration: 0.55, delay: index * 0.07, ease: [0.16, 1, 0.3, 1] }}
                >
                  <TicketVoucher
                    coupon={coupon}
                    serial={index + 1}
                    isRedeemed={isRedeemed}
                    isLocked={isLocked}
                    coinsShort={coinsShort}
                    isProcessing={isProcessing}
                    completedStamps={completedStamps}
                    onOpen={() => handleCouponClick(coupon)}
                  />
                </motion.div>
              );
            })}
          </div>

          {/* ─── the claim slip: a code typed by hand when the camera fails ─── */}
          <GiftClaimSlip />

          {/* ─── the back of the book ─── */}
          <footer className="mt-14 border-t border-dashed border-[hsl(var(--stock-shade))] pt-6">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
              The small print
            </h2>
            <ol className="mt-4 grid gap-2 sm:grid-cols-2 sm:gap-x-10">
              {FINE_PRINT.map((term, i) => (
                <li key={term} className="flex gap-2.5 text-[13px] leading-snug text-muted-foreground">
                  <span className="font-mono text-[10px] leading-[1.5] text-rose">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>{term}</span>
                </li>
              ))}
            </ol>
            <p className="mt-5 font-mono text-[11px] uppercase tracking-[0.16em] text-rose">
              They never expire, so use them whenever you like
            </p>
          </footer>
        </div>

        <VoucherModal
          coupon={selectedCoupon}
          serial={selectedSerial}
          isOpen={isModalOpen}
          onClose={handleCloseModal}
          onRedeem={handleRedeem}
          isRedeemed={selectedCoupon ? redeemedCoupons.includes(selectedCoupon.id) : false}
          isProcessing={selectedCoupon ? processingCouponId === selectedCoupon.id : false}
          error={redeemError}
        />

        {/* ─── close ─── */}
        <motion.div
          className="mx-auto mt-20 max-w-[38rem] text-center"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <DisplayHeading as="h2">
            Go and collect more <em>stamps</em><span className="dot-accent">.</span>
          </DisplayHeading>
          <p className="mb-8 mt-4 text-lg text-muted-foreground">
            Every stamp you press adds one more ticket to the book.
          </p>
          <Link
            to="/stamps"
            className="inline-flex items-center justify-center rounded-[10px] border border-primary bg-primary px-5 py-3 font-medium text-primary-foreground transition-all hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Back to your stamps
          </Link>
        </motion.div>
      </div>
    </section>
  );
};

export default GiftCouponsSection;