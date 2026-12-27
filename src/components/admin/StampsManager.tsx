import { useEffect, useRef, useState } from "react";
import { LocateFixed, MapPin } from "lucide-react";
import { toast } from "sonner";
import ActionMenu from "@/components/admin/kit/ActionMenu";
import { useAdminTools } from "@/components/admin/kit/AdminProvider";
import EditPanel from "@/components/admin/kit/EditPanel";
import ItemList, { actionItems, type ListItem } from "@/components/admin/kit/ItemList";
import { BigSwitch, Empty, Field, Fold, ListTools, Loading } from "@/components/admin/kit/Parts";
import { toastUndo } from "@/components/admin/kit/toastUndo";
import { inputCls, labelCls, plainBtn } from "@/components/admin/kit/styles";
import { rowActions, sameDraft, type RowActionId } from "@/utils/adminItems";
import { countLine } from "@/utils/adminSections";
import type { CustomStamp } from "@/types/admin";
import {
  getAllCustomStamps,
  addCustomStamp,
  updateCustomStamp,
  deleteCustomStamp,
  getAdminSettings,
  updateAdminSettings,
} from "@/utils/adminStorage";
import { sprites, initialItinerary } from "@/components/TimelineSection";
import type { ItineraryItem } from "@/components/TimelineSection";
import { loadCustomStampsResult, loadGlobalAdminSettings, resetStamp, customStampKeyColumnReady } from "@/utils/supabaseSync";
import { frozenKeyForEdit, keyForNewStamp } from "@/utils/stopKey";
import { saveCustomStampsToIndexedDB } from "@/utils/adminStorage";
import { getCurrentUser } from "@/utils/auth";
import { useAdventure } from "@/contexts/AdventureContext";
import { stampKeyOf, type TrainerCardConfig } from "@/utils/trainerCard";
import { syncTrainerCardConfig } from "@/utils/supabaseSync";
import { isSiteOwner } from "@/utils/couples";
import { LEGACY_PLAN_ID, planProgressKey, setPlanStops, type DatePlan } from "@/utils/datePlans";
import { duplicateStampDraft, insertAfter, carryStampXp } from "@/utils/duplicateAdminItems";

const AVAILABLE_SPRITES = Object.keys(sprites);

type StampListItem =
  | { type: "default"; stamp: ItineraryItem; id: string }
  | { type: "custom"; stamp: CustomStamp; id: string };

function buildOrderedStampList(
  allDefaults: ItineraryItem[],
  stamps: CustomStamp[],
  stampOrder: string[]
): StampListItem[] {
  const defaultByTitle = new Map(allDefaults.map((s) => [s.title, s]));
  const customById = new Map(stamps.map((s) => [s.id, s]));
  const result: StampListItem[] = [];
  const seen = new Set<string>();
  if (stampOrder.length > 0) {
    for (const key of stampOrder) {
      if (key.startsWith("default:")) {
        const title = key.slice(8);
        const stamp = defaultByTitle.get(title);
        if (stamp) {
          result.push({ type: "default", stamp, id: key });
          seen.add(key);
        }
      } else if (key.startsWith("custom:")) {
        const id = key.slice(7);
        const stamp = customById.get(id);
        if (stamp) {
          result.push({ type: "custom", stamp, id: key });
          seen.add(key);
        }
      }
    }
  }
  for (const s of allDefaults) {
    const key = `default:${s.title}`;
    if (!seen.has(key)) {
      result.push({ type: "default", stamp: s, id: key });
      seen.add(key);
    }
  }
  for (const s of stamps) {
    const key = `custom:${s.id}`;
    if (!seen.has(key)) {
      result.push({ type: "custom", stamp: s, id: key });
      seen.add(key);
    }
  }
  return result;
}

/** The stop form. Text throughout, so a field can sit half-typed. */
interface StopForm {
  time: string;
  title: string;
  description: string;
  sprite: string;
  latitude: string;
  longitude: string;
  radius: string;
  is_secret: boolean;
  xp: string;
}

const EMPTY_FORM: StopForm = {
  time: "",
  title: "",
  description: "",
  sprite: "coffee",
  latitude: "",
  longitude: "",
  radius: "100",
  is_secret: false,
  xp: "",
};

/** What the panel shows: a new stop, a copy of one, or one from the list. */
type Panel = { mode: "new" } | { mode: "copy"; sourceKey: string } | { mode: "item"; id: string };

const Sprite = ({ name }: { name: string }) => {
  const SpriteComponent = sprites[name];
  return (
    <span className="block h-8 w-8">{SpriteComponent ? <SpriteComponent isActive={false} isPast={false} /> : <span className="text-sm">?</span>}</span>
  );
};

type StampsManagerProps = {
  /** The date plan whose stops, order and visibility this list edits.
   *  The original plan (or none) edits the shared admin settings, as before. */
  plan?: DatePlan | null;
  /** Called after a plan's stops change, with the saved plan. */
  onPlanChange?: (plan: DatePlan) => Promise<void> | void;
  /** True while the plan's own panel is open, so only one shows at a time. */
  panelTaken?: boolean;
};

const StampsManager = ({ plan = null, onPlanChange, panelTaken = false }: StampsManagerProps = {}) => {
  const isLegacyPlan = !plan || plan.id === LEGACY_PLAN_ID;
  const { trainerConfig, setTrainerConfig } = useAdventure();
  const { ask, leave } = useAdminTools();
  // Per-stamp XP is saved in the whole-site trainer config, so only the site
  // owner sees and sets it (critical issue #2). False until checked.
  const [siteOwner, setSiteOwner] = useState(false);
  useEffect(() => {
    let cancelled = false;
    isSiteOwner().then((owner) => {
      if (!cancelled) setSiteOwner(owner);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [stamps, setStamps] = useState<CustomStamp[]>([]);
  const [disabledDefaultStamps, setDisabledDefaultStamps] = useState<string[]>([]);
  const [stampOrder, setStampOrder] = useState<string[]>([]);
  /** "custom:<id>" stops this plan leaves out (only for plans other than the original). */
  const [excludedStops, setExcludedStops] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [reordering, setReordering] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [form, setForm] = useState<StopForm>(EMPTY_FORM);
  /** What the form held when it opened, to tell whether anything changed. */
  const [openedWith, setOpenedWith] = useState<StopForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  /** Only the newest load may fill the list: a slow one started for another plan must not. */
  const loadRun = useRef(0);
  const latestToggle = useRef<(id: string) => Promise<void>>(async () => {});

  useEffect(() => {
    setPanel(null);
    setReordering(false);
    setIsLoading(true);
    loadData();
    // Reload when the admin switches which plan they're editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan?.id]);

  useEffect(() => {
    if (panelTaken) setPanel(null);
  }, [panelTaken]);

  /** Save a change to this plan's stops (plans other than the original). */
  const savePlanStops = async (stops: { stopOrder?: string[]; disabledDefaults?: string[]; excludedStops?: string[] }) => {
    if (!plan || isLegacyPlan) return;
    await onPlanChange?.(setPlanStops(plan, stops));
  };

  const loadData = async () => {
    const run = ++loadRun.current;
    const stale = () => run !== loadRun.current;
    try {
      // Load from IndexedDB first (fast, local)
      const [loadedStamps, settings] = await Promise.all([
        getAllCustomStamps(),
        getAdminSettings(),
      ]);
      
      if (stale()) return;

      // Update UI immediately with local data
      setStamps(loadedStamps);
      if (isLegacyPlan) {
        setDisabledDefaultStamps(settings.disabledDefaultStamps || []);
        setStampOrder(settings.stampOrder ?? []);
        setExcludedStops([]);
      } else {
        setDisabledDefaultStamps(plan.disabledDefaults);
        setStampOrder(plan.stopOrder);
        setExcludedStops(plan.excludedStops ?? []);
      }
      setIsLoading(false);
      
      // Background sync from Supabase (non-blocking)
      // This will update the UI if there's newer data, but won't block initial render
      const user = await getCurrentUser();
      if (user) {
        try {
          const stampsResult = await loadCustomStampsResult();
          if (stale()) return;
          if (stampsResult.ok) {
            // Supabase is authoritative (even if empty) -> clear stale cache
            await saveCustomStampsToIndexedDB(stampsResult.data);
            setStamps(stampsResult.data);
          }
          
          // Also refresh global visibility settings in background
          // Global settings apply to all users, not per-user
          const globalSettings = isLegacyPlan ? await loadGlobalAdminSettings() : null;
          if (globalSettings && !stale()) {
            setDisabledDefaultStamps(globalSettings.disabledDefaultStamps || []);
          }
        } catch (syncError) {
          // Silently fail - we already have local data displayed
          console.warn("Background sync failed (using local data):", syncError);
        }
      } else {
        // Even if user is not logged in, try to load global settings
        // (they're public and don't require auth)
        try {
          const globalSettings = isLegacyPlan ? await loadGlobalAdminSettings() : null;
          if (globalSettings && !stale()) {
            setDisabledDefaultStamps(globalSettings.disabledDefaultStamps || []);
          }
        } catch (syncError) {
          // Silently fail - we already have local data displayed
          console.warn("Background sync of global settings failed (using local data):", syncError);
        }
      }
    } catch (error) {
      console.error("Error loading stamps data:", error);
      setIsLoading(false);
    }
  };

  /* One switch, two stores. A default stamp has no row of its own, so its
     hidden state lives in the shared `disabledDefaultStamps` list; a custom one
     carries `hidden` on the row itself. The row hands back the item and gets
     the right write. */
  const handleToggleVisibility = async (item: StampListItem): Promise<boolean> => {
    if (!isLegacyPlan) {
      // In a saved plan, hiding only leaves the stop out of this plan.
      if (item.type === "custom") {
        const ref = `custom:${item.stamp.id}`;
        const next = excludedStops.includes(ref)
          ? excludedStops.filter((r) => r !== ref)
          : [...excludedStops, ref];
        setExcludedStops(next);
        await savePlanStops({ excludedStops: next });
      } else {
        const title = item.stamp.title;
        const next = disabledDefaultStamps.includes(title)
          ? disabledDefaultStamps.filter((t) => t !== title)
          : [...disabledDefaultStamps, title];
        setDisabledDefaultStamps(next);
        await savePlanStops({ disabledDefaults: next });
      }
      return true;
    }
    if (item.type === "custom") {
      const stamp = item.stamp;
      const next = !stamp.hidden;
      setStamps((prev) => prev.map((s) => (s.id === stamp.id ? { ...s, hidden: next } : s)));
      try {
        await updateCustomStamp({ ...stamp, hidden: next });
      } catch (error) {
        console.error("Error toggling custom stamp visibility:", error);
        toast.error("Couldn't change that. Please try again.");
        await loadData();
        return false;
      }
      return true;
    }
    return handleToggleDefaultStamp(item.stamp.title);
  };

  const handleToggleDefaultStamp = async (title: string): Promise<boolean> => {
    try {
      const settings = await getAdminSettings();
      const currentDisabled = settings.disabledDefaultStamps || [];
      const newDisabled = currentDisabled.includes(title)
        ? currentDisabled.filter((t) => t !== title)
        : [...currentDisabled, title];

      setDisabledDefaultStamps(newDisabled);
      await updateAdminSettings({ disabledDefaultStamps: newDisabled });

      try {
        const globalSettings = await loadGlobalAdminSettings();
        if (globalSettings) {
          const live = globalSettings.disabledDefaultStamps || [];
          setDisabledDefaultStamps(live);
          // This list is shared by the whole site, so the server turns down
          // anyone but the site owner without raising an error.
          if (live.includes(title) !== newDisabled.includes(title)) {
            toast.error("Only the site owner can hide built-in stops in this plan. You can hide them in a new plan.");
            return false;
          }
        }
      } catch (verifyError) {
        console.warn("Could not reload global settings after update:", verifyError);
      }
      return true;
    } catch (error) {
      console.error("Error toggling default stamp:", error);
      toast.error("Couldn't change that. Please try again.");
      try {
        const globalSettings = await loadGlobalAdminSettings();
        if (globalSettings) {
          setDisabledDefaultStamps(globalSettings.disabledDefaultStamps || []);
        } else {
          const settings = await getAdminSettings();
          setDisabledDefaultStamps(settings.disabledDefaultStamps || []);
        }
      } catch (reloadError) {
        console.error("Error reloading settings after error:", reloadError);
      }
      return false;
    }
  };

  const orderedItems = buildOrderedStampList(initialItinerary, stamps, stampOrder);
  const isItemHidden = (item: StampListItem) =>
    item.type === "default"
      ? disabledDefaultStamps.includes(item.stamp.title)
      : Boolean(item.stamp.hidden) || excludedStops.includes(`custom:${item.stamp.id}`);

  const storedXp = (stamp: StampListItem["stamp"]) => String(trainerConfig.stampXp?.[stampKeyOf(stamp)] ?? "");

  const formFor = (item: StampListItem): StopForm => ({
    time: item.stamp.time,
    title: item.stamp.title,
    description: item.stamp.description,
    sprite: item.stamp.sprite,
    latitude: item.stamp.location?.latitude.toString() || "",
    longitude: item.stamp.location?.longitude.toString() || "",
    radius: item.stamp.location?.radius.toString() || "100",
    is_secret: item.type === "custom" ? item.stamp.is_secret || false : false,
    xp: storedXp(item.stamp),
  });

  const show = (next: Panel, form: StopForm) => {
    setPanel(next);
    setForm(form);
    setOpenedWith(form);
  };
  const openItem = (item: StampListItem) => show({ mode: "item", id: item.id }, formFor(item));
  const close = () => setPanel(null);
  const patch = (changes: Partial<StopForm>) => setForm((current) => ({ ...current, ...changes }));

  const shown = panel?.mode === "item" ? orderedItems.find((i) => i.id === panel.id) ?? null : null;
  const editingStamp = shown?.type === "custom" ? shown.stamp : null;
  const builtIn = shown?.type === "default";

  /* Copy opens the form already filled in from the original. Nothing is saved
     until Save. Progress and XP are keyed by time+title, so the copy's title is
     kept unique; it starts uncollected, keeps the original's XP, and lands
     right under the original in this plan's order. */
  const openCopy = (item: StampListItem) => {
    const draft = duplicateStampDraft(item.stamp, [...initialItinerary, ...stamps]);
    const xpMap = carryStampXp(trainerConfig.stampXp, stampKeyOf(item.stamp), stampKeyOf(draft));
    const draftXp = xpMap[stampKeyOf(draft)];
    show(
      { mode: "copy", sourceKey: item.id },
      {
        time: draft.time,
        title: draft.title,
        description: draft.description,
        sprite: draft.sprite,
        latitude: draft.location?.latitude.toString() || "",
        longitude: draft.location?.longitude.toString() || "",
        radius: draft.location?.radius.toString() || "100",
        is_secret: draft.is_secret,
        xp: draftXp === undefined ? "" : String(draftXp),
      },
    );
  };

  const handleDelete = async (item: StampListItem) => {
    if (item.type !== "custom") return;
    const ok = await ask({
      title: `Delete ${item.stamp.title}?`,
      body: "It goes from every plan that uses it. To leave it out of this plan only, hide it instead.",
      yes: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteCustomStamp(item.stamp.id);
      close();
      await loadData();
      toast(`Deleted ${item.stamp.title}`);
    } catch (error) {
      console.error("Error deleting stamp:", error);
      toast.error("Couldn't delete that stop. Please try again.");
    }
  };

  const handleReset = async (item: StampListItem) => {
    const ok = await ask({
      title: `Mark ${item.stamp.title} as not collected?`,
      body: "The stamp can be collected again.",
      yes: "Mark it",
    });
    if (!ok) return;
    const done = await resetStamp(planProgressKey(plan ?? { id: LEGACY_PLAN_ID }, item.stamp));
    if (done) toast(`${item.stamp.title} can be collected again`);
    else toast.error("Couldn't reset that stamp. Please try again.");
  };

  const handleHide = async (item: StampListItem) => {
    const wasHidden = isItemHidden(item);
    if (!(await handleToggleVisibility(item))) return;
    toastUndo(wasHidden ? `${item.stamp.title} is showing again` : `${item.stamp.title} is hidden`, () => void latestToggle.current(item.id));
  };
  /* Undo can be tapped after other changes, so it looks the stop up again
     instead of replaying the lists it was made with. */
  latestToggle.current = async (id) => {
    const item = orderedItems.find((i) => i.id === id);
    if (item) await handleToggleVisibility(item);
  };

  const saveOrder = async (next: string[]) => {
    setStampOrder(next);
    if (isLegacyPlan) await updateAdminSettings({ stampOrder: next });
    else await savePlanStops({ stopOrder: next });
  };

  const handleAction = (id: string, action: RowActionId) => {
    const item = orderedItems.find((i) => i.id === id);
    if (!item) return;
    if (action === "hide" || action === "show") void handleHide(item);
    else if (action === "copy") void leave(() => openCopy(item));
    else if (action === "reset") void handleReset(item);
    else if (action === "delete") void handleDelete(item);
  };

  /** Blank clears the override, so the stop goes back to the usual XP. Null means junk was typed. */
  const parseXp = (raw: string): number | "blank" | null => {
    const trimmed = raw.trim();
    if (trimmed === "") return "blank";
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };

  /** Stop XP lives in the whole-site trainer row, so only the site owner's save touches it. */
  const saveXp = async (key: string, raw: string, oldKey?: string): Promise<boolean> => {
    if (!siteOwner) return true;
    const parsed = parseXp(raw);
    const nextMap = { ...(trainerConfig.stampXp ?? {}) };
    if (oldKey) delete nextMap[oldKey];
    if (typeof parsed === "number") nextMap[key] = parsed;
    else delete nextMap[key];
    const nextConfig: TrainerCardConfig = { ...trainerConfig, stampXp: nextMap };
    setTrainerConfig(nextConfig);
    return syncTrainerCardConfig(nextConfig);
  };

  /** After a save: on to the next row, or close (the list behind already shows the change). */
  const afterSave = (next: boolean) => {
    const at = orderedItems.findIndex((i) => i.id === shown?.id);
    const following = next && at !== -1 ? orderedItems[at + 1] : undefined;
    if (following) openItem(following);
    else close();
  };

  const handleSave = async (next: boolean) => {
    if (siteOwner && parseXp(form.xp) === null) {
      toast.error("XP has to be a number, 0 or more.");
      return;
    }

    // A built-in stop: its XP is the only thing that can change.
    if (shown && builtIn) {
      setSaving(true);
      const ok = await saveXp(stampKeyOf(shown.stamp), form.xp);
      setSaving(false);
      if (!ok) {
        toast.error("Couldn't save the XP. Please try again.");
        return;
      }
      toast.success("Saved");
      afterSave(next);
      return;
    }

    const time = form.time.trim();
    const title = form.title.trim();
    if (!time || !title || !form.description.trim()) {
      toast.error("A stop needs a title, a time and a description.");
      return;
    }

    // A stop's stamp, photos, XP and coin rewards are all filed under one key.
    // The first time its time or title changes, freeze the key it had, so
    // none of that is lost and its coins can't be earned a second time. A new
    // stop that would collide with a renamed stop's old key gets its own.
    const stampKey = editingStamp ? frozenKeyForEdit(editingStamp, { time, title }) : keyForNewStamp({ time, title }, stamps);
    if (stampKey && !(await customStampKeyColumnReady())) {
      toast.error(
        "Changing a stop's time or title needs a one-time database update first " +
          "(sql/2026-12-19-custom-stamp-key.sql). Without it the stop would lose its " +
          "stamp and photos. Other changes to the stop still save.",
        { duration: 12000 },
      );
      return;
    }

    setSaving(true);
    try {
      const stampData: Omit<CustomStamp, "id" | "createdAt" | "updatedAt"> = {
        ...(stampKey ? { stampKey } : {}),
        time,
        title,
        description: form.description,
        sprite: form.sprite,
        isActive: editingStamp?.isActive || false,
        isPast: editingStamp?.isPast || false,
        is_secret: form.is_secret,
        location:
          form.latitude && form.longitude && form.radius
            ? {
                latitude: parseFloat(form.latitude),
                longitude: parseFloat(form.longitude),
                radius: parseInt(form.radius),
              }
            : undefined,
      };

      if (editingStamp) {
        await updateCustomStamp({ ...editingStamp, ...stampData });
      } else {
        const id = await addCustomStamp(stampData);
        if (panel?.mode === "copy") {
          await saveOrder(insertAfter(orderedItems.map((i) => i.id), panel.sourceKey, `custom:${id}`));
        }
      }
      // The XP override is keyed by stampKeyOf, which reads the frozen key, so a
      // rename keeps it; this still moves it if the key itself changed.
      const xpSaved = await saveXp(stampKeyOf(stampData), form.xp, editingStamp ? stampKeyOf(editingStamp) : undefined);
      afterSave(next);
      await loadData();
      if (xpSaved) toast.success("Saved");
      else toast.error("The stop is saved, but its XP isn't. Open it and save again.");
    } catch (error) {
      console.error("Error saving stamp:", error);
      toast.error("Couldn't save that stop. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const fillMyPlace = () => {
    if (!navigator.geolocation) {
      toast.error("This browser can't tell where you are.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => patch({ latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) }),
      () => toast.error("Couldn't get your location. Check that location is allowed for this site."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  if (isLoading) return <Loading />;

  const hiddenCount = orderedItems.filter(isItemHidden).length;
  const usualXp = trainerConfig.weights.stamp;
  const actionsFor = (item: StampListItem, index: number) =>
    rowActions("stop", { index, count: orderedItems.length, custom: item.type === "custom", hidden: isItemHidden(item) });

  const rows: ListItem[] = orderedItems.map((item, index) => {
    const SpriteComponent = sprites[item.stamp.sprite];
    const custom = item.type === "custom";
    return {
      id: item.id,
      title: item.stamp.title,
      time: item.stamp.time,
      picture: SpriteComponent ? (
        <span className="block h-8 w-8">
          <SpriteComponent isActive={item.stamp.isActive} isPast={item.stamp.isPast} />
        </span>
      ) : (
        "?"
      ),
      hidden: isItemHidden(item),
      facts: [
        custom && item.stamp.is_secret && "Secret",
        custom && item.stamp.location && (
          <>
            <MapPin className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only">Has a place</span>
          </>
        ),
        !custom && "Built in",
      ],
      value: siteOwner ? <span className="font-mono text-muted-foreground">{storedXp(item.stamp) || usualXp} XP</span> : undefined,
      actions: actionsFor(item, index),
    };
  });

  const shownIndex = shown ? orderedItems.findIndex((i) => i.id === shown.id) : -1;

  return (
    <div>
      <ListTools
        count={countLine(orderedItems.length, hiddenCount, "stop")}
        addLabel="Add stop"
        onAdd={() => void leave(() => show({ mode: "new" }, EMPTY_FORM))}
        reordering={reordering}
        onReordering={(on) => void leave(() => {
          close();
          setReordering(on);
        })}
      />

      {rows.length === 0 ? (
        <Empty>No stops yet. Add the first one.</Empty>
      ) : (
        <ItemList
          label="Stops"
          items={rows}
          selectedId={panel?.mode === "item" ? panel.id : null}
          reordering={reordering}
          onOpen={(id) => {
            const item = orderedItems.find((i) => i.id === id);
            if (item && id !== shown?.id) void leave(() => openItem(item));
          }}
          onAction={handleAction}
          onReorder={(ids) => void saveOrder(ids)}
        />
      )}

      <EditPanel
        open={panel !== null}
        title={panel?.mode === "new" ? "New stop" : panel?.mode === "copy" ? "Copy of a stop" : shown?.stamp.title ?? ""}
        description={builtIn ? "A stop that comes with the site" : "Change this stop, then save"}
        onClose={close}
        menu={
          shown && (
            <ActionMenu
              title={shown.stamp.title}
              items={actionItems(actionsFor(shown, shownIndex).filter((a) => !["open", "edit", "up", "down"].includes(a.id)))}
              onPick={(action) => handleAction(shown.id, action as RowActionId)}
            />
          )
        }
        form={
          builtIn && !siteOwner
            ? undefined
            : {
                unsaved: !sameDraft(form, openedWith),
                saving,
                isNew: panel !== null && panel.mode !== "item",
                saveLabel: panel?.mode === "copy" ? "Save copy" : "Save",
                hasNext: shownIndex !== -1 && shownIndex < orderedItems.length - 1,
                onSave: (next) => void handleSave(next),
                onDiscard: () => setForm(openedWith),
              }
        }
      >
        {builtIn && shown ? (
          <>
            <p className="text-sm text-muted-foreground">
              This stop comes with the site, so {siteOwner ? "only its XP can change" : "it can't be changed"}. Copy it to make your own version.
            </p>
            <div>
              <p className="font-mono text-sm text-muted-foreground">{shown.stamp.time}</p>
              <p className="mt-1 text-foreground">{shown.stamp.description}</p>
            </div>
          </>
        ) : (
          <>
            <div>
              <p className={labelCls} id="stop-picture">
                Picture
              </p>
              <div role="group" aria-labelledby="stop-picture" className="grid grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))] gap-2">
                {AVAILABLE_SPRITES.map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={form.sprite === name}
                    aria-label={name}
                    title={name}
                    onClick={() => patch({ sprite: name })}
                    className={`grid h-[52px] place-items-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      form.sprite === name ? "bg-primary/10 ring-2 ring-inset ring-primary" : "bg-accent hover:bg-primary/10"
                    }`}
                  >
                    <Sprite name={name} />
                  </button>
                ))}
              </div>
            </div>
            <Field label="Title" htmlFor="stop-title">
              <input id="stop-title" className={inputCls} value={form.title} onChange={(e) => patch({ title: e.target.value })} placeholder="Breakfast Quest" required />
            </Field>
            <Field label="Time" htmlFor="stop-time">
              <input id="stop-time" className={inputCls} value={form.time} onChange={(e) => patch({ time: e.target.value })} placeholder="9:00 AM" required />
            </Field>
            <Field label="Description" htmlFor="stop-description">
              <textarea
                id="stop-description"
                className={inputCls}
                rows={3}
                value={form.description}
                onChange={(e) => patch({ description: e.target.value })}
                placeholder="Your favorite breakfast..."
                required
              />
            </Field>
            <Fold label="Place" summary={form.latitude && form.longitude ? `${form.latitude}, ${form.longitude}` : "Not set"}>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Latitude" htmlFor="stop-lat">
                  <input id="stop-lat" type="number" step="any" className={inputCls} value={form.latitude} onChange={(e) => patch({ latitude: e.target.value })} />
                </Field>
                <Field label="Longitude" htmlFor="stop-lng">
                  <input id="stop-lng" type="number" step="any" className={inputCls} value={form.longitude} onChange={(e) => patch({ longitude: e.target.value })} />
                </Field>
              </div>
              <Field label="Check-in distance, in metres" htmlFor="stop-radius">
                <input id="stop-radius" type="number" min="1" className={inputCls} value={form.radius} onChange={(e) => patch({ radius: e.target.value })} />
              </Field>
              <button type="button" className={plainBtn} onClick={fillMyPlace}>
                <LocateFixed aria-hidden />
                Use where I am now
              </button>
            </Fold>
          </>
        )}

        {panel && (!builtIn || siteOwner) && (
          <Fold
            key={shown?.id ?? panel.mode}
            label="Extras"
            defaultOpen={builtIn}
            summary={[form.is_secret && "Secret", siteOwner && `${form.xp.trim() || usualXp} XP`].filter(Boolean).join(", ") || "None"}
          >
            {siteOwner && (
              <Field label="XP for both of you" htmlFor="stop-xp" hint={`Leave it empty for the usual ${usualXp}.`}>
                <input
                  id="stop-xp"
                  type="number"
                  min="0"
                  inputMode="numeric"
                  className={inputCls}
                  value={form.xp}
                  onChange={(e) => patch({ xp: e.target.value })}
                  placeholder={String(usualXp)}
                />
              </Field>
            )}
            {!builtIn && (
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="stop-secret">
                  <span className="block font-medium text-foreground">Secret stop</span>
                  <span className="block text-sm text-muted-foreground">It stays a surprise until it's reached.</span>
                </label>
                <BigSwitch id="stop-secret" checked={form.is_secret} onCheckedChange={(is_secret) => patch({ is_secret })} />
              </div>
            )}
          </Fold>
        )}
      </EditPanel>
    </div>
  );
};

export default StampsManager;
