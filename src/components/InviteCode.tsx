import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Link2, Share } from "lucide-react";
import { toast } from "sonner";
import { createInvite, formatInviteCode, isCodeExpired, loadCouple, type Couple } from "@/utils/couples";
import { inviteLink } from "@/utils/arrival";
import { setupButton } from "@/components/setup/parts";
import { cn } from "@/lib/utils";

const formatExpiry = (expiresAt: string): string => {
  const days = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000);
  return days <= 1 ? "Expires within a day" : `Expires in ${days} days`;
};

/** The invite they have, or a new one when there's none that still works. */
const openInvite = async (): Promise<Couple | null> => {
  const current = await loadCouple();
  if (current && (current.linkedAt || !isCodeExpired(current))) return current;
  return (await createInvite()) ? loadCouple() : null;
};

const copy = async (text: string, done: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch (error) {
    console.error("Error copying:", error);
    toast.error("Couldn't copy it. Select the code and copy it yourself.");
  }
};

/** An invite to send: the code, and a link with the code in it. Makes one if there's none yet. */
const InviteCode = () => {
  const [couple, setCouple] = useState<Couple | null>(null);
  const [failed, setFailed] = useState(false);
  const opening = useRef(false);

  const open = useCallback(async () => {
    if (opening.current) return;
    opening.current = true;
    setFailed(false);
    const invite = await openInvite().catch(() => null);
    opening.current = false;
    setCouple(invite);
    setFailed(!invite);
  }, []);

  useEffect(() => {
    void open();
  }, [open]);

  if (failed) {
    return (
      <div role="alert" className="rounded-2xl border border-border bg-card p-6 text-center">
        <p className="text-foreground">We couldn't make your invite. Check your connection and try again.</p>
        <button type="button" onClick={() => void open()} className={cn(setupButton.primary, "mt-4")}>
          Try again
        </button>
      </div>
    );
  }

  const code = couple ? formatInviteCode(couple.inviteCode) : "";
  const link = couple ? inviteLink(window.location.origin, couple.inviteCode) : "";
  const copyLink = () => void copy(link, "Invite link copied");

  const share = async () => {
    if (!navigator.share) return copyLink();
    try {
      await navigator.share({ title: "Your Special Day", text: "Plan our day with me.", url: link });
    } catch (error) {
      // Closing the share sheet is an answer, not a fault.
      if ((error as Error).name !== "AbortError") copyLink();
    }
  };

  return (
    <div aria-busy={!couple} className="rounded-2xl border border-lilac bg-card p-5 text-center shadow-lavender">
      <p className="text-sm font-semibold text-foreground">Invite code</p>
      {/* While it's being made, the same card with nothing in it yet. */}
      <p className="my-1.5 min-h-[3.5rem] select-all whitespace-nowrap font-mono text-[clamp(2rem,11vw,2.75rem)] font-medium leading-[3.5rem] tracking-[0.12em] text-foreground">
        {code}
      </p>
      <p className="min-h-5 text-sm text-quiet">{couple ? formatExpiry(couple.codeExpiresAt) : "Making your code"}</p>
      <p data-testid="invite-link" className="mt-4 min-h-[3.25rem] select-all break-all rounded-xl border border-dashed border-lilac bg-background px-4 py-3.5 font-mono text-sm text-foreground">
        {link.replace(/^https?:\/\//, "")}
      </p>
      <button type="button" disabled={!couple} onClick={() => void share()} className={cn(setupButton.primary, "mt-3.5 w-full")}>
        <Share aria-hidden />
        Share invite link
      </button>
      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        <button type="button" disabled={!couple} onClick={copyLink} className={cn(setupButton.plain, "px-2")}>
          <Link2 aria-hidden />
          Copy link
        </button>
        <button type="button" disabled={!couple} onClick={() => void copy(code, "Code copied")} className={cn(setupButton.plain, "px-2")}>
          <Copy aria-hidden />
          Copy code
        </button>
      </div>
    </div>
  );
};

export default InviteCode;
