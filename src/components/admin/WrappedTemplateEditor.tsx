import { useEffect, useState } from "react";
import {
  Camera,
  Clock,
  Hash,
  Images,
  MapPin,
  Receipt as ReceiptIcon,
  RotateCcw,
  Sparkles,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";
import { useAdminTools } from "@/components/admin/kit/AdminProvider";
import EditPanel from "@/components/admin/kit/EditPanel";
import ItemList, { type ListItem } from "@/components/admin/kit/ItemList";
import { Empty, Field, Loading } from "@/components/admin/kit/Parts";
import { inputCls, quietBtn } from "@/components/admin/kit/styles";
import type { WrappedTemplateCopy, WrappedHeadingTemplate } from "@/types/admin";
import { WRAPPED_TEMPLATE_DEFAULTS } from "@/components/wrapped/copy";
import { applyHeadingTokens, applyTokens } from "@/utils/wrappedTemplate";
import { getWrappedTemplateCopy, updateWrappedTemplateCopy } from "@/utils/adminStorage";
import { currentScope } from "@/utils/supabaseSync";
import { loadCouple } from "@/utils/couples";
import { canEditWrappedCopy } from "@/utils/wrappedCopyScope";
import { resetCopyKeepingSoundtrack } from "@/utils/wrappedSoundtrack";

type SlideKey = keyof Omit<WrappedTemplateCopy, "updatedAt" | "soundtrack" | "soundtrackPath" | "soundtrackName" | "soundtrackDuration">;
type Path = string[];

/* ── immutable get/set over the copy tree ───────────────────────────── */

const get = (obj: unknown, path: Path): string =>
  path.reduce<unknown>((acc, key) => (acc as Record<string, unknown>)?.[key], obj) as string;

const set = <T,>(obj: T, path: Path, value: unknown): T => {
  const [head, ...rest] = path;
  const branch = (obj as Record<string, unknown>)[head];
  return {
    ...obj,
    [head]: rest.length ? set(branch as object, rest, value) : value,
  };
};

/* ── field + slide specs ────────────────────────────────────────────── */

type FieldSpec = { label: string; path: Path };

type SlideSpec = {
  key: SlideKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  blurb: string;
  eyebrow?: Path;
  heading?: Path;
  fields: FieldSpec[];
  /** sample values for `{token}` placeholders, so the preview reads real */
  sample?: Record<string, string>;
};

const SLIDES: SlideSpec[] = [
  {
    key: "intro",
    label: "Intro",
    icon: Sparkles,
    blurb: "The opening card, the first thing they see.",
    eyebrow: ["intro", "eyebrow"],
    heading: ["intro", "heading"],
    sample: { year: String(new Date().getFullYear()) },
    fields: [
      { label: "Hint", path: ["intro", "hint"] },
      { label: "Mock hint (shown when nothing was collected)", path: ["intro", "mockHint"] },
    ],
  },
  {
    key: "numbers",
    label: "Numbers",
    icon: Hash,
    blurb: "The four headline stats of the day.",
    eyebrow: ["numbers", "eyebrow"],
    heading: ["numbers", "heading"],
    fields: [
      { label: "Stamps label", path: ["numbers", "statLabels", "stamps"] },
      { label: "Photos label", path: ["numbers", "statLabels", "photos"] },
      { label: "Coupons label", path: ["numbers", "statLabels", "coupons"] },
      { label: "Distance label", path: ["numbers", "statLabels", "distance"] },
    ],
  },
  {
    key: "time",
    label: "Time",
    icon: Clock,
    blurb: "How long the day ran, end to end.",
    eyebrow: ["time", "eyebrow"],
    heading: ["time", "heading"],
    sample: { duration: "6h 20m", time: "9:41" },
    fields: [
      { label: "First stamp label", path: ["time", "firstStampLabel"] },
      { label: "Last stamp label", path: ["time", "lastStampLabel"] },
      { label: "Longest gap label", path: ["time", "longestGapLabel"] },
    ],
  },
  {
    key: "route",
    label: "Route",
    icon: MapPin,
    blurb: "Distance walked and checkpoints hit.",
    eyebrow: ["route", "eyebrow"],
    heading: ["route", "heading"],
    sample: { distance: "4.2" },
    fields: [{ label: "Checkpoints label", path: ["route", "checkpointsLabel"] }],
  },
  {
    key: "topMoment",
    label: "Top Moment",
    icon: Trophy,
    blurb: "The checkpoint they photographed most.",
    eyebrow: ["topMoment", "eyebrow"],
    heading: ["topMoment", "heading"],
    sample: { title: "Sunset Point", count: "12" },
    fields: [
      { label: "Photos label", path: ["topMoment", "photosLabel"] },
      { label: "Caption", path: ["topMoment", "caption"] },
    ],
  },
  {
    key: "photoStats",
    label: "Photo Stats",
    icon: Camera,
    blurb: "Camera roll tally and favourite filter.",
    eyebrow: ["photoStats", "eyebrow"],
    heading: ["photoStats", "heading"],
    sample: { filter: "Warm" },
    fields: [
      { label: "Photos label", path: ["photoStats", "photosLabel"] },
      { label: "Stickers label", path: ["photoStats", "stickersLabel"] },
      { label: "Filter label", path: ["photoStats", "filterLabel"] },
    ],
  },
  {
    key: "gallery",
    label: "Gallery",
    icon: Images,
    blurb: "Every photo of the day, scrolling past.",
    eyebrow: ["gallery", "eyebrow"],
    heading: ["gallery", "heading"],
    sample: { count: "30", total: "42" },
    fields: [{ label: "Caption", path: ["gallery", "caption"] }],
  },
  {
    key: "receipt",
    label: "Receipt",
    icon: ReceiptIcon,
    blurb: "The itemized receipt that closes the story.",
    fields: [
      { label: "Title", path: ["receipt", "title"] },
      { label: "Subtitle", path: ["receipt", "subtitle"] },
      { label: "Photos label", path: ["receipt", "photosLabel"] },
      { label: "Stickers label", path: ["receipt", "stickersLabel"] },
      { label: "Distance label", path: ["receipt", "distanceLabel"] },
      { label: "Time out label", path: ["receipt", "timeOutLabel"] },
      { label: "Total label", path: ["receipt", "totalLabel"] },
      { label: "Total value", path: ["receipt", "totalValue"] },
      { label: "Footer", path: ["receipt", "footer"] },
    ],
  },
];

/** Every editable path on a slide, heading parts included. */
const pathsOf = (slide: SlideSpec): Path[] => [
  ...(slide.eyebrow ? [slide.eyebrow] : []),
  ...(slide.heading ? ["before", "emphasis", "after"].map((p) => [...slide.heading!, p]) : []),
  ...slide.fields.map((f) => f.path),
];

const countEdited = (copy: WrappedTemplateCopy, slide: SlideSpec): number =>
  pathsOf(slide).filter((p) => get(copy, p) !== get(WRAPPED_TEMPLATE_DEFAULTS, p)).length;

const TOKEN_RE = /\{[a-zA-Z]+\}/g;

/** One line of the slide, with the original as its placeholder. */
const CopyField = ({
  label,
  path,
  copy,
  onChange,
}: {
  label: string;
  path: Path;
  copy: WrappedTemplateCopy;
  onChange: (path: Path, value: string) => void;
}) => {
  const id = `wrapped-${path.join("-")}`;
  const original = get(WRAPPED_TEMPLATE_DEFAULTS, path);
  const value = get(copy, path);
  const tokens = original.match(TOKEN_RE) ?? [];
  const hints = [
    value !== original && "Changed from the original.",
    tokens.length > 0 && `Keep ${tokens.join(" ")} to show the live value.`,
  ].filter(Boolean);
  return (
    <Field label={label} htmlFor={id} hint={hints.join(" ") || undefined}>
      <input id={id} type="text" className={inputCls} value={value} onChange={(e) => onChange(path, e.target.value)} placeholder={original} />
    </Field>
  );
};

/** The slide's words as she'll see them, with sample numbers filled in. */
const Preview = ({ slide, copy }: { slide: SlideSpec; copy: WrappedTemplateCopy }) => {
  if (slide.heading) {
    const heading = applyHeadingTokens(get(copy, slide.heading) as unknown as WrappedHeadingTemplate, slide.sample ?? {});
    return (
      <>
        {slide.eyebrow && (
          <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.12em] text-primary">
            {applyTokens(get(copy, slide.eyebrow), slide.sample ?? {})}
          </p>
        )}
        <p className="display break-words font-serif text-2xl font-bold leading-[1.1] tracking-tight text-foreground">
          {heading.before}
          <em>{heading.emphasis}</em>
          {heading.after}
        </p>
      </>
    );
  }
  const { receipt } = copy;
  return (
    <div className="mx-auto max-w-xs font-mono text-xs text-foreground">
      <p className="text-center uppercase tracking-[0.1em]">{receipt.title}</p>
      <p className="mb-2 text-center text-muted-foreground">{receipt.subtitle}</p>
      <div className="space-y-1 border-t border-dashed border-border pt-2">
        {[
          [receipt.photosLabel, "24"],
          [receipt.stickersLabel, "7"],
          [receipt.distanceLabel, "4.2 km"],
          [receipt.timeOutLabel, "6h 20m"],
        ].map(([label, value], i) => (
          <p key={i} className="flex justify-between gap-4">
            <span className="text-muted-foreground">{label}</span>
            <span>{value}</span>
          </p>
        ))}
        <p className="flex justify-between gap-4 border-t border-dashed border-border pt-1 font-medium">
          <span>{receipt.totalLabel}</span>
          <span>{receipt.totalValue}</span>
        </p>
      </div>
      <p className="mt-2 text-center text-muted-foreground">{receipt.footer}</p>
    </div>
  );
};

/** Wrapped, "Slide words": the wording of the eight built-in slides. */
const WrappedTemplateEditor = () => {
  const { ask, leave } = useAdminTools();
  /** What is saved now. Null while it loads. */
  const [saved, setSaved] = useState<WrappedTemplateCopy | null>(null);
  const [draft, setDraft] = useState<WrappedTemplateCopy | null>(null);
  const [openKey, setOpenKey] = useState<SlideKey | null>(null);
  const [failed, setFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  // Each couple has its own Wrapped text, and only the setter (whoever made
  // the invite) may change it. The server enforces this; here it only decides
  // whether the fields are editable. Starts false so nothing flashes editable.
  const [canEdit, setCanEdit] = useState(false);

  useEffect(() => {
    Promise.all([getWrappedTemplateCopy(), currentScope(), loadCouple()])
      .then(([loaded, scope, couple]) => {
        setSaved(loaded);
        setDraft(loaded);
        setCanEdit(canEditWrappedCopy(scope, couple?.ownerId ?? null));
      })
      .catch((error) => {
        console.error("Error loading wrapped template copy:", error);
        setFailed(true);
      });
  }, []);

  if (failed) return <Empty>Couldn't load the slides. Reload the page to try again.</Empty>;
  if (!saved || !draft) return <Loading />;

  const index = SLIDES.findIndex((s) => s.key === openKey);
  const slide = SLIDES[index] ?? null;
  const totalEdited = SLIDES.reduce((sum, s) => sum + countEdited(saved, s), 0);

  const show = (key: SlideKey) => {
    setDraft(saved);
    setOpenKey(key);
  };

  /** Saves the whole wording. True when the panel can move on. */
  const persist = async (next: WrappedTemplateCopy, done: string): Promise<boolean> => {
    if (!canEdit) return false;
    setIsSaving(true);
    try {
      const reachedServer = await updateWrappedTemplateCopy(next);
      setSaved(next);
      setDraft(next);
      if (reachedServer) toast.success(done);
      else toast.warning("Saved on this device only. The server didn't accept it, so your partner won't see it yet.");
      return true;
    } catch (error) {
      console.error("Error saving wrapped template copy:", error);
      toast.error("Couldn't save the words. Please try again.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async (next: boolean) => {
    if (!(await persist(draft, "Saved"))) return;
    if (next && SLIDES[index + 1]) setOpenKey(SLIDES[index + 1].key);
    else setOpenKey(null);
  };

  const handleResetAll = () =>
    leave(async () => {
      setOpenKey(null);
      if (await ask({ title: "Reset every slide?", body: "Every slide goes back to its original words.", yes: "Reset all", danger: true })) {
        await persist(resetCopyKeepingSoundtrack(WRAPPED_TEMPLATE_DEFAULTS, saved), "The original words are back");
      }
    });

  const setPath = (path: Path, value: string) => setDraft((current) => current && set(current, path, value));
  const changedInDraft = slide ? countEdited(draft, slide) : 0;

  return (
    <div>
      <div className="flex min-h-[72px] items-center gap-2 py-2">
        <p className="mr-auto text-[15px] text-muted-foreground">
          {canEdit
            ? totalEdited === 0
              ? "All as they came"
              : `${totalEdited} line${totalEdited === 1 ? "" : "s"} changed from the original`
            : "Only the partner who set up your date can change this text. You can see it here."}
        </p>
        {canEdit && totalEdited > 0 && (
          <button type="button" className={quietBtn} onClick={() => void handleResetAll()}>
            <RotateCcw aria-hidden />
            Reset all
          </button>
        )}
      </div>

      <ItemList
        label="Built-in slides"
        items={SLIDES.map((s): ListItem => {
          const n = countEdited(saved, s);
          return { id: s.key, title: s.label, picture: <s.icon />, facts: [n > 0 && `${n} changed`, s.blurb] };
        })}
        selectedId={openKey}
        onOpen={(key) => key !== openKey && void leave(() => show(key as SlideKey))}
      />

      <EditPanel
        open={slide !== null}
        title={slide?.label ?? ""}
        description={slide?.blurb ?? ""}
        onClose={() => setOpenKey(null)}
        form={
          canEdit
            ? {
                unsaved: slide !== null && pathsOf(slide).some((p) => get(draft, p) !== get(saved, p)),
                saving: isSaving,
                onSave: (next) => void handleSave(next),
                onDiscard: () => setDraft(saved),
                hasNext: index < SLIDES.length - 1,
              }
            : undefined
        }
      >
        {slide && (
          <>
            <div className="rounded-2xl bg-accent px-4 py-5" aria-label="How it will look">
              <Preview slide={slide} copy={draft} />
            </div>
            <fieldset disabled={!canEdit} className="min-w-0 space-y-4">
              {slide.eyebrow && <CopyField label="Small line above" path={slide.eyebrow} copy={draft} onChange={setPath} />}
              {slide.heading && (
                <>
                  <CopyField label="Heading" path={[...slide.heading, "before"]} copy={draft} onChange={setPath} />
                  <CopyField label="Heading, the part in pink" path={[...slide.heading, "emphasis"]} copy={draft} onChange={setPath} />
                  <CopyField label="Heading, the end" path={[...slide.heading, "after"]} copy={draft} onChange={setPath} />
                </>
              )}
              {slide.fields.map((f) => (
                <CopyField key={f.path.join(".")} label={f.label} path={f.path} copy={draft} onChange={setPath} />
              ))}
            </fieldset>
            {canEdit && changedInDraft > 0 && (
              <button
                type="button"
                className={quietBtn}
                onClick={() => setDraft({ ...draft, [slide.key]: WRAPPED_TEMPLATE_DEFAULTS[slide.key] })}
              >
                <RotateCcw aria-hidden />
                Use the original words
              </button>
            )}
          </>
        )}
      </EditPanel>
    </div>
  );
};

export default WrappedTemplateEditor;
