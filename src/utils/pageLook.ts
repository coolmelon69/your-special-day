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

/**
 * Null while it isn't known which, and for as long as it can't be read: show
 * neither, so a couple on a weak signal never sees the visitors' version.
 */
export const pageLook = (now: {
  userId: string | null;
  /** The database has said whether they have a partner. */
  checked: boolean;
  linked: boolean;
  /** They had a partner last time, on this device. Having none is never remembered: that can change. */
  remembered: boolean;
}): PageLook | null => {
  if (!now.userId) return "standard";
  if (now.checked) return now.linked ? "couple" : "standard";
  return now.remembered ? "couple" : null;
};

/* ── remembered per account on this device ──────────────────────────────── */

const lookKey = (userId: string): string => `page-look:${userId}`;

export const wasLinked = (store: Pick<Storage, "getItem"> | null, userId: string): boolean => {
  try {
    return store?.getItem(lookKey(userId)) === "couple";
  } catch {
    return false;
  }
};

export const rememberLinked = (store: Pick<Storage, "setItem" | "removeItem"> | null, userId: string, linked: boolean): void => {
  try {
    if (linked) store?.setItem(lookKey(userId), "couple");
    else store?.removeItem(lookKey(userId));
  } catch {
    // Storage blocked: the page asks the database each time.
  }
};
