import { MOODS } from "@/types/diary";
import type { MoodKey } from "@/types/diary";
import { cn } from "@/lib/utils";

interface MoodPickerProps {
  value: MoodKey | null;
  onChange: (mood: MoodKey | null) => void;
}

/**
 * The six fixed moods, in the order `MOODS` declares them — that order is the
 * contract the testids (`diary-mood-<key>`) and the `mood` check constraint
 * share, so the list is never re-sorted or filtered here.
 *
 * Picking the selected mood again clears it: mood is optional on an entry, and
 * a picker with no way back to "none" would make it feel required.
 */
const MoodPicker = ({ value, onChange }: MoodPickerProps) => (
  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
    {MOODS.map((mood) => {
      const selected = value === mood.key;
      return (
        <button
          key={mood.key}
          type="button"
          data-testid={`diary-mood-${mood.key}`}
          aria-pressed={selected}
          onClick={() => onChange(selected ? null : mood.key)}
          className={cn(
            "flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-[10px] border px-1.5 py-2.5 transition-gentle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            selected
              ? "border-rose bg-rose/10 text-rose"
              : "border-border text-muted-foreground hover:border-foreground hover:text-foreground"
          )}
        >
          <span className="text-lg leading-none" aria-hidden>
            {mood.emoji}
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.1em]">{mood.label}</span>
        </button>
      );
    })}
  </div>
);

export default MoodPicker;
