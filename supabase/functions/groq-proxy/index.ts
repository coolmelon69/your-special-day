// groq-proxy Edge Function.
//
// Holds GROQ_API_KEY as a function secret so it never reaches the browser.
// All decisions live in ./rules.ts (pure, tested under node); this file only
// does IO: read the caller, count the daily use, call Groq.
//
// Deno runtime. Deploy with verify_jwt on.
//
// deno-lint-ignore-file no-explicit-any
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  checkCaller,
  parseRequest,
  cleanLocation,
  buildGroqPayload,
  usageDay,
  checkDailyLimit,
  mapGroqResult,
  corsHeaders,
  DAILY_LIMIT,
} from "./rules.ts";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_TIMEOUT_MS = 10_000;

const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const json = (
  status: number,
  body: Record<string, unknown>,
  origin: string | null,
): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(origin, allowedOrigins) },
  });

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin, allowedOrigins) });
  }
  if (req.method !== "POST") {
    return json(405, { error: "method_not_allowed" }, origin);
  }

  // 1. Who is calling? The platform already verified the JWT (verify_jwt on);
  //    read the claims from the Authorization header to decide anon vs real.
  let claims: any = null;
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (token) {
    try {
      const payload = token.split(".")[1];
      claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    } catch {
      claims = null;
    }
  }
  const caller = checkCaller(claims);
  if (!caller.ok) {
    return json(caller.status, { error: caller.error }, origin);
  }

  // 2. What did they ask for?
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const parsed = parseRequest(body);
  if (!parsed.ok) {
    return json(parsed.status, { error: parsed.error }, origin);
  }

  // 3. Count today's use. Service-role client, so RLS on ai_usage (no policies)
  //    doesn't block it. The count goes up before Groq is called.
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const day = usageDay(new Date());
  const { data: newCount, error: usageError } = await admin.rpc("increment_ai_usage", {
    p_user_id: caller.userId,
    p_day: day,
    p_limit: DAILY_LIMIT,
  });
  if (usageError || typeof newCount !== "number") {
    return json(500, { error: "server_error" }, origin);
  }
  const limit = checkDailyLimit(newCount, DAILY_LIMIT);
  if (!limit.allowed) {
    return json(429, { error: "daily_limit" }, origin);
  }

  // 4. Build the prompt on the server and call Groq.
  const location = parsed.type === "halalFood" ? cleanLocation(parsed.location) : null;
  const payload = buildGroqPayload(parsed.type, location);

  const groqKey = Deno.env.get("GROQ_API_KEY") ?? "";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GROQ_TIMEOUT_MS);
  let outcome: { timedOut: true } | { status: number; body: unknown };
  try {
    const res = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${groqKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const resBody = await res.json().catch(() => null);
    outcome = { status: res.status, body: resBody };
  } catch (err) {
    outcome = err instanceof Error && err.name === "AbortError"
      ? { timedOut: true }
      : { status: 502, body: null };
  } finally {
    clearTimeout(timer);
  }

  // 5. Map to what the app gets. Groq's own error text and key never go back.
  const result = mapGroqResult(outcome);
  return json(result.status, result.body as Record<string, unknown>, origin);
});
