/** Links that open Google Maps in a new tab. Plain addresses: no key, no lookup. */

/** A cafe that was linked to its Google Maps page. */
export const mapsUrlForPlace = (placeId: string): string =>
  `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`;

/** A Google Maps search for a spot the Fortune Teller names. */
export const getLocationShareUrl = (locationName: string): string =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${locationName} Malaysia`)}`;
