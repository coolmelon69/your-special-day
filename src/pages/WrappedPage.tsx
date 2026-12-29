import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate } from "react-router-dom";
import { useSpentCouponCount, useWrappedStats } from "@/hooks/useWrappedStats";
import StoryShell, { type Slide } from "@/components/wrapped/StoryShell";
import RouteMapSlide from "@/components/wrapped/RouteMapSlide";
import ReceiptSlide from "@/components/wrapped/ReceiptSlide";
import GallerySlide from "@/components/wrapped/GallerySlide";
import ShareCardSlide from "@/components/wrapped/ShareCardSlide";
import {
  CustomSlide,
  IntroSlide,
  NumbersSlide,
  PhotoStatsSlide,
  TimeSlide,
  TopMomentSlide,
} from "@/components/wrapped/slides";
import StopsNotReady from "@/components/StopsNotReady";
import { useAdventure } from "@/contexts/AdventureContext";
import { useCustomWrappedSlides } from "@/hooks/useCustomWrappedSlides";
import { useWrappedTemplateCopy } from "@/hooks/useWrappedTemplateCopy";
import { FALLBACK_SOUNDTRACK_SRC } from "@/utils/wrappedSoundtrack";
import { resolveWrappedAudioSrc } from "@/utils/wrappedAudio";
import { useWrappedSite } from "@/hooks/useWrappedSite";
import { wrappedShows } from "@/utils/wrappedSite";

/** Long enough for the contact sheet to drift past at a readable pace. */
const GALLERY_DURATION_MS = 12000;

const WrappedPage = () => {
  const navigate = useNavigate();
  const { stopsStatus } = useAdventure();
  const { wrappedOn } = useWrappedSite();
  const stats = useWrappedStats(useSpentCouponCount());
  const customSlides = useCustomWrappedSlides();
  const { copy, ready: copyReady } = useWrappedTemplateCopy();
  const [audioSrc, setAudioSrc] = useState<string | undefined>(undefined);
  const [audioReady, setAudioReady] = useState(false);

  useEffect(() => {
    if (!copyReady) return;
    let cancelled = false;
    resolveWrappedAudioSrc(copy)
      .then((src) => {
        if (!cancelled) setAudioSrc(src);
      })
      .catch(() => {
        if (!cancelled) setAudioSrc(FALLBACK_SOUNDTRACK_SRC);
      })
      .finally(() => {
        if (!cancelled) setAudioReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [copy, copyReady]);

  // Bumping the key remounts StoryShell, which resets it to slide one.
  const [runKey, setRunKey] = useState(0);
  const replay = useCallback(() => setRunKey((k) => k + 1), []);

  const slides: Slide[] = useMemo(
    () => [
      { id: "intro", duration: 6000, render: () => <IntroSlide stats={stats} copy={copy} /> },
      { id: "numbers", duration: 8000, render: () => <NumbersSlide stats={stats} copy={copy} /> },
      { id: "time", duration: 8000, render: () => <TimeSlide stats={stats} copy={copy} /> },
      { id: "route", duration: 9000, render: () => <RouteMapSlide stats={stats} copy={copy} /> },
      { id: "top-moment", duration: 8000, render: () => <TopMomentSlide stats={stats} copy={copy} /> },
      // Dropped entirely when there is nothing to show, rather than holding
      // the deck open on an empty grid. ProgressBars follows the array.
      ...(stats.galleryPhotos.length > 0
        ? [
            {
              id: "gallery",
              duration: GALLERY_DURATION_MS,
              render: () => (
                <GallerySlide stats={stats} copy={copy} durationMs={GALLERY_DURATION_MS} />
              ),
            },
          ]
        : []),
      { id: "photo-stats", duration: 8000, render: () => <PhotoStatsSlide stats={stats} copy={copy} /> },
      // Longer: this slide carries more reading than the others.
      { id: "receipt", duration: 12000, render: () => <ReceiptSlide stats={stats} copy={copy} /> },
      ...customSlides.map((slide) => ({
        id: `custom-${slide.id}`,
        duration: 7000,
        render: () => <CustomSlide slide={slide} />,
      })),
      // Long enough that the story does not close itself while the user is
      // deciding whether to save the card.
      {
        id: "share",
        duration: 600000,
        render: () => <ShareCardSlide stats={stats} onReplay={replay} />,
      },
    ],
    [stats, replay, customSlides, copy],
  );

  return (
    <>
      <Helmet>
        <title>{`Your ${stats.year ? `${stats.year} ` : ""}Wrapped - Your Special Day`}</title>
      </Helmet>
      {!wrappedShows(wrappedOn) ? (
        <main className="grid min-h-screen place-items-center bg-background px-6 text-center">
          <div>
            <p className="font-serif text-2xl text-foreground">Wrapped isn't available right now</p>
            <button type="button" className="mt-6 min-h-11 rounded-full bg-primary px-6 py-2 text-primary-foreground" onClick={() => navigate("/")}>
              Back home
            </button>
          </div>
        </main>
      ) : stopsStatus === "ready" && copyReady && audioReady ? (
        <StoryShell
          key={runKey}
          slides={slides}
          audioSrc={audioSrc}
          audioFallbackSrc={FALLBACK_SOUNDTRACK_SRC}
          onClose={() => navigate("/")}
        />
      ) : stopsStatus !== "ready" ? (
        <main className="grid min-h-screen place-items-center bg-background">
          <StopsNotReady />
        </main>
      ) : (
        <main className="grid min-h-screen place-items-center bg-background" aria-busy="true" />
      )}
    </>
  );
};

export default WrappedPage;
