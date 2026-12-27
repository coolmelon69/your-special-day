import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAdventure } from "@/contexts/AdventureContext";
import {
  dueReminders,
  isPlanDay,
  nextStop,
  reminderText,
  type Position,
  type Reminder,
} from "@/utils/dayReminders";

/**
 * Shows day-of reminders while the app is open: a toast (plus a gentle
 * vibration, and a system notification when allowed and the tab is in the
 * background) when the next stop is 10 minutes away or you're close to it.
 * Rules live in utils/dayReminders.ts. Nothing runs on other days, so nobody
 * gets a location prompt unless it's date day.
 */

const ENABLED_KEY = "day-reminders-enabled";
const SENT_KEY = "day-reminders-sent";
const CHANGE_EVENT = "day-reminders-change";
const TICK_MS = 30_000;

export const getRemindersEnabled = (): boolean => {
  try {
    return localStorage.getItem(ENABLED_KEY) !== "off";
  } catch {
    return true;
  }
};

export const setRemindersEnabled = (on: boolean): void => {
  try {
    localStorage.setItem(ENABLED_KEY, on ? "on" : "off");
  } catch {
    /* private mode: the switch still works for this visit */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

/** The on/off switch, kept in step across components. */
export const useRemindersEnabled = (): [boolean, (on: boolean) => void] => {
  const [on, setOn] = useState(getRemindersEnabled);
  useEffect(() => {
    const sync = () => setOn(getRemindersEnabled());
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return [on, setRemindersEnabled];
};

const readSent = (): Set<string> => {
  try {
    const raw = JSON.parse(localStorage.getItem(SENT_KEY) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.filter((k) => typeof k === "string") : []);
  } catch {
    return new Set();
  }
};

const writeSent = (sent: Set<string>) => {
  try {
    // Keep the newest few hundred; old plans' keys don't need to live forever.
    localStorage.setItem(SENT_KEY, JSON.stringify(Array.from(sent).slice(-300)));
  } catch {
    /* ignore */
  }
};

const announce = (reminder: Reminder) => {
  const text = reminderText(reminder);
  toast(text, {
    description: reminder.kind === "near" ? "Check in when you get there." : "Your next stop on today's plan.",
    duration: 10_000,
  });
  if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate([30, 60, 30]);
  try {
    if (
      typeof Notification !== "undefined" &&
      Notification.permission === "granted" &&
      document.visibilityState === "hidden"
    ) {
      new Notification(text, { tag: reminder.key });
    }
  } catch {
    /* some browsers only allow notifications from a service worker */
  }
};

/** True when the live plan's date is today on this device. */
export const useIsPlanDay = (): boolean => {
  const { livePlan } = useAdventure();
  const [today, setToday] = useState(() => isPlanDay(livePlan, new Date()));
  useEffect(() => {
    const check = () => setToday(isPlanDay(livePlan, new Date()));
    check();
    const id = window.setInterval(check, 60_000);
    return () => window.clearInterval(id);
  }, [livePlan]);
  return today;
};

export const useDayReminders = (): void => {
  const { livePlan, itineraryState } = useAdventure();
  const [enabled] = useRemindersEnabled();
  const planDay = useIsPlanDay();
  const [position, setPosition] = useState<Position | null>(null);
  const stateRef = useRef({ livePlan, itineraryState, position });
  stateRef.current = { livePlan, itineraryState, position };

  const active = enabled && planDay;
  const upcoming = active ? nextStop(itineraryState) : null;
  const watchLocation = !!upcoming?.location;

  const check = useCallback(() => {
    const { livePlan: plan, itineraryState: journey, position: pos } = stateRef.current;
    const sent = readSent();
    const due = dueReminders({ plan, journey, now: new Date(), sent, position: pos });
    if (due.length === 0) return;
    for (const reminder of due) {
      sent.add(reminder.key);
      announce(reminder);
    }
    writeSent(sent);
  }, []);

  // Clock: every 30 s, and straight away when the app comes back into view.
  useEffect(() => {
    if (!active) return;
    check();
    const id = window.setInterval(check, TICK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active, check]);

  // Re-check when the plan or progress changes (a check-in moves the next stop).
  useEffect(() => {
    if (active) check();
  }, [active, check, livePlan, itineraryState]);

  // Location: only on date day, only while the next stop has a place.
  useEffect(() => {
    if (!watchLocation || typeof navigator === "undefined" || !navigator.geolocation) {
      setPosition(null);
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => setPosition({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
      () => setPosition(null),
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [watchLocation]);

  useEffect(() => {
    if (active && position) check();
  }, [active, position, check]);
};

/** Ask once for system notifications, from a tap. Safe where unsupported. */
export const askNotificationPermission = async (): Promise<void> => {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      await Notification.requestPermission();
    }
  } catch {
    /* iPhone Safari outside the Home Screen has no Notification API */
  }
};
