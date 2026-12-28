import { useEffect, useState } from "react";
import { crystalBallShows } from "@/utils/crystalBall";
import { loadGlobalAdminSettings } from "@/utils/supabaseSync";

/** Whether to draw the crystal ball. False until the switch has been read, so it never flashes up when it's off. */
export const useCrystalBall = (): boolean => {
  const [shows, setShows] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadGlobalAdminSettings().then((site) => {
      if (!cancelled) setShows(crystalBallShows(site?.crystalBallEnabled ?? null, () => localStorage));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return shows;
};
