/** Styles that more than one part of the launch page wears. Its colours are `launch` in tailwind.config.ts. */
import { cn } from "@/lib/utils";

export const EDITORIAL_EASE = [0.22, 1, 0.36, 1] as const;

export const CONTAINER = "mx-auto w-full max-w-[1240px] px-5 md:px-6 lg:px-12";
export const SECTION_HEADING = "mt-[18px] font-medium leading-[1.05] tracking-[-0.025em] text-[34px] lg:text-5xl";
export const STAGE_DOTS = "bottom-3.5 right-4 h-[72px] w-24 text-primary/20";
export const ROSE_TAG = "bg-rose-light text-launch-rose";

export const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const BUTTON = cn(
  "inline-flex items-center justify-center gap-2 rounded-[10px] font-mono font-medium uppercase tracking-[0.12em]",
  FOCUS_RING
);

export const PRIMARY_CTA = cn(
  BUTTON,
  "min-h-[48px] bg-primary px-6 text-[11.5px] text-white shadow-[0_10px_28px_-10px_hsl(var(--primary)/0.52),0_2px_4px_hsl(var(--primary)/0.18)] transition-[transform,background] duration-200",
  "hover:-translate-y-0.5 hover:bg-launch-violet-dark hover:shadow-[0_14px_30px_-10px_hsl(var(--primary)/0.6)] active:translate-y-0 active:scale-[0.99]"
);

export const SECONDARY_CTA = cn(
  BUTTON,
  "min-h-[48px] border border-launch-line bg-card px-6 text-[11.5px] text-foreground shadow-[0_4px_14px_-8px_hsl(var(--foreground)/0.16)] transition-[transform,border-color] duration-200",
  "hover:-translate-y-0.5 hover:border-primary/60"
);

export const NAV_CTA = cn(
  BUTTON,
  "min-h-[44px] border border-launch-line bg-white/95 px-[18px] text-[11px] text-foreground shadow-[0_2px_8px_-4px_hsl(var(--foreground)/0.12)] transition-colors",
  "hover:border-primary/60 max-sm:px-3.5 max-sm:text-[10.5px]"
);
