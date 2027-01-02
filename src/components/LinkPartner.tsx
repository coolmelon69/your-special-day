import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { ArrowRight, Heart, ShieldCheck } from "lucide-react";
import { ScreenTitle, setupButton, setupField } from "@/components/setup/parts";
import {
  CODE_LENGTH,
  REDEEM_MESSAGES,
  formatInviteCode,
  loadInviterName,
  normalizeInviteCode,
  redeemInvite,
  type RedeemFailure,
} from "@/utils/couples";
import { forgetInvite, pendingInvite } from "@/utils/arrival";
import { heartRain } from "@/utils/particles";
import { cn } from "@/lib/utils";

interface LinkPartnerProps {
  /** They're linked from here on, so everything they see is shared: read it all again. */
  onLinked: () => void;
  /** "Not yet" on the question. Without it, the question goes back to the code. */
  onNotYet?: () => void;
  /** They came by an invite link: go straight to the question. */
  fromLink?: boolean;
  /** "h2" where the page already has its own title. */
  as?: "h1" | "h2";
  className?: string;
}

/** Longest the question waits to hear whose code it is. */
const NAME_PATIENCE_MS = 2500;
const nameFor = (code: string) =>
  Promise.race([loadInviterName(code), new Promise<null>((resolve) => setTimeout(() => resolve(null), NAME_PATIENCE_MS))]);

type Step = "entry" | "looking" | "confirm" | "linking" | "linked";

/** Joining a partner with their code: type it, hear what linking does, say yes. */
const LinkPartner = ({ onLinked, onNotYet, fromLink = false, as, className }: LinkPartnerProps) => {
  const reduceMotion = useReducedMotion();
  const [sent] = useState(pendingInvite);
  const [code, setCode] = useState(sent);
  const [step, setStep] = useState<Step>(fromLink && sent.length === CODE_LENGTH ? "looking" : "entry");
  const [inviter, setInviter] = useState<string | null>(null);
  const [error, setError] = useState<RedeemFailure | null>(null);

  useEffect(() => {
    if (step !== "looking") return;
    let cancelled = false;
    void nameFor(code).then((name) => {
      if (cancelled) return;
      setInviter(name);
      setStep("confirm");
    });
    return () => {
      cancelled = true;
    };
  }, [step, code]);

  const link = async () => {
    setStep("linking");
    setError(null);
    const result = await redeemInvite(code);
    if (result.status === "error") {
      setError(result.reason);
      setStep("entry");
      return;
    }
    setStep("linked");
    forgetInvite();
    if (!reduceMotion) heartRain({ duration: 2200, heartCount: 26 });
    onLinked();
  };

  const who = inviter ?? "your partner";

  if (step === "linked") {
    return (
      <div className={cn("setup", className)}>
        <ScreenTitle as={as} eyebrow="Partner">
          You're <em>linked</em>
          <span className="dot-accent">.</span>
        </ScreenTitle>
        <p className="mt-2.5 leading-relaxed text-quiet">From now on you share your stops, stamps, coupons, diary and photos.</p>
      </div>
    );
  }

  if (step === "confirm" || step === "linking") {
    const busy = step === "linking";
    return (
      <div className={cn("setup flex flex-1 flex-col", className)}>
        <ScreenTitle as={as} eyebrow="You're invited">
          Link with <em>{who}?</em>
        </ScreenTitle>

        <div className="mt-5 flex items-center gap-4 rounded-2xl bg-primary-light p-4">
          <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-primary font-serif text-2xl font-semibold text-primary-foreground">
            {inviter ? inviter[0].toUpperCase() : <Heart className="h-5 w-5" />}
          </span>
          <div className="min-w-0">
            <p className="break-words text-lg font-semibold leading-snug text-foreground">{inviter ? `${inviter} invited you` : "Your partner invited you"}</p>
            <p className="text-sm text-quiet">
              Invite code {formatInviteCode(code)}
              {code === sent && ` · from ${inviter ? `${inviter}'s` : "their"} link`}
            </p>
          </div>
        </div>

        <ul className="mt-5 space-y-3.5 leading-relaxed text-foreground">
          <li className="flex gap-3">
            <Heart className="mt-1 h-[18px] w-[18px] shrink-0" aria-hidden />
            <span>
              You join {who}'s day. Their stops, stamps, coupons, diary and photos become yours too, and new ones are shared.
            </span>
          </li>
          <li className="flex gap-3">
            <ShieldCheck className="mt-1 h-[18px] w-[18px] shrink-0" aria-hidden />
            <span>Your bag, coins and trainer card stay yours. You're still two separate trainers.</span>
          </li>
        </ul>

        <div className="mt-5 space-y-2.5 rounded-2xl border border-[hsl(38_52%_83%)] bg-[hsl(38_70%_95%)] p-4 text-[15px] leading-relaxed text-[hsl(30_24%_24%)]">
          <p>
            Linking is permanent. Anything you set up or collected on your own is <strong>deleted</strong> when you join: stops,
            stamps, coupons, photos and cafés. To keep yours, send them your code instead.
          </p>
          <p>Diary pages you wrote before linking aren't deleted, but only you keep them, out of sight while you're linked.</p>
        </div>

        <div className="mt-auto grid gap-3 pt-8">
          <button type="button" onClick={() => void link()} disabled={busy} className={cn(setupButton.rose, "w-full")}>
            <Heart aria-hidden />
            {busy ? "Linking…" : `Yes, link with ${who}`}
          </button>
          <button type="button" onClick={onNotYet ?? (() => setStep("entry"))} disabled={busy} className={cn(setupButton.plain, "w-full")}>
            Not yet
          </button>
        </div>
      </div>
    );
  }

  const looking = step === "looking";
  // Nothing to type: they came by the link, and the question is a moment away.
  if (looking && fromLink && code === sent) return <div className="min-h-[60vh]" aria-busy="true" />;

  return (
    <form
      className={cn("setup", className)}
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        if (code.length === CODE_LENGTH && !looking) setStep("looking");
      }}
    >
      <ScreenTitle as={as} eyebrow="Join their day">
        Enter your partner's <em>code</em>
      </ScreenTitle>
      <p className="mt-2.5 leading-relaxed text-quiet">Your partner sends it to you. It has six letters and numbers.</p>

      <label htmlFor="invite-code" className="mt-6 block text-sm font-semibold text-foreground">
        Invite code
      </label>
      <input
        id="invite-code"
        type="text"
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={code.length <= 3 ? code : formatInviteCode(code)}
        onChange={(event) => {
          setError(null);
          setCode(normalizeInviteCode(event.target.value).slice(0, CODE_LENGTH));
        }}
        disabled={looking}
        placeholder="ABC-234"
        className={cn(setupField, "mt-2 text-center font-mono text-xl uppercase tracking-[0.2em]")}
      />
      {error && (
        <p role="alert" className="mt-3 text-[15px] leading-relaxed text-destructive">
          {REDEEM_MESSAGES[error]}
        </p>
      )}

      <button type="submit" disabled={code.length !== CODE_LENGTH || looking} className={cn(setupButton.primary, "mt-5 w-full")}>
        Continue
        <ArrowRight aria-hidden />
      </button>
    </form>
  );
};

export default LinkPartner;
