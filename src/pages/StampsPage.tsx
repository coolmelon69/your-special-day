import { Helmet } from "react-helmet-async";
import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Camera, Trash2, Loader2, Navigation, MapPin, Check } from "lucide-react";
import { Eyebrow, DisplayHeading, EditorialFigure, Pill, StatBlock } from "@/components/editorial";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocation } from "react-router-dom";
import StampCollectionSection from "@/components/StampCollectionSection";
import StopsNotReady from "@/components/StopsNotReady";
import Footer from "@/components/Footer";
import { useAdventure } from "@/contexts/AdventureContext";
import { sprites, type ItineraryItem, checkLocation, type Photo as PhotoType } from "@/components/TimelineSection";
import { playStampSound } from "@/utils/sound";
import PhotoCaptureModal from "@/components/PhotoCaptureModal";
import PhotoEditor from "@/components/PhotoEditor";
import { syncCheckpointPhoto } from "@/utils/supabaseSync";
import { opId, placeOf, queueOp, rememberPlace } from "@/utils/offlineSync";
import OfflineSyncPill from "@/components/OfflineSyncPill";
import { uploadPhotoToStorage } from "@/utils/photoUpload";
import DistanceIndicator from "@/components/DistanceIndicator";
import { XP_WEIGHTS } from "@/utils/trainerCard";
import { fetchItemDetails, type ItemDetails, type Drop } from "@/utils/pokeItems";
import PokeStopRevealModal from "@/components/PokeStopRevealModal";
import { stampReason } from "@/utils/coinRewards";
import PokeStopMarker from "@/components/PokeStopMarker";
import { activeCheckpointKey } from "@/utils/activePlan";
import { toast } from "sonner";
import DayRemindersSwitch from "@/components/DayRemindersSwitch";
import { useDialogLayer } from "@/hooks/useDialogLayer";

const StampsPage = () => {
  const location = useLocation();
  const { itineraryState, stopsStatus, setItineraryState, addPhoto, upsertPhoto, getPhotosByCheckpoint, deletePhoto, reloadStampsFromCloud, user, claimDrop, claimReward, flushOffline, queuePhotoUpload } = useAdventure();
  const [isLoadingStamps, setIsLoadingStamps] = useState(false);
  const hasLoadedOnMountRef = useRef(false);
  const [selectedEvent, setSelectedEvent] = useState<ItineraryItem | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isCheckingLocation, setIsCheckingLocation] = useState(false);
  const [showPhotoCapture, setShowPhotoCapture] = useState(false);
  const [showPhotoEditor, setShowPhotoEditor] = useState(false);
  const [capturedPhotoSrc, setCapturedPhotoSrc] = useState<string>("");
  const [checkpointPhotos, setCheckpointPhotos] = useState<PhotoType[]>([]);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [pendingReveal, setPendingReveal] = useState<{
    eventIndex: number;
    /** The stop itself: the list can change under an open reveal, and its place with it. */
    stopKey: string;
    /** "coins" is a stamp with no location: no item is coming, so the coins are
     *  the whole reveal. See `handleMarkAsDone`. */
    variant: "drop" | "coins";
    item: ItemDetails | null;
    drop: Drop | null;
    /** Why there is no item, when there is none. */
    note: string | null;
    coins: number;
  } | null>(null);

  const closeStamp = () => {
    setSelectedEvent(null);
    setLocationError(null);
  };
  const stampPanelRef = useDialogLayer(selectedEvent !== null, closeStamp);

  // Reload stamps data from Supabase when navigating to this page
  // This ensures fresh data every time the user visits the Stamps page
  const previousPathnameRef = useRef<string | null>(null);
  
  useEffect(() => {
    // Only reload if user is authenticated and we're on the stamps route
    if (location.pathname === "/stamps" && user) {
      const isNavigatingToStamps = previousPathnameRef.current !== "/stamps";
      previousPathnameRef.current = location.pathname;

      const loadFreshData = async () => {
        // On initial mount, reload silently (don't show loading spinner)
        if (!hasLoadedOnMountRef.current) {
          hasLoadedOnMountRef.current = true;
          try {
            console.log("Loading fresh stamps data on initial mount...");
            await reloadStampsFromCloud();
          } catch (error) {
            console.error("Error loading stamps on mount:", error);
          }
          return;
        }

        // For subsequent navigations TO this page, show loading and reload fresh data
        if (isNavigatingToStamps) {
          setIsLoadingStamps(true);
          try {
            console.log("Reloading stamps from Supabase on navigation...");
            await reloadStampsFromCloud();
            console.log("Stamps reloaded successfully");
          } catch (error) {
            console.error("Error reloading stamps:", error);
          } finally {
            setIsLoadingStamps(false);
          }
        }
      };

      loadFreshData();
    } else {
      // Track pathname even when not on stamps page
      previousPathnameRef.current = location.pathname;
    }
  }, [location.pathname, user, reloadStampsFromCloud]);

  // Load photos for selected checkpoint
  useEffect(() => {
    if (selectedEvent) {
      const checkpointId = activeCheckpointKey(selectedEvent);
      getPhotosByCheckpoint(checkpointId).then(setCheckpointPhotos);
    }
  }, [selectedEvent, getPhotosByCheckpoint]);

  const commitCheckpointDone = async (stopKey: string) => {
    const item = itineraryState.find((stop) => activeCheckpointKey(stop) === stopKey);
    const now = new Date().toISOString();
    if (!item) {
      // Another plan went live while the reveal was open. The stamp still
      // belongs to the stop they were at, on the plan it was on.
      if (!user) return;
      queueOp(user.id, {
        id: opId("stamp", stopKey),
        kind: "stamp",
        stampKey: stopKey,
        checkedAt: now,
        place: placeOf(stopKey),
        at: Date.now(),
        attempts: 0,
      });
      playStampSound();
      void flushOffline();
      toast("Stamped. That stop isn't on the plan showing now.");
      return;
    }
    const updatedItem: ItineraryItem = { ...item, isPast: true, isActive: false, checkedAt: now };

    setItineraryState(prev => {
      const updated = [...prev];
      const eventIndex = prev.findIndex((stop) => activeCheckpointKey(stop) === stopKey);
      if (eventIndex < 0) return prev;
      const wasActive = prev[eventIndex].isActive;
      updated[eventIndex] = updatedItem;
      if (wasActive) {
        const nextIndex = eventIndex + 1;
        if (nextIndex < updated.length) {
          updated[nextIndex] = { ...updated[nextIndex], isActive: true };
        }
      }
      return updated;
    });

    playStampSound();

    // Weak signal mode: the stamp is saved on this phone and the queue sends
    // it (now, or once the signal is back). Give the queue a moment to pick it
    // up, then say so if it is still waiting, so it isn't mistaken for synced.
    if (user) {
      await new Promise((resolve) => setTimeout(resolve, 700));
      const waiting = await flushOffline();
      if (waiting > 0) {
        toast("Stamped on this phone. It will sync when the signal comes back.");
      }
    }
  };

  const handleMarkAsDone = (eventIndex: number) => {
    const item = itineraryState[eventIndex];

    // No location means nowhere to travel to and no PokéStop to activate, so
    // there is no item to drop — but turning up is still worth something. Pay
    // the flat stamp bounty (`coin_rewards.stamp`, once per stamp, whatever the
    // admin set it to) and show the coins-only reveal. The checkpoint itself is
    // committed when she dismisses it, exactly as on the drop path.
    if (!item.location) {
      setLocationError(null);
      setPendingReveal({ eventIndex, stopKey: activeCheckpointKey(item), variant: "coins", item: null, drop: null, note: null, coins: 0 });
      claimReward(stampReason(activeCheckpointKey(item))).then((paid) => {
        setPendingReveal((prev) =>
          prev && prev.eventIndex === eventIndex ? { ...prev, coins: paid } : prev,
        );
      });
      return;
    }

    // IMPORTANT: Call checkLocation directly from click handler (not async)
    // This ensures the user gesture chain is preserved for iOS Safari and Chrome
    setIsCheckingLocation(true);
    setLocationError(null);

    checkLocation(item.location).then((locationResult) => {
      if (!locationResult.isAtLocation) {
        setIsCheckingLocation(false);
        if (locationResult.distance !== undefined) {
          setLocationError(
            `You're ${locationResult.distance}m away. Go to ${item.title} to check in.`
          );
        } else {
          setLocationError(locationResult.error || "We couldn't check your location. Please try again.");
        }
        return;
      }

      // The server checks the place too when the stamp is saved.
      if (locationResult.place) rememberPlace(activeCheckpointKey(item), locationResult.place);

      // Location check passed — open the PokéStop reveal instead of committing immediately.
      setIsCheckingLocation(false);
      setLocationError(null);
      setPendingReveal({ eventIndex, stopKey: activeCheckpointKey(item), variant: "drop", item: null, drop: null, note: null, coins: 0 });

      // The server picks the item; the last checkpoint always drops a rare.
      const isFinale = eventIndex === itineraryState.length - 1;
      claimDrop(activeCheckpointKey(item), item.title, eventIndex, isFinale).then(({ drop, note }) => {
        setPendingReveal((prev) =>
          prev && prev.eventIndex === eventIndex ? { ...prev, drop, note, coins: drop?.coins ?? 0 } : prev,
        );
        if (!drop) return;
        fetchItemDetails(drop.slug).then((details) => {
          setPendingReveal((prev) => (prev && prev.eventIndex === eventIndex ? { ...prev, item: details } : prev));
        });
      });
    });
  };

  const handleStampClick = (item: ItineraryItem) => {
    // Clear any previous errors when clicking a new stamp
    setLocationError(null);
    setSelectedEvent(item);
  };

  const handlePhotoCapture = (dataURL: string) => {
    setCapturedPhotoSrc(dataURL);
    setShowPhotoCapture(false);
    setShowPhotoEditor(true);
  };

  const handlePhotoSave = async (photoData: Omit<PhotoType, "id" | "timestamp">) => {
    try {
      // Generate unique photo ID
      const photoId = `photo-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const stampKey = `${selectedEvent?.time || ""}-${selectedEvent?.title || ""}`;
      const timestamp = Date.now();
      
      // Upload photo to Supabase Storage if user is authenticated
      let storageUrl: string | undefined = undefined;
      if (user && photoData.src) {
        try {
          console.log("Uploading photo to Supabase Storage...");
          const uploadedUrl = await uploadPhotoToStorage(photoData.src, stampKey, photoId);
          if (uploadedUrl) {
            storageUrl = uploadedUrl;
            console.log("Photo uploaded successfully:", uploadedUrl);
          } else {
            console.warn("Photo upload failed, saving locally only");
          }
        } catch (uploadError) {
          console.error("Error uploading photo:", uploadError);
          // Continue with local save even if upload fails
        }
      }

      // Create a stable Photo object (same id across devices via Supabase metadata)
      const photoToSave: PhotoType = {
        ...photoData,
        id: photoId,
        timestamp,
        storageUrl,
        // Uploaded but no cloud row yet: a cloud reload keeps it and retries the row.
        cloudSynced: storageUrl ? false : undefined,
      };

      // Save locally with stable ID (upsert to avoid collisions)
      await upsertPhoto(photoToSave);

      // Weak signal: the upload failed, so queue it to upload once the signal
      // is back (and keep it safe from the next cloud photo reload).
      if (user && !storageUrl && selectedEvent) {
        queuePhotoUpload(photoToSave, activeCheckpointKey(selectedEvent));
        void flushOffline();
      }

      // Sync photo metadata to Supabase for cross-device Memory Book
      if (user && storageUrl) {
        try {
          if (await syncCheckpointPhoto(photoToSave)) {
            await upsertPhoto({ ...photoToSave, cloudSynced: true });
          }
        } catch (err) {
          console.warn("Failed to sync checkpoint photo metadata:", err);
        }
      }
      
      // The first photo becomes the stamp's picture. The journey's own sync
      // saves it, and tries again if that fails.
      if (selectedEvent && storageUrl && user) {
        setItineraryState((prev) =>
          prev.map((stop) =>
            stop.time === selectedEvent.time && stop.title === selectedEvent.title && !stop.imageUrl
              ? { ...stop, imageUrl: storageUrl }
              : stop,
          ),
        );
      }
      
      if (selectedEvent) {
        // The photo is saved by now; a failed refresh of the list isn't a
        // failed save, so it mustn't make the editor say it didn't save.
        try {
          const checkpointId = activeCheckpointKey(selectedEvent);
          const photos = await getPhotosByCheckpoint(checkpointId);
          setCheckpointPhotos(photos);
        } catch (refreshError) {
          console.warn("Saved the photo, but couldn't refresh the list:", refreshError);
        }
      }
      setShowPhotoEditor(false);
      setCapturedPhotoSrc("");
    } catch (error) {
      console.error("Error saving photo:", error);
      // Let the editor see it: it stays open and tells her the photo didn't save.
      throw error;
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    if (!window.confirm("Are you sure you want to delete this photo?")) {
      return;
    }

    try {
      setDeletingPhotoId(photoId);
      await deletePhoto(photoId);
      if (selectedEvent) {
        const checkpointId = activeCheckpointKey(selectedEvent);
        const photos = await getPhotosByCheckpoint(checkpointId);
        setCheckpointPhotos(photos);
      }
    } catch (error) {
      console.error("Error deleting photo:", error);
      alert("Failed to delete photo. Please try again.");
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const handleOpenNavigate = (app: "google" | "waze") => {
    if (!selectedEvent?.location) return;
    const { latitude, longitude } = selectedEvent.location;
    const url =
      app === "google"
        ? `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`
        : `https://waze.com/ul?ll=${latitude},${longitude}&navigate=yes`;
    window.open(url, "_blank");
  };

  // Derived progress for the editorial hero, once the stops are the right ones
  const stopsReady = stopsStatus === "ready";
  const completedStamps = itineraryState.filter((i) => i.isPast).length;
  const totalStamps = itineraryState.length;
  const nextStop = itineraryState.find((i) => !i.isPast);

  return (
    <>
      <Helmet>
        <title>Stamp Collection - Your Special Day</title>
        <meta name="description" content="View your collected adventure stamps" />
      </Helmet>

      <main className="overflow-x-hidden pt-16 md:pt-20">
        <OfflineSyncPill />
        {/* Editorial hero */}
        <section className="py-14 md:py-24">
          <div className="container px-6 grid lg:grid-cols-[1.05fr_1fr] gap-12 lg:gap-20 items-center">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              <Eyebrow no="Nº 01">The Itinerary</Eyebrow>
              <DisplayHeading className="mt-4">
                We get <strong>a stamp</strong> at every <em>stop</em>
                <span className="dot-accent">.</span>
              </DisplayHeading>
              <p className="text-lg text-muted-foreground max-w-[52ch] mt-6">
                Check in at each place, take a photo and press the stamp. Every checkpoint unlocks a
                little reward.
              </p>
              <DayRemindersSwitch />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.1 }}
            >
              <EditorialFigure
                src="/images/cat.jpg"
                alt="A ginger kitten looking into the camera, beside a phone"
                dotGrid="tl"
                aspectClassName="aspect-square"
                annotate={
                  stopsReady && (
                    <>
                      {totalStamps} stops,
                      <br />
                      all in
                      <br />
                      one day.
                    </>
                  )
                }
                caption="Your special day"
              >
                {/* floating keepsake card — live progress */}
                {stopsReady && <div className="absolute right-3 -bottom-6 w-[15rem] bg-card border border-border rounded-2xl p-[18px] shadow-romantic hidden lg:block">
                  <Eyebrow className="mb-2.5">Today</Eyebrow>
                  <div className="flex items-baseline justify-between">
                    <span className="font-serif font-bold text-rose text-[40px] leading-none">
                      {completedStamps}
                      <span className="text-muted-foreground text-xl">/{totalStamps}</span>
                    </span>
                    <Pill variant="rose" icon={<Check />}>
                      Stamped
                    </Pill>
                  </div>
                  {nextStop && (
                    <p className="font-mono text-[11px] text-muted-foreground mt-2">
                      Next: {nextStop.title}, {nextStop.time}
                    </p>
                  )}
                </div>}
              </EditorialFigure>
            </motion.div>
          </div>
        </section>

        {/* Progress stats */}
        {stopsReady && <section className="py-12 md:py-16 border-t border-border">
          <div className="container px-6">
            <Eyebrow className="mb-10">By the day <span className="no">· so far</span></Eyebrow>
            <div className="grid sm:grid-cols-3 gap-10">
              <StatBlock
                value={completedStamps}
                unit={`/ ${totalStamps}`}
                label="stamps collected. Keep going!"
              />
              <StatBlock
                value={totalStamps - completedStamps}
                label="checkpoints still ahead of you today."
              />
              <StatBlock
                value={`${totalStamps ? Math.round((completedStamps / totalStamps) * 100) : 0}%`}
                label="of the day done."
              />
            </div>
          </div>
        </section>}

        {/* Loading State */}
        {!stopsReady ? (
          <StopsNotReady className="min-h-[400px] border-t border-border" />
        ) : isLoadingStamps ? (
          <div className="min-h-[400px] flex items-center justify-center bg-background">
            <motion.div
              className="text-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <Loader2 className="mx-auto mb-4 text-primary w-8 h-8 animate-spin" />
              <p className="font-mono text-sm uppercase tracking-wide text-muted-foreground">
                Loading your stamps…
              </p>
            </motion.div>
          </div>
        ) : (
          <StampCollectionSection 
            itineraryState={itineraryState}
            onStampClick={handleStampClick}
            sprites={sprites}
          />
        )}

        {/* Pixel Modal */}
        <AnimatePresence>
          {selectedEvent && (
            <motion.div
              // Scrolls when the card is taller than the screen (small phones, a
              // stop with photos). my-auto on the card centres it when it fits
              // and lets it start at the top when it doesn't; items-center here
              // pushed a tall card's top, and its close button, off screen.
              className="fixed inset-0 z-50 flex justify-center overflow-y-auto overscroll-contain p-4"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              {/* Backdrop */}
              <div 
                className="fixed inset-0 bg-[hsl(0_0%_0%)] bg-opacity-70"
                onClick={closeStamp}
              />
              
              {/* Modal */}
              <motion.div
                ref={stampPanelRef}
                role="dialog"
                aria-modal="true"
                aria-label={
                  // The same name as the heading inside, so a secret stop stays one.
                  selectedEvent.is_secret &&
                  !itineraryState.some(
                    (stop) => stop.isPast && stop.time === selectedEvent.time && stop.title === selectedEvent.title,
                  )
                    ? "Mystery Stop"
                    : selectedEvent.title
                }
                tabIndex={-1}
                className="relative my-auto w-full max-w-md outline-none"
                initial={{ scale: 0.8, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.8, y: 20 }}
              >
                {/* Editorial modal card */}
                <div className="relative bg-card border border-border rounded-2xl p-6 md:p-7 shadow-romantic">
                  {/* Close button */}
                  <button
                    onClick={closeStamp}
                    aria-label="Close"
                    className="absolute top-3 right-3 w-11 h-11 flex items-center justify-center rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>

                  {/* Content */}
                  <div>
                    {(() => {
                      const eventIndex = itineraryState.findIndex(item =>
                        item.time === selectedEvent.time &&
                        item.title === selectedEvent.title
                      );
                      const currentItem = eventIndex >= 0 ? itineraryState[eventIndex] : selectedEvent;
                      const isSecretUncollected = currentItem.is_secret && !currentItem.isPast;

                      if (isSecretUncollected && currentItem.location) {
                        return (
                          <>
                            <div className="mb-4">
                              <DistanceIndicator
                                targetLat={currentItem.location.latitude}
                                targetLng={currentItem.location.longitude}
                                radius={currentItem.location.radius || 100}
                                onArrived={() => {
                                  if (eventIndex >= 0) {
                                    handleMarkAsDone(eventIndex);
                                  }
                                }}
                              />
                            </div>
                            <div className="flex items-center gap-2 mb-3">
                              <Pill variant="rose">{currentItem.time}</Pill>
                            </div>
                            <DisplayHeading as="h2" className="text-2xl md:text-3xl mb-3">
                              Mystery Stop
                            </DisplayHeading>
                            <p className="text-muted-foreground leading-relaxed mb-5">
                              Follow the indicator to find this secret spot!
                            </p>
                          </>
                        );
                      }

                      return (
                        <>
                          {/* Sprite preview or Evidence Image */}
                          {(() => {
                            const showImage = currentItem.isPast && currentItem.imageUrl;
                            const markerState = currentItem.isPast ? "captured" : currentItem.isActive ? "active" : "locked";

                      return (
                        <div className={cn(
                          "w-20 h-20 mb-4 rounded-xl border border-border bg-foreground/5 overflow-hidden",
                          showImage ? "" : "grid place-items-center"
                        )}>
                          {showImage ? (
                            <img
                              src={currentItem.imageUrl!}
                              alt={currentItem.title}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                target.style.display = "none";
                              }}
                            />
                          ) : (
                            <div className="w-12 h-12">
                              <PokeStopMarker state={markerState} />
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Time pill + location */}
                    <div className="flex items-center gap-2 mb-3">
                      <Pill variant="rose">{selectedEvent.time}</Pill>
                      {selectedEvent.location && (
                        <Pill variant="tag" icon={<MapPin />}>
                          Location set
                        </Pill>
                      )}
                    </div>

                    {/* Title */}
                    <DisplayHeading as="h2" className="text-2xl md:text-3xl mb-3">
                      {isSecretUncollected ? "Mystery Stop" : selectedEvent.title}
                    </DisplayHeading>

                    {/* Description */}
                    <p className="text-muted-foreground leading-relaxed mb-5">
                      {selectedEvent.description}
                    </p>

                    {/* Photos section */}
                    {checkpointPhotos.length > 0 && (
                      <div className="mb-5">
                        <p className="font-mono text-[11px] uppercase tracking-wide text-muted-foreground mb-2">
                          Memories ({checkpointPhotos.length})
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          {checkpointPhotos.slice(0, 6).map((photo) => (
                            <div
                              key={photo.id}
                              className="relative aspect-square rounded-lg border border-border bg-foreground/5 overflow-hidden group"
                            >
                              <img
                                src={photo.storageUrl || photo.src}
                                alt={photo.caption || "Memory"}
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  // Fallback to local src if storage URL fails
                                  const target = e.target as HTMLImageElement;
                                  if (photo.storageUrl && target.src !== photo.src) {
                                    target.src = photo.src;
                                  }
                                }}
                              />
                              {/* Delete button */}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeletePhoto(photo.id);
                                }}
                                disabled={deletingPhotoId === photo.id}
                                className="absolute top-1 right-1 w-6 h-6 flex items-center justify-center rounded-full bg-destructive text-destructive-foreground hover:brightness-110 transition-all [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 disabled:opacity-50 disabled:cursor-wait"
                                title="Delete photo"
                              >
                                {deletingPhotoId === photo.id ? (
                                  <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                ) : (
                                  <Trash2 className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Add Photo and Navigate buttons - side by side */}
                    <div className="flex gap-2 mb-4">
                      {/* Navigate dropdown - only show if location exists */}
                      {selectedEvent.location && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <motion.button
                              className="flex-1 px-4 py-3 text-sm font-medium rounded-[10px] border border-border text-foreground hover:border-foreground transition-all flex items-center justify-center gap-2"
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.97 }}
                            >
                              <Navigation className="w-4 h-4" />
                              Navigate
                            </motion.button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="start"
                            className="min-w-[11rem] border border-border bg-popover"
                          >
                            <DropdownMenuItem
                              onClick={() => handleOpenNavigate("google")}
                              className="text-sm cursor-pointer"
                            >
                              <MapPin className="w-4 h-4 mr-2" />
                              Open in Google Maps
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => handleOpenNavigate("waze")}
                              className="text-sm cursor-pointer"
                            >
                              <Navigation className="w-4 h-4 mr-2" />
                              Open in Waze
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}

                      <motion.button
                        onClick={() => setShowPhotoCapture(true)}
                        className="flex-1 px-4 py-3 text-sm font-medium rounded-[10px] border border-border text-foreground hover:border-foreground transition-all flex items-center justify-center gap-2"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.97 }}
                      >
                        <Camera className="w-4 h-4" />
                        Add Photo
                      </motion.button>
                    </div>

                    {/* Location error message */}
                    {locationError && (
                      <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/30"
                      >
                        <p className="text-sm text-destructive text-center">
                          {locationError}
                        </p>
                      </motion.div>
                    )}

                    {/* Done button */}
                    {(() => {
                      const eventIndex = itineraryState.findIndex(item =>
                        item.time === selectedEvent.time &&
                        item.title === selectedEvent.title
                      );
                      const isAlreadyDone = eventIndex >= 0 && itineraryState[eventIndex].isPast;
                      const hasLocation = eventIndex >= 0 && itineraryState[eventIndex].location;

                      return (
                        <motion.button
                          onClick={() => {
                            if (eventIndex >= 0 && !isAlreadyDone) {
                              handleMarkAsDone(eventIndex);
                            } else {
                              setSelectedEvent(null);
                            }
                          }}
                          className={`w-full px-6 py-3 text-base font-medium rounded-[10px] border transition-all flex items-center justify-center gap-2 ${
                            isAlreadyDone
                              ? "bg-green-500 border-green-500 text-white cursor-default"
                              : isCheckingLocation
                              ? "bg-muted border-border text-muted-foreground cursor-wait"
                              : "bg-rose border-rose text-white hover:brightness-95"
                          }`}
                          whileHover={!isAlreadyDone && !isCheckingLocation ? { scale: 1.02 } : {}}
                          whileTap={!isAlreadyDone && !isCheckingLocation ? { scale: 0.97 } : {}}
                          disabled={isAlreadyDone || isCheckingLocation}
                        >
                          {isAlreadyDone
                            ? <><Check className="w-4 h-4" /> Completed</>
                            : isCheckingLocation
                            ? "Checking location…"
                            : hasLocation
                            ? "Check in (location required)"
                            : "Check in"}
                        </motion.button>
                      );
                    })()}
                        </>
                      );
                    })()}
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Photo Capture Modal */}
        {selectedEvent && (
          <PhotoCaptureModal
            isOpen={showPhotoCapture}
            onClose={() => setShowPhotoCapture(false)}
            onCapture={handlePhotoCapture}
            checkpointTitle={selectedEvent.title}
          />
        )}

        {/* Photo Editor */}
        {selectedEvent && capturedPhotoSrc && (
          <PhotoEditor
            photoSrc={capturedPhotoSrc}
            checkpointId={activeCheckpointKey(selectedEvent)}
            onSave={handlePhotoSave}
            onClose={() => {
              setShowPhotoEditor(false);
              setCapturedPhotoSrc("");
            }}
          />
        )}

        {pendingReveal && (
          <PokeStopRevealModal
            isOpen={!!pendingReveal}
            checkpointTitle={itineraryState.find((stop) => activeCheckpointKey(stop) === pendingReveal.stopKey)?.title ?? ""}
            xpAwarded={XP_WEIGHTS.stamp + (pendingReveal.drop?.rarity === "rare" ? XP_WEIGHTS.rareItem : 0)}
            item={pendingReveal.item}
            rarity={pendingReveal.drop?.rarity ?? null}
            note={pendingReveal.note}
            coinsAwarded={pendingReveal.coins}
            variant={pendingReveal.variant}
            onContinue={() => {
              commitCheckpointDone(pendingReveal.stopKey);
              setPendingReveal(null);
              setSelectedEvent(null);
            }}
          />
        )}

        <Footer />
      </main>
    </>
  );
};

export default StampsPage;
