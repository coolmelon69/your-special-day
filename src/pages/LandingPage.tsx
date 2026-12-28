import { Helmet } from "react-helmet-async";
import { useReducedMotion } from "framer-motion";
import { Eyebrow } from "@/components/editorial";
import DisplayHeading from "@/components/editorial/DisplayHeading";
import EditorialIntroBand from "@/components/landing/EditorialIntroBand";
import FeatureShowcaseRow from "@/components/landing/FeatureShowcaseRow";
import {
  CafesVisual,
  CouponsVisual,
  DiaryVisual,
  ItineraryVisual,
  MemoryBookVisual,
  WrappedVisual,
} from "@/components/landing/FeatureVisuals";
import HeroKeepsakeStage from "@/components/landing/HeroKeepsakeStage";
import LandingCtaCard from "@/components/landing/LandingCtaCard";
import LandingFooter from "@/components/landing/LandingFooter";
import LandingMasthead from "@/components/landing/LandingMasthead";
import Reveal from "@/components/landing/Reveal";
import TutorialTimeline from "@/components/landing/TutorialTimeline";
import { CAFES_URL, LIVE_APP_URL } from "@/components/landing/links";

const FEATURES = [
  {
    no: "Nº 01",
    eyebrow: "Itinerary & Stamps",
    title: (
      <>
        Check in at every stop, earn the <em>stamp</em>
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Map out the day's stops — from morning kopi to golden hour. GPS verification unlocks each checkpoint stamp and captures photo proof on the spot.",
    tags: [
      { label: "GPS Verified", variant: "accent" as const },
      { label: "Live Progress", variant: "tag" as const },
      { label: "Photo Evidence", variant: "tag" as const },
    ],
    visual: <ItineraryVisual />,
    stageClassName: "bg-[linear-gradient(160deg,#ffffff_0%,#f5effa_100%)]",
  },
  {
    no: "Nº 02",
    eyebrow: "35mm Camera & Memory Book",
    title: (
      <>
        Shoot on <em>35mm</em>, keep the contact sheet
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Every photo develops like a disposable film frame — complete with burned orange date imprints, frame numbers, and handwritten notes pinned into your shared Memory Book.",
    tags: [
      { label: "Frame 01–06", variant: "accent" as const },
      { label: "Date Imprint", variant: "rose" as const },
      { label: "Album Leaf", variant: "tag" as const },
    ],
    visual: <MemoryBookVisual />,
    stageClassName: "border-[#d3c9dc] bg-[#e3dce9]",
    reverse: true,
  },
  {
    no: "Nº 03",
    eyebrow: "Coupons & Mystery Gifts",
    title: (
      <>
        Unlock <em>surprise</em> coupons as you go
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Hide redeemable gift vouchers and mystery reveals behind stamp milestones. Scan a QR code or tear the stub when it's time to claim coffee, dinner, or a secret gift.",
    tags: [
      { label: "Ticket Vouchers", variant: "rose" as const },
      { label: "QR Redeem", variant: "accent" as const },
      { label: "Mystery Reveal", variant: "tag" as const },
    ],
    visual: <CouponsVisual />,
    stageClassName: "bg-[linear-gradient(160deg,#ffffff_0%,#f5effa_100%)]",
  },
  {
    no: "Nº 04",
    eyebrow: "Shared Diary",
    title: (
      <>
        Pass notes in a <em>private</em> diary
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Write little reflections, drop illustrated postcards, and get a gentle nudge whenever your partner leaves a new entry — synced live between the two of you.",
    tags: [
      { label: "Postcards", variant: "accent" as const },
      { label: "Unread Nudges", variant: "rose" as const },
      { label: "Two-Person Sync", variant: "tag" as const },
    ],
    visual: <DiaryVisual />,
    stageClassName: "bg-[linear-gradient(160deg,#ffffff_0%,#f5effa_100%)]",
    reverse: true,
  },
  {
    no: "Nº 05",
    eyebrow: "Your Day, Wrapped",
    title: (
      <>
        Replay the whole story, <em>wrapped</em>
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Turns your route, timestamps, photos, and redeemed coupons into an 8-chapter animated recap — complete with a receipt of your day and a shareable card.",
    tags: [
      { label: "8 Chapters · ~1 Min", variant: "accent" as const },
      { label: "Route Map", variant: "tag" as const },
      { label: "Day Receipt", variant: "rose" as const },
    ],
    visual: <WrappedVisual />,
    stageClassName: "bg-[linear-gradient(160deg,#ffffff_0%,#f5effa_100%)]",
  },
  {
    no: "Nº 06",
    eyebrow: "Cafés & Date Ideas",
    title: (
      <>
        Rank every <em>kopi</em> you've shared
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Keep a living couple's guide to the cafés, matcha spots, and late-night eats you've tried together — organized by category, ranked Nº 01 and up, with achievements.",
    tags: [
      { label: "Ranked Lists", variant: "accent" as const },
      { label: "Categories", variant: "tag" as const },
      { label: "Achievements", variant: "rose" as const },
    ],
    visual: <CafesVisual />,
    stageClassName: "bg-[linear-gradient(160deg,#ffffff_0%,#f5effa_100%)]",
    reverse: true,
  },
];

const LandingPage = () => {
  const reduceMotion = useReducedMotion();

  const scrollToHowItWorks = () => {
    document.getElementById("how-it-works")?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  return (
    <>
      <Helmet>
        <title>Your Special Day — Interactive Date-Day Companion</title>
        <meta
          name="description"
          content="Your Special Day is an interactive date-day companion for couples — GPS stamp check-ins, 35mm film memories, surprise gift coupons, a shared diary, and a Wrapped recap."
        />
        <meta name="theme-color" content="#f7f5fa" />
        <meta property="og:title" content="Your Special Day — Interactive Date-Day Companion" />
        <meta
          property="og:description"
          content="Turn a date day into a keepsake. Plan the stops, hide the surprises, and leave behind a living issue of the day you spent together."
        />
        <meta property="og:type" content="website" />
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content="Your Special Day — Interactive Date-Day Companion" />
        <meta
          name="twitter:description"
          content="Turn a date day into a keepsake. Plan the stops, hide the surprises, and leave behind a living issue of the day you spent together."
        />
      </Helmet>

      <div className="landing-page min-h-screen overflow-x-clip bg-background text-foreground">
        <LandingMasthead appUrl={LIVE_APP_URL} />
        <main id="top">
          <HeroKeepsakeStage appUrl={LIVE_APP_URL} onHowItWorks={scrollToHowItWorks} />
          <EditorialIntroBand />
          <TutorialTimeline />

          <section
            id="features"
            className="border-t border-border bg-[linear-gradient(180deg,#f3edf8_0%,#f7f5fa_14%,#f7f5fa_100%)] py-[68px] md:py-[108px]"
            aria-labelledby="features-heading"
          >
            <div className="mx-auto w-full max-w-[1240px] px-5 md:px-6 lg:px-12">
              <Reveal className="max-w-[680px]">
                <Eyebrow no="6 Chapters">Inside the Issue</Eyebrow>
                <DisplayHeading
                  as="h2"
                  id="features-heading"
                  className="mt-[18px] font-medium leading-[1.05] tracking-[-0.025em] text-[34px] lg:text-5xl"
                >
                  Six chapters crafted for <em>one</em> unforgettable day
                  <span className="dot-accent">.</span>
                </DisplayHeading>
                <p className="mt-4 text-[15px] leading-[1.65] text-[#5b5266] md:text-[16.5px]">
                  Every screen feels like a printed keepsake — built for real-world dates on mobile and synced quietly in the background.
                </p>
              </Reveal>

              <div className="mt-11 flex flex-col gap-14 md:mt-[72px] md:gap-24">
                {FEATURES.map((feature) => (
                  <FeatureShowcaseRow key={feature.no} {...feature} />
                ))}
              </div>
            </div>
          </section>

          <LandingCtaCard appUrl={LIVE_APP_URL} cafesUrl={CAFES_URL} />
        </main>
        <LandingFooter appUrl={LIVE_APP_URL} />
      </div>
    </>
  );
};

export default LandingPage;
