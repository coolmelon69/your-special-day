import { useEffect, useState } from "react";
import { useAdventure } from "@/contexts/AdventureContext";
import { loadPartnerName } from "@/utils/couples";

/** The other person's name once the two are linked. Undefined while it's being read, null when there's none or it can't be read. */
export const usePartnerName = (): string | null | undefined => {
  const { isLinked, couple } = useAdventure();
  const [name, setName] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!isLinked) return;
    let cancelled = false;
    void loadPartnerName().then((read) => {
      if (!cancelled) setName(read);
    });
    return () => {
      cancelled = true;
    };
  }, [isLinked, couple?.id]);
  return isLinked ? name : null;
};
