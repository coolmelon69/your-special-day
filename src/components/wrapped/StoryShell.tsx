import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Volume2, VolumeX, X } from "lucide-react";
import ProgressBars from "./ProgressBars";
import { claimAudioFallback } from "@/utils/wrappedSoundtrack";

export interface Slide {
  id: string;
  /** How long this slide holds before auto-advancing, in milliseconds. */
  duration: number;
  render: () => React.ReactNode;
}

interface StoryShellProps {
  slides: Slide[];
  audioSrc?: string;
  audioFallbackSrc?: string;
  onClose: () => void;
}

/** Press-and-hold beyond this many milliseconds pauses instead of navigating. */
const HOLD_THRESHOLD_MS = 200;

const isInteractiveTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest('button, a, input, textarea, select, [role="dialog"], [role="button"], [role="radio"]') !== null;

/**
 * Owns everything about playback: the timer, tap navigation, hold-to-pause,
 * keyboard shortcuts, audio, and the close button. Slides are pure render
 * functions and know nothing about any of it.
 */
const StoryShell = ({ slides, audioSrc, audioFallbackSrc, onClose }: StoryShellProps) => {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioPool = useRef<HTMLAudioElement[]>([]);
  const fallbackGate = useRef({ used: false });
  const audioStarted = useRef(false);
  const holdTimer = useRef<number | null>(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const releaseAudio = (audio: HTMLAudioElement) => {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  };

  const stopAudio = useCallback(() => {
    for (const audio of audioPool.current) releaseAudio(audio);
    audioPool.current = [];
    audioRef.current = null;
    audioStarted.current = false;
  }, []);

  const close = useCallback(() => {
    stopAudio();
    onClose();
  }, [stopAudio, onClose]);

  const goNext = useCallback(() => {
    if (index >= slides.length - 1) {
      close();
      return;
    }
    setIndex(index + 1);
  }, [index, slides.length, close]);

  const goPrev = useCallback(() => {
    if (index > 0) setIndex(index - 1);
  }, [index]);

  /**
   * Browsers block autoplay without a user gesture, which is why the current
   * page is silent on mobile. Try on mount for the desktop case, and try
   * again on the first pointer down for everywhere else.
   */
  const startAudio = useCallback(() => {
    if (audioStarted.current || !audioSrc) return;
    audioStarted.current = true;

    const playSrc = (src: string, allowFallback: boolean) => {
      const audio = new Audio(src);
      audio.loop = true;
      audio.volume = 0.5;
      audio.muted = mutedRef.current;
      audioPool.current.push(audio);
      const fallback = () => {
        if (!allowFallback || !audioFallbackSrc || src === audioFallbackSrc) return;
        if (!claimAudioFallback(fallbackGate.current)) return;
        releaseAudio(audio);
        audioStarted.current = true;
        playSrc(audioFallbackSrc, false);
      };
      audio.addEventListener("error", fallback);
      audio.play().then(
        () => setAutoplayBlocked(false),
        (error: unknown) => {
          const blocked = error instanceof DOMException && error.name === "NotAllowedError";
          if (!blocked && allowFallback && audioFallbackSrc && src !== audioFallbackSrc) {
            fallback();
            return;
          }
          audioStarted.current = false;
          setAutoplayBlocked(true);
        },
      );
      audioRef.current = audio;
    };

    fallbackGate.current = { used: false };
    playSrc(audioSrc, true);
  }, [audioSrc, audioFallbackSrc]);

  useEffect(() => {
    setAutoplayBlocked(false);
    startAudio();
    return stopAudio;
  }, [startAudio, stopAudio]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);

  const isButton = (target: EventTarget | null) =>
    target instanceof HTMLElement && target.closest("button") !== null;

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    startAudio();
    if (isButton(event.target)) return;
    holdTimer.current = window.setTimeout(() => setPaused(true), HOLD_THRESHOLD_MS);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isButton(event.target)) return;

    if (holdTimer.current !== null) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }

    // A release after a hold resumes playback; it does not also navigate.
    if (paused) {
      setPaused(false);
      return;
    }

    if (event.clientX > window.innerWidth / 2) goNext();
    else goPrev();
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        return;
      }
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== " ") return;
      if (isInteractiveTarget(event.target)) return;
      event.preventDefault();
      if (event.key === "ArrowLeft") goPrev();
      else goNext();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goNext, goPrev, close]);

  useEffect(() => {
    return () => {
      if (holdTimer.current !== null) clearTimeout(holdTimer.current);
    };
  }, []);

  const slide = slides[index];
  const musicOn = Boolean(audioSrc) && !muted && !autoplayBlocked;
  const muteLabel = autoplayBlocked ? "Play music" : muted ? "Unmute music" : "Mute music";
  const hoverTap = reduceMotion ? undefined : { scale: 1.1 };
  const tap = reduceMotion ? undefined : { scale: 0.9 };

  const toggleMute = () => {
    if (autoplayBlocked) {
      setMuted(false);
      startAudio();
      return;
    }
    setMuted((m) => !m);
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-gradient-hero bg-background overflow-hidden touch-none select-none"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <ProgressBars
        count={slides.length}
        index={index}
        duration={slide.duration}
        paused={paused}
        onComplete={goNext}
      />

      {audioSrc && (
        <motion.button
          type="button"
          onClick={toggleMute}
          className="absolute top-12 left-4 z-[101] w-11 h-11 flex items-center justify-center bg-card/80 backdrop-blur-sm rounded-full border border-border text-muted-foreground shadow-sm hover:text-foreground hover:border-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          whileHover={hoverTap}
          whileTap={tap}
          aria-label={muteLabel}
        >
          {musicOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </motion.button>
      )}

      <motion.button
        type="button"
        onClick={close}
        className="absolute top-12 right-4 z-[101] w-11 h-11 flex items-center justify-center bg-card/80 backdrop-blur-sm rounded-full border border-border text-muted-foreground shadow-sm hover:text-foreground hover:border-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        whileHover={hoverTap}
        whileTap={tap}
        aria-label="Close"
      >
        <X className="w-4 h-4" />
      </motion.button>

      <AnimatePresence mode="wait">
        <motion.div
          key={slide.id}
          initial={reduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
          transition={{ duration: reduceMotion ? 0 : 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 flex items-center justify-center"
        >
          {slide.render()}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

export default StoryShell;
