import { Pill } from "@/components/editorial";
import { CafeRow } from "./CafeCard";
import CouponTicket from "./CouponTicket";
import Dots from "./Dots";
import FilmPrint from "./FilmPrint";
import { QrMark, RubberStampSvg } from "./KeepsakeArt";
import { StampCount, StampProgress } from "./StampProgress";
import StopCard, { StopBadge } from "./StopCard";
import { ROSE_TAG, STAGE_DOTS } from "./styles";

export const ItineraryVisual = () => (
  <>
    <Dots gap={10} className={STAGE_DOTS} />
    <div className="relative z-[2] flex flex-col gap-2.5">
      <div className="mb-1 flex items-center justify-between">
        <StampCount>4 / 6 Stamps Collected</StampCount>
        <span className="font-mono text-[10px] text-muted-foreground">LIVE ROUTE</span>
      </div>
      <StampProgress className="mb-1.5" />
      <StopCard size="feature" time="01 · 9:00 AM" name="Breakfast Quest" />
      <StopCard
        size="feature"
        time="03 · 1:00 PM · 3.1478° N, 101.6953° E"
        name="Kopi Break"
        badge={
          <StopBadge size="feature" state="near">
            12m Away
          </StopBadge>
        }
        className="border-primary/45 bg-white shadow-[0_8px_20px_-12px_hsl(var(--primary)/0.35)]"
      />
      <StopCard size="feature" time="04 · 6:30 PM" name="Golden Hour Overlook" state="locked" />
    </div>
    <div className="absolute -right-1.5 -top-3 hidden h-[88px] w-[88px] rotate-[10deg] rounded-full bg-launch-paper/[0.92] shadow-[0_8px_18px_-10px_hsl(var(--rose)/0.4)] sm:block">
      <RubberStampSvg size={88} />
    </div>
  </>
);

export const MemoryBookVisual = () => (
  <div className="relative z-[2] flex items-center justify-center gap-2.5 px-1 py-1.5 sm:gap-[18px] sm:py-3.5">
    <FilmPrint look="album" light="warm" drinks note="coffee dates are our thing" meta="Frame 03 · 35mm" className="-rotate-[3.5deg]" />
    <FilmPrint look="album" light="dusk" note="golden hour walk home" meta="Frame 06 · 35mm" className="translate-y-2.5 rotate-[2.8deg]" />
  </div>
);

export const CouponsVisual = () => (
  <div className="relative z-[2] flex flex-col gap-3.5">
    <CouponTicket
      look="open"
      status="Unlocked · 4 / 4 Stamps"
      title="One Spontaneous Gelato Stop"
      note="Show this to your partner to redeem it."
      stub={
        <>
          <QrMark />
          <span className="font-mono text-[8px] tracking-[0.1em] text-primary">ADMIT TWO</span>
        </>
      }
    />
    <CouponTicket
      look="locked"
      status="Locked · 2 Stamps to Go"
      title="Dinner Out, You Choose"
      note="Opens at 6 stamps"
      stub={<span className="font-mono text-[9px] text-muted-foreground">LOCKED</span>}
    />
  </div>
);

export const CafesVisual = () => (
  <div className="relative z-[2] flex flex-col gap-2.5">
    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
      <Pill variant="accent">Coffee · Matcha · Supper</Pill>
      <Pill variant="rose" className={ROSE_TAG}>
        Café Hopper · 12
      </Pill>
    </div>
    <CafeRow
      rank="Nº 01 · Coffee"
      name="Kopi & Kin"
      place="Bangsar · Iced Oat Latte"
      rating="4.9"
      className="border-primary/35 bg-white shadow-[0_8px_20px_-14px_hsl(var(--primary)/0.3)]"
    />
    <CafeRow rank="Nº 02 · Matcha" name="Uji House" place="TTDI · Ceremonial Whisk" rating="4.8" />
    <CafeRow rank="Nº 03 · Supper" name="Late Night Bao" place="Chinatown · Steamed Pork Belly" rating="4.7" />
  </div>
);
