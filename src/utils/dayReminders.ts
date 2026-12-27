/**
 * Day-of reminders, as pure functions.
 *
 * On the live plan's date the app nudges you when the next stop is coming up
 * ("soon", a few minutes before its time) or when you get close to it
 * ("near"). This module only decides which reminders are due; the hook
 * useDayReminders shows them. See docs/day-of-reminders.md.
 *
 * Times are the device's local time. Client-free, so dayReminders.check.ts
 * runs it under plain `node`.
 */
import { planProgressKey, type DatePlan } from "./datePlans.ts";

export type ReminderStop = {
  time: string;
  title: string;
  isActive: boolean;
  isPast: boolean;
  /** Secret stops show as "Mystery Stop" until they're collected. */
  is_secret?: boolean;
  location?: { latitude: number; longitude: number; radius: number };
};

export type ReminderKind = "soon" | "near";

export type Reminder = {
  kind: ReminderKind;
  key: string;
  stopTitle: string;
  /** "soon" only: minutes until the stop's time (negative once it has passed). */
  minutesUntil?: number;
  /** "near" only: how far away the stop is, in whole metres. */
  metersAway?: number;
};

export type Position = { latitude: number; longitude: number };

export const DEFAULT_LEAD_MINUTES = 10;
export const DEFAULT_NEAR_METERS = 200;
/** Opening the app up to this long after a stop's time still reminds, once. */
export const LATE_GRACE_MINUTES = 30;
/** Same label the stamps page uses for a secret stop. */
export const MYSTERY_TITLE = "Mystery Stop";

const TIME_RE = /^\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?\s*$|^\s*(\d{1,2}):(\d{2})\s*$/i;

/**
 * Minutes after midnight for a stop time the admin typed ("9:00 AM", "9am",
 * "6 PM", "21:00"), or null when it isn't a time.
 */
export const parseStopTime = (time: string): number | null => {
  const match = TIME_RE.exec(time ?? "");
  if (!match) return null;
  if (match[3]) {
    let hour = Number(match[1]);
    const minute = match[2] ? Number(match[2]) : 0;
    if (hour < 1 || hour > 12 || minute > 59) return null;
    if (hour === 12) hour = 0;
    if (match[3].toLowerCase() === "p") hour += 12;
    return hour * 60 + minute;
  }
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
};

const localDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** True when the plan is open, dated, and its date is today on this device. */
export const isPlanDay = (plan: Pick<DatePlan, "date" | "archived"> | null | undefined, now: Date): boolean =>
  !!plan && !plan.archived && !!plan.date && plan.date === localDate(now);

/** When a stop starts on the plan's date, or null if either is unknown. */
export const stopStartsAt = (plan: Pick<DatePlan, "date">, stop: { time: string }): Date | null => {
  const minutes = parseStopTime(stop.time);
  if (minutes == null || !plan.date) return null;
  const [y, m, d] = plan.date.split("-").map(Number);
  return new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60, 0, 0);
};

/** The active stop that isn't done, else the first stop that isn't done. */
export const nextStop = <S extends ReminderStop>(journey: S[]): S | null =>
  journey.find((s) => s.isActive && !s.isPast) ?? journey.find((s) => !s.isPast) ?? null;

/** Once-only key for a reminder: the stop's progress key in this plan, plus the kind. */
export const reminderKey = (
  plan: Pick<DatePlan, "id">,
  stop: { time: string; title: string },
  kind: ReminderKind,
): string => `${planProgressKey(plan, stop)}|${kind}`;

/** Haversine distance in metres. */
export const distanceMeters = (a: Position, b: Position): number => {
  const R = 6371e3;
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

/** The reminders due right now that haven't been shown yet. */
export const dueReminders = (input: {
  plan: DatePlan | null | undefined;
  journey: ReminderStop[];
  now: Date;
  sent: Set<string>;
  position?: Position | null;
  leadMinutes?: number;
  nearMeters?: number;
}): Reminder[] => {
  const { plan, now, sent } = input;
  if (!plan || !isPlanDay(plan, now)) return [];
  const stop = nextStop(input.journey);
  if (!stop) return [];

  const due: Reminder[] = [];
  const title = stop.is_secret ? MYSTERY_TITLE : stop.title;

  const startsAt = stopStartsAt(plan, stop);
  if (startsAt) {
    const minutesUntil = Math.round((startsAt.getTime() - now.getTime()) / 60000);
    const lead = input.leadMinutes ?? DEFAULT_LEAD_MINUTES;
    const key = reminderKey(plan, stop, "soon");
    if (minutesUntil <= lead && minutesUntil >= -LATE_GRACE_MINUTES && !sent.has(key)) {
      due.push({ kind: "soon", key, stopTitle: title, minutesUntil });
    }
  }

  if (stop.location && input.position) {
    const meters = distanceMeters(input.position, stop.location);
    const reach = Math.max(input.nearMeters ?? DEFAULT_NEAR_METERS, stop.location.radius ?? 0);
    const key = reminderKey(plan, stop, "near");
    if (meters <= reach && !sent.has(key)) {
      due.push({ kind: "near", key, stopTitle: title, metersAway: Math.round(meters) });
    }
  }

  return due;
};

/** What the reminder says. */
export const reminderText = (reminder: Reminder): string => {
  if (reminder.kind === "near") return `You're close to ${reminder.stopTitle}`;
  const minutes = reminder.minutesUntil ?? 0;
  if (minutes <= 0) return `Time for ${reminder.stopTitle}`;
  return `${reminder.stopTitle} starts in ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
};
