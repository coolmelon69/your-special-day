import { useEffect, useState } from "react";
import { Camera, Heart, Minus, Sparkles, Star, Trophy } from "lucide-react";
import { toast } from "sonner";
import ActionMenu from "@/components/admin/kit/ActionMenu";
import { useAdminTools } from "@/components/admin/kit/AdminProvider";
import EditPanel from "@/components/admin/kit/EditPanel";
import ItemList, { actionItems, type ListItem } from "@/components/admin/kit/ItemList";
import { Empty, Field, ListTools, Loading } from "@/components/admin/kit/Parts";
import { inputCls, labelCls } from "@/components/admin/kit/styles";
import { rowActions, sameDraft, type RowActionId } from "@/utils/adminItems";
import { countLine } from "@/utils/adminSections";
import type { CustomWrappedSlide, WrappedSlideIcon } from "@/types/admin";
import { WRAPPED_SLIDE_ICONS } from "@/types/admin";
import {
  getAllCustomWrappedSlides,
  addCustomWrappedSlide,
  updateCustomWrappedSlide,
  deleteCustomWrappedSlide,
  reorderCustomWrappedSlides,
  saveCustomWrappedSlidesToIndexedDB,
} from "@/utils/adminStorage";
import { loadCustomWrappedSlides } from "@/utils/supabaseSync";
import { getCurrentUser } from "@/utils/auth";

const ICON_MAP: Record<WrappedSlideIcon, React.ComponentType<{ className?: string }>> = {
  trophy: Trophy,
  heart: Heart,
  star: Star,
  camera: Camera,
  sparkles: Sparkles,
};

interface SlideForm {
  eyebrow: string;
  icon: WrappedSlideIcon | "";
  heading: string;
  emphasis: string;
  body: string;
}

const EMPTY_FORM: SlideForm = { eyebrow: "", icon: "", heading: "", emphasis: "", body: "" };

const formFor = (slide: CustomWrappedSlide): SlideForm => ({
  eyebrow: slide.eyebrow,
  icon: slide.icon ?? "",
  heading: slide.heading,
  emphasis: slide.emphasis ?? "",
  body: slide.body,
});

const WrappedSlidesManager = () => {
  const [slides, setSlides] = useState<CustomWrappedSlide[]>([]);
  const { ask, leave } = useAdminTools();
  const [isLoading, setIsLoading] = useState(true);
  const [reordering, setReordering] = useState(false);
  /** "new", or the id of the slide on the panel. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<SlideForm>(EMPTY_FORM);
  const [openedWith, setOpenedWith] = useState<SlideForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const local = await getAllCustomWrappedSlides();
      setSlides(local);
      setIsLoading(false);

      const user = await getCurrentUser();
      if (user) {
        try {
          const remote = await loadCustomWrappedSlides();
          await saveCustomWrappedSlidesToIndexedDB(remote);
          setSlides(remote);
        } catch (syncError) {
          console.warn("Background sync failed (using local data):", syncError);
        }
      }
    } catch (error) {
      console.error("Error loading wrapped slides:", error);
      setIsLoading(false);
    }
  };

  const show = (id: string, next: SlideForm) => {
    setOpenId(id);
    setForm(next);
    setOpenedWith(next);
  };
  const close = () => setOpenId(null);
  const patch = (changes: Partial<SlideForm>) => setForm((current) => ({ ...current, ...changes }));
  const shown = slides.find((s) => s.id === openId) ?? null;

  const handleDelete = async (slide: CustomWrappedSlide) => {
    if (!(await ask({ title: `Delete ${slide.heading}?`, body: "This can't be undone.", yes: "Delete", danger: true }))) return;
    try {
      await deleteCustomWrappedSlide(slide.id);
      close();
      await loadData();
      toast(`Deleted ${slide.heading}`);
    } catch (error) {
      console.error("Error deleting wrapped slide:", error);
      toast.error("Couldn't delete that slide. Please try again.");
    }
  };

  const handleReorder = async (ids: string[]) => {
    const reordered = ids.map((id) => slides.find((s) => s.id === id)).filter((s): s is CustomWrappedSlide => Boolean(s));
    setSlides(reordered);
    await reorderCustomWrappedSlides(ids);
  };

  const handleSave = async () => {
    if (!form.eyebrow.trim() || !form.heading.trim() || !form.body.trim()) {
      toast.error("A slide needs the small line, a heading and a message.");
      return;
    }
    setSaving(true);
    try {
      const slideData: Omit<CustomWrappedSlide, "id" | "createdAt" | "updatedAt"> = {
        eyebrow: form.eyebrow,
        icon: form.icon || undefined,
        heading: form.heading,
        emphasis: form.emphasis || undefined,
        body: form.body,
        order: shown?.order ?? slides.length,
      };
      if (shown) await updateCustomWrappedSlide({ ...shown, ...slideData });
      else await addCustomWrappedSlide(slideData);
      close();
      await loadData();
      toast.success("Saved");
    } catch (error) {
      console.error("Error saving wrapped slide:", error);
      toast.error("Couldn't save that slide. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <Loading />;

  const actionsFor = (index: number) => rowActions("slide", { index, count: slides.length, custom: true });
  const handleAction = (id: string, action: RowActionId) => {
    const slide = slides.find((s) => s.id === id);
    if (slide && action === "delete") void handleDelete(slide);
  };

  return (
    <div>
      <ListTools
        count={slides.length === 0 ? "Shown just before the last card" : `${countLine(slides.length, 0, "slide")}, shown just before the last card`}
        addLabel="Add slide"
        onAdd={() => void leave(() => show("new", EMPTY_FORM))}
        reordering={reordering}
        onReordering={
          slides.length > 1
            ? (on) => void leave(() => {
                close();
                setReordering(on);
              })
            : undefined
        }
      />

      {slides.length === 0 ? (
        <Empty>No custom slides yet. Add one to end the wrapped story with your own message.</Empty>
      ) : (
        <ItemList
          label="Extra slides"
          items={slides.map((slide, index): ListItem => {
            const Icon = slide.icon ? ICON_MAP[slide.icon] : Minus;
            return { id: slide.id, title: slide.heading, picture: <Icon />, facts: [slide.eyebrow], actions: actionsFor(index) };
          })}
          selectedId={shown?.id}
          reordering={reordering}
          onOpen={(id) => {
            const slide = slides.find((s) => s.id === id);
            if (slide && id !== openId) void leave(() => show(id, formFor(slide)));
          }}
          onAction={handleAction}
          onReorder={(ids) => void handleReorder(ids)}
        />
      )}

      <EditPanel
        open={openId !== null}
        title={shown?.heading ?? "New slide"}
        description="Fill in the slide, then save"
        onClose={close}
        menu={
          shown && (
            <ActionMenu
              title={shown.heading}
              items={actionItems(actionsFor(0).filter((a) => a.id === "delete"))}
              onPick={() => void handleDelete(shown)}
            />
          )
        }
        form={{
          unsaved: !sameDraft(form, openedWith),
          saving,
          isNew: openId === "new",
          onSave: () => void handleSave(),
          onDiscard: () => setForm(openedWith),
        }}
      >
        <div>
          <p className={labelCls} id="slide-icon">
            Icon
          </p>
          <div role="group" aria-labelledby="slide-icon" className="flex flex-wrap gap-2">
            {(["", ...WRAPPED_SLIDE_ICONS] as const).map((key) => {
              const Icon = key ? ICON_MAP[key] : Minus;
              return (
                <button
                  key={key || "none"}
                  type="button"
                  aria-pressed={form.icon === key}
                  aria-label={key || "No icon"}
                  onClick={() => patch({ icon: key })}
                  className={`grid h-12 w-12 place-items-center rounded-xl text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    form.icon === key ? "bg-primary/10 ring-2 ring-inset ring-primary" : "bg-accent hover:bg-primary/10"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </button>
              );
            })}
          </div>
        </div>
        <Field label="Small line above" htmlFor="slide-eyebrow">
          <input id="slide-eyebrow" className={inputCls} value={form.eyebrow} onChange={(e) => patch({ eyebrow: e.target.value })} placeholder="Award Nº 01" required />
        </Field>
        <Field label="Heading" htmlFor="slide-heading">
          <input
            id="slide-heading"
            className={inputCls}
            value={form.heading}
            onChange={(e) => patch({ heading: e.target.value })}
            placeholder="Most Likely To Cari Pintu"
            required
          />
        </Field>
        <Field label="Line in pink" htmlFor="slide-emphasis" hint="You can leave this empty.">
          <input
            id="slide-emphasis"
            className={inputCls}
            value={form.emphasis}
            onChange={(e) => patch({ emphasis: e.target.value })}
            placeholder="Wa wa wa, nyenyenye, kucukucu"
          />
        </Field>
        <Field label="Message" htmlFor="slide-body">
          <textarea
            id="slide-body"
            className={inputCls}
            rows={3}
            value={form.body}
            onChange={(e) => patch({ body: e.target.value })}
            placeholder="One line on why this award exists."
            required
          />
        </Field>
      </EditPanel>
    </div>
  );
};

export default WrappedSlidesManager;
