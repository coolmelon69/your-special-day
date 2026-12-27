import { useMemo } from "react";
import { useAdventure } from "@/contexts/AdventureContext";
import { useAllCafePlaces, useCafeCategories } from "@/hooks/useCafes";
import { computeAchievements } from "@/utils/cafeAchievements";
import { collectedStampXp, computeTrainerStats } from "@/utils/trainerCard";

/**
 * The signed-in trainer's XP and level. Shared by the trainer card and the
 * couple's shop page, so a price can't be locked on one and open on the other.
 *
 * `ready` is false until the badge data is in: before that the level reads
 * lower than it is.
 */
export const useTrainerStats = () => {
  const { profile, itineraryState, trainerConfig } = useAdventure();
  const categories = useCafeCategories();
  const places = useAllCafePlaces();

  const achievements = useMemo(
    () => computeAchievements(categories.data ?? [], places.data ?? []),
    [categories.data, places.data],
  );

  const badges = achievements.filter((a) => a.unlocked).length;
  const collectedStamps = itineraryState.filter((i) => i.isPast);
  const visits = (places.data ?? []).filter((p) => p.status === "visited").length;
  const rareItems = (profile?.items ?? []).filter((item) => item.rarity === "rare").length;
  // Per-stamp XP overrides mean the count alone can't price the stamps.
  const stats = computeTrainerStats(
    badges,
    collectedStamps.length,
    visits,
    trainerConfig,
    rareItems,
    collectedStampXp(collectedStamps, trainerConfig),
  );

  return { achievements, stats, ready: !!categories.data && !!places.data };
};
