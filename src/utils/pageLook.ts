/**
 * Which built-in picture and wording the home and café pages show.
 *
 * Those pages were made for one couple before anyone could sign up. Linked
 * couples keep them as they are. Visitors, and accounts with no partner yet,
 * get the standard ones, which speak to anybody.
 *
 * Import-free, so pageLook.check.ts can run it under plain node.
 */

export type PageLook = "couple" | "standard";

/** Null while it isn't known which: show neither, rather than flash the wrong one. */
export const pageLook = (now: {
  userId: string | null;
  /** The database has said whether they have a partner. */
  checked: boolean;
  linked: boolean;
  /** What this account saw last on this device. */
  remembered: PageLook | null;
  /** It couldn't be read, or took too long. */
  gaveUp: boolean;
}): PageLook | null => {
  if (!now.userId) return "standard";
  if (now.checked) return now.linked ? "couple" : "standard";
  return now.remembered ?? (now.gaveUp ? "standard" : null);
};

/* ── remembered per account on this device ──────────────────────────────── */

const lookKey = (userId: string): string => `page-look:${userId}`;

export const readLook = (store: Pick<Storage, "getItem"> | null, userId: string): PageLook | null => {
  try {
    const saved = store?.getItem(lookKey(userId));
    return saved === "couple" || saved === "standard" ? saved : null;
  } catch {
    return null;
  }
};

export const rememberLook = (store: Pick<Storage, "setItem"> | null, userId: string, look: PageLook): void => {
  try {
    store?.setItem(lookKey(userId), look);
  } catch {
    // Storage blocked: the page asks the database each time.
  }
};
