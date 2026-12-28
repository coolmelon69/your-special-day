import { useEffect, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useAdminTools } from "@/components/admin/kit/AdminProvider";
import EditPanel from "@/components/admin/kit/EditPanel";
import ItemList, { type ListItem } from "@/components/admin/kit/ItemList";
import { BigSwitch, Field, GroupLabel, SaveBar, SectionHead, SettingRow } from "@/components/admin/kit/Parts";
import { inputCls, labelCls, numCls, quietBtn, sheetCls } from "@/components/admin/kit/styles";
import { useAdventure } from "@/contexts/AdventureContext";
import { useAllCafePlaces, useCafeCategories } from "@/hooks/useCafes";
import { cn } from "@/lib/utils";
import { sameDraft } from "@/utils/adminItems";
import { computeAchievements } from "@/utils/cafeAchievements";
import { saveCoupleSettings } from "@/utils/supabaseSync";
import {
  DEFAULT_TRAINER_CONFIG,
  TIER_COLORS,
  TIER_COLOR_CLASSES,
  collectedStampXp,
  computeTrainerStats,
  validateTrainerConfig,
  type LevelTier,
  type TrainerCardConfig,
} from "@/utils/trainerCard";

type Weights = TrainerCardConfig["weights"];

const WEIGHT_FIELDS: { key: keyof Weights; label: string; hint: string }[] = [
  { key: "badge", label: "Badge", hint: "Cafe achievement" },
  { key: "stamp", label: "Stamp", hint: "Unless a stop has its own number" },
  { key: "visit", label: "Visit", hint: "Cafe marked visited" },
  { key: "rareItem", label: "Rare item", hint: "From a checkpoint" },
];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const colours = (tier: Pick<LevelTier, "color">) => TIER_COLOR_CLASSES[tier.color] ?? TIER_COLOR_CLASSES.rose;

/** Admin, Trainer ranks: the couple's own trainer card switch, what earns XP and where each rank starts. */
const TrainerLevelsManager = () => {
  const { trainerConfig, trainerConfigReady, setTrainerConfig, trainerCardEnabled, setTrainerCardEnabled, itineraryState, profile } = useAdventure();
  const { ask, leave } = useAdminTools();
  /** Null until a number is typed, so a config that arrives late is adopted. */
  const [typed, setTyped] = useState<Weights | null>(null);
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState(false);
  /** The rank on the panel, by its place on the ladder. */
  const [openRank, setOpenRank] = useState<number | null>(null);
  const [rank, setRank] = useState<LevelTier | null>(null);

  const weights = typed ?? trainerConfig.weights;
  const tiers = useMemo(() => [...trainerConfig.tiers].sort((a, b) => a.minXp - b.minXp), [trainerConfig.tiers]);
  const saved = openRank === null ? null : tiers[openRank] ?? null;
  // The ladder with the open rank as it is being typed.
  const tiersNow = tiers.map((tier, i) => (i === openRank && rank ? rank : tier));

  useEffect(() => {
    if (typed && sameDraft(typed, trainerConfig.weights)) setTyped(null);
  }, [typed, trainerConfig.weights]);

  // The preview runs on your own real numbers, so the ladder is judged
  // against actual progress rather than a made-up trainer.
  const categories = useCafeCategories();
  const places = useAllCafePlaces();
  const badges = computeAchievements(categories.data ?? [], places.data ?? []).filter((a) => a.unlocked).length;
  const collected = itineraryState.filter((i) => i.isPast);
  const visits = (places.data ?? []).filter((p) => p.status === "visited").length;
  const rareItems = (profile?.items ?? []).filter((item) => item.rarity === "rare").length;
  const draft: TrainerCardConfig = { ...trainerConfig, weights, tiers: tiersNow };
  const preview = computeTrainerStats(badges, collected.length, visits, draft, rareItems, collectedStampXp(collected, draft));
  const progress =
    preview.xpForNextLevel === null ? 100 : Math.min(100, Math.round((preview.xpIntoLevel / (preview.xpForNextLevel || 1)) * 100));

  /** One write for everything on the row, per-stamp XP carried through. */
  const persist = async (next: TrainerCardConfig, done: string): Promise<boolean> => {
    const problem = validateTrainerConfig(next);
    if (problem) {
      toast.error(problem);
      return false;
    }
    // Saving now would put the standard ranks over their own.
    if (!trainerConfigReady) {
      toast.error("Your ranks haven't loaded yet. Reload the page and try again.");
      return false;
    }
    setSaving(true);
    try {
      if (!(await saveCoupleSettings({ trainerConfig: next }))) {
        toast.error("Couldn't save the ranks. Please try again.");
        return false;
      }
      setTrainerConfig(next);
      toast.success(done);
      return true;
    } catch (error) {
      console.error("Error saving trainer levels:", error);
      toast.error("Couldn't save the ranks. Please try again.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  /** Flip now, put it back if the save is refused. */
  const flipCard = async (next: boolean) => {
    setSwitching(true);
    setTrainerCardEnabled(next);
    if (!(await saveCoupleSettings({ trainerCardEnabled: next }))) {
      setTrainerCardEnabled(!next);
      toast.error("Couldn't save that. Please try again.");
    }
    setSwitching(false);
  };

  const showRank = (index: number | null, from = tiers) => {
    setOpenRank(index);
    setRank(index === null ? null : { ...from[index] });
  };
  const patchRank = (changes: Partial<LevelTier>) => setRank((current) => current && { ...current, ...changes });

  const handleSaveRank = async (next: boolean) => {
    if (openRank === null) return;
    const ladder = [...tiersNow].sort((a, b) => a.minXp - b.minXp);
    if (!(await persist({ ...trainerConfig, tiers: ladder }, "Saved"))) return;
    showRank(next && ladder[openRank + 1] ? openRank + 1 : null, ladder);
  };

  const handleSaveWeights = async () => {
    if (await persist({ ...trainerConfig, weights }, "Saved")) setTyped(null);
  };

  const handleReset = () =>
    leave(async () => {
      showRank(null);
      setTyped(null);
      const yes = await ask({
        title: "Go back to the original numbers?",
        body: "The XP numbers and the ranks' names, icons and colours are replaced. Stops with their own XP keep it.",
        yes: "Go back",
        danger: true,
      });
      if (yes) await persist({ ...structuredClone(DEFAULT_TRAINER_CONFIG), stampXp: trainerConfig.stampXp }, "The original numbers are back");
    });

  return (
    <div>
      <SectionHead title="Trainer ranks" sub="What earns XP and where each rank starts, for the two of you." />

      <div className={cn(sheetCls, "mt-5")}>
        <SettingRow title="Trainer card" note="Your Profile page, with a card for each of you. Off hides it from you both." htmlFor="trainer-card">
          <BigSwitch id="trainer-card" checked={trainerCardEnabled} disabled={switching} onCheckedChange={(next) => void flipCard(next)} />
        </SettingRow>
      </div>

      <GroupLabel>XP for each</GroupLabel>
      <div className={sheetCls}>
        {WEIGHT_FIELDS.map(({ key, label, hint }) => (
          <SettingRow key={key} title={label} note={hint} htmlFor={`weight-${key}`}>
            <input
              id={`weight-${key}`}
              type="number"
              min={0}
              inputMode="numeric"
              className={numCls}
              value={weights[key] ?? 0}
              onChange={(e) => setTyped({ ...weights, [key]: Number(e.target.value) })}
            />
          </SettingRow>
        ))}
      </div>
      <SaveBar unsaved={typed !== null} saving={saving} onSave={() => void handleSaveWeights()} onDiscard={() => setTyped(null)} />

      <GroupLabel>Ranks</GroupLabel>
      <ItemList
        label="Ranks"
        items={tiers.map(
          (tier, i): ListItem => ({
            id: String(i),
            title: tier.name || "Unnamed",
            picture: tier.icon,
            facts: [
              <span className="inline-flex items-center gap-1.5">
                <span className={cn("h-2.5 w-2.5 rounded-full", colours(tier).bg)} aria-hidden />
                {colours(tier).label}
              </span>,
              preview.level === tiersNow[i].name && "You're here",
            ],
            value: <span className="font-mono text-muted-foreground">{tier.minXp} XP</span>,
          }),
        )}
        selectedId={openRank === null ? null : String(openRank)}
        onOpen={(id) => id !== String(openRank) && void leave(() => showRank(Number(id)))}
      />

      <GroupLabel note="With the numbers above">Where you are now</GroupLabel>
      <div className={cn(sheetCls, "p-4")}>
        <div className="flex items-baseline justify-between gap-3">
          <p className={cn("font-medium", colours({ color: preview.levelColor }).text)}>
            {preview.levelIcon} {preview.level}
          </p>
          <p className="font-mono text-sm text-foreground">{preview.xp} XP</p>
        </div>
        <div className="my-2.5 h-2 overflow-hidden rounded-full border-0 bg-foreground/10">
          <div
            className={cn("h-full transition-[width] duration-300 motion-reduce:transition-none", colours({ color: preview.levelColor }).bg)}
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="border-0 text-sm text-muted-foreground">
          {preview.xpForNextLevel === null ? "Top rank" : `${preview.xpForNextLevel - preview.xpIntoLevel} XP to ${preview.nextLevel}`}.{" "}
          {[plural(badges, "badge"), plural(collected.length, "stamp"), plural(visits, "visit"), plural(rareItems, "rare item")].join(", ")}.
        </p>
      </div>
      <button type="button" className={cn(quietBtn, "mt-4 px-2")} onClick={() => void handleReset()}>
        <RotateCcw aria-hidden />
        Back to the original numbers
      </button>

      <EditPanel
        open={openRank !== null}
        title={saved?.name || "Rank"}
        description="Change this rank, then save"
        onClose={() => showRank(null)}
        form={{
          unsaved: Boolean(rank && saved && !sameDraft(rank, saved)),
          saving,
          onSave: (next) => void handleSaveRank(next),
          onDiscard: () => setRank(saved && { ...saved }),
          hasNext: openRank !== null && openRank < tiers.length - 1,
        }}
      >
        {rank && (
          <>
            <div className="grid grid-cols-[5.25rem_1fr] gap-3">
              <Field label="Icon" htmlFor="rank-icon">
                <input
                  id="rank-icon"
                  className={`${inputCls} text-center text-2xl`}
                  value={rank.icon}
                  maxLength={2}
                  onChange={(e) => patchRank({ icon: e.target.value })}
                />
              </Field>
              <Field label="Name" htmlFor="rank-name">
                <input id="rank-name" className={inputCls} value={rank.name} onChange={(e) => patchRank({ name: e.target.value })} required />
              </Field>
            </div>
            <Field label="Starts at this much XP" htmlFor="rank-xp" hint="The first rank starts at 0, and no two can share a number.">
              <input
                id="rank-xp"
                type="number"
                min={0}
                inputMode="numeric"
                className={inputCls}
                value={rank.minXp}
                onChange={(e) => patchRank({ minXp: Number(e.target.value) })}
              />
            </Field>
            <div>
              <p className={labelCls} id="rank-colour">
                Colour
              </p>
              <div role="group" aria-labelledby="rank-colour" className="flex flex-wrap gap-2">
                {TIER_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={TIER_COLOR_CLASSES[color].label}
                    aria-pressed={rank.color === color}
                    onClick={() => patchRank({ color })}
                    className={cn(
                      "grid h-12 w-12 place-items-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      rank.color === color ? "bg-accent ring-2 ring-inset ring-primary" : "hover:bg-muted/60",
                    )}
                  >
                    <span className={cn("h-6 w-6 rounded-full", TIER_COLOR_CLASSES[color].bg)} />
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </EditPanel>
    </div>
  );
};

export default TrainerLevelsManager;
