import { Helmet } from "react-helmet-async";
import { Fragment, useEffect, useState } from "react";
import { motion, AnimatePresence, useScroll, useTransform } from "framer-motion";
import { Download, BookOpen, Trash2, X, Calendar, MapPin, Images, Printer, ChevronLeft, ChevronRight, CircleDot, LogIn } from "lucide-react";
import { useAdventure } from "@/contexts/AdventureContext";
import StopsNotReady from "@/components/StopsNotReady";
import AuthModal from "@/components/AuthModal";
import { EmptyCard, PageColumn, ScreenTitle, setupButton } from "@/components/setup/parts";
import { useSignedInUser } from "@/hooks/useSignedInUser";
import {
  generateMemoryBookPages,
  generateMemoryBookHTML,
  downloadMemoryBook,
  checkpointKey,
} from "@/utils/memoryBookGenerator";
import type { MemoryBookPage } from "@/utils/memoryBookGenerator";
import type { Photo } from "@/components/TimelineSection";
import OfflineSyncPill from "@/components/OfflineSyncPill";
import { Link, useLocation } from "react-router-dom";
import { loadCouponAchievements, syncCheckpointPhoto } from "@/utils/supabaseSync";
import { Eyebrow, KineticHeading, EditorialFigure } from "@/components/editorial";
import DevelopFilmPanel from "@/components/DevelopFilmPanel";
import { mosaicLayout, stepPhotoIndex, type MosaicVariant } from "@/utils/memoryBookMosaic";
import { cn } from "@/lib/utils";
import { useHeroCopy } from "@/hooks/useHeroCopy";
import { useDialogLayer } from "@/hooks/useDialogLayer";

const ACHIEVEMENT_STORAGE_KEY = "coupon-achievements";

// Desktop grid card: the photo panel's shape follows the stop's photo count.
const MOSAIC_GRID: Record<MosaicVariant, string> = {
  one: "grid-cols-1",
  two: "grid-cols-2",
  three: "grid-cols-[2fr_1fr] grid-rows-2",
  many: "grid-cols-[2fr_1fr] grid-rows-3",
};
const MOSAIC_FIRST_TILE: Record<MosaicVariant, string> = {
  one: "",
  two: "",
  three: "row-span-2",
  many: "row-span-3",
};
const DEVELOPED_STORAGE_KEY = "memory-book-developed";

// ponytail: `checkpoint_photos` has no `is_developed` column, and reloadPhotosFromCloud wipes the
// local store before repopulating from it — so the develop flag can only survive here. Add the
// column (and map it in supabaseSync) if develop state ever needs to follow the user across devices.
const loadDevelopedIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DEVELOPED_STORAGE_KEY);
    return new Set<string>(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set<string>();
  }
};

const saveDevelopedIds = (ids: Set<string>) => {
  try {
    localStorage.setItem(DEVELOPED_STORAGE_KEY, JSON.stringify([...ids]));
  } catch (error) {
    console.error("Could not persist developed photos:", error);
  }
};

function convertCouponId(id: number | string): number {
  if (typeof id === "number") return id;
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    const char = id.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash;
  }
  return 10000 + Math.abs(hash);
}

/** A fresh page for each account, so nothing of one person's book stays up for the next. */
const MemoryBookPage = () => {
  const { user } = useAdventure();
  return <MemoryBook key={user?.id ?? "signed-out"} />;
};

const MemoryBook = () => {
  const { getAllPhotos, itineraryState, stopsStatus, deletePhoto, refreshPhotos, reloadPhotosFromCloud, user, coupons, upsertPhoto } = useAdventure();
  const words = useHeroCopy();
  const location = useLocation();
  const [pages, setPages] = useState<MemoryBookPage[]>([]);
  const [undevelopedPhotos, setUndevelopedPhotos] = useState<Photo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<{ photo: Photo; page: MemoryBookPage } | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const account = useSignedInUser();

  const { scrollYProgress } = useScroll();
  const centerColY = useTransform(scrollYProgress, [0, 1], [0, -100]);
  const outerColY = useTransform(scrollYProgress, [0, 1], [0, 50]);

  const loadMemoryBook = async () => {
    setIsLoading(true);
    try {
      if (user) {
        await reloadPhotosFromCloud();
      }
      const photos = await getAllPhotos();
      const developedIds = loadDevelopedIds();
      const stopKeys = new Set(itineraryState.map(checkpointKey));

      // A frame is latent while it is either explicitly undeveloped, or filed under a stop that
      // isn't on the itinerary — both cases mean it would never surface on a page.
      const isLatent = (photo: Photo) =>
        !developedIds.has(photo.id) &&
        (photo.isDeveloped === false || !stopKeys.has(photo.checkpointId));

      const developed = photos.filter((p) => !isLatent(p));
      const undeveloped = photos.filter(isLatent);

      setUndevelopedPhotos(undeveloped);

      const memoryPages = generateMemoryBookPages(developed, itineraryState);
      setPages(memoryPages);
    } catch (error) {
      console.error("Error loading memory book:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // Photos are filed under the stops, so without those every one looks unfiled.
    if (location.pathname === "/memory-book" && stopsStatus === "ready") {
      loadMemoryBook();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, itineraryState, stopsStatus, user]);

  const handleDeletePhoto = async (photoId: string, closeModalAfterDelete = false) => {
    if (!window.confirm("Are you sure you want to delete this photo? This cannot be undone.")) {
      return;
    }
    setDeletingPhotoId(photoId);
    try {
      await deletePhoto(photoId);
      await refreshPhotos();
      await loadMemoryBook();
      if (closeModalAfterDelete) {
        setSelectedPhoto(null);
      }
    } catch (error) {
      console.error("Error deleting photo:", error);
      alert("Failed to delete photo. Please try again.");
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const handleDownload = async () => {
    try {
      setIsDownloading(true);
      const stampsCompleted = itineraryState.filter((item) => item.isPast).length;
      const stampsTotal = itineraryState.length;
      let couponsRedeemed = 0;
      let redeemedCouponIds: number[] = [];
      if (user) {
        const remote = await loadCouponAchievements();
        redeemedCouponIds = remote?.data?.redeemedCouponIds ?? [];
        couponsRedeemed = redeemedCouponIds.length;
      }
      const redeemedCouponTitles = redeemedCouponIds.map((rid) => {
        const coupon = coupons.find((c) => convertCouponId(c.id) === rid);
        return coupon ? coupon.title : "Treasure claimed";
      });
      const displayCouponsRedeemed = redeemedCouponTitles.filter((t) => t !== "Treasure claimed").length;
      const stats = { stampsCompleted, stampsTotal, couponsRedeemed, redeemedCouponTitles, displayCouponsRedeemed };
      const html = await generateMemoryBookHTML(pages, stats, words?.bookDate);
      downloadMemoryBook(html);
    } catch (error) {
      console.error("Error generating memory book:", error);
      alert("Failed to generate memory book. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  };

  // assignments: photoId → checkpointKey chosen in the develop panel.
  const handleDevelopFilm = async (assignments: Record<string, string>) => {
    const developedIds = loadDevelopedIds();
    try {
      for (const photo of undevelopedPhotos) {
        const checkpointId = assignments[photo.id];
        if (!checkpointId) continue;

        const filed: Photo = { ...photo, checkpointId, isDeveloped: true };
        await upsertPhoto(filed);
        // Only photos already in Storage have a cloud row worth updating; local-only captures
        // would push their whole data URL into the metadata table.
        if (user && photo.storageUrl) {
          if (await syncCheckpointPhoto(filed, user.id)) await upsertPhoto({ ...filed, cloudSynced: true });
        }
        developedIds.add(photo.id);
      }
      saveDevelopedIds(developedIds);
      await loadMemoryBook();
    } catch (error) {
      console.error("Error developing film:", error);
      alert("Could not develop those frames. Please try again.");
    }
  };

  const handlePhotoClick = (photo: Photo, page: MemoryBookPage) => {
    setSelectedPhoto({ photo, page });
  };

  const handleCloseModal = () => {
    setSelectedPhoto(null);
  };
  const photoPanelRef = useDialogLayer(selectedPhoto !== null, handleCloseModal);

  // Previous / next inside the open stop, so photos behind a "+N" tile are reachable.
  const stepSelectedPhoto = (delta: number) => {
    setSelectedPhoto((current) => {
      if (!current) return current;
      const list = current.page.photos;
      const index = list.findIndex((p) => p.id === current.photo.id);
      const next = stepPhotoIndex(index, delta, list.length);
      return next === index ? current : { photo: list[next], page: current.page };
    });
  };

  const selectedIndex = selectedPhoto
    ? selectedPhoto.page.photos.findIndex((p) => p.id === selectedPhoto.photo.id)
    : -1;
  const selectedTotal = selectedPhoto ? selectedPhoto.page.photos.length : 0;

  useEffect(() => {
    if (!selectedPhoto) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") stepSelectedPhoto(-1);
      if (e.key === "ArrowRight") stepSelectedPhoto(1);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [selectedPhoto]);

  const formatTimestamp = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (stopsStatus === "failed") {
    return (
      <main className="grid min-h-screen place-items-center bg-background">
        <StopsNotReady />
      </main>
    );
  }

  if (isLoading || stopsStatus === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <motion.div
          className="text-center"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <BookOpen className="mx-auto mb-4 text-primary animate-pulse-soft" size={40} />
          <p className="font-serif text-xl text-muted-foreground font-light">Loading memories…</p>
        </motion.div>
      </div>
    );
  }

  if (pages.length === 0 && undevelopedPhotos.length === 0) {
    return (
      <>
        <Helmet>
          <title>Memory Book - Your Special Day</title>
        </Helmet>
        <main className="min-h-screen bg-background pt-16 md:pt-20">
          <PageColumn>
            <ScreenTitle eyebrow="Memory book">
              Your <em>memories</em>
            </ScreenTitle>
            <EmptyCard icon={Images} title="No photos yet" text="Add a photo when you check in at a stop, and it goes in your Memory book.">
              <img
                src="/images/cat.jpg"
                alt="A ginger kitten looking into the camera, beside a phone"
                className="mt-6 aspect-square w-full max-w-[15rem] rounded-2xl object-cover shadow-lavender"
              />
              {account.known && !account.id ? (
                <button type="button" className={cn(setupButton.primary, "mt-6")} onClick={() => setIsAuthOpen(true)}>
                  <LogIn aria-hidden />
                  Log in or create an account
                </button>
              ) : (
                <Link to="/stamps" className={cn(setupButton.primary, "mt-6")}>
                  <CircleDot aria-hidden />
                  Go to your stops
                </Link>
              )}
            </EmptyCard>
          </PageColumn>
          <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
        </main>
      </>
    );
  }

  const totalPhotos = pages.reduce((sum, page) => sum + page.photos.length, 0);

  return (
    <>
      <Helmet>
        <title>Memory Book - Your Special Day</title>
      </Helmet>

      <main className="min-h-screen bg-background pt-20 pb-24">
        <OfflineSyncPill />
        <div className="container px-6 py-12 md:py-20">

          {/* Page header */}
          <motion.div
            className="mb-14"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <Eyebrow no="Nº 03">our story</Eyebrow>
            <KineticHeading>
              Memory <em>Book</em><span className="dot-accent">.</span>
            </KineticHeading>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mt-6">
              <p className="font-sans font-light text-muted-foreground text-lg">
                {totalPhotos} {totalPhotos === 1 ? "memory" : "memories"} captured together
              </p>

              <div className="flex items-center gap-3 no-print">
                <motion.button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-7 py-3.5 bg-secondary text-secondary-foreground rounded-full font-sans font-medium text-sm shadow-romantic hover:shadow-glow transition-all duration-300"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <Printer size={16} />
                  Export to Book
                </motion.button>
                <motion.button
                  onClick={handleDownload}
                  disabled={isDownloading}
                  className="inline-flex items-center gap-2 px-7 py-3.5 bg-primary text-primary-foreground rounded-full font-sans font-medium text-sm shadow-romantic hover:shadow-glow transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                  whileHover={!isDownloading ? { y: -2 } : {}}
                  whileTap={!isDownloading ? { scale: 0.98 } : {}}
                >
                  <Download size={16} />
                  {isDownloading ? "Generating…" : "Download (HTML)"}
                </motion.button>
              </div>
            </div>
          </motion.div>

          {/* Develop Film — file each latent frame under the stop it was taken at */}
          <AnimatePresence>
            {undevelopedPhotos.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8, height: 0, overflow: "hidden" }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              >
                <DevelopFilmPanel
                  photos={undevelopedPhotos}
                  itinerary={itineraryState}
                  onDevelop={handleDevelopFilm}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Memory pages */}
          {/* One stop per row on phones, tablets and print; three across from lg (1024px). */}
          <div
            data-testid="memory-pages"
            className="grid grid-cols-1 gap-10 max-w-4xl mx-auto lg:max-w-none lg:grid-cols-3 lg:gap-x-8 lg:gap-y-10 print:block print:space-y-10 print:max-w-4xl"
          >
            {pages.map((page, pageIndex) => {
              const layout = mosaicLayout(page.photos.length);
              return (
              <Fragment key={`${page.checkpoint.time}-${page.checkpoint.title}`}>
              <motion.div
                data-testid="memory-stop-card"
                className="bg-card border border-border rounded-2xl overflow-hidden shadow-lavender lg:hidden print:block"
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: pageIndex * 0.08, duration: 0.5 }}
              >
                {/* Chapter header */}
                <div className="px-6 md:px-8 py-6 border-b border-border bg-accent/40">
                  <span className="font-mono-caption text-primary/60 mb-2 block">
                    {page.checkpoint.time}
                  </span>
                  <h2 className="font-serif text-xl md:text-2xl font-semibold text-foreground mb-1">
                    {page.checkpoint.title}
                  </h2>
                  <p className="font-sans font-light text-sm text-muted-foreground leading-relaxed drop-cap">
                    {page.checkpoint.description}
                  </p>
                </div>

                {/* Photos grid */}
                <div className="p-6 md:p-8">
                  <div className="columns-1 sm:columns-2 md:columns-3 gap-6 space-y-6">
                    {page.photos.map((photo, photoIndex) => (
                      <motion.div
                        key={photo.id}
                        className="relative group cursor-pointer break-inside-avoid"
                        initial={{ opacity: 0, scale: 0.92 }}
                        animate={{ opacity: 1, scale: 1 }}
                        style={{ y: photoIndex % 3 === 1 ? centerColY : outerColY }}
                        transition={{ delay: pageIndex * 0.08 + photoIndex * 0.04 }}
                        onClick={() => handlePhotoClick(photo, page)}
                      >
                        <EditorialFigure
                          src={photo.storageUrl || photo.src}
                          alt={photo.caption || "Memory"}
                          caption={page.checkpoint.title}
                          annotate={formatTimestamp(photo.timestamp)}
                          className="group-hover:-translate-y-1 transition-transform duration-300 vintage-film print-avoid-break"
                        >
                          {/* Delete button */}
                          <motion.button
                            onClick={(e) => { e.stopPropagation(); handleDeletePhoto(photo.id, false); }}
                            disabled={deletingPhotoId === photo.id}
                            className="absolute top-2 left-2 z-10 bg-destructive text-destructive-foreground p-1.5 rounded-lg [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed shadow-sm no-print"
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.9 }}
                            title="Delete photo"
                          >
                            <Trash2 size={12} />
                          </motion.button>
                        </EditorialFigure>
                      </motion.div>
                    ))}
                  </div>
                </div>
              </motion.div>

              {/* Desktop grid card: one photo panel, then the stop's time, title and description. */}
              <motion.article
                data-testid="memory-grid-card"
                className="hidden lg:flex print:hidden flex-col h-full bg-card border border-border rounded-2xl overflow-hidden shadow-lavender"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: pageIndex * 0.06, duration: 0.5 }}
              >
                <div className={cn("grid aspect-[4/3] gap-[3px] bg-card", MOSAIC_GRID[layout.variant])}>
                  {page.photos.slice(0, layout.shown).map((photo, photoIndex) => {
                    const more = photoIndex === layout.shown - 1 ? layout.hidden : 0;
                    return (
                      <div
                        key={photo.id}
                        data-testid="memory-grid-tile"
                        className={cn("relative overflow-hidden min-h-0 group", photoIndex === 0 && MOSAIC_FIRST_TILE[layout.variant])}
                      >
                        <button
                          type="button"
                          onClick={() => handlePhotoClick(photo, page)}
                          className="block w-full h-full bg-muted cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                          aria-label={`Open photo ${photoIndex + 1} of ${page.photos.length}, ${page.checkpoint.title}${more ? `, and ${more} more` : ""}`}
                        >
                          <img
                            src={photo.storageUrl || photo.src}
                            alt={photo.caption || "Memory"}
                            loading="lazy"
                            className="w-full h-full object-cover vintage-film transition-transform duration-700 group-hover:scale-[1.04]"
                          />
                        </button>
                        {more > 0 ? (
                          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-foreground/55 text-white">
                            <span className="font-serif italic font-medium text-3xl leading-none">+{more}</span>
                            <span className="font-mono-caption mt-1 opacity-85">more</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleDeletePhoto(photo.id, false); }}
                            disabled={deletingPhotoId === photo.id}
                            className="absolute top-2 left-2 z-10 grid place-items-center w-[30px] h-[30px] rounded-[9px] border border-border bg-card/85 backdrop-blur-sm text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-transparent [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 transition-all disabled:opacity-50 disabled:cursor-not-allowed no-print"
                            title="Delete photo"
                            aria-label={`Delete photo ${photoIndex + 1} of ${page.checkpoint.title}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-col flex-1 px-[22px] pt-[18px] pb-[22px]">
                  <div className="flex items-center justify-between gap-3 font-mono-caption">
                    <span className="inline-flex items-center gap-2 text-primary/70">
                      <span className="inline-block w-[1.125rem] h-px bg-primary/50" />
                      {String(pageIndex + 1).padStart(2, "0")} · {page.checkpoint.time}
                    </span>
                    <span className="text-muted-foreground tracking-[0.08em]">
                      {page.photos.length} {page.photos.length === 1 ? "photo" : "photos"}
                    </span>
                  </div>
                  <h2 className="font-serif text-2xl font-semibold leading-tight text-foreground mt-2 mb-1.5 line-clamp-2">
                    {page.checkpoint.title}
                  </h2>
                  <p className="font-sans font-light text-sm leading-relaxed text-muted-foreground line-clamp-2">
                    {page.checkpoint.description}
                  </p>
                </div>
              </motion.article>
              </Fragment>
              );
            })}
          </div>
        </div>

        {/* Photo Detail Modal */}
        <AnimatePresence>
          {selectedPhoto && (
            <motion.div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-foreground/50 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={handleCloseModal}
            >
              <motion.div
                ref={photoPanelRef}
                role="dialog"
                aria-modal="true"
                aria-label={`Photo from ${selectedPhoto.page.checkpoint.title}`}
                tabIndex={-1}
                className="relative bg-card border border-border rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-auto overscroll-contain shadow-glow outline-none"
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Modal header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-accent/40">
                  <div>
                    <span className="font-mono-caption text-primary/60 block">
                      {selectedPhoto.page.checkpoint.time}
                    </span>
                    <h3 className="font-serif text-lg font-semibold text-foreground">
                      {selectedPhoto.page.checkpoint.title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {selectedTotal > 1 && (
                      <span className="font-mono text-xs text-muted-foreground mr-1">
                        {selectedIndex + 1} / {selectedTotal}
                      </span>
                    )}
                    <motion.button
                      onClick={() => handleDeletePhoto(selectedPhoto.photo.id, true)}
                      disabled={deletingPhotoId === selectedPhoto.photo.id}
                      className="flex items-center gap-1.5 px-3 py-2 bg-destructive/10 text-destructive border border-destructive/20 rounded-lg text-sm font-sans font-medium hover:bg-destructive hover:text-destructive-foreground transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <Trash2 size={14} />
                      Delete
                    </motion.button>
                    <motion.button
                      onClick={handleCloseModal}
                      aria-label="Close photo"
                      className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-all"
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                    >
                      <X size={18} />
                    </motion.button>
                  </div>
                </div>

                {/* Image */}
                <div className="p-6 md:p-8">
                  <div className="relative">
                  {selectedTotal > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => stepSelectedPhoto(-1)}
                        disabled={selectedIndex <= 0}
                        aria-label="Previous photo"
                        className="absolute left-2 top-1/2 -translate-y-1/2 z-10 grid place-items-center w-10 h-10 rounded-full border border-border bg-card/90 backdrop-blur-sm shadow-lavender text-foreground disabled:opacity-35 disabled:cursor-default"
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => stepSelectedPhoto(1)}
                        disabled={selectedIndex >= selectedTotal - 1}
                        aria-label="Next photo"
                        className="absolute right-2 top-1/2 -translate-y-1/2 z-10 grid place-items-center w-10 h-10 rounded-full border border-border bg-card/90 backdrop-blur-sm shadow-lavender text-foreground disabled:opacity-35 disabled:cursor-default"
                      >
                        <ChevronRight size={18} />
                      </button>
                    </>
                  )}
                  <img
                    src={selectedPhoto.photo.storageUrl || selectedPhoto.photo.src}
                    alt={selectedPhoto.photo.caption || "Memory"}
                    className="w-full h-auto object-contain max-h-[55vh] mx-auto rounded-xl"
                  />
                  </div>

                  {/* Details */}
                  <div className="mt-6 space-y-3">
                    {selectedPhoto.photo.caption && (
                      <div className="bg-accent/50 border border-border rounded-xl px-4 py-3">
                        <p className="font-serif text-base text-foreground/90 italic">
                          "{selectedPhoto.photo.caption}"
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground font-sans font-light">
                      <span className="flex items-center gap-1.5">
                        <MapPin size={13} />
                        {selectedPhoto.page.checkpoint.description}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Calendar size={13} />
                        {formatTimestamp(selectedPhoto.photo.timestamp)}
                      </span>
                    </div>

                    {selectedPhoto.photo.filter && selectedPhoto.photo.filter !== "none" && (
                      <p className="font-mono-caption text-muted-foreground">
                        filter: {selectedPhoto.photo.filter}
                        {selectedPhoto.photo.filterIntensity !== undefined &&
                          selectedPhoto.photo.filterIntensity !== 100 &&
                          ` · ${selectedPhoto.photo.filterIntensity}%`}
                      </p>
                    )}
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </>
  );
};

export default MemoryBookPage;
