import { useState } from "react";
import { MapPin } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAdventure } from "@/contexts/AdventureContext";
import { deviceStore } from "@/utils/guestProgress";
import { cn } from "@/lib/utils";
import { closeNotice, NOTICE_TEXT, NOTICE_TITLE, showsNotice } from "@/utils/locationNotice";

/** In the page, on Home and Stamps, until the person closes it. See locationNotice.ts. */
const LocationNotice = ({ className }: { className?: string }) => {
  const { user } = useAdventure();
  const { pathname } = useLocation();
  const [closedFor, setClosedFor] = useState<string | null>(null);
  if (!user || closedFor === user.id || !showsNotice(deviceStore(), user.id, pathname)) return null;

  return (
    <aside
      aria-labelledby="location-notice-title"
      className={cn("flex gap-3.5 rounded-2xl border border-border bg-card p-4 shadow-lavender", className)}
    >
      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-light text-primary">
        <MapPin className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p id="location-notice-title" className="font-semibold leading-snug text-foreground">
          {NOTICE_TITLE}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-quiet">{NOTICE_TEXT}</p>
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <Link to="/privacy" className="inline-flex min-h-11 items-center text-sm text-quiet underline underline-offset-4 hover:text-foreground">
            Read the privacy page
          </Link>
          <button
            type="button"
            onClick={() => {
              closeNotice(deviceStore(), user.id);
              setClosedFor(user.id);
            }}
            className="inline-flex min-h-11 items-center rounded-xl bg-primary-light px-4 text-sm font-semibold text-accent-foreground transition-all hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Got it
          </button>
        </div>
      </div>
    </aside>
  );
};

export default LocationNotice;
