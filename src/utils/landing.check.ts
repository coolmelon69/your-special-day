import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const landingFiles = [
  "src/pages/LandingPage.tsx",
  ...walk("src/components/landing").filter((file) => /\.(ts|tsx)$/.test(file)),
];
const landing = landingFiles.map((file) => readFileSync(file, "utf8")).join("\n");
const app = readFileSync("src/App.tsx", "utf8");

assert.match(app, /isLandingRequest/);
assert.match(app, /LandingPage/);
assert.match(landing, /https:\/\/special-day-alpha\.vercel\.app/);
assert.match(landing, /https:\/\/special-day-alpha\.vercel\.app\/cafes/);
assert.match(landing, /https:\/\/special-day-alpha\.vercel\.app\/privacy/);
assert.doesNotMatch(landing, /\bMochi\b/);
assert.doesNotMatch(landing, /\bMelon\b/);
assert.doesNotMatch(landing, /pokecoin|Press Start 2P|trainer-card/i);
assert.doesNotMatch(landing, /www\.adamdanial\.xyz/);
assert.match(readFileSync("src/components/landing/LandingMasthead.tsx", "utf8"), /Sheet/);
assert.match(readFileSync("tests/helpers.ts", "utf8"), /\/launch/);

console.log("landing.check.ts: all assertions passed");
