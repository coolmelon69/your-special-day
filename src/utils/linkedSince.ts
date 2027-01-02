/** "Since January 2, 2027. " in the reader's own way of writing dates, or nothing when it isn't known. */
export const linkedSince = (linkedAt: string | null | undefined): string =>
  linkedAt ? `Since ${new Date(linkedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}. ` : "";
