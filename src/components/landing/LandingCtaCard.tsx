import { Eyebrow } from "@/components/editorial";
import DisplayHeading from "@/components/editorial/DisplayHeading";
import { cn } from "@/lib/utils";
import Dots from "./Dots";
import PrimaryCta from "./PrimaryCta";
import Reveal from "./Reveal";
import { CAFES_URL, LIVE_APP_URL } from "./links";
import { CONTAINER, SECONDARY_CTA, SECTION_HEADING } from "./styles";

const CORNER_DOTS = "h-[42px] w-[58px] text-primary/20 opacity-45 md:h-[84px] md:w-[104px] md:opacity-100";

interface LandingCtaCardProps {
  appUrl?: string;
  cafesUrl?: string;
}

const LandingCtaCard = ({ appUrl = LIVE_APP_URL, cafesUrl = CAFES_URL }: LandingCtaCardProps) => (
  <section className="bg-background pb-[72px] pt-16 md:pb-[108px] md:pt-24" aria-labelledby="cta-heading">
    <div className={CONTAINER}>
      <Reveal>
        <div className="relative mx-auto max-w-[960px] overflow-hidden rounded-[22px] border border-border bg-white px-[22px] py-10 text-center shadow-romantic md:rounded-[28px] md:px-14 md:py-[68px]">
          <Dots className={cn(CORNER_DOTS, "left-2.5 top-2.5 md:left-5 md:top-5")} />
          <Dots className={cn(CORNER_DOTS, "bottom-2.5 right-2.5 md:bottom-5 md:right-5")} />
          <div className="relative z-[2] flex justify-center">
            <Eyebrow>Ready to plan a day?</Eyebrow>
          </div>
          <DisplayHeading
            as="h2"
            id="cta-heading"
            className={cn(SECTION_HEADING, "relative z-[2]")}
          >
            Plan your next day <em>together</em>
            <span className="dot-accent">.</span>
          </DisplayHeading>
          <p className="relative z-[2] mx-auto mt-[18px] max-w-[520px] text-[16.5px] leading-[1.65] text-launch-ink">
            Open the app to start the day, or look through the cafés guide if you still need a place to go.
          </p>
          <div className="relative z-[2] mt-[34px] flex flex-col items-stretch justify-center gap-3.5 sm:flex-row sm:flex-wrap sm:items-center">
            <PrimaryCta href={appUrl} className="w-full sm:w-auto">
              Open Your Special Day <span aria-hidden="true">→</span>
            </PrimaryCta>
            <a href={cafesUrl} className={cn(SECONDARY_CTA, "w-full sm:w-auto")}>
              Cafés
            </a>
          </div>
        </div>
      </Reveal>
    </div>
  </section>
);

export default LandingCtaCard;
