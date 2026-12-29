import { useEffect, useMemo } from "react";
import { useAdventure } from "@/contexts/AdventureContext";
import { deviceStore } from "@/utils/guestProgress";
import { pageLook, rememberLinked, wasLinked, type PageLook } from "@/utils/pageLook";

/** Which look the person at this page gets, or null until that's known. */
export const usePageLook = (): PageLook | null => {
  const { adminAccount, isLinked } = useAdventure();
  const { userId, checked } = adminAccount;
  const remembered = useMemo(() => userId !== null && wasLinked(deviceStore(), userId), [userId]);

  useEffect(() => {
    if (userId && checked) rememberLinked(deviceStore(), userId, isLinked);
  }, [userId, checked, isLinked]);

  return pageLook({ userId, checked, linked: isLinked, remembered });
};
