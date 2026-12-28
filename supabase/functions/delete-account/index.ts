// delete-account Edge Function: deletes the account of whoever is calling.
//
// The app calls it from /delete-account after asking for the password again:
//   supabase.functions.invoke("delete-account", { body: { confirm: "DELETE" } })
//
// All decisions live in ./handler.ts (tested under node); this file only
// connects it to Supabase. Deploy with verify_jwt on. Needs
// sql/2026-12-27-account-deletion.sql to have been run first, and no secrets
// of its own: Supabase provides the three below.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { handleDeleteAccount, type DeleteDeps, type FileStore } from "./handler.ts";

const PHOTOS = "stamp-photos";
const CARDS = "postcard-designs";
const AUDIO = "couple-wrapped-audio";

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

// Any site may call it, because a call is worth nothing without the person's
// own fresh sign-in, which only the app's own pages hold.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const store = (bucket: string): FileStore => ({
  listFolder: async (path, offset, limit) => {
    const { data, error } = await admin.storage
      .from(bucket)
      .list(path, { offset, limit, sortBy: { column: "name", order: "asc" } });
    if (error) throw error;
    // Supabase marks a folder by giving it no id.
    return (data ?? []).map((entry) => ({ name: entry.name, isFolder: entry.id === null }));
  },
  removeFiles: async (paths) => {
    const { error } = await admin.storage.from(bucket).remove(paths);
    if (error) throw error;
  },
});

const deps: DeleteDeps = {
  ...store(PHOTOS),
  // Asks Supabase Auth, so a forged or revoked token gets nowhere.
  getUserId: async (token) => {
    const { data, error } = await admin.auth.getUser(token);
    return error ? null : (data.user?.id ?? null);
  },
  // The same pair delete_account_data hands things to: linked, not just invited.
  getPartnerId: async (userId) => {
    const { data, error } = await admin
      .from("couples")
      .select("owner_id, partner_id")
      .or(`owner_id.eq.${userId},partner_id.eq.${userId}`)
      .not("partner_id", "is", null)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data ? (data.owner_id === userId ? data.partner_id : data.owner_id) : null;
  },
  cards: {
    ...store(CARDS),
    copyFile: async (from, to) => {
      const { error } = await admin.storage.from(CARDS).copy(from, to);
      if (error) throw error;
    },
  },
  audio: store(AUDIO),
  deleteData: async (userId, rule) => {
    const { error } = await admin.rpc("delete_account_data", { p_user: userId, p_shared: rule });
    if (error) throw error;
  },
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json(405, { error: "post_only" });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const body = await req.json().catch(() => null);
  const result = await handleDeleteAccount(deps, { token, body, now: Math.floor(Date.now() / 1000) });
  return json(result.status, result.body);
});
