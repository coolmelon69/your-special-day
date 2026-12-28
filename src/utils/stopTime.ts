/**
 * The time on a stop, for putting a day's stops in order.
 *
 * A stop's time is free text: "10:30 am", "8PM+", but also "After Dinner" and
 * "(Optional)". The database sorts the same way to know which stop is last
 * (`stop_minutes` and `my_drop_stops`, sql/stop-order/), so change both.
 *
 * Client-free, so stopTime.check.ts can run it under plain node.
 */

/** Before this hour it is still the night before: 12:00AM ends a date. */
export const LATE_NIGHT_ENDS_HOUR = 5;

/** Minutes since the date began, or null when the text holds no clock time. */
export const clockMinutes = (time: string): number | null => {
  const match = /^\s*(\d{1,2})(?:[:.](\d{2}))?(?!\d)\s*(?:([ap])\.?m\b)?/i.exec(time ?? "");
  if (!match) return null;
  const [, hourText, minuteText, half] = match;
  if (!half && !minuteText) return null; // a bare number isn't a time
  let hour = Number(hourText);
  const minute = Number(minuteText ?? 0);
  if (minute > 59 || (half ? hour < 1 || hour > 12 : hour > 23)) return null;
  if (half) hour = (hour % 12) + (half.toLowerCase() === "p" ? 12 : 0);
  return (hour < LATE_NIGHT_ENDS_HOUR ? hour + 24 : hour) * 60 + minute;
};

/**
 * Stops in the order of the day. One with no clock time stays behind the stop
 * it was listed after, so "OR" and "After Dinner" keep their meaning.
 *
 * `leads` says which stops others may stay behind. The admin page lists hidden
 * stops too, and they mustn't move the ones the site shows.
 */
export const byTimeOfDay = <T>(
  stops: T[],
  timeOf: (stop: T) => string,
  leads: (stop: T) => boolean = () => true,
): T[] => {
  let last = -1;
  return stops
    .map((stop) => {
      const at = clockMinutes(timeOf(stop)) ?? last;
      if (leads(stop)) last = at;
      return { stop, at };
    })
    .sort((a, b) => a.at - b.at)
    .map(({ stop }) => stop);
};
