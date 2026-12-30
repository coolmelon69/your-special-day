import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import LinkPartner from "@/components/LinkPartner";
import InviteCode from "@/components/InviteCode";
import { useAdventure } from "@/contexts/AdventureContext";
import { loadCoupleTeams } from "@/utils/couples";

/** On the profile: who you're linked with, or both ways to get linked. */
const PartnerSection = () => {
  const { adminAccount, couple, isLinked, refreshCouple } = useAdventure();
  const [partnerName, setPartnerName] = useState<string | null>(null);

  useEffect(() => {
    if (!isLinked) return;
    let cancelled = false;
    void loadCoupleTeams().then((team) => {
      if (!cancelled) setPartnerName(team?.find((member) => !member.isSelf)?.displayName ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [isLinked]);

  // Until the couple is read, "not linked" would be a guess.
  if (!adminAccount.checked) return null;

  if (isLinked) {
    const since = couple?.linkedAt
      ? new Date(couple.linkedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })
      : null;
    return (
      <div className="rounded-2xl border border-border bg-card p-6">
        <p className="flex items-center gap-2 font-medium text-foreground">
          <Heart className="h-4 w-4 shrink-0 text-rose" aria-hidden />
          {partnerName ? `Linked with ${partnerName}` : "Linked with your partner"}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {since ? `Since ${since}. ` : ""}You share stamps, coupons, photos and the timeline.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <InviteCode />
      <LinkPartner variant="settings" onLinked={refreshCouple} />
    </div>
  );
};

export default PartnerSection;
