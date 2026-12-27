import { useCallback, useEffect, useState } from "react";
import { loadShopAccess } from "@/utils/itemShopConfig";

/**
 * Does this account have a shop of its own to change, and who is the other
 * half? "error" is an answer that didn't arrive, so nobody is told to link a
 * partner they already have. The database checks again on every write.
 */
export type ShopAccess = "loading" | "error" | { canEdit: boolean; partner: string };

export const useShopAccess = (userId: string | null): { access: ShopAccess; retry: () => void } => {
  const [access, setAccess] = useState<ShopAccess>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setAccess("loading");
    if (!userId) return;
    let cancelled = false;
    loadShopAccess().then((next) => {
      if (!cancelled) setAccess(next ?? "error");
    });
    return () => {
      cancelled = true;
    };
  }, [userId, attempt]);

  return { access, retry: useCallback(() => setAttempt((n) => n + 1), []) };
};
