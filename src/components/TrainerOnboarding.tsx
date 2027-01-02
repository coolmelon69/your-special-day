import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import BuddyPicker from "@/components/setup/BuddyPicker";
import { ScreenTitle, setupButton, setupField, setupLink } from "@/components/setup/parts";
import { AVATAR_PRESETS, TEAMS } from "@/utils/trainerCard";
import { NAME_LIMIT, isFutureDay } from "@/utils/profileDetails";
import { cn } from "@/lib/utils";

export interface TrainerOnboardingData {
  displayName: string;
  birthday: string;
  trainerName: string;
  avatarId: string;
  teamId: string;
}

interface TrainerOnboardingProps {
  onSubmit: (data: TrainerOnboardingData) => void;
  isSubmitting: boolean;
  /** Keeps a half-finished setup apart from another account's on the same phone. */
  userId?: string | null;
  /** Why the last save didn't go through, shown above the buttons. */
  error?: string | null;
}

const SCREENS = 2;

type Draft = Partial<TrainerOnboardingData & { index: number }>;
const draftKey = (userId?: string | null) => `trainer-setup:${userId ?? ""}`;
const readDraft = (userId?: string | null): Draft => {
  try {
    return JSON.parse(sessionStorage.getItem(draftKey(userId)) || "{}") ?? {};
  } catch {
    return {};
  }
};

/** First-time setup: who you are, then how your card looks. */
const TrainerOnboarding = ({ onSubmit, isSubmitting, userId, error }: TrainerOnboardingProps) => {
  const reduceMotion = useReducedMotion();
  const [draft] = useState(() => readDraft(userId));
  const [displayName, setDisplayName] = useState(draft.displayName ?? "");
  const [trainerName, setTrainerName] = useState(draft.trainerName ?? "");
  const [avatarId, setAvatarId] = useState<string>(draft.avatarId ?? AVATAR_PRESETS[0].id);
  const [teamId, setTeamId] = useState<string>(draft.teamId ?? TEAMS[0].id);
  const [birthday, setBirthday] = useState(draft.birthday ?? "");
  const named = displayName.trim().length > 0 && trainerName.trim().length > 0;
  // A draft can be from when this was six screens.
  const [index, setIndex] = useState(named ? Math.min(draft.index ?? 0, SCREENS - 1) : 0);

  useEffect(() => {
    try {
      sessionStorage.setItem(draftKey(userId), JSON.stringify({ index, displayName, birthday, trainerName, avatarId, teamId }));
    } catch {
      // No storage (private window): the answers just aren't kept.
    }
  }, [userId, index, displayName, birthday, trainerName, avatarId, teamId]);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  /** A birthday in the future is a typo, not a birthday. */
  const futureBirthday = isFutureDay(birthday, today);
  const canAdvance = (index === 0 ? named : named && !futureBirthday) && !isSubmitting;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAdvance) return;
    if (index === 0) {
      setIndex(1);
      return;
    }
    onSubmit({ displayName: displayName.trim(), birthday, trainerName: trainerName.trim(), avatarId, teamId });
  };

  // A short slide the way the reader is travelling: a page turn, not a carousel.
  const shift = reduceMotion ? 0 : index === 0 ? -24 : 24;

  return (
    <main className="setup fixed inset-0 z-[100] overflow-y-auto overflow-x-hidden bg-background">
      <div className="mx-auto flex min-h-full max-w-md flex-col px-6 pb-5 pt-8">
        <div className="flex items-center gap-3">
          <div className="flex flex-1 gap-1.5" aria-hidden>
            {[0, 1].map((i) => (
              <span key={i} className={cn("h-[3px] flex-1 rounded-full transition-colors duration-300", i <= index ? "bg-primary" : "bg-border")} />
            ))}
          </div>
          <span className="font-mono text-xs tabular-nums text-quiet">
            {index + 1} / {SCREENS}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col pt-7">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={index}
              initial={{ opacity: 0, x: shift }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              {index === 0 ? (
                <>
                  <ScreenTitle eyebrow="Set up your profile">
                    What should we <em>call you</em>?
                  </ScreenTitle>
                  <p className="mt-2.5 leading-relaxed text-quiet">Two quick screens, then you're in. You can change your details later on your Profile.</p>

                  <label htmlFor="displayName" className="mt-7 block text-sm font-semibold text-foreground">
                    Your name
                  </label>
                  <input
                    id="displayName"
                    type="text"
                    autoComplete="given-name"
                    maxLength={NAME_LIMIT}
                    aria-describedby="displayName-hint"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className={cn(setupField, "mt-2")}
                  />
                  <p id="displayName-hint" className="mt-2 text-sm text-quiet">
                    Only you and your partner see it.
                  </p>

                  <label htmlFor="trainerName" className="mt-6 block text-sm font-semibold text-foreground">
                    Card nickname
                  </label>
                  <input
                    id="trainerName"
                    type="text"
                    maxLength={NAME_LIMIT}
                    aria-describedby="trainerName-hint"
                    value={trainerName}
                    onChange={(e) => setTrainerName(e.target.value)}
                    className={cn(setupField, "mt-2")}
                  />
                  <p id="trainerName-hint" className="mt-2 text-sm text-quiet">
                    Printed on your trainer card. Make it fun.
                  </p>
                </>
              ) : (
                <>
                  <ScreenTitle eyebrow="Set up your profile">
                    Pick a <em>buddy</em> and a team
                  </ScreenTitle>

                  <p className="mb-2.5 mt-5 text-quiet">
                    <span className="font-semibold text-foreground">Buddy</span> · rides along on your card
                  </p>
                  <BuddyPicker value={avatarId} onChange={setAvatarId} />

                  <p className="mb-2.5 mt-7 text-quiet">
                    <span className="font-semibold text-foreground">Team</span> · sets your card colour
                  </p>
                  <div role="group" aria-label="Team" className="grid gap-2.5">
                    {TEAMS.map((team) => {
                      const picked = team.id === teamId;
                      return (
                        <button
                          key={team.id}
                          type="button"
                          aria-pressed={picked}
                          onClick={() => setTeamId(team.id)}
                          className={cn(
                            "flex items-center gap-3.5 rounded-xl border px-3.5 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            picked ? "border-primary bg-accent shadow-[inset_0_0_0_1px_hsl(var(--primary))]" : "border-border bg-card hover:border-primary",
                          )}
                        >
                          <span aria-hidden className="h-10 w-10 shrink-0 rounded-lg" style={{ background: `color-mix(in srgb, ${team.accent} 28%, white)` }} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold text-foreground">{team.name}</span>
                            <span className="block font-serif text-[17px] italic leading-snug text-quiet">{team.motto}</span>
                          </span>
                          {picked && <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden />}
                        </button>
                      );
                    })}
                  </div>

                  <label htmlFor="birthday" className="mt-7 block text-foreground">
                    <span className="font-semibold">Birthday</span> <span className="text-quiet">(optional)</span>
                  </label>
                  <input
                    id="birthday"
                    type="date"
                    max={today}
                    aria-describedby="birthday-hint"
                    value={birthday}
                    onChange={(e) => setBirthday(e.target.value)}
                    className={cn(setupField, "mt-2")}
                  />
                  <p id="birthday-hint" className={cn("mt-2 text-sm", futureBirthday ? "text-destructive" : "text-quiet")}>
                    {futureBirthday ? "That date hasn't happened yet. Check the year." : "Skip it if you like. You can add it later on your Profile."}
                  </p>
                </>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-auto pt-8">
            {error && index === 1 && !isSubmitting && (
              <p role="alert" className="mb-4 text-sm text-destructive">
                {error}
              </p>
            )}
            {index === 0 ? (
              <button type="submit" disabled={!canAdvance} className={cn(setupButton.primary, "w-full")}>
                Next
                <ArrowRight aria-hidden />
              </button>
            ) : (
              <div className="flex gap-3">
                <button type="button" onClick={() => setIndex(0)} disabled={isSubmitting} className={setupButton.plain}>
                  <ArrowLeft aria-hidden />
                  Back
                </button>
                <button type="submit" disabled={!canAdvance} className={cn(setupButton.rose, "flex-1")}>
                  {isSubmitting ? "Saving…" : "Finish setup"}
                  {!isSubmitting && <ArrowRight aria-hidden />}
                </button>
              </div>
            )}
            <p className="mt-4 text-center">
              <a href="/privacy" target="_blank" rel="noopener" className={setupLink}>
                Privacy and deleting your account
              </a>
            </p>
          </div>
        </form>
      </div>
    </main>
  );
};

export default TrainerOnboarding;
