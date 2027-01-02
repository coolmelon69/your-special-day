/**
 * Test cases for the homepage a visitor sees before signing in. Written BEFORE
 * the change.
 *
 *   node src/utils/signedOutHome.check.ts
 *
 * Read from the source and the picture files. What a browser does with them is
 * in tests/signed-out-home.spec.ts.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";

const read = (file: string) => readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
const HOME = "src/components/SignedOutHome.tsx";
const PICTURES = "public/images/home";

const cases: Array<[string, () => void]> = [
  ["the page is chosen by who is signed in, and each has its own component", () => {
    assert.match(read("src/pages/HomePage.tsx"), /user \? <SignedInHome \/> : <SignedOutHome \/>/);
  }],
  ["a visitor's page has no gallery, crystal ball, Wrapped card, camera button or confetti", () => {
    assert.doesNotMatch(read(HOME), /GallerySection|FortuneTeller|WrappedTeaserCard|\/camera|onfetti|ReceiptSlide/);
  }],
  ["nothing fires confetti because a homepage opened", () => {
    assert.doesNotMatch(read("src/components/HeroSection.tsx"), /onfetti/);
  }],
  ["a signed-in person keeps everything they had", () => {
    const page = read("src/pages/HomePage.tsx");
    for (const part of ["StartHereCard", "HeroSection", "GallerySection", "WrappedTeaserCard", "FortuneTellerSection", "Footer"])
      assert.match(page, new RegExp(`<${part}[ /]`), part);
    assert.match(page, /to="\/camera"/);
  }],
  ["the headline is kept in one place, ready to be changed", () => {
    assert.equal(read(HOME).match(/group chat/g)?.length, 1);
  }],
  ["no step promises a vibe picker or a plan made for them", () => {
    assert.doesNotMatch(read(HOME), /\bvibe|get a plan/i);
    assert.match(read(HOME), /Pick your stops/);
    assert.match(read(HOME), /pick cafés and add stops/);
  }],
  ["the headline and Malay line sit in one constant", () => {
    assert.match(read(HOME), /SIGNED_OUT_HERO/);
    assert.equal(read(HOME).match(/Date apa hari ni/g)?.length, 1);
  }],
  ["one password box: no confirm field anywhere a person signs up", () => {
    for (const file of ["src/components/AuthModal.tsx", "src/components/AuthForm.tsx", "src/hooks/useAuthForm.ts"])
      assert.doesNotMatch(read(file), /confirm ?password|do not match/i, file);
  }],
  ["resetting a password still asks twice", () => {
    assert.match(read("src/pages/ResetPasswordPage.tsx"), /confirmPassword/);
  }],
  ["the pop-up and the page share one form, and only the pop-up is a dialog", () => {
    assert.match(read("src/components/AuthModal.tsx"), /<AuthForm/);
    assert.match(read(HOME), /<AuthForm/);
    assert.doesNotMatch(read("src/components/AuthForm.tsx"), /role="dialog"|createPortal|useDialogLayer/);
  }],
  ["the original header words, which couples start from, are untouched", () => {
    assert.match(read("src/utils/heroCopy.ts"), /heading: "Plan your day together\."/);
  }],
  ["the pictures are small, modern files: under 300 KB together", () => {
    assert.ok(existsSync(PICTURES), `${PICTURES} is missing`);
    const files = readdirSync(PICTURES);
    assert.ok(files.length >= 2, `${files.length} pictures`);
    for (const file of files) {
      assert.match(file, /\.(webp|avif)$/);
      assert.ok(read(HOME).includes(`/images/home/${file}`), `${file} isn't used`);
    }
    const total = files.reduce((sum, file) => sum + statSync(`${PICTURES}/${file}`).size, 0);
    assert.ok(total < 300 * 1024, `${Math.round(total / 1024)} KB`);
  }],
  ["nobody's name on the page", () => assert.doesNotMatch(read(HOME), /mochi|melon/i)],
];

let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log(`pass  ${name}`); }
  catch (error) { failed++; console.log(`FAIL  ${name}\n      ${(error as Error).message.split("\n")[0]}`); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
