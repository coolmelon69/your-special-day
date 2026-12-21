import { supabase } from "@/utils/supabaseClient";
import { getCurrentUser } from "@/utils/auth";
import { prepareDataUrlForUpload } from "@/utils/imageUploadPrep";
import { extensionFor } from "@/utils/uploadGuard";
import type { Rarity } from "@/utils/pokeItems";
import type { ProfileRead } from "@/utils/profileLoad";
import { getSignedPhotoUrl } from "./signedPhoto";

/** Trainer photos share the `stamp-photos` bucket the app already provisions —
 *  a second bucket would only be a second set of policies to keep in step. */
const PHOTO_BUCKET = "stamp-photos";

export interface Profile {
  userId: string;
  displayName: string;
  birthday: string; // ISO date, "YYYY-MM-DD"
  trainerName: string;
  avatarId: string;
  /** TeamId from `trainerCard.ts`. Null for profiles created before teams existed. */
  teamId: string | null;
  /** Public URL of an uploaded portrait. Null falls back to the emoji avatar. */
  photoUrl: string | null;
  /** ISO timestamp the row was created — the card's "joined" date. */
  createdAt: string | null;
  /** Checkpoint drops, oldest first. Append-only — items are keepsakes, never spent. */
  items: OwnedItem[];
  /** Shop currency. Earned alongside items, spent on `purchases`. */
  coins: number;
  /** Owned cosmetic SKU ids from `shop.ts`. */
  purchases: string[];
  /** Selected `CardMaterial.id` from `trainerCard.ts`, or null for the default look.
   *  Ordinary profile field — the SKU that unlocks it lives in `purchases`, this is
   *  just "which owned one is currently worn." */
  cardMaterial: string | null;
  /** Selected `CardFrame.id` from `trainerCard.ts`, or null for the default look. */
  cardFrame: string | null;
  /** Custom line under the trainer name, unlocked by `card.title`. Null until set. */
  cardTitle: string | null;
  /** `couples.id` once linked, null while solo. Solo behaves exactly as before —
   *  see docs/superpowers/specs/2026-08-09-couples-pairing-design.md. */
  coupleId: string | null;
}

export interface OwnedItem {
  slug: string;
  rarity: Rarity;
  /** The checkpoint key it dropped from — also the uniqueness key for payouts. */
  source: string;
  /** ISO timestamp, set server-side by `record_drop`. */
  at: string;
  /** How many are in the stack. Absent on everything written before the quantity
   *  migration, which reads as one — use `qtyOf` rather than reading it raw. */
  qty?: number;
  /** ISO timestamp the last one was cashed in, set by `redeem_item`. Absent on
   *  everything written before that migration, which reads as unspent. A stamped
   *  entry is a spent one: kept so rare-drop XP survives, hidden from the bag. */
  redeemedAt?: string | null;
}

/** Stack size, defaulting the pre-quantity rows to the one copy they represent. */
export const qtyOf = (item: OwnedItem): number => (item.redeemedAt ? 0 : (item.qty ?? 1));

/** Tolerant read of the `items` jsonb: a malformed row must not blank the bag. */
const parseItems = (raw: unknown): OwnedItem[] => {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is OwnedItem =>
      !!entry &&
      typeof entry === "object" &&
      typeof (entry as OwnedItem).slug === "string" &&
      typeof (entry as OwnedItem).source === "string",
  );
};

const parsePurchases = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((entry): entry is string => typeof entry === "string") : [];

/**
 * Read the profile, telling "no row yet" (ok, null) apart from "the read
 * failed" (not ok). Only the first may send someone to first-time setup; a
 * network blip used to look the same and led setup to save a blank card over
 * a real one. See profileLoad.ts.
 */
export const loadProfileResult = async (userId: string): Promise<ProfileRead<Profile>> => {
  if (!supabase) return { ok: false };

  try {
    const { data, error } = await supabase
      .from("profiles")
      .select(
        "user_id, display_name, birthday, trainer_name, avatar_id, team_id, photo_url, created_at, items, coins, purchases, card_material, card_frame, card_title, couple_id",
      )
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      console.error("Error loading profile:", error);
      return { ok: false };
    }
    if (!data) return { ok: true, profile: null };

    // Private bucket: sign the stored path (or old public URL) for viewing.
    const signedPhotoUrl = await getSignedPhotoUrl(supabase, data.photo_url ?? null);

    return {
      ok: true,
      profile: {
        userId: data.user_id,
        displayName: data.display_name,
        birthday: data.birthday,
        trainerName: data.trainer_name,
        avatarId: data.avatar_id,
        teamId: data.team_id ?? null,
        photoUrl: signedPhotoUrl ?? data.photo_url ?? null,
        createdAt: data.created_at ?? null,
        items: parseItems(data.items),
        coins: typeof data.coins === "number" ? data.coins : 0,
        purchases: parsePurchases(data.purchases),
        cardMaterial: data.card_material ?? null,
        cardFrame: data.card_frame ?? null,
        cardTitle: data.card_title ?? null,
        // Tolerant: a migration that hasn't landed yet must not blank the profile.
        coupleId: data.couple_id ?? null,
      },
    };
  } catch (error) {
    console.error("Error loading profile:", error);
    return { ok: false };
  }
};

/** Null for both "no row" and "read failed". Prefer `loadProfileResult` where the difference matters. */
export const loadProfile = async (userId: string): Promise<Profile | null> => {
  const read = await loadProfileResult(userId);
  return read.ok ? read.profile : null;
};

/**
 * First-time setup's write. Inserts only: if a row already exists (setup was
 * shown by mistake, or on two tabs), it is left untouched rather than saved
 * over with a blank photo and styles.
 *   "created"  the row is new
 *   "exists"   a row was already there; reload it
 *   "error"    nothing was saved
 */
export const createProfile = async (profile: Profile): Promise<"created" | "exists" | "error"> => {
  if (!supabase) return "error";

  try {
    const { error } = await supabase.from("profiles").insert({
      user_id: profile.userId,
      display_name: profile.displayName,
      birthday: profile.birthday,
      trainer_name: profile.trainerName,
      avatar_id: profile.avatarId,
      team_id: profile.teamId,
      photo_url: profile.photoUrl,
      card_material: profile.cardMaterial,
      card_frame: profile.cardFrame,
      card_title: profile.cardTitle,
    });
    if (!error) return "created";
    // 23505: unique violation on profiles_pkey (user_id).
    if (error.code === "23505") return "exists";
    console.error("Error creating profile:", error);
    return "error";
  } catch (error) {
    console.error("Error creating profile:", error);
    return "error";
  }
};

/**
 * Save the editable half of the profile.
 *
 * `items`, `coins` and `purchases` are deliberately absent: they are only ever
 * written by the `record_drop` and `buy_sku` functions. Including them here
 * would let a profile edit held open since before a checkpoint write the old
 * bag and balance back over the new ones.
 */
export const saveProfile = async (profile: Profile): Promise<boolean> => {
  if (!supabase) return false;

  try {
    const { error } = await supabase.from("profiles").upsert({
      user_id: profile.userId,
      display_name: profile.displayName,
      birthday: profile.birthday,
      trainer_name: profile.trainerName,
      avatar_id: profile.avatarId,
      team_id: profile.teamId,
      photo_url: profile.photoUrl,
      card_material: profile.cardMaterial,
      card_frame: profile.cardFrame,
      card_title: profile.cardTitle,
    });
    return !error;
  } catch (error) {
    console.error("Error saving profile:", error);
    return false;
  }
};

/**
 * Record a checkpoint drop and pay out its coins.
 *
 * `source` is the checkpoint key and the uniqueness key — the database refuses
 * a second payout for the same one, so re-opening a reveal cannot re-roll or
 * double-pay. Returns false when the drop was already recorded (or there is no
 * session), which the caller treats as "already hers", not as an error.
 */
export const recordDrop = async (
  source: string,
  slug: string,
  rarity: Rarity,
): Promise<boolean> => {
  if (!supabase) return false;

  try {
    const { data, error } = await supabase.rpc("record_drop", {
      p_source: source,
      p_slug: slug,
      p_rarity: rarity,
    });
    if (error) {
      console.error("Error recording drop:", error);
      return false;
    }
    return data === true;
  } catch (error) {
    console.error("Error recording drop:", error);
    return false;
  }
};

/**
 * Buy a cosmetic. The price is decided by the database, not sent from here.
 * Returns false for "not enough coins" and for "already owned" — in both cases
 * nothing was charged.
 */
export const buySku = async (sku: string): Promise<boolean> => {
  if (!supabase) return false;

  try {
    const { data, error } = await supabase.rpc("buy_sku", { p_sku: sku });
    if (error) {
      console.error("Error buying sku:", error);
      return false;
    }
    return data === true;
  } catch (error) {
    console.error("Error buying sku:", error);
    return false;
  }
};

/**
 * Why a purchase didn't happen. Worth distinguishing because the three cases
 * need three different things from the reader: spend a coupon, wait, or run the
 * migration. Lumping them into `false` sends her to check a balance that was
 * never the problem.
 */
export type BuyItemResult = "ok" | "refused" | "unknown-item" | "error";

/**
 * Buy `qty` of a Poké item off the shop shelf. Price comes from `buy_item`,
 * never from here — the client sends how many, never how much. "refused" means
 * the coins weren't there; nothing was charged.
 */
export const buyItem = async (slug: string, qty = 1): Promise<BuyItemResult> => {
  if (!supabase) return "error";

  try {
    const { data, error } = await supabase.rpc("buy_item", { p_slug: slug, p_qty: qty });
    if (error) {
      console.error("Error buying item:", error);
      // `buy_item` raises for a slug it holds no price for. That means the shelf
      // in the client has grown past the migration the database is running — a
      // deploy problem, not anything about this purchase.
      return /unknown item/i.test(error.message ?? "") ? "unknown-item" : "error";
    }
    return data === true ? "ok" : "refused";
  } catch (error) {
    console.error("Error buying item:", error);
    return "error";
  }
};

/**
 * Cash in an item's real-life coupon. Single-use: the database refuses a second
 * redeem for the same `source`, so a double-tap or a stale tab returns false
 * rather than spending it twice.
 */
export const redeemItem = async (source: string): Promise<boolean> => {
  if (!supabase) return false;

  try {
    const { data, error } = await supabase.rpc("redeem_item", { p_source: source });
    if (error) {
      console.error("Error redeeming item:", error);
      return false;
    }
    return data === true;
  } catch (error) {
    console.error("Error redeeming item:", error);
    return false;
  }
};

// Granting coins moved to src/utils/couples.ts. The `grant_coins` RPC now takes
// a target (the caller or their partner) and gates on `is_pair_owner()`, so the
// self-only wrapper that used to live here had no callers left.

/**
 * Upload a portrait for the trainer card. `dataURL` comes straight off a file input
 * reader. Returns the public URL, or null if anything in the chain failed.
 */
export const uploadTrainerPhoto = async (dataURL: string): Promise<string | null> => {
  if (!supabase) return null;

  const user = await getCurrentUser();
  if (!user) return null;

  try {
    // Type allowlist, size cap and downscale (see uploadGuard.ts). This path used
    // to upload whatever the file input handed over, with its own mime type.
    const prepared = await prepareDataUrlForUpload(dataURL);
    if (prepared.ok === false) {
      console.warn("Trainer photo refused before upload:", prepared.message);
      return null;
    }

    // Timestamped so a replacement never serves the previous portrait from cache.
    const path = `${user.id}/trainer/portrait-${Date.now()}.${extensionFor(prepared.type)}`;
    const { error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(path, prepared.blob, { contentType: prepared.type, upsert: true });
    if (error) {
      console.error("Error uploading trainer photo:", error);
      return null;
    }

    // Private bucket: store the path; signed for the owner/partner at render time.
    return path;
  } catch (error) {
    console.error("Error uploading trainer photo:", error);
    return null;
  }
};
