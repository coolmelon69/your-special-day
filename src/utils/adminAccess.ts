/**
 * Who can open the admin page: the account that owns the couple, and only
 * with a live admin session.
 *
 * The session is a note in the browser that anyone can write there, so on its
 * own it opens nothing. The couple comes from the database, which checks the
 * sign-in before it answers. The panel's data is protected there as well: the
 * page not opening is the outer door, not the lock.
 *
 * Import-free, so adminAccess.check.ts can run it under plain node.
 */

/** Whether this account owns the couple. No account, or no couple, never does. */
export const ownsCouple = (userId: string | null | undefined, coupleOwnerId: string | null | undefined): boolean =>
  Boolean(userId) && userId === coupleOwnerId;

export type AdminGate = "checking" | "login" | "open";

export const adminGate = (now: {
  /** The browser's admin session is live (isAuthenticated). */
  session: boolean;
  /** We know who is signed in and which couple is theirs. */
  checked: boolean;
  userId: string | null;
  coupleOwnerId: string | null;
}): AdminGate => {
  if (!now.session) return "login";
  if (!now.checked) return "checking";
  return ownsCouple(now.userId, now.coupleOwnerId) ? "open" : "login";
};
