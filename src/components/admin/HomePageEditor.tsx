import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Check } from "lucide-react";
import { Eyebrow } from "@/components/editorial";
import HeroHeading from "@/components/HeroHeading";
import { useAdventure } from "@/contexts/AdventureContext";
import { supabase } from "@/utils/supabaseClient";
import {
  HERO_DEFAULTS,
  HERO_LIMITS,
  cleanHeroForSave,
  heroPageTitle,
  loadHeroCopy,
  pinkIsMissing,
  resolveHeroCopy,
  saveHeroCopy,
  writeCachedHero,
  type HeroCopy,
} from "@/utils/heroCopy";

type Field = keyof HeroCopy;
type Status = "idle" | "saving" | "saved" | "not-allowed" | "signed-out" | "not-set-up" | "failed";

const FIELDS: { id: Field; label: string; hint?: string; rows?: number }[] = [
  { id: "eyebrow", label: "Small line on top", hint: "Leave empty to hide it." },
  { id: "heading", label: "Big headline", rows: 3 },
  { id: "pink", label: "Words in pink", hint: "Type them exactly as they appear in the headline." },
  { id: "intro", label: "Text underneath", hint: "Leave empty to hide it.", rows: 4 },
];

const ERRORS: Partial<Record<Status, string>> = {
  "not-allowed": "Only the one who set up your couple can change this.",
  "signed-out": "You're signed out. Sign in and try again.",
  "not-set-up": "This isn't switched on in the database yet, so nothing was saved.",
  failed: "Couldn't save. Your words are still here. Check your connection and try again.",
};

/* 16px text so iPhones don't zoom in on tap. */
const INPUT =
  "w-full rounded-[10px] border border-border bg-background px-3 py-2.5 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";
const LINK = "min-h-11 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground";

const same = (a: HeroCopy, b: HeroCopy) => FIELDS.every(({ id }) => a[id] === b[id]);

/** Admin → Home page: the words at the top of this couple's main page. */
const HomePageEditor = () => {
  const { user } = useAdventure();
  /** What the main page shows now. Null until it has loaded. */
  const [live, setLive] = useState<HeroCopy | null>(null);
  const [draft, setDraft] = useState<HeroCopy>(HERO_DEFAULTS);
  const [loadError, setLoadError] = useState<"not-set-up" | "failed" | null>(null);
  const [status, setStatus] = useState<Status>("idle");

  const load = useCallback(async () => {
    setLoadError(null);
    const result = await loadHeroCopy(supabase);
    // On a failed read the boxes stay away, so the original words can't be
    // saved over the ones already there.
    if (result.ok === false) return setLoadError(result.reason);
    const copy = resolveHeroCopy(result.saved);
    setLive(copy);
    setDraft(copy);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const edit = (changes: Partial<HeroCopy>) => {
    setDraft((current) => ({ ...current, ...changes }));
    setStatus("idle");
  };

  const cleaned = cleanHeroForSave(draft);
  const shown = resolveHeroCopy(cleaned.ok ? cleaned.value : draft);
  const changed = live !== null && (!cleaned.ok || !same(shown, live));

  const save = async () => {
    if (!cleaned.ok || !changed) return;
    setStatus("saving");
    const result = await saveHeroCopy(supabase, user?.id ?? null, cleaned.value);
    if (result.ok === false) return setStatus(result.reason);
    // This device shows the new words on the very next visit to the main page.
    if (user) writeCachedHero(localStorage, user.id, cleaned.value);
    setLive(shown);
    setDraft(shown);
    setStatus("saved");
  };

  const intro = (
    <div>
      <h2 className="font-serif text-2xl font-bold text-foreground">Home page</h2>
      <p className="mt-1 text-sm text-muted-foreground">Change the words at the top of your main page. Only the two of you see them.</p>
    </div>
  );

  if (!live) {
    return (
      <div className="space-y-6">
        {intro}
        <div aria-live="polite" className="text-sm text-foreground">
          {loadError === null ? (
            <p className="text-muted-foreground">Loading your words…</p>
          ) : loadError === "not-set-up" ? (
            <p>This isn't switched on in the database yet.</p>
          ) : (
            <p>
              Couldn't load your words.{" "}
              <button type="button" onClick={() => void load()} className={LINK}>
                Try again
              </button>
            </p>
          )}
        </div>
      </div>
    );
  }

  const error = !cleaned.ok ? "The headline can't be empty." : ERRORS[status];

  return (
    <div className="space-y-6">
      {intro}

      <section aria-label="How it will look" className="rounded-xl border border-border bg-gradient-hero p-5 md:p-6">
        {shown.eyebrow && <Eyebrow no="Nº 01">{shown.eyebrow}</Eyebrow>}
        <HeroHeading copy={shown} as="h2" className="mt-3 break-words text-3xl md:text-4xl lg:text-4xl" />
        {shown.intro && (
          <p className="mt-3 break-words text-sm leading-relaxed text-muted-foreground">{shown.intro}</p>
        )}
      </section>
      <p className="!mt-2 break-words text-xs text-muted-foreground">Browser tab: {heroPageTitle(shown)}</p>

      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {FIELDS.map(({ id, label, hint, rows }) => {
          const missing = id === "pink" && pinkIsMissing(shown.heading, draft.pink);
          const props = {
            id: `hero-${id}`,
            value: draft[id],
            maxLength: HERO_LIMITS[id],
            disabled: status === "saving",
            "aria-describedby": hint ? `hero-${id}-hint` : undefined,
            className: INPUT,
          };
          return (
            <div key={id} className="space-y-1.5">
              <label htmlFor={props.id} className="block text-sm font-medium text-foreground">
                {label}
              </label>
              {rows ? (
                <textarea {...props} rows={rows} onChange={(e) => edit({ [id]: e.target.value })} />
              ) : (
                <input {...props} type="text" onChange={(e) => edit({ [id]: e.target.value })} />
              )}
              {hint && (
                <p id={`hero-${id}-hint`} className="text-xs text-muted-foreground">
                  {missing ? `“${draft.pink.trim()}” isn't in your headline, so nothing will be pink.` : hint}
                </p>
              )}
            </div>
          );
        })}

        <div aria-live="polite" className="min-h-5 text-sm">
          {error ? (
            <p className="flex items-start gap-2 text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              {error}
            </p>
          ) : status === "saved" ? (
            <p className="flex flex-wrap items-center gap-x-2 text-foreground">
              <Check className="h-4 w-4 text-primary" />
              Saved. Your main page is updated.
              <Link to="/" className="underline underline-offset-4">
                View main page
              </Link>
            </p>
          ) : changed && status !== "saving" ? (
            <p className="text-muted-foreground">Not saved yet. Your main page still has the old words.</p>
          ) : null}
        </div>

        <div className="flex flex-col items-center gap-x-5 gap-y-2 sm:flex-row">
          <button
            type="submit"
            disabled={!changed || !cleaned.ok || status === "saving"}
            className="min-h-11 w-full rounded-[10px] bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground transition hover:brightness-95 disabled:opacity-50 sm:w-auto"
          >
            {status === "saving" ? "Saving…" : "Save"}
          </button>
          {!same(draft, HERO_DEFAULTS) && (
            <button
              type="button"
              onClick={() => edit(HERO_DEFAULTS)}
              disabled={status === "saving"}
              className={LINK}
            >
              Use the original words
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

export default HomePageEditor;
