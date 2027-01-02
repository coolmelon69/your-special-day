import { cn } from "@/lib/utils";

/** Where the coupon is drawn: pinned to the hero, in the feature row (open or locked), or beside a step. */
type CouponLook = "pinned" | "open" | "locked" | "step";

const FEATURE = {
  ticket: "grid-cols-[1fr_72px] rounded-[14px] sm:grid-cols-[1fr_84px]",
  words: "p-3.5 sm:px-5 sm:py-[18px]",
  stub: "rounded-r-[13px] p-3",
};

const LOOKS: Record<CouponLook, { ticket: string; words: string; stub: string; title: string; note: string }> = {
  pinned: {
    ticket: "grid-cols-[1fr_42px] rounded-xl sm:grid-cols-[1fr_52px]",
    words: "px-3 py-2.5 sm:px-[13px] sm:py-3 sm:pl-[15px]",
    stub: "rounded-r-[11px] px-1 py-2",
    title: "text-[16px] sm:text-[19px]",
    note: "text-[9px] sm:text-[10px]",
  },
  open: {
    ...FEATURE,
    ticket: cn(FEATURE.ticket, "shadow-[0_14px_28px_-16px_theme(colors.launch.plum/25%)]"),
    title: "text-[20px] sm:text-[23px]",
    note: "text-[12px]",
  },
  locked: {
    ...FEATURE,
    ticket: cn(FEATURE.ticket, "bg-background opacity-[0.78]"),
    title: "text-[20px]",
    note: "text-[11.5px]",
  },
  step: {
    ticket: "grid-cols-[1fr_48px] rounded-xl",
    words: "px-3.5 py-3",
    stub: "rounded-r-[11px]",
    title: "text-[18px]",
    note: "text-[10px]",
  },
};

/** The half circle a hole punch leaves where the stub tears off. */
const Punch = ({ className }: { className: string }) => (
  <span className={cn("absolute -right-[7px] h-3 w-3 rounded-full bg-background shadow-[inset_0_0_0_1px_theme(colors.launch.ticket)]", className)} />
);

/** Words running up the stub. */
export const StubWords = ({ children, className }: { children: string; className?: string }) => (
  <span className={cn("rotate-180 font-mono uppercase tracking-[0.14em] text-primary [writing-mode:vertical-rl]", className)}>
    {children}
  </span>
);

interface CouponTicketProps {
  look: CouponLook;
  status: string;
  title: string;
  note: string;
  stub: React.ReactNode;
  className?: string;
}

const CouponTicket = ({ look, status, title, note, stub, className }: CouponTicketProps) => {
  const size = LOOKS[look];
  return (
    <div className={cn("grid border border-launch-ticket bg-launch-paper", size.ticket, className)}>
      <div className={cn("relative border-r-[1.5px] border-dashed border-launch-perforation", size.words)}>
        {(look === "pinned" || look === "open") && (
          <>
            <Punch className="-top-1.5" />
            <Punch className="-bottom-1.5" />
          </>
        )}
        <div className={cn("font-mono text-[8px] font-medium uppercase tracking-[0.1em]", look === "locked" ? "text-muted-foreground" : "text-rose")}>
          {status}
        </div>
        <div className={cn(size.title, "mt-1 font-serif font-semibold leading-[1.08] text-foreground")}>{title}</div>
        <div className={cn("mt-[5px] text-muted-foreground", size.note)}>{note}</div>
      </div>
      <div
        className={cn(
          "flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-launch-stub-from to-launch-stub-to",
          size.stub
        )}
      >
        {stub}
      </div>
    </div>
  );
};

export default CouponTicket;
