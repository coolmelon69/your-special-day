/**
 * Self-check for the links that open Google Maps. No key involved.
 *   node src/utils/mapsLinks.check.ts
 */
import assert from "node:assert/strict";
import { getLocationShareUrl, mapsUrlForPlace } from "./mapsLinks.ts";

assert.equal(
  mapsUrlForPlace("ChIJ2fzCmcW7j4AR2JzfXBBoh6E"),
  "https://www.google.com/maps/place/?q=place_id:ChIJ2fzCmcW7j4AR2JzfXBBoh6E",
  "a cafe linked earlier still opens its own page"
);

assert.ok(
  !mapsUrlForPlace("a b&c=d").includes(" "),
  "escapes anything that would break the query string"
);

assert.equal(
  getLocationShareUrl("KLCC Park"),
  "https://www.google.com/maps/search/?api=1&query=KLCC%20Park%20Malaysia",
  "a Fortune Teller card opens a search for its spot in Malaysia"
);

assert.equal(
  getLocationShareUrl("Tom & Jerry's"),
  "https://www.google.com/maps/search/?api=1&query=Tom%20%26%20Jerry's%20Malaysia",
  "an & in the name stays part of the search"
);

console.log("mapsLinks: all checks passed");
