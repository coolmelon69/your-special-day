import { useState } from "react";
import { motion } from "framer-motion";
import { Heart, Pencil, PenLine, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MOODS } from "@/types/diary";
import type { DiaryEntry, ReactionKey } from "@/types/diary";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { cardDate, cardNames, cardPhotos } from "@/utils/postcardDesigns";
import type { PostcardDesign } from "@/types/postcard";
import EntryPhotos from "./EntryPhotos";
import PostcardFlip from "./postcard/PostcardFlip";
import ReactionBar from "./ReactionBar";
import PageGift from "./gifts/PageGift";
import type { DiaryGift } from "@/utils/gifts";

interface DiaryEntryCardProps {
  entry: DiaryEntry;
  isOwn: boolean;
  currentUserId: string | null;
  index: number;
  /** The card it was sent in. Null is the plain page. */
  design?: PostcardDesign | null;
  /** Its card is still being fetched, so hold the space rather than flash the plain page. */
  designPending?: boolean;
  /** User id to name, for the lines written on a card. */
  names?: Record<string, string>;
  /** The gift sent with this page, if there was one. */
  gift?: DiaryGift | null;
  onOpenGift?: (gift: DiaryGift) => void;
  openingGift?: boolean;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entryId: string) => Promise<boolean>;
  onReact: (entryId: string, key: ReactionKey) => Promise<void>;
}

const pad = (value: number) => String(value).padStart(2, "0");
const isoDay = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/**
 * `entry_date` is the day the entry is *about*, so it is read as a calendar
 * day in the reader's own timezone — parsed field by field rather than through
 * `new Date("2026-09-16")`, which UTC-shifts and can show yesterday.
 */
const dayLabel = (entryDate: string): string => {
  const parts = entryDate?.split("-").map(Number) ?? [];
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return entryDate ?? "";

  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(date.getTime())) return entryDate;

  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (isoDay(date) === isoDay(today)) return "Today";
  if (isoDay(date) === isoDay(yesterday)) return "Yesterday";

  return date
    .toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
    })
    .replace(",", " ·");
};

/** A minute of slack, so the write's own `updated_at` doesn't read as a rewrite. */
const wasEdited = (entry: DiaryEntry): boolean => {
  const created = Date.parse(entry.createdAt ?? "");
  const updated = Date.parse(entry.updatedAt ?? "");
  if (Number.isNaN(created) || Number.isNaN(updated)) return false;
  return updated - created > 60_000;
};

/**
 * One page of the diary.
 *
 * Whose page it is has to land before a word is read, so authorship is said
 * four times over: a rose rule down the binding edge, a rose border and tint,
 * a rose byline, and the byline's own wording ("They wrote" / "You wrote").
 * Rose is the partner's voice throughout the feature — the same rose as the
 * unread dot in the nav, which only ever points at their writing.
 */
const DiaryEntryCard = ({
  entry,
  isOwn,
  currentUserId,
  index,
  design = null,
  designPending = false,
  names = {},
  gift = null,
  onOpenGift,
  openingGift = false,
  onEdit,
  onDelete,
  onReact,
}: DiaryEntryCardProps) => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // A card shows only what fits. `readOpen` is the reader asking for all of it.
  const [cut, setCut] = useState(false);
  const [readOpen, setReadOpen] = useState(false);
  const onCard = !!design || designPending;
  const photos = cardPhotos(design, entry.photos ?? []);

  const mood = MOODS.find((option) => option.key === entry.mood);
  const edited = wasEdited(entry);
  const { to, from } = cardNames(entry.userId, names);
  const partnerName = isOwn ? (to === "you" ? "Your partner" : to) : from === "me" ? "your partner" : from;

  const handleDelete = async () => {
    setIsDeleting(true);
    const removed = await onDelete(entry.id);
    if (removed) {
      setConfirmOpen(false);
    } else {
      toast.error("That page wouldn't tear out. Try again in a moment.");
    }
    setIsDeleting(false);
  };

  return (
    <motion.article
      data-testid="diary-entry"
      data-entry-id={entry.id}
      data-own={isOwn ? "true" : "false"}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.2 } }}
      transition={{ duration: 0.45, delay: Math.min(index, 5) * 0.06, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "relative overflow-hidden rounded-2xl border p-5 pl-6 transition-gentle",
        isOwn ? "border-border bg-card" : "border-rose/40 bg-rose/5 shadow-romantic"
      )}
    >
      {/* The binding edge. It is the first thing the eye lands on down a feed,
          so it is the cheapest place to say whose page this is. */}
      <span
        aria-hidden
        className={cn("absolute inset-y-0 left-0 w-[3px]", isOwn ? "bg-border" : "bg-rose")}
      />

      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={cn(
              "inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em]",
              isOwn ? "text-muted-foreground" : "text-rose"
            )}
          >
            {isOwn ? (
              <PenLine className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <Heart className="h-4 w-4 shrink-0 text-rose" aria-hidden />
            )}
            {isOwn ? "You wrote" : "They wrote"}
          </p>
          <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
            {dayLabel(entry.entryDate)}
            {edited && " · edited"}
          </p>
        </div>

        {isOwn && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-testid="diary-edit"
              onClick={() => onEdit(entry)}
              aria-label="Edit this entry"
              title="Edit this entry"
              className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-transparent text-muted-foreground transition-gentle hover:border-border hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Pencil className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              data-testid="diary-delete"
              onClick={() => setConfirmOpen(true)}
              aria-label="Delete this entry"
              title="Delete this entry"
              className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-transparent text-muted-foreground transition-gentle hover:border-destructive/40 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
      </header>

      {design && (
        <div className="mt-4">
          <PostcardFlip
            design={design}
            onFit={setCut}
            words={{
              title: entry.title ?? "",
              body: entry.body,
              date: cardDate(entry.entryDate),
              ...cardNames(entry.userId, names),
              photo: photos.onCard,
            }}
          />
        </div>
      )}
      {!design && designPending && (
        <div aria-hidden className="mt-4 aspect-[3/2] w-full animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
      )}

      {mood && (
        <span
          data-testid="diary-entry-mood"
          data-mood={mood.key}
          className="mt-3 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wide text-muted-foreground"
        >
          <span className="text-sm leading-none" aria-hidden>
            {mood.emoji}
          </span>
          {mood.label}
        </span>
      )}

      {design && cut && (
        <button
          type="button"
          data-testid="diary-read-full"
          aria-expanded={readOpen}
          onClick={() => setReadOpen((open) => !open)}
          className="mt-2 flex min-h-[44px] items-center font-sans text-sm font-semibold text-rose underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {readOpen ? "Close the full page" : "Read the full page"}
        </button>
      )}

      {/* On a card the words are drawn, cut to fit and hidden from screen
          readers, so the real text is always here too: read out, and shown
          when someone opens the full page. */}
      {entry.title && (
        <h2
          data-testid="diary-entry-title"
          className={cn(
            "font-serif text-2xl font-bold leading-tight tracking-tight text-foreground",
            onCard && !readOpen ? "sr-only" : "mt-3"
          )}
        >
          {entry.title}
        </h2>
      )}

      <p
        data-testid="diary-entry-body"
        className={cn(
          "whitespace-pre-wrap break-words font-sans text-[15px] leading-relaxed text-foreground/90",
          onCard && !readOpen ? "sr-only" : "mt-2 max-w-[68ch]"
        )}
      >
        {entry.body}
      </p>

      <EntryPhotos photos={photos.below} label={entry.title || "Diary entry"} />

      {gift && onOpenGift && <PageGift gift={gift} partner={partnerName} onOpen={onOpenGift} opening={openingGift} />}

      <div className="mt-4 border-t border-border pt-3">
        <ReactionBar entry={entry} currentUserId={currentUserId} onToggle={onReact} />
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="max-w-[min(26rem,calc(100vw-2rem))] rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif text-2xl font-bold tracking-tight">
              Tear this page out?
            </AlertDialogTitle>
            <AlertDialogDescription className="font-sans text-sm leading-relaxed">
              {entry.title ? `“${entry.title}” goes` : "This entry goes"} for both of you, along
              with its photos and any reaction left on it. There's no undo.
              {gift &&
                (gift.openedAt
                  ? ` ${partnerName} has opened the gift, so it stays with them.`
                  : ` The gift hasn't been opened, so your ${gift.price} coins come back.`)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px] rounded-[10px]">Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                // Radix closes on click; hold it open so the button can say
                // the row is still going.
                event.preventDefault();
                void handleDelete();
              }}
              disabled={isDeleting}
              className="min-h-[44px] rounded-[10px] bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? "Tearing…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </motion.article>
  );
};

export default DiaryEntryCard;
