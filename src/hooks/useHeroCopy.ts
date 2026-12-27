import { useEffect, useState } from "react";
import { supabase } from "@/utils/supabaseClient";
import {
  HERO_DEFAULTS,
  loadHeroCopy,
  readCachedHero,
  resolveHeroCopy,
  writeCachedHero,
  type HeroCopy,
} from "@/utils/heroCopy";

/** Longest the first visit waits for the saved words before showing the originals. */
const MAX_WAIT_MS = 3000;

/**
 * The main page's header words. `null` only on a device's first visit, while
 * they load: the page keeps the space empty rather than flash the wrong words.
 */
export const useHeroCopy = (): HeroCopy | null => {
  const [copy, setCopy] = useState<HeroCopy | null>(() => readCachedHero(localStorage));

  useEffect(() => {
    let cancelled = false;
    const giveUp = () => {
      if (!cancelled) setCopy((current) => current ?? HERO_DEFAULTS);
    };
    const timer = setTimeout(giveUp, MAX_WAIT_MS);

    loadHeroCopy(supabase).then((result) => {
      clearTimeout(timer);
      if (!result.ok) return giveUp();
      writeCachedHero(localStorage, result.saved);
      if (!cancelled) setCopy(resolveHeroCopy(result.saved));
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return copy;
};
