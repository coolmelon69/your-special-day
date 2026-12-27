/**
 * Google photo and place ID for the Fortune Teller's location cards, plus the
 * Maps share link. The lookup goes through places-proxy; see cafePlaces.ts.
 */
import { askPlaces, type PlacePhoto, type PlacesClient } from "./cafePlaces.ts";

export interface PlaceResult {
  photo: PlacePhoto | null;
  placeId: string | null;
}

/** First match for a location name. Any failure, or signed out, means the plain card. */
export const fetchPlace = async (
  client: PlacesClient | null,
  locationName: string
): Promise<PlaceResult> => {
  try {
    const found = await askPlaces<PlaceResult>(client, { action: "find", query: locationName });
    return { photo: found.photo ?? null, placeId: found.placeId ?? null };
  } catch {
    return { photo: null, placeId: null };
  }
};

// Build a Google Maps share link, preferring a place ID when known.
export const getLocationShareUrl = (locationName: string, placeId?: string): string => {
  if (placeId) {
    return `https://www.google.com/maps/place/?q=place_id:${placeId}`;
  }
  const searchQuery = encodeURIComponent(`${locationName} Malaysia`);
  return `https://www.google.com/maps/search/?api=1&query=${searchQuery}`;
};
