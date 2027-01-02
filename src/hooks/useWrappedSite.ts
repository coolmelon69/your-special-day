import { useEffect, useState } from "react";
import { loadGlobalAdminSettings } from "@/utils/supabaseSync";
import { customAudioAllowed, wrappedShows } from "@/utils/wrappedSite";

/** Wrapped and custom-song switches. Both stay on until a read says otherwise. */
export const useWrappedSite = (): { wrappedOn: boolean; customAudioOn: boolean } => {
  const [wrappedOn, setWrappedOn] = useState(true);
  const [customAudioOn, setCustomAudioOn] = useState(true);

  useEffect(() => {
    let cancelled = false;
    loadGlobalAdminSettings().then((site) => {
      if (cancelled) return;
      setWrappedOn(wrappedShows(site?.wrappedEnabled));
      setCustomAudioOn(customAudioAllowed(site?.wrappedCustomAudioEnabled));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return { wrappedOn, customAudioOn };
};
