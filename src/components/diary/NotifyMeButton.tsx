import { Bell, BellOff, BellRing, Share } from "lucide-react";
import { usePushNotifications } from "@/hooks/usePushNotifications";

const BUTTON =
  "tap-44 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border border-rose/40 bg-rose/5 px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-rose transition-gentle hover:border-rose focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
const NOTE = "font-sans text-sm leading-relaxed text-muted-foreground";

/**
 * "Notify me": get a phone notification when your partner writes a page.
 * Only shown to a linked couple; a solo diary has no one to hear from.
 */
const NotifyMeButton = () => {
  const { state, busy, error, enable, disable } = usePushNotifications();

  if (state === "off-config" || state === "unsupported") return null;

  return (
    <div data-testid="diary-notify" data-state={state} className="mt-4 flex flex-col gap-2">
      {state === "ready" && (
        <>
          <button type="button" data-testid="diary-notify-on" onClick={enable} disabled={busy} className={BUTTON}>
            <Bell className="h-4 w-4" aria-hidden />
            {busy ? "Turning on…" : "Notify me"}
          </button>
          <p className={NOTE}>Get a notification on this phone when they write a page.</p>
        </>
      )}

      {state === "on" && (
        <p className={`${NOTE} flex flex-wrap items-center gap-2`}>
          <BellRing className="h-4 w-4 text-rose" aria-hidden />
          <span>Notifications are on for this phone.</span>
          <button
            type="button"
            data-testid="diary-notify-off"
            onClick={disable}
            disabled={busy}
            className="tap-44 inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground underline-offset-4 hover:underline"
          >
            <BellOff className="h-3.5 w-3.5" aria-hidden />
            Turn off
          </button>
        </p>
      )}

      {state === "needs-install" && (
        <p data-testid="diary-notify-install" className={`${NOTE} flex items-start gap-2`}>
          <Share className="mt-0.5 h-4 w-4 shrink-0 text-rose" aria-hidden />
          <span>
            To get notified on iPhone, tap Share, then Add to Home Screen, and open the diary from
            the new icon.
          </span>
        </p>
      )}

      {state === "blocked" && (
        <p className={NOTE}>Notifications are blocked for this site. You can allow them in your phone's settings.</p>
      )}

      {error && <p className="font-sans text-sm text-destructive">{error}</p>}
    </div>
  );
};

export default NotifyMeButton;
