import PokeCoin from "@/components/PokeCoin";
import { cn } from "@/lib/utils";

/** A price, read out as "12 coins". */
const CoinPrice = ({ price, className }: { price: number | null; className?: string }) => (
  <span className={cn("inline-flex items-center gap-1 tabular-nums", className)}>
    <PokeCoin size={14} />
    {price ?? "?"}
    <span className="sr-only">{price === 1 ? " coin" : " coins"}</span>
  </span>
);

export default CoinPrice;
