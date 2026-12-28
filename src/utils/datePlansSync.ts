/**
 * Saved date plans: Supabase (scoped like every shared table) with a
 * localStorage copy so the journey still opens offline.
 *
 * Table: date_plans — see sql/2026-12-19-date-plans.sql. Until that SQL has
 * been run, loads fail softly and the app behaves exactly as before: only the
 * original plan exists and it is live.
 */
import { supabase, isSupabaseAvailable } from "./supabaseClient";
import { currentScope, applyScope, scopeColumns, scopeConflict } from "./supabaseSync";
import { LEGACY_PLAN_ID, type DatePlan } from "./datePlans";

export type DatePlansState = {
  plans: DatePlan[];
  /** Id of the live plan; the original plan when none is marked. */
  liveId: string;
};

const CACHE_KEY = "date-plans-cache";

type DatePlanRow = {
  id: string;
  name: string;
  plan_date: string | null;
  stop_order: string[] | null;
  disabled_defaults: string[] | null;
  excluded_stops: string[] | null;
  archived: boolean | null;
  is_live: boolean | null;
  copied_from: string | null;
  created_at: string;
  updated_at: string;
};

const fromRow = (row: DatePlanRow): DatePlan => ({
  id: row.id,
  name: row.name,
  date: row.plan_date,
  stopOrder: row.stop_order ?? [],
  disabledDefaults: row.disabled_defaults ?? [],
  excludedStops: row.excluded_stops ?? [],
  archived: row.archived ?? false,
  copiedFrom: row.copied_from,
  createdAt: new Date(row.created_at).getTime(),
  updatedAt: new Date(row.updated_at).getTime(),
});

const readCache = (): DatePlansState => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DatePlansState;
      if (Array.isArray(parsed.plans) && typeof parsed.liveId === "string") return parsed;
    }
  } catch {
    // Private mode or corrupt JSON: fall through to the default.
  }
  return { plans: [], liveId: LEGACY_PLAN_ID };
};

const writeCache = (state: DatePlansState) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or unavailable; Supabase still holds the truth.
  }
};

/** The saved plans go with the account: the next person on this phone starts without them. */
export const forgetDatePlans = (): void => {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // no storage, no copy
  }
};

/** Read every saved plan for this scope and which one is live. Not ok when they couldn't be read. */
export const loadDatePlansResult = async (): Promise<{ ok: true; data: DatePlansState } | { ok: false }> => {
  if (!isSupabaseAvailable() || !supabase) return { ok: false };
  const scope = await currentScope();
  if (!scope) return { ok: false };

  try {
    const { data, error } = await applyScope(supabase.from("date_plans").select("*"), scope).order(
      "created_at",
      { ascending: true },
    );
    if (error) {
      // Most often: the table hasn't been created yet.
      console.warn("Could not load date plans:", error.message);
      return { ok: false };
    }
    const rows = (data ?? []) as DatePlanRow[];
    const state: DatePlansState = {
      plans: rows.map(fromRow),
      liveId: rows.find((r) => r.is_live)?.id ?? LEGACY_PLAN_ID,
    };
    writeCache(state);
    return { ok: true, data: state };
  } catch (error) {
    console.warn("Error loading date plans:", error);
    return { ok: false };
  }
};

/** The same, or this device's copy when they can't be read. */
export const loadDatePlans = async (): Promise<DatePlansState> => {
  const read = await loadDatePlansResult();
  return read.ok ? read.data : readCache();
};

/** Save one plan (insert or update). Keeps the local copy in step. */
export const saveDatePlan = async (plan: DatePlan, liveId: string): Promise<boolean> => {
  const cache = readCache();
  writeCache({
    plans: [...cache.plans.filter((p) => p.id !== plan.id), plan],
    liveId,
  });

  if (!isSupabaseAvailable() || !supabase) return false;
  const scope = await currentScope();
  if (!scope) return false;

  try {
    const { error } = await supabase.from("date_plans").upsert(
      [
        {
          ...scopeColumns(scope),
          id: plan.id,
          name: plan.name,
          plan_date: plan.date,
          stop_order: plan.stopOrder,
          disabled_defaults: plan.disabledDefaults,
          excluded_stops: plan.excludedStops ?? [],
          archived: plan.archived,
          is_live: plan.id === liveId,
          copied_from: plan.copiedFrom,
          created_at: new Date(plan.createdAt).toISOString(),
          updated_at: new Date(plan.updatedAt).toISOString(),
        },
      ],
      { onConflict: scopeConflict(scope, "id") },
    );
    if (error) {
      console.error("Error saving date plan:", error);
      return false;
    }
    return true;
  } catch (error) {
    console.error("Error in saveDatePlan:", error);
    return false;
  }
};

/**
 * Make one plan live. Every other saved plan is marked not live, so there is
 * only ever one. The plan itself must already be saved (or be the original).
 */
export const setLivePlan = async (plans: DatePlan[], liveId: string): Promise<boolean> => {
  const cache = readCache();
  writeCache({ plans: cache.plans.length ? cache.plans : plans, liveId });

  if (!isSupabaseAvailable() || !supabase) return false;
  const scope = await currentScope();
  if (!scope) return false;

  try {
    const { error: clearError } = await applyScope(
      supabase.from("date_plans").update({ is_live: false }).neq("id", liveId),
      scope,
    );
    if (clearError) {
      console.error("Error clearing live plan:", clearError);
      return false;
    }
    const target = plans.find((p) => p.id === liveId);
    if (!target) return true;
    return await saveDatePlan(target, liveId);
  } catch (error) {
    console.error("Error in setLivePlan:", error);
    return false;
  }
};
