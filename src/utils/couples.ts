/**
 * Pairing two accounts into a couple — invite codes, the shared journey link,
 * and the admin-identity RPCs that ride along with it (`is_pair_owner`,
 * `grant_coins`). See docs/superpowers/specs/2026-08-09-couples-pairing-design.md.
 *
 * The `couples` row is the source of truth. `create_invite`/`redeem_invite`
 * are `security definer` RPCs — ownership and linking are decided server-side,
 * the client never sends a user id or a couple id.
 */
// Lazy rather than a static import: `supabaseClient.ts` reads `import.meta.env`
// at module scope, which only exists under Vite. A static import would pull
// that in the moment anything imports this file — including `couples.check.ts`
// running under plain `node`, which has no `import.meta.env` and would crash
// before a single assertion runs. Deferring to first RPC call keeps the pure
// helpers below testable with no bundler in the loop.
import { forgetSharedReads, shareInFlight } from "./shareInFlight.ts";
import { isSiteOwnerMetadata } from "./siteAccess.ts";

const getSupabase = async () => (await import("./supabaseClient.ts")).supabase;

export interface Couple {
  id: string;
  ownerId: string;
  partnerId: string | null;
  inviteCode: string;
  codeExpiresAt: string; // ISO
  linkedAt: string | null; // ISO
  createdAt: string | null;
}

export type RedeemFailure =
  | "not_found"
  | "expired"
  | "already_used"
  | "already_linked"
  | "own_code"
  | "no_profile"
  | "error";

export type RedeemResult = { status: "linked" } | { status: "error"; reason: RedeemFailure };

/** No O, 0, I, 1 — codes get read aloud and retyped on a phone. */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;

/**
 * Client-side code generator. NOT what actually mints an invite — the
 * authoritative code always comes back from `create_invite()` on the server.
 * This exists only so the self-check can exercise the alphabet/length rules
 * without a database, and for any optimistic UI that wants to preview a shape
 * before the RPC resolves. Never send a client-generated code to `redeem_invite`
 * expecting it to work; only a server-minted code is ever valid.
 */
export const generateInviteCode = (rng: () => number = Math.random): string => {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  }
  return code;
};

/** "ABC234" -> "ABC-234" — display only, never sent back over the wire like this. */
export const formatInviteCode = (code: string): string =>
  `${code.slice(0, 3)}-${code.slice(3)}`;

/** "abc-234", "abc 234", "ABC234" -> "ABC234". Strip separators, uppercase.
 *  The SQL side normalises too; doing it here as well means a bad-looking
 *  code never round-trips through the network just to get rejected. */
export const normalizeInviteCode = (input: string): string =>
  input.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();

/** Pure comparison so the UI can show "expired" without waiting on a round trip. */
export const isCodeExpired = (couple: Couple, now: Date = new Date()): boolean =>
  new Date(couple.codeExpiresAt).getTime() <= now.getTime();

type CoupleRow = {
  id: string;
  owner_id: string;
  partner_id: string | null;
  invite_code: string;
  code_expires_at: string;
  linked_at: string | null;
  created_at: string | null;
};

const mapCouple = (row: CoupleRow): Couple => ({
  id: row.id,
  ownerId: row.owner_id,
  partnerId: row.partner_id ?? null,
  inviteCode: row.invite_code,
  codeExpiresAt: row.code_expires_at,
  linkedAt: row.linked_at ?? null,
  createdAt: row.created_at ?? null,
});

/**
 * Create (or re-fetch) this account's invite. Calling it twice before
 * redemption is safe — the RPC returns the existing code instead of minting a
 * second one, so a page refresh can't orphan invites. Raises server-side if
 * the caller is already in a couple; that surfaces here as a null return.
 */
export const createInvite = async (): Promise<string | null> => {
  const supabase = await getSupabase();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase.rpc("create_invite");
    forgetSharedReads();
    if (error) {
      console.error("Error creating invite:", error);
      return null;
    }
    return typeof data === "string" ? data : null;
  } catch (error) {
    console.error("Error creating invite:", error);
    return null;
  }
};

/** Which couple is someone's, when they have more than one row: the one with
 *  two people in it wins over an invite they made that nobody used. */
export const pickCouple = (couples: Couple[]): Couple | null =>
  couples.find((couple) => couple.partnerId) ?? couples[0] ?? null;

/**
 * The couple of the person signed in, selectable directly under RLS by either
 * member. `couple: null` is a real answer: they have none. Anything that stops
 * us from knowing is `ok: false`, because "no couple" opens the admin page.
 *
 * Pass the id of the person it's for, and an answer about anyone else, or
 * about nobody, doesn't count either.
 */
export const loadCoupleResult = async (userId?: string): Promise<{ ok: true; couple: Couple | null } | { ok: false }> => {
  const supabase = await getSupabase();
  if (!supabase) return { ok: false };

  try {
    // The saved session, not a round trip: the database checks who's asking anyway.
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user || (userId !== undefined && user.id !== userId)) return { ok: false };

    const { data, error } = await shareInFlight(`couple:${user.id}`, async () =>
      supabase
        .from("couples")
        .select("id, owner_id, partner_id, invite_code, code_expires_at, linked_at, created_at")
        .or(`owner_id.eq.${user.id},partner_id.eq.${user.id}`),
    );

    if (error || !data) return { ok: false };
    return { ok: true, couple: pickCouple((data as CoupleRow[]).map(mapCouple)) };
  } catch (error) {
    console.error("Error loading couple:", error);
    return { ok: false };
  }
};

/** The same, for places where not knowing reads as having none. */
export const loadCouple = async (): Promise<Couple | null> => {
  const read = await loadCoupleResult();
  return read.ok ? read.couple : null;
};

/** User-facing copy for each redeem failure. Specific per case on purpose — a
 *  vague or silent failure here is the worst outcome in this app: she would
 *  believe she's paired, see an empty journey, and read her old data as gone. */
export const REDEEM_MESSAGES: Record<RedeemFailure, string> = {
  not_found: "That code doesn't match anything. Check the letters and try again.",
  expired: "That code has expired. Ask them to open their invite again for a fresh one.",
  already_used: "That code has already been used to link an account.",
  already_linked: "You're already paired with someone, and this account can't link twice.",
  own_code: "That's your own code! Send it to them instead, and they can type it in here.",
  no_profile: "Almost there! Finish setting up your trainer profile first, then come back and link.",
  error: "Something went wrong linking your accounts. Nothing changed, so please try again.",
};

/**
 * Redeem an invite code. Normalises client-side before sending (the SQL side
 * also normalises, so this is belt-and-suspenders, not the source of truth).
 * The RPC returns one of a fixed set of strings rather than a boolean so every
 * rejection reason can be surfaced on its own — no silent no-ops.
 */
export const redeemInvite = async (code: string): Promise<RedeemResult> => {
  const supabase = await getSupabase();
  if (!supabase) return { status: "error", reason: "error" };

  try {
    const { data, error } = await supabase.rpc("redeem_invite", {
      p_code: normalizeInviteCode(code),
    });
    forgetSharedReads();
    if (error) {
      console.error("Error redeeming invite:", error);
      return { status: "error", reason: "error" };
    }
    if (data === "linked") return { status: "linked" };
    if (
      data === "not_found" ||
      data === "expired" ||
      data === "already_used" ||
      data === "already_linked" ||
      data === "own_code" ||
      data === "no_profile"
    ) {
      return { status: "error", reason: data };
    }
    return { status: "error", reason: "error" };
  } catch (error) {
    console.error("Error redeeming invite:", error);
    return { status: "error", reason: "error" };
  }
};

/** Whether the signed-in account is the couple's owner — the admin. Every
 *  admin action gates on this server-side too; this is for the UI to decide
 *  what to show, not the actual security boundary. */
export const isPairOwner = async (): Promise<boolean> => {
  const supabase = await getSupabase();
  if (!supabase) return false;

  try {
    const { data, error } = await supabase.rpc("is_pair_owner");
    if (error) {
      console.error("Error checking pair owner:", error);
      return false;
    }
    return data === true;
  } catch (error) {
    console.error("Error checking pair owner:", error);
    return false;
  }
};

/**
 * Whether the signed-in account is a site owner, the only accounts allowed to
 * switch the site lock (critical issue #2). Says nothing about their couple. Reads the
 * session's app_metadata, the same claim the RLS policy on
 * global_admin_settings reads from the token, so the switch shows exactly
 * when a save would be accepted. The server is the real boundary; this only
 * decides whether the page shows the switch.
 *
 * After the role is set in the dashboard, the owner has to sign out and back
 * in once so the new token carries it.
 */
export const isSiteOwner = async (): Promise<boolean> => {
  const supabase = await getSupabase();
  if (!supabase) return false;

  try {
    const { data } = await supabase.auth.getSession();
    return isSiteOwnerMetadata(data.session?.user?.app_metadata);
  } catch (error) {
    console.error("Error checking site owner:", error);
    return false;
  }
};

/**
 * Testing control: dissolve the pair. Owner only — the RPC raises for anyone
 * else, so a false here means either "not the owner" or "no couple".
 *
 * Returns both accounts to solo, keeping every shared row but handing it back
 * to whoever authored it. It does NOT restore the partner's pre-link rows:
 * `adopt_owner_journey` deleted those at link time. See
 * sql/2026-08-09-unlink-couple.sql.
 */
export const unlinkCouple = async (): Promise<boolean> => {
  const supabase = await getSupabase();
  if (!supabase) return false;

  try {
    const { data, error } = await supabase.rpc("unlink_couple");
    forgetSharedReads();
    if (error) {
      console.error("Error unlinking couple:", error);
      return false;
    }
    return data === true;
  } catch (error) {
    console.error("Error unlinking couple:", error);
    return false;
  }
};

/** Success, or the reason it failed — already worded for a person to read. */
export type GrantResult = { ok: true } | { ok: false; message: string };

/**
 * Turn whatever came back from a `grant_coins` call into something worth
 * showing. Postgres `raise exception` text arrives as `error.message`, and it
 * is already the most specific thing anyone knows about the failure — a
 * generic "please try again" in its place sends the reader looking for a
 * network problem when the server just told them the actual rule they hit.
 * Only the missing-function case gets rewritten, because "Could not find the
 * function public.grant_coins" means a migration was never run and nothing
 * about retrying will help.
 */
const grantMessage = (error: { message?: string } | null): string => {
  const raw = error?.message ?? "";
  if (raw.includes("only the pair owner can grant coins")) {
    return "Coins open up once you've made an invite code, above under Partner.";
  }
  if (raw.includes("Could not find the function")) {
    return "The database is missing the coin functions. Run sql/2026-08-09-couples.sql and sql/2026-08-15-grant-coins-solo.sql, then try again.";
  }
  return raw || "Could not grant coins. Check your connection and try again.";
};

/**
 * Admin escape hatch: grant coins to either trainer's own balance. "partner"
 * needs the partner's uuid, which only the couple row has — load it, pick
 * whichever of ownerId/partnerId isn't the caller, and pass that as p_target.
 * With no couple or no partner linked yet, there's nobody to grant to, so this
 * fails without calling the RPC at all.
 *
 * Returns the failure reason rather than a bare false: every rejection here is
 * a server-side rule the caller can act on ("only the pair owner…", "grant
 * amount exceeds the 500 coin cap"), and flattening them into one retry prompt
 * is what made a solo account's permanent lockout look like a flaky network.
 */
export const grantCoins = async (amount: number, target: "me" | "partner"): Promise<GrantResult> => {
  const supabase = await getSupabase();
  if (!supabase) return { ok: false, message: "Not connected to the database." };

  try {
    if (target === "me") {
      const { data, error } = await supabase.rpc("grant_coins", { p_amount: amount });
      if (error) {
        console.error("Error granting coins:", error);
        return { ok: false, message: grantMessage(error) };
      }
      return data === true ? { ok: true } : { ok: false, message: "No trainer profile to grant to." };
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false, message: "You're signed out. Sign in and try again." };

    const couple = await loadCouple();
    if (!couple || !couple.partnerId) {
      return { ok: false, message: "No partner linked yet. Link one first, then you can top them up." };
    }

    const partnerId = couple.ownerId === user.id ? couple.partnerId : couple.ownerId;

    const { data, error } = await supabase.rpc("grant_coins", {
      p_amount: amount,
      p_target: partnerId,
    });
    if (error) {
      console.error("Error granting coins:", error);
      return { ok: false, message: grantMessage(error) };
    }
    return data === true ? { ok: true } : { ok: false, message: "That trainer has no profile to grant to." };
  } catch (error) {
    console.error("Error granting coins:", error);
    return { ok: false, message: grantMessage(error as { message?: string }) };
  }
};

/** One trainer's team, as the admin panel sees it. */
export interface CoupleTeam {
  userId: string;
  displayName: string;
  /** Null on a profile saved before teams existed — `teamFor()` resolves it. */
  teamId: string | null;
  isSelf: boolean;
}

/**
 * Both halves' current team. Owner only, and only ever two rows.
 *
 * This needs an RPC because `profiles_select` is `auth.uid() = user_id`: the
 * admin can set the partner's team but, without this, could not read what it
 * currently is — so the panel would render every partner row preselected to
 * whatever the fallback happens to be, and "change" would look like a no-op.
 * Never returns an empty array in practice — the caller always has their own
 * profile row. Null means the call itself failed, which the panel must show as
 * an error rather than as "you have no card": the two look identical from an
 * empty array, and the likeliest failure is this file's SQL not having been run
 * on the database yet.
 */
export const loadCoupleTeams = async (): Promise<CoupleTeam[] | null> => {
  const supabase = await getSupabase();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase.rpc("couple_teams");
    if (error) {
      console.error("Error loading couple teams:", error);
      return null;
    }
    return (data ?? []).map((row: { user_id: string; display_name: string; team_id: string | null; is_self: boolean }) => ({
      userId: row.user_id,
      displayName: row.display_name,
      teamId: row.team_id ?? null,
      isSelf: row.is_self,
    }));
  } catch (error) {
    console.error("Error loading couple teams:", error);
    return null;
  }
};

/**
 * Set a trainer's team. Owner only — the RPC raises for anyone else, and
 * rejects any id that isn't one of the three.
 *
 * Takes the target uuid directly rather than a "me" | "partner" flag the way
 * `grantCoins` does: the caller already has both uuids in hand from
 * `loadCoupleTeams`, so re-deriving one here would only be a second chance to
 * pick the wrong row.
 */
export const setTeam = async (teamId: string, targetUserId: string): Promise<boolean> => {
  const supabase = await getSupabase();
  if (!supabase) return false;

  try {
    const { data, error } = await supabase.rpc("set_team", {
      p_team_id: teamId,
      p_target: targetUserId,
    });
    if (error) {
      console.error("Error setting team:", error);
      return false;
    }
    return data === true;
  } catch (error) {
    console.error("Error setting team:", error);
    return false;
  }
};

/**
 * The first name of whoever made an invite code, for asking "Link with Aina?"
 * before the two are linked. Null for a code that wouldn't work, and whenever it
 * can't be read: the question is asked without a name then.
 * See sql/invite-name/2027-01-02-invite-name.sql.
 */
export const loadInviterName = async (code: string): Promise<string | null> => {
  const supabase = await getSupabase();
  if (!supabase) return null;
  try {
    const { data } = await supabase.rpc("invite_from", { p_code: normalizeInviteCode(code) });
    return typeof data === "string" && data ? data : null;
  } catch {
    return null;
  }
};

/** The other person's name, for either of the two. Null when unlinked or unreadable. */
export const loadPartnerName = async (): Promise<string | null> => {
  const supabase = await getSupabase();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase.rpc("partner_name");
    if (error) {
      console.error("Error loading partner name:", error);
      return null;
    }
    return typeof data === "string" ? data : null;
  } catch (error) {
    console.error("Error loading partner name:", error);
    return null;
  }
};
