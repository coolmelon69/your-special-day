import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  CircleDot,
  IdCard,
  MapPin,
  Play,
  Ticket,
  UserRound,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { initialItinerary } from "@/components/TimelineSection";
import { setupButton, setupLink } from "@/components/setup/parts";
import { useAdventure } from "@/contexts/AdventureContext";
import { useAllCafePlaces } from "@/hooks/useCafes";
import { runsTheDate } from "@/utils/adminAccess";
import { deviceStore } from "@/utils/guestProgress";
import {
  hasOwnStops,
  markDevice,
  readDevice,
  setupProgress,
  setupSteps,
  type DeviceMarks,
  type SetupState,
  type SetupStep,
  type SetupStepId,
} from "@/utils/startHere";
import { cn } from "@/lib/utils";

const ICONS: Record<SetupStepId, LucideIcon> = {
  account: UserRound,
  profile: IdCard,
  stop: MapPin,
  partner: UsersRound,
  checkin: CircleDot,
  coupon: Ticket,
  photo: Camera,
  wrapped: Play,
};

const SEGMENTS: Record<SetupState, string> = {
  done: "bg-launch-plum",
  skipped: "bg-[repeating-linear-gradient(90deg,hsl(262_26%_31%/0.75)_0_3px,hsl(262_26%_31%/0.25)_3px_6px)]",
  next: "bg-rose",
  todo: "bg-lilac",
};

const iconButton =
  "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-foreground transition-colors hover:bg-card/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** What to say about a step next to its number. */
const standing = ({ state, optional }: SetupStep): string => {
  if (state === "done") return "Done";
  if (state === "skipped") return "Skipped";
  if (optional) return "Optional";
  return state === "next" ? "Next up" : "To do";
};

type Mark = (marks: Partial<DeviceMarks>) => void;

const SetupTicket = ({ step, number, total, done, onSolo }: { step: SetupStep; number: number; total: number; done: number; onSolo: () => void }) => {
  const Icon = ICONS[step.id];
  const { action, state } = step;
  return (
    <article
      data-testid="start-ticket"
      aria-labelledby="start-ticket-title"
      className="relative flex min-h-[23rem] flex-col overflow-hidden rounded-2xl bg-launch-paper shadow-[0_1px_3px_hsl(270_30%_30%/0.16)]"
    >
      <p className="flex justify-between gap-3 bg-[hsl(324_43%_91%)] px-4 py-3 font-mono text-xs font-medium uppercase tracking-[0.1em] text-launch-plum">
        <span>Your special day</span>
        <span>No. {String(number).padStart(2, "0")}</span>
      </p>

      <div className="flex flex-1 flex-col px-4 pb-4 pt-5">
        <p className="font-mono text-[13px] text-quiet">
          Step {number} of {total} · {standing(step)}
        </p>
        <div className="mt-2 flex items-start gap-3">
          <h3 id="start-ticket-title" className="display min-w-0 flex-1 font-serif text-[34px] font-semibold leading-[1.02] tracking-tight text-foreground">
            {step.title} <em>{step.pink}</em>
          </h3>
          <span aria-hidden className="mt-1 grid h-14 w-14 shrink-0 place-items-center rounded-full border border-dashed border-rose">
            <span className="grid h-[46px] w-[46px] place-items-center rounded-full border-[1.5px] border-rose text-rose">
              <Icon className="h-[22px] w-[22px]" strokeWidth={1.75} />
            </span>
          </span>
        </div>
        <p className="mt-2.5 leading-snug text-launch-ink">{step.body}</p>

        <div className="mt-auto pt-5">
          {state === "done" || !action ? (
            <p className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary-light font-medium text-accent-foreground">
              <Check className="h-[18px] w-[18px]" aria-hidden />
              Done
            </p>
          ) : (
            <Link to={action.to} draggable={false} className={cn(state === "next" ? setupButton.primary : setupButton.soft, "w-full")}>
              {action.label}
              <ArrowRight aria-hidden />
            </Link>
          )}
          {step.id === "stop" && state !== "done" && (
            <Link to="/cafes" draggable={false} className={cn(setupLink, "mt-1 w-full")}>
              Or add a café
            </Link>
          )}
          {step.id === "partner" && (state === "next" || state === "todo") && (
            <button type="button" onClick={onSolo} className={cn(setupLink, "mt-1 w-full")}>
              Stay solo
            </button>
          )}
        </div>
      </div>

      <div className="relative">
        <span aria-hidden className="absolute -left-2.5 -top-2.5 h-5 w-5 rounded-full bg-primary-light shadow-[inset_0_0_0_1px_hsl(var(--lilac)/0.6)]" />
        <span aria-hidden className="absolute -right-2.5 -top-2.5 h-5 w-5 rounded-full bg-primary-light shadow-[inset_0_0_0_1px_hsl(var(--lilac)/0.6)]" />
        <p className="mx-3.5 flex justify-between gap-3 border-t border-dashed border-lilac py-3 font-mono text-[13px] text-quiet">
          <span>Setup checklist</span>
          <span>
            {done} of {total} done
          </span>
        </p>
      </div>
    </article>
  );
};

/** How far a ticket has to be pulled, or how fast flicked, to turn it. */
const isSwipe = ({ offset, velocity }: PanInfo) => Math.abs(offset.x) > 60 || Math.abs(velocity.x) > 500;

/** The steps as a stack of tickets, opening on the next one. */
const TicketDeck = ({ steps, mark }: { steps: SetupStep[]; mark: Mark }) => {
  const reduceMotion = useReducedMotion();
  const { done, total, next } = setupProgress(steps);
  const upNext = next ?? total - 1;
  const [index, setIndex] = useState(upNext);
  const [turned, setTurned] = useState(1);
  const dragged = useRef(false);

  // Finishing a step brings up the next one.
  useEffect(() => setIndex(upNext), [upNext]);

  const turn = (by: number) => {
    const to = Math.min(total - 1, Math.max(0, index + by));
    if (to === index) return;
    setTurned(by);
    setIndex(to);
  };
  const behind = Math.min(2, total - 1 - index);

  return (
    <section
      aria-labelledby="start-here"
      data-testid="start-here"
      className="setup mx-auto max-w-[30rem] rounded-3xl bg-primary-light p-3.5 pt-3 min-[360px]:p-4 min-[360px]:pt-3"
    >
      <div className="flex items-center gap-1">
        <h2 id="start-here" className="min-w-0 flex-1 font-serif text-[28px] font-semibold leading-none tracking-tight text-foreground">
          Start here
        </h2>
        <button type="button" aria-label="Show less" aria-expanded onClick={() => mark({ collapsed: true })} className={iconButton}>
          <ChevronUp className="h-5 w-5" aria-hidden />
        </button>
        <button type="button" aria-label="Dismiss" onClick={() => mark({ dismissed: true })} className={cn(iconButton, "-mr-2")}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div className="mt-1.5 flex items-center gap-3">
        <p className="shrink-0 text-sm font-medium text-foreground">
          {done} of {total} done
        </p>
        <div aria-hidden className="flex flex-1 gap-1">
          {steps.map((step) => (
            <span key={step.id} data-testid="start-segment" data-state={step.state} className={cn("h-1.5 flex-1 rounded-full", SEGMENTS[step.state])} />
          ))}
        </div>
      </div>

      <div className="relative mr-3 mt-5">
        {behind > 1 && <span aria-hidden className="absolute inset-0 origin-bottom-left translate-x-1.5 translate-y-0.5 rotate-[1deg] rounded-2xl border border-lilac bg-background" />}
        {behind > 0 && (
          <span aria-hidden className="absolute inset-0 origin-bottom-left translate-x-1 translate-y-1.5 rotate-[2deg] rounded-2xl border border-lilac bg-[linear-gradient(180deg,hsl(326_37%_92%),hsl(327_32%_88%))]" />
        )}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={steps[index].id}
            className="relative cursor-grab touch-pan-y active:cursor-grabbing"
            initial={{ opacity: 0, x: reduceMotion ? 0 : turned * 28, rotate: reduceMotion ? 0 : turned }}
            animate={{ opacity: 1, x: 0, rotate: 0 }}
            exit={{ opacity: 0, x: reduceMotion ? 0 : turned * -60, rotate: reduceMotion ? 0 : -turned * 2 }}
            transition={{ duration: 0.18 }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.55}
            dragSnapToOrigin
            onDragStart={() => {
              dragged.current = true;
            }}
            onDragEnd={(_, info) => {
              if (isSwipe(info)) turn(info.offset.x < 0 ? 1 : -1);
              // The click that ends a drag comes right after this.
              setTimeout(() => {
                dragged.current = false;
              });
            }}
            onClickCapture={(event) => {
              if (dragged.current) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
          >
            <SetupTicket step={steps[index]} number={index + 1} total={total} done={done} onSolo={() => mark({ solo: true })} />
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="mt-5 flex items-center justify-between">
        <button type="button" disabled={index === 0} onClick={() => turn(-1)} className={turnButton}>
          <ArrowLeft className="h-[18px] w-[18px]" aria-hidden />
          Previous
        </button>
        <p aria-live="polite" className="font-mono text-sm tabular-nums text-quiet">
          {index + 1} / {total}
        </p>
        <button type="button" disabled={index === total - 1} onClick={() => turn(1)} className={turnButton}>
          Next
          <ArrowRight className="h-[18px] w-[18px]" aria-hidden />
        </button>
      </div>
    </section>
  );
};

const turnButton =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-lilac px-3.5 text-[15px] font-medium text-foreground transition-colors enabled:hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40";

const panel = "setup mx-auto max-w-[30rem] rounded-2xl border border-lilac bg-card shadow-lavender";

const FoldedCard = ({ steps, mark }: { steps: SetupStep[]; mark: Mark }) => {
  const { done, total } = setupProgress(steps);
  return (
    <section aria-labelledby="start-here" data-testid="start-here" className={cn(panel, "flex items-center gap-2 py-2.5 pl-4 pr-2")}>
      <h2 id="start-here" className="shrink-0 font-semibold text-foreground">
        Start here
      </h2>
      <span aria-hidden className="h-2 w-11 shrink-0 overflow-hidden rounded-full bg-primary-light">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${(done / total) * 100}%` }} />
      </span>
      <p className="min-w-0 flex-1 text-sm text-quiet">
        {done} of {total} done
      </p>
      <button type="button" aria-label="Show the steps" aria-expanded={false} onClick={() => mark({ collapsed: false })} className={cn(iconButton, "hover:bg-accent")}>
        <ChevronDown className="h-5 w-5" aria-hidden />
      </button>
      <button type="button" aria-label="Dismiss" onClick={() => mark({ dismissed: true })} className={cn(iconButton, "hover:bg-accent")}>
        <X className="h-5 w-5" aria-hidden />
      </button>
    </section>
  );
};

const FinishedCard = ({ steps, mark }: { steps: SetupStep[]; mark: Mark }) => {
  const { done, total } = setupProgress(steps);
  const hide = () => mark({ dismissed: true });
  return (
    <section aria-labelledby="start-here" data-testid="start-here" className={cn(panel, "relative p-5")}>
      <button type="button" aria-label="Dismiss" onClick={hide} className={cn(iconButton, "absolute right-3 top-3 hover:bg-accent")}>
        <X className="h-5 w-5" aria-hidden />
      </button>
      <span aria-hidden className="grid h-12 w-12 place-items-center rounded-full bg-rose-light text-rose">
        <Check className="h-5 w-5" />
      </span>
      <h2 id="start-here" className="display mt-4 font-serif text-[30px] font-semibold leading-none tracking-tight text-foreground">
        You're all <em>set up</em>
        <span className="dot-accent">.</span>
      </h2>
      <p className="mt-2 leading-relaxed text-quiet">
        {done} of {total} done. Your day is ready to look back on.
      </p>
      <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm leading-snug text-quiet">
        {steps.map((step) => {
          const open = step.state === "next" || step.state === "todo";
          const Mark = open ? CircleDot : Check;
          return (
            <li key={step.id} className="flex items-center gap-2.5">
              <Mark className={cn("h-4 w-4 shrink-0", open ? "text-lilac" : "text-[hsl(150_40%_32%)]")} aria-hidden />
              <span className="min-w-0">
                {step.title} {step.pink}
                {step.state === "skipped" ? " (skipped)" : open ? " (optional)" : ""}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex flex-wrap gap-2.5">
        <Link to="/wrapped" className={cn(setupButton.primary, "px-4")}>
          Open Wrapped
        </Link>
        <button type="button" onClick={hide} className={cn(setupButton.plain, "px-4")}>
          Hide this card
        </button>
      </div>
    </section>
  );
};

const Steps = ({ userId, device, mark }: { userId: string; device: DeviceMarks; mark: Mark }) => {
  const { adminAccount, user, itineraryState, stopsStatus, isLinked, coupons, photos, photosState, profile, profileFailed, trainerCardEnabled } =
    useAdventure();
  const cafes = useAllCafePlaces();
  const checkedIn = itineraryState.filter((stop) => stop.isPast).length;

  const steps = setupSteps({
    runsTheDate: runsTheDate(adminAccount),
    known:
      adminAccount.userId === userId &&
      stopsStatus === "ready" &&
      cafes.data !== undefined &&
      photosState === "ready" &&
      (profile !== null || (!trainerCardEnabled && !profileFailed)),
    createdAt: user?.created_at,
    // With the trainer card switched off there's nothing to set up.
    hasProfile: profile !== null || !trainerCardEnabled,
    ownStops: hasOwnStops(itineraryState, initialItinerary),
    cafes: cafes.data?.length ?? 0,
    linked: isLinked,
    checkedIn,
    couponReady: coupons.some((coupon) => coupon.requiredStamps > 0 && coupon.requiredStamps <= checkedIn),
    photos: photos.length,
    device,
  });
  if (!steps) return null;

  const Card = setupProgress(steps).finished ? FinishedCard : device.collapsed ? FoldedCard : TicketDeck;
  return (
    <div className="container px-4 pb-5 pt-5 min-[360px]:px-5 md:px-6 md:pt-8">
      <Card steps={steps} mark={mark} />
    </div>
  );
};

/** What's left to set up, for a new day. Draws nothing once it's put away. */
const StartHereCard = () => {
  const { adminAccount } = useAdventure();
  const userId = adminAccount.userId;
  const [, redraw] = useState(0);
  /** Kept here too, for a phone that won't store anything. */
  const marks = useRef<Record<string, Partial<DeviceMarks>>>({});
  if (!userId || !runsTheDate(adminAccount)) return null;

  const device = { ...readDevice(deviceStore(), userId), ...marks.current[userId] };
  if (device.dismissed) return null;
  const mark: Mark = (changes) => {
    markDevice(deviceStore(), userId, changes);
    marks.current[userId] = { ...marks.current[userId], ...changes };
    redraw((n) => n + 1);
  };
  return <Steps key={userId} userId={userId} device={device} mark={mark} />;
};

export default StartHereCard;
