/**
 * The gifts half of the diary, kept beside it: same account key, so signing in
 * as someone else drops both.
 */
import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAdventure } from "@/contexts/AdventureContext";
import { diaryKeys } from "@/hooks/useDiary";
import { listGifts, loadCoins, openGift, sendGiftPage } from "@/utils/diaryGifts";
import { giftRefusal, giftsByEntry, pageCoins, type DiaryGift, type GiftKind } from "@/utils/gifts";
import { notifyPartnerOfEntry } from "@/utils/pushSupport";
import { supabase } from "@/utils/supabaseClient";
import type { DiaryEntry, DiaryEntryDraft } from "@/types/diary";

const NO_GIFTS: DiaryGift[] = [];

export const useDiaryGifts = (userId: string | null) => {
  const queryClient = useQueryClient();
  const { refreshProfile } = useAdventure();
  const giftsKey = useMemo(() => ["diary", userId, "gifts"], [userId]);
  const coinsKey = useMemo(() => ["diary", userId, "coins"], [userId]);

  // Never older than the pages: a page that turns up without its parcel looks like one that had none.
  const { data } = useQuery({ queryKey: giftsKey, queryFn: listGifts, enabled: !!userId, staleTime: 0 });
  const ready = !!data;
  // Read afresh each time the diary is opened: coins are earned all over the app.
  const { data: coins = null } = useQuery({ queryKey: coinsKey, queryFn: () => loadCoins(userId!), enabled: !!userId && ready, staleTime: 0 });
  const gifts = data ?? NO_GIFTS;

  const [isSending, setSending] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  /** After a page is saved: the new balance everywhere, and a word about what the page paid. */
  const settle = useCallback(
    async (spent: number, known?: number) => {
      if (!userId || !ready) return;
      const before = queryClient.getQueryData<number>(coinsKey) ?? null;
      const after = known ?? (await loadCoins(userId).catch(() => null));
      if (after === null) return;
      queryClient.setQueryData(coinsKey, after);
      const paid = pageCoins(before, after, spent);
      if (paid > 0) toast.success(`${paid} ${paid === 1 ? "coin" : "coins"} for today's page`);
      void refreshProfile();
    },
    [userId, ready, queryClient, coinsKey, refreshProfile],
  );

  /** Null when it went. Otherwise what to tell the writer. */
  const sendGift = useCallback(
    async (pageId: string, draft: DiaryEntryDraft, files: File[], gift: GiftKind): Promise<string | null> => {
      setSending(true);
      const result = await sendGiftPage(pageId, draft, files, gift);
      setSending(false);
      if ("refused" in result) {
        void queryClient.invalidateQueries({ queryKey: coinsKey });
        return giftRefusal(result.refused);
      }
      const { entry } = result;
      queryClient.setQueryData<DiaryEntry[]>(diaryKeys.entries(userId), (old = []) => [{ ...entry, photos: [] }, ...old.filter((e) => e.id !== entry.id)]);
      void queryClient.invalidateQueries({ queryKey: diaryKeys.entries(userId) });
      void queryClient.invalidateQueries({ queryKey: giftsKey });
      void settle(gift.price, result.coins);
      void notifyPartnerOfEntry(
        entry,
        supabase ? (name, opts) => supabase!.functions.invoke(name, opts as { body: Record<string, unknown> }) : null,
      );
      return null;
    },
    [queryClient, coinsKey, giftsKey, userId, settle],
  );

  /** The opened gift, or null when it wouldn't open. */
  const open = useCallback(
    async (gift: DiaryGift): Promise<DiaryGift | null> => {
      setOpeningId(gift.id);
      const inside = await openGift(gift.id);
      setOpeningId(null);
      if (!inside) {
        toast.error("That wouldn't open. Try again in a moment.");
        return null;
      }
      const opened = { ...gift, gift: inside, openedAt: new Date().toISOString() };
      queryClient.setQueryData<DiaryGift[] | null>(giftsKey, (old) => old?.map((g) => (g.id === gift.id ? opened : g)) ?? old);
      void queryClient.invalidateQueries({ queryKey: giftsKey });
      return opened;
    },
    [queryClient, giftsKey],
  );

  /** A page was torn out: its gift may be gone and its coins back. */
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: giftsKey });
    void queryClient.invalidateQueries({ queryKey: coinsKey });
    void refreshProfile();
  }, [queryClient, giftsKey, coinsKey, refreshProfile]);

  return {
    /** False on a database without gifts, and until the first read is in. */
    ready,
    gifts,
    byEntry: useMemo(() => giftsByEntry(gifts), [gifts]),
    coins,
    isSending,
    openingId,
    sendGift,
    open,
    settle,
    refresh,
  };
};
