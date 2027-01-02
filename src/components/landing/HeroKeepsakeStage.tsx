import { motion, useReducedMotion } from "framer-motion";
import { Eyebrow } from "@/components/editorial";
import DisplayHeading from "@/components/editorial/DisplayHeading";
import { cn } from "@/lib/utils";
import Dots from "./Dots";
import KeepsakeWall from "./KeepsakeWall";
import PrimaryCta from "./PrimaryCta";
import { LIVE_APP_URL } from "./links";
import { EDITORIAL_EASE, SECONDARY_CTA } from "./styles";

const PROMISES = [
  ["GPS Check-ins", "Verified on arrival"],
  ["35mm Memories", "Dated film frames"],
  ["Private to Two", "Synced live, no install"],
];

interface HeroKeepsakeStageProps {
  appUrl?: string;
  onHowItWorks: () => void;
}

const HeroKeepsakeStage = ({ appUrl = LIVE_APP_URL, onHowItWorks }: HeroKeepsakeStageProps) => {
  const reduceMotion = useReducedMotion();
  const printIn = (delay: number) => ({
    initial: reduceMotion ? false : { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.7, delay, ease: EDITORIAL_EASE },
  });

  return (
    <section className="relative overflow-hidden bg-[radial-gradient(680px_520px_at_82%_28%,hsl(var(--primary)/0.085),transparent_70%),radial-gradient(560px_460px_at_18%_82%,hsl(var(--rose)/0.075),transparent_70%),linear-gradient(180deg,theme(colors.launch.wash.deepest)_0%,theme(colors.launch.wash.DEFAULT)_36%,hsl(var(--background))_100%)]">
      <Dots gap={6} radius={0.5} className="inset-0 text-launch-plum/[0.032]" />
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
            className="mt-4 max-w-[468px] text-[15.5px] leading-[1.65] text-launch-ink sm:mt-6 sm:text-[17px]"
          >
            Plan the stops with your partner, check in with GPS at each one, take 35mm-style photos, hide gift coupons, write in a shared diary, and replay the day in Wrapped.
          </motion.p>
          <motion.div {...printIn(0.24)} className="mt-6 flex flex-col items-stretch gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5">
            <PrimaryCta href={appUrl} className="w-full sm:w-auto">
              Open the App <span aria-hidden="true">→</span>
            </PrimaryCta>
            <button type="button" onClick={onHowItWorks} className={cn(SECONDARY_CTA, "w-full sm:w-auto")}>
              How It Works
            </button>
          </motion.div>
          <motion.div
            {...printIn(0.32)}
            className="mt-8 grid grid-cols-1 gap-3 border-t border-border pt-[18px] sm:mt-11 sm:grid-cols-3 sm:gap-[18px] sm:pt-[22px]"
          >
            {PROMISES.map(([name, detail]) => (
              <div key={name} className="flex items-baseline justify-between gap-3 sm:block">
                <div className="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-primary">{name}</div>
                <div className="text-[12.5px] text-muted-foreground sm:mt-1 sm:text-[13px]">{detail}</div>
              </div>
            ))}
          </motion.div>
        </div>

        <motion.div
          {...printIn(0.2)}
          className="relative flex h-auto w-full items-center justify-center overflow-visible py-12 sm:py-10 lg:h-[740px] lg:py-0"
          aria-label="Preview of a date day in Your Special Day"
        >
          <KeepsakeWall />
        </motion.div>
      </div>
    </section>
  );
};

export default HeroKeepsakeStage;
