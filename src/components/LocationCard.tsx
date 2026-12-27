import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { ExternalLink } from "lucide-react";
import type { PlacePhoto } from "@/utils/cafePlaces";
import { fetchPlace } from "@/utils/googlePlaces";
import { supabase } from "@/utils/supabaseClient";

interface LocationCardProps {
  spot: string;
  activity: string;
  cost: string;
  searchUrl: string;
  photo: PlacePhoto | null;
  locationName: string;
  onPhotoUpdate: (photo: PlacePhoto) => void;
  onPlaceIdUpdate?: (locationName: string, placeId: string) => void;
}

const LocationCard = ({
  spot,
  activity,
  cost,
  searchUrl,
  photo,
  locationName,
  onPhotoUpdate,
  onPlaceIdUpdate,
}: LocationCardProps) => {
  const [currentPhoto, setCurrentPhoto] = useState<PlacePhoto | null>(photo);
  const [isLoading, setIsLoading] = useState(!photo);

  // Sync when a parent-provided photo arrives later.
  useEffect(() => {
    if (photo) {
      setCurrentPhoto(photo);
      setIsLoading(false);
    }
  }, [photo]);

  // Resolve a Google photo for this location if we don't already have one.
  useEffect(() => {
    let cancelled = false;

    const resolvePhoto = async () => {
      const { photo: found, placeId } = await fetchPlace(supabase, locationName);
      if (cancelled) return;
      if (placeId) onPlaceIdUpdate?.(locationName, placeId);
      if (found) {
        setCurrentPhoto(found);
        onPhotoUpdate(found);
      }
      setIsLoading(false);
    };

    if (!photo) {
      resolvePhoto();
    } else {
      // Verify the supplied photo still loads; re-fetch fresh if it fails.
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        setCurrentPhoto(photo);
        setIsLoading(false);
      };
      img.onerror = () => {
        if (cancelled) return;
        setIsLoading(true);
        resolvePhoto();
      };
      img.src = photo.uri;
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationName]);

  return (
    <motion.a
      href={searchUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="block mb-6 last:mb-0 bg-accent/30 rounded-xl border border-border/50 hover:bg-accent/50 hover:border-primary/50 transition-all cursor-pointer group overflow-hidden"
      whileHover={{ scale: 1.02, y: -2 }}
      whileTap={{ scale: 0.98 }}
    >
      {/* Location Image */}
      <div className="relative w-full h-40 overflow-hidden bg-gradient-to-br from-primary/20 to-secondary/20">
        {isLoading ? (
          <div className="w-full h-full bg-gradient-to-br from-primary/30 via-secondary/30 to-accent/30 flex items-center justify-center">
            <span className="text-2xl animate-pulse">📍</span>
          </div>
        ) : currentPhoto ? (
          <img
            src={currentPhoto.uri}
            alt={`${spot} location`}
            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
            loading="lazy"
            onError={() => setCurrentPhoto(null)}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-primary/30 via-secondary/30 to-accent/30 flex items-center justify-center">
            <span className="text-4xl">📍</span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/10 to-transparent" />
        {/* Google requires the contributor to be credited when it names one. */}
        {!isLoading && currentPhoto && currentPhoto.attributions.length > 0 && (
          <span className="absolute bottom-1 right-1 max-w-[80%] truncate rounded bg-black/50 px-1.5 py-0.5 text-[10px] text-white">
            Photo: {currentPhoto.attributions.map((credit) => credit.name).join(", ")}
          </span>
        )}
      </div>

      {/* Card Content */}
      <div className="p-4 space-y-2.5">
        <div className="font-semibold text-lg text-primary flex items-center gap-2">
          <span>📍</span>
          <span className="flex-1">{spot}</span>
          <ExternalLink className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors flex-shrink-0" />
        </div>
        {activity && (
          <div className="text-foreground/90 text-base flex items-center gap-2">
            <span>✨</span>
            <span>{activity}</span>
          </div>
        )}
        {cost && (
          <div className="text-muted-foreground text-sm flex items-center gap-2">
            <span>💰</span>
            <span>{cost}</span>
          </div>
        )}
      </div>
    </motion.a>
  );
};

export default LocationCard;
