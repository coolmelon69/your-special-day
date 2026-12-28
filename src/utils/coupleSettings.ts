/**
 * What a couple decides for itself in the admin panel: its ranks and XP, its
 * trainer card switch, and which built-in stops and coupons it hides. One row
 * per couple in `couple_settings`, filed under whoever set the couple up.
 *
 * Pure, so `node src/utils/coupleSettings.check.ts` can test it. Reading and
 * saving live in supabaseSync.ts.
 */
import { DEFAULT_TRAINER_CONFIG, type TrainerCardConfig } from "./trainerCard.ts";

export interface CoupleSettings {
  trainerConfig: TrainerCardConfig;
  trainerCardEnabled: boolean;
  disabledDefaultStamps: string[];
  disabledDefaultCoupons: number[];
}

/** The row as the database holds it. A missing or null column means "not chosen". */
export interface CoupleSettingsRow {
  trainer_config?: TrainerCardConfig | null;
  trainer_card_enabled?: boolean | null;
  disabled_default_stamps?: string[] | null;
  disabled_default_coupons?: number[] | null;
}

/** The built-in stops and coupons hidden for a couple that hasn't chosen. */
export type HiddenDefaults = Pick<CoupleSettings, "disabledDefaultStamps" | "disabledDefaultCoupons">;

export const resolveCoupleSettings = (row: CoupleSettingsRow | null, starter: HiddenDefaults | null): CoupleSettings => ({
  trainerConfig: row?.trainer_config?.tiers?.length ? row.trainer_config : DEFAULT_TRAINER_CONFIG,
  trainerCardEnabled: row?.trainer_card_enabled ?? true,
  disabledDefaultStamps: row?.disabled_default_stamps ?? starter?.disabledDefaultStamps ?? [],
  disabledDefaultCoupons: row?.disabled_default_coupons ?? starter?.disabledDefaultCoupons ?? [],
});

/** Only the columns being changed, so saving one thing never rewrites another. */
export const coupleSettingsColumns = (changes: Partial<CoupleSettings>): CoupleSettingsRow => {
  const row: CoupleSettingsRow = {};
  if (changes.trainerConfig !== undefined) row.trainer_config = changes.trainerConfig;
  if (changes.trainerCardEnabled !== undefined) row.trainer_card_enabled = changes.trainerCardEnabled;
  if (changes.disabledDefaultStamps !== undefined) row.disabled_default_stamps = changes.disabledDefaultStamps;
  if (changes.disabledDefaultCoupons !== undefined) row.disabled_default_coupons = changes.disabledDefaultCoupons;
  return row;
};

/**
 * The config with one stop's XP set, or cleared when `xp` is null. Hands back
 * the same object when nothing changes, so a save can be skipped. `oldKey` is
 * the key the stop had before a rename.
 */
export const withStampXp = (config: TrainerCardConfig, key: string, xp: number | null, oldKey?: string): TrainerCardConfig => {
  const before = config.stampXp ?? {};
  const after = { ...before };
  if (oldKey) delete after[oldKey];
  if (xp === null) delete after[key];
  else after[key] = xp;
  const same = Object.keys(after).length === Object.keys(before).length && Object.entries(after).every(([k, v]) => before[k] === v);
  return same ? config : { ...config, stampXp: after };
};
