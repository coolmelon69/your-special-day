/** Shared by the couple's shelf, the shop list and the item form. */

/** `--rose` is too pale for small text on white; this is the same hue, readable. */
export const ROSE_INK = "text-[hsl(330_55%_40%)]";

export const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const BUTTON = `inline-flex h-auto items-center justify-center gap-2 rounded-xl border text-center font-sans font-semibold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;

export const PRIMARY = `${BUTTON} min-h-[48px] border-primary bg-primary px-4 py-2.5 text-[15px] text-primary-foreground hover:bg-primary/90`;
export const PLAIN = `${BUTTON} min-h-[48px] border-[hsl(270_14%_58%)] bg-card px-4 py-2.5 text-[15px] text-foreground hover:bg-accent hover:text-foreground`;
export const DANGER = `${BUTTON} min-h-[48px] border-destructive bg-destructive px-4 py-2.5 text-[15px] text-destructive-foreground hover:bg-destructive/90`;
export const SMALL = `${BUTTON} min-h-[44px] whitespace-nowrap border-primary/40 bg-card px-3 py-1.5 text-[13px] text-primary hover:bg-accent`;

export const SHEET =
  "max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-sm overflow-y-auto rounded-[26px] border-border bg-card sm:rounded-[26px]";
