import { Loader2, RefreshCw } from "lucide-react";
import { useAdventure } from "@/contexts/AdventureContext";
import { cn } from "@/lib/utils";
import type { StopsStatus } from "@/utils/lastStops";

interface NotReadyProps {
  status: StopsStatus;
  /** What is on its way, as in "Loading your stops…". */
  what: string;
  onRetry: () => void;
  className?: string;
}

/** A quiet "loading", or, when it can't be read, a way to try again. Draws nothing once it's ready. */
export const NotReady = ({ status, what, onRetry, className }: NotReadyProps) => {
  if (status === "ready") return null;

  if (status === "loading") {
    return (
      <div role="status" className={cn("flex flex-col items-center justify-center gap-4 px-6 py-16 text-center", className)}>
        <Loader2 className="h-7 w-7 animate-spin text-primary" aria-hidden />
        <p className="text-[15px] text-muted-foreground">Loading {what}…</p>
      </div>
    );
  }

  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center gap-5 px-6 py-16 text-center", className)}>
      <p className="max-w-[36ch] text-[15px] text-muted-foreground">
        We couldn't load {what}. Check your connection, then try again.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-primary px-6 py-3 text-sm font-medium text-primary-foreground transition-all hover:brightness-95"
      >
        <RefreshCw className="h-4 w-4" aria-hidden />
        Try again
      </button>
    </div>
  );
};

/** Stands where the stops go until they're the right ones. */
const StopsNotReady = ({ className }: { className?: string }) => {
  const { stopsStatus, retryStops } = useAdventure();
  return <NotReady status={stopsStatus} what="your stops" onRetry={retryStops} className={className} />;
};

export default StopsNotReady;
