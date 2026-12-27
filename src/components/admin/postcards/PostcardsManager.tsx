/**
 * Admin: the diary's postcard designs.
 *
 * Switch a design off to take it out of your picker, or add one from photos of
 * a real card: open a photo, put four dots on the card's corners, place the
 * words, name it. The photo itself becomes the card, so it matches exactly.
 *
 * Self-contained on purpose, so the page around it can change.
 */
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Crop, ImagePlus, Loader2, Move, Plus, RotateCw, Trash2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import PostcardFlip from "@/components/diary/postcard/PostcardFlip";
import { CardThumb } from "@/components/diary/postcard/PostcardPicker";
import type { CardWords } from "@/components/diary/postcard/PostcardFace";
import { usePostcards } from "@/hooks/usePostcards";
import { toast } from "@/hooks/use-toast";
import { isSiteOwner } from "@/utils/couples";
import { createPhotoDesign, retirePhotoDesign, setDesignHidden } from "@/utils/postcards";
import { MAX_DESIGN_NAME, PRESETS, buildPhotoDesign, cardDate, cleanLayout, saveProblem } from "@/utils/postcardDesigns";
import { START_CORNERS, cornersValid, defaultBoxes, turnCorners } from "@/utils/postcardPhoto";
import { ACCEPT_IMAGE_TYPES } from "@/utils/uploadGuard";
import type { Corners, PostcardDesign, PostcardLayout } from "@/types/postcard";
import { useUnsaved } from "@/components/admin/kit/AdminProvider";
import { Loading, SectionHead } from "@/components/admin/kit/Parts";
import { sheetCls } from "@/components/admin/kit/styles";
import CornerPicker from "./CornerPicker";
import WordPlacer from "./WordPlacer";
import { fitToCard, flattenPhoto, openPhoto } from "./photo";
import type { FlatSide, OpenedPhoto } from "./photo";

const quietBtn =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-all hover:border-foreground hover:text-foreground disabled:opacity-60";
const mainBtn =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-all hover:brightness-95 disabled:opacity-60";
const labelCls = "mb-1.5 block text-xs font-medium text-muted-foreground";
const inputCls =
  "min-h-[44px] w-full rounded-[10px] border border-border bg-card px-3 py-2 text-base text-foreground transition placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";

type SideName = "front" | "back";
interface SideDraft {
  photo: OpenedPhoto;
  corners: Corners;
  /** Null until the corners are confirmed. */
  flat: FlatSide | null;
}
type View = { at: "list" } | { at: "sides" } | { at: "corners"; side: SideName } | { at: "words" };

const SIDES: Array<{ side: SideName; title: string; hint: string }> = [
  { side: "front", title: "Picture side", hint: "Lay the card flat in even light and take the photo from above." },
  { side: "back", title: "Writing side", hint: "A card with nothing written on it works best." },
];

/** Stand-in words, so a card can be judged before anyone writes on it. */
const SAMPLE: CardWords = {
  title: "The one about the rain",
  body: "The bus never came, so we walked. Your shoe gave up halfway and you laughed all the way home.",
  date: cardDate(new Date().toLocaleDateString("en-CA")),
  to: "you",
  from: "me",
  photo: null,
};

const PostcardsManager = () => {
  const { photoDesigns, hidden, isLoading, refresh } = usePostcards();
  const [view, setView] = useState<View>({ at: "list" });
  const [sides, setSides] = useState<Partial<Record<SideName, SideDraft>>>({});
  const [layout, setLayout] = useState<PostcardLayout>(() => cleanLayout(null));
  const [name, setName] = useState("");
  const [forEveryone, setForEveryone] = useState(false);
  const [siteOwner, setSiteOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<PostcardDesign | null>(null);
  /** What a switch was just set to, until the list catches up. */
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const top = useRef<HTMLDivElement>(null);
  useUnsaved("postcard", view.at !== "list" && Object.keys(sides).length > 0);

  // Only the site owner may offer a card to every couple. The database refuses
  // anyone else, so this only decides whether to show the choice.
  useEffect(() => {
    let live = true;
    void isSiteOwner().then((yes) => live && setSiteOwner(yes));
    return () => {
      live = false;
    };
  }, []);

  // Picture links made here, dropped when the page closes.
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const go = (next: View) => {
    setError(null);
    setView(next);
    top.current?.scrollIntoView?.({ block: "nearest" });
  };

  const startNew = () => {
    setSides({});
    setLayout(cleanLayout(null));
    setName("");
    setForEveryone(false);
    go({ at: "sides" });
  };

  /** Run something slow with the buttons held, and show what went wrong. */
  const attempt = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      console.error(err);
      setError(err instanceof Error && /photo|Pick|Try/.test(err.message) ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const pickPhoto = (side: SideName, file: File | undefined) => {
    if (!file) return;
    void attempt(async () => {
      const photo = await openPhoto(file);
      urls.current.push(photo.url);
      setSides((s) => ({ ...s, [side]: { photo, corners: START_CORNERS, flat: null } }));
      go({ at: "corners", side });
    }, "That photo wouldn't open. Try a JPEG or PNG.");
  };

  const flatten = (side: SideName, corners: Corners, after: () => void) =>
    attempt(async () => {
      const draft = sides[side]!;
      const flat = await flattenPhoto(draft.photo, corners);
      urls.current.push(flat.url);
      setSides((s) => ({ ...s, [side]: { ...draft, corners, flat } }));
      // A first crop, or a turned one, needs its boxes put somewhere sensible.
      const wasWide = draft.flat && draft.flat.width >= draft.flat.height;
      if (side === "back" && (!draft.flat || wasWide !== flat.width >= flat.height)) {
        setLayout((l) => ({ ...l, boxes: defaultBoxes(flat.width, flat.height), cover: {} }));
      }
      after();
    }, "That didn't work. Try the photo again.");

  const confirmCorners = (side: SideName) => {
    const draft = sides[side]!;
    if (!cornersValid(draft.corners)) {
      setError("Those corners cross over or sit too close. Put one on each corner of the card.");
      return;
    }
    const first = !draft.flat;
    void flatten(side, draft.corners, () => go(side === "back" && first ? { at: "words" } : { at: "sides" }));
  };

  const front = sides.front?.flat ?? null;
  const back = sides.back?.flat ?? null;
  const shape = back ?? front;
  const preview = shape
    ? buildPhotoDesign(
        { key: "new", name: name.trim() || "New card", width: shape.width, height: shape.height, shared: forEveryone, mine: true, retired: false },
        { front: front?.url ?? null, back: back?.url ?? null },
        layout
      )
    : null;

  const save = () => {
    const problem = saveProblem(name, !!shape);
    if (problem) {
      setError(problem);
      return;
    }
    void attempt(async () => {
      const id = await createPhotoDesign({
        name,
        shared: siteOwner && forEveryone,
        width: shape!.width,
        height: shape!.height,
        front: front && (back ? await fitToCard(front, back.width, back.height) : front.blob),
        back: back?.blob ?? null,
        layout,
      });
      if (!id) throw new Error("not saved");
      await refresh();
      go({ at: "list" });
      toast({ title: `${name.trim()} is in the picker`, description: "Choose it the next time you write in the diary." });
    }, "The card didn't save. Everything's still here, so try again.");
  };

  const toggle = async (key: string, on: boolean) => {
    setPending((p) => ({ ...p, [key]: on }));
    const ok = await setDesignHidden(key, !on);
    if (ok) await refresh();
    else toast({ variant: "destructive", title: "That didn't save", description: "Check the connection and try again." });
    setPending(({ [key]: _done, ...rest }) => rest);
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const ok = await retirePhotoDesign(removing.key);
    if (ok) await refresh();
    else toast({ variant: "destructive", title: "Could not remove it", description: "Check the connection and try again." });
    setBusy(false);
    setRemoving(null);
  };

  const heading = (title: string, text: string) => (
    <SectionHead title={title} sub={text} />
  );
  const problemLine = error && (
    <p role="alert" data-testid="postcard-error" className="rounded-[10px] border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
      {error}
    </p>
  );

  if (view.at === "corners") {
    const draft = sides[view.side]!;
    return (
      <div ref={top} className="scroll-mt-32 space-y-5">
        {heading("Mark the corners", "Drag each dot onto a corner of the card.")}
        <CornerPicker
          photo={draft.photo}
          corners={draft.corners}
          onChange={(corners) => {
            setError(null);
            setSides((s) => ({ ...s, [view.side]: { ...s[view.side]!, corners } }));
          }}
        />
        {problemLine}
        <div className="flex gap-3">
          <button
            type="button"
            className={quietBtn}
            disabled={busy}
            onClick={() => {
              // Backing out of a first crop drops the photo, so the side reads as empty.
              if (!draft.flat) setSides(({ [view.side]: _dropped, ...rest }) => rest);
              go({ at: "sides" });
            }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back
          </button>
          <button type="button" data-testid="postcard-flatten" className={`${mainBtn} flex-1`} disabled={busy} onClick={() => confirmCorners(view.side)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Crop className="h-4 w-4" aria-hidden />}
            Flatten it
          </button>
        </div>
      </div>
    );
  }

  if (view.at === "words" && back) {
    return (
      <div ref={top} className="scroll-mt-32 space-y-5">
        {heading("Place the words", "Drag a box to move it. Pull its corner to resize it.")}
        <WordPlacer side={back} layout={layout} onChange={setLayout} words={SAMPLE} />
        <button type="button" data-testid="postcard-words-done" className={`${mainBtn} w-full`} onClick={() => go({ at: "sides" })}>
          Done
        </button>
      </div>
    );
  }

  if (view.at !== "list") {
    return (
      <div ref={top} className="scroll-mt-32 space-y-6">
        {heading("A new card, from a real one", "Add one side or both. A plain side fills in for the one you skip.")}
        <div className="grid gap-4 sm:grid-cols-2">
          {SIDES.map(({ side, title, hint }) => {
            const flat = sides[side]?.flat;
            return (
              <div key={side} data-testid={`postcard-side-${side}`} className={`space-y-3 rounded-2xl border bg-card p-4 ${flat ? "border-border" : "border-dashed border-primary/40"}`}>
                <p className="text-sm font-semibold text-foreground">{title}</p>
                {flat ? (
                  <>
                    <img src={flat.url} alt={`${title}, flattened`} className="w-full rounded shadow-md" />
                    <div className="flex flex-wrap gap-2">
                      {side === "back" && (
                        <button type="button" className={quietBtn} disabled={busy} onClick={() => go({ at: "words" })}>
                          <Move className="h-4 w-4" aria-hidden />
                          Move the words
                        </button>
                      )}
                      <button type="button" className={quietBtn} disabled={busy} onClick={() => go({ at: "corners", side })}>
                        <Crop className="h-4 w-4" aria-hidden />
                        Corners
                      </button>
                      <button type="button" className={quietBtn} disabled={busy} onClick={() => void flatten(side, turnCorners(sides[side]!.corners), () => undefined)}>
                        <RotateCw className="h-4 w-4" aria-hidden />
                        Turn
                      </button>
                      <button type="button" className={quietBtn} disabled={busy} onClick={() => setSides(({ [side]: _dropped, ...rest }) => rest)}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                        Remove
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">{hint}</p>
                    <label className={`${quietBtn} w-full cursor-pointer focus-within:ring-2 focus-within:ring-ring`}>
                      <ImagePlus className="h-4 w-4" aria-hidden />
                      Choose a photo
                      <input
                        type="file"
                        data-testid={`postcard-file-${side}`}
                        accept={ACCEPT_IMAGE_TYPES}
                        className="sr-only"
                        disabled={busy}
                        onChange={(e) => {
                          pickPhoto(side, e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {preview && (
          <div>
            <span className={labelCls}>Try it</span>
            <PostcardFlip key={`${front?.url}${back?.url}`} design={preview} words={SAMPLE} startOnBack={!front} />
          </div>
        )}

        <div>
          <label htmlFor="postcard-name" className={labelCls}>Name</label>
          <input id="postcard-name" data-testid="postcard-name" className={inputCls} maxLength={MAX_DESIGN_NAME} value={name} onChange={(e) => setName(e.target.value)} placeholder="Kopi dulu" />
        </div>

        {siteOwner && (
          <div>
            <span className={labelCls}>Who can use it</span>
            <div className="flex gap-1 rounded-[10px] border border-border bg-muted/40 p-1">
              {[false, true].map((everyone) => (
                <button
                  key={String(everyone)}
                  type="button"
                  aria-pressed={forEveryone === everyone}
                  data-testid={everyone ? "postcard-everyone" : "postcard-just-us"}
                  onClick={() => setForEveryone(everyone)}
                  className={`min-h-[44px] flex-1 rounded-md px-3 text-sm font-medium transition-all ${forEveryone === everyone ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {everyone ? "Every couple" : "Just us two"}
                </button>
              ))}
            </div>
            {forEveryone && <p className="mt-2 text-sm text-muted-foreground">Only for a card you made or have permission to use.</p>}
          </div>
        )}

        {problemLine}
        <div className="flex gap-3">
          <button type="button" className={quietBtn} disabled={busy} onClick={() => go({ at: "list" })}>Cancel</button>
          <button type="button" data-testid="postcard-save" className={`${mainBtn} flex-1`} disabled={busy} onClick={save}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Add to the picker
          </button>
        </div>
      </div>
    );
  }

  const listed = [...photoDesigns.filter((d) => !d.retired), ...PRESETS];
  return (
    <div ref={top} className="scroll-mt-32 space-y-5">
      {heading("Diary cards", "Switch a design off to hide it from your picker. Entries already sent in it keep it.")}
      <div className="flex justify-end">
        <button type="button" data-testid="postcard-new" className={mainBtn} onClick={startNew}>
          <Plus className="h-4 w-4" aria-hidden />
          Add one from a photo
        </button>
      </div>

      {isLoading && <Loading>Loading your cards…</Loading>}
      <ul className={sheetCls}>
        {listed.map((design) => {
          const on = pending[design.key] ?? !hidden.includes(design.key);
          return (
            <li key={design.key} data-testid={`postcard-row-${design.key}`} className="flex items-center gap-4 px-4 py-3">
              <span className="grid w-[66px] shrink-0 place-items-center">
                <CardThumb design={design} words={{ ...SAMPLE, title: "" }} w={66} h={66} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">{design.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {design.preset ? "Built in" : design.shared ? "From a photo, for every couple" : "From a photo, just you two"}
                </span>
              </span>
              {design.mine && (
                <button
                  type="button"
                  aria-label={`Remove ${design.name}`}
                  onClick={() => setRemoving(design)}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] text-muted-foreground transition-all hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
              <Switch
                className="tap-44"
                checked={on}
                disabled={design.key in pending}
                onCheckedChange={(next) => void toggle(design.key, next)}
                aria-label={`Show ${design.name} in the picker`}
              />
            </li>
          );
        })}
      </ul>

      <AlertDialog open={!!removing} onOpenChange={(open) => !open && !busy && setRemoving(null)}>
        <AlertDialogContent className="max-w-[min(26rem,calc(100vw-2rem))] rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif text-2xl font-bold tracking-tight">Remove {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.shared ? "No couple can pick it any more." : "Neither of you can pick it any more."} Entries already sent in it keep it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px] rounded-[10px]">Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-[44px] rounded-[10px] bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                void remove();
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default PostcardsManager;
