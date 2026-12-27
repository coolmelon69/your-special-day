# Groq proxy: keep the Groq key out of the browser

Status: plan only. Nothing is built, deployed or changed in Supabase yet.

## Where the app calls Groq today

There is one call site:

- `src/utils/aiService.ts` → `generatePrediction(type, location?)` reads
  `VITE_GROQ_API_KEY` and calls `https://api.groq.com/openai/v1/chat/completions`
  straight from the browser. Anything prefixed `VITE_` is baked into the built
  JavaScript, so anyone who opens the site can read the key.
- Its only caller is `src/components/FortuneTellerSection.tsx` (home page, four
  buttons: Date Ideas, Foodies, Fun Questions, Deep Talks). When the call returns
  `null`, the section already falls back to the presets in `src/utils/predictions.ts`.

The old key has expired, so nothing live is at risk. The goal is that the new key
never reaches the browser.

## The design

```
browser ── supabase.functions.invoke("groq-proxy", { type, location }) ──▶
  Edge Function groq-proxy (holds GROQ_API_KEY as a function secret)
    1. check the caller's sign-in
    2. check the request
    3. count today's use for this user, refuse past the limit
    4. build the prompt on the server and call Groq (10 s timeout)
    5. return { text } or a short error code
```

### 1. Sign-in check
- Supabase checks the JWT before the function runs (verify_jwt stays on).
- Inside, read the user from the token. Refuse:
  - no token or not `authenticated` → 401 `sign_in_required`
  - an anonymous session (`is_anonymous: true`) → 403 `account_required`.
    The app no longer calls `signInAnonymously`, but if anonymous sign-ins are on
    in the project, anyone with the public anon key could make one, so the
    function must not count them as signed in.
- Signed-out visitors keep getting the presets, as today.

### 2. Request check
- Body is `{ type, location? }`. `type` must be one of `dateIdeas`, `compliments`,
  `hiddenQualities`, `halalFood`, else 400 `bad_request`.
- The browser never sends a prompt. The four prompts move into the function, so
  the proxy can't be used as a free general chatbot.
- `location` is only used for `halalFood`: trimmed, newlines removed, letters,
  spaces and `, . ' -` only, max 60 characters, else it falls back to "your area".
- Only POST (and the CORS preflight). Allowed origins come from a function
  setting `ALLOWED_ORIGINS` (your live site, plus `http://localhost:8080` for dev);
  other origins get no CORS headers. I couldn't find the live address in the repo.

### 3. Daily limit per user
- Default 20 calls per user per day, day counted in Malaysia time
  (it resets at midnight KL, 16:00 UTC).
- New table `ai_usage (user_id, day, count)`, RLS on with no policies, so only the
  function (service role) can touch it. One SQL function
  `increment_ai_usage(user_id, day, limit)` adds one and returns the new count in a
  single statement, so two taps at once can't both slip past the limit.
- Over the limit → 429 `daily_limit`. The count goes up before Groq is called,
  so failed Groq calls still count (keeps a broken loop from burning the quota).
- SQL goes in `sql/2026-12-19-ai-usage.sql` for you to run.

### 4. Errors
| What happened | Function returns | App shows |
|---|---|---|
| Groq answers with text | 200 `{ text }` | the AI answer |
| Groq answers with no text | 502 `ai_empty` | presets |
| Groq says key invalid/expired (401/403) | 502 `ai_unavailable` | presets |
| Groq rate limit (429) | 503 `ai_busy` | presets |
| Groq 5xx | 502 `ai_unavailable` | presets |
| Groq takes over 10 s | 504 `ai_timeout` | presets |
| Usage table unreachable | 500 `server_error` | presets |

Groq's own error text and the key are never sent back to the browser or logged.

### 5. App change
- `generatePrediction` calls `supabase.functions.invoke("groq-proxy", …)` instead
  of Groq, returns `null` on any error or with no session, so the presets still
  cover every failure. Location detection stays in the browser.
- Remove `VITE_GROQ_API_KEY` from the code, from `.env` and from Vercel's
  environment variables.

### Code layout
- `supabase/functions/groq-proxy/rules.ts` — pure logic (no Deno, no network), so
  it runs under plain `node` like the other `*.check.ts` files.
- `supabase/functions/groq-proxy/index.ts` — the Deno handler that wires rules,
  the usage RPC and the Groq call.
- `supabase/functions/groq-proxy/rules.check.ts` — the test cases (written now).

## Steps
1. Plan (this file) — done.
2. Test cases — `rules.check.ts`, fails until `rules.ts` exists.
3. Build `rules.ts`, `index.ts`, the SQL file and the `aiService.ts` change on
   `claude/groq-proxy`, once you say yes.
4. You run the SQL, deploy the function, then add the new key as a function secret
   (`supabase secrets set GROQ_API_KEY=…`), once you say yes. The key never goes in
   the repo or in chat.

## Checks after deploy (manual)
1. Signed out: Fortune Teller shows presets; the function returns 401.
2. Signed in: each of the four buttons shows an AI answer.
3. Call #21 in one day: presets; the function returns 429.
4. Wrong key set as the secret: presets; response body has no Groq text.
5. `npm run build`, then search `dist/` for `gsk_` and `api.groq.com`: no hits.
6. A request with a made-up `prompt` field: ignored, the fixed prompt is used.
