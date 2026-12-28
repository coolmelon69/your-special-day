/**
 * The couple's /wrapped soundtrack: catalog, id fallback, and helpers that
 * keep the chosen track when slide words are saved or reset. Pure, so
 * `node src/utils/wrappedSoundtrack.check.ts` can run it.
 */

export const WRAPPED_SOUNDTRACK_IDS = ["beside_you", "glue", "none"] as const;
export type WrappedSoundtrackId = (typeof WRAPPED_SOUNDTRACK_IDS)[number];

export const DEFAULT_SOUNDTRACK_ID: WrappedSoundtrackId = "beside_you";

export type WrappedSoundtrack = {
  id: WrappedSoundtrackId;
  title: string;
  duration?: string;
  src?: string;
  isDefault?: boolean;
};

export const WRAPPED_SOUNDTRACKS: readonly WrappedSoundtrack[] = [
  { id: "beside_you", title: "Beside you", duration: "2:47", src: "/music/beside_you.mp3", isDefault: true },
  { id: "glue", title: "Glue", duration: "2:15", src: "/music/glue.mp3" },
  { id: "none", title: "No music" },
];

const isSoundtrackId = (value: unknown): value is WrappedSoundtrackId =>
  typeof value === "string" && (WRAPPED_SOUNDTRACK_IDS as readonly string[]).includes(value);

/** Saved ids that are missing or unknown play Beside you, matching older rows. */
export const resolveSoundtrackId = (value: unknown): WrappedSoundtrackId =>
  isSoundtrackId(value) ? value : DEFAULT_SOUNDTRACK_ID;

export const soundtrackFromCopy = (copy: { soundtrack?: unknown } | null | undefined): WrappedSoundtrackId =>
  resolveSoundtrackId(copy?.soundtrack);

/** `undefined` means silence: /wrapped hides the mute button. */
export const soundtrackAudioSrc = (value: unknown): string | undefined => {
  const id = resolveSoundtrackId(value);
  return WRAPPED_SOUNDTRACKS.find((track) => track.id === id)?.src;
};

export const copyWithSoundtrack = <T extends object>(copy: T, soundtrack: unknown): T & { soundtrack: WrappedSoundtrackId } => ({
  ...copy,
  soundtrack: resolveSoundtrackId(soundtrack),
});

/** Slide-word resets restore the original text and leave the chosen track. */
export const resetCopyKeepingSoundtrack = <T extends object>(
  defaults: T,
  current: { soundtrack?: unknown } | null | undefined,
): T & { soundtrack: WrappedSoundtrackId } => copyWithSoundtrack(defaults, soundtrackFromCopy(current));
