import { useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, BookHeart, HeartHandshake, PenLine, RefreshCw, Unplug } from "lucide-react";
import { Eyebrow, DisplayHeading } from "@/components/editorial";
import { Skeleton } from "@/components/ui/skeleton";
import DiaryComposer from "@/components/diary/DiaryComposer";
import DiaryEntryCard from "@/components/diary/DiaryEntryCard";
import NotifyMeButton from "@/components/diary/NotifyMeButton";
import GiftOpened from "@/components/diary/gifts/GiftOpened";
import GiftShelf from "@/components/diary/gifts/GiftShelf";
import { useDiary, useDiaryUnread } from "@/hooks/useDiary";
import { useDiaryGifts } from "@/hooks/useDiaryGifts";
import { usePostcards } from "@/hooks/usePostcards";
import { useAdventure } from "@/contexts/AdventureContext";
import { sortEntries } from "@/utils/diaryValidation";
import { cardNames, findDesign } from "@/utils/postcardDesigns";
import type { DiaryGift } from "@/utils/gifts";
import type { DiaryEntry, DiaryEntryDraft } from "@/types/diary";

/** §8 primary CTA. Full width on a phone, where it is the only thing to press. */
const PRIMARY_CTA =
  "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] border border-primary bg-primary px-5 py-3 font-mono text-[11px] uppercase tracking-[0.14em] text-primary-foreground transition-gentle hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto";

/** The feed's card silhouette, standing in while the read is in flight — the
 *  same radius, rail and rhythm, so nothing jumps when the real pages land. */
const FeedSkeleton = () => (
  <div className="mt-8 space-y-5" aria-busy="true" aria-live="polite">
    <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
      <BookHeart className="h-4 w-4 animate-pulse text-rose" aria-hidden />
      Turning the pages…
    </p>
    {[0, 1].map((row) => (
      <div
        key={row}
        className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 pl-6"
      >
        <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-border" />
        <Skeleton className="h-3 w-28" />
        <Skeleton className="mt-3 h-3 w-20" />
        <Skeleton className="mt-5 h-6 w-2/3" />
        <Skeleton className="mt-3 h-3 w-full" />
        <Skeleton className="mt-2 h-3 w-11/12" />
        <Skeleton className="mt-2 h-3 w-4/6" />
        <Skeleton className="mt-5 h-11 w-3/4 rounded-full" />
      </div>
    ))}
  </div>
);

/**
 * The shared diary.
 *
 * The feed is the page — everything else is chrome around it. Newest first,
 * one card per entry, and authorship legible from the binding edge before a
 * word is read (see `DiaryEntryCard`). Rose belongs to the partner here: their
 * cards, their unread dot, the pairing invitation. Anything you wrote yourself
 * is set in the quiet voice.
 */
const DiaryPage = () => {
  const {
    entries,
    status,
    error,
    currentUserId,
    isLinked,
    createEntry,
    updateEntry,
    deleteEntry,
    toggleReaction,
    isSaving,
  } = useDiary();
  const { markSeen } = useDiaryUnread();
  const { adminAccount } = useAdventure();
  const { photoDesigns, hidden, names, isLoading: cardsLoading } = usePostcards();

  const gifts = useDiaryGifts(currentUserId);
  const [shelfOpen, setShelfOpen] = useState(false);
  const [opened, setOpened] = useState<DiaryGift | null>(null);
  // "me" and "you" are what the card says when it has no names to go by.
  const { to, from } = cardNames(currentUserId, names);
  const partnerName = to === "you" ? "your partner" : to;

  const openGift = async (gift: DiaryGift) => {
    const inside = await gifts.open(gift);
    if (!inside) return;
    setShelfOpen(false);
    setOpened(inside);
  };

  const create = async (draft: DiaryEntryDraft, files: File[]) => {
    const saved = await createEntry(draft, files);
    if (saved) void gifts.settle(0);
    return saved;
  };

  const remove = async (id: string) => {
    const gone = await deleteEntry(id);
    if (gone) gifts.refresh();
    return gone;
  };

  const readPage = (entryId: string) => {
    setShelfOpen(false);
    // After the sheet has let go of the page, or the scroll is refused.
    window.setTimeout(() => {
      document.querySelector(`[data-entry-id="${entryId}"]`)?.scrollIntoView({ block: "center" });
    }, 350);
  };

  const [composerOpen, setComposerOpen] = useState(false);
  const [editing, setEditing] = useState<DiaryEntry | null>(null);

  // Seeing the diary is what clears the partner's unread dot, so it waits until
  // the entries are on screen. Once per visit and account: the stamp is a write,
  // and re-running it on every render would be a loop.
  const loaded = status === "entries" || status === "empty";
  const stampedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded || stampedFor.current === currentUserId) return;
    stampedFor.current = currentUserId;
    markSeen();
  }, [loaded, currentUserId, markSeen]);

  const ordered = useMemo(() => sortEntries(entries), [entries]);
  const ownCount = useMemo(
    () => (currentUserId ? ordered.filter((entry) => entry.userId === currentUserId).length : 0),
    [ordered, currentUserId]
  );
  const theirCount = ordered.length - ownCount;

  const openNew = () => {
    setEditing(null);
    setComposerOpen(true);
  };

  const openEdit = (entry: DiaryEntry) => {
    setEditing(entry);
    setComposerOpen(true);
  };

  // Not until the couple is read, or a linked pair sees "Link your partner" flash by.
  const showSolo = loaded && adminAccount.checked && !isLinked;

  return (
    <>
      <Helmet>
        <title>Diary · Your Special Day</title>
      </Helmet>

      <main
        data-testid="diary-page"
        className="min-h-screen bg-background pb-24 pt-28"
      >
        {/* `container px-6` is the documented page gutter (DESIGN_SYSTEM §6);
            the 2xl cap keeps the feed a reading column rather than a grid. */}
        <div className="container mx-auto max-w-2xl px-6">
          <motion.header
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="mb-2"
          >
            <Eyebrow no="Nº 08">The diary</Eyebrow>
            <DisplayHeading className="mt-4">
              Things we <em>meant</em> to tell each other<span className="dot-accent">.</span>
            </DisplayHeading>
            <p className="mt-4 max-w-[52ch] font-sans text-base leading-relaxed text-muted-foreground">
              One page each, on any day worth writing about. Pick a mood, add up to four photos,
              then go and leave something on theirs.
            </p>

            {ordered.length > 0 && (
              <p className="mt-6 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                {ordered.length} {ordered.length === 1 ? "page" : "pages"}
                <span className="text-muted-foreground/40"> · </span>
                {ownCount} yours
                <span className="text-muted-foreground/40"> · </span>
                <span className={theirCount > 0 ? "text-rose" : undefined}>{theirCount} theirs</span>
              </p>
            )}

            {ordered.length > 0 && (
              <button
                type="button"
                data-testid="diary-new-entry"
                onClick={openNew}
                className={`${PRIMARY_CTA} mt-4`}
              >
                <PenLine className="h-4 w-4" aria-hidden />
                Write today's page
              </button>
            )}

            {gifts.gifts.length > 0 && (
              <button
                type="button"
                data-testid="gift-shelf-open"
                onClick={() => setShelfOpen(true)}
                className={`mt-3 inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] border border-border bg-card px-5 py-3 font-mono text-[11px] uppercase tracking-[0.14em] text-foreground transition-gentle hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:mt-4 sm:w-auto sm:align-top ${ordered.length > 0 ? "sm:ml-3" : ""}`}
              >
                Gift shelf
              </button>
            )}

            {isLinked && <NotifyMeButton />}
          </motion.header>

          {showSolo && (
            <motion.aside
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="mt-8 flex items-start gap-3 rounded-2xl border border-dashed border-rose/40 bg-rose/5 p-5"
            >
              <HeartHandshake className="mt-0.5 h-4 w-4 shrink-0 text-rose" aria-hidden />
              <div className="min-w-0">
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-rose">
                  Just you, for now
                </p>
                <p className="mt-2 font-sans text-sm leading-relaxed text-muted-foreground">
                  Nobody is paired with this diary yet, so every page is yours. That's fine too.
                  Link up and you'll both write in the same book.
                </p>
                <Link
                  to="/trainer-card"
                  className="tap-44 mt-3 inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-rose transition-gentle hover:text-rose/80"
                >
                  Link your partner
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </div>
            </motion.aside>
          )}

          {status === "error" && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="mt-8 rounded-2xl border border-destructive/30 bg-destructive/5 p-6"
            >
              <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-destructive">
                <Unplug className="h-4 w-4" aria-hidden />
                The book stayed shut
              </p>
              <p className="mt-3 font-serif text-2xl italic leading-snug text-foreground">
                We couldn't reach the diary just now.
              </p>
              <p className="mt-2 max-w-[52ch] font-sans text-sm leading-relaxed text-muted-foreground">
                Nothing either of you wrote is lost. The page just didn't load, so give it a moment
                and open it again.
              </p>
              {error?.message && (
                <p className="mt-3 break-words font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                  {error.message}
                </p>
              )}
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="tap-44 mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border border-border px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-foreground transition-gentle hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RefreshCw className="h-4 w-4" aria-hidden />
                Try again
              </button>
            </motion.div>
          )}

          {status === "loading" && <FeedSkeleton />}

          {status === "signed-out" && (
            <p
              data-testid="diary-signed-out"
              className="mt-8 rounded-2xl border border-dashed border-border bg-card/60 p-8 text-center font-serif text-2xl italic leading-snug text-muted-foreground sm:p-10"
            >
              Log in to open your diary.
            </p>
          )}

          {status === "empty" && (
            <motion.div
              data-testid="diary-empty"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
              className="mt-8 rounded-2xl border border-dashed border-border bg-card/60 p-8 text-center sm:p-10"
            >
              <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-xl border border-rose/30 bg-rose/10">
                <BookHeart className="h-4 w-4 text-rose" aria-hidden />
              </span>
              <p className="mt-5 font-serif text-2xl italic leading-snug text-muted-foreground">
                The first page is still blank.
              </p>
              <p className="mx-auto mt-3 max-w-[38ch] font-sans text-sm leading-relaxed text-muted-foreground">
                Start with today, even if nothing much happened. Those are the days worth having
                written down a year from now.
              </p>
              <button
                type="button"
                data-testid="diary-new-entry"
                onClick={openNew}
                className={`${PRIMARY_CTA} mt-6`}
              >
                <PenLine className="h-4 w-4" aria-hidden />
                Write the first page
              </button>
            </motion.div>
          )}

          {ordered.length > 0 && (
            <div className="mt-8 space-y-5">
              <AnimatePresence initial={false}>
                {ordered.map((entry, index) => {
                  const design = findDesign(entry.design, photoDesigns);
                  return (
                    <DiaryEntryCard
                      key={entry.id}
                      entry={entry}
                      index={index}
                      design={design}
                      designPending={!!entry.design && !design && cardsLoading}
                      names={names}
                      isOwn={!!currentUserId && entry.userId === currentUserId}
                      currentUserId={currentUserId}
                      onEdit={openEdit}
                      onDelete={remove}
                      gift={gifts.byEntry.get(entry.id) ?? null}
                      onOpenGift={openGift}
                      openingGift={gifts.openingId === gifts.byEntry.get(entry.id)?.id && !!gifts.openingId}
                      onReact={toggleReaction}
                    />
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      </main>

      <DiaryComposer
        open={composerOpen}
        onOpenChange={setComposerOpen}
        entry={editing}
        isSaving={isSaving || gifts.isSending}
        photoDesigns={photoDesigns}
        hiddenDesigns={hidden}
        names={names}
        currentUserId={currentUserId}
        isLinked={isLinked}
        gifts={gifts.ready ? { coins: gifts.coins, onSend: gifts.sendGift } : undefined}
        onCreate={create}
        onUpdate={updateEntry}
      />
      <GiftShelf
        open={shelfOpen}
        onOpenChange={setShelfOpen}
        gifts={gifts.gifts}
        entries={ordered}
        partner={partnerName}
        onOpenGift={openGift}
        onReadPage={readPage}
      />
      <GiftOpened
        gift={opened}
        to={from === "me" ? "you" : from}
        from={partnerName}
        onClose={() => setOpened(null)}
        onShelf={() => {
          setOpened(null);
          setShelfOpen(true);
        }}
      />
    </>
  );
};

export default DiaryPage;
