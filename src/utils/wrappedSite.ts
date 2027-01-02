/**
 * Site-owner switches for Wrapped. Missing or unread values count as on, so
 * the preview still works before the columns exist.
 */

export const wrappedShows = (on: boolean | null | undefined): boolean => on !== false;

export const customAudioAllowed = (on: boolean | null | undefined): boolean => on !== false;

export const playedSoundtrackId = (
  copy: { soundtrack?: unknown } | null | undefined,
  customAudioOn: boolean | null | undefined,
): unknown => {
  if (!customAudioAllowed(customAudioOn) && copy?.soundtrack === "custom") return "beside_you";
  return copy?.soundtrack;
};

export const adminSectionsForWrapped = <T extends { id: string }>(sections: readonly T[], wrappedOn: boolean | null | undefined): T[] =>
  wrappedShows(wrappedOn) ? [...sections] : sections.filter((section) => section.id !== "wrapped");
