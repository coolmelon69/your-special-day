import { useEffect, useMemo, useState } from "react";
import { Archive, ArchiveRestore, CalendarHeart, Check, ChevronDown, Copy, Pencil, Plus, RotateCcw } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import ActionMenu, { type MenuItem } from "@/components/admin/kit/ActionMenu";
import { useAdminTools } from "@/components/admin/kit/AdminProvider";
import EditPanel from "@/components/admin/kit/EditPanel";
import { Field, Loading, SectionHead } from "@/components/admin/kit/Parts";
import { inputCls, plainBtn, primaryBtn } from "@/components/admin/kit/styles";
import { sameDraft } from "@/utils/adminItems";
import { resetAllStamps } from "@/utils/supabaseSync";
import StampsManager from "@/components/admin/StampsManager";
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

// eslint-disable-next-line react-refresh/only-export-components
export const formatPlanDate = (date: string | null): string => {
  if (!date) return "No date yet";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
};

/** The draft in the small form: a new plan, a copy, or a rename. */
type Draft =
  | { mode: "new"; name: string; date: string }
  | { mode: "copy"; sourceId: string; name: string; date: string }
  | { mode: "edit"; planId: string; name: string; date: string };

/** The dot that marks the plan she sees. */
export const LiveMark = ({ fresh }: { fresh?: boolean }) => (
  <span className="inline-flex items-center gap-1.5 font-medium text-[hsl(330_55%_42%)]">
    <motion.span
      className="h-2 w-2 rounded-full bg-rose"
      animate={fresh ? { boxShadow: ["0 0 0 0 hsl(330 60% 62% / 0.7)", "0 0 0 16px hsl(330 60% 62% / 0)"] } : undefined}
      transition={{ duration: 0.7, ease: "easeOut" }}
    />
    Live
  </span>
);

/**
 * Saved date plans, one at a time: the plan on screen, and the stops in it.
 * "All plans" switches between them, makes a new one and finds archived ones.
 */
const DatePlansManager = () => {
  const { reloadStampsFromCloud } = useAdventure();
  const { ask, leave } = useAdminTools();
  const [plans, setPlans] = useState<DatePlan[]>([]);
  const [liveId, setLiveId] = useState<string>(LEGACY_PLAN_ID);
  const [editingId, setEditingId] = useState<string>(LEGACY_PLAN_ID);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [openedWith, setOpenedWith] = useState<Draft | null>(null);
  /** The plan that just went live, so its mark can ring once. */
  const [justLive, setJustLive] = useState<string | null>(null);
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
      toast.error("Saved on this device only. Run the date plans SQL in Supabase so plans sync across devices.");
    }
    return ok;
  };

  const run = async (fn: () => Promise<void>) => {
    setIsBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setIsBusy(false);
    }
  };

  const openDraft = (next: Draft) => {
    setDraft(next);
    setOpenedWith(next);
  };

  const handleSaveDraft = () => {
    if (!draft) return;
    void run(async () => {
      if (draft.mode === "new") {
        const plan = createPlan({ name: draft.name, date: draft.date || null });
        if (await persist(plan)) toast.success("Saved");
        setEditingId(plan.id);
      } else if (draft.mode === "copy") {
        const source = plans.find((p) => p.id === draft.sourceId);
        if (!source) throw new Error("That plan is gone. Refresh and try again.");
        const copy = duplicatePlan(source, { name: draft.name, date: draft.date || null });
        if (await persist(copy)) toast.success("Saved");
        setEditingId(copy.id);
      } else {
        const plan = plans.find((p) => p.id === draft.planId);
        if (!plan) throw new Error("That plan is gone. Refresh and try again.");
        if (await persist(setPlanDate(renamePlan(plan, draft.name), draft.date || null))) toast.success("Saved");
      }
      setDraft(null);
    });
  };

  const handleMakeLive = (plan: DatePlan) =>
    run(async () => {
      if (plan.archived) throw new Error("Restore this plan before making it live.");
      const ok = await setLivePlan(plans, plan.id);
      setLiveId(plan.id);
      setJustLive(plan.id);
      if (ok) toast.success(`${plan.name} is live now`);
      else toast.error("Live on this device only. Run the date plans SQL in Supabase so both of you see it.");
      // Rebuild the journey she sees around the new plan.
      await reloadStampsFromCloud();
    });

  const handleArchive = (plan: DatePlan) =>
    run(async () => {
      if (plan.id === liveId) throw new Error("Make another plan live before archiving this one.");
      const ok = await persist(plan.archived ? unarchivePlan(plan) : archivePlan(plan));
      if (!ok) return;
      if (plan.archived) toast(`${plan.name} is back`);
      else {
        setEditingId(liveId);
        toast(`${plan.name} is archived. Find it under All plans`);
      }
    });

  const handleResetAll = async (plan: DatePlan) => {
    const ok = await ask({
      title: `Mark every stop in ${plan.name} as not collected?`,
      body: "Other plans stay as they are.",
      yes: "Mark all",
    });
    if (!ok) return;
    if (await resetAllStamps(plan.id)) toast("Every stamp in this plan can be collected again");
    else toast.error("Couldn't reset the stamps. Please try again.");
  };

  const handlePlanChange = async (plan: DatePlan) => {
    await persist(plan);
    if (plan.id === liveId) await reloadStampsFromCloud();
  };

  if (!editingPlan) return <Loading />;
  const livePlan = plans.find((p) => p.id === liveId);
  const isLive = editingPlan.id === liveId;
  const source = editingPlan.copiedFrom ? plans.find((p) => p.id === editingPlan.copiedFrom) : null;

  const planItems: MenuItem[] = [
    ...visible.map((plan) => ({
      id: `plan:${plan.id}`,
      label: plan.name,
      icon: plan.id === editingPlan.id ? Check : CalendarHeart,
      current: plan.id === editingPlan.id,
      end: plan.id === liveId ? <LiveMark /> : plan.archived ? "Archived" : undefined,
    })),
    { id: "new", label: "New plan", icon: Plus, rule: true },
    ...(archivedCount > 0
      ? [{ id: "archived", label: showArchived ? "Hide archived plans" : "Show archived plans", icon: Archive, end: archivedCount }]
      : []),
  ];

  const pickPlan = (id: string) => {
    if (id === "archived") setShowArchived((on) => !on);
    else if (id === "new") void leave(() => openDraft({ mode: "new", name: "", date: "" }));
    else void leave(() => {
      setDraft(null);
      setEditingId(id.slice("plan:".length));
    });
  };

  const pickAction = (id: string) => {
    const plan = editingPlan;
    if (id === "rename") void leave(() => openDraft({ mode: "edit", planId: plan.id, name: plan.name, date: plan.date ?? "" }));
    else if (id === "copy") void leave(() => openDraft({ mode: "copy", sourceId: plan.id, name: `${plan.name} (copy)`, date: "" }));
    else if (id === "archive") void handleArchive(plan);
    else if (id === "reset") void handleResetAll(plan);
  };

  return (
    <div>
      <SectionHead
        title={editingPlan.name}
        sub={
          <span className="flex flex-wrap items-center gap-x-2.5">
            {formatPlanDate(editingPlan.date)}
            {isLive && <LiveMark key={justLive ?? "live"} fresh={justLive === editingPlan.id} />}
            {editingPlan.archived && <span>Archived</span>}
            {source && <span>Copied from {source.name}</span>}
          </span>
        }
        side={
          <ActionMenu
            title={editingPlan.name}
            label="More for this plan"
            items={[
              { id: "rename", label: "Rename or change date", icon: Pencil },
              { id: "copy", label: "Copy to a new date", icon: Copy },
              ...(isLive
                ? []
                : [
                    editingPlan.archived
                      ? { id: "archive", label: "Restore", icon: ArchiveRestore }
                      : { id: "archive", label: "Archive", icon: Archive },
                  ]),
              { id: "reset", label: "Mark all stops as not collected", icon: RotateCcw, rule: true },
            ]}
            onPick={pickAction}
          />
        }
      />

      <div className="mt-3">
        <ActionMenu
          title="Date plans"
          align="start"
          items={planItems}
          onPick={pickPlan}
          trigger={
            <button type="button" className={plainBtn}>
              <CalendarHeart aria-hidden />
              All plans ({plans.length - archivedCount})
              <ChevronDown aria-hidden />
            </button>
          }
        />
      </div>

      {!isLive && (
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-rose/10 py-2.5 pl-4 pr-2.5 text-[15px] text-foreground">
          <p className="min-w-0 flex-[1_1_12rem]">
            {editingPlan.archived
              ? "This plan is archived. Restore it to use it again."
              : `She sees ${livePlan?.name ?? "another plan"}, not this one.`}
          </p>
          {editingPlan.archived ? (
            <button type="button" className={plainBtn} disabled={isBusy} onClick={() => void handleArchive(editingPlan)}>
              Restore
            </button>
          ) : (
            <button type="button" className={primaryBtn} disabled={isBusy} onClick={() => void leave(() => void handleMakeLive(editingPlan))}>
              Make live
            </button>
          )}
        </div>
      )}

      <StampsManager plan={editingPlan} onPlanChange={handlePlanChange} panelTaken={draft !== null} />

      <EditPanel
        open={draft !== null}
        title={draft?.mode === "edit" ? "Name and date" : draft?.mode === "copy" ? "Copy to a new date" : "New plan"}
        description="Name the plan and pick its date"
        onClose={() => setDraft(null)}
        form={
          draft
            ? {
                unsaved: openedWith !== null && !sameDraft(draft, openedWith),
                saving: isBusy,
                isNew: draft.mode !== "edit",
                saveLabel: draft.mode === "new" ? "Create" : draft.mode === "copy" ? "Copy plan" : "Save",
                onSave: handleSaveDraft,
                onDiscard: () => setDraft(openedWith),
              }
            : undefined
        }
      >
        {draft && (
          <>
            {draft.mode === "copy" && (
              <p className="text-sm text-muted-foreground">The copy keeps the same stops and order. Nothing in it is collected yet.</p>
            )}
            <Field label="Name" htmlFor="plan-name">
              <input id="plan-name" className={inputCls} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Anniversary 2027" required />
            </Field>
            <Field label="Date" htmlFor="plan-date" hint="You can leave this for later.">
              <input id="plan-date" type="date" className={inputCls} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
            </Field>
          </>
        )}
      </EditPanel>
    </div>
  );
};

export default DatePlansManager;
