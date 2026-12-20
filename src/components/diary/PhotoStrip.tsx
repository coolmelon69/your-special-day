import { useRef } from "react";
import { Camera, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** One frame staged in the composer — either a photo the entry already has
 *  (`src` is its public URL) or one picked in this session (`src` is a blob). */
export interface StagedPhoto {
  key: string;
  src: string;
}

interface PhotoStripProps {
  photos: StagedPhoto[];
  max: number;
  onAdd: (files: File[]) => void;
  onRemove: (key: string) => void;
  /** Shown under the strip when the cap is reached or a pick was trimmed. */
  notice?: string | null;
  disabled?: boolean;
}

/**
 * The composer's film strip: a hidden file input, a visible button that stands
 * in for it, and the frames staged so far.
 *
 * The input carries `capture="environment"` so a phone opens the rear camera
 * straight away and a desktop falls back to the normal picker. It is
 * `display:none` rather than visually hidden on purpose — a 1px input is still
 * a real tap target as far as an audit is concerned, and the button beside it
 * is the control a person is meant to reach for.
 */
const PhotoStrip = ({ photos, max, onAdd, onRemove, notice, disabled }: PhotoStripProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const full = photos.length >= max;

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    if (picked.length > 0) onAdd(picked);
    // Reset so picking the same file twice in a row still fires `change`.
    event.target.value = "";
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          Photos
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          {photos.length} / {max}
        </span>
      </div>

      <input
        ref={inputRef}
        data-testid="diary-photo-input"
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={handleChange}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={full || disabled}
        className={cn(
          "mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] border border-dashed px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] transition-gentle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto",
          full || disabled
            ? "border-border text-muted-foreground opacity-60"
            : "border-border text-foreground hover:border-foreground"
        )}
      >
        <Camera className="h-4 w-4" aria-hidden />
        {photos.length === 0 ? "Add a photo" : "Add another"}
      </button>

      {photos.length > 0 && (
        <ul className="mt-3 grid grid-cols-4 gap-2">
          {photos.map((photo, index) => (
            <li
              key={photo.key}
              data-testid="diary-photo-preview"
              className="relative aspect-square overflow-hidden rounded-xl border border-border bg-muted"
            >
              <img
                src={photo.src}
                alt={`Staged photo ${index + 1}`}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => onRemove(photo.key)}
                aria-label={`Remove photo ${index + 1}`}
                className="tap-44 absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background/90 text-muted-foreground backdrop-blur-sm transition-gentle hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {notice && (
        <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          {notice}
        </p>
      )}
    </div>
  );
};

export default PhotoStrip;
