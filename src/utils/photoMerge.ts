/**
 * Merging the cloud's photo list into this phone's photo store.
 *
 * A cloud reload used to clear the local store and refill it from the cloud,
 * which deleted every photo whose upload had failed. Here the cloud list wins
 * for photos it has, and a local photo it has never seen is kept, so it can be
 * tried again. A local photo that was in the cloud before (`cloudSynced`) and
 * no longer is was deleted on the other phone, so it goes.
 *
 * Client-free, so syncSafety.check.ts can run it under plain node.
 */

/** The fields of `Photo` (TimelineSection.tsx) this merge reads. */
export interface SyncPhoto {
  id: string;
  checkpointId: string;
  src: string;
  storageUrl?: string;
  timestamp: number;
  caption?: string;
  isDeveloped?: boolean;
  filterIntensity?: number;
  /** True once this photo's cloud row is known to exist. */
  cloudSynced?: boolean;
}

/** A local photo the cloud hasn't confirmed: never uploaded, or its row failed. */
export const notInCloudYet = (photo: Pick<SyncPhoto, "storageUrl" | "cloudSynced">): boolean => !photo.storageUrl || photo.cloudSynced === false;

export const mergeCloudPhotos = <T extends SyncPhoto>(local: T[], cloud: T[]): T[] => {
  const localById = new Map(local.map((photo) => [photo.id, photo]));
  const cloudIds = new Set(cloud.map((photo) => photo.id));

  const fromCloud = cloud.map((photo) => {
    const mine = localById.get(photo.id);
    return {
      ...photo,
      // The cloud table has no column for these, so a cloud copy would blank them.
      isDeveloped: photo.isDeveloped ?? mine?.isDeveloped,
      filterIntensity: photo.filterIntensity ?? mine?.filterIntensity,
      cloudSynced: true,
    };
  });

  const keptLocal = local.filter((photo) => !cloudIds.has(photo.id) && notInCloudYet(photo));
  return [...fromCloud, ...keptLocal];
};

/**
 * Photos already in Storage whose cloud row failed: worth writing the row again.
 * A photo that never reached Storage is kept but not uploaded here.
 */
export const photosToRetry = <T extends SyncPhoto>(photos: T[]): T[] =>
  photos.filter((photo) => !!photo.storageUrl && photo.cloudSynced === false);
