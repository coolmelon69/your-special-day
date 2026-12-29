import { useState } from "react";
import AuthModal from "@/components/AuthModal";
import { Pill } from "@/components/editorial";
import { cn } from "@/lib/utils";

/** Tells a visitor that what's on this page is made up, and how to start their own. */
const SampleNote = ({ children, className }: { children: React.ReactNode; className?: string }) => {
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  return (
    <div
      data-testid="sample-note"
      className={cn("max-w-[52ch] rounded-2xl border border-dashed border-primary/40 bg-primary/5 p-4 sm:p-5", className)}
    >
      <Pill>Sample</Pill>
      <p className="mt-2.5 text-[15px] leading-relaxed text-foreground">{children}</p>
      <button
        type="button"
        onClick={() => setIsAuthOpen(true)}
        className="inline-flex min-h-11 items-center text-left text-[15px] font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Log in or create an account
      </button>
      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
    </div>
  );
};

export default SampleNote;
