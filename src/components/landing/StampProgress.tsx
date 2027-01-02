import { cn } from "@/lib/utils";

const STOPS = ["done", "done", "done", "now", "ahead", "ahead"] as const;
const COLOUR = { done: "bg-primary", now: "bg-rose", ahead: "bg-launch-track" };

/** Three stops stamped, one under way, two to go. */
export const StampProgress = ({ className }: { className?: string }) => (
  <div className={cn("flex gap-[5px]", className)}>
    {STOPS.map((state, i) => (
      <div key={i} className={cn("h-1 flex-1 rounded-full", COLOUR[state])} />
    ))}
  </div>
);

export const StampCount = ({ children, className }: { children: string; className?: string }) => (
  <span
    className={cn(
      "rounded-full border border-launch-violet-line bg-launch-violet-light px-[9px] py-1 font-mono text-[9.5px] font-medium uppercase tracking-[0.08em] text-primary",
      className
    )}
  >
    {children}
  </span>
);
