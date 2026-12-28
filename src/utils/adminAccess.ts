/**
 * Who can open the admin page: whoever runs the date. That is the account that
 * set the couple up, or anyone with no partner yet, who is setting up their
 * own. A partner who joined someone else's couple can't. And only with a live
 * admin session.
 *
 * The session is a note in the browser that anyone can write there, so on its
 * own it opens nothing. The couple comes from the database, which checks the
 * sign-in before it answers. The panel's data is protected there as well: the
 * page not opening is the outer door, not the lock.
 *
 * Import-free, so adminAccess.check.ts can run it under plain node.
 */

export type AdminAccount = {
  /** We know who is signed in and which couple is theirs, if any. */
  checked: boolean;
  /** The couple couldn't be read. Never the same as having none. */
  failed: boolean;
  userId: string | null;
  /** Who set their couple up. Null with no couple, which only counts once `checked`. */
  coupleOwnerId: string | null;
};

/** Whether this account runs the date it sees: its own, or its couple's. */
export const runsTheDate = ({ checked, failed, userId, coupleOwnerId }: AdminAccount): boolean =>
  checked && !failed && Boolean(userId) && (coupleOwnerId === null || coupleOwnerId === userId);

export type AdminGate = "checking" | "failed" | "login" | "open";

export const adminGate = ({ session, ...account }: AdminAccount & {
  /** The browser's admin session is live (isAuthenticated). */
  session: boolean;
}): AdminGate => {
  if (!session) return "login";
  if (account.failed) return "failed";
  if (!account.checked) return "checking";
  return runsTheDate(account) ? "open" : "login";
};
