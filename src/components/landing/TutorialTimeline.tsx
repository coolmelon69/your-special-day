import { motion, useReducedMotion } from "framer-motion";
import { Eyebrow, Pill } from "@/components/editorial";
import DisplayHeading from "@/components/editorial/DisplayHeading";
import { MiniStampSvg } from "./KeepsakeArt";
import Reveal from "./Reveal";
import { EDITORIAL_EASE } from "./links";

const STEPS = [
  {
    num: "01",
    kicker: "Step 01 · Plan",
    title: "Set up the date plan & surprise coupons",
    copy: "Add your stops, times, and locations in the admin panel, then tuck surprise gift coupons and mystery rewards behind stamp milestones.",
    visual: (
      <>
        <div className="mb-2 flex items-center justify-between rounded-[10px] border border-border bg-background px-[11px] py-2">
          <div className="flex flex-col gap-px">
            <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">Stop 01 · 9:00 AM</span>
            <span className="font-serif text-[17px] font-semibold text-foreground">Breakfast Quest</span>
          </div>
          <Pill variant="tag">GPS Set</Pill>
        </div>
        <div className="flex items-center justify-between rounded-[10px] border border-border bg-background px-[11px] py-2">
          <div className="flex flex-col gap-px">
            <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">Stop 02 · 1:00 PM</span>
            <span className="font-serif text-[17px] font-semibold text-foreground">Kopi Break</span>
          </div>
          <Pill variant="tag">GPS Set</Pill>
        </div>
        <div className="mt-2.5 flex items-center justify-between">
          <Pill variant="rose" className="bg-rose-light text-[#b4467d]">
            Hide coupon at 4 stamps
          </Pill>
          <span className="font-mono text-[9px] text-muted-foreground">ADMIN</span>
        </div>
      </>
    ),
  },
  {
    num: "02",
    kicker: "Step 02 · Pair",
    title: "Link your partner",
    copy: "Share your private link so your partner unlocks their personal issue. Once paired, every stamp, photo, and diary note syncs live between both phones.",
    visual: (
      <div className="flex flex-col items-center gap-3.5 py-1.5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border-[1.5px] border-[#d9d0e4] bg-primary-light font-serif text-[22px] font-semibold text-primary">
            A
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[11px] text-rose">
            <span className="h-0 w-7 border-t-[1.5px] border-dashed border-rose/55" />
            <span>♥</span>
            <span className="h-0 w-7 border-t-[1.5px] border-dashed border-rose/55" />
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-full border-[1.5px] border-rose/35 bg-rose-light font-serif text-[22px] font-semibold text-[#b4467d]">
            S
          </div>
        </div>
        <Pill variant="accent">Live Sync · Private to Two</Pill>
      </div>
    ),
  },
  {
    num: "03",
    kicker: "Step 03 · Explore",
    title: "Check in at each stop for stamps & 35mm photos",
    copy: "Arrive at a checkpoint, tap to verify your location with GPS, collect the rubber stamp, and snap a 35mm film frame with the date burned right in.",
    visual: (
      <div className="flex items-center justify-between gap-2.5 sm:gap-3.5">
        <div className="w-[126px] shrink-0 -rotate-[2.5deg] rounded-[3px] border border-[#d9d0e4] bg-[#fdfcfa] p-1.5 pb-[9px] shadow-[0_8px_18px_-10px_rgba(54,38,80,0.3)] sm:w-[152px]">
          <div className="relative h-[82px] overflow-hidden rounded-[2px] bg-[linear-gradient(135deg,#624070_0%,#c06e85_52%,#f1be93_100%)]">
            <div className="absolute bottom-1.5 right-[7px] font-mono text-[9px] font-medium tracking-[0.06em] text-[#f37c20] [text-shadow:0_0_6px_rgba(243,124,32,0.85)]">
              '26 08 01
            </div>
          </div>
          <div className="mt-1.5 font-hand text-[10px] text-[#362650]">frame 03 · kopi break</div>
        </div>
        <div className="flex flex-1 flex-col items-center gap-1.5">
          <MiniStampSvg />
          <span className="font-mono text-[9px] text-muted-foreground">12M FROM PIN</span>
        </div>
      </div>
    ),
  },
  {
    num: "04",
    kicker: "Step 04 · Unlock",
    title: "Redeem surprise coupons & mystery gifts",
    copy: "As your stamps add up, locked vouchers open up. Tear a perforated coupon stub or scan a QR code together to claim treats and reveal mystery gifts.",
    visual: (
      <div className="relative grid grid-cols-[1fr_48px] rounded-xl border border-[#e3d9ea] bg-[#fdfcfa]">
        <div className="relative border-r-[1.5px] border-dashed border-[#dfd4e8] px-3.5 py-3">
          <div className="font-mono text-[8px] font-medium uppercase tracking-[0.1em] text-rose">QR Redeem · Unlocked</div>
          <div className="mt-1 font-serif text-[18px] font-semibold leading-[1.08] text-foreground">Spontaneous Gelato</div>
          <div className="mt-[5px] text-[10px] text-muted-foreground">Tap stub or scan QR to claim</div>
        </div>
        <div className="flex items-center justify-center rounded-r-[11px] bg-[linear-gradient(180deg,#faf5fd_0%,#fdf8fb_100%)] font-mono text-[7.5px] uppercase tracking-[0.14em] text-primary [writing-mode:vertical-rl] rotate-180">
          ADMIT TWO
        </div>
      </div>
    ),
  },
  {
    num: "05",
    kicker: "Step 05 · Relive",
    title: "Relive the entire day in Wrapped",
    copy: "When the day winds down, play your 8-chapter Wrapped recap — complete with your route map, timestamps, contact sheet, and a printed receipt of the day.",
    visual: (
      <>
        <div className="flex items-center justify-center gap-2.5 pb-2 pt-1">
          <div className="flex h-[102px] w-[84px] -rotate-[5deg] translate-y-1 flex-col justify-between rounded-xl border border-[#d9d0e4] bg-[linear-gradient(180deg,#ffffff_0%,#f5effa_100%)] p-2 shadow-[0_10px_20px_-12px_rgba(54,38,80,0.25)] sm:h-[112px] sm:w-[92px] sm:px-[9px] sm:py-2.5">
            <span className="font-mono text-[7.5px] uppercase tracking-[0.09em] text-primary">02 · Route</span>
            <svg viewBox="0 0 64 40" width="64" height="40" aria-hidden="true">
              <path d="M6 32 Q22 8 36 22 T58 8" fill="none" stroke="#9053c6" strokeWidth="2" strokeLinecap="round" />
              <circle cx="6" cy="32" r="3" fill="#d8649e" />
              <circle cx="58" cy="8" r="3" fill="#9053c6" />
            </svg>
            <span className="font-serif text-[14px] font-semibold leading-[1.1] text-foreground">Route Map</span>
          </div>
          <div className="z-[2] flex h-[102px] w-[84px] -translate-y-1 flex-col justify-between rounded-xl border border-primary/45 bg-[linear-gradient(180deg,#ffffff_0%,#f8eef6_100%)] p-2 shadow-[0_10px_20px_-12px_rgba(54,38,80,0.25)] sm:h-[112px] sm:w-[92px] sm:px-[9px] sm:py-2.5">
            <span className="font-mono text-[7.5px] uppercase tracking-[0.09em] text-[#b4467d]">06 · Receipt</span>
            <div className="font-mono text-[7px] leading-[1.5] text-muted-foreground">
              STOPS .. 06
              <br />
              FILM ... 14
              <br />
              GIFTS .. 03
            </div>
            <span className="font-serif text-[14px] font-semibold leading-[1.1] text-foreground">Day Receipt</span>
          </div>
          <div className="flex h-[102px] w-[84px] rotate-[5deg] translate-y-1 flex-col justify-between rounded-xl border border-[#d9d0e4] bg-[linear-gradient(180deg,#ffffff_0%,#f5effa_100%)] p-2 shadow-[0_10px_20px_-12px_rgba(54,38,80,0.25)] sm:h-[112px] sm:w-[92px] sm:px-[9px] sm:py-2.5">
            <span className="font-mono text-[7.5px] uppercase tracking-[0.09em] text-primary">08 · Final</span>
            <div className="h-[26px] rounded-md bg-[linear-gradient(135deg,#ede6f4,#f7deeb)]" />
            <span className="font-serif text-[14px] font-semibold leading-[1.1] text-foreground">Share Card</span>
          </div>
        </div>
        <div className="mt-1.5 text-center">
          <Pill variant="accent">8 Chapters · ~1 Min</Pill>
        </div>
      </>
    ),
  },
] as const;

const TutorialTimeline = () => {
  const reduceMotion = useReducedMotion();

  return (
    <section id="how-it-works" className="bg-background py-[68px] md:py-[108px]" aria-labelledby="tutorial-heading">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-6 lg:px-12">
        <Reveal className="max-w-[680px]">
          <Eyebrow no="5 Steps">How to Use It</Eyebrow>
          <DisplayHeading
            as="h2"
            id="tutorial-heading"
            className="mt-[18px] font-medium leading-[1.05] tracking-[-0.025em] text-[34px] lg:text-5xl"
          >
            From first plan to final <em>Wrapped</em>, here's how it works
            <span className="dot-accent">.</span>
          </DisplayHeading>
          <p className="mt-4 text-[15px] leading-[1.65] text-[#5b5266] md:text-[16.5px]">
            One person sets the stage behind the scenes, then both of you experience the day together — live on your phones.
          </p>
        </Reveal>

        <div className="relative mt-9 border-t-0 pl-7 md:mt-14 md:border-t md:border-border md:pl-0">
          <div
            aria-hidden="true"
            className="absolute bottom-[18px] left-[9px] top-3 w-0.5 bg-[linear-gradient(180deg,hsl(var(--primary))_0%,rgba(144,83,198,0.25)_100%)] md:hidden"
          />
          {STEPS.map((step) => (
            <motion.article
              key={step.num}
              className="relative flex flex-col items-stretch gap-3.5 pb-8 last:pb-0 md:grid md:grid-cols-[64px_1fr] md:items-center md:gap-5 md:border-b md:border-border md:py-[34px] lg:grid-cols-[88px_1fr_390px] lg:gap-9"
              initial={reduceMotion ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.6, ease: EDITORIAL_EASE }}
            >
              <div className="flex flex-row items-center gap-2.5 md:flex-col md:items-start">
                <span
                  aria-hidden="true"
                  className="absolute -left-7 top-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-primary bg-background md:hidden"
                >
                  <span className="h-[7px] w-[7px] rounded-full bg-primary" />
                </span>
                <motion.span
                  className="font-serif text-[28px] font-medium leading-none tracking-[-0.03em] text-primary lg:text-[56px] lg:leading-[0.9]"
                  initial={reduceMotion ? false : { color: "#cbb8dc" }}
                  whileInView={{ color: "#9053c6" }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.6, ease: EDITORIAL_EASE }}
                >
                  {step.num}
                </motion.span>
              </div>
              <div>
                <div className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-primary">{step.kicker}</div>
                <h3 className="mt-1 font-serif text-[24px] font-medium leading-[1.12] tracking-[-0.02em] text-foreground md:mt-2 lg:text-[30px]">
                  {step.title}
                </h3>
                <p className="mt-1.5 max-w-[480px] text-[14.5px] leading-[1.65] text-muted-foreground md:mt-2.5 md:text-[15px]">{step.copy}</p>
              </div>
              <div className="rounded-2xl border border-border bg-card p-[15px] shadow-lavender md:col-span-2 md:rounded-[18px] md:p-[18px] md:px-5 lg:col-span-1" aria-hidden="true">
                {step.visual}
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
};

export default TutorialTimeline;
