import { CloudOff, Loader2, AlertTriangle } from "lucide-react";
import { useAdventure } from "@/contexts/AdventureContext";
import { cn } from "@/lib/utils";
import { clearFailed } from "@/utils/offlineSync";

/** What became of the photos that couldn't be sent, in plain words. */
const photoTrouble = (refused: number, missing: number): string | null => {
  const lines: string[] = [];
  if (missing > 0) lines.push(missing === 1 ? "A photo was lost from this phone before it could be sent." : `${missing} photos were lost from this phone before they could be sent.`);
  if (refused > 0) lines.push(refused === 1 ? "A photo couldn't be sent. It's still on this phone. Tap to try again." : `${refused} photos couldn't be sent. They're still on this phone. Tap to try again.`);
  return lines.join(" ") || null;
};

/**
 * Weak signal mode: a small note while stamps, photos, drops or coins are
 * saved on this phone and still waiting to sync. Hidden when all is synced.
 */
const OfflineSyncPill = ({ className }: { className?: string }) => {
  const { offlineStatus, flushOffline, user } = useAdventure();
  if (offlineStatus.label === "all-synced") return null;

  const { label, pending, refusedPhotos = 0, missingPhotos = 0 } = offlineStatus;
  const items = `${pending} ${pending === 1 ? "item" : "items"}`;
  const text =
    label === "syncing"
      ? `Syncing ${items}…`
      : label === "needs-attention"
        ? photoTrouble(refusedPhotos, missingPhotos) ?? "Something couldn't sync"
        : `Saved on this phone, ${items} waiting`;
  const Icon = label === "syncing" ? Loader2 : label === "needs-attention" ? AlertTriangle : CloudOff;

  return (
    <button
      type="button"
      onClick={() => {
        if (label === "needs-attention") clearFailed(user?.id ?? null);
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
