import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Check } from "lucide-react";
import { Eyebrow } from "@/components/editorial";
import HeroHeading from "@/components/HeroHeading";
import { useUnsaved } from "@/components/admin/kit/AdminProvider";
import { SectionHead } from "@/components/admin/kit/Parts";
import { hintCls, inputCls, primaryBtn, quietBtn } from "@/components/admin/kit/styles";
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
  { id: "coupons", label: "Line on the coupon page", hint: "Ends the opening on your coupon page. Leave empty to hide it.", rows: 2 },
  { id: "bookDate", label: "Date on the memory book receipt", hint: "For example the day you got together. Leave empty to hide it." },
];

const ERRORS: Partial<Record<Status, string>> = {
  "not-allowed": "Only the one who set up your couple can change this.",
  "signed-out": "You're signed out. Sign in and try again.",
  "not-set-up": "This isn't switched on in the database yet, so nothing was saved.",
  failed: "Couldn't save. Your words are still here. Check your connection and try again.",
};

const same = (a: HeroCopy, b: HeroCopy) => FIELDS.every(({ id }) => a[id] === b[id]);

/** Admin → Home page: this couple's own words (see utils/heroCopy.ts). */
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

  useUnsaved("page", changed);

  const intro = <SectionHead title="Home page" sub="The words at the top of your main page, and a line each on two others. Only the two of you see them." />;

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
              <button type="button" onClick={() => void load()} className={quietBtn}>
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
      <p className="!mt-2 break-words text-sm text-muted-foreground">Browser tab: {heroPageTitle(shown)}</p>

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
            className: inputCls,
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
                <p id={`hero-${id}-hint`} className={hintCls}>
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
              Saved. Your pages are updated.
              <Link to="/" className="inline-flex min-h-11 items-center underline underline-offset-4">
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
            className={`${primaryBtn} w-full sm:w-auto sm:px-8`}
          >
            {status === "saving" ? "Saving…" : "Save"}
          </button>
          {!same(draft, HERO_DEFAULTS) && (
            <button
              type="button"
              onClick={() => edit(HERO_DEFAULTS)}
              disabled={status === "saving"}
              className={quietBtn}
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
