import { cn } from "@/lib/utils";

interface EntryPhotosProps {
  photos: string[];
  /** Used to write a useful alt when the entry has no title. */
  label: string;
}

/**
 * The photos on a saved entry. Four is the ceiling the table enforces, so the
 * layout is authored for exactly one, two, three or four frames rather than
 * left to a generic grid: one photo gets the width, three put the first frame
 * across the top, and four fall into a square block.
 */
const EntryPhotos = ({ photos, label }: EntryPhotosProps) => {
  if (photos.length === 0) return null;
  const count = photos.length;

  return (
    <ul className={cn("mt-4 grid gap-2", count === 1 ? "grid-cols-1" : "grid-cols-2")}>
      {photos.map((url, index) => (
        <li
          key={url}
          className={cn(
            "overflow-hidden rounded-xl border border-border bg-muted",
            count === 1
              ? "aspect-[4/3]"
              : count === 3 && index === 0
                ? "col-span-2 aspect-[16/9]"
                : "aspect-square"
          )}
        >
          <img
            data-testid="diary-entry-photo"
            src={url}
            alt={`${label} — photo ${index + 1} of ${count}`}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </li>
      ))}
    </ul>
  );
};

export default EntryPhotos;
