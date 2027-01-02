import { useEffect, useRef } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useLocation } from "react-router-dom";
import { useReducedMotion } from "framer-motion";
import { ArrowRight, MapPin, Ticket, Users } from "lucide-react";
import AuthForm from "@/components/AuthForm";
import Footer from "@/components/Footer";
import { WRAPPED_TEMPLATE_DEFAULTS, MOCK_STATS } from "@/components/wrapped/copy";
import { useAuthForm, type AuthTab } from "@/hooks/useAuthForm";
import { cn } from "@/lib/utils";

/** Swap these two lines together. The last word of the headline is rose italic. */
const SIGNED_OUT_HERO = {
  headline: "Plan dates together, without the group chat chaos.",
  subline: "Date apa hari ni? Plan sama2, simpan kenangan sama2.",
} as const;

const STEPS = [
  { icon: Users, title: "Connect with your partner", text: "Share one plan between the two of you." },
  { icon: MapPin, title: "Pick your stops", text: "Build your day: pick cafés and add stops." },
  { icon: Ticket, title: "Check in, unlock coupons", text: "Arrive, collect the stamp, and a coupon can open." },
];

const headlineLead = SIGNED_OUT_HERO.headline.slice(0, SIGNED_OUT_HERO.headline.lastIndexOf(" "));
const headlineLast = SIGNED_OUT_HERO.headline.slice(headlineLead.length + 1);

const WRAP = "mx-auto w-full max-w-[1200px] px-4 min-[360px]:px-6 md:px-10";
const HEADING = "display font-serif font-semibold tracking-tight text-foreground";
const TEXT_LINK =
  "font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded";

const Hero = () => (
  <section className={cn(WRAP, "grid items-center gap-7 pt-6 md:pt-12 min-[1100px]:grid-cols-[1.05fr_0.95fr] min-[1100px]:gap-12")}>
    <div>
      <h1 className={cn(HEADING, "text-[40px] leading-[0.98] min-[360px]:text-[46px] md:text-[60px] min-[1100px]:text-[74px]")}>
        {headlineLead} <em>{headlineLast}</em>
      </h1>
      <p lang="ms" className="mt-3.5 text-base text-foreground md:mt-5 md:text-lg">
        {SIGNED_OUT_HERO.subline}
      </p>
      <div className="mt-[22px] flex flex-col items-center gap-1 md:mt-7 md:flex-row md:gap-5">
        <Link
          to="/#account"
          state={{ auth: "register" }}
          className="inline-flex min-h-[50px] w-full items-center justify-center gap-3 rounded-full bg-primary px-8 font-medium text-primary-foreground shadow-romantic transition-gentle hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:w-auto"
        >
          Get started
          <ArrowRight className="h-[18px] w-[18px]" aria-hidden />
        </Link>
        <Link to="/#account" state={{ auth: "login" }} className={cn(TEXT_LINK, "inline-flex min-h-11 items-center px-2")}>
          Log in
        </Link>
      </div>
    </div>
    <Collage />
  </section>
);

/** Real screens of the app, made with an invented couple's data. */
const Collage = () => (
  <div
    data-testid="collage"
    className="relative aspect-[342/470] max-h-[590px] w-full overflow-hidden rounded-[28px] bg-primary-light min-[1100px]:aspect-auto min-[1100px]:h-[590px]"
  >
    <div className="absolute inset-0 mx-auto max-w-[520px]">
      <img
        src="/images/home/stamps.webp"
        width={600}
        height={1252}
        alt="The stamps page, with every stop already stamped"
        className="absolute left-[7%] top-[9%] h-auto w-[66%] -rotate-[5deg] rounded-[30px] border-[6px] border-foreground shadow-romantic min-[1100px]:w-[56%]"
      />
      <img
        src="/images/home/diary.webp"
        width={480}
        height={452}
        alt="A shared diary entry about a walk after dinner"
        className="absolute right-[2%] top-[7%] h-auto w-[45%] rotate-[7deg] rounded-xl bg-card p-[7px] shadow-romantic"
      />
      {/* The receipt has a section of its own below. */}
      <img
        src="/images/home/receipt.webp"
        width={620}
        height={450}
        alt=""
        className="absolute bottom-[5%] right-[2%] h-auto w-[61%] -rotate-[4deg] rounded-xl bg-card p-[7px] shadow-romantic"
      />
    </div>
  </div>
);

const HowItWorks = () => (
  <section className={cn(WRAP, "mt-14 md:mt-20")}>
    <h2 className={cn(HEADING, "text-[40px] leading-none md:text-center md:text-[52px]")}>
      How it <em>works</em>
    </h2>
    <ol className="mt-8 md:mt-12 md:grid md:grid-cols-3 md:gap-7">
      {STEPS.map(({ icon: Icon, title, text }) => (
        <li key={title} className="group relative flex gap-4 pb-7 last:pb-0 md:flex-col md:items-center md:pb-0 md:text-center">
          <span
            aria-hidden
            className="absolute bottom-0 left-[26px] top-[52px] w-px bg-lilac group-last:hidden md:bottom-auto md:left-[calc(50%+26px)] md:top-[26px] md:h-px md:w-[calc(100%-24px)]"
          />
          <span aria-hidden className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-primary-light text-primary">
            <Icon className="h-5 w-5" />
          </span>
          <div>
            <h3 className="mt-1.5 font-serif text-[28px] font-semibold leading-[1.05] tracking-tight text-foreground md:mt-1">{title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-quiet md:text-base">{text}</p>
          </div>
        </li>
      ))}
    </ol>
  </section>
);

const DayReceipt = () => (
  <section className={cn(WRAP, "mt-14 md:mt-20")}>
    <div className="grid items-center gap-8 rounded-[28px] bg-primary-light px-5 pb-8 pt-10 text-center md:grid-cols-2 md:gap-10 md:px-14 md:py-12 md:text-left">
      <figure aria-labelledby="example-receipt" className="mx-auto w-full max-w-[286px] md:max-w-[320px]">
        <div className="-rotate-2 rounded-sm bg-card px-5 py-6 font-mono text-[11px] text-foreground shadow-romantic min-[360px]:text-xs">
          <p className="text-center uppercase tracking-[0.2em]">{WRAPPED_TEMPLATE_DEFAULTS.receipt.title}</p>
          <p className="mt-1 text-center text-quiet">{WRAPPED_TEMPLATE_DEFAULTS.receipt.subtitle}</p>
          <ul className="mt-4 space-y-2 border-t border-dashed border-lilac pt-4 text-left">
            {MOCK_STATS.receiptItems.map(({ title, time }) => (
              <li key={time} className="flex justify-between gap-3">
                <span>{title}</span>
                <span className="shrink-0 text-quiet">{time}</span>
              </li>
            ))}
          </ul>
        </div>
        <figcaption id="example-receipt" className="mt-5 text-center text-sm text-quiet">
          Example Day Receipt
        </figcaption>
      </figure>
      <div>
        {/* Rose is a shade darker here: the panel's lilac is darker than the page. */}
        <h2 className={cn(HEADING, "text-4xl leading-none md:text-[52px] [&_em]:text-rose-deep")}>
          Keep the day as a <em>receipt.</em>
        </h2>
        <p className="mx-auto mt-5 max-w-[34ch] text-[15px] leading-relaxed md:mx-0 md:text-[17px]">
          <Link to="/wrapped" className={cn(TEXT_LINK, "font-normal text-quiet hover:text-foreground")}>
            Wrapped collects your dates, routes and photos into a look back at your time together.
          </Link>
        </p>
      </div>
    </div>
  </section>
);

const Account = () => {
  const { state, key } = useLocation() as { state: { auth?: AuthTab } | null; key: string };
  const form = useAuthForm(state?.auth ?? "register");
  const { tab, changeTab, awaitingEmail } = form;
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reduceMotion = useReducedMotion();

  // "Get started" and "Log in" bring the reader here. Not on arrival: coming
  // back to the page, or reloading it, returns to the old place (readerPlace).
  const arrivedWith = useRef(key);
  useEffect(() => {
    if (arrivedWith.current === key) return;
    arrivedWith.current = key;
    if (!state?.auth) return;
    if (state.auth !== tab) changeTab(state.auth);
    section.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
    heading.current?.focus({ preventScroll: true });
    // Once for each press, whatever the form does in between.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // The button that was pressed goes away with its form, so the heading takes the focus.
  const shown = `${tab} ${awaitingEmail}`;
  const shownBefore = useRef(shown);
  useEffect(() => {
    if (shownBefore.current === shown) return;
    shownBefore.current = shown;
    heading.current?.focus({ preventScroll: true });
  }, [shown]);

  return (
    <section
      id="account"
      ref={section}
      aria-labelledby="account-title"
      className="mx-4 mt-14 scroll-mt-[72px] rounded-[28px] border border-border bg-card px-[22px] pb-5 pt-[30px] shadow-lavender min-[360px]:mx-6 min-[488px]:mx-auto min-[488px]:max-w-[440px] md:mt-20 md:scroll-mt-[88px] md:p-8"
    >
      <h2
        id="account-title"
        ref={heading}
        tabIndex={-1}
        className={cn(HEADING, "mb-6 text-center text-4xl leading-none outline-none min-[360px]:text-[40px]")}
      >
        {tab === "login" ? "Welcome back" : tab === "forgot-password" ? "Reset password" : awaitingEmail ? "One more step" : (
          <>Plan your next <em>date.</em></>
        )}
      </h2>
      <AuthForm form={form} variant="inline" />
    </section>
  );
};

/** What `/` shows someone who isn't signed in. */
const SignedOutHome = () => (
  <>
    <Helmet>
      <title>Your Special Day</title>
      <meta
        name="description"
        content="A date-planning app for couples. Plan your stops together, check in at each one and save your memories."
      />
    </Helmet>
    <main className="pt-16 md:pt-20">
      <Hero />
      <HowItWorks />
      <DayReceipt />
      <Account />
    </main>
    <div className="mt-12">
      <Footer compact />
    </div>
  </>
);

export default SignedOutHome;
