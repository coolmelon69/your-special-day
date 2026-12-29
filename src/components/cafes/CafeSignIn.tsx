import { useState } from "react";
import { LogIn } from "lucide-react";
import AuthModal from "@/components/AuthModal";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** For a visitor on a café page: what an account is for here, and the way in. */
const CafeSignIn = ({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) => {
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  return (
    <div className={cn("rounded-lg border border-dashed border-border bg-card/60 p-6 text-center sm:p-10", className)}>
      <p className="font-serif text-2xl italic leading-snug text-foreground">{title}</p>
      <p className="mx-auto mt-2 max-w-[44ch] font-sans text-[15px] leading-relaxed text-muted-foreground">{children}</p>
      <Button className="mt-5 h-auto min-h-[44px] whitespace-normal" onClick={() => setIsAuthOpen(true)}>
        <LogIn className="mr-2 h-4 w-4 shrink-0" aria-hidden />
        Log in or create an account
      </Button>
      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
    </div>
  );
};

export default CafeSignIn;
