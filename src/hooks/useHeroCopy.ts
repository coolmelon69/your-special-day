import { useEffect, useState } from "react";
import { useAdventure } from "@/contexts/AdventureContext";
import { getCurrentSession } from "@/utils/auth";
import { deviceStore } from "@/utils/guestProgress";
import { supabase } from "@/utils/supabaseClient";
import {
  HERO_DEFAULTS,
  loadHeroCopy,
  readCachedHero,
  resolveHeroCopy,
  writeCachedHero,
  type HeroCopy,
} from "@/utils/heroCopy";

/** Longest a first visit waits for the saved words before showing the originals. */
const MAX_WAIT_MS = 3000;

export type HeroWords = {
  /** Null while a first visit is still loading them. */
  copy: HeroCopy | null;
  /** The database has said what this account saved. False while loading, signed
   *  out, or when `copy` is only a stand-in for words that couldn't be read. */
  known: boolean;
};

const WAITING: HeroWords = { copy: null, known: false };

/**
 * The words whoever is signed in sees: their couple's own, or the originals.
 * `copy` stays null until that's known, so a page keeps the space empty rather
 * than flash the wrong words.
 */
export const useHeroWords = (): HeroWords => {
  const { user } = useAdventure();
  const [words, setWords] = useState<HeroWords>(WAITING);

  useEffect(() => {
    let cancelled = false;
    const show = (copy: HeroCopy, known: boolean) => {
      if (!cancelled) setWords({ copy, known });
    };
    const giveUp = () => {
      if (!cancelled) setWords((current) => (current.copy ? current : { copy: HERO_DEFAULTS, known: false }));
    };
    const timer = setTimeout(giveUp, MAX_WAIT_MS);

    const run = async () => {
      // The context's user starts empty while sign-in is being restored, so
      // ask the stored session, which knows straight away.
      const userId = user?.id ?? (await getCurrentSession())?.user.id;
      if (!userId) return show(HERO_DEFAULTS, false);

      const cached = readCachedHero(deviceStore(), userId);
      if (cached) show(cached, false);

      const result = await loadHeroCopy(supabase);
      if (result.ok) {
        writeCachedHero(deviceStore(), userId, result.saved);
        show(resolveHeroCopy(result.saved), true);
      } else if (!cached) {
        show(HERO_DEFAULTS, false);
      }
    };
    void run().finally(() => clearTimeout(timer));

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user?.id]);

  return words;
};

/** Only the words, for a page that just shows them. */
export const useHeroCopy = (): HeroCopy | null => useHeroWords().copy;
