import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { REACTIONS } from "@/types/diary";
import type { DiaryEntry, ReactionKey } from "@/types/diary";
import { ownReaction, reactionCounts } from "@/utils/diaryValidation";
import { cn } from "@/lib/utils";

interface ReactionBarProps {
  entry: DiaryEntry;
  currentUserId: string | null;
  onToggle: (entryId: string, key: ReactionKey) => Promise<void>;
}

/** What each mark means out loud, for the button's accessible name. */
const REACTION_LABELS: Record<ReactionKey, string> = {
  heart: "Love this",
  laugh: "Made me laugh",
  wow: "Wow",
  teary: "Got me",
  fire: "Fire",
};

/**
 * One mark per person per entry, changeable — so the five buttons are a radio
 * set that can also be emptied, not five independent toggles.
 *
 * The tapped state is held locally until the server's answer arrives, because
 * a reaction that takes a network round trip to light up reads as a dropped
 * tap. If the write rejects, the local answer is dropped and the row falls
 * back to what the server actually holds.
 */
const ReactionBar = ({ entry, currentUserId, onToggle }: ReactionBarProps) => {
  const settled = currentUserId ? ownReaction(entry, currentUserId) : null;
  const [pending, setPending] = useState<ReactionKey | null | undefined>(undefined);
  const mine = pending !== undefined ? pending : settled;
  const counts = reactionCounts(entry);

  // The server caught up (or the entry was replaced) — stop overriding it.
  useEffect(() => {
    setPending(undefined);
  }, [settled, entry.id]);

  const handleToggle = (key: ReactionKey) => {
    if (!currentUserId) return;
    setPending(mine === key ? null : key);
    void onToggle(entry.id, key).catch(() => setPending(undefined));
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {REACTIONS.map((reaction) => {
        const isMine = mine === reaction.key;
        // The optimistic answer has to move the count too, or the number
        // argues with the button that just lit up.
        const drift =
          pending === undefined
            ? 0
            : (isMine ? 1 : 0) - (settled === reaction.key ? 1 : 0);
        const count = Math.max(0, counts[reaction.key] + drift);

        return (
          <motion.button
            key={reaction.key}
            type="button"
            data-testid={`diary-react-${reaction.key}`}
            aria-pressed={isMine}
            aria-label={REACTION_LABELS[reaction.key]}
            onClick={() => handleToggle(reaction.key)}
            whileTap={{ scale: 0.9 }}
            transition={{ type: "spring", stiffness: 500, damping: 26 }}
            className={cn(
              "inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border px-2.5 transition-gentle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isMine
                ? "border-rose bg-rose/10 text-rose"
                : count > 0
                  ? "border-border text-foreground hover:border-foreground"
                  : "border-transparent text-muted-foreground hover:border-border"
            )}
          >
            <span className={cn("text-base leading-none", !isMine && count === 0 && "opacity-60")} aria-hidden>
              {reaction.emoji}
            </span>
            {count > 0 && (
              <span className="font-mono text-[11px] leading-none tracking-wide">{count}</span>
            )}
          </motion.button>
        );
      })}
    </div>
  );
};

export default ReactionBar;
