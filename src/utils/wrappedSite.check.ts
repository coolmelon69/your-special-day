/**
 * Happy path for the two owner Wrapped switches.
 *
 *   node src/utils/wrappedSite.check.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { customAudioAllowed, playedSoundtrackId, wrappedShows } from "./wrappedSite.ts";

const read = (file: string) => readFileSync(file, "utf8");
const customCopy = { soundtrack: "custom", soundtrackPath: "owner-1/ours.mp3" };

assert.equal(customAudioAllowed(true), true);
assert.equal(playedSoundtrackId(customCopy, true), "custom");
assert.match(read("src/components/admin/WrappedSoundtrackEditor.tsx"), /customAudioAllowed/);
assert.equal(customAudioAllowed(false), false);
assert.equal(playedSoundtrackId(customCopy, false), "beside_you");
assert.match(read("src/utils/wrappedAudio.ts"), /playedSoundtrackId/);

assert.equal(wrappedShows(true), true);
assert.match(read("src/pages/HomePage.tsx"), /wrappedShows/);
assert.match(read("src/pages/AdminPanelPage.tsx"), /wrappedShows/);
assert.equal(wrappedShows(false), false);
assert.match(read("src/pages/WrappedPage.tsx"), /Wrapped isn't available right now/);
assert.match(read("src/pages/HomePage.tsx"), /wrappedOn && <WrappedTeaserCard/);

console.log("wrappedSite.check.ts: all assertions passed");
