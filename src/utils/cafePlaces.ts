/**
 * Google Places lookups for the cafés page.
 *
 * The browser never talks to Google's API and never holds the key: every lookup
 * goes through the places-proxy Edge Function, which checks the sign-in and a
 * daily limit. The Supabase client is passed in, so cafePlaces.check.ts runs
 * under plain node.
 *
 * Nothing fetched here is written to the database except the place ID. Google's
 * caching policy exempts place IDs and nothing else, so photos are resolved at
 * render time and held in memory only.
 */

export interface PlaceAttribution {
  name: string;
  uri: string | null;
}

export interface PlacePhoto {
  uri: string;
  /** Non-empty when Google requires the contributor to be credited. */
  attributions: PlaceAttribution[];
}

export interface CafePlaceMatch {
  placeId: string;
  name: string;
  address: string | null;
  photo: PlacePhoto | null;
}

/** The two parts of the Supabase client a lookup needs. */
export interface PlacesClient {
  auth: { getSession: () => Promise<{ data: { session: { user?: unknown } | null } }> };
  functions: {
    invoke: (name: string, options: { body: Record<string, string> }) => Promise<{ data: unknown; error: unknown }>;
  };
}

const UNAVAILABLE = "Google search isn't available right now. Please try again later.";
const MESSAGES: Record<string, string> = {
  sign_in_required: "Sign in to search Google",
  account_required: "Sign in to search Google",
  daily_limit: "You've reached today's limit for Google searches. Try again tomorrow.",
};

/** One lookup through places-proxy. Throws with a message fit to show. */
export const askPlaces = async <T>(
  client: PlacesClient | null,
  body: Record<string, string>
): Promise<T> => {
  if (!client) throw new Error(UNAVAILABLE);
  const { data: auth } = await client.auth.getSession();
  if (!auth.session?.user) throw new Error(MESSAGES.sign_in_required);

  const { data, error } = await client.functions.invoke("places-proxy", { body });
  if (error) {
    // supabase-js keeps the function's own answer on error.context.
    const answer = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(MESSAGES[answer?.error] ?? UNAVAILABLE);
  }
  return data as T;
};

export const mapsUrlForPlace = (placeId: string): string =>
  `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`;

const stripPostcode = (segment: string): string =>
  segment
    // UK-style outward + inward code, e.g. "W1F 0PU"
    .replace(/\b[A-Z]{1,2}\d{1,2}[A-Z]?\s+\d[A-Z]{2}\b/gi, "")
    // Plain numeric postcodes, e.g. "47800"
    .replace(/\b\d{4,6}\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Reduce a full postal address to the one line the row has room for.
 *
 * Google returns street-first, country-last. Dropping the country leaves the
 * state or region in final position, so the segment before it is the town or
 * neighbourhood — "…, 47800 Petaling Jaya, Selangor, Malaysia" gives
 * "Petaling Jaya", and "…, Soho, London W1F 0PU, UK" gives "Soho".
 *
 * A heuristic, not a parser. It prefills `area`; you can always overwrite it.
 */
export const localityFromAddress = (address: string | null): string | null => {
  if (!address) return null;
  const parts = address.split(",").map(stripPostcode).filter(Boolean);
  if (parts.length === 0) return null;
  const withoutCountry = parts.length > 1 ? parts.slice(0, -1) : parts;
  return withoutCountry[withoutCountry.length - 2] ?? withoutCountry[withoutCountry.length - 1];
};

/** Top matches for a typed name. */
export const searchCafePlaces = async (
  client: PlacesClient | null,
  query: string
): Promise<CafePlaceMatch[]> => {
  const text = query.trim();
  if (!text) return [];
  const { places } = await askPlaces<{ places?: CafePlaceMatch[] }>(client, { action: "search", query: text });
  return places ?? [];
};

/** One photo for an already-linked place, or null if Google has none. Throws if it couldn't ask. */
export const fetchPlacePhoto = async (
  client: PlacesClient | null,
  placeId: string
): Promise<PlacePhoto | null> => {
  const { photo } = await askPlaces<{ photo?: PlacePhoto | null }>(client, { action: "photo", placeId });
  return photo ?? null;
};
