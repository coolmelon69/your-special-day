import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { DiaryEntry, DiaryEntryDraft, MoodKey } from "@/types/diary";
import { MAX_BODY, MAX_PHOTOS, MAX_TITLE, validateDraft } from "@/utils/diaryValidation";
import MoodPicker from "./MoodPicker";
import PhotoStrip from "./PhotoStrip";
import type { StagedPhoto } from "./PhotoStrip";

interface DiaryComposerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null writes a new page; an entry rewrites that one. */
  entry: DiaryEntry | null;
  isSaving: boolean;
  onCreate: (draft: DiaryEntryDraft, files: File[]) => Promise<boolean>;
  onUpdate: (
    id: string,
    draft: DiaryEntryDraft,
    files: File[],
    removedPhotoUrls: string[]
  ) => Promise<boolean>;
}

/** A frame picked in this session: the file to upload and its preview URL. */
interface PickedPhoto {
  key: string;
  file: File;
  url: string;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** Today in the device's timezone — the day the writer believes it is. */
const todayISO = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const longDay = (entryDate: string): string => {
  const parts = entryDate?.split("-").map(Number) ?? [];
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return entryDate ?? "";
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(date.getTime())) return entryDate;
  const prefix = entryDate === todayISO() ? "Today · " : "";
  return (
    prefix +
    date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long" })
  );
};

/**
 * The one composer, for both writing and rewriting.
 *
 * Two rules drive its shape:
 *
 * 1. Save is never disabled for an invalid draft. A greyed-out button is a
 *    dead end — you tap it, nothing happens, and nothing says why. It stays
 *    live, and a tap on an empty page answers in `diary-error` instead. Only a
 *    save already in flight disables it.
 * 2. Photos are tracked as two lists, because the data layer treats them
 *    differently: on a rewrite, `draft.photos` is what survives and
 *    `removedPhotoUrls` is what goes, while newly picked `File`s upload
 *    separately. Merging them into one list loses photos.
 */
const DiaryComposer = ({
  open,
  onOpenChange,
  entry,
  isSaving,
  onCreate,
  onUpdate,
}: DiaryComposerProps) => {
  const [hydrated, setHydrated] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [mood, setMood] = useState<MoodKey | null>(null);
  const [entryDate, setEntryDate] = useState(todayISO);
  /** Photos the entry already has and the writer has not removed. */
  const [kept, setKept] = useState<string[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [picked, setPicked] = useState<PickedPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isEditing = entry !== null;

  /** Every blob URL handed to a preview, so none outlive the composer. */
  const blobUrls = useRef<string[]>([]);
  useEffect(
    () => () => {
      blobUrls.current.forEach((url) => URL.revokeObjectURL(url));
      blobUrls.current = [];
    },
    []
  );

  // Fill the form once per opening. `entry` is in the dependency list because
  // it is read here, but neither branch fires when only its identity changed —
  // a feed refetch mid-sentence must not wipe what is being typed.
  useEffect(() => {
    if (open && !hydrated) {
      setTitle(entry?.title ?? "");
      setBody(entry?.body ?? "");
      setMood(entry?.mood ?? null);
      setEntryDate(entry?.entryDate ?? todayISO());
      setKept(entry?.photos ?? []);
      setRemoved([]);
      setPicked([]);
      setError(null);
      setNotice(null);
      setHydrated(true);
    }
    if (!open && hydrated) {
      blobUrls.current.forEach((url) => URL.revokeObjectURL(url));
      blobUrls.current = [];
      setHydrated(false);
    }
  }, [open, hydrated, entry]);

  const photos: StagedPhoto[] = [
    ...kept.map((url) => ({ key: url, src: url })),
    ...picked.map((item) => ({ key: item.key, src: item.url })),
  ];
  const full = photos.length >= MAX_PHOTOS;

  const handleAdd = (files: File[]) => {
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) return;

    const accepted = files.slice(0, room).map((file, index) => {
      const url = URL.createObjectURL(file);
      blobUrls.current.push(url);
      return { key: `picked-${Date.now()}-${index}`, file, url };
    });

    setPicked((current) => [...current, ...accepted]);
    setNotice(
      files.length > accepted.length
        ? `Only ${accepted.length === 1 ? "one" : accepted.length} of those fit. Each entry takes ${MAX_PHOTOS} photos.`
        : null
    );
  };

  const handleRemove = (key: string) => {
    setNotice(null);
    if (kept.includes(key)) {
      setKept((current) => current.filter((url) => url !== key));
      // The data layer needs the URL by name to clear it from storage.
      setRemoved((current) => [...current, key]);
      return;
    }
    setPicked((current) => {
      const going = current.find((item) => item.key === key);
      if (going) {
        URL.revokeObjectURL(going.url);
        blobUrls.current = blobUrls.current.filter((url) => url !== going.url);
      }
      return current.filter((item) => item.key !== key);
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;

    const trimmedTitle = title.trim();
    const draft: DiaryEntryDraft = {
      title: trimmedTitle.length > 0 ? trimmedTitle : null,
      body: body.trim(),
      mood,
      entryDate,
      // What survives a rewrite. Ignored on a create, where every photo is a
      // fresh File the data layer uploads and attaches itself.
      photos: kept,
    };

    // `validateDraft` counts photos by array length, and the files picked in
    // this session have no URL yet — stand-ins keep the count honest without
    // inventing URLs the data layer would try to save.
    //
    // Widened on the way in: the project compiles with `strict: false`, which
    // costs the discriminated union its narrowing, so `check.message` is not
    // reachable off the `ok: false` arm without saying so here.
    const check: { ok: boolean; message?: string } = validateDraft({
      ...draft,
      photos: [...kept, ...picked.map((item) => item.key)],
    });
    if (!check.ok) {
      setError(check.message ?? "Write something first.");
      return;
    }

    setError(null);
    const files = picked.map((item) => item.file);
    const saved = isEditing
      ? await onUpdate(entry.id, draft, files, removed)
      : await onCreate(draft, files);

    if (saved) {
      onOpenChange(false);
      return;
    }
    setError(
      isEditing
        ? "That rewrite didn't save. Your words are still here, so try again."
        : "That didn't save. Your words are still here, so try again."
    );
  };

  const bodyLeft = MAX_BODY - body.trim().length;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        data-testid="diary-composer"
        className="flex h-[92dvh] max-h-[92dvh] flex-col gap-0 rounded-t-2xl border-t border-border bg-background p-0 [&>button]:inline-flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center [&>button]:rounded-[10px] [&>button]:opacity-100"
      >
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <header className="shrink-0 border-b border-border px-5 pb-4 pr-16 pt-5">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              {isEditing ? "Rewriting" : "A new page"}
            </p>
            <SheetTitle className="mt-1 font-serif text-2xl font-bold leading-tight tracking-tight text-foreground">
              {isEditing ? "Say it again, better" : "Dear diary"}
            </SheetTitle>
            <SheetDescription className="sr-only">
              Write an entry for the shared diary: a title, the entry itself, how the day felt,
              and up to {MAX_PHOTOS} photos.
            </SheetDescription>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-rose">
              {longDay(entryDate)}
            </p>
          </header>

          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
            <div>
              <label
                htmlFor="diary-title-field"
                className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
              >
                Title (optional)
              </label>
              <input
                id="diary-title-field"
                data-testid="diary-title"
                type="text"
                value={title}
                maxLength={MAX_TITLE}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="The one about the rain"
                className="mt-1 min-h-[44px] w-full border-0 border-b border-border bg-transparent px-0 py-2 font-serif text-2xl font-bold tracking-tight text-foreground transition-gentle placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-muted-foreground focus:border-foreground focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-3">
                <label
                  htmlFor="diary-body-field"
                  className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
                >
                  The entry
                </label>
                {bodyLeft < 400 && (
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                    {bodyLeft} left
                  </span>
                )}
              </div>
              <Textarea
                id="diary-body-field"
                data-testid="diary-body"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="How the day actually went. Jangan malu-malu, nobody else is reading this."
                className="mt-2 min-h-[180px] rounded-[10px] border-border bg-card text-[15px] leading-relaxed"
              />
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                How it felt (optional)
              </p>
              <div className="mt-2">
                <MoodPicker value={mood} onChange={setMood} />
              </div>
            </div>

            <PhotoStrip
              photos={photos}
              max={MAX_PHOTOS}
              onAdd={handleAdd}
              onRemove={handleRemove}
              disabled={isSaving}
              notice={
                full ? `${MAX_PHOTOS} is the limit. Remove one to swap it in.` : notice
              }
            />
          </div>

          <footer className="shrink-0 space-y-3 border-t border-border bg-background px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
            {error && (
              <p
                data-testid="diary-error"
                role="alert"
                className="flex items-start gap-2 rounded-[10px] border border-destructive/30 bg-destructive/5 px-3 py-2.5 font-sans text-sm leading-relaxed text-destructive"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {error}
              </p>
            )}

            <div className="flex items-center gap-3">
              <SheetClose asChild>
                <button
                  type="button"
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[10px] border border-border px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground transition-gentle hover:border-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Not now
                </button>
              </SheetClose>
              <button
                type="submit"
                data-testid="diary-submit"
                disabled={isSaving}
                className="inline-flex min-h-[44px] flex-[1.6] items-center justify-center gap-2 rounded-[10px] border border-primary bg-primary px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-primary-foreground transition-gentle hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    Saving…
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" aria-hidden />
                    {isEditing ? "Save the rewrite" : "Save this page"}
                  </>
                )}
              </button>
            </div>
          </footer>
        </form>
      </SheetContent>
    </Sheet>
  );
};

export default DiaryComposer;
