# Day-of reminders: plan

Status: phase 1 built on branch `claude/day-of-reminders`. Test cases are in
`src/utils/dayReminders.check.ts` (run `node src/utils/dayReminders.check.ts`).

## What it does

On the live plan's date, the app gives a nudge so the day keeps moving
without anyone checking the timeline:

- **Soon:** 10 minutes before the next stop's time, "Flower Gathering starts
  in 10 minutes". At or after the time, "Time for Flower Gathering".
- **Near:** when you come within 200 m of the next stop (or the stop's own
  radius, if that is bigger), "You're close to Flower Gathering".

"Next stop" is the one the timeline already marks active (the stop after the
last one checked in), so reminders follow the real pace of the day, not the
clock alone.

## Rules (pinned by the test cases)

- Only the live plan, only when its date is today on the device, never when
  it is archived. A plan with no date (including "Original plan") never
  reminds until it is given a date.
- Only the next stop reminds. Checking it in moves reminders to the one after.
- A stop's time is the free-text time the admin typed ("9:00 AM", "9am",
  "21:00"). If it can't be read, that stop gets no time reminder (a near
  reminder still works if it has a location).
- A secret stop shows as "Mystery Stop" in its reminders until it is collected.
- Each reminder shows once per stop per plan, stored on the device and keyed
  by the plan's progress key, so a reused plan reminds again.
- Opening the app up to 30 minutes after a stop's time still gives one
  reminder. Later than that, nothing, so it never floods you with old ones.

## How it is delivered (phase 1: in the app)

A small hook, `useDayReminders`, runs while the app is open:

1. Every 30 seconds (and when the tab becomes visible again) it calls
   `dueReminders(...)` with the live plan, the journey and the time.
2. While a stop with a location is next, it watches the position with the
   same `navigator.geolocation` call the stamps page already uses. It only
   asks for location on date day, so nobody gets a location prompt on other
   days.
3. Each due reminder shows a toast (sonner, already in the app) with a
   gentle vibration where the phone supports it. If notification permission
   was granted, it also shows a system notification, which helps when the
   app is open in another tab.
4. A small "Reminders on/off" switch on the timeline, saved on the device.
   On by default on date day.

No database change, no new packages.

### Limits of phase 1

On iPhone, a web page can't wake itself up when Safari is closed or the
screen is locked. So phase 1 reminds while the app is open (in front or in
a recent tab), not from a locked phone.

## Phase 2 (only if wanted): lock-screen push

Real push reminders from a locked phone need:

- a service worker and web app manifest (the app has neither today),
- on iPhone, the app added to the Home Screen (iOS 16.4 or later),
- a `push_subscriptions` table and a scheduled Supabase function that sends
  each stop's reminder at its time, with VAPID keys kept as secrets.

That is a database change and a server job, so it waits for a separate yes.
Near reminders can't work from a locked phone on the web at all, because the
browser gives no location in the background.

## Out of scope

- Travel-time reminders ("leave now to make it").
- Reminding the other person's phone. Each device reminds itself while open.
- Changing stop times into a time picker (the free-text field stays).

## Files when built

- `src/utils/dayReminders.ts` (pure rules, client-free)
- `src/hooks/useDayReminders.ts` (timer, location watch, toasts)
- a switch in `src/components/TimelineSection.tsx`
