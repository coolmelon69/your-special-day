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

/** Saved ids that are missing or unknown play Beside you, matching older rows. */
export const resolveSoundtrackId = (value: unknown): WrappedSoundtrackId =>
  isSoundtrackId(value) ? value : DEFAULT_SOUNDTRACK_ID;

export const soundtrackFromCopy = (copy: SoundtrackCopy | null | undefined): WrappedSoundtrackId =>
  resolveSoundtrackId(copy?.soundtrack);

export const customSoundtrackPath = (copy: SoundtrackCopy | null | undefined): string | null => {
  if (soundtrackFromCopy(copy) !== "custom") return null;
  return looksLikeStoragePath(copy?.soundtrackPath) ? copy.soundtrackPath : null;
};

/** Custom with no usable path falls back to Beside you. */
export const soundtrackChoiceFromCopy = (copy: SoundtrackCopy | null | undefined): SoundtrackChoice => {
  const id = soundtrackFromCopy(copy);
  if (id !== "custom") return { id };
  const path = customSoundtrackPath(copy);
  if (!path) return { id: DEFAULT_SOUNDTRACK_ID };
  return {
    id: "custom",
    path,
    name: typeof copy?.soundtrackName === "string" ? copy.soundtrackName : undefined,
    duration: typeof copy?.soundtrackDuration === "string" ? copy.soundtrackDuration : undefined,
  };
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
  const resolved = choice.id === "custom" && !looksLikeStoragePath(choice.path) ? { id: DEFAULT_SOUNDTRACK_ID } : choice;
  const next = {
    ...copy,
    soundtrack: resolved.id,
    soundtrackPath: resolved.id === "custom" ? resolved.path : (copy as SoundtrackCopy).soundtrackPath,
    soundtrackName: resolved.id === "custom" ? resolved.name : (copy as SoundtrackCopy).soundtrackName,
    soundtrackDuration: resolved.id === "custom" ? resolved.duration : (copy as SoundtrackCopy).soundtrackDuration,
  } as T & {
    soundtrack: WrappedSoundtrackId;
    soundtrackPath?: string;
    soundtrackName?: string;
    soundtrackDuration?: string;
  };
  if (resolved.id !== "custom" && !(copy as SoundtrackCopy).soundtrackPath) {
    delete next.soundtrackPath;
    delete next.soundtrackName;
    delete next.soundtrackDuration;
  }
  if (choice.id === "custom" && !looksLikeStoragePath(choice.path)) {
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
