/**
 * The notice that a check-in now sends where you are to the server. The privacy
 * page promises to say so on the site when something that matters changes.
 *
 * The wording has to keep matching "Your location" in privacyPolicy.ts;
 * locationNotice.check.ts compares the two.
 */
export const NOTICE_TITLE = "How check-ins use your location has changed";
export const NOTICE_TEXT =
  "When you check in at a stop with a set place, your phone now sends where you are to our server, to check you're there. It isn't saved, and your partner can't see it.";

type NoticeStore = Pick<Storage, "getItem" | "setItem">;

/** Home, where people land, and Stamps, where they check in. */
const PAGES = ["/", "/stamps"];

/** Per account, so closing it on a shared phone doesn't close it for the partner. */
const closedKey = (userId: string) => `check-in-location-notice-closed-${userId}`;

/** Signed-out check-ins never leave the phone, so there is nothing to tell. */
export const showsNotice = (store: NoticeStore | null, userId: string | undefined, path: string): boolean => {
  if (!userId || !PAGES.includes(path)) return false;
  try {
    return !store?.getItem(closedKey(userId));
  } catch {
    return true;
  }
};

export const closeNotice = (store: NoticeStore | null, userId: string): void => {
  try {
    store?.setItem(closedKey(userId), "1");
  } catch {
    // Storage is blocked or full: it comes back on the next visit.
  }
};
