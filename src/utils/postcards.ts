/**
 * The postcard designs' Supabase layer: cards made from a photo, which cards a
 * couple switched off, and the two names written on them.
 *
 * Same habits as `diary.ts`: guard first, log failures, return a safe value
 * instead of throwing. With nothing loaded the diary still works, on the
 * built-in cards and the plain page.
 *
 * Tables, bucket and policies: sql/diary-postcards/2026-12-27-diary-postcards.sql.
 */
import { supabase, isSupabaseAvailable } from "./supabaseClient";
import { getCurrentUser } from "./auth";
import { checkUploadBytes } from "./uploadGuard";
import { designFromRow } from "./postcardDesigns";
import type { PostcardDesign, PostcardDesignRow, PostcardLayout } from "@/types/postcard";

/** Private. Pictures open only through a link signed for someone allowed to see them. */
const BUCKET = "postcard-designs";
const SIGNED_URL_SECONDS = 60 * 60;

/** Every card you, your partner or the site owner made, retired ones included:
 *  entries already sent in one still need it. */
export const listPhotoDesigns = async (): Promise<PostcardDesign[]> => {
  if (!isSupabaseAvailable() || !supabase) return [];
  const user = await getCurrentUser();
  if (!user) return [];

  try {
    const { data, error } = await supabase
      .from("postcard_designs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      console.error("Error loading postcard designs:", error);
      return [];
    }
    const rows = (data ?? []) as PostcardDesignRow[];
    const paths = rows.flatMap((r) => [r.front_path, r.back_path]).filter((p): p is string => !!p);
    const urls = new Map<string, string>();
    if (paths.length > 0) {
      const { data: signed, error: signError } = await supabase.storage
        .from(BUCKET)
        .createSignedUrls(paths, SIGNED_URL_SECONDS);
      if (signError) console.error("Error opening postcard pictures:", signError);
      signed?.forEach((s, i) => {
        if (s.signedUrl) urls.set(paths[i], s.signedUrl);
      });
    }
    return rows
      .map((r) =>
        designFromRow(r, user.id, {
          front: (r.front_path && urls.get(r.front_path)) || null,
          back: (r.back_path && urls.get(r.back_path)) || null,
        }),
      )
      .filter((d): d is PostcardDesign => d !== null);
  } catch (err) {
    console.error("Error in listPhotoDesigns:", err);
    return [];
  }
};

export interface NewPhotoDesign {
  name: string;
  /** True offers it to every couple. The database allows that for the site owner only. */
  shared: boolean;
  width: number;
  height: number;
  front: Blob | null;
  back: Blob | null;
  layout: PostcardLayout;
}

/** Upload both sides, then add the card. If any step fails the files that did
 *  land are cleared, so a retry starts clean. Null means nothing was saved. */
export const createPhotoDesign = async (input: NewPhotoDesign): Promise<string | null> => {
  if (!isSupabaseAvailable() || !supabase) return null;
  const user = await getCurrentUser();
  if (!user) return null;

  const id = crypto.randomUUID();
  const uploaded: string[] = [];
  const bucket = supabase.storage.from(BUCKET);

  const put = async (side: "front" | "back", blob: Blob | null): Promise<string | null> => {
    if (!blob) return null;
    const check = checkUploadBytes(new Uint8Array(await blob.arrayBuffer()), blob.type);
    if (!check.ok) throw new Error(`postcard ${side} refused before upload`);
    const path = `${user.id}/${id}/${side}.jpg`;
    const { error } = await bucket.upload(path, blob, { contentType: blob.type });
    if (error) throw error;
    uploaded.push(path);
    return path;
  };

  try {
    const front_path = await put("front", input.front);
    const back_path = await put("back", input.back);
    const { error } = await supabase.from("postcard_designs").insert({
      id,
      name: input.name.trim(),
      shared: input.shared,
      width: input.width,
      height: input.height,
      front_path,
      back_path,
      layout: input.layout,
    });
    if (error) throw error;
    return id;
  } catch (err) {
    console.error("Error adding postcard design:", err);
    if (uploaded.length > 0) await bucket.remove(uploaded).catch(() => undefined);
    return null;
  }
};

/** Stop offering a card you made. Entries already sent in it keep it. */
export const retirePhotoDesign = async (id: string): Promise<boolean> => {
  if (!isSupabaseAvailable() || !supabase) return false;
  try {
    const { data, error } = await supabase
      .from("postcard_designs")
      .update({ retired_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error) console.error("Error retiring postcard design:", error);
    // RLS answers someone else's card with zero rows and no error.
    return !error && !!data && data.length > 0;
  } catch (err) {
    console.error("Error in retirePhotoDesign:", err);
    return false;
  }
};

/** The cards either of you switched off. */
export const listHiddenDesigns = async (): Promise<string[]> => {
  if (!isSupabaseAvailable() || !supabase) return [];
  try {
    const { data, error } = await supabase.from("postcard_hidden").select("design");
    if (error) {
      console.error("Error loading hidden postcards:", error);
      return [];
    }
    return [...new Set(((data ?? []) as Array<{ design: string }>).map((row) => row.design))];
  } catch (err) {
    console.error("Error in listHiddenDesigns:", err);
    return [];
  }
};

/** Switch a card off or back on for both of you. Switching on clears the row
 *  whichever of you made it. */
export const setDesignHidden = async (design: string, hidden: boolean): Promise<boolean> => {
  if (!isSupabaseAvailable() || !supabase) return false;
  try {
    const { error } = hidden
      ? await supabase.from("postcard_hidden").insert({ design })
      : await supabase.from("postcard_hidden").delete().eq("design", design);
    // Already switched off (a double tap, or the other phone) is what was asked for.
    if (error && !(hidden && error.code === "23505")) {
      console.error("Error switching a postcard:", error);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Error in setDesignHidden:", err);
    return false;
  }
};

/** User id to name, for you and your partner only. */
export const loadCardNames = async (): Promise<Record<string, string>> => {
  if (!isSupabaseAvailable() || !supabase) return {};
  try {
    const { data, error } = await supabase.rpc("couple_names");
    if (error) {
      console.error("Error loading names for the card:", error);
      return {};
    }
    return Object.fromEntries(
      ((data ?? []) as Array<{ user_id: string; name: string }>).map((row) => [row.user_id, row.name]),
    );
  } catch (err) {
    console.error("Error in loadCardNames:", err);
    return {};
  }
};
