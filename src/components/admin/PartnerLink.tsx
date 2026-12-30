import { useEffect, useState } from "react";
import { Copy, Link2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import LinkPartner from "@/components/LinkPartner";
import { useAdminTools } from "@/components/admin/kit/AdminProvider";
import { Loading, SettingRow } from "@/components/admin/kit/Parts";
import { plainBtn, primaryBtn, sheetCls } from "@/components/admin/kit/styles";
import {
  createInvite,
  formatInviteCode,
  isCodeExpired,
  loadCouple,
  unlinkCouple,
  type Couple,
} from "@/utils/couples";
import { deviceStore } from "@/utils/guestProgress";
import { inviteLink } from "@/utils/arrival";
import { forgetLastStops } from "@/utils/lastStops";
import { cn } from "@/lib/utils";

type LoadState = "loading" | "ready" | "error";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const formatExpiry = (expiresAt: string): string => {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return "This code has expired.";
  const days = Math.ceil(ms / MS_PER_DAY);
  if (days <= 1) return "Expires within a day";
  return `Expires in ${days} days`;
};

const formatLinkedDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

const PartnerLink = () => {
  const { ask } = useAdminTools();
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [couple, setCouple] = useState<Couple | null>(null);
  const [generating, setGenerating] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  const refresh = async () => {
    setLoadState("loading");
    try {
      const result = await loadCouple();
      setCouple(result);
      setLoadState("ready");
    } catch (error) {
      console.error("Error loading couple:", error);
      setLoadState("error");
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const code = await createInvite();
      if (!code) {
        toast.error("Couldn't generate an invite code. Please try again.");
        return;
      }
      await refresh();
    } catch (error) {
      console.error("Error generating invite:", error);
      toast.error("Couldn't generate an invite code. Please try again.");
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!couple) return;
    try {
      await navigator.clipboard.writeText(formatInviteCode(couple.inviteCode));
      toast.success("Code copied");
    } catch (error) {
      console.error("Error copying invite code:", error);
      toast.error("Couldn't copy the code. Select it and copy it yourself.");
    }
  };

  const handleUnlink = async () => {
    const yes = await ask({
      title: "Unlink from your partner?",
      body: "You both go back to your own accounts and can link again. Nothing is deleted, but things your partner made while linked go with them. Their own progress from before you linked was already removed at link time, and unlinking can't bring that back.",
      yes: "Unlink",
      no: "Stay linked",
      danger: true,
    });
    if (!yes) return;
    setUnlinking(true);
    try {
      const ok = await unlinkCouple();
      if (!ok) {
        toast.error("Couldn't unlink. Only the pair owner can, so check you're signed in as them.");
        return;
      }
      // Reload rather than refresh(): unlinking flips the scope of every
      // shared read back to solo, exactly like linking does in reverse, and
      // the rest of the app is still holding couple-scoped data.
      forgetLastStops(deviceStore());
      window.location.reload();
    } catch (error) {
      console.error("Error unlinking couple:", error);
      toast.error("Couldn't unlink. Please try again.");
    } finally {
      setUnlinking(false);
    }
  };

  const linked = couple !== null && couple.linkedAt !== null;
  const expired = couple !== null && !linked && isCodeExpired(couple);

  if (loadState === "loading") return <div className={sheetCls}><Loading>Checking the link…</Loading></div>;

  return (
    <div className={sheetCls}>
      {loadState === "error" ? (
        <SettingRow title="Couldn't load the partner link">
          <button type="button" className={cn(plainBtn, "shrink-0")} onClick={() => void refresh()}>
            <RefreshCw aria-hidden />
            Try again
          </button>
        </SettingRow>
      ) : linked ? (
        <SettingRow
          title={`Linked since ${formatLinkedDate(couple.linkedAt as string)}`}
          note="You share stamps, coupons, photos and the timeline."
        >
          <button type="button" className={cn(plainBtn, "shrink-0")} disabled={unlinking} onClick={() => void handleUnlink()}>
            {unlinking ? "Unlinking…" : "Unlink"}
          </button>
        </SettingRow>
      ) : couple ? (
        <div className="p-4 text-center">
          <p className="font-medium text-foreground">Send this code to your partner</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Whoever types it in joins your date. Your plans, stops, coupons, diary and photos become theirs too, and anything they set up or
            collected on their own is deleted.
          </p>
          <p className="my-3 select-all break-words font-mono text-3xl font-bold tracking-[0.2em] text-foreground">{formatInviteCode(couple.inviteCode)}</p>
          <p className="text-sm text-muted-foreground">{formatExpiry(couple.codeExpiresAt)}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {expired ? (
              <button type="button" className={primaryBtn} disabled={generating} onClick={() => void handleGenerate()}>
                <RefreshCw aria-hidden />
                {generating ? "Making one…" : "Make a new code"}
              </button>
            ) : (
              <button type="button" className={primaryBtn} onClick={() => void handleCopy()}>
                <Copy aria-hidden />
                Copy code
              </button>
            )}
            {!expired && (
              <button
                type="button"
                className={plainBtn}
                onClick={() => {
                  navigator.clipboard
                    .writeText(inviteLink(window.location.origin, couple.inviteCode))
                    .then(() => toast.success("Invite link copied"))
                    .catch(() => toast.error("Couldn't copy the link. Send the code instead."));
                }}
              >
                <Link2 aria-hidden />
                Copy invite link
              </button>
            )}
          </div>
        </div>
      ) : (
        <SettingRow title="Not linked yet" note="Set up your date first if you like. When you're ready, make a code and send it to your partner. They'll see everything you made.">
          <button type="button" className={cn(primaryBtn, "shrink-0")} disabled={generating} onClick={() => void handleGenerate()}>
            <Link2 aria-hidden />
            {generating ? "Making one…" : "Make a code"}
          </button>
        </SettingRow>
      )}
      {loadState === "ready" && !linked && (
        <LinkPartner
          variant="settings"
          className="rounded-none border-0 border-t"
          onLinked={() => {
            forgetLastStops(deviceStore());
            window.location.reload();
          }}
        />
      )}
    </div>
  );
};

export default PartnerLink;
