/**
 * Self-check that the coin cheat SQL keeps its guards. No test framework:
 *   node src/utils/coinCheatSql.check.ts
 *
 * The cheat page is only safe because the database refuses anyone who isn't
 * the setter. That rule lives in sql/2026-12-19-coin-cheat.sql. These
 * asserts read the file and fail if an edit weakens it.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../../sql/2026-12-19-coin-cheat.sql", import.meta.url), "utf8");
const strip = (s: string) => s.replace(/--.*$/gm, "");
const body = strip(sql);

const fnBody = (name: string): string => {
  const start = body.indexOf(`create or replace function public.${name}(`);
  assert.ok(start !== -1, `${name} is missing from the cheat SQL`);
  const end = body.indexOf("$function$;", start);
  assert.ok(end !== -1, `${name} has no closing $function$`);
  return body.slice(start, end);
};

// --- grant_coins ----------------------------------------------------------
const grant = fnBody("grant_coins");

// TC-SQL-1: owner check runs for every target, before the target is resolved.
const ownerCheck = grant.indexOf("if not is_pair_owner() then");
const targetResolve = grant.indexOf("v_target := coalesce(p_target, auth.uid())");
assert.ok(ownerCheck !== -1, "grant_coins must check is_pair_owner()");
assert.ok(targetResolve !== -1, "grant_coins must resolve the target");
assert.ok(ownerCheck < targetResolve, "the owner check must run before the target branch");

// TC-SQL-2: there is exactly one owner check, not one per branch.
assert.equal(grant.split("is_pair_owner()").length - 1, 1, "one owner check covers both targets");

// TC-SQL-3: signed-out callers are refused before anything else.
assert.ok(grant.indexOf("auth.uid() is null") < ownerCheck, "signed-out check comes first");

// TC-SQL-4: the 500 coin cap and positive-amount rule stay.
assert.match(grant, /p_amount <= 0/, "non-positive amounts are refused");
assert.match(grant, /p_amount > 500/, "the 500 cap is enforced in SQL");

// TC-SQL-5: partner grants go only to this owner's linked partner.
assert.match(grant, /v_target <> v_couple\.partner_id/, "target must be the caller's own partner");

// TC-SQL-6: every successful grant is logged, after the balance update.
const update = grant.indexOf("update profiles");
const log = grant.indexOf("insert into coin_grants");
assert.ok(update !== -1 && log !== -1 && update < log, "grant is logged after the coins move");

// TC-SQL-7: runs as definer with a fixed search_path.
assert.match(grant, /security definer/, "grant_coins is security definer");
assert.match(grant, /set search_path to 'public'/, "grant_coins pins search_path");

// TC-SQL-8: the old 2-argument function is dropped, so only one version exists.
assert.match(body, /drop function if exists public\.grant_coins\(integer, uuid\);/, "old grant_coins is dropped");

// --- privileges -----------------------------------------------------------
// TC-SQL-9: anon and public can't run either function; authenticated can.
for (const sig of ["grant_coins(integer, uuid, text)", "couple_coin_balances()"]) {
  assert.ok(body.includes(`revoke all on function public.${sig} from public, anon;`), `${sig} revoked from public, anon`);
  assert.ok(body.includes(`grant execute on function public.${sig} to authenticated;`), `${sig} granted to authenticated`);
}

// --- coin_grants log --------------------------------------------------------
// TC-SQL-10: RLS on, read by the setter only, no client writes.
assert.match(body, /alter table public\.coin_grants enable row level security;/, "coin_grants has RLS");
assert.match(body, /for select to authenticated\s+using \(granted_by = auth\.uid\(\) and public\.is_pair_owner\(\)\)/, "only the setter reads the log");
assert.ok(!/create policy[^;]*for (insert|update|delete|all)/i.test(body), "no client write policy on coin_grants");
assert.match(body, /revoke all on public\.coin_grants from public, anon, authenticated;/, "table privileges start from nothing");
assert.match(body, /check \(amount between 1 and 500\)/, "log amount is bounded like the grant");

// --- couple_coin_balances -------------------------------------------------
// TC-SQL-11: owner only, and only the caller's own pair.
const balances = fnBody("couple_coin_balances");
assert.match(balances, /if not is_pair_owner\(\) then/, "balances are owner only");
assert.match(balances, /p\.user_id = auth\.uid\(\)\s+or \(v_couple\.partner_id is not null and p\.user_id = v_couple\.partner_id\)/, "balances never leave the pair");

console.log("coinCheatSql.check: all SQL guard cases pass");
