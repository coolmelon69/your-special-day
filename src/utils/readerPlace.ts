/**
 * Where on a page the reader is. A page opened by a link starts at its top;
 * back, forward and a reload return to where they were.
 *
 * The router only swaps what's drawn, so without this a link at the bottom of
 * one page opens the next just as far down. Browsers can return to a place by
 * themselves, but they try at once, while the old page is still fading out or
 * the new one's code is on its way, and then give up. So the site remembers.
 */
const KEY = "reader-places";
const GIVE_UP_AFTER = 8000;

let places: Record<string, number> = {};
/** The page on screen, which trails the address while the old page fades out. */
let page = "";
let entry = "";
/** Ends the wait for a page still too short to go to its place, if there is one. */
let stopWaiting: (() => void) | null = null;

/** This step in the browser's history. The router numbers its steps; a jump within a page has only its address. */
const currentEntry = (): string => {
  const { pathname, hash } = window.location;
  return `${window.history.state?.idx ?? ""} ${pathname}${hash}`;
};

const remember = () => {
  if (stopWaiting) return;
  if (window.location.pathname === page) entry = currentEntry();
  places[entry] = window.scrollY;
};

/** Goes to a place, and again as the page grows, until it's reached or the reader does something. */
const goTo = (place: number) => {
  stopWaiting?.();
  const arrived = () => {
    window.scrollTo(0, place);
    return window.scrollY >= place - 1;
  };
  if (arrived()) return;

  const growing = new ResizeObserver(() => {
    if (arrived()) stop();
  });
  const signs = ["wheel", "touchstart", "mousedown", "keydown"];
  const stop = () => {
    growing.disconnect();
    window.clearTimeout(timer);
    signs.forEach((sign) => window.removeEventListener(sign, stop));
    stopWaiting = null;
  };
  const timer = window.setTimeout(stop, GIVE_UP_AFTER);
  signs.forEach((sign) => window.addEventListener(sign, stop, { passive: true }));
  growing.observe(document.body);
  stopWaiting = stop;
};

/** Called when a new page has taken the old one's place on screen. */
export const settlePage = (returning: boolean): void => {
  const samePage = window.location.pathname === page;
  page = window.location.pathname;
  entry = currentEntry();
  if (samePage) {
    // The first page of a visit, now that the router has numbered it.
    places[entry] ??= window.scrollY;
    return;
  }
  goTo(returning ? places[entry] ?? 0 : 0);
};

/** Called once from main.tsx. */
export const keepReaderPlace = (): void => {
  window.history.scrollRestoration = "manual";
  page = window.location.pathname;
  entry = currentEntry();

  const [visit] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  const sameVisit = visit?.type === "reload" || visit?.type === "back_forward";
  try {
    places = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
  } catch {
    // Private window, or nothing kept: pages open at their top.
  }
  if (sameVisit && places[entry]) goTo(places[entry]);

  window.addEventListener("scroll", remember, { passive: true });
  // Back or forward within one page, like the launch page's own links.
  window.addEventListener("popstate", () => {
    if (window.location.pathname !== page) return;
    entry = currentEntry();
    if (entry in places) goTo(places[entry]);
  });
  window.addEventListener("pagehide", () => {
    remember();
    try {
      sessionStorage.setItem(KEY, JSON.stringify(places));
    } catch {
      // Private window.
    }
  });
};
