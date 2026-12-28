import { Eyebrow } from "@/components/editorial";
import DisplayHeading from "@/components/editorial/DisplayHeading";
import PrimaryCta from "./PrimaryCta";
import Reveal from "./Reveal";
import { CAFES_URL, LIVE_APP_URL, SECONDARY_CTA } from "./links";

interface LandingCtaCardProps {
  appUrl?: string;
  cafesUrl?: string;
}

const LandingCtaCard = ({ appUrl = LIVE_APP_URL, cafesUrl = CAFES_URL }: LandingCtaCardProps) => (
  <section className="bg-background pb-[72px] pt-16 md:pb-[108px] md:pt-24" aria-labelledby="cta-heading">
    <div className="mx-auto w-full max-w-[1240px] px-5 md:px-6 lg:px-12">
      <Reveal>
        <div className="relative mx-auto max-w-[960px] overflow-hidden rounded-[22px] border border-border bg-white px-[22px] py-10 text-center shadow-romantic md:rounded-[28px] md:px-14 md:py-[68px]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-2.5 h-[42px] w-[58px] bg-[radial-gradient(rgba(144,83,198,0.2)_1.5px,transparent_1.5px)] opacity-45 [background-size:11px_11px] md:left-5 md:top-5 md:h-[84px] md:w-[104px] md:opacity-100"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2.5 right-2.5 h-[42px] w-[58px] bg-[radial-gradient(rgba(144,83,198,0.2)_1.5px,transparent_1.5px)] opacity-45 [background-size:11px_11px] md:bottom-5 md:right-5 md:h-[84px] md:w-[104px] md:opacity-100"
          />
          <div className="relative z-[2] flex justify-center">
            <Eyebrow>Ready for Your Issue?</Eyebrow>
          </div>
          <DisplayHeading
            as="h2"
            id="cta-heading"
            className="relative z-[2] mt-[18px] font-medium leading-[1.05] tracking-[-0.025em] text-[34px] lg:text-5xl"
          >
            Make their next day <em>unforgettable</em>
            <span className="dot-accent">.</span>
          </DisplayHeading>
          <p className="relative z-[2] mx-auto mt-[18px] max-w-[520px] text-[16.5px] leading-[1.65] text-[#5b5266]">
            Open the live interactive app or explore the demo to start crafting a Special Day for the two of you.
          </p>
          <div className="relative z-[2] mt-[34px] flex flex-col items-stretch justify-center gap-3.5 sm:flex-row sm:flex-wrap sm:items-center">
            <PrimaryCta href={appUrl} className="w-full sm:w-auto">
              Open Your Special Day <span aria-hidden="true">→</span>
            </PrimaryCta>
            <a href={cafesUrl} className={`${SECONDARY_CTA} w-full sm:w-auto`}>
              Explore Cafés Guide
            </a>
          </div>
        </div>
      </Reveal>
    </div>
  </section>
);

export default LandingCtaCard;
