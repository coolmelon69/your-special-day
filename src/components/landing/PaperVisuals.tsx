import { Pill } from "@/components/editorial";
import { cn } from "@/lib/utils";
import Dots from "./Dots";
import { RouteSvg } from "./KeepsakeArt";
import { ROSE_TAG, STAGE_DOTS } from "./styles";

const CAPTION = "font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground";
const PAGE = "relative z-[2] rounded-2xl border border-launch-ticket bg-launch-paper p-4 sm:px-6 sm:py-[22px]";

export const DiaryVisual = () => (
  <>
    <Dots gap={10} className={STAGE_DOTS} />
    <div className={cn(PAGE, "shadow-[0_16px_32px_-18px_theme(colors.launch.plum/28%)]")}>
      <div className="flex items-start justify-between gap-3 border-b border-border pb-3.5">
        <div>
          <div className={CAPTION}>Postcard · Entry Nº 04</div>
          <div className="mt-[3px] font-serif text-[20px] font-semibold">From Table 07 at Kopi & Kin</div>
        </div>
        <div className="flex h-14 w-12 shrink-0 flex-col items-center justify-center rounded border-[1.5px] border-dashed border-rose bg-rose-light font-mono text-[8px] text-launch-rose">
          <span>AIR</span>
          <span>MAIL</span>
          <span>♥</span>
        </div>
      </div>
      <p className="mt-4 font-serif text-[19px] italic leading-[1.38] text-foreground sm:text-[22px]">
        "Still thinking about that iced oat latte and how fast you found the hidden gelato voucher. Can't wait for golden hour."
      </p>
      <div className="mt-3 font-script text-[20px] text-primary">Yours, today and always</div>
      <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
        <Pill variant="rose" className={ROSE_TAG}>
          New Entry
        </Pill>
        <span className="font-mono text-[9.5px] text-muted-foreground">SYNCED 2M AGO</span>
      </div>
    </div>
  </>
);

const RECEIPT = [
  ["STOPS VERIFIED", "06 / 06"],
  ["35MM FRAMES DEVELOPED", "14 SHOTS"],
  ["COUPONS REDEEMED", "03 GIFTS"],
  ["DISTANCE COVERED", "6.4 KM"],
];

export const WrappedVisual = () => (
  <div className={cn(PAGE, "shadow-[0_16px_30px_-16px_hsl(var(--primary)/0.25)]")}>
    <div className="flex items-center justify-between border-b border-dashed border-launch-line pb-3.5">
      <div>
        <div className={CAPTION}>Issue Receipt · 8 Chapters</div>
        <div className="mt-0.5 font-serif text-[24px] font-semibold">
          Your Day, <em className="italic text-rose">Wrapped</em>
        </div>
      </div>
      <Pill variant="accent">~1 MIN</Pill>
    </div>
    <div className="mt-3.5 flex flex-col gap-[9px] font-mono text-[11.5px] text-launch-ink">
      {RECEIPT.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between">
          <span>{label}</span>
          <span className="font-medium text-foreground">{value}</span>
        </div>
      ))}
    </div>
    <div className="mt-4 flex items-center justify-between gap-3 border-t border-dashed border-launch-line pt-3.5">
      <RouteSvg />
      <span className="font-mono text-[9.5px] text-primary">REPLAY STORY →</span>
    </div>
  </div>
);
