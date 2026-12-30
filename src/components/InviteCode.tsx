import { useEffect, useState } from "react";
import { Copy, Link2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { createInvite, formatInviteCode, isCodeExpired, loadCouple, type Couple } from "@/utils/couples";
import { inviteLink } from "@/utils/arrival";
import { cn } from "@/lib/utils";

const button =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] border px-4 py-2 text-sm font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4";
const primary = cn(button, "border-primary bg-primary text-primary-foreground hover:brightness-95");
const plain = cn(button, "border-border text-foreground hover:border-foreground");

const formatExpiry = (expiresAt: string): string => {
  const days = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return "This code has expired.";
  return days === 1 ? "Expires within a day" : `Expires in ${days} days`;
};

/** Making an invite and sending it: the code, and a link with the code in it. */
const InviteCode = () => {
  const [couple, setCouple] = useState<Couple | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [making, setMaking] = useState(false);

  const refresh = async () => {
    try {
      setCouple(await loadCouple());
    } catch (error) {
      console.error("Error loading couple:", error);
    }
    setLoaded(true);
  };

  useEffect(() => {
    void refresh();
  }, []);

  const make = async () => {
    setMaking(true);
    try {
      if (!(await createInvite())) toast.error("Couldn't generate an invite code. Please try again.");
      else await refresh();
    } finally {
      setMaking(false);
    }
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

  if (!loaded || couple?.linkedAt) return null;
  const expired = couple !== null && isCodeExpired(couple);

  return (
    <div className="rounded-2xl border border-border bg-card p-6 text-center sm:p-8">
      <p className="font-medium text-foreground">Invite your partner</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Whoever joins with your code joins your date. Your plans, stops, coupons, diary and photos become theirs too, and
        anything they set up or collected on their own is deleted.
      </p>
      {couple ? (
        <>
          <p className="my-3 select-all break-words font-mono text-3xl font-bold tracking-[0.2em] text-foreground">
            {formatInviteCode(couple.inviteCode)}
          </p>
          <p className="text-sm text-muted-foreground">{formatExpiry(couple.codeExpiresAt)}</p>
        </>
      ) : null}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {!couple || expired ? (
          <button type="button" className={primary} disabled={making} onClick={() => void make()}>
            {couple ? <RefreshCw aria-hidden /> : <Link2 aria-hidden />}
            {making ? "Making one…" : couple ? "Make a new code" : "Make a code"}
          </button>
        ) : (
          <>
            <button
              type="button"
              className={primary}
              onClick={() => void copy(inviteLink(window.location.origin, couple.inviteCode), "Invite link copied")}
            >
              <Link2 aria-hidden />
              Copy invite link
            </button>
            <button type="button" className={plain} onClick={() => void copy(formatInviteCode(couple.inviteCode), "Code copied")}>
              <Copy aria-hidden />
              Copy code
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default InviteCode;
