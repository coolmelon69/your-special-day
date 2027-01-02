import { Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { initialItinerary, sprites } from "@/components/TimelineSection";
import { PageColumn, ScreenTitle, setupButton } from "@/components/setup/parts";
import { useAdventure } from "@/contexts/AdventureContext";
import { usePartnerName } from "@/hooks/usePartnerName";
import { runsTheDate } from "@/utils/adminAccess";
import { cn } from "@/lib/utils";

/** The Stamps page before there's a stop on it. */
const EmptyStops = () => {
  const { adminAccount, isLinked } = useAdventure();
  const partner = usePartnerName();
  const waiting = (!adminAccount.checked && !adminAccount.failed) || partner === undefined;
  const mine = runsTheDate(adminAccount);

  return (
    <PageColumn>
      <div className={waiting ? "invisible" : undefined} aria-busy={waiting}>
        <ScreenTitle eyebrow="Stamps">
          Your <em>stops</em>
        </ScreenTitle>
        {mine ? (
          <>
            <p className="mt-2.5 text-lg text-quiet">{initialItinerary.length} example stops, all hidden for now.</p>
            <Link to="/admin#plans" className={cn(setupButton.primary, "mt-5 w-full sm:w-auto")}>
              <Plus aria-hidden />
              Add your first stop
            </Link>

            <h2 className="mt-8 font-serif text-[26px] font-semibold leading-tight text-foreground">Or start from the examples</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-quiet">These stay hidden until you show or copy them on the Customise page.</p>
            <ul className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
              {initialItinerary.map((stop) => {
                const Sprite = sprites[stop.sprite];
                return (
                  <li key={stop.title} data-testid="example-stop" className="flex items-center gap-3.5 px-4 py-3">
                    <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-light">
                      <span className="h-6 w-6">{Sprite && <Sprite isActive={false} isPast={false} />}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-foreground">{stop.title}</span>
                      <span className="block text-sm text-quiet">{stop.time} · Example</span>
                    </span>
                    <span className="rounded-full border border-lilac px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wide text-quiet">Hidden</span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="mt-2.5 text-lg leading-relaxed text-quiet">
            {isLinked ? `${partner ?? "Your partner"} hasn't added any stops yet. They'll show up here as soon as there's one.` : "There are no stops here yet."}
          </p>
        )}
      </div>
    </PageColumn>
  );
};

export default EmptyStops;
