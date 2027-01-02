import { Pill } from "@/components/editorial";
import { cn } from "@/lib/utils";
import CouponTicket, { StubWords } from "./CouponTicket";
import FilmPrint from "./FilmPrint";
import { MiniRouteSvg, MiniStampSvg } from "./KeepsakeArt";
import StopCard from "./StopCard";
import { ROSE_TAG } from "./styles";

const SMALL_PRINT = "font-mono text-[9px] text-muted-foreground";

export const PlanVisual = () => (
  <>
    <StopCard size="step" time="Stop 01 · 9:00 AM" name="Breakfast Quest" badge={<Pill variant="tag">GPS Set</Pill>} className="mb-2" />
    <StopCard size="step" time="Stop 02 · 1:00 PM" name="Kopi Break" badge={<Pill variant="tag">GPS Set</Pill>} />
    <div className="mt-2.5 flex items-center justify-between">
      <Pill variant="rose" className={ROSE_TAG}>
        Coupon opens at 4 stamps
      </Pill>
      <span className={SMALL_PRINT}>CUSTOMISE</span>
    </div>
  </>
);

const Initial = ({ children, className }: { children: string; className: string }) => (
  <div className={cn("flex h-12 w-12 items-center justify-center rounded-full border-[1.5px] font-serif text-[22px] font-semibold", className)}>
    {children}
  </div>
);

const Thread = () => <span className="h-0 w-7 border-t-[1.5px] border-dashed border-rose/55" />;

export const PairVisual = () => (
  <div className="flex flex-col items-center gap-3.5 py-1.5">
    <div className="flex items-center gap-3.5">
      <Initial className="border-launch-line bg-primary-light text-primary">A</Initial>
      <div className="flex items-center gap-1.5 font-mono text-[11px] text-rose">
        <Thread />
        <span>♥</span>
        <Thread />
      </div>
      <Initial className="border-rose/35 bg-rose-light text-launch-rose">S</Initial>
    </div>
    <Pill variant="accent">Live Sync · Private to Two</Pill>
  </div>
);

export const CheckInVisual = () => (
  <div className="flex items-center justify-between gap-2.5 sm:gap-3.5">
    <FilmPrint look="step" light="warm" note="frame 03 · kopi break" className="shrink-0 -rotate-[2.5deg]" />
    <div className="flex flex-1 flex-col items-center gap-1.5">
      <MiniStampSvg />
      <span className={SMALL_PRINT}>12M FROM PIN</span>
    </div>
  </div>
);

export const RedeemVisual = () => (
  <CouponTicket
    look="step"
    status="QR Redeem · Unlocked"
    title="Spontaneous Gelato"
    note="Tear the stub or scan the QR"
    stub={<StubWords className="text-[7.5px]">ADMIT TWO</StubWords>}
  />
);

/** One chapter of the recap, as a small card. */
const Chapter = ({ no, name, children, className }: { no: string; name: string; children: React.ReactNode; className: string }) => (
  <div
    className={cn(
      "flex h-[102px] w-[84px] flex-col justify-between rounded-xl border border-launch-line bg-gradient-to-b from-white to-launch-wash p-2 text-primary shadow-[0_10px_20px_-12px_theme(colors.launch.plum/25%)] sm:h-[112px] sm:w-[92px] sm:px-[9px] sm:py-2.5",
      className
    )}
  >
    <span className="font-mono text-[7.5px] uppercase tracking-[0.09em]">{no}</span>
    {children}
    <span className="font-serif text-[14px] font-semibold leading-[1.1] text-foreground">{name}</span>
  </div>
);

export const RecapVisual = () => (
  <>
    <div className="flex items-center justify-center gap-2.5 pb-2 pt-1">
      <Chapter no="02 · Route" name="Route Map" className="translate-y-1 -rotate-[5deg]">
        <MiniRouteSvg />
      </Chapter>
      <Chapter no="06 · Receipt" name="Day Receipt" className="z-[2] -translate-y-1 border-primary/45 to-launch-wash-rose text-launch-rose">
        <div className="font-mono text-[7px] leading-[1.5] text-muted-foreground">
          STOPS .. 06
          <br />
          FILM ... 14
          <br />
          GIFTS .. 03
        </div>
      </Chapter>
      <Chapter no="08 · Final" name="Share Card" className="translate-y-1 rotate-[5deg]">
        <div className="h-[26px] rounded-md bg-gradient-to-br from-launch-wash-deepest to-rose-light" />
      </Chapter>
    </div>
    <div className="mt-1.5 text-center">
      <Pill variant="accent">8 Chapters · ~1 Min</Pill>
    </div>
  </>
);
