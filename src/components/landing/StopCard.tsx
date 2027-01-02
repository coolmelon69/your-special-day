import { cn } from "@/lib/utils";

/** Where the card is drawn: in the hero's phone, in a feature row, or beside a step. */
type StopSize = "phone" | "feature" | "step";
type StopState = "stamped" | "near" | "locked";

const SIZES: Record<StopSize, { card: string; time: string; name: string }> = {
  phone: {
    card: "rounded-[11px] bg-white px-2.5 py-2 sm:rounded-[13px] sm:px-3 sm:py-2.5",
    time: "text-[7.5px] sm:text-[8.5px]",
    name: "mt-0.5 text-[14.5px] leading-[1.15] sm:text-[17px]",
  },
  feature: { card: "rounded-[14px] bg-background px-4 py-[13px]", time: "text-[8.5px]", name: "text-[19px] leading-[1.15]" },
  step: { card: "rounded-[10px] bg-background px-[11px] py-2", time: "text-[9px]", name: "mt-px text-[17px] leading-normal" },
};

const BADGES: Record<StopState, string> = {
  stamped: "rounded-full bg-rose-light px-2 py-1 font-medium text-launch-rose",
  near: "rounded-full bg-launch-violet-light px-2 py-1 font-medium text-primary",
  locked: "text-muted-foreground",
};

interface StopLabelProps {
  size: StopSize;
  time: string;
  name: string;
}

export const StopLabel = ({ size, time, name }: StopLabelProps) => (
  <div>
    <div className={cn("font-mono uppercase tracking-[0.08em] text-muted-foreground", SIZES[size].time)}>{time}</div>
    <div className={cn("font-serif font-semibold text-foreground", SIZES[size].name)}>{name}</div>
  </div>
);

export const StopBadge = ({ size, state, children }: { size: StopSize; state: StopState; children: string }) => (
  <div className={cn("font-mono uppercase tracking-[0.08em]", SIZES[size].time, BADGES[state])}>{children}</div>
);

interface StopCardProps extends StopLabelProps {
  state?: StopState;
  /** What stands at the end of the card. A stamped or locked stop says so by itself. */
  badge?: React.ReactNode;
  className?: string;
}

const StopCard = ({ size, time, name, state = "stamped", badge, className }: StopCardProps) => (
  <div
    className={cn(
      "flex items-center justify-between border border-border",
      SIZES[size].card,
      state === "locked" && "opacity-65",
      className
    )}
  >
    <StopLabel size={size} time={time} name={name} />
    {badge ?? (
      <StopBadge size={size} state={state}>
        {state === "locked" ? "Locked" : "Stamped ✓"}
      </StopBadge>
    )}
  </div>
);

export default StopCard;
