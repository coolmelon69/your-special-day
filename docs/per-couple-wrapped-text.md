# Per-couple Wrapped text, and closing the shared settings table

Status: built on this branch (Dec 19), rebuilt on main and extended on Dec 27.
SQL not run.

## Dec 27: only Shafeeq's account controls the whole site

His yes on Dec 27 (voice call): only his account controls everything
site-wide; each couple keeps and customises its own. Checked on live today:
`is_pair_owner()` is true for any account with a couples row as owner, and
`create_invite()` makes that row for any signed-in account, anonymous ones
included (5 anonymous accounts exist). So a brand-new signup could change
these for everyone today:

| Whole-site control | Live rule today | This branch |
|---|---|---|
| Site lock and trainer card switches (`global_admin_settings`) | any pair owner | site owner only |
| Site lock password (`set_`/`clear_site_lock_password`) | any pair owner | site owner only |
| Trainer XP rules, ranks, per-stamp XP (`trainer_card_config`) | any pair owner | site owner only |
| Starting Wrapped text (`wrapped_template_copy`) | any pair owner | site owner only |
| Item shop, shop settings, coin rewards | any pair owner | not here: moving to per couple in its own task |

Each couple keeps its own: stops, coupons, gifts, Wrapped text
(`couple_wrapped_copy`), date plans. Gifts are already per creator.

In admin, the site owner alone sees the Trainer tab, the stamp XP boxes,
the site lock and trainer card switches and the lock password
(`visibleAdminTabs`, `canEditSiteWide` in siteAccess.ts).

Changed on Dec 28 2026: ranks, stop XP, the trainer card switch and hidden
built-in stops and coupons are each couple's own (`couple_settings`), and a
site owner controls the site lock only, on `/site-lock`. See
`sql/per-couple-settings/`.

Tests, written first:
- `node src/utils/siteAccess.check.ts`: site owner role, admin tabs, and a
  new account that made an invite is not a site owner.
- `sql/2026-12-19-site-lock-owner.test.sql` (read only): ran on live Dec 27,
  11 of 12 rows fail as expected, only "reads stay open" passes.
- `sql/2026-12-27-site-owner-behaviour.test.sql`: makes up a new account, an
  anonymous account, a couple's setter and partner and a site owner inside
  one transaction that rolls back, and tries every whole-site write as each.
  Not run on live yet.


## Dec 21: what changed on main, and what this branch still adds

The Dec 20 migrations (live) already closed these to strangers: writes to
`global_admin_settings`, `wrapped_template_copy` and the new site lock
password functions now need `is_pair_owner()`. That is the owner of any
couple, so with one couple it is only Shafeeq, but with more couples every
setter could still switch the site lock or rewrite the Wrapped text for
everyone.

What this branch still adds:
1. Per-couple Wrapped text (`couple_wrapped_copy`); main still has one
   Wrapped text for the whole site.
2. One site owner instead of any pair owner, for the site lock switch, its
   password, the trainer card switch and the starting Wrapped text
   (`sql/2026-12-19-site-lock-owner.sql`).

Order to ship: run the site owner SQL and sign out and back in, then run the
Wrapped SQL, then merge. Merging first would hide the site lock switches
from Shafeeq too, because admin shows them only to the site owner.
Critical issue #2 from the Dec 19 review.

## The problem

- `wrapped_template_copy` is one row (`id = 'global'`) for everyone. Its write
  policy is `auth.uid() is not null`, so any signed-in account rewrites the
  Wrapped text for every couple.
- `global_admin_settings` (site lock, trainer card switch, the old global
  disabled-default lists) has the policy "Authenticated can update global
  settings", so any signed-in stranger can switch the site lock off for
  everyone.
- `custom_wrapped_slides` is already per couple. It is not part of this change.

## Fix

### 1. Wrapped text per couple, edited only by the setter

- New table `couple_wrapped_copy`, one row per scope:
  - linked pair: `id = 'couple:<couple_id>'`, `couple_id` set
  - solo account: `id = 'user:<user_id>'`, `couple_id` null
  Using the scope as the primary key keeps the upsert simple
  (`onConflict: 'id'`) and avoids the partial-index trap described in
  `coupleScope.ts`.
- Read: both partners of the couple (solo: the owner of the row).
- Write: only the setter, meaning the couple's `owner_id` (whoever made the
  invite, same person `is_pair_owner()` checks). The receiver can see the text
  but not change it. Solo accounts edit their own row.
- Starting text: a couple with no row yet sees the current global text, then
  the built-in defaults. So nobody's Wrapped changes on the day this ships.
  The first save by the setter creates their own row.
- The old global row stays as read-only starting text. Its write policy is
  dropped, so it changes only from the Supabase dashboard.
- The device cache (IndexedDB key `template`) becomes per scope
  (`template:couple:<id>` / `template:user:<id>`), so a shared phone that
  switches accounts never shows the other couple's text.

Code changes when built:
- `src/utils/wrappedCopyScope.ts` (new, pure, no Supabase import): row id,
  cache key, which copy to show, who may edit.
- `src/utils/supabaseSync.ts`: `syncWrappedTemplateCopy` and
  `loadWrappedTemplateCopy` switch to `couple_wrapped_copy` via
  `currentScope()`; a `loadGlobalWrappedStarter()` read for the fallback.
- `src/utils/adminStorage.ts`: per-scope cache key.
- `src/components/admin/WrappedTemplateEditor.tsx`: receiver sees the text
  read-only with a line saying only the setter edits it; Save hidden.
- Where it lives in the app: the existing Wrapped tab in admin. If the
  multiple date plans branch is merged first, per date plan text can be added
  later as an override on the plan; this change keeps one text per couple.

### 2. Close `global_admin_settings` to strangers

- Drop "Authenticated can update global settings". Reads stay public (the lock
  screen needs to read the site lock before sign-in).
- Who switches the site lock and trainer card: only Shafeeq as site owner
  (his words on Dec 19: "nobody else can turn on and off the lock").
  - His account gets `"site_role": "owner"` in auth app_metadata. Only the
    dashboard or the service role can set app_metadata, so nobody can grant
    it to themselves (user_metadata, which users can edit, is not read).
  - RLS on `global_admin_settings` allows writes only when the token's
    `app_metadata.site_role` is `owner` (`is_site_owner()`). Reads stay
    public. The site lock password functions and the starting Wrapped text
    use the same check.
  - Admin shows the two switches only to that account
    (`isSiteOwner()` in couples.ts, `isSiteOwnerMetadata()` in siteAccess.ts).
  - SQL: `sql/2026-12-19-site-lock-owner.sql`, its own file so the rule can
    change without touching the Wrapped migration. After running it he signs
    out and back in once so his token carries the role.
- Considered and not used: a `site_owners` table (more moving parts, same
  result) and a security definer toggle function (would also need the
  direct write blocked; the RLS check already does that).

Related, not in this change: `trainer_card_config` is also a single global
row written by "an authenticated admin session". Its live policy wasn't
checked here; worth the same treatment.

## Test cases

Automated (pure logic): `node src/utils/wrappedCopyScope.check.ts` and
`node src/utils/siteAccess.check.ts`.

Database (read only, safe any time): `sql/2026-12-19-site-lock-owner.test.sql`.
Every row should say pass after both SQL files run; before, all but "reads
stay open" fail.

Manual (after the SQL is run, with three accounts: setter A, receiver B linked
to A, stranger C solo). Screenshots before and after, with the change
highlighted.

1. A edits the intro heading and saves. A and B both see it on /wrapped.
2. C's /wrapped still shows the old global text, not A's edit.
3. B opens the Wrapped tab: text shows, fields are read-only, no Save.
4. B forces a write from the console (`supabase.from('couple_wrapped_copy')
   .upsert(...)`): refused by RLS.
5. C forces a write to A's row id: refused.
6. C forces an update of `wrapped_template_copy` id `global`: refused.
7. C forces an update of `global_admin_settings` (site lock off): refused, and
   the site stays locked.
8. A couple with no row yet sees the global text; after the setter's first
   save, only that couple's text changes.
9. On one browser, sign out of A and into C: C never sees A's cached text.
10. A unlinks the pair: each account goes back to solo and sees its own solo
    row or the global text (fresh-start rule), never the couple's row.
    `unlink_couple` hands shared rows back to their author by clearing
    `couple_id`; that would break this table's `couple:<id>` key, so the
    couple row is left out of the hand-back and removed with the couple
    (`on delete cascade`). The unlink SQL is only on Shafeeq's laptop
    (sql/ is gitignored), so check it there when building.
11. Shafeeq (after signing out and in) sees both switches in admin, toggles
    the site lock, and it sticks after a reload.
12. Setter A and receiver B don't see the site lock or trainer card switches.
13. Automated: `node src/utils/siteAccess.check.ts` (13 site owner cases).
