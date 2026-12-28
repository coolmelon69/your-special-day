import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { LIVE_APP_URL, NAV_CTA } from "./links";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#how-it-works", label: "How to Use" },
  { href: LIVE_APP_URL, label: "Live Demo" },
] as const;

interface LandingMastheadProps {
  appUrl?: string;
}

const LandingMasthead = ({ appUrl = LIVE_APP_URL }: LandingMastheadProps) => {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      role="banner"
      className={cn(
        "sticky top-0 z-50 h-16 transition-[background-color,border-color,backdrop-filter] duration-200 md:h-[76px]",
        scrolled
          ? "border-b border-border bg-background/85 backdrop-blur-md"
          : "border-b border-transparent bg-background/70 backdrop-blur-sm"
      )}
    >
      <div className="mx-auto flex h-full max-w-[1320px] items-center justify-between gap-3 px-5 md:gap-5 md:px-6 lg:px-12">
        <a href="#top" className="flex min-h-[44px] items-center gap-3.5" aria-label="Hehe — Your Special Day">
          <span className="font-serif text-[26px] font-semibold leading-none tracking-[-0.025em] text-foreground md:text-[30px]">
            Hehe<span className="dot-accent">.</span>
          </span>
          <span className="hidden h-[18px] w-px bg-[#d9d0e4] sm:block" aria-hidden="true" />
          <span className="hidden font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground sm:inline">
            Your Special Day
          </span>
        </a>

        <nav aria-label="Primary" className="flex items-center gap-2 lg:gap-8">
          <ul className="hidden items-center gap-8 lg:flex">
            {NAV_LINKS.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  className="inline-flex min-h-[44px] items-center font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>

          <a href={appUrl} className={NAV_CTA}>
            Open App <span aria-hidden="true">→</span>
          </a>

          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[#d9d0e4] bg-card text-foreground lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="bg-background [&>button]:flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center">
              <SheetHeader className="text-left">
                <SheetTitle className="font-serif text-2xl font-semibold">
                  Hehe<span className="dot-accent">.</span>
                </SheetTitle>
                <SheetDescription className="font-mono text-[11px] uppercase tracking-[0.12em]">
                  Your Special Day
                </SheetDescription>
              </SheetHeader>
              <nav aria-label="Mobile" className="mt-8 flex flex-col gap-1">
                {NAV_LINKS.map((link) => (
                  <SheetClose asChild key={link.label}>
                    <a
                      href={link.href}
                      className="inline-flex min-h-[44px] items-center font-mono text-[12px] uppercase tracking-[0.12em] text-foreground"
                    >
                      {link.label}
                    </a>
                  </SheetClose>
                ))}
                <SheetClose asChild>
                  <a href={appUrl} className={cn(NAV_CTA, "mt-4 w-full")}>
                    Open App <span aria-hidden="true">→</span>
                  </a>
                </SheetClose>
              </nav>
            </SheetContent>
          </Sheet>
        </nav>
      </div>
    </header>
  );
};

export default LandingMasthead;
