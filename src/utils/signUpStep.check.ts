/**
 * Test cases for what someone sees after pressing Register. Written BEFORE
 * the fix.
 *
 *   node src/utils/signUpStep.check.ts
 *
 * The bug: the window closed without a word. The account isn't usable until
 * the link in the email is tapped, and nothing said so. When Supabase refuses
 * to send any more emails for the hour, its own error text was shown raw.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { authEmailError, signUpStep } from "./signUpStep.ts";

type Result = { user: unknown; session: unknown; error: { message?: string; code?: string; status?: number } | null };
type Step = { kind: "signed-in" } | { kind: "check-email" | "error"; message: string };
const step = async (r: Partial<Result>, email = "ana@example.com"): Promise<Step> =>
  signUpStep({ user: null, session: null, error: null, ...r }, email);
const text = (s: Step) => ("message" in s ? s.message : "");

const strip = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
const form = strip("src/hooks/useAuthForm.ts");
const register = form.slice(form.indexOf("const handleRegister"), form.indexOf("const handleLogin"));
const auth = strip("src/utils/auth.ts");

const NEW = { id: "1", identities: [{ id: "x" }] };
/** What Supabase answers for an address that already has an account. */
const TAKEN = { id: "2", identities: [] };

const cases: Array<[string, () => Promise<void> | void]> = [
  ["a new account that still needs confirming: told to check their email", async () => {
    const s = await step({ user: NEW });
    assert.equal(s.kind, "check-email");
    assert.match(text(s), /check your email/i);
    assert.match(text(s), /ana@example\.com/);
  }],
  ["told what to do after the link, and to look in spam", async () => {
    const s = text(await step({ user: NEW }));
    assert.match(s, /link/);
    assert.match(s, /log in/i);
    assert.match(s, /spam/i);
  }],
  ["an address that already has an account gets the same words, so nothing is given away", async () => {
    assert.deepEqual(await step({ user: TAKEN }), await step({ user: NEW }));
  }],
  ["the words are true for that address too: a link only if it's new here", async () => {
    assert.match(text(await step({ user: TAKEN })), /if ana@example\.com is new here/i);
  }],
  ["signed in straight away (confirmation switched off): carry on as before", async () => {
    assert.deepEqual(await step({ user: NEW, session: { access_token: "t" } }), { kind: "signed-in" });
  }],
  ["no emails left this hour: plain words and when to try again", async () => {
    const s = await step({ error: { message: "email rate limit exceeded", code: "over_email_send_rate_limit", status: 429 } });
    assert.equal(s.kind, "error");
    assert.doesNotMatch(text(s), /rate limit/i);
    assert.match(text(s), /hour/);
  }],
  ["the same when only the wording says so", async () => {
    assert.match(text(await step({ error: { message: "Email rate limit exceeded", status: 429 } })), /hour/);
  }],
  ["pressed twice quickly: told how many seconds to wait, not an hour", async () => {
    const s = text(await step({ error: { message: "For security purposes, you can only request this after 42 seconds.", code: "over_email_send_rate_limit", status: 429 } }));
    assert.match(s, /42 seconds/);
    assert.doesNotMatch(s, /hour|security purposes/);
  }],
  ["any other problem still shows its own message", async () => {
    assert.deepEqual(await step({ error: { message: "Password is too weak", status: 422 } }), { kind: "error", message: "Password is too weak" });
  }],
  ["an empty answer is a failure, never silence", async () => {
    const s = await step({});
    assert.equal(s.kind, "error");
    assert.ok(text(s).length > 10);
    assert.ok(text(await step({ error: {} })).length > 10);
  }],
  // The window needs a browser, so these read its code.
  ["the sign-up passes on whether it signed them in", () => {
    const signUp = auth.slice(auth.indexOf("export const signUp"), auth.indexOf("export const signIn "));
    assert.match(signUp, /session: data\.session/);
  }],
  ["the window stays open with the message, and closes only once signed in", () => {
    assert.match(register, /signUpStep\(/);
    assert.match(register, /kind === "check-email"/);
    assert.doesNotMatch(register, /else if \(result\.user\)/);
    const checkEmail = register.slice(register.indexOf('kind === "check-email"'), register.indexOf("else {", register.indexOf('kind === "check-email"')));
    assert.doesNotMatch(checkEmail, /onSignedIn/);
  }],
  ["screen readers hear the message", () => {
    assert.match(strip("src/components/AuthForm.tsx"), /role="status"[\s\S]{0,300}\{successMessage\}/);
  }],
  ["a reset email uses the same friendly limit copy as sign-up", async () => {
    const reset = form.slice(form.indexOf("const handleForgotPassword"), form.indexOf("const handleRegister"));
    assert.match(reset, /authEmailError\(/);
    assert.doesNotMatch(reset, /result\.error\.message/);
    const mapped = authEmailError({ message: "email rate limit exceeded", code: "over_email_send_rate_limit" }, "Failed to send reset email. Please try again.");
    assert.doesNotMatch(mapped, /rate limit/i);
    assert.match(mapped, /hour/);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { await run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n")[0]); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
