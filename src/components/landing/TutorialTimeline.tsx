import { motion, useReducedMotion } from "framer-motion";
import SectionIntro from "./SectionIntro";
import { CheckInVisual, PairVisual, PlanVisual, RecapVisual, RedeemVisual } from "./StepVisuals";
import { CONTAINER, EDITORIAL_EASE } from "./styles";

const STEPS = [
  {
    num: "01",
    kicker: "Step 01 · Plan",
    title: "Set up the date plan & surprise coupons",
    copy: "Add your stops, times, and places on the Customise page. Then add gift coupons, and choose how many stamps each one takes to open.",
    visual: <PlanVisual />,
  },
  {
    num: "02",
    kicker: "Step 02 · Pair",
    title: "Link your partner",
    copy: "Send your partner your invite link or code, so they can join your day. After you pair, stamps, photos, and diary notes stay in sync on both phones.",
    visual: <PairVisual />,
  },
  {
    num: "03",
    kicker: "Step 03 · Explore",
    title: "Check in at each stop for stamps & 35mm photos",
    copy: "When you get to a stop, tap to check in with GPS. You get the stamp, then take a 35mm-style photo with the date printed on it.",
    visual: <CheckInVisual />,
  },
  {
    num: "04",
    kicker: "Step 04 · Unlock",
    title: "Redeem surprise coupons & mystery gifts",
    copy: "Each coupon opens once you've got enough stamps for it. Tear the stub or scan its QR code together to claim the treat. A mystery gift opens with the code on its card.",
    visual: <RedeemVisual />,
  },
  {
    num: "05",
    kicker: "Step 05 · Relive",
    title: "Look back on the day in Wrapped",
    copy: "When you're done for the day, play the 8-chapter Wrapped recap. It includes your route map, timestamps, photos, and a receipt of the day.",
    visual: <RecapVisual />,
  },
];

const TutorialTimeline = () => {
  const reduceMotion = useReducedMotion();

  return (
    <section id="how-it-works" className="bg-background py-[68px] md:py-[108px]" aria-labelledby="tutorial-heading">
      <div className={CONTAINER}>
        <SectionIntro
          id="tutorial-heading"
          eyebrow="How to Use It"
          no="5 Steps"
          title={
            <>
              From the first plan through to <em>Wrapped</em>
            </>
          }
        >
          One of you sets up the stops and the surprises. Then you both go through the day on your phones, and it stays in sync.
        </SectionIntro>

        <div className="relative mt-9 border-t-0 pl-7 md:mt-14 md:border-t md:border-border md:pl-0">
          <div
            aria-hidden="true"
            className="absolute bottom-[18px] left-[9px] top-3 w-0.5 bg-[linear-gradient(180deg,hsl(var(--primary))_0%,hsl(var(--primary)/0.25)_100%)] md:hidden"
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
                  initial={reduceMotion ? false : { opacity: 0.45 }}
                  whileInView={{ opacity: 1 }}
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
