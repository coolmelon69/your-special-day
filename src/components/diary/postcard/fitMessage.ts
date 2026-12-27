/** Lettering sizes for the message, in hundredths of the card's width. The
 *  smallest is about 13px on a phone. */
const BIGGEST = 6.2;
const SMALLEST = 3.95;
const STEP = 0.15;

/**
 * Shrink the message until it fits its box. Past the smallest readable size,
 * stop shrinking and show the first lines only.
 *
 * Returns whether some of it is cut off, so the entry can offer the full page.
 * An element with no height (a hidden tab, a closed sheet) isn't measured.
 */
export const fitMessage = (el: HTMLElement): boolean => {
  if (!el.clientHeight) return false;
  el.style.display = "block";
  el.style.webkitLineClamp = "";
  for (let size = BIGGEST; size >= SMALLEST; size -= STEP) {
    el.style.fontSize = `${size.toFixed(2)}cqw`;
    if (el.scrollHeight <= el.clientHeight + 1) return false;
  }
  const line = parseFloat(getComputedStyle(el).lineHeight) || 1;
  // A few pixels spare, or a rounded-up line shows its top half.
  el.style.webkitLineClamp = String(Math.max(1, Math.floor((el.clientHeight - 5) / line)));
  el.style.display = "-webkit-box";
  return true;
};
