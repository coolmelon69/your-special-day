/**
 * Everything the places-proxy Edge Function decides and does.
 *
 * The Google key, the usage counter and fetch come in as arguments, so
 * handler.check.ts runs whole requests under plain node and index.ts only wires
 * up Deno. The caller picks one of three lookups and nothing else: Google's
 * address, fields and sizes are fixed here, so this can't be used as an open
 * pipe to Google.
 *
 * Nothing from Google is stored. Photo links are short-lived and carry no key.
 */

const PLACES_API = "https://places.googleapis.com/v1";
const TIMEOUT_MS = 10_000;
const MAX_QUERY = 120;
const MAX_RESULTS = 5;
const THUMB_WIDTH = 160;
const CARD_WIDTH = 400;
const PHOTO_WIDTH = 800;

/** The most billable Google lookups each action can cause. */
export const UNITS = { search: 1 + MAX_RESULTS, find: 2, photo: 1 };
/** Per person, per Malaysia-time day. */
export const DAILY_UNITS = 200;

export interface PlacesDeps {
  googleKey: string;
  allowedOrigins: string[];
  /** Adds units to the person's day and returns the new total; null if it couldn't. */
  countUse: (userId: string, day: string, units: number) => Promise<number | null>;
  fetch: typeof fetch;
  now?: () => Date;
}

interface GooglePhoto {
  name?: string;
  authorAttributions?: Array<{ displayName?: string; uri?: string }>;
}
interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  photos?: GooglePhoto[];
}
interface PlacePhoto {
  uri: string;
  attributions: Array<{ name: string; uri: string | null }>;
}

/** An answer the app may see: a status and a short code, never Google's text. */
class Refusal extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** The usage day in Malaysia time (UTC+8), as YYYY-MM-DD. */
export const usageDay = (now: Date): string =>
  new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);

const corsHeaders = (origin: string | null, allowed: string[]): Record<string, string> =>
  origin && allowed.includes(origin)
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        Vary: "Origin",
      }
    : {};

/** The platform has already verified the token (verify_jwt); this reads who it is. */
const callerId = (req: Request): string => {
  let claims: { sub?: unknown; role?: unknown; is_anonymous?: unknown } | null = null;
  try {
    const payload = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").split(".")[1];
    claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    claims = null;
  }
  if (claims?.role !== "authenticated" || typeof claims.sub !== "string" || !claims.sub) {
    throw new Refusal(401, "sign_in_required");
  }
  if (claims.is_anonymous === true) throw new Refusal(403, "account_required");
  return claims.sub;
};

type Lookup = { action: "search" | "find"; query: string } | { action: "photo"; placeId: string };

const parseLookup = (body: unknown): Lookup => {
  const { action, query, placeId } = (body ?? {}) as Record<string, unknown>;
  if ((action === "search" || action === "find") && typeof query === "string") {
    const tidy = query.replace(/\s+/g, " ").trim();
    if (tidy && tidy.length <= MAX_QUERY) return { action, query: tidy };
  }
  // The ID goes into Google's address, so only the characters IDs are made of.
  if (action === "photo" && typeof placeId === "string" && /^[A-Za-z0-9_-]{5,400}$/.test(placeId)) {
    return { action, placeId };
  }
  throw new Refusal(400, "bad_request");
};

const googleClient = (deps: PlacesDeps) => {
  const ask = async (path: string, init: RequestInit = {}, fields?: string): Promise<Response> => {
    try {
      return await deps.fetch(`${PLACES_API}/${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": deps.googleKey,
          ...(fields ? { "X-Goog-FieldMask": fields } : {}),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      const timedOut = (error as { name?: string } | null)?.name === "TimeoutError";
      throw timedOut ? new Refusal(504, "places_timeout") : new Refusal(502, "places_unavailable");
    }
  };

  const read = async (res: Response) => {
    if (res.status === 429) throw new Refusal(503, "places_busy");
    if (!res.ok) throw new Refusal(502, "places_unavailable");
    try {
      return await res.json();
    } catch {
      throw new Refusal(502, "places_unavailable");
    }
  };

  const isSafeLink = (link: unknown): link is string =>
    typeof link === "string" && link.startsWith("https://") && !link.includes(deps.googleKey);

  return {
    search: async (textQuery: string, pageSize: number, fields: string): Promise<GooglePlace[]> => {
      const body = JSON.stringify({ textQuery, regionCode: "my", languageCode: "en", pageSize });
      const found = await read(await ask("places:searchText", { method: "POST", body }, fields));
      return (found?.places ?? []).filter((place: GooglePlace) => place?.id);
    },

    photosOf: async (placeId: string): Promise<GooglePhoto[]> => {
      const res = await ask(`places/${placeId}`, {}, "photos");
      if (res.status === 404) return []; // Google drops place IDs over time.
      return (await read(res))?.photos ?? [];
    },

    /** A keyless link for one photo, with its credits. A failed photo is just no photo. */
    photo: async (photo: GooglePhoto | undefined, width: number): Promise<PlacePhoto | null> => {
      if (!photo?.name) return null;
      try {
        const media = await read(await ask(`${photo.name}/media?maxWidthPx=${width}&skipHttpRedirect=true`));
        if (!isSafeLink(media?.photoUri)) return null;
        return {
          uri: media.photoUri,
          attributions: (photo.authorAttributions ?? [])
            .filter((author) => author?.displayName)
            .map((author) => {
              const link = author.uri?.replace(/^\/\//, "https://");
              return { name: author.displayName as string, uri: isSafeLink(link) ? link : null };
            }),
        };
      } catch {
        return null;
      }
    },
  };
};

const runLookup = async (lookup: Lookup, google: ReturnType<typeof googleClient>) => {
  if (lookup.action === "photo") {
    const [first] = await google.photosOf(lookup.placeId);
    return { photo: await google.photo(first, PHOTO_WIDTH) };
  }
  if (lookup.action === "find") {
    const [first] = await google.search(`${lookup.query} Malaysia`, 1, "places.id,places.photos");
    return { placeId: first?.id ?? null, photo: await google.photo(first?.photos?.[0], CARD_WIDTH) };
  }
  const places = await google.search(
    lookup.query,
    MAX_RESULTS,
    "places.id,places.displayName,places.formattedAddress,places.photos",
  );
  return {
    places: await Promise.all(
      places.map(async (place) => ({
        placeId: place.id,
        name: place.displayName?.text ?? "",
        address: place.formattedAddress ?? null,
        photo: await google.photo(place.photos?.[0], THUMB_WIDTH),
      })),
    ),
  };
};

export const handlePlacesRequest = async (req: Request, deps: PlacesDeps): Promise<Response> => {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin, deps.allowedOrigins);
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors },
    });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  try {
    if (req.method !== "POST") throw new Refusal(405, "method_not_allowed");
    if (origin && !deps.allowedOrigins.includes(origin)) throw new Refusal(403, "origin_not_allowed");
    const userId = callerId(req);
    const lookup = parseLookup(await req.json().catch(() => null));
    if (!deps.googleKey) throw new Refusal(503, "places_not_set_up");

    // Counted before Google is called, so a failing loop still runs out.
    const used = await deps.countUse(userId, usageDay(deps.now?.() ?? new Date()), UNITS[lookup.action]);
    if (used === null) throw new Refusal(500, "server_error");
    if (used > DAILY_UNITS) throw new Refusal(429, "daily_limit");

    return json(200, await runLookup(lookup, googleClient(deps)));
  } catch (error) {
    if (error instanceof Refusal) return json(error.status, { error: error.code });
    return json(500, { error: "server_error" });
  }
};
