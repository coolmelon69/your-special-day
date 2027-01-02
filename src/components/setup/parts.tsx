import type { LucideIcon } from "lucide-react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { DisplayHeading, Eyebrow } from "@/components/editorial";
import { cn } from "@/lib/utils";

/** What the new-account screens are built from: their buttons, their top and the empty-page card. */

const button =
  "inline-flex min-h-12 items-center justify-center gap-2.5 rounded-xl border px-5 py-2.5 text-center font-medium leading-tight transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 [&>svg]:h-[18px] [&>svg]:w-[18px] [&>svg]:shrink-0";

export const setupButton = {
  primary: cn(button, "border-primary bg-primary text-primary-foreground hover:brightness-95"),
  rose: cn(button, "border-rose bg-rose text-white hover:brightness-95"),
  plain: cn(button, "border-border bg-card text-foreground hover:border-foreground"),
  soft: cn(button, "border-transparent bg-primary-light text-accent-foreground hover:brightness-95"),
};

export const setupField =
  "w-full min-h-12 rounded-xl border border-border bg-card px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-60";

export const setupLink =
  "inline-flex min-h-11 items-center justify-center text-sm text-quiet underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded";

const backStyle =
  "-ml-1 inline-flex min-h-11 items-center gap-2 self-start rounded px-1 text-sm text-quiet transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** A step back: to a page, or to the screen before. */
export const BackLink = ({ to, onClick, children }: { to?: string; onClick?: () => void; children: string }) => {
  const inside = (
    <>
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {children}
    </>
  );
  return to ? (
    <Link to={to} className={backStyle}>
      {inside}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={backStyle}>
      {inside}
    </button>
  );
};

interface ScreenTitleProps {
  eyebrow: string;
  children: React.ReactNode;
  className?: string;
  as?: "h1" | "h2";
}

export const ScreenTitle = ({ eyebrow, children, className, as }: ScreenTitleProps) => (
  <div className={className}>
    <Eyebrow>{eyebrow}</Eyebrow>
    <DisplayHeading as={as} className="mt-2.5 text-balance text-[38px] font-semibold leading-[1.08] md:text-5xl lg:text-5xl">{children}</DisplayHeading>
  </div>
);

/** The page's column: on a phone its full width, on a computer a readable one. */
export const PageColumn = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn("setup container max-w-2xl px-6 pb-20 pt-8 md:pt-14", className)}>{children}</div>
);

interface EmptyCardProps {
  icon: LucideIcon;
  rose?: boolean;
  title: string;
  text: string;
  children: React.ReactNode;
  testId?: string;
}

/** A page with nothing on it yet: what it's for, and the one thing to do. */
export const EmptyCard = ({ icon: Icon, rose = false, title, text, children, testId }: EmptyCardProps) => (
  <div data-testid={testId} className="setup mt-6 flex flex-col items-center rounded-2xl border border-dashed border-lilac bg-card/70 px-5 py-8 text-center sm:px-10">
    <span className={cn("grid h-14 w-14 place-items-center rounded-2xl", rose ? "bg-rose-light text-rose" : "bg-primary-light text-primary")}>
      <Icon className="h-5 w-5" aria-hidden />
    </span>
    <h2 className="mt-4 font-serif text-[28px] font-semibold leading-tight text-foreground">{title}</h2>
    <p className="mx-auto mt-2 max-w-[38ch] leading-relaxed text-quiet">{text}</p>
    {children}
  </div>
);
