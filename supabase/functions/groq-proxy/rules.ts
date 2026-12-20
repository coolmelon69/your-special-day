/**
 * Pure rules for the groq-proxy Edge Function.
 *
 * No Deno globals, no fetch, no env, no IO — so supabase/functions/groq-proxy/
 * rules.check.ts runs it under plain node, and index.ts imports it unchanged
 * inside Deno. All the decisions the proxy makes live here; index.ts only does
 * the IO (auth, the usage count, the Groq call).
 */

export const GROQ_MODEL = "llama-3.1-8b-instant";
export const DAILY_LIMIT = 20;

export type PredictionType = "dateIdeas" | "compliments" | "hiddenQualities" | "halalFood";
const TYPES: PredictionType[] = ["dateIdeas", "compliments", "hiddenQualities", "halalFood"];

// ---------- 1. Sign-in check ----------
type Claims = { sub?: unknown; role?: unknown; is_anonymous?: unknown } | null;

export type CallerResult =
  | { ok: true; userId: string }
  | { ok: false; status: number; error: string };

export const checkCaller = (claims: Claims): CallerResult => {
  if (!claims || claims.role !== "authenticated" || typeof claims.sub !== "string" || claims.sub === "") {
    return { ok: false, status: 401, error: "sign_in_required" };
  }
  if (claims.is_anonymous === true) {
    return { ok: false, status: 403, error: "account_required" };
  }
  return { ok: true, userId: claims.sub };
};

// ---------- 2. Request check ----------
export type ParsedRequest =
  | { ok: true; type: PredictionType; location: string | null }
  | { ok: false; status: number; error: string };

export const parseRequest = (body: unknown): ParsedRequest => {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, status: 400, error: "bad_request" };
  }
  const type = (body as { type?: unknown }).type;
  if (typeof type !== "string" || !TYPES.includes(type as PredictionType)) {
    return { ok: false, status: 400, error: "bad_request" };
  }
  // The browser never gets to send a prompt; only halalFood carries a location.
  const rawLocation = (body as { location?: unknown }).location;
  const location = type === "halalFood" && typeof rawLocation === "string" ? rawLocation : null;
  return { ok: true, type: type as PredictionType, location };
};

/** Trim and allow only everyday place-name characters, max 60. Else null. */
export const cleanLocation = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > 60) return null;
  if (!/^[A-Za-z0-9 ,.'-]+$/.test(trimmed)) return null;
  return trimmed;
};

// ---------- Prompt building (prompts live on the server, never the browser) ----------
const PROMPTS: Record<Exclude<PredictionType, "halalFood">, string> = {
  dateIdeas:
    "Suggest exactly 5 creative, romantic, halal, and wallet-friendly date locations within 80km of KL.\n\nREQUIRED FORMAT (must follow exactly for EACH location):\n\n• Spot: [Location Name]\nActivity: [What to do]\nCost: [Price]\n\n• Spot: [Location Name]\nActivity: [What to do]\nCost: [Price]\n\n(Repeat for all 5 locations)\n\nRules:\n- Use bullet point (•) to start each location\n- Always include 'Spot:', 'Activity:', and 'Cost:' labels for each\n- Provide exactly 5 different locations\n- Keep each line under 5 words\n- No dashes, no conversational text\n- Only return the formatted bullet points",
  compliments:
    "Provide exactly one fun, romantic, or whimsical conversation starter for partners per response, ensuring only one question is displayed at a time to allow for deep discussion.",
  hiddenQualities:
    "Provide exactly one deep, introspective question per response designed to help an anxious-avoidant couple foster security and mutual understanding, displaying only the text of the question without any intro, numbering, or filler.",
};

const halalFoodPrompt = (location: string | null): string => {
  const where = location ?? "your area";
  return `Suggest exactly 5 halal food places (cafes, restaurants, and pizza places) within 80km of ${where}.\n\nREQUIRED FORMAT (must follow exactly for EACH location):\n\n• Spot: [Restaurant/Cafe/Pizza Place Name]\nActivity: [Type of cuisine or specialty dish]\nCost: [Price range]\n\n• Spot: [Restaurant/Cafe/Pizza Place Name]\nActivity: [Type of cuisine or specialty dish]\nCost: [Price range]\n\n(Repeat for all 5 locations)\n\nRules:\n- Use bullet point (•) to start each location\n- Always include 'Spot:', 'Activity:', and 'Cost:' labels for each\n- Provide exactly 5 different halal food places (mix of cafes, restaurants, and pizza places)\n- Keep each line under 5 words\n- No dashes, no conversational text\n- Only return the formatted bullet points`;
};

export type GroqPayload = {
  model: string;
  messages: { role: "user"; content: string }[];
  temperature: number;
  max_tokens: number;
};

export const buildGroqPayload = (type: PredictionType, location: string | null): GroqPayload => {
  const content = type === "halalFood" ? halalFoodPrompt(location) : PROMPTS[type];
  return {
    model: GROQ_MODEL,
    messages: [{ role: "user", content }],
    temperature: 0.9,
    max_tokens: type === "dateIdeas" || type === "halalFood" ? 400 : 150,
  };
};

// ---------- 3. Daily limit ----------
/** The usage day in Malaysia time (UTC+8), as YYYY-MM-DD. */
export const usageDay = (now: Date): string =>
  new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);

/** `count` is the new count after this call was added. */
export const checkDailyLimit = (count: number, limit: number): { allowed: boolean; remaining: number } => ({
  allowed: count <= limit,
  remaining: Math.max(0, limit - count),
});

// ---------- 4. Map Groq's answer to what the app gets ----------
type GroqOutcome = { timedOut: true } | { status: number; body: unknown };

export const mapGroqResult = (
  outcome: GroqOutcome,
): { status: number; body: { text: string } | { error: string } } => {
  if ("timedOut" in outcome && outcome.timedOut) {
    return { status: 504, body: { error: "ai_timeout" } };
  }
  const { status, body } = outcome as { status: number; body: unknown };
  if (status === 200) {
    const text =
      typeof (body as any)?.choices?.[0]?.message?.content === "string"
        ? (body as any).choices[0].message.content.trim()
        : "";
    if (text) return { status: 200, body: { text } };
    return { status: 502, body: { error: "ai_empty" } };
  }
  if (status === 401 || status === 403) return { status: 502, body: { error: "ai_unavailable" } };
  if (status === 429) return { status: 503, body: { error: "ai_busy" } };
  return { status: 502, body: { error: "ai_unavailable" } };
};

// ---------- CORS ----------
export const corsHeaders = (origin: string | null, allowed: string[]): Record<string, string> => {
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
};
