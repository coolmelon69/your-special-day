import { StampCount, StampProgress } from "./StampProgress";
import StopCard, { StopBadge, StopLabel } from "./StopCard";

const TABS = ["Stamps", "Coupons", "Diary", "Cafés"];
const STOP_SHADOW = "shadow-[0_2px_8px_-6px_hsl(var(--foreground)/0.14)]";

/** The stop they're standing at, with its check-in button. */
const CurrentStop = () => (
  <div className="flex flex-col gap-1.5 rounded-[11px] border-[1.5px] border-primary/45 bg-[linear-gradient(180deg,white_0%,theme(colors.launch.stub.from)_100%)] px-2.5 py-2.5 shadow-[0_10px_22px_-14px_hsl(var(--primary)/0.35)] sm:gap-[9px] sm:rounded-[13px] sm:px-[13px] sm:py-3">
    <div className="flex items-center justify-between">
      <StopLabel size="phone" time="03 · 1:00 PM · NOW" name="Kopi Break" />
      <StopBadge size="phone" state="near">
        Nearby
      </StopBadge>
    </div>
    <div className="flex items-center justify-between font-mono text-[7.5px] tracking-[0.05em] text-muted-foreground sm:text-[8.5px]">
      <span>3.1478° N, 101.6953° E</span>
      <span>12m away</span>
    </div>
    <div className="w-full rounded-[9px] bg-primary px-2.5 py-[7px] text-center font-mono text-[8.5px] font-medium uppercase tracking-[0.1em] text-white shadow-[0_6px_16px_-6px_hsl(var(--primary)/0.55)] sm:px-3 sm:py-[9px] sm:text-[9.5px]">
      Check in with GPS →
    </div>
  </div>
);

const PhoneMock = () => (
  <div className="relative z-[5] h-[536px] w-[266px] rounded-[36px] bg-launch-phone p-2 shadow-[0_34px_70px_-22px_hsl(var(--foreground)/0.34),0_10px_24px_-12px_hsl(var(--primary)/0.22),inset_0_0_0_1.5px_theme(colors.white/16%)] sm:h-[642px] sm:w-[318px] sm:rounded-[44px] sm:p-2.5">
    <div className="flex h-full w-full flex-col overflow-hidden rounded-[29px] bg-[linear-gradient(180deg,theme(colors.launch.wash.deep)_0%,hsl(var(--background))_32%)] sm:rounded-[35px]">
      <div className="mx-auto mt-2 h-[18px] w-[68px] shrink-0 rounded-full bg-launch-phone-notch sm:mt-2.5 sm:h-[22px] sm:w-[84px]" />
      <div className="flex items-center justify-between border-b border-border/85 px-3.5 py-2 sm:px-5 sm:pb-2.5 sm:pt-3.5">
        <div className="whitespace-nowrap font-serif text-[15px] font-semibold tracking-[-0.02em] text-foreground sm:text-[18px]">
          Your Special Day<span className="text-rose">.</span>
        </div>
        <StampCount className="px-[7px] py-[3px] text-[8px] sm:px-[9px] sm:py-1 sm:text-[9.5px]">4 / 6 Stamps</StampCount>
      </div>
      <div className="flex flex-1 flex-col px-3.5 pb-2.5 pt-3 sm:px-[18px] sm:pb-3.5 sm:pt-4">
        <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-primary before:inline-block before:h-px before:w-3.5 before:bg-primary">
          Today's Issue · Nº 01
        </div>
        <div className="mt-1.5 font-serif text-[21px] font-medium leading-[1.05] tracking-[-0.02em] text-foreground sm:text-[26px]">
          Our day <em className="italic text-rose">together</em>.
        </div>
        <StampProgress className="mt-3" />
        <div className="mt-2.5 flex flex-col gap-[7px] sm:mt-3.5 sm:gap-[9px]">
          <StopCard size="phone" time="01 · 9:00 AM" name="Breakfast Quest" className={STOP_SHADOW} />
          <StopCard size="phone" time="02 · 11:00 AM" name="Flower Gathering" className={STOP_SHADOW} />
          <CurrentStop />
          <StopCard size="phone" time="04 · 6:30 PM" name="Golden Hour" state="locked" />
        </div>
      </div>
      <div className="mt-auto flex justify-between border-t border-border bg-white/90 px-3.5 py-2 font-mono text-[7.5px] uppercase tracking-[0.09em] text-muted-foreground sm:px-[18px] sm:pb-3.5 sm:pt-2.5 sm:text-[8.5px]">
        {TABS.map((tab, i) => (
          <span key={tab} className={i === 0 ? "font-medium text-primary" : undefined}>
            {tab}
          </span>
        ))}
      </div>
    </div>
  </div>
);

export default PhoneMock;
