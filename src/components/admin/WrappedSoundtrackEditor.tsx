import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { Empty, Loading, SaveBar } from "@/components/admin/kit/Parts";
import { plainBtn, quietBtn, sheetCls } from "@/components/admin/kit/styles";
import type { WrappedTemplateCopy } from "@/types/admin";
import { cn } from "@/lib/utils";
import { getWrappedTemplateCopy, updateWrappedTemplateCopy } from "@/utils/adminStorage";
import { currentScope } from "@/utils/supabaseSync";
import { loadCouple } from "@/utils/couples";
import { canEditWrappedCopy } from "@/utils/wrappedCopyScope";
import { ACCEPT_AUDIO_TYPES, checkAudioBytes, checkAudioFile } from "@/utils/audioUploadGuard";
import { deleteCoupleAudio, signCoupleAudio, uploadCoupleAudio } from "@/utils/wrappedAudio";
import { loadGlobalAdminSettings } from "@/utils/supabaseSync";
import { customAudioAllowed, playedSoundtrackId } from "@/utils/wrappedSite";
import {
  WRAPPED_SOUNDTRACKS,
  clearCustomSoundtrack,
  copyWithSoundtrackChoice,
  formatTrackDuration,
  soundtrackChoiceFromCopy,
  type SoundtrackChoice,
  type WrappedSoundtrack,
  type WrappedSoundtrackId,
} from "@/utils/wrappedSoundtrack";

const previewLabel = (title: string, active: boolean) => (active ? `Pause ${title}` : `Preview ${title}`);

const readDuration = (file: File): Promise<string> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio(url);
    const done = (value: string) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    audio.addEventListener("loadedmetadata", () => done(formatTrackDuration(audio.duration)));
    audio.addEventListener("error", () => done(""));
  });

/** Wrapped, "Soundtrack": which song plays behind the story. */
const WrappedSoundtrackEditor = () => {
  const [saved, setSaved] = useState<WrappedTemplateCopy | null>(null);
  const [draft, setDraft] = useState<SoundtrackChoice>({ id: "beside_you" });
  const [draftFile, setDraftFile] = useState<File | null>(null);
  const [removedCustom, setRemovedCustom] = useState(false);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [customAudioOn, setCustomAudioOn] = useState(true);
  const [playingId, setPlayingId] = useState<WrappedSoundtrackId | null>(null);
  const [bufferingId, setBufferingId] = useState<WrappedSoundtrackId | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const radioRefs = useRef<Partial<Record<WrappedSoundtrackId, HTMLButtonElement | null>>>({});

  const stopPreview = (updateState = true) => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    audioRef.current = null;
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    if (!updateState) return;
    setPlayingId(null);
    setBufferingId(null);
  };

  useEffect(() => {
    Promise.all([getWrappedTemplateCopy(), currentScope(), loadCouple(), loadGlobalAdminSettings()])
      .then(([loaded, scope, couple, site]) => {
        const customOn = customAudioAllowed(site?.wrappedCustomAudioEnabled);
        setCustomAudioOn(customOn);
        setSaved(loaded);
        setDraft(soundtrackChoiceFromCopy({ ...loaded, soundtrack: playedSoundtrackId(loaded, customOn) }));
        setOwnerId(scope?.userId ?? null);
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

  const savedChoice = soundtrackChoiceFromCopy({ ...saved, soundtrack: playedSoundtrackId(saved, customAudioOn) });
  const tracks = WRAPPED_SOUNDTRACKS.filter((track) => customAudioOn || track.id !== "custom");
  const customName = removedCustom ? undefined : (draftFile?.name ?? draft.name ?? savedChoice.name);
  const customDuration = removedCustom ? undefined : (draft.duration ?? savedChoice.duration);
  const hasCustomSong = Boolean(!removedCustom && (draftFile || draft.path || savedChoice.path));
  const unsaved =
    canEdit &&
    (draft.id !== savedChoice.id ||
      Boolean(draftFile) ||
      (draft.id === "custom" && draft.path !== savedChoice.path) ||
      removedCustom);

  const previewSrcFor = async (track: WrappedSoundtrack): Promise<string | null> => {
    if (track.src) return track.src;
    if (track.id !== "custom") return null;
    if (draftFile) {
      blobUrlRef.current = URL.createObjectURL(draftFile);
      return blobUrlRef.current;
    }
    if (!removedCustom && (draft.path || savedChoice.path)) return signCoupleAudio(draft.path ?? savedChoice.path!);
    return null;
  };

  const playPreview = async (track: WrappedSoundtrack) => {
    setPreviewError(null);
    if ((playingId === track.id || bufferingId === track.id) && audioRef.current) {
      stopPreview();
      return;
    }

    stopPreview();
    setBufferingId(track.id);
    const src = await previewSrcFor(track);
    if (!src) {
      setBufferingId(null);
      setPreviewError("Couldn't play this song.");
      return;
    }

    const audio = new Audio(src);
    audioRef.current = audio;
    const onReady = () => {
      if (audioRef.current !== audio) return;
      setBufferingId(null);
      setPlayingId(track.id);
    };
    audio.addEventListener("playing", onReady);
    audio.addEventListener("ended", () => {
      if (audioRef.current === audio) stopPreview();
    });
    audio.addEventListener("error", () => {
      if (audioRef.current === audio) {
        stopPreview();
        setPreviewError("Couldn't play this song.");
      }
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

  const pickFile = async (file: File | undefined) => {
    if (!file || !canEdit) return;
    setFileError(null);
    const checked = checkAudioFile(file);
    if (checked.ok === false) {
      setFileError(checked.message);
      return;
    }
    const content = checkAudioBytes(new Uint8Array(await file.arrayBuffer()), checked.type);
    if (content.ok === false) {
      setFileError(content.message);
      return;
    }
    const duration = await readDuration(file);
    setDraftFile(file);
    setRemovedCustom(false);
    setDraft({ id: "custom", name: file.name, duration });
  };

  const persist = async () => {
    if (!canEdit) return;
    if (!customAudioOn && draft.id === "custom") return;
    if (draft.id === "custom" && !draftFile && !draft.path && !savedChoice.path) {
      setFileError("Pick a song first.");
      return;
    }
    setIsSaving(true);
    setFileError(null);
    let uploadedPath: string | undefined;
    try {
      let nextChoice = draft.id === "custom" && !draft.path && savedChoice.path
        ? { ...draft, path: savedChoice.path, name: savedChoice.name, duration: savedChoice.duration }
        : draft;
      if (draft.id === "custom" && draftFile) {
        if (!ownerId) throw new Error("Sign in to save the soundtrack");
        setUploading(true);
        const uploaded = await uploadCoupleAudio(ownerId, draftFile);
        setUploading(false);
        if (uploaded.ok === false) {
          setFileError(uploaded.message);
          return;
        }
        uploadedPath = uploaded.path;
        nextChoice = { id: "custom", path: uploaded.path, name: draftFile.name, duration: draft.duration };
      }

      const previousPath = saved.soundtrackPath;
      let next = copyWithSoundtrackChoice(saved, nextChoice);
      if (removedCustom) next = clearCustomSoundtrack({ ...next, soundtrack: nextChoice.id === "custom" ? "beside_you" : nextChoice.id });
      if (!customAudioOn && saved.soundtrack === "custom") {
        next = {
          ...next,
          soundtrack: nextChoice.id === "beside_you" ? "custom" : nextChoice.id,
          soundtrackPath: saved.soundtrackPath,
          soundtrackName: saved.soundtrackName,
          soundtrackDuration: saved.soundtrackDuration,
        };
      }
      const reachedServer = await updateWrappedTemplateCopy(next);
      if (customAudioOn && previousPath && previousPath !== next.soundtrackPath) {
        await deleteCoupleAudio(previousPath);
      }
      setSaved(next);
      setDraft(soundtrackChoiceFromCopy({ ...next, soundtrack: playedSoundtrackId(next, customAudioOn) }));
      setDraftFile(null);
      setRemovedCustom(false);
      if (reachedServer) toast.success("Saved");
      else toast.warning("Saved on this device only. The server didn't accept it, so your partner won't see it yet.");
    } catch (error) {
      console.error("Error saving wrapped soundtrack:", error);
      if (uploadedPath) await deleteCoupleAudio(uploadedPath);
      toast.error("Couldn't save the soundtrack. Please try again.");
    } finally {
      setUploading(false);
      setIsSaving(false);
    }
  };

  const discard = () => {
    stopPreview();
    setDraftFile(null);
    setDraft(savedChoice);
    setRemovedCustom(false);
    setFileError(null);
  };

  const removeCustom = () => {
    stopPreview();
    setDraftFile(null);
    setDraft({ id: "beside_you" });
    setRemovedCustom(true);
    setFileError(null);
  };

  const moveSelection = (from: WrappedSoundtrackId, delta: number) => {
    if (!canEdit) return;
    const index = tracks.findIndex((track) => track.id === from);
    const next = tracks[(index + delta + tracks.length) % tracks.length];
    setDraft((current) => ({ ...current, id: next.id }));
    radioRefs.current[next.id]?.focus();
  };

  return (
    <div>
      <p className="py-3.5 text-[15px] text-muted-foreground">
        {canEdit ? "The song that plays behind your Wrapped." : "Only the partner who set up your date can change the soundtrack."}
      </p>

      <div role="radiogroup" aria-label="Soundtrack" className={sheetCls}>
        {tracks.map((track) => {
          const selected = draft.id === track.id;
          const playing = playingId === track.id;
          const buffering = bufferingId === track.id;
          const custom = track.id === "custom";
          const showPreview = Boolean(track.src) || (custom && hasCustomSong);
          return (
            <div
              key={track.id}
              className={cn("flex min-h-16 flex-col gap-2 px-4 py-2", selected && "bg-accent", !canEdit && "opacity-70")}
            >
              <div className="flex min-h-16 items-center gap-3">
                {showPreview ? (
                  <button
                    type="button"
                    className={cn(plainBtn, "h-11 w-11 shrink-0 rounded-full px-0")}
                    aria-label={previewLabel(custom ? customName || track.title : track.title, playing || buffering)}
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
                  onClick={() => canEdit && setDraft((current) => ({ ...current, id: track.id }))}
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
                      <span className="truncate text-[15px] font-medium text-foreground">
                        {custom && hasCustomSong ? customName : track.title}
                      </span>
                      {track.isDefault && (
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">Default</span>
                      )}
                    </span>
                    {(custom ? customDuration : track.duration) && (
                      <span className="block font-mono text-[12px] text-muted-foreground">
                        {custom ? customDuration : track.duration}
                      </span>
                    )}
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

              {custom && (canEdit || hasCustomSong) && (
                <div className="flex flex-wrap items-center gap-2 pb-2 pl-14">
                  <input
                    ref={fileRef}
                    type="file"
                    accept={ACCEPT_AUDIO_TYPES}
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      void pickFile(file);
                    }}
                  />
                  {canEdit && !hasCustomSong && (
                    <button type="button" className={plainBtn} onClick={() => fileRef.current?.click()}>
                      Choose a song
                    </button>
                  )}
                  {canEdit && hasCustomSong && (
                    <>
                      <button type="button" className={plainBtn} onClick={() => fileRef.current?.click()}>
                        Replace
                      </button>
                      <button type="button" className={quietBtn} onClick={removeCustom}>
                        Remove
                      </button>
                    </>
                  )}
                  {uploading && (
                    <p className="text-[15px] text-muted-foreground" role="status" aria-live="polite">
                      Uploading…
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {(previewError || fileError) && (
        <p className="mt-3 text-[15px] text-muted-foreground" role="status" aria-live="polite">
          {fileError || previewError}
        </p>
      )}

      {canEdit && (
        <SaveBar
          unsaved={unsaved}
          saving={isSaving || uploading}
          saveLabel="Save soundtrack"
          onSave={() => void persist()}
          onDiscard={discard}
        />
      )}
    </div>
  );
};

export default WrappedSoundtrackEditor;
