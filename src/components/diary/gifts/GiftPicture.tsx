import { BOX_ART, GIFT_ART, PARCEL_ART } from "@/utils/giftArt";
import { giftByKey } from "@/utils/gifts";
import { cn } from "@/lib/utils";

interface GiftPictureProps {
  /** A gift's key. Null, or one this version has no picture for, is the parcel. */
  gift: string | null;
  className?: string;
}

/** The one place a gift is drawn. What it looks like is in utils/giftArt.ts. */
export const GiftPicture = ({ gift, className }: GiftPictureProps) => {
  const known = giftByKey(gift);
  return (
    <svg
      viewBox="0 0 200 200"
      aria-hidden="true"
      className={cn("block", className)}
      // Constant drawings from giftArt.ts, never anything typed.
      dangerouslySetInnerHTML={{ __html: known ? GIFT_ART[known.key].drawing : PARCEL_ART }}
    />
  );
};

/** The opened box a gift stands on. */
export const GiftBox = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 320 120" aria-hidden="true" className={cn("block", className)} dangerouslySetInnerHTML={{ __html: BOX_ART }} />
);
