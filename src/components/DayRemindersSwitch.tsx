import { Bell, BellOff } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  askNotificationPermission,
  useIsPlanDay,
  useRemindersEnabled,
} from "@/hooks/useDayReminders";

/**
 * "Reminders" on/off for date day. Shown only when the live plan's date is
 * today, so it doesn't clutter the page on other days.
 */
const DayRemindersSwitch = () => {
  const planDay = useIsPlanDay();
  const [on, setOn] = useRemindersEnabled();
  if (!planDay) return null;

  const toggle = (next: boolean) => {
    setOn(next);
    if (next) void askNotificationPermission();
  };

  return (
    <div
      className="mt-6 inline-flex items-center gap-3 rounded-full border border-border bg-card px-4 py-2 shadow-sm"
      data-testid="day-reminders-switch"
    >
      {on ? <Bell className="w-4 h-4 text-rose" /> : <BellOff className="w-4 h-4 text-muted-foreground" />}
      <label htmlFor="day-reminders" className="text-sm text-foreground">
        Remind us before each stop
      </label>
      <Switch id="day-reminders" checked={on} onCheckedChange={toggle} aria-label="Day-of reminders" />
    </div>
  );
};

export default DayRemindersSwitch;
