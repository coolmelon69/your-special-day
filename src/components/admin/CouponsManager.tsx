import { useEffect, useRef, useState } from "react";
import { Coins, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import ActionMenu from "@/components/admin/kit/ActionMenu";
import { useAdminTools } from "@/components/admin/kit/AdminProvider";
import EditPanel from "@/components/admin/kit/EditPanel";
import ItemList, { actionItems, type ListItem } from "@/components/admin/kit/ItemList";
import { Empty, Field, ListTools, Loading, SectionHead } from "@/components/admin/kit/Parts";
import { toastUndo } from "@/components/admin/kit/toastUndo";
import { inputCls } from "@/components/admin/kit/styles";
import { rowActions, sameDraft, type RowActionId } from "@/utils/adminItems";
import { countLine } from "@/utils/adminSections";
import type { CustomCoupon } from "@/types/admin";
import {
  getAllCustomCoupons,
  addCustomCoupon,
  updateCustomCoupon,
  deleteCustomCoupon,
  getAdminSettings,
  updateAdminSettings,
  saveCustomCouponsToIndexedDB,
} from "@/utils/adminStorage";
import { loadCustomCouponsResult, loadGlobalAdminSettings } from "@/utils/supabaseSync";
import { getCurrentUser } from "@/utils/auth";
import { resetCoupon, resetAllCoupons, convertCouponId } from "@/utils/redeemCoupon";
import { duplicateCouponDraft, insertAfter } from "@/utils/duplicateAdminItems";

/** The coupons that come with the site. Exported for the count on the contents page. */
// eslint-disable-next-line react-refresh/only-export-components
export const DEFAULT_COUPONS = [
  {
    id: 1,
    title: "Free Zoo Negara Entry",
    description: "A fun day exploring the zoo together!",
    emoji: "🦁",
    color: "from-pink-400 to-rose-500",
    requiredStamps: 1,
    category: "adventure",
  },
  {
    id: 2,
    title: "Dinner Choice",
    description: "Pick any restaurant, my treat!",
    emoji: "🍽️",
    color: "from-amber-400 to-orange-500",
    requiredStamps: 2,
    category: "romantic",
  },
  {
    id: 3,
    title: "Movie Pick",
    description: "You choose the movie, no complaints!",
    emoji: "🎬",
    color: "from-purple-400 to-indigo-500",
    requiredStamps: 3,
    category: "romantic",
  },
];

type DefaultCoupon = (typeof DEFAULT_COUPONS)[number];

type CouponListItem =
  | { type: "default"; coupon: DefaultCoupon; id: string }
  | { type: "custom"; coupon: CustomCoupon; id: string };

function buildOrderedCouponList(
  allDefaults: DefaultCoupon[],
  coupons: CustomCoupon[],
  couponOrder: string[]
): CouponListItem[] {
  const defaultById = new Map(allDefaults.map((c) => [String(c.id), c]));
  const customById = new Map(coupons.map((c) => [c.id, c]));
  const result: CouponListItem[] = [];
  const seen = new Set<string>();
  if (couponOrder.length > 0) {
    for (const key of couponOrder) {
      if (key.startsWith("default:")) {
        const idStr = key.slice(8);
        const coupon = defaultById.get(idStr);
        if (coupon) {
          result.push({ type: "default", coupon, id: key });
          seen.add(key);
        }
      } else if (key.startsWith("custom:")) {
        const id = key.slice(7);
        const coupon = customById.get(id);
        if (coupon) {
          result.push({ type: "custom", coupon, id: key });
          seen.add(key);
        }
      }
    }
  }
  for (const c of allDefaults) {
    const key = `default:${c.id}`;
    if (!seen.has(key)) {
      result.push({ type: "default", coupon: c, id: key });
      seen.add(key);
    }
  }
  for (const c of coupons) {
    const key = `custom:${c.id}`;
    if (!seen.has(key)) {
      result.push({ type: "custom", coupon: c, id: key });
      seen.add(key);
    }
  }
  return result;
}

const COLOR_PRESETS = [
  { label: "Pink to Rose", value: "from-pink-400 to-rose-500" },
  { label: "Amber to Orange", value: "from-amber-400 to-orange-500" },
  { label: "Purple to Indigo", value: "from-purple-400 to-indigo-500" },
  { label: "Blue to Cyan", value: "from-blue-400 to-cyan-500" },
  { label: "Green to Emerald", value: "from-green-400 to-emerald-500" },
  { label: "Red to Pink", value: "from-red-400 to-pink-500" },
  { label: "Yellow to Amber", value: "from-yellow-400 to-amber-500" },
  { label: "Indigo to Purple", value: "from-indigo-400 to-purple-500" },
];

const CATEGORIES = ["adventure", "romantic", "fun", "special"];

/** The coupon form. Text throughout, so a field can sit half-typed. */
interface CouponForm {
  title: string;
  description: string;
  emoji: string;
  color: string;
  requiredStamps: string;
  category: string;
  priceCoins: string;
}

const EMPTY_FORM: CouponForm = {
  title: "",
  description: "",
  emoji: "🎁",
  color: "from-pink-400 to-rose-500",
  requiredStamps: "1",
  category: "",
  priceCoins: "",
};

/** What the panel shows: a new coupon, a copy of one, or one from the list. */
type Panel = { mode: "new" } | { mode: "copy"; sourceKey: string } | { mode: "item"; id: string };

const CouponsManager = () => {
  const [coupons, setCoupons] = useState<CustomCoupon[]>([]);
  const [disabledDefaultCoupons, setDisabledDefaultCoupons] = useState<number[]>([]);
  const [couponOrder, setCouponOrder] = useState<string[]>([]);
  const { ask, leave } = useAdminTools();
  const [isLoading, setIsLoading] = useState(true);
  const [reordering, setReordering] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [form, setForm] = useState<CouponForm>(EMPTY_FORM);
  /** What the form held when it opened, to tell whether anything changed. */
  const [openedWith, setOpenedWith] = useState<CouponForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const latestToggle = useRef<(id: string) => Promise<void>>(async () => {});

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      // Load from IndexedDB first (fast, local)
      const [loadedCoupons, settings] = await Promise.all([
        getAllCustomCoupons(),
        getAdminSettings(),
      ]);
      
      // Update UI immediately with local data
      setCoupons(loadedCoupons);
      setDisabledDefaultCoupons(settings.disabledDefaultCoupons || []);
      setCouponOrder(settings.couponOrder ?? []);
      setIsLoading(false);
      
      // Background sync from Supabase (non-blocking)
      // This will update the UI if there's newer data, but won't block initial render
      const user = await getCurrentUser();
      if (user) {
        try {
          const couponsResult = await loadCustomCouponsResult();
          if (couponsResult.ok) {
            // Supabase is authoritative (even if empty) -> clear stale cache
            await saveCustomCouponsToIndexedDB(couponsResult.data);
            setCoupons(couponsResult.data);
          }
          
          // Also refresh global visibility settings in background
          // Global settings apply to all users, not per-user
          const globalSettings = await loadGlobalAdminSettings();
          if (globalSettings) {
            setDisabledDefaultCoupons(globalSettings.disabledDefaultCoupons || []);
          }
        } catch (syncError) {
          // Silently fail - we already have local data displayed
          console.warn("Background sync failed (using local data):", syncError);
        }
      } else {
        // Even if user is not logged in, try to load global settings
        // (they're public and don't require auth)
        try {
          const globalSettings = await loadGlobalAdminSettings();
          if (globalSettings) {
            setDisabledDefaultCoupons(globalSettings.disabledDefaultCoupons || []);
          }
        } catch (syncError) {
          // Silently fail - we already have local data displayed
          console.warn("Background sync of global settings failed (using local data):", syncError);
        }
      }
    } catch (error) {
      console.error("Error loading coupons data:", error);
      setIsLoading(false);
    }
  };

  /* One switch, two stores. A default coupon has no row of its own, so its
     hidden state lives in the shared `disabledDefaultCoupons` list; a custom one
     carries `hidden` on the row itself. The row component doesn't need to know
     which — it hands back the item and gets the right write. */
  const handleToggleVisibility = async (item: CouponListItem): Promise<boolean> => {
    if (item.type === "custom") {
      const coupon = item.coupon;
      const next = !coupon.hidden;
      setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? { ...c, hidden: next } : c)));
      try {
        await updateCustomCoupon({ ...coupon, hidden: next });
      } catch (error) {
        console.error("Error toggling custom coupon visibility:", error);
        toast.error("Couldn't change that. Please try again.");
        await loadData();
        return false;
      }
      return true;
    }
    return handleToggleDefaultCoupon(item.coupon.id);
  };

  const handleToggleDefaultCoupon = async (couponId: number): Promise<boolean> => {
    try {
      const settings = await getAdminSettings();
      const currentDisabled = settings.disabledDefaultCoupons || [];
      const isCurrentlyDisabled = currentDisabled.includes(couponId);
      const newDisabled = isCurrentlyDisabled
        ? currentDisabled.filter((id) => id !== couponId)
        : [...currentDisabled, couponId];
      
      // Update local state immediately for responsive UI
      setDisabledDefaultCoupons(newDisabled);
      
      // Save to IndexedDB and sync to Supabase global table
      await updateAdminSettings({ disabledDefaultCoupons: newDisabled });
      
      // Reload global settings from Supabase to get the authoritative state
      // This ensures we have the latest from the database, not just local cache
      try {
        const globalSettings = await loadGlobalAdminSettings();
        if (globalSettings) {
          const live = globalSettings.disabledDefaultCoupons || [];
          setDisabledDefaultCoupons(live);
          // This list is shared by the whole site, so the server turns down
          // anyone but the site owner without raising an error.
          if (live.includes(couponId) !== newDisabled.includes(couponId)) {
            toast.error("Only the site owner can hide the built-in coupons.");
            return false;
          }
        }
      } catch (verifyError) {
        console.warn("Could not reload global settings after update:", verifyError);
        // Keep the local state we set
      }
      return true;
    } catch (error) {
      console.error("Error toggling default coupon:", error);
      toast.error("Couldn't change that. Please try again.");
      // Reload settings on error to restore correct state
      try {
        const globalSettings = await loadGlobalAdminSettings();
        if (globalSettings) {
          setDisabledDefaultCoupons(globalSettings.disabledDefaultCoupons || []);
        } else {
          const settings = await getAdminSettings();
          setDisabledDefaultCoupons(settings.disabledDefaultCoupons || []);
        }
      } catch (reloadError) {
        console.error("Error reloading settings after error:", reloadError);
      }
      return false;
    }
  };

  const orderedItems = buildOrderedCouponList(DEFAULT_COUPONS, coupons, couponOrder);
  const isItemHidden = (item: CouponListItem) =>
    item.type === "default" ? disabledDefaultCoupons.includes(item.coupon.id) : Boolean(item.coupon.hidden);
  const priceOf = (item: CouponListItem) => (item.type === "custom" ? item.coupon.priceCoins ?? 0 : 0);

  const formFor = (item: CouponListItem): CouponForm => ({
    title: item.coupon.title,
    description: item.coupon.description,
    emoji: item.coupon.emoji,
    color: item.coupon.color,
    requiredStamps: String(item.coupon.requiredStamps),
    category: item.coupon.category || "",
    priceCoins: priceOf(item) ? String(priceOf(item)) : "",
  });

  const show = (next: Panel, nextForm: CouponForm) => {
    setPanel(next);
    setForm(nextForm);
    setOpenedWith(nextForm);
  };
  const openItem = (item: CouponListItem) => show({ mode: "item", id: item.id }, formFor(item));
  const close = () => setPanel(null);
  const patch = (changes: Partial<CouponForm>) => setForm((current) => ({ ...current, ...changes }));

  const shown = panel?.mode === "item" ? orderedItems.find((i) => i.id === panel.id) ?? null : null;
  const editing = shown?.type === "custom" ? shown.coupon : null;
  const builtIn = shown?.type === "default";

  /* Copy opens the form already filled in from the original. Nothing is saved
     until Save, and the saved copy is a brand new custom coupon (new id, so no
     redemptions carry over), placed right under the original. */
  const openCopy = (item: CouponListItem) => {
    const draft = duplicateCouponDraft(item.coupon, [...DEFAULT_COUPONS, ...coupons]);
    show(
      { mode: "copy", sourceKey: item.id },
      {
        title: draft.title,
        description: draft.description,
        emoji: draft.emoji,
        color: draft.color,
        requiredStamps: String(draft.requiredStamps),
        category: draft.category || "",
        priceCoins: draft.priceCoins ? String(draft.priceCoins) : "",
      },
    );
  };

  const handleDelete = async (item: CouponListItem) => {
    if (item.type !== "custom") return;
    if (!(await ask({ title: `Delete ${item.coupon.title}?`, body: "This can't be undone. Hiding it keeps it for later.", yes: "Delete", danger: true }))) return;
    try {
      await deleteCustomCoupon(item.coupon.id);
      close();
      await loadData();
      toast(`Deleted ${item.coupon.title}`);
    } catch (error) {
      console.error("Error deleting coupon:", error);
      toast.error("Couldn't delete that coupon. Please try again.");
    }
  };

  const handleReset = async (item: CouponListItem) => {
    const { title, id } = item.coupon;
    if (!(await ask({ title: `Mark ${title} as not used?`, body: "The coupon can be used again.", yes: "Mark it" }))) return;
    try {
      const result = await resetCoupon(convertCouponId(id));
      if (result.status === "error") toast.error("Couldn't reset that coupon. Please try again.");
      else if (result.status === "already") toast("This coupon hasn't been used yet");
      else toast(`${title} can be used again`);
    } catch (error) {
      console.error("Error resetting coupon:", error);
      toast.error("Couldn't reset that coupon. Please try again.");
    }
  };

  const handleResetAll = async () => {
    if (!(await ask({ title: "Mark every coupon as not used?", body: "All of them can be used again.", yes: "Mark all" }))) return;
    try {
      const result = await resetAllCoupons();
      if (result.status === "error") toast.error("Couldn't reset the coupons. Please try again.");
      else if (result.status === "already") toast("No coupons have been used yet");
      else toast("All coupons can be used again");
    } catch (error) {
      console.error("Error resetting all coupons:", error);
      toast.error("Couldn't reset the coupons. Please try again.");
    }
  };

  const handleHide = async (item: CouponListItem) => {
    const wasHidden = isItemHidden(item);
    if (!(await handleToggleVisibility(item))) return;
    toastUndo(wasHidden ? `${item.coupon.title} is showing again` : `${item.coupon.title} is hidden`, () => void latestToggle.current(item.id));
  };
  /* Undo can be tapped after other changes, so it looks the coupon up again. */
  latestToggle.current = async (id) => {
    const item = orderedItems.find((i) => i.id === id);
    if (item) await handleToggleVisibility(item);
  };

  const saveOrder = async (next: string[]) => {
    setCouponOrder(next);
    await updateAdminSettings({ couponOrder: next });
  };

  const handleAction = (id: string, action: RowActionId) => {
    const item = orderedItems.find((i) => i.id === id);
    if (!item) return;
    if (action === "hide" || action === "show") void handleHide(item);
    else if (action === "copy") void leave(() => openCopy(item));
    else if (action === "reset") void handleReset(item);
    else if (action === "delete") void handleDelete(item);
  };

  const handleSave = async () => {
    const title = form.title.trim();
    if (!title || !form.description.trim() || !form.emoji.trim()) {
      toast.error("A coupon needs an emoji, a title and a description.");
      return;
    }
    const requiredStamps = parseInt(form.requiredStamps);
    if (isNaN(requiredStamps) || requiredStamps < 1) {
      toast.error("Stamps needed has to be 1 or more.");
      return;
    }
    let priceCoins: number | undefined;
    if (form.priceCoins.trim() !== "") {
      const parsedPrice = parseInt(form.priceCoins);
      if (isNaN(parsedPrice) || parsedPrice < 0) {
        toast.error("The coin price has to be 0 or more. Leave it empty to make the coupon free.");
        return;
      }
      priceCoins = parsedPrice > 0 ? parsedPrice : undefined;
    }

    setSaving(true);
    try {
      const couponData: Omit<CustomCoupon, "id" | "createdAt" | "updatedAt"> = {
        title,
        description: form.description,
        emoji: form.emoji,
        color: form.color,
        requiredStamps,
        category: form.category || undefined,
        priceCoins,
      };
      if (editing) {
        await updateCustomCoupon({ ...editing, ...couponData });
      } else {
        const id = await addCustomCoupon(couponData);
        if (panel?.mode === "copy") {
          await saveOrder(insertAfter(orderedItems.map((i) => i.id), panel.sourceKey, `custom:${id}`));
        }
      }
      close();
      await loadData();
      toast.success("Saved");
    } catch (error) {
      console.error("Error saving coupon:", error);
      toast.error("Couldn't save that coupon. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <Loading />;

  const hiddenCount = orderedItems.filter(isItemHidden).length;
  const actionsFor = (item: CouponListItem, index: number) =>
    rowActions("coupon", { index, count: orderedItems.length, custom: item.type === "custom", hidden: isItemHidden(item) });

  const rows: ListItem[] = orderedItems.map((item, index) => ({
    id: item.id,
    title: item.coupon.title,
    picture: item.coupon.emoji,
    hidden: isItemHidden(item),
    facts: [
      `Needs ${item.coupon.requiredStamps} stamp${item.coupon.requiredStamps === 1 ? "" : "s"}`,
      !isItemHidden(item) && item.coupon.category,
    ],
    value: priceOf(item) ? (
      <span className="inline-flex items-center gap-1 font-mono">
        <Coins className="h-4 w-4 text-primary" aria-hidden />
        {priceOf(item)}
        <span className="sr-only">coins</span>
      </span>
    ) : undefined,
    actions: actionsFor(item, index),
  }));
  const shownIndex = shown ? orderedItems.findIndex((i) => i.id === shown.id) : -1;

  return (
    <div>
      <SectionHead
        title="Coupons"
        side={
          <ActionMenu
            title="All coupons"
            label="More for all coupons"
            items={[{ id: "reset", label: "Mark all as not used", icon: RotateCcw }]}
            onPick={() => void handleResetAll()}
          />
        }
      />
      <ListTools
        count={countLine(orderedItems.length, hiddenCount, "coupon")}
        addLabel="Add coupon"
        onAdd={() => void leave(() => show({ mode: "new" }, EMPTY_FORM))}
        reordering={reordering}
        onReordering={(on) => void leave(() => {
          close();
          setReordering(on);
        })}
      />

      {rows.length === 0 ? (
        <Empty>No coupons yet. Add the first one.</Empty>
      ) : (
        <ItemList
          label="Coupons"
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
      <p className="mt-3 px-0.5 text-sm text-muted-foreground">
        Hiding takes a coupon out of her book, even one she already unlocked. Show it again and it comes back untouched.
      </p>

      <EditPanel
        open={panel !== null}
        title={panel?.mode === "new" ? "New coupon" : panel?.mode === "copy" ? "Copy of a coupon" : shown?.coupon.title ?? ""}
        description={builtIn ? "A coupon that comes with the site" : "Change this coupon, then save"}
        onClose={close}
        menu={
          shown && (
            <ActionMenu
              title={shown.coupon.title}
              items={actionItems(actionsFor(shown, shownIndex).filter((a) => !["open", "edit", "up", "down"].includes(a.id)))}
              onPick={(action) => handleAction(shown.id, action as RowActionId)}
            />
          )
        }
        form={
          builtIn
            ? undefined
            : {
                unsaved: !sameDraft(form, openedWith),
                saving,
                isNew: panel !== null && panel.mode !== "item",
                saveLabel: panel?.mode === "copy" ? "Save copy" : "Save",
                onSave: () => void handleSave(),
                onDiscard: () => setForm(openedWith),
              }
        }
      >
        {builtIn && shown ? (
          <>
            <p className="text-sm text-muted-foreground">
              This coupon comes with the site, so it can't be changed. Hide it, or copy it to make your own version.
            </p>
            <p className="text-foreground">{shown.coupon.description}</p>
          </>
        ) : (
          <>
            <div className="grid grid-cols-[5.25rem_1fr] gap-3">
              <Field label="Emoji" htmlFor="coupon-emoji">
                <input
                  id="coupon-emoji"
                  className={`${inputCls} text-center text-2xl`}
                  value={form.emoji}
                  onChange={(e) => patch({ emoji: e.target.value })}
                  placeholder="🎁"
                  maxLength={2}
                  required
                />
              </Field>
              <Field label="Title" htmlFor="coupon-title">
                <input id="coupon-title" className={inputCls} value={form.title} onChange={(e) => patch({ title: e.target.value })} placeholder="Free Zoo Entry" required />
              </Field>
            </div>
            <Field label="Description" htmlFor="coupon-description">
              <textarea
                id="coupon-description"
                className={inputCls}
                rows={3}
                value={form.description}
                onChange={(e) => patch({ description: e.target.value })}
                placeholder="A fun day exploring together!"
                required
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Stamps needed" htmlFor="coupon-stamps">
                <input
                  id="coupon-stamps"
                  type="number"
                  min="1"
                  inputMode="numeric"
                  className={inputCls}
                  value={form.requiredStamps}
                  onChange={(e) => patch({ requiredStamps: e.target.value })}
                  required
                />
              </Field>
              <Field label="Kind" htmlFor="coupon-category">
                <select id="coupon-category" className={inputCls} value={form.category} onChange={(e) => patch({ category: e.target.value })}>
                  <option value="">None</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat.charAt(0).toUpperCase() + cat.slice(1)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Coin price" htmlFor="coupon-price" hint="Leave it empty to make the coupon free.">
              <input
                id="coupon-price"
                type="number"
                min="0"
                inputMode="numeric"
                className={inputCls}
                value={form.priceCoins}
                onChange={(e) => patch({ priceCoins: e.target.value })}
                placeholder="Free"
              />
            </Field>
            <Field label="Colour" htmlFor="coupon-color">
              <select id="coupon-color" className={inputCls} value={form.color} onChange={(e) => patch({ color: e.target.value })}>
                {COLOR_PRESETS.map((preset) => (
                  <option key={preset.value} value={preset.value}>
                    {preset.label}
                  </option>
                ))}
              </select>
              <span className={`mt-2 block h-8 rounded-lg border border-border bg-gradient-to-r ${form.color}`} aria-hidden />
            </Field>
          </>
        )}
      </EditPanel>
    </div>
  );
};

export default CouponsManager;
