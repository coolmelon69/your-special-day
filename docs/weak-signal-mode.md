# Weak signal mode

Goal: on a date in a mall basement or anywhere with bad data, collecting a
stamp, taking a photo and getting the drop/coins all still work. Everything is
saved on the phone first and sent to Supabase once the connection comes back.
No progress is lost, and the partner's phone is never overwritten with stale
data.

Built on top of main (date plans are merged, stamp keys carry the plan id).
No database change was needed at first: the queue lives on the phone, and it writes to
the same `stamps_progress`, `checkpoint_photos`, Storage bucket and coin/drop
calls the app already uses.

## What goes wrong today (from reading the code, not tested on a phone)

1. **A stamp collected offline can disappear from the screen.** `syncSingleStamp`
   fails quietly (no scope without network). Going back to `/stamps` runs
   `reloadStampsFromCloud`, and `loadStampsProgress` returns the plan *without*
   progress when Supabase can't be reached. That replaces the on-screen state and
   the localStorage copy, so the collected stamp is shown as not collected.
2. **A photo taken offline is deleted later.** The upload fails, the photo is
   kept locally with no `storageUrl`, and its metadata is never sent.
   `reloadPhotosFromCloud` (runs on sign-in/load) clears the local photo store and
   refills it from the cloud, so that photo is wiped.
3. **Coming back online can undo the partner's stamps.** The debounced
   `syncStampsProgress` upserts the *whole* itinerary from this phone with
   `updated_at = now`. If the partner collected stop 3 while this phone was
   offline, this phone's next change writes stop 3 back to "not collected".
4. **Coins and drops are lost offline.** `claimReward` / `recordDrop` need the
   network; the reveal shows nothing and the payout is never retried.

## How it will work

### One queue on the phone (`src/utils/offlineQueue.ts`, pure, no Supabase)

Each action that has to reach Supabase becomes a queued op, saved in
localStorage the moment it happens:

| op | what it holds | dedupe rule |
|---|---|---|
| `photo` | photo id, checkpoint id, stamp key (the image itself stays in IndexedDB) | one per photo id |
| `stamp` | final stamp key (plan already baked in), `checkedAt`, optional `imageUrl`, where the phone was, time of the action | one per stamp key, earliest `checkedAt` kept |
| `drop` | source, plus the slug and rarity shown (given ahead by the server) | first one wins, never re-rolled |
| `reward` | coin reason, e.g. `stamp:<key>`, `photo:<key>` | one per reason (server is already idempotent per reason) |

Only *collecting* is queued. Resets, deleting photos, shop purchases, coupon
redemption and admin edits stay online-only and say so when offline.

### Sending it (flush)

- Triggers: app start, the browser `online` event, the tab becoming visible
  again, and every 30 s while anything is waiting.
- Order: photos first (to get the Storage URL), then stamps, then drops, then
  coins.
- Each op succeeds and is removed, or fails. A network-type failure (no
  connection, timeout, 5xx, 429) keeps it and stops this flush; retry waits
  2 s, 4 s, 8 s … up to 60 s. A 401 keeps it until sign-in. Anything else
  (403, 400, 409) gives up on that op and shows "1 item couldn't sync".
- Scope (couple or solo) is resolved fresh at flush time, never stored in the
  queue, which keeps the "no cached scope" rule in `currentScope`.

### Partner conflicts (same couple, two phones)

Since Dec 28 2026 the database decides this in one step (`collect_stamp`,
sql/server-stamps/), and checks the place the phone sends with the stamp:

- No row: write it.
- Both collected: keep the earliest `checked_at`; keep an existing
  `image_url`; skip the write if there is nothing new.
- Server says not collected and was changed *after* this phone collected it
  (someone reset it): the reset wins, skip.
- Server says not collected and is older: write the collect.

And the bulk `syncStampsProgress` upsert is replaced by per-stamp writes, so a
stale phone can never push "not collected" for a stamp it didn't touch.

### Keeping the screen honest

- `loadStampsProgress` returns a `LoadResult` like the other loaders. On
  failure the screen and localStorage keep what they had.
- Every load lays queued stamps on top (`applyPendingStamps`), so a stamp
  collected offline stays collected even after a cloud reload.
- Photo reloads keep local photos that are still waiting to upload
  (`keepUnsyncedPhotos`).
- A small status pill on the stamps page: "Saved on this phone, 3 waiting",
  "Syncing…", "All synced", or "1 item couldn't sync".
- The drop reveal works from the item the server gave the phone ahead of time
  (`my_drop_offers`, sql/server-drops/), and only the stop is sent later; coins show as "pending" until
  they're banked.

## Out of scope for this round

- Opening the app from scratch with no signal (needs a service worker/PWA
  cache). Weak signal mode covers a page that is already open, which is the
  usual case mid-date. Can be a follow-up.
- Offline maps and the Poké item artwork fetch.
- GPS accuracy indoors. The location check itself works without data, but
  basements can give a poor fix.
- Shop, coupons, resets and admin edits while offline.

## Built (Dec 20 2026, branch claude/weak-signal-mode)

- `src/utils/offlineQueue.ts`: the pure rules above. 43 test cases pass.
- `src/utils/offlineSync.ts`: saves the queue in localStorage per user and
  sends it to Supabase. Photos go through the same `uploadPhotoToStorage` as
  online saves, so any upload checks apply to queued photos too.
- `AdventureContext`: per-stamp queue replaces the bulk upsert; failed
  progress reads keep the screen; cloud photo reloads keep waiting photos;
  drops and coins queue on no signal; flush triggers; `offlineStatus`.
- `StampsPage` / `CameraPage`: queue failed photo uploads; toast when a stamp
  is still waiting; `OfflineSyncPill` on the stamps page.
- Dec 28 2026, photos are never lost quietly (`photoStorage.ts`, `offlineSync.ts`):
  a new photo is saved on the phone before it is sent, with the account it
  belongs to (`ownerId`). Signing out or in as someone else drops only copies of
  what the cloud has; waiting photos stay, hidden, and only ever go up as their
  owner. The photo store is what counts: each flush puts back any waiting photo
  the queue is missing. A photo the server refuses stays and the pill says so,
  and one whose picture is gone is reported instead of counted as sent.
  Photos are sent apart from stamps, drops and coins, so a photo stuck going up
  holds nothing else back.
- Not done: the manual phone checks below (no browser here), and coins in the
  reveal still read 0 while they wait (the pill shows them as waiting).
- Known limit: "reset after collect wins" compares the server's time with the
  phone's clock, so a phone clock that is far off can tip that one case.

## Test cases

Automated (pure rules, written first, then built to pass):

    node src/utils/offlineQueue.check.ts

Manual (phone, Chrome DevTools "Offline" or airplane mode):

| # | Steps | Expected |
|---|---|---|
| M1 | Go offline, collect a stamp | Stamp shows collected, pill says 1 waiting |
| M2 | Still offline, leave and come back to Stamps | Stamp still collected |
| M3 | Offline, take a photo at that stamp | Photo shows; pill says 2 waiting |
| M4 | Go back online | Pill goes Syncing → All synced; row in `stamps_progress`, photo in Storage and `checkpoint_photos` |
| M5 | Reload the page after M4 | Stamp and photo still there |
| M6 | Phone A offline collects stop 2; phone B online collects stop 3; A comes online | Both stops collected on both phones |
| M7 | A offline collects stop 2; B resets stop 2 after that; A comes online | Stop 2 stays reset |
| M8 | Both phones collect stop 2 offline, both come online | Collected once, earliest time kept |
| M9 | Offline, collect a stop with a drop | Reveal shows the item; coins marked pending; banked once online, not twice |
| M10 | Offline, try a shop purchase or coupon | Clear "needs a connection" message, nothing queued |
| M11 | Sign out with items waiting | Items kept; sync after signing back in |
| M12 | Switch live plan while items wait | Queued stamps still land on the old plan's keys |
