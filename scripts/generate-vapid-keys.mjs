#!/usr/bin/env node
// Makes a VAPID key pair for diary push notifications. No install needed:
//   node scripts/generate-vapid-keys.mjs
// Put the PUBLIC key in Vercel as VITE_VAPID_PUBLIC_KEY and in Supabase as
// VAPID_PUBLIC_KEY. Put the PRIVATE key only in Supabase as VAPID_PRIVATE_KEY.
// Never commit or share the private key. Making a new pair later means every
// phone has to tap "Notify me" again.
import { createECDH } from "node:crypto";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const publicKey = ecdh.getPublicKey().toString("base64url");
const raw = ecdh.getPrivateKey();
// A private key can come back shorter than 32 bytes; web-push needs exactly 32.
const privateKey = Buffer.concat([Buffer.alloc(32 - raw.length), raw]).toString("base64url");

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ publicKey, privateKey }));
} else {
  console.log(`VAPID public key (Vercel VITE_VAPID_PUBLIC_KEY, Supabase VAPID_PUBLIC_KEY):\n${publicKey}\n`);
  console.log(`VAPID private key (Supabase VAPID_PRIVATE_KEY only, keep secret):\n${privateKey}`);
}
