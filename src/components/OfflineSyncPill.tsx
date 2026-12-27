import { CloudOff, Loader2, AlertTriangle } from "lucide-react";
import { useAdventure } from "@/contexts/AdventureContext";
import { cn } from "@/lib/utils";
import { clearFailed } from "@/utils/offlineSync";

/**
 * Weak signal mode: a small note while stamps, photos, drops or coins are
 * saved on this phone and still waiting to sync. Hidden when all is synced.
 */
const OfflineSyncPill = ({ className }: { className?: string }) => {
  const { offlineStatus, flushOffline } = useAdventure();
  if (offlineStatus.label === "all-synced") return null;

  const { label, pending } = offlineStatus;
  const items = `${pending} ${pending === 1 ? "item" : "items"}`;
  const text =
    label === "syncing"
      ? `Syncing ${items}…`
      : label === "needs-attention"
        ? "Something couldn't sync"
        : `Saved on this phone, ${items} waiting`;
  const Icon = label === "syncing" ? Loader2 : label === "needs-attention" ? AlertTriangle : CloudOff;

  return (
    <button
      type="button"
      onClick={() => {
        if (label === "needs-attention") clearFailed();
        void flushOffline();
      }}
      role="status"
      aria-live="polite"
      title={label === "needs-attention" ? "Tap to dismiss and retry" : "Tap to try syncing now"}
      className={cn(
        "fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-full",
        "border bg-background/95 px-4 py-2 text-sm shadow-md backdrop-blur",
        label === "needs-attention" ? "border-destructive text-destructive" : "border-border text-foreground",
        className
      )}
    >
      <Icon className={cn("h-4 w-4", label === "syncing" && "animate-spin")} aria-hidden />
      <span>{text}</span>
    </button>
  );
};

export default OfflineSyncPill;
