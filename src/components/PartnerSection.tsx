import { ArrowRight, Heart } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { PartnerChoices } from "@/components/PartnerSetup";
import { useAdventure } from "@/contexts/AdventureContext";
import { usePartnerName } from "@/hooks/usePartnerName";
import { linkedSince } from "@/utils/linkedSince";

/** On the profile: who you're linked with, or both ways to get linked. */
const PartnerSection = () => {
  const { adminAccount, couple, isLinked } = useAdventure();
  const navigate = useNavigate();
  const partnerName = usePartnerName();

  // Until the couple is read, "not linked" would be a guess.
  if (!adminAccount.checked) return null;
  if (!isLinked) return <PartnerChoices onPick={(way) => navigate(`/partner?do=${way}`)} />;

  return (
    <Link
      to="/partner"
      className="flex items-center gap-4 rounded-2xl border border-border bg-card p-6 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-medium text-foreground">
          <Heart className="h-4 w-4 shrink-0 text-rose" aria-hidden />
          {partnerName ? `Linked with ${partnerName}` : "Linked with your partner"}
        </span>
        <span className="mt-1 block text-sm text-quiet">{linkedSince(couple?.linkedAt)}You share stamps, coupons, photos and the timeline.</span>
      </span>
      <ArrowRight className="h-[18px] w-[18px] shrink-0 text-primary" aria-hidden />
    </Link>
  );
};

export default PartnerSection;
