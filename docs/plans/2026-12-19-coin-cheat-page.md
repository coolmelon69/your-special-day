# Coin cheat page — plan

Status: page built (setter only, his pick Dec 20). Database update run on
Supabase Dec 20 (his yes); DB tests passed except DB-10 (waits on coin lock-down).

## Why

The coin economy is deliberately tight. Shafeeq (the setter) wants an easy way
to top up coins for himself or his partner so the game isn't so harsh, without
going through the admin password and the Settings tab every time.

## What already exists

- `grant_coins(p_amount, p_target)` — `SECURITY DEFINER`, 1–500 coins per call,
  `EXECUTE` for `authenticated` only (anon revoked).
- Admin panel → Settings → "Grant coins" (Me / Partner, up to 500), behind the
  `admin123` UI password.
- The live `grant_coins` only checks `is_pair_owner()` for grants to the
  partner. The plan moves that check so it covers every target (details in
  the task thread, kept out of this public repo).

## Plan

### Who can use it

The setter only (`couples.owner_id`), for himself or his linked partner.
Enforced in SQL, not just in the UI: `grant_coins` checks `is_pair_owner()` for
**both** targets. The partner sees no link and gets an error if they call it.

This fits the coin lock-down: coins only ever change inside database functions.

### Database (`sql/2026-12-19-coin-cheat.sql`, draft, not run)

`sql/*` is gitignored in this repo, so the SQL and its DB test script are kept
outside git and handed over separately. Drop them into `sql/` locally to run
`coinCheatSql.check.ts`.

1. Replace `grant_coins` so the owner check runs for every target. Adds an
   optional `p_note`; same 500 cap, and the existing admin card's calls still
   work because `p_note` defaults to null.
2. New table `coin_grants` (who granted, to whom, amount, note, when). Written
   only by `grant_coins`. Readable only by the setter (RLS). No client
   insert/update/delete.
3. New owner-only read `couple_coin_balances()` so the page can show both
   balances (today `profiles_select` only lets you read your own row).
4. `revoke all … from public, anon`; `grant execute … to authenticated`.

### Page (`/cheats`)

- Route `/cheats`, own page, no admin password (the SQL guard is the real lock).
- Link in the nav menu shown only when `isPairOwner()` is true.
- Non-owner or signed out who opens `/cheats` directly: "Only the setter can use
  cheats." and nothing else.
- Content: both balances; Me / Partner toggle (Partner disabled until linked);
  preset buttons +50 / +100 / +250 / +500; custom amount (1–500); optional note;
  confirm step; last 10 grants from `coin_grants`.
- After a grant the balance updates without a page reload (own balance via
  `AdventureContext` refresh, partner's via `couple_coin_balances()`).

### Client code

- `src/utils/coinCheat.ts` (pure, testable with plain `node`):
  `CHEAT_PRESETS`, `CHEAT_MAX_PER_GRANT`, `validateCheatAmount()`,
  `cheatTargetsFor()`, `cheatErrorMessage()`.
- Reuse `grantCoins()` in `couples.ts`; add an optional `note`.
- `src/pages/CheatsPage.tsx`, route in `App.tsx`, nav link in
  `NavigationBar.tsx`.

### Limits kept

500 coins per grant (existing). No daily cap — the point is to make it easy.

## Test cases (written first, fail until built)

- `src/utils/coinCheat.check.ts` — amount validation, presets, targets, error
  wording. `node src/utils/coinCheat.check.ts`
- `src/utils/coinCheatSql.check.ts` — the SQL file keeps the owner guard on
  both paths, the cap, the revokes and the log. Runs against the draft now.
- `sql/tests/2026-12-19-coin-cheat.test.sql` — database behaviour as owner,
  partner and stranger, inside a transaction that rolls back. Run only after
  the migration, on his say-so.
- `tests/coin-cheat.spec.ts` — Playwright UI cases with stubbed RPCs.

## Build order once approved

1. Run `sql/2026-12-19-coin-cheat.sql` (after showing it, on his yes).
2. Run `sql/tests/…` — every case must pass.
3. Build `coinCheat.ts`, the page, route and nav link.
4. `node` checks + Playwright spec green, `npm run build` clean.
