import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { Empty, Loading, SaveBar } from "@/components/admin/kit/Parts";
import { plainBtn, sheetCls } from "@/components/admin/kit/styles";
import type { WrappedTemplateCopy } from "@/types/admin";
import { cn } from "@/lib/utils";
import { getWrappedTemplateCopy, updateWrappedTemplateCopy } from "@/utils/adminStorage";
import { currentScope } from "@/utils/supabaseSync";
import { loadCouple } from "@/utils/couples";
import { canEditWrappedCopy } from "@/utils/wrappedCopyScope";
import {
  WRAPPED_SOUNDTRACKS,
  copyWithSoundtrack,
  soundtrackFromCopy,
  type WrappedSoundtrack,
  type WrappedSoundtrackId,
} from "@/utils/wrappedSoundtrack";

const previewLabel = (track: WrappedSoundtrack, active: boolean) =>
  active ? `Pause ${track.title}` : `Preview ${track.title}`;

/** Wrapped, "Soundtrack": which song plays behind the story. */
const WrappedSoundtrackEditor = () => {
  const [saved, setSaved] = useState<WrappedTemplateCopy | null>(null);
  const [draftId, setDraftId] = useState<WrappedSoundtrackId>("beside_you");
  const [failed, setFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [playingId, setPlayingId] = useState<WrappedSoundtrackId | null>(null);
  const [bufferingId, setBufferingId] = useState<WrappedSoundtrackId | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const radioRefs = useRef<Partial<Record<WrappedSoundtrackId, HTMLButtonElement | null>>>({});

  const stopPreview = (updateState = true) => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    audioRef.current = null;
    if (!updateState) return;
    setPlayingId(null);
    setBufferingId(null);
  };

  useEffect(() => {
    Promise.all([getWrappedTemplateCopy(), currentScope(), loadCouple()])
      .then(([loaded, scope, couple]) => {
        setSaved(loaded);
        setDraftId(soundtrackFromCopy(loaded));
        setCanEdit(canEditWrappedCopy(scope, couple?.ownerId ?? null));
      })
      .catch((error) => {
        console.error("Error loading wrapped soundtrack:", error);
        setFailed(true);
      });
  }, []);

  useEffect(() => () => stopPreview(false), []);

  if (failed) return <Empty>Couldn't load the soundtrack. Reload the page to try again.</Empty>;
  if (!saved) return <Loading />;

  const savedId = soundtrackFromCopy(saved);
  const unsaved = canEdit && draftId !== savedId;

  const playPreview = async (track: WrappedSoundtrack) => {
    if (!track.src) return;
    setPreviewError(null);

    if ((playingId === track.id || bufferingId === track.id) && audioRef.current) {
      stopPreview();
      return;
    }

    stopPreview();
    const audio = new Audio(track.src);
    audioRef.current = audio;
    setBufferingId(track.id);

    const onReady = () => {
      if (audioRef.current !== audio) return;
      setBufferingId(null);
      setPlayingId(track.id);
    };
    audio.addEventListener("playing", onReady);
    audio.addEventListener("ended", () => {
      if (audioRef.current === audio) stopPreview();
    });

    try {
      await audio.play();
    } catch (error) {
      console.error("Error previewing wrapped soundtrack:", error);
      if (audioRef.current === audio) {
        stopPreview();
        setPreviewError("Couldn't play this song.");
      }
    }
  };

  const persist = async () => {
    if (!canEdit) return;
    setIsSaving(true);
    try {
      const next = copyWithSoundtrack(saved, draftId);
      const reachedServer = await updateWrappedTemplateCopy(next);
      setSaved(next);
      if (reachedServer) toast.success("Saved");
      else toast.warning("Saved on this device only. The server didn't accept it, so your partner won't see it yet.");
    } catch (error) {
      console.error("Error saving wrapped soundtrack:", error);
      toast.error("Couldn't save the soundtrack. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const moveSelection = (from: WrappedSoundtrackId, delta: number) => {
    if (!canEdit) return;
    const index = WRAPPED_SOUNDTRACKS.findIndex((track) => track.id === from);
    const next = WRAPPED_SOUNDTRACKS[(index + delta + WRAPPED_SOUNDTRACKS.length) % WRAPPED_SOUNDTRACKS.length];
    setDraftId(next.id);
    radioRefs.current[next.id]?.focus();
  };

  return (
    <div>
      <p className="py-3.5 text-[15px] text-muted-foreground">
        {canEdit ? "The song that plays behind your Wrapped." : "Only the partner who set up your date can change the soundtrack."}
      </p>

      <div role="radiogroup" aria-label="Soundtrack" className={sheetCls}>
        {WRAPPED_SOUNDTRACKS.map((track) => {
          const selected = draftId === track.id;
          const playing = playingId === track.id;
          const buffering = bufferingId === track.id;
          return (
            <div
              key={track.id}
              className={cn("flex min-h-16 items-center gap-3 px-4", selected && "bg-accent", !canEdit && "opacity-70")}
            >
              {track.src ? (
                <button
                  type="button"
                  className={cn(plainBtn, "h-11 w-11 shrink-0 rounded-full px-0")}
                  aria-label={previewLabel(track, playing || buffering)}
                  aria-busy={buffering || undefined}
                  onClick={() => void playPreview(track)}
                >
                  {buffering ? (
                    <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
                  ) : playing ? (
                    <Pause aria-hidden />
                  ) : (
                    <Play aria-hidden />
                  )}
                </button>
              ) : (
                <span className="h-11 w-11 shrink-0" aria-hidden />
              )}

              <button
                type="button"
                role="radio"
                aria-checked={selected}
                ref={(node) => {
                  radioRefs.current[track.id] = node;
                }}
                disabled={!canEdit}
                tabIndex={selected ? 0 : -1}
                className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none"
                onClick={() => canEdit && setDraftId(track.id)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                    event.preventDefault();
                    moveSelection(track.id, 1);
                  } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                    event.preventDefault();
                    moveSelection(track.id, -1);
                  }
                }}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[15px] font-medium text-foreground">{track.title}</span>
                    {track.isDefault && (
                      <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">Default</span>
                    )}
                  </span>
                  {track.duration && <span className="block font-mono text-[12px] text-muted-foreground">{track.duration}</span>}
                </span>
                <span
                  className={cn(
                    "grid h-6 w-6 shrink-0 place-items-center rounded-full border",
                    selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card",
                  )}
                  aria-hidden
                >
                  {selected && <Check className="h-3.5 w-3.5" />}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {previewError && (
        <p className="mt-3 text-[15px] text-muted-foreground" role="status" aria-live="polite">
          {previewError}
        </p>
      )}

      {canEdit && (
        <SaveBar
          unsaved={unsaved}
          saving={isSaving}
          saveLabel="Save soundtrack"
          onSave={() => void persist()}
          onDiscard={() => setDraftId(savedId)}
        />
      )}
    </div>
  );
};

export default WrappedSoundtrackEditor;
