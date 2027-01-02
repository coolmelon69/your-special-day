// Supabase Edge Function: notify-partner
//
// Called by the app right after a diary entry saves:
//   supabase.functions.invoke("notify-partner", { body: { kind: "diary_entry", id } })
// Pushes "New diary entry / From <name>" to every phone the partner turned
// notifications on for, with ", with a gift" when one came with it. The entry's
// text, and which gift it was, are never sent.
//
// The rules live in ../_shared/diaryPush.ts (checked by
// src/utils/diaryPush.check.ts); this file only wires them to Supabase and the
// push service.
//
// It also answers { kind: "vapid_public_key" } with the public push key the app
// subscribes with.
//
// Push keys: none to set. The first call makes a key pair and keeps it in
// public.push_vapid_keys (service role only, see ../_shared/vapidKeys.ts).
// Optional secret VAPID_SUBJECT overrides the contact address push services see.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { handleNotify, type NotifyDeps, type NotifyKind } from "../_shared/diaryPush.ts";
import { DEFAULT_VAPID_SUBJECT, ensureVapidKeys, isPublicKeyRequest, type VapidStore } from "../_shared/vapidKeys.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || DEFAULT_VAPID_SUBJECT;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "POST only" });

  // Who is calling: checked against Supabase Auth, not trusted from the body.
  const authHeader = req.headers.get("Authorization") ?? "";
  const asCaller = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await asCaller.auth.getUser();
  if (userError || !userData?.user) return json(401, { error: "sign in first" });
  const callerId = userData.user.id;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "bad body" });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  const keyStore: VapidStore = {
    load: async () => {
      const { data, error } = await admin
        .from("push_vapid_keys")
        .select("public_key, private_key")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      return data ? { publicKey: data.public_key, privateKey: data.private_key } : null;
    },
    insertIfAbsent: async (keys) => {
      const { error } = await admin
        .from("push_vapid_keys")
        .upsert(
          { id: 1, public_key: keys.publicKey, private_key: keys.privateKey },
          { onConflict: "id", ignoreDuplicates: true },
        );
      if (error) throw error;
    },
  };

  let keys;
  try {
    keys = await ensureVapidKeys(keyStore);
  } catch (err) {
    console.error("notify-partner: push keys unavailable", err);
    return json(500, { error: "push keys unavailable" });
  }

  // The app asks for the public half before it subscribes a phone.
  if (isPublicKeyRequest(body)) return json(200, { publicKey: keys.publicKey });

  webpush.setVapidDetails(VAPID_SUBJECT, keys.publicKey, keys.privateKey);

  const deps: NotifyDeps = {
    now: () => Date.now(),
    loadEntry: async (id) => {
      const { data } = await admin
        .from("diary_entries")
        .select("id, user_id, couple_id, created_at")
        .eq("id", id)
        .maybeSingle();
      return data ?? null;
    },
    hasGift: async (id) => {
      const { count } = await admin
        .from("diary_gifts")
        .select("id", { count: "exact", head: true })
        .eq("entry_id", id);
      return (count ?? 0) > 0;
    },
    claimEvent: async (kind: NotifyKind, refId) => {
      const { data, error } = await admin
        .from("push_events")
        .upsert({ kind, ref_id: refId }, { onConflict: "kind,ref_id", ignoreDuplicates: true })
        .select("ref_id");
      if (error) throw error;
      return (data ?? []).length > 0;
    },
    loadCouple: async (id) => {
      const { data } = await admin
        .from("couples")
        .select("id, owner_id, partner_id")
        .eq("id", id)
        .maybeSingle();
      return data ?? null;
    },
    loadDisplayName: async (userId) => {
      const { data } = await admin
        .from("profiles")
        .select("display_name, trainer_name")
        .eq("user_id", userId)
        .maybeSingle();
      return data?.display_name || data?.trainer_name || null;
    },
    loadSubscriptions: async (userId) => {
      const { data } = await admin
        .from("push_subscriptions")
        .select("id, user_id, endpoint, p256dh, auth")
        .eq("user_id", userId);
      return data ?? [];
    },
    sendPush: async (sub, payload) => {
      try {
        const res = await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { TTL: 60 * 60 * 24, urgency: "normal" },
        );
        return { status: res.statusCode };
      } catch (err) {
        // web-push throws on any non-2xx; the status decides whether the phone is gone.
        const status = (err as { statusCode?: number }).statusCode;
        if (typeof status === "number") return { status };
        throw err;
      }
    },
    deleteSubscription: async (id) => {
      await admin.from("push_subscriptions").delete().eq("id", id);
    },
  };

  try {
    const result = await handleNotify(deps, callerId, body);
    return json(result.status === "bad-request" ? 400 : 200, result);
  } catch (err) {
    console.error("notify-partner failed", err);
    return json(500, { error: "could not send" });
  }
});
