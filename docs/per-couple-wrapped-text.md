# Per-couple Wrapped text, and closing the shared settings table

Status: plan only. Nothing is built yet and the database is untouched.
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
- Open question for Shafeeq: who switches the site lock and trainer card?
  - A. Only him as site owner: a small `site_owners` table with his user id,
    and an update policy that checks it. The admin toggles keep working for
    him and fail for everyone else.
  - B. Each couple's setter: move both switches into the per-couple
    `admin_settings` row. Bigger change, because the lock screen runs before
    sign-in and can't know the couple yet.
- Until he picks, the SQL only drops the open policy, so the switches change
  from the Supabase dashboard alone.

Related, not in this change: `trainer_card_config` is also a single global
row written by "an authenticated admin session". Its live policy wasn't
checked here; worth the same treatment.

## Test cases

Automated (pure logic): `node src/utils/wrappedCopyScope.check.ts`. Fails until
`src/utils/wrappedCopyScope.ts` exists.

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
11. Option A only: Shafeeq toggles the site lock from admin and it sticks.
