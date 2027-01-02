import { PinnedCafe } from "./CafeCard";
import CouponTicket, { StubWords } from "./CouponTicket";
import Dots from "./Dots";
import FilmPrint from "./FilmPrint";
import { RubberStampSvg } from "./KeepsakeArt";
import PhoneMock from "./PhoneMock";

/** The phone, with a film print, a stamp, a coupon and a café pinned around it. */
const KeepsakeWall = () => (
  <>
    <div
      aria-hidden="true"
      className="pointer-events-none absolute left-1/2 top-1/2 h-[310px] w-[310px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-primary/20 lg:h-[500px] lg:w-[500px]"
    />
    <Dots className="left-1 top-2 h-12 w-16 text-rose/[0.22] lg:left-9 lg:top-7 lg:h-[66px] lg:w-[88px]" />
    <Dots radius={1.6} className="bottom-6 right-1 h-14 w-[72px] text-primary/[0.24] lg:bottom-[124px] lg:right-[18px] lg:h-24 lg:w-[124px]" />

    <PhoneMock />

    <FilmPrint
      look="pinned"
      drinks
      note="coffee dates are our thing"
      meta="Frame 03 · 35mm Film"
      className="landing-keepsake absolute left-2 top-0 z-[12] -rotate-[4deg] sm:left-0 sm:top-12 sm:-rotate-[5.5deg] lg:-left-2"
    />

    <div className="landing-keepsake absolute right-2 top-11 z-[14] hidden h-[134px] w-[134px] rotate-[9deg] items-center justify-center rounded-full bg-launch-paper/[0.86] shadow-[0_12px_26px_-14px_hsl(var(--rose)/0.36)] backdrop-blur-sm sm:flex">
      <RubberStampSvg />
    </div>

    <CouponTicket
      look="pinned"
      status="Coupon · Unlocked"
      title="Spontaneous Gelato"
      note="Opened at 4 stamps · Tap to redeem"
      stub={<StubWords className="text-[7px] font-medium sm:text-[8px]">Admit Two · #04</StubWords>}
      className="landing-keepsake absolute bottom-1.5 left-2 z-[13] w-[214px] -rotate-[1.5deg] shadow-[0_2px_4px_theme(colors.launch.plum/8%),0_20px_38px_-18px_theme(colors.launch.plum/32%)] sm:bottom-4 sm:left-0 sm:w-[236px] sm:-rotate-[2.5deg] lg:-left-8 lg:bottom-2"
    />

    <PinnedCafe
      rank="Nº 01 · Coffee"
      name="Kopi & Kin"
      place="Bangsar · Iced Oat Latte"
      rating="4.9"
      className="landing-keepsake absolute bottom-[54px] right-0 z-[12] hidden rotate-[2.2deg] shadow-[0_2px_4px_theme(colors.launch.plum/8%),0_18px_34px_-16px_hsl(var(--primary)/0.34)] sm:block lg:-right-1"
    />
  </>
);

export default KeepsakeWall;
