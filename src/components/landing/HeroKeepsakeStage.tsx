import { motion, useReducedMotion } from "framer-motion";
import { Eyebrow } from "@/components/editorial";
import DisplayHeading from "@/components/editorial/DisplayHeading";
import { FilmPhotoSvg, RubberStampSvg, Tape } from "./KeepsakeArt";
import PrimaryCta from "./PrimaryCta";
import { EDITORIAL_EASE, LIVE_APP_URL, SECONDARY_CTA } from "./links";

interface HeroKeepsakeStageProps {
  appUrl?: string;
  onHowItWorks: () => void;
}

const PhoneMock = () => (
  <div className="relative z-[5] h-[536px] w-[266px] rounded-[36px] bg-[#231e29] p-2 shadow-[0_34px_70px_-22px_rgba(38,33,44,0.34),0_10px_24px_-12px_rgba(144,83,198,0.22),inset_0_0_0_1.5px_rgba(255,255,255,0.16)] sm:h-[642px] sm:w-[318px] sm:rounded-[44px] sm:p-2.5">
    <div className="flex h-full w-full flex-col overflow-hidden rounded-[29px] bg-[linear-gradient(180deg,#f2ecf8_0%,#f7f5fa_32%,#f7f5fa_100%)] sm:rounded-[35px]">
      <div className="mx-auto mt-2 h-[18px] w-[68px] shrink-0 rounded-full bg-[#1b1720] sm:mt-2.5 sm:h-[22px] sm:w-[84px]" />
      <div className="flex items-center justify-between border-b border-[rgba(232,227,237,0.85)] px-3.5 py-2 sm:px-5 sm:pb-2.5 sm:pt-3.5">
        <div className="font-serif text-[18px] font-semibold tracking-[-0.02em] text-foreground sm:text-[21px]">
          Hehe<span className="text-rose">.</span>
        </div>
        <div className="rounded-full border border-[#dfd1ee] bg-[#efe7f7] px-[7px] py-[3px] font-mono text-[8px] font-medium uppercase tracking-[0.08em] text-primary sm:px-[9px] sm:py-1 sm:text-[9.5px]">
          4 / 6 Stamps
        </div>
      </div>
      <div className="flex flex-1 flex-col px-3.5 pb-2.5 pt-3 sm:px-[18px] sm:pb-3.5 sm:pt-4">
        <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-primary before:inline-block before:h-px before:w-3.5 before:bg-primary">
          Today's Issue · Nº 01
        </div>
        <div className="mt-1.5 font-serif text-[21px] font-medium leading-[1.05] tracking-[-0.02em] text-foreground sm:text-[26px]">
          Happy birthday, <em className="italic text-rose">love</em>.
        </div>
        <div className="mt-3 flex gap-[5px]">
          {["done", "done", "done", "now", "", ""].map((state, i) => (
            <div
              key={i}
              className={`h-1 flex-1 rounded-full ${state === "done" ? "bg-primary" : state === "now" ? "bg-rose" : "bg-[#e5deee]"}`}
            />
          ))}
        </div>
        <div className="mt-2.5 flex flex-col gap-[7px] sm:mt-3.5 sm:gap-[9px]">
          <div className="flex items-center justify-between rounded-[11px] border border-border bg-white px-2.5 py-2 shadow-[0_2px_8px_-6px_rgba(38,33,44,0.14)] sm:rounded-[13px] sm:px-3 sm:py-2.5">
            <div>
              <div className="font-mono text-[7.5px] uppercase tracking-[0.08em] text-muted-foreground sm:text-[8.5px]">01 · 9:00 AM</div>
              <div className="mt-0.5 font-serif text-[14.5px] font-semibold leading-[1.15] text-foreground sm:text-[17px]">Breakfast Quest</div>
            </div>
            <div className="rounded-full bg-rose-light px-2 py-1 font-mono text-[7.5px] font-medium uppercase tracking-[0.08em] text-[#b4467d] sm:text-[8.5px]">
              Stamped ✓
            </div>
          </div>
          <div className="flex items-center justify-between rounded-[11px] border border-border bg-white px-2.5 py-2 shadow-[0_2px_8px_-6px_rgba(38,33,44,0.14)] sm:rounded-[13px] sm:px-3 sm:py-2.5">
            <div>
              <div className="font-mono text-[7.5px] uppercase tracking-[0.08em] text-muted-foreground sm:text-[8.5px]">02 · 11:00 AM</div>
              <div className="mt-0.5 font-serif text-[14.5px] font-semibold leading-[1.15] text-foreground sm:text-[17px]">Flower Gathering</div>
            </div>
            <div className="rounded-full bg-rose-light px-2 py-1 font-mono text-[7.5px] font-medium uppercase tracking-[0.08em] text-[#b4467d] sm:text-[8.5px]">
              Stamped ✓
            </div>
          </div>
          <div className="flex flex-col gap-1.5 rounded-[11px] border-[1.5px] border-primary/45 bg-[linear-gradient(180deg,#ffffff_0%,#faf7fd_100%)] px-2.5 py-2.5 shadow-[0_10px_22px_-14px_rgba(144,83,198,0.35)] sm:gap-[9px] sm:rounded-[13px] sm:px-[13px] sm:py-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-mono text-[7.5px] uppercase tracking-[0.08em] text-muted-foreground sm:text-[8.5px]">03 · 1:00 PM · NOW</div>
                <div className="mt-0.5 font-serif text-[14.5px] font-semibold leading-[1.15] text-foreground sm:text-[17px]">Kopi Break</div>
              </div>
              <div className="rounded-full bg-[#efe7f7] px-2 py-1 font-mono text-[7.5px] font-medium uppercase tracking-[0.08em] text-primary sm:text-[8.5px]">
                Nearby
              </div>
            </div>
            <div className="flex items-center justify-between font-mono text-[7.5px] tracking-[0.05em] text-muted-foreground sm:text-[8.5px]">
              <span>3.1478° N, 101.6953° E</span>
              <span>12m away</span>
            </div>
            <div className="w-full rounded-[9px] bg-primary px-2.5 py-[7px] text-center font-mono text-[8.5px] font-medium uppercase tracking-[0.1em] text-white shadow-[0_6px_16px_-6px_rgba(144,83,198,0.55)] sm:px-3 sm:py-[9px] sm:text-[9.5px]">
              Check in with GPS →
            </div>
          </div>
          <div className="flex items-center justify-between rounded-[11px] border border-border bg-white px-2.5 py-2 opacity-65 sm:rounded-[13px] sm:px-3 sm:py-2.5">
            <div>
              <div className="font-mono text-[7.5px] uppercase tracking-[0.08em] text-muted-foreground sm:text-[8.5px]">04 · 6:30 PM</div>
              <div className="mt-0.5 font-serif text-[14.5px] font-semibold leading-[1.15] text-foreground sm:text-[17px]">Golden Hour</div>
            </div>
            <div className="font-mono text-[7.5px] uppercase tracking-[0.08em] text-muted-foreground sm:text-[8.5px]">Locked</div>
          </div>
        </div>
      </div>
      <div className="mt-auto flex justify-between border-t border-border bg-white/90 px-3.5 py-2 font-mono text-[7.5px] uppercase tracking-[0.09em] text-muted-foreground sm:px-[18px] sm:pb-3.5 sm:pt-2.5 sm:text-[8.5px]">
        <span className="font-medium text-primary">Stamps</span>
        <span>Coupons</span>
        <span>Diary</span>
        <span>Cafés</span>
      </div>
    </div>
  </div>
);

const HeroKeepsakeStage = ({ appUrl = LIVE_APP_URL, onHowItWorks }: HeroKeepsakeStageProps) => {
  const reduceMotion = useReducedMotion();
  const printIn = (delay: number) => ({
    initial: reduceMotion ? false : { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.7, delay, ease: EDITORIAL_EASE },
  });

  return (
    <section className="relative overflow-hidden bg-[radial-gradient(680px_520px_at_82%_28%,rgba(144,83,198,0.085),transparent_70%),radial-gradient(560px_460px_at_18%_82%,rgba(216,100,158,0.075),transparent_70%),linear-gradient(180deg,#ede6f4_0%,#f5f1f9_36%,#f7f5fa_100%)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(54,38,80,0.032)_0.5px,transparent_0.5px)] [background-size:6px_6px]"
      />
      <div className="relative z-10 mx-auto grid w-full max-w-[1320px] items-center gap-9 px-5 pb-12 pt-7 sm:gap-11 sm:px-6 sm:pb-[68px] sm:pt-11 lg:grid-cols-[0.96fr_1.04fr] lg:gap-12 lg:px-12">
        <div className="max-w-[520px]">
          <motion.div {...printIn(0)}>
            <Eyebrow no="Nº 01">Today's Issue</Eyebrow>
          </motion.div>
          <motion.div {...printIn(0.08)}>
            <DisplayHeading
              as="h1"
              className="mt-4 font-medium leading-[0.99] tracking-[-0.03em] text-[46px] sm:mt-[22px] lg:text-[74px] lg:leading-[0.96]"
            >
              Turn a date
              <br />
              day into a
              <br />
              <em>keepsake</em>
              <span className="dot-accent">.</span>
            </DisplayHeading>
          </motion.div>
          <motion.p
            {...printIn(0.16)}
            className="mt-4 max-w-[468px] text-[15.5px] leading-[1.65] text-[#5b5266] sm:mt-6 sm:text-[17px]"
          >
            Your Special Day is an interactive date-day companion for couples — pairing real-world GPS stamp check-ins, 35mm film memories, surprise gift coupons, a shared diary, and a Wrapped recap of your day together.
          </motion.p>
          <motion.div {...printIn(0.24)} className="mt-6 flex flex-col items-stretch gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5">
            <PrimaryCta href={appUrl} className="w-full sm:w-auto">
              Open the App <span aria-hidden="true">→</span>
            </PrimaryCta>
            <button type="button" onClick={onHowItWorks} className={`${SECONDARY_CTA} w-full sm:w-auto`}>
              How It Works
            </button>
          </motion.div>
          <motion.div
            {...printIn(0.32)}
            className="mt-8 grid grid-cols-1 gap-3 border-t border-border pt-[18px] sm:mt-11 sm:grid-cols-3 sm:gap-[18px] sm:pt-[22px]"
          >
            {[
              ["GPS Check-ins", "Verified on arrival"],
              ["35mm Memories", "Dated film frames"],
              ["Private to Two", "Synced live, no install"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-3 sm:block">
                <div className="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-primary">{k}</div>
                <div className="text-[12.5px] text-muted-foreground sm:mt-1 sm:text-[13px]">{v}</div>
              </div>
            ))}
          </motion.div>
        </div>

        <motion.div
          {...printIn(0.2)}
          className="relative flex h-auto w-full items-center justify-center overflow-visible py-12 sm:py-10 lg:h-[740px] lg:py-0"
          aria-label="Interactive keepsake preview of Your Special Day"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 h-[310px] w-[310px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-primary/20 lg:h-[500px] lg:w-[500px]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1 top-2 h-12 w-16 bg-[radial-gradient(rgba(216,100,158,0.22)_1.5px,transparent_1.5px)] [background-size:11px_11px] lg:left-9 lg:top-7 lg:h-[66px] lg:w-[88px]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-6 right-1 h-14 w-[72px] bg-[radial-gradient(rgba(144,83,198,0.24)_1.6px,transparent_1.6px)] [background-size:11px_11px] lg:bottom-[124px] lg:right-[18px] lg:h-24 lg:w-[124px]"
          />

          <PhoneMock />

          <div className="landing-keepsake absolute left-2 top-0 z-[12] w-[106px] -rotate-[4deg] rounded-[3px] border border-[rgba(226,219,233,0.8)] bg-[#fdfcfa] p-[5px] pb-2 shadow-[0_2px_3px_rgba(54,38,80,0.12),0_20px_36px_-16px_rgba(54,38,80,0.34)] sm:left-0 sm:top-12 sm:w-[170px] sm:-rotate-[5.5deg] sm:p-2 sm:pb-3 lg:-left-2">
            <Tape className="absolute left-1/2 top-[-7px] h-3 w-9 -translate-x-1/2 rotate-2 bg-[rgba(245,241,229,0.86)] shadow-[0_2px_4px_rgba(54,38,80,0.18)] sm:top-[-10px] sm:h-[18px] sm:w-[54px]" />
            <div className="relative h-[76px] w-full overflow-hidden rounded-[1.5px] sm:h-[124px]">
              <FilmPhotoSvg className="block h-full w-full" />
              <div className="absolute bottom-1 right-1 font-mono text-[7px] font-medium tracking-[0.06em] text-[#f37c20] [text-shadow:0_0_6px_rgba(243,124,32,0.85),0_0_2px_rgba(255,110,20,0.9)] sm:bottom-1.5 sm:right-[7px] sm:text-[9px]">
                '26 08 01
              </div>
            </div>
            <div className="mt-2 flex flex-col gap-0.5 px-0.5">
              <div className="font-hand text-[8.5px] leading-[1.25] text-[#362650] sm:text-[11px]">coffee dates are our thing</div>
              <div className="font-mono text-[6.5px] uppercase tracking-[0.1em] text-muted-foreground sm:text-[7.5px]">Frame 03 · 35mm Film</div>
            </div>
          </div>

          <div className="landing-keepsake absolute right-2 top-11 z-[14] hidden h-[134px] w-[134px] rotate-[9deg] items-center justify-center rounded-full bg-[rgba(253,250,252,0.86)] shadow-[0_12px_26px_-14px_rgba(216,100,158,0.36)] backdrop-blur-sm sm:flex">
            <RubberStampSvg />
          </div>

          <div className="landing-keepsake absolute bottom-1.5 left-2 z-[13] grid w-[214px] -rotate-[1.5deg] grid-cols-[1fr_42px] rounded-xl border border-[#e3d9ea] bg-[#fdfcfa] shadow-[0_2px_4px_rgba(54,38,80,0.08),0_20px_38px_-18px_rgba(54,38,80,0.32)] sm:bottom-4 sm:left-0 sm:w-[236px] sm:-rotate-[2.5deg] sm:grid-cols-[1fr_52px] lg:-left-8 lg:bottom-2">
            <div className="relative border-r-[1.5px] border-dashed border-[#dfd4e8] px-3 py-2.5 sm:px-[13px] sm:py-3 sm:pl-[15px]">
              <span className="absolute -right-[7px] -top-1.5 h-3 w-3 rounded-full bg-background shadow-[inset_0_0_0_1px_#e3d9ea]" />
              <span className="absolute -bottom-1.5 -right-[7px] h-3 w-3 rounded-full bg-background shadow-[inset_0_0_0_1px_#e3d9ea]" />
              <div className="font-mono text-[8px] font-medium uppercase tracking-[0.1em] text-rose">Mystery Gift · Unlocked</div>
              <div className="mt-1 font-serif text-[16px] font-semibold leading-[1.08] text-foreground sm:text-[19px]">Spontaneous Gelato</div>
              <div className="mt-[5px] text-[9px] text-muted-foreground sm:text-[10px]">Unlocked at 4 stamps · Tap to redeem</div>
            </div>
            <div className="flex items-center justify-center rounded-r-[11px] bg-[linear-gradient(180deg,#faf5fd_0%,#fdf8fb_100%)] px-1 py-2">
              <span className="font-mono text-[7px] font-medium uppercase tracking-[0.14em] text-primary [writing-mode:vertical-rl] rotate-180 sm:text-[8px]">
                Admit Two · #04
              </span>
            </div>
          </div>

          <div className="landing-keepsake absolute bottom-[54px] right-0 z-[12] hidden w-[192px] rotate-[2.2deg] rounded-[15px] border border-border bg-white px-[15px] py-[13px] shadow-[0_2px_4px_rgba(54,38,80,0.08),0_18px_34px_-16px_rgba(144,83,198,0.34)] sm:block lg:-right-1">
            <div className="flex items-center justify-between">
              <div className="font-mono text-[9px] font-medium uppercase tracking-[0.1em] text-primary">Nº 01 · Coffee</div>
              <div className="rounded-full bg-rose-light px-[7px] py-0.5 font-mono text-[9.5px] font-medium text-[#b4467d]">4.9 ★</div>
            </div>
            <div className="mt-[7px] font-serif text-[21px] font-semibold leading-[1.1] text-foreground">Kopi & Kin</div>
            <div className="mt-1 font-mono text-[9px] tracking-[0.05em] text-muted-foreground">Bangsar · Iced Oat Latte</div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

export default HeroKeepsakeStage;
