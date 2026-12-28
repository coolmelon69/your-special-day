import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAdventure } from "@/contexts/AdventureContext";
import { deviceStore } from "@/utils/guestProgress";
import { closeNotice, NOTICE_TEXT, NOTICE_TITLE, showsNotice } from "@/utils/locationNotice";

/** Shown under the menu bar until the person closes it. See locationNotice.ts. */
const LocationNotice = () => {
  const { user } = useAdventure();
  const { pathname } = useLocation();
  const [closedFor, setClosedFor] = useState<string | null>(null);
  if (!user || closedFor === user.id || !showsNotice(deviceStore(), user.id, pathname)) return null;

  return (
    <aside
      aria-labelledby="location-notice-title"
      className="fixed inset-x-4 top-20 z-40 mx-auto max-w-md rounded-2xl border border-border bg-card p-4 shadow-romantic md:top-24"
    >
      <p id="location-notice-title" className="font-medium text-foreground">
        {NOTICE_TITLE}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{NOTICE_TEXT}</p>
      <div className="mt-2 flex items-center justify-between gap-4">
        <Link to="/privacy" className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4">
          Read the privacy page
        </Link>
        <button
          type="button"
          onClick={() => {
            closeNotice(deviceStore(), user.id);
            setClosedFor(user.id);
          }}
          className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground"
        >
          Got it
        </button>
      </div>
    </aside>
  );
};

export default LocationNotice;
