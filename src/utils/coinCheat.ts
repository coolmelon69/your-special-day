/**
 * Coin cheat page (/cheats): the setter tops up his own or his partner's
 * coins. Plan: docs/plans/2026-12-19-coin-cheat-page.md
 *
 * The client rules here are for a quick answer on the page only. The real
 * guard is `grant_coins` in sql/2026-12-19-coin-cheat.sql, which refuses
 * anyone who isn't the pair owner, for every target.
 *
 * Supabase is loaded lazily, as in couples.ts, so the pure helpers below run
 * under plain `node` in coinCheat.check.ts.
 */
const getSupabase = async () => (await import("./supabaseClient.ts")).supabase;

/** Same cap as `grant_coins`. */
export const CHEAT_MAX_PER_GRANT = 500;

/** The quick buttons, smallest first. */
export const CHEAT_PRESETS = [50, 100, 250, 500] as const;

export const CHEAT_NOTE_MAX = 120;

export type CheatTarget = "me" | "partner";

export type AmountCheck = { ok: true; amount: number } | { ok: false; message: string };

export const OWNER_ONLY_MESSAGE = "Only the setter can use cheats.";
const CAP_MESSAGE = `Up to ${CHEAT_MAX_PER_GRANT} coins at a time.`;
const NOT_SET_UP_MESSAGE =
  "The cheat isn't set up in the database yet. Run sql/2026-12-19-coin-cheat.sql first.";

/** Whole numbers from 1 to the cap. Anything else is refused before any call. */
export const validateCheatAmount = (input: string): AmountCheck => {
  const text = input.trim();
  if (text === "") return { ok: false, message: "Enter at least 1 coin." };
  if (!/^\d+$/.test(text)) return { ok: false, message: "Enter a whole number of coins." };
  const amount = Number(text);
  if (amount < 1) return { ok: false, message: "Enter at least 1 coin." };
  if (amount > CHEAT_MAX_PER_GRANT) return { ok: false, message: CAP_MESSAGE };
  return { ok: true, amount };
};

/** Who the page offers to top up. The partner, or anyone not owning a pair, gets nobody. */
export const cheatTargetsFor = ({ isOwner, hasPartner }: { isOwner: boolean; hasPartner: boolean }): CheatTarget[] => {
  if (!isOwner) return [];
  return hasPartner ? ["me", "partner"] : ["me"];
};

/** Server text to plain words. Unknown text is passed through: it is the most specific thing anyone knows. */
export const cheatErrorMessage = (raw: string): string => {
  if (!raw) return "Couldn't add coins. Check your connection and try again.";
  if (raw.includes("Could not find the function") || raw.includes("does not exist")) return NOT_SET_UP_MESSAGE;
  if (raw.includes("only the pair owner")) return OWNER_ONLY_MESSAGE;
  if (raw.includes("500 coin cap")) return CAP_MESSAGE;
  if (raw.includes("yourself or your partner")) return "You can only top up yourself or your linked partner.";
  if (raw.includes("sign in")) return "You're signed out. Sign in and try again.";
  return raw;
};

// --- database calls -------------------------------------------------------

export interface CheatBalance {
  userId: string;
  displayName: string;
  coins: number;
  isSelf: boolean;
}

export interface CheatGrant {
  id: number;
  targetId: string;
  amount: number;
  note: string | null;
  createdAt: string;
}

export type Loaded<T> = { ok: true; data: T } | { ok: false; message: string };

/** Both balances, owner first. Owner only (`couple_coin_balances`). */
export const loadCheatBalances = async (): Promise<Loaded<CheatBalance[]>> => {
  const supabase = await getSupabase();
  if (!supabase) return { ok: false, message: "Not connected to the database." };
  const { data, error } = await supabase.rpc("couple_coin_balances");
  if (error) return { ok: false, message: cheatErrorMessage(error.message ?? "") };
  const rows = (data ?? []) as Array<{ user_id: string; display_name: string | null; coins: number | null; is_self: boolean }>;
  return {
    ok: true,
    data: rows.map((r) => ({
      userId: r.user_id,
      displayName: r.display_name?.trim() || (r.is_self ? "You" : "Partner"),
      coins: r.coins ?? 0,
      isSelf: r.is_self,
    })),
  };
};

/** The setter's last few grants. RLS lets only the setter read them. */
export const loadRecentCheatGrants = async (limit = 10): Promise<CheatGrant[]> => {
  const supabase = await getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("coin_grants")
    .select("id, target_id, amount, note, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return (data as Array<{ id: number; target_id: string; amount: number; note: string | null; created_at: string }>).map((r) => ({
    id: r.id,
    targetId: r.target_id,
    amount: r.amount,
    note: r.note,
    createdAt: r.created_at,
  }));
};

/** Add coins. `targetUserId` null means yourself. */
export const addCheatCoins = async (
  amount: number,
  targetUserId: string | null,
  note: string,
): Promise<{ ok: true } | { ok: false; message: string }> => {
  const supabase = await getSupabase();
  if (!supabase) return { ok: false, message: "Not connected to the database." };
  const trimmed = note.trim().slice(0, CHEAT_NOTE_MAX);
  const args: Record<string, unknown> = { p_amount: amount };
  if (targetUserId) args.p_target = targetUserId;
  if (trimmed) args.p_note = trimmed;
  try {
    const { data, error } = await supabase.rpc("grant_coins", args);
    if (error) return { ok: false, message: cheatErrorMessage(error.message ?? "") };
    return data === true ? { ok: true } : { ok: false, message: "That account has no trainer profile yet." };
  } catch (error) {
    return { ok: false, message: cheatErrorMessage((error as { message?: string })?.message ?? "") };
  }
};
