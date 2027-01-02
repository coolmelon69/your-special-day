/**
 * Sending, seeing and opening gifts. The rules are in gifts.ts and, for
 * anything to do with coins, in the database: sql/diary-gifts/.
 */
import { getCurrentUser } from "./auth";
import { entryFields, attachNewPhotos, updateEntry } from "./diary";
import { validateDraft } from "./diaryValidation";
import { rowToGift, type DiaryGift, type DiaryGiftRow, type GiftKind, type GiftRefusal } from "./gifts";
import { isSupabaseAvailable, supabase } from "./supabaseClient";
import type { DiaryEntry, DiaryEntryDraft, DiaryEntryRow } from "@/types/diary";

/** PostgREST's code for "no such function": a database without sql/diary-gifts/. */
const NO_FUNCTION = "PGRST202";

/** Every gift sent to or by this person. Null when the database has no gifts
 *  yet, and then nothing about them is shown. Throws when the read fails. */
export const listGifts = async (): Promise<DiaryGift[] | null> => {
  if (!isSupabaseAvailable() || !supabase) return null;
  const { data, error } = await supabase.rpc("my_diary_gifts");
  if (error) {
    if (error.code === NO_FUNCTION) return null;
    console.error("Error loading gifts:", error);
    throw new Error(error.message);
  }
  return ((data ?? []) as DiaryGiftRow[]).map(rowToGift);
};

/** What's in the signed-in person's purse. Throws when it can't be read. */
export const loadCoins = async (userId: string): Promise<number> => {
  if (!isSupabaseAvailable() || !supabase) throw new Error("Not connected");
  const { data, error } = await supabase.from("profiles").select("coins").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { coins?: number } | null)?.coins ?? 0;
};

export type SendGiftResult = { entry: DiaryEntry; coins: number } | { refused: GiftRefusal };

/**
 * Save a page and the gift that goes with it. The database does both and takes
 * the coins in one step, or does nothing.
 *
 * `pageId` is made up once per page and sent again on every try. If an earlier
 * try got through and only its answer was lost, the database finds that page
 * and charges nothing; words changed since then are saved over it here.
 */
export const sendGiftPage = async (pageId: string, draft: DiaryEntryDraft, files: File[], gift: GiftKind): Promise<SendGiftResult> => {
  if (!isSupabaseAvailable() || !supabase || !validateDraft(draft).ok) return { refused: "failed" };
  const fields = entryFields(draft);
  const design = fields.design ?? null;

  try {
    const { data, error } = await supabase.rpc("send_gift_page", {
      p_id: pageId, p_entry_date: fields.entry_date, p_title: fields.title, p_body: fields.body,
      p_mood: fields.mood, p_design: design, p_gift: gift.key, p_price: gift.price,
    });
    const answer = data as { status?: string; entry?: DiaryEntryRow; coins?: number } | null;
    if (error || !answer) {
      console.error("Error sending a gift:", error);
      return { refused: "failed" };
    }
    if (answer.status === "short" || answer.status === "price" || answer.status === "no_partner") return { refused: answer.status };
    if (answer.status !== "sent" || !answer.entry) return { refused: "failed" };

    const row = answer.entry;
    const entry = await attachNewPhotos(row, files);
    const changed = row.body !== fields.body || (row.title ?? null) !== fields.title || (row.mood ?? null) !== fields.mood || (row.design ?? null) !== design;
    const newest = changed ? await updateEntry(row.id, { ...draft, design, photos: entry.photos }) : null;
    return { entry: newest ?? entry, coins: answer.coins ?? 0 };
  } catch (err) {
    console.error("Error in sendGiftPage:", err);
    return { refused: "failed" };
  }
};

/** Unwrap one. What was inside, or null when it wouldn't open. */
export const openGift = async (giftId: string): Promise<string | null> => {
  if (!isSupabaseAvailable() || !supabase || !(await getCurrentUser())) return null;
  try {
    const { data, error } = await supabase.rpc("open_diary_gift", { p_id: giftId });
    if (error) {
      console.error("Error opening a gift:", error);
      return null;
    }
    return typeof data === "string" ? data : null;
  } catch (err) {
    console.error("Error in openGift:", err);
    return null;
  }
};
