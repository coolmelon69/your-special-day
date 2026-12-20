/**
 * Self-check for scripts/generate-vapid-keys.mjs:
 *   node src/utils/vapidKeys.check.ts
 * Written before the script (his rule: test first). Runs the real script and
 * checks the two keys have the shape the browser and web-push expect.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts/generate-vapid-keys.mjs");
let failures = 0;
let total = 0;
const assert = (label: string, ok: boolean) => {
  total++;
  if (!ok) {
    failures++;
    console.error(`FAIL: ${label}`);
  }
};
const b64urlBytes = (s: string) => Buffer.from(s, "base64url").length;

assert("script exists", existsSync(SCRIPT));
if (existsSync(SCRIPT)) {
  const out = execFileSync(process.execPath, [SCRIPT, "--json"], { encoding: "utf8" });
  const keys = JSON.parse(out);
  assert("public key is base64url", /^[A-Za-z0-9_-]+$/.test(keys.publicKey));
  assert("public key is a 65-byte P-256 point", b64urlBytes(keys.publicKey) === 65);
  assert("public key is uncompressed (starts 0x04)", Buffer.from(keys.publicKey, "base64url")[0] === 4);
  assert("private key is base64url", /^[A-Za-z0-9_-]+$/.test(keys.privateKey));
  assert("private key is 32 bytes", b64urlBytes(keys.privateKey) === 32);
  const again = JSON.parse(execFileSync(process.execPath, [SCRIPT, "--json"], { encoding: "utf8" }));
  assert("each run makes a fresh pair", again.privateKey !== keys.privateKey);
}
console.log(`${total - failures}/${total} VAPID key checks passed`);
if (failures > 0) process.exit(1);
