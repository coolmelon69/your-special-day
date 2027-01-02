import PokeSprite from "@/components/PokeSprite";
import { AVATAR_PRESETS } from "@/utils/trainerCard";
import { cn } from "@/lib/utils";

/** The eight buddies, one of them picked. */
const BuddyPicker = ({ value, onChange }: { value: string; onChange: (id: string) => void }) => (
  <div role="group" aria-label="Buddy" className="grid grid-cols-4 gap-2 min-[360px]:gap-2.5">
    {AVATAR_PRESETS.map((buddy) => {
      const picked = buddy.id === value;
      return (
        <button
          key={buddy.id}
          type="button"
          aria-pressed={picked}
          onClick={() => onChange(buddy.id)}
          className={cn(
            "flex min-w-0 flex-col items-center gap-1 rounded-xl border bg-card px-0.5 py-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            picked ? "border-rose bg-rose-light/40 shadow-[inset_0_0_0_1px_hsl(var(--rose))]" : "border-border hover:border-primary",
          )}
        >
          <PokeSprite
            dex={buddy.dex}
            fallback={buddy.label[0]}
            className="h-10 w-10"
            fallbackClassName="rounded-full bg-primary-light font-serif text-lg font-semibold text-accent-foreground"
          />
          <span className={cn("text-xs", picked ? "text-foreground" : "text-quiet")}>{buddy.label}</span>
        </button>
      );
    })}
  </div>
);

export default BuddyPicker;
