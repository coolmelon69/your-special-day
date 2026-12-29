import { Button } from "@/components/ui/button";

/** The lists couldn't be read, or are taking too long. */
const CafesFailed = ({ onRetry, className = "" }: { onRetry: () => void; className?: string }) => (
  <div role="alert" className={`rounded-lg border border-destructive/30 bg-destructive/5 p-5 ${className}`}>
    <p className="font-sans text-sm text-foreground">
      We couldn't load the lists. Check your connection, then try again.
    </p>
    <Button variant="outline" className="mt-3 min-h-[44px]" onClick={onRetry}>
      Try again
    </Button>
  </div>
);

export default CafesFailed;
