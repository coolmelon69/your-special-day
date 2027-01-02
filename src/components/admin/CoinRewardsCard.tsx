/**
 * The dials on the coin economy: what she earns, and how often the good stuff
 * turns up. The other half of the shelf: that sets what things cost, this sets
 * what she has to spend on them.
 *
 * Two groups, because the rows behave differently. The payouts are
 * one-per-thing bounties `award_coins` settles; the drops are what a
 * checkpoint hands over, and the rare chance isn't money at all, it is the
 * odds the client rolls against. All are rows in `coin_rewards`, saved
 * together from one bar.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Empty, GroupLabel, Loading, SaveBar, SettingRow } from "@/components/admin/kit/Parts";
import { numCls, sheetCls } from "@/components/admin/kit/styles";
import {
  DEFAULT_REWARDS,
  PAGE_REWARD,
  PAYABLE_KINDS,
  REWARD_LABELS,
  loadCoinRewards,
  saveCoinReward,
  type RewardKey,
  type SaveRewardResult,
} from "@/utils/coinRewards";

/** The two rows `claim_drop` reads. Split out of the settings so the odds row,
 *  which is a percent and needs a slider, isn't forced through a coin input. */
const DROP_PAYOUT_KEYS: RewardKey[] = ["drop_common", "drop_rare"];

/**
 * The odds in the words an admin actually thinks in. "15%" is the number being
 * saved; "about 1 stop in 7" is the thing they were trying to decide.
 */
const oddsBlurb = (percent: number): string => {
  if (percent <= 0) return "Never. Only the last checkpoint comes up rare.";
  if (percent >= 100) return "Every checkpoint comes up rare.";
  return `About 1 checkpoint in ${Math.round(100 / percent)} comes up rare.`;
};

const refusal = (result: Exclude<SaveRewardResult, "ok">, key: RewardKey): string => {
  const { name } = REWARD_LABELS[key];
  if (result === "no-table") return "The coin rewards aren't set up in the database yet. Run sql/2026-08-29-coin-rewards.sql in Supabase.";
  if (result === "no-row" && key === PAGE_REWARD) return `"${name}" isn't in the database yet. Run sql/diary-gifts/2027-01-02-diary-gifts.sql in Supabase, then try again.`;
  if (result === "no-row") return `"${name}" isn't in the database yet. Run sql/2026-08-30-drop-tuning.sql in Supabase, then try again.`;
  if (result === "forbidden") return "Payouts open for changes once you've made an invite code, under Partner and coins.";
  return `Couldn't save "${name}". Please try again.`;
};

const CoinRewardsCard = () => {
  /** null means the table isn't there, see `loadCoinRewards`. */
  const [amounts, setAmounts] = useState<Record<string, number> | null>(null);
  const [loading, setLoading] = useState(true);
  /** Raw field text, so a field can sit empty mid-edit without snapping to 0. */
  const [drafts, setDrafts] = useState<Partial<Record<RewardKey, string>>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadCoinRewards().then((rows) => {
      setAmounts(rows);
      setLoading(false);
    });
  }, []);

  const valueOf = (key: RewardKey): number => amounts?.[key] ?? DEFAULT_REWARDS[key];
  const changed = (Object.keys(drafts) as RewardKey[]).filter((key) => drafts[key] !== String(valueOf(key)));
  const edit = (key: RewardKey, text: string) => setDrafts((current) => ({ ...current, [key]: text }));

  const handleSave = async () => {
    // The column carries the same check. Refusing here keeps a typo from
    // becoming a round trip that fails with a constraint name in the console.
    const wrong = changed.find((key) => !/^\d+$/.test(drafts[key]!.trim()) || Number(drafts[key]) > 100);
    if (wrong) {
      toast.error(`${REWARD_LABELS[wrong].name} has to be a whole number between 0 and 100.`);
      return;
    }
    setSaving(true);
    const results = await Promise.all(
      changed.map(async (key) => ({ key, amount: Number(drafts[key]), result: await saveCoinReward(key, Number(drafts[key])) })),
    );
    const kept = results.filter((r) => r.result === "ok");
    setAmounts((current) => ({ ...(current ?? {}), ...Object.fromEntries(kept.map((r) => [r.key, r.amount])) }));
    // What didn't save, or changed meanwhile, stays in its box, so nothing typed is lost.
    setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !kept.some((r) => r.key === key && current[r.key] === drafts[r.key]))));
    setSaving(false);
    const failed = results.find((r) => r.result !== "ok");
    if (failed && failed.result !== "ok") toast.error(refusal(failed.result, failed.key));
    else toast.success("Saved");
  };

  if (loading) return <Loading />;

  const row = (key: RewardKey) => (
    <SettingRow key={key} title={REWARD_LABELS[key].name} note={REWARD_LABELS[key].blurb} htmlFor={`pay-${key}`}>
      <input
        id={`pay-${key}`}
        type="number"
        inputMode="numeric"
        min={0}
        max={100}
        className={numCls}
        value={drafts[key] ?? String(valueOf(key))}
        onChange={(e) => edit(key, e.target.value)}
      />
    </SettingRow>
  );
  const rareChance = Number(drafts.rare_chance ?? valueOf("rare_chance"));

  return (
    <div>
      {!amounts && (
        <div className="mt-3">
          <Empty>
            Couldn't read the payouts, so these are the defaults and saving may not stick. If this is the first time, run
            sql/2026-08-29-coin-rewards.sql and sql/2026-08-30-drop-tuning.sql in Supabase.
          </Empty>
        </div>
      )}

      <GroupLabel note="In coins">Payouts</GroupLabel>
      <div className={sheetCls}>{[...PAYABLE_KINDS, PAGE_REWARD].map(row)}</div>
      <p className="mt-2 text-sm text-muted-foreground">Raising a number doesn't pay again for what's already been earned. 0 switches one off.</p>

      <GroupLabel note="At stops with a location">Checkpoint drops</GroupLabel>
      <div className={sheetCls}>
        {DROP_PAYOUT_KEYS.map(row)}
        <div className="px-4 py-3.5">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="pay-rare_chance" className="font-medium text-foreground">
              {REWARD_LABELS.rare_chance.name}
            </label>
            <span className="font-mono text-foreground">{rareChance}%</span>
          </div>
          <input
            id="pay-rare_chance"
            type="range"
            min={0}
            max={100}
            step={1}
            value={rareChance}
            aria-describedby="rare-chance-odds"
            onChange={(e) => edit("rare_chance", e.target.value)}
            className="h-11 w-full cursor-pointer accent-primary"
          />
          <p id="rare-chance-odds" className="text-sm text-muted-foreground">
            {oddsBlurb(rareChance)} New odds count from your partner's next page load.
          </p>
        </div>
      </div>

      <SaveBar unsaved={changed.length > 0} saving={saving} onSave={() => void handleSave()} onDiscard={() => setDrafts({})} />
    </div>
  );
};

export default CoinRewardsCard;
