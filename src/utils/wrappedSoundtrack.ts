/**
 * The couple's /wrapped soundtrack: catalog, id fallback, and helpers that
 * keep the chosen track when slide words are saved or reset. Pure, so
 * `node src/utils/wrappedSoundtrack.check.ts` can run it.
 */

export const WRAPPED_SOUNDTRACK_IDS = ["beside_you", "glue", "none", "custom"] as const;
export type WrappedSoundtrackId = (typeof WRAPPED_SOUNDTRACK_IDS)[number];

export const DEFAULT_SOUNDTRACK_ID: WrappedSoundtrackId = "beside_you";
export const FALLBACK_SOUNDTRACK_SRC = "/music/beside_you.mp3";

export type WrappedSoundtrack = {
  id: WrappedSoundtrackId;
  title: string;
  duration?: string;
  src?: string;
  isDefault?: boolean;
};

export type SoundtrackChoice = {
  id: WrappedSoundtrackId;
  path?: string;
  name?: string;
  duration?: string;
};

export type SoundtrackCopy = {
  soundtrack?: unknown;
  soundtrackPath?: unknown;
  soundtrackName?: unknown;
  soundtrackDuration?: unknown;
};

export const WRAPPED_SOUNDTRACKS: readonly WrappedSoundtrack[] = [
  { id: "beside_you", title: "Beside you", duration: "2:47", src: "/music/beside_you.mp3", isDefault: true },
  { id: "glue", title: "Glue", duration: "2:15", src: "/music/glue.mp3" },
  { id: "none", title: "No music" },
  { id: "custom", title: "Your own song" },
];

const isSoundtrackId = (value: unknown): value is WrappedSoundtrackId =>
  typeof value === "string" && (WRAPPED_SOUNDTRACK_IDS as readonly string[]).includes(value);

const looksLikeStoragePath = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  !value.includes("://") &&
  !value.startsWith("/") &&
  !value.split("/").some((part) => part === "" || part === "." || part === "..");

/** Storage objects must be exactly `<uid>/<file>`, with no nested folders. */
export const isFlatCoupleAudioPath = (value: unknown): value is string =>
  looksLikeStoragePath(value) && value.split("/").length === 2;

/** Saved ids that are missing or unknown play Beside you, matching older rows. */
export const resolveSoundtrackId = (value: unknown): WrappedSoundtrackId =>
  isSoundtrackId(value) ? value : DEFAULT_SOUNDTRACK_ID;

export const soundtrackFromCopy = (copy: SoundtrackCopy | null | undefined): WrappedSoundtrackId =>
  resolveSoundtrackId(copy?.soundtrack);

const storedCustomMeta = (copy: SoundtrackCopy | null | undefined): Pick<SoundtrackChoice, "path" | "name" | "duration"> => {
  if (!isFlatCoupleAudioPath(copy?.soundtrackPath)) return {};
  return {
    path: copy.soundtrackPath,
    name: typeof copy?.soundtrackName === "string" ? copy.soundtrackName : undefined,
    duration: typeof copy?.soundtrackDuration === "string" ? copy.soundtrackDuration : undefined,
  };
};

export const customSoundtrackPath = (copy: SoundtrackCopy | null | undefined): string | null => {
  if (soundtrackFromCopy(copy) !== "custom") return null;
  return isFlatCoupleAudioPath(copy?.soundtrackPath) ? copy.soundtrackPath : null;
};

/** Keep a saved custom file even when a preset is the current choice. */
export const soundtrackChoiceFromCopy = (copy: SoundtrackCopy | null | undefined): SoundtrackChoice => {
  const id = soundtrackFromCopy(copy);
  const meta = storedCustomMeta(copy);
  if (id === "custom" && !meta.path) return { id: DEFAULT_SOUNDTRACK_ID };
  return { id, ...meta };
};

/** `undefined` means silence, or a custom song that is signed later. */
export const soundtrackAudioSrc = (value: unknown): string | undefined => {
  const id = resolveSoundtrackId(value);
  return WRAPPED_SOUNDTRACKS.find((track) => track.id === id)?.src;
};

export const copyWithSoundtrack = <T extends object>(copy: T, soundtrack: unknown): T & { soundtrack: WrappedSoundtrackId } => ({
  ...copy,
  soundtrack: resolveSoundtrackId(soundtrack),
});

export const copyWithSoundtrackChoice = <T extends object>(
  copy: T,
  choice: SoundtrackChoice,
): T & {
  soundtrack: WrappedSoundtrackId;
  soundtrackPath?: string;
  soundtrackName?: string;
  soundtrackDuration?: string;
} => {
  const resolved = choice.id === "custom" && !isFlatCoupleAudioPath(choice.path) ? { id: DEFAULT_SOUNDTRACK_ID } : choice;
  const keptPath = isFlatCoupleAudioPath(resolved.path)
    ? resolved.path
    : isFlatCoupleAudioPath((copy as SoundtrackCopy).soundtrackPath)
      ? ((copy as SoundtrackCopy).soundtrackPath as string)
      : undefined;
  const next = {
    ...copy,
    soundtrack: resolved.id,
    soundtrackPath: keptPath,
    soundtrackName: keptPath ? (resolved.name ?? (copy as SoundtrackCopy).soundtrackName) : undefined,
    soundtrackDuration: keptPath ? (resolved.duration ?? (copy as SoundtrackCopy).soundtrackDuration) : undefined,
  } as T & {
    soundtrack: WrappedSoundtrackId;
    soundtrackPath?: string;
    soundtrackName?: string;
    soundtrackDuration?: string;
  };
  if (!keptPath) {
    delete next.soundtrackPath;
    delete next.soundtrackName;
    delete next.soundtrackDuration;
  }
  return next;
};

/** Slide-word resets restore the original text and leave the chosen track. */
export const resetCopyKeepingSoundtrack = <T extends object>(
  defaults: T,
  current: SoundtrackCopy | null | undefined,
): T & {
  soundtrack: WrappedSoundtrackId;
  soundtrackPath?: string;
  soundtrackName?: string;
  soundtrackDuration?: string;
} => copyWithSoundtrackChoice(defaults, soundtrackChoiceFromCopy(current));

export const formatTrackDuration = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
};

/** Lets the custom-file fallback start only once, even if error and play() both fire. */
export const claimAudioFallback = (state: { used: boolean }): boolean => {
  if (state.used) return false;
  state.used = true;
  return true;
};

export const clearCustomSoundtrack = <T extends object>(copy: T): T & { soundtrack: WrappedSoundtrackId } => {
  const next = { ...copy, soundtrack: DEFAULT_SOUNDTRACK_ID } as T & {
    soundtrack: WrappedSoundtrackId;
    soundtrackPath?: string;
    soundtrackName?: string;
    soundtrackDuration?: string;
  };
  delete next.soundtrackPath;
  delete next.soundtrackName;
  delete next.soundtrackDuration;
  return next;
};
