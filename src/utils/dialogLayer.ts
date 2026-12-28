/**
 * What every pop-up owes the keyboard and the page behind it: focus moves in
 * and comes back, Tab goes round inside, Escape closes, the page doesn't scroll.
 *
 * Pop-ups open on top of each other (a stamp, then its camera), so they are
 * kept in a pile and only the top one answers. The page's scrolling is held
 * once for the whole pile, so two closing together can't leave it stuck.
 *
 * Takes the panel rather than React, so dialogLayer.check.ts can run it under
 * plain node. The React side is hooks/useDialogLayer.ts.
 */
import { FOCUSABLE_SELECTOR, nextTrapIndex } from "./focusTrap.ts";

type Layer = { panel: HTMLElement; opener: HTMLElement | null; close: () => void };

const pile: Layer[] = [];
let pageOverflow = "";

/** A menu or question from elsewhere (Radix) that has its own keyboard rules. */
const inAnotherDialog = (element: Element | null): boolean => {
  const other = element?.closest?.('[role="dialog"], [role="alertdialog"], [role="menu"]');
  return !!other && !pile.some((layer) => layer.panel.contains(other));
};

const onKeyDown = (e: KeyboardEvent) => {
  const top = pile[pile.length - 1];
  const active = document.activeElement as HTMLElement | null;
  if (!top || e.defaultPrevented || e.isComposing || inAnotherDialog(active)) return;

  if (e.key === "Escape") {
    e.preventDefault();
    top.close();
    return;
  }
  if (e.key !== "Tab") return;
  // Something that isn't drawn (a hidden file field) can't take focus.
  const stops = Array.from(top.panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => element.getClientRects().length > 0,
  );
  const target = nextTrapIndex(stops.length, stops.indexOf(active as HTMLElement), e.shiftKey);
  if (target === null) return;
  e.preventDefault();
  stops[target].focus();
};

const onFocusIn = (e: FocusEvent) => {
  const top = pile[pile.length - 1];
  const target = e.target as HTMLElement | null;
  if (!top || !target || top.panel.contains(target) || inAnotherDialog(target)) return;
  top.panel.focus({ preventScroll: true });
};

/** Call when the pop-up has appeared. Call what it returns when it goes. */
export const openDialogLayer = (panel: HTMLElement, close: () => void): (() => void) => {
  const layer: Layer = { panel, close, opener: document.activeElement as HTMLElement | null };
  if (pile.length === 0) {
    pageOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
  }
  pile.push(layer);
  // A field that focused itself on opening keeps it.
  if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });

  return () => {
    const index = pile.indexOf(layer);
    if (index < 0) return;
    pile.splice(index, 1);
    if (pile.length === 0) {
      document.body.style.overflow = pageOverflow;
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
    }

    const above = pile[index];
    if (above) {
      // The one over it is still open, and was opened from in here: it gives
      // focus back to where this one would have.
      if (above.opener && panel.contains(above.opener)) above.opener = layer.opener;
      return;
    }
    // Only if focus is still in here, or was lost with it.
    const active = document.activeElement;
    if (active && active !== document.body && !panel.contains(active)) return;
    if (layer.opener?.isConnected) layer.opener.focus({ preventScroll: true });
  };
};
