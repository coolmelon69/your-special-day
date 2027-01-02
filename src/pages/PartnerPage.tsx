import { useState } from "react";
import { Helmet } from "react-helmet-async";
import { Heart, LogIn } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import AuthModal from "@/components/AuthModal";
import PartnerSetup, { type PartnerView } from "@/components/PartnerSetup";
import AccountCheckFailed from "@/components/admin/AccountCheckFailed";
import { BackLink, PageColumn, ScreenTitle, setupButton } from "@/components/setup/parts";
import { useAdventure } from "@/contexts/AdventureContext";
import { usePartnerName } from "@/hooks/usePartnerName";
import { linkedSince } from "@/utils/linkedSince";
import { cn } from "@/lib/utils";

const Linked = () => {
  const { couple, profile, trainerCardEnabled } = useAdventure();
  const partner = usePartnerName();
  if (partner === undefined) return <div className="min-h-[60vh]" aria-busy="true" />;
  return (
    <>
      <BackLink to={trainerCardEnabled ? "/trainer-card" : "/"}>{trainerCardEnabled ? "Profile" : "Home"}</BackLink>
      <ScreenTitle eyebrow="Partner" className="mt-3">
        Partner and <em>coins</em>
      </ScreenTitle>
      <section className="mt-5 flex gap-4 rounded-2xl border border-border bg-card p-5">
        <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-rose bg-rose-light/50 text-rose">
          <Heart className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0">
          <h2 className="break-words text-lg font-semibold text-foreground">Linked with {partner ?? "your partner"}</h2>
          <p className="mt-1 leading-relaxed text-quiet">{linkedSince(couple?.linkedAt)}You share stamps, coupons, photos and the timeline.</p>
        </div>
      </section>
      <section className="mt-4 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-semibold text-foreground">Teams</h2>
        <p className="mt-1.5 leading-relaxed text-quiet">
          {partner && profile
            ? `${partner} and ${profile.displayName} each keep their own team, coins and trainer card.`
            : "You each keep your own team, coins and trainer card."}
        </p>
      </section>
    </>
  );
};

const SignedOut = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ScreenTitle eyebrow="Partner">
        Link with <em>your partner</em>
      </ScreenTitle>
      <p className="mt-2.5 leading-relaxed text-quiet">Log in first, so your day has somewhere to go.</p>
      <button type="button" onClick={() => setOpen(true)} className={cn(setupButton.primary, "mt-6 w-full sm:w-auto")}>
        <LogIn aria-hidden />
        Log in or create an account
      </button>
      <AuthModal isOpen={open} onClose={() => setOpen(false)} />
    </>
  );
};

const VIEWS: readonly string[] = ["invite", "code", "link"] satisfies PartnerView[];

/** Your partner: who you're linked with, or how to get linked. `?do=` opens one of the ways. */
const PartnerPage = () => {
  const { user, adminAccount, isLinked } = useAdventure();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = params.get("do") ?? "";

  return (
    <>
      <Helmet>
        <title>Partner - Your Special Day</title>
      </Helmet>
      <main className="min-h-screen bg-background pt-16 md:pt-20">
        <PageColumn className="flex min-h-[calc(100svh-4rem)] max-w-md flex-col pb-10 md:min-h-[calc(100svh-5rem)]">
          {!user ? (
            <SignedOut />
          ) : adminAccount.failed ? (
            <AccountCheckFailed />
          ) : !adminAccount.checked ? (
            <div aria-busy="true" />
          ) : isLinked ? (
            <Linked />
          ) : (
            <PartnerSetup key={asked} view={VIEWS.includes(asked) ? (asked as PartnerView) : "choose"} onClose={() => navigate("/")} />
          )}
        </PageColumn>
      </main>
    </>
  );
};

export default PartnerPage;
