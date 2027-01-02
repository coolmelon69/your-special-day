import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, KeyRound, Share } from "lucide-react";
import { useNavigate } from "react-router-dom";
import InviteCode from "@/components/InviteCode";
import LinkPartner from "@/components/LinkPartner";
import { BackLink, ScreenTitle, setupButton, setupLink } from "@/components/setup/parts";
import { useAdventure } from "@/contexts/AdventureContext";
import { pendingInvite } from "@/utils/arrival";
import { cn } from "@/lib/utils";

/** "link" is the question for someone who came by an invite link. */
export type PartnerView = "choose" | "invite" | "code" | "link";

interface ChoiceProps {
  icon: LucideIcon;
  title: string;
  text: string;
  strong?: boolean;
  onClick: () => void;
}

const Choice = ({ icon: Icon, title, text, strong = false, onClick }: ChoiceProps) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      "flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      strong ? "border-lilac bg-lavender" : "border-border bg-card",
    )}
  >
    <span className={cn("grid h-11 w-11 shrink-0 place-items-center self-start rounded-xl", strong ? "bg-primary text-primary-foreground" : "bg-primary-light text-primary")}>
      <Icon className="h-[18px] w-[18px]" aria-hidden />
    </span>
    <span className="min-w-0 flex-1">
      <span className="block font-serif text-2xl font-semibold leading-tight text-foreground">{title}</span>
      <span className="mt-1 block text-[15px] leading-snug text-quiet">{text}</span>
    </span>
    <ArrowRight className="h-[18px] w-[18px] shrink-0 text-primary" aria-hidden />
  </button>
);

/** Both ways to get linked. Also on the Profile. */
export const PartnerChoices = ({ onPick }: { onPick: (view: "invite" | "code") => void }) => (
  <div className="grid gap-3">
    <Choice strong icon={Share} title="Make an invite" text="Get a code and a link to send your partner." onClick={() => onPick("invite")} />
    <Choice icon={KeyRound} title="Enter a code" text="Your partner already sent you one? Join their day." onClick={() => onPick("code")} />
  </div>
);

interface PartnerSetupProps {
  view: PartnerView;
  /** Done, skipped or not yet. */
  onClose: () => void;
}

/** Linking up, from "Planning with someone?" to either end of it. */
const PartnerSetup = ({ view: first, onClose }: PartnerSetupProps) => {
  const navigate = useNavigate();
  const { profile, refreshCouple } = useAdventure();
  const [view, setView] = useState<PartnerView>(first === "link" && !pendingInvite() ? "choose" : first);

  if (view === "invite") {
    return (
      <div className="flex flex-1 flex-col">
        <BackLink onClick={() => setView("choose")}>Back</BackLink>
        <ScreenTitle eyebrow="Your invite" className="mt-3">
          Send this to <em>your partner</em>
        </ScreenTitle>
        <div className="mt-5">
          <InviteCode />
        </div>
        <p className="mt-4 text-[15px] leading-relaxed text-quiet">
          When they open the link, they sign up and land straight on a screen to link with you. Whoever joins sees your stops,
          coupons, diary and photos, and anything they set up or collected on their own is deleted.
        </p>
        <div className="mt-auto pt-8">
          <button type="button" onClick={onClose} className={cn(setupButton.primary, "w-full")}>
            Done, go to Home
          </button>
        </div>
      </div>
    );
  }

  if (view === "code" || view === "link") {
    return (
      <div className="flex flex-1 flex-col">
        {view === "code" && <BackLink onClick={() => setView("choose")}>Back</BackLink>}
        <LinkPartner
          className={view === "code" ? "mt-3" : undefined}
          fromLink={view === "link"}
          onNotYet={onClose}
          onLinked={() => {
            navigate("/partner", { replace: true });
            void refreshCouple();
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <ScreenTitle eyebrow={profile ? `You're set up, ${profile.displayName}` : "Your partner"}>
        Planning with <em>someone</em>?
      </ScreenTitle>
      <p className="mb-6 mt-2.5 leading-relaxed text-quiet">
        Link up so you both see the same stops, stamps, coupons and photos. You can also do this later from Start here.
      </p>
      <PartnerChoices onPick={setView} />
      <div className="mt-auto pt-8 text-center">
        <button type="button" onClick={onClose} className={setupLink}>
          Skip for now, I'll stay solo
        </button>
      </div>
    </div>
  );
};

export default PartnerSetup;
