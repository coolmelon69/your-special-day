import { cn } from "@/lib/utils";

interface CafeCardProps {
  rank: string;
  name: string;
  place: string;
  rating: string;
  className?: string;
}

const Rank = ({ children }: { children: string }) => (
  <div className="font-mono text-[9px] font-medium uppercase tracking-[0.1em] text-primary">{children}</div>
);

const Name = ({ children, className }: { children: string; className?: string }) => (
  <div className={cn("font-serif text-[21px] font-semibold leading-[1.1] text-foreground", className)}>{children}</div>
);

const Rating = ({ children }: { children: string }) => (
  <span className="rounded-full bg-rose-light px-[7px] py-0.5 font-mono text-[9.5px] font-medium text-launch-rose">{`${children} ★`}</span>
);

/** The café pinned to the hero. */
export const PinnedCafe = ({ rank, name, place, rating, className }: CafeCardProps) => (
  <div className={cn("w-[192px] rounded-[15px] border border-border bg-white px-[15px] py-[13px]", className)}>
    <div className="flex items-center justify-between">
      <Rank>{rank}</Rank>
      <Rating>{rating}</Rating>
    </div>
    <Name className="mt-[7px]">{name}</Name>
    <div className="mt-1 font-mono text-[9px] tracking-[0.05em] text-muted-foreground">{place}</div>
  </div>
);

/** One line of the ranked list. */
export const CafeRow = ({ rank, name, place, rating, className }: CafeCardProps) => (
  <div className={cn("flex items-center justify-between gap-3 rounded-[14px] border border-border bg-background px-4 py-[13px]", className)}>
    <div>
      <Rank>{rank}</Rank>
      <Name>{name}</Name>
      <div className="mt-[3px] font-mono text-[9.5px] tracking-[0.06em] text-muted-foreground">{place}</div>
    </div>
    <Rating>{rating}</Rating>
  </div>
);
