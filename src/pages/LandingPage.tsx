import { Helmet } from "react-helmet-async";
import { useReducedMotion } from "framer-motion";
import EditorialIntroBand from "@/components/landing/EditorialIntroBand";
import FeatureShowcaseRow from "@/components/landing/FeatureShowcaseRow";
import HeroKeepsakeStage from "@/components/landing/HeroKeepsakeStage";
import LandingCtaCard from "@/components/landing/LandingCtaCard";
import LandingFooter from "@/components/landing/LandingFooter";
import LandingMasthead from "@/components/landing/LandingMasthead";
import SectionIntro from "@/components/landing/SectionIntro";
import TutorialTimeline from "@/components/landing/TutorialTimeline";
import { FEATURES } from "@/components/landing/features";
import { CAFES_URL, LIVE_APP_URL } from "@/components/landing/links";
import { CONTAINER } from "@/components/landing/styles";
import { LAUNCH_DESCRIPTION, LAUNCH_TITLE } from "@/utils/launchHtml";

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
        <title>{LAUNCH_TITLE}</title>
        <meta name="description" content={LAUNCH_DESCRIPTION} />
      </Helmet>

      <div className="landing-page min-h-screen overflow-x-clip bg-background text-foreground">
        <LandingMasthead appUrl={LIVE_APP_URL} />
        <main id="top">
          <HeroKeepsakeStage appUrl={LIVE_APP_URL} onHowItWorks={scrollToHowItWorks} />
          <EditorialIntroBand />
          <TutorialTimeline />

          <section
            id="features"
            className="border-t border-border bg-[linear-gradient(180deg,theme(colors.launch.wash.deep)_0%,hsl(var(--background))_14%)] py-[68px] md:py-[108px]"
            aria-labelledby="features-heading"
          >
            <div className={CONTAINER}>
              <SectionIntro
                id="features-heading"
                eyebrow="Inside the Issue"
                no="6 Chapters"
                title={
                  <>
                    Six chapters for the day you spend <em>together</em>
                  </>
                }
              >
                You use it on your phones while you're out. Both of you see the same stamps, photos, and notes as the day goes on.
              </SectionIntro>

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
