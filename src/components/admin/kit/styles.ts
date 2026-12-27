/** Class names the admin forms share, so every field and button looks and measures the same. */

/* 16px text, so iPhones don't zoom in on tap. */
export const inputCls =
  "w-full min-h-11 rounded-[11px] border border-foreground/20 bg-card px-3 py-2 text-base text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:opacity-60";
/** A short number at the end of a settings row. */
export const numCls = `${inputCls.replace("w-full", "w-20")} shrink-0 text-right font-mono`;
export const labelCls = "mb-1.5 block text-sm font-medium text-foreground";
export const hintCls = "mt-1.5 text-sm text-muted-foreground";

const btnBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[11px] border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0";
export const primaryBtn = `${btnBase} border-primary bg-primary text-primary-foreground hover:brightness-95`;
export const plainBtn = `${btnBase} border-border bg-card text-foreground hover:border-foreground/40`;
export const quietBtn = `${btnBase} border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground`;
export const dangerBtn = `${btnBase} border-destructive bg-destructive text-destructive-foreground hover:brightness-95`;
export const iconBtn =
  "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&>svg]:h-5 [&>svg]:w-5";

/** The one white sheet every list and settings block sits on. */
export const sheetCls = "divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card";
export const groupLabelCls = "flex items-baseline justify-between gap-3 px-0.5 pb-2 pt-6 text-base font-semibold text-foreground";
