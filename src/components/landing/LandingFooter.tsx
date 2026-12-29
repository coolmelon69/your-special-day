import { Eyebrow } from "@/components/editorial";
import { CAFES_URL, LIVE_APP_URL, PRIVACY_URL } from "./links";

interface LandingFooterProps {
  appUrl?: string;
}

const LandingFooter = ({ appUrl = LIVE_APP_URL }: LandingFooterProps) => (
  <footer role="contentinfo" className="border-t border-border bg-accent/40 py-9 md:py-11">
    <div className="mx-auto flex w-full max-w-[1240px] flex-col items-start justify-between gap-[18px] px-5 md:flex-row md:items-end md:gap-7 md:px-6 lg:px-12">
      <div>
        <Eyebrow>Colophon</Eyebrow>
        <p className="mt-2.5 font-serif text-[22px] italic text-foreground">Made for two, and the day you spend together.</p>
      </div>
      <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground md:gap-6">
        <a href={appUrl} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-foreground">
          Open App
        </a>
        <a href={CAFES_URL} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-foreground">
          Cafés
        </a>
        <a href={PRIVACY_URL} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-foreground">
          Privacy
        </a>
        <span className="inline-flex min-h-[44px] items-center">© 2026 Your Special Day</span>
      </div>
    </div>
  </footer>
);

export default LandingFooter;
