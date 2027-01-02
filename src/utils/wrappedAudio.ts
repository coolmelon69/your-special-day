import { supabase, isSupabaseAvailable } from "@/utils/supabaseClient";
import { audioExtensionFor, checkAudioBytes, checkAudioFile } from "@/utils/audioUploadGuard";
import { FALLBACK_SOUNDTRACK_SRC, customSoundtrackPath, isFlatCoupleAudioPath, soundtrackAudioSrc, soundtrackChoiceFromCopy } from "@/utils/wrappedSoundtrack";
import { customAudioAllowed, playedSoundtrackId } from "@/utils/wrappedSite";
import { loadGlobalAdminSettings } from "@/utils/supabaseSync";
import type { WrappedTemplateCopy } from "@/types/admin";

export const COUPLE_AUDIO_BUCKET = "couple-wrapped-audio";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

export const signCoupleAudio = async (path: string): Promise<string | null> => {
  if (!isSupabaseAvailable() || !supabase) return null;
  const { data, error } = await supabase.storage.from(COUPLE_AUDIO_BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
};

export const resolveWrappedAudioSrc = async (copy: WrappedTemplateCopy): Promise<string | undefined> => {
  const customAudioOn = customAudioAllowed((await loadGlobalAdminSettings())?.wrappedCustomAudioEnabled);
  const played = { ...copy, soundtrack: playedSoundtrackId(copy, customAudioOn) };
  const choice = soundtrackChoiceFromCopy(played);
  if (choice.id === "none") return undefined;
  if (choice.id !== "custom") return soundtrackAudioSrc(choice.id);
  const path = customSoundtrackPath(played);
  if (!path) return FALLBACK_SOUNDTRACK_SRC;
  return (await signCoupleAudio(path)) ?? FALLBACK_SOUNDTRACK_SRC;
};

export const uploadCoupleAudio = async (
  ownerId: string,
  file: File,
): Promise<{ ok: true; path: string; type: string } | { ok: false; message: string }> => {
  const checked = checkAudioFile(file);
  if (checked.ok === false) return checked;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const content = checkAudioBytes(bytes, checked.type);
  if (content.ok === false) return content;
  if (!isSupabaseAvailable() || !supabase) return { ok: false, message: "Couldn't upload this song. Please try again." };

  const path = `${ownerId}/${crypto.randomUUID()}.${audioExtensionFor(content.type)}`;
  if (!isFlatCoupleAudioPath(path)) return { ok: false, message: "Couldn't upload this song. Please try again." };
  const { error } = await supabase.storage.from(COUPLE_AUDIO_BUCKET).upload(path, file, {
    contentType: content.type,
    upsert: false,
  });
  if (error) {
    console.error("Error uploading wrapped song:", error);
    return { ok: false, message: "Couldn't upload this song. Please try again." };
  }
  return { ok: true, path, type: checked.type };
};

export const deleteCoupleAudio = async (path: string | undefined): Promise<void> => {
  if (!path || !isSupabaseAvailable() || !supabase) return;
  const { error } = await supabase.storage.from(COUPLE_AUDIO_BUCKET).remove([path]);
  if (error) console.error("Error deleting wrapped song:", error);
};
