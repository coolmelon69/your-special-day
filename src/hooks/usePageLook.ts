import { useEffect, useMemo, useState } from "react";
import { useAdventure } from "@/contexts/AdventureContext";
import { deviceStore } from "@/utils/guestProgress";
import { pageLook, readLook, rememberLook, type PageLook } from "@/utils/pageLook";

/** Longest a page keeps those parts blank for an account it knows nothing about. */
const PATIENCE_MS = 15000;

/** Which look the person at this page gets, or null until that's known. */
export const usePageLook = (): PageLook | null => {
  const { adminAccount, isLinked } = useAdventure();
  const { userId, checked, failed } = adminAccount;
  const remembered = useMemo(() => (userId ? readLook(deviceStore(), userId) : null), [userId]);

  const [waitedFor, setWaitedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!userId || checked) return;
    const patience = setTimeout(() => setWaitedFor(userId), PATIENCE_MS);
    return () => clearTimeout(patience);
  }, [userId, checked]);

  useEffect(() => {
    if (userId && checked) rememberLook(deviceStore(), userId, isLinked ? "couple" : "standard");
  }, [userId, checked, isLinked]);

  return pageLook({ userId, checked, linked: isLinked, remembered, gaveUp: failed || waitedFor === userId });
};
