# Google Places: keep the key out of the browser

Status: on 2026-12-27 the SQL was run and the function deployed on special_day.
The app change is on a branch, not merged, and the new key is not set yet.

## What was wrong

`VITE_GOOGLE_PLACES_API_KEY` was baked into the public JavaScript, and a fallback
sent it through corsproxy.io, an outside service. Treat that key as exposed.

## How it works now

The browser asks the `places-proxy` Supabase function, which holds the key as a
secret. It offers three lookups and nothing else:

| Action | Used by | Counts as |
|---|---|---|
| `search` | "Google place" search when adding a cafe | 6 |
| `find` | Fortune Teller location cards | 2 |
| `photo` | the photo of a cafe linked to Google | 1 |

- Signed-in accounts only. Signed-out visitors get the plain Fortune Teller card.
- 200 counts per person per day (Malaysia time), kept in `places_usage`. That is
  about 33 cafe searches.
- Google returns photo links that carry no key and expire, so they are never
  stored. The photographer's credit still comes with each photo.

A browser key limited to the site is Google's normal advice for an interactive
map. This app shows no map, only searches and photos, so no part needs one.

## Going live, in this order

The live site keeps using the old key until step 5, so nothing breaks before it.

1. **Google Cloud (you):** check Places API (New) is enabled. Make a new API key.
   Under API restrictions, allow Places API (New) only. Leave application
   restrictions at None: Supabase functions have no fixed address to limit it to.
   Set a daily quota and a budget alert.
2. **Supabase secrets (you):** add `GOOGLE_PLACES_API_KEY`. Check
   `ALLOWED_ORIGINS` is there too, with the live site's address (`groq-proxy`
   uses the same one).
3. Done: run `sql/2026-12-27-places-usage.sql`, then its test file.
4. Done: deploy `places-proxy` with verify_jwt on.
5. Merge to main, then try a cafe search and a Fortune Teller card on the site.
6. **Google Cloud (you):** delete the old key. Only this stops the exposed one,
   because older Vercel deployments still carry it.
7. **Vercel (you):** remove `VITE_GOOGLE_PLACES_API_KEY`, and from your own `.env`.

## Checks

- `node supabase/functions/places-proxy/handler.check.ts`
- `node src/utils/cafePlaces.check.ts`
- `npm run build && node scripts/built-site.check.mjs`
