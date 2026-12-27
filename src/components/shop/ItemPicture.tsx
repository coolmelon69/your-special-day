import { ART_ATTRS, TINTS, artMarkup, tintOf } from "@/utils/customItemArt";
import { isCustomSlug } from "@/utils/customItems";
import { cn } from "@/lib/utils";

/** One of the twelve drawings. The markup is a constant from customItemArt.ts:
 *  the icon and tint only choose which one. */
export const ItemArt = ({ icon, tint, size }: { icon: unknown; tint: unknown; size: number }) => (
  <svg
    {...ART_ATTRS}
    width={size}
    height={size}
    className="block shrink-0"
    aria-hidden
    dangerouslySetInnerHTML={{ __html: artMarkup(icon, tint) }}
  />
);

interface ItemPictureProps {
  item: { slug: string; icon?: string | null; tint?: string | null };
  /** PokéAPI sprite, for a standard item. */
  spriteUrl?: string | null;
  box: number;
  art: number;
  dim?: boolean;
  className?: string;
}

/** An item's picture on its little plinth: a drawing for the couple's own
 *  items, the usual sprite for standard ones. */
const ItemPicture = ({ item, spriteUrl, box, art, dim, className }: ItemPictureProps) => {
  const custom = isCustomSlug(item.slug);
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-xl",
        !custom && "bg-accent",
        dim && "opacity-60 grayscale",
        className,
      )}
      style={{ width: box, height: box, background: custom ? TINTS[tintOf(item.tint)].plinth : undefined }}
      aria-hidden
    >
      {custom ? (
        <ItemArt icon={item.icon} tint={item.tint} size={art} />
      ) : spriteUrl ? (
        <img src={spriteUrl} alt="" style={{ width: art, height: art, imageRendering: "pixelated" }} />
      ) : (
        <span className="rounded-md bg-muted" style={{ width: art, height: art }} />
      )}
    </span>
  );
};

export default ItemPicture;
