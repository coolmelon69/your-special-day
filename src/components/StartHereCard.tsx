import { useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { Link } from "react-router-dom";
import { initialItinerary } from "@/components/TimelineSection";
import { DisplayHeading, Eyebrow } from "@/components/editorial";
import { useAdventure } from "@/contexts/AdventureContext";
import type { HeroWords } from "@/hooks/useHeroCopy";
import { runsTheDate } from "@/utils/adminAccess";
import { deviceStore } from "@/utils/guestProgress";
import { isPersonalised } from "@/utils/heroCopy";
import { dismiss, hasOwnStops, isDismissed, startSteps } from "@/utils/startHere";

/** What's left to set up, for a new account. Draws nothing once it's all done. */
const StartHereCard = ({ words }: { words: HeroWords }) => {
  const { adminAccount, itineraryState, isLinked, stopsStatus } = useAdventure();
  const userId = adminAccount.userId;
  /** The account that dismissed it on this visit, so signing in as another asks afresh. */
  const [dismissedBy, setDismissedBy] = useState<string | null>(null);

  const steps = startSteps({
    runsTheDate: runsTheDate(adminAccount),
    stopsKnown: stopsStatus === "ready",
    ownStops: hasOwnStops(itineraryState, initialItinerary),
    linked: isLinked,
    wordsKnown: words.known,
    personalised: words.copy !== null && isPersonalised(words.copy),
    dismissed: userId !== null && (dismissedBy === userId || isDismissed(deviceStore(), userId)),
  });

  if (!userId || steps.length === 0) return null;

  return (
    <section aria-labelledby="start-here" data-testid="start-here" className="bg-background pt-8 pb-6 md:pt-10">
      <div className="container px-6">
        <div className="relative rounded-2xl border border-primary/30 bg-card p-6 shadow-lavender sm:p-8">
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => {
              dismiss(deviceStore(), userId);
              setDismissedBy(userId);
            }}
            className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>

          <Eyebrow>Start here</Eyebrow>
          <DisplayHeading as="h2" id="start-here" className="mt-3 pr-10 text-2xl md:text-3xl lg:text-3xl">
            {steps.length === 1 ? "One thing" : `${steps.length === 2 ? "Two" : "Three"} things`} to set up
            <span className="dot-accent">.</span>
          </DisplayHeading>

          <ol className="mt-5 grid gap-3 md:auto-cols-fr md:grid-flow-col">
            {steps.map((step) => (
              <li key={step.id} className="flex min-w-0 flex-col">
                <Link
                  to={step.to}
                  className="group flex flex-1 items-start justify-between gap-3 rounded-xl border border-border bg-background p-4 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0">
                    <span className="block font-medium text-foreground">{step.title}</span>
                    <span className="mt-1 block text-[15px] leading-relaxed text-muted-foreground">{step.body}</span>
                  </span>
                  <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
                {step.id === "partner" && (
                  <Link
                    to="/trainer-card"
                    className="inline-flex min-h-11 items-center self-start px-1 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
                  >
                    They sent you a code? Enter it here
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
};

export default StartHereCard;
