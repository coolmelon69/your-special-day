import { useEffect, useMemo, useState } from "react";
import { CalendarHeart, Copy, Pencil, Archive, ArchiveRestore, Radio, Plus, X, Check, ListChecks } from "lucide-react";
import StampsManager from "@/components/admin/StampsManager";
import { Pill } from "@/components/editorial";
import { useAdventure } from "@/contexts/AdventureContext";
import { getAdminSettings } from "@/utils/adminStorage";
import {
  LEGACY_PLAN_ID,
  archivePlan,
  createPlan,
  duplicatePlan,
  renamePlan,
  setPlanDate,
  sortPlans,
  unarchivePlan,
  withLegacyPlan,
  type DatePlan,
} from "@/utils/datePlans";
import { loadDatePlans, saveDatePlan, setLivePlan } from "@/utils/datePlansSync";

const inputCls =
  "w-full px-3 py-2 text-sm rounded-[10px] border border-border bg-card text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition";
const labelCls = "block text-xs font-medium text-muted-foreground mb-1.5";
const btnCls =
  "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[10px] border border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-colors disabled:opacity-40 disabled:pointer-events-none";
const primaryBtnCls =
  "inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-[10px] bg-primary text-primary-foreground hover:brightness-95 transition-all disabled:opacity-50";

const formatPlanDate = (date: string | null): string => {
  if (!date) return "No date yet";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

/** The draft in the small form: a new plan, a copy, or a rename. */
type Draft =
  | { mode: "new"; name: string; date: string }
  | { mode: "copy"; sourceId: string; name: string; date: string }
  | { mode: "edit"; planId: string; name: string; date: string };

/**
 * Saved date plans: one journey of stops per plan, reusable later.
 * Pick which plan is live, copy an old plan onto a new date, and edit the
 * stops of whichever plan is selected in the list below.
 */
const DatePlansManager = () => {
  const { reloadStampsFromCloud } = useAdventure();
  const [plans, setPlans] = useState<DatePlan[]>([]);
  const [liveId, setLiveId] = useState<string>(LEGACY_PLAN_ID);
  const [editingId, setEditingId] = useState<string>(LEGACY_PLAN_ID);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const load = async () => {
    const [state, settings] = await Promise.all([loadDatePlans(), getAdminSettings().catch(() => ({}))]);
    const all = withLegacyPlan(state.plans, settings as { stampOrder?: string[]; disabledDefaultStamps?: string[] });
    setPlans(all);
    setLiveId(all.some((p) => p.id === state.liveId) ? state.liveId : LEGACY_PLAN_ID);
    return all;
  };

  useEffect(() => {
    load().then((all) => {
      // Start on the live plan, so the stops list below matches what she sees.
      setEditingId((current) => (all.some((p) => p.id === current) ? current : LEGACY_PLAN_ID));
    });
  }, []);

  useEffect(() => {
    setEditingId(liveId);
  }, [liveId]);

  const sorted = useMemo(() => sortPlans(plans), [plans]);
  const visible = showArchived ? sorted : sorted.filter((p) => !p.archived);
  const archivedCount = plans.filter((p) => p.archived).length;
  const editingPlan = plans.find((p) => p.id === editingId) ?? plans[0] ?? null;

  const persist = async (plan: DatePlan) => {
    const ok = await saveDatePlan(plan, liveId);
    setPlans((current) => [...current.filter((p) => p.id !== plan.id), plan]);
    if (!ok) {
      setError(
        "Saved on this device only. Run the date plans SQL in Supabase so plans sync across devices.",
      );
    }
    return ok;
  };

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setIsBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleSubmitDraft = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    void run(async () => {
      if (draft.mode === "new") {
        const plan = createPlan({ name: draft.name, date: draft.date || null });
        await persist(plan);
        setEditingId(plan.id);
      } else if (draft.mode === "copy") {
        const source = plans.find((p) => p.id === draft.sourceId);
        if (!source) throw new Error("That plan is gone. Refresh and try again.");
        const copy = duplicatePlan(source, { name: draft.name, date: draft.date || null });
        await persist(copy);
        setEditingId(copy.id);
      } else {
        const plan = plans.find((p) => p.id === draft.planId);
        if (!plan) throw new Error("That plan is gone. Refresh and try again.");
        await persist(setPlanDate(renamePlan(plan, draft.name), draft.date || null));
      }
      setDraft(null);
    });
  };

  const handleMakeLive = (plan: DatePlan) =>
    run(async () => {
      if (plan.archived) throw new Error("Restore this plan before making it live.");
      const ok = await setLivePlan(plans, plan.id);
      setLiveId(plan.id);
      if (!ok) setError("Live on this device only. Run the date plans SQL in Supabase so both of you see it.");
      // Rebuild the journey she sees around the new plan.
      await reloadStampsFromCloud();
    });

  const handleArchive = (plan: DatePlan) =>
    run(async () => {
      if (plan.id === liveId) throw new Error("Make another plan live before archiving this one.");
      await persist(plan.archived ? unarchivePlan(plan) : archivePlan(plan));
    });

  const handlePlanChange = async (plan: DatePlan) => {
    await persist(plan);
    if (plan.id === liveId) await reloadStampsFromCloud();
  };

  return (
    <div className="space-y-8">
      <section>
        <div className="flex items-center justify-between gap-3 mb-2">
          <h2 className="font-serif text-2xl font-bold text-foreground flex items-center gap-2">
            <CalendarHeart className="w-6 h-6 text-rose" />
            Date plans <span className="text-muted-foreground">({plans.length - archivedCount})</span>
          </h2>
          <button
            type="button"
            className={primaryBtnCls}
            onClick={() => setDraft({ mode: "new", name: "", date: "" })}
            disabled={isBusy}
          >
            <Plus className="w-4 h-4" />
            New plan
          </button>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          Each plan is its own day of stops with its own stamps and photos. Copy an old plan onto a new date
          to reuse it, and pick which one is live for her. Past plans are archived, never deleted.
        </p>

        {draft && (
          <form
            onSubmit={handleSubmitDraft}
            className="mb-4 p-4 rounded-xl border border-primary/30 bg-primary/5 grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end"
          >
            <div>
              <label className={labelCls} htmlFor="plan-name">
                {draft.mode === "copy" ? "Name for the copy" : "Plan name"}
              </label>
              <input
                id="plan-name"
                className={inputCls}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="Anniversary 2027"
                autoFocus
                required
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="plan-date">
                Date (optional)
              </label>
              <input
                id="plan-date"
                type="date"
                className={inputCls}
                value={draft.date}
                onChange={(e) => setDraft({ ...draft, date: e.target.value })}
              />
            </div>
            <div className="flex gap-2">
              <button type="submit" className={primaryBtnCls} disabled={isBusy || !draft.name.trim()}>
                <Check className="w-4 h-4" />
                {draft.mode === "new" ? "Create" : draft.mode === "copy" ? "Copy plan" : "Save"}
              </button>
              <button type="button" className={btnCls} onClick={() => setDraft(null)}>
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
            </div>
          </form>
        )}

        {error && (
          <p role="alert" className="mb-4 text-sm text-destructive">
            {error}
          </p>
        )}

        <ul className="space-y-2">
          {visible.map((plan) => {
            const isLive = plan.id === liveId;
            const isEditing = plan.id === editingPlan?.id;
            const source = plan.copiedFrom ? plans.find((p) => p.id === plan.copiedFrom) : null;
            return (
              <li
                key={plan.id}
                className={`p-3 rounded-xl border transition-colors ${
                  isEditing ? "border-primary bg-primary/5" : "border-border bg-card"
                } ${plan.archived ? "opacity-60" : ""}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">{plan.name}</span>
                  {isLive && (
                    <Pill variant="done" icon={<Radio />}>
                      Live
                    </Pill>
                  )}
                  {plan.archived && <Pill variant="tag">Archived</Pill>}
                  <span className="text-xs text-muted-foreground">{formatPlanDate(plan.date)}</span>
                  {source && <span className="text-xs text-muted-foreground">· copied from {source.name}</span>}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" className={btnCls} onClick={() => setEditingId(plan.id)} disabled={isEditing}>
                    <ListChecks className="w-3.5 h-3.5" />
                    {isEditing ? "Editing stops" : "Edit stops"}
                  </button>
                  {!isLive && !plan.archived && (
                    <button type="button" className={btnCls} onClick={() => handleMakeLive(plan)} disabled={isBusy}>
                      <Radio className="w-3.5 h-3.5" />
                      Make live
                    </button>
                  )}
                  <button
                    type="button"
                    className={btnCls}
                    onClick={() => setDraft({ mode: "copy", sourceId: plan.id, name: `${plan.name} (copy)`, date: "" })}
                    disabled={isBusy}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy to new date
                  </button>
                  <button
                    type="button"
                    className={btnCls}
                    onClick={() => setDraft({ mode: "edit", planId: plan.id, name: plan.name, date: plan.date ?? "" })}
                    disabled={isBusy}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Rename
                  </button>
                  {!isLive && (
                    <button type="button" className={btnCls} onClick={() => handleArchive(plan)} disabled={isBusy}>
                      {plan.archived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                      {plan.archived ? "Restore" : "Archive"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {archivedCount > 0 && (
          <button
            type="button"
            className="mt-3 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
            onClick={() => setShowArchived((v) => !v)}
          >
            {showArchived ? "Hide archived plans" : `Show ${archivedCount} archived plan${archivedCount === 1 ? "" : "s"}`}
          </button>
        )}
      </section>

      {editingPlan && (
        <section className="border-t border-border pt-6">
          <p className="text-xs font-medium text-muted-foreground mb-3">
            Stops in <span className="text-foreground">{editingPlan.name}</span>
            {editingPlan.id === liveId ? " (live)" : ""}.{" "}
            {editingPlan.id === LEGACY_PLAN_ID
              ? "Reordering changes only this plan. Hiding a custom stop here hides it in every plan."
              : "Reordering and hiding here change only this plan."}
          </p>
          <StampsManager key={editingPlan.id} plan={editingPlan} onPlanChange={handlePlanChange} />
        </section>
      )}
    </div>
  );
};

export default DatePlansManager;
