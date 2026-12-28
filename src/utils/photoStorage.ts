/**
 * The photos kept on this phone (IndexedDB).
 *
 * Every photo saved while signed in carries `ownerId`, the account it was
 * saved for, and is only ever read back for that account. Most of what is here
 * is a copy of the cloud and can go at any time. A photo the cloud doesn't
 * have yet can't: this is the only place it exists, so it stays through
 * reloads and sign-outs until offlineSync.ts has sent it.
 */
import type { Photo } from "@/components/TimelineSection";
import { notInCloudYet } from "./photoMerge.ts";

const DB_NAME = "adventure-photos-db";
const DB_VERSION = 1;
const STORE_NAME = "photos";

export const PHONE_FULL = "Storage quota exceeded. Please delete some photos.";

let db: IDBDatabase | null = null;

const openDB = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB is not supported"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(new Error("Failed to open IndexedDB"));
    request.onsuccess = () => {
      const opened = request.result;
      // Phones close it behind a page that has been away for a while, and
      // deleting an account asks for it to be closed. Either way: open it again.
      opened.onclose = () => {
        if (db === opened) db = null;
      };
      opened.onversionchange = () => {
        opened.close();
        if (db === opened) db = null;
      };
      db = opened;
      resolve(opened);
    };
    request.onupgradeneeded = (event) => {
      const database = (event.target as IDBOpenDBRequest).result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const objectStore = database.createObjectStore(STORE_NAME, { keyPath: "id" });
        objectStore.createIndex("checkpointId", "checkpointId", { unique: false });
        objectStore.createIndex("timestamp", "timestamp", { unique: false });
      }
    };
  });

const begin = async (mode: IDBTransactionMode): Promise<IDBTransaction> => {
  try {
    return (db ?? (await openDB())).transaction([STORE_NAME], mode);
  } catch (error) {
    if (!db) throw error;
    db = null; // closed without telling us
    return (await openDB()).transaction([STORE_NAME], mode);
  }
};

/**
 * Run `work` in one transaction and wait until it is really saved. A write to a
 * full phone reports success first and is thrown away a moment later, so only
 * the end of the transaction counts.
 */
const inStore = async <T = void>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore, done: (value: T) => void) => void,
): Promise<T> => {
  const transaction = await begin(mode);
  return new Promise<T>((resolve, reject) => {
    let value: T;
    transaction.oncomplete = () => resolve(value);
    transaction.onerror = transaction.onabort = () => {
      const { error } = transaction;
      reject(error?.name === "QuotaExceededError" ? new Error(PHONE_FULL) : new Error(error?.message || "The photo store didn't save"));
    };
    work(transaction.objectStore(STORE_NAME), (v) => {
      value = v;
    });
  });
};

/**
 * Whose photo it is. An older version of the site saved none: then it is known
 * from its folder in the cloud, once the picture is up.
 */
const ownerOf = (photo: Photo): string | undefined =>
  photo.ownerId ?? (photo.cloudSynced === false ? photo.storageUrl?.match(/^([0-9a-z-]+)\//i)?.[1] : undefined);

/** Photos with no owner were saved signed out, or by an older version of the site. */
const visibleTo = (viewerId: string | null) => (photo: Photo) => {
  const owner = ownerOf(photo);
  return !owner || owner === viewerId;
};

const newestFirst = (photos: Photo[]) => photos.sort((a, b) => b.timestamp - a.timestamp);

export const addPhoto = async (photo: Photo): Promise<void> => {
  await inStore("readwrite", (store) => void store.add(photo));
};

/** Insert or replace. Rejects if the phone couldn't keep it. */
export const upsertPhoto = async (photo: Photo): Promise<void> => {
  await inStore("readwrite", (store) => void store.put(photo));
};

export const upsertPhotos = async (photos: Photo[]): Promise<void> => {
  if (photos.length === 0) return;
  await inStore("readwrite", (store) => photos.forEach((photo) => store.put(photo)));
};

/** Change some fields of a photo as it is now. Null when it isn't here any more. */
export const updatePhoto = (photoId: string, change: Partial<Photo>): Promise<Photo | null> =>
  inStore<Photo | null>("readwrite", (store, done) => {
    done(null);
    const request = store.get(photoId);
    request.onsuccess = () => {
      if (!request.result) return;
      const next = { ...(request.result as Photo), ...change };
      store.put(next);
      done(next);
    };
  });

/** This person's photos on this phone, newest first. */
export const getAllPhotos = async (viewerId: string | null): Promise<Photo[]> => {
  try {
    return await inStore<Photo[]>("readonly", (store, done) => {
      const request = store.getAll();
      request.onsuccess = () => done(newestFirst((request.result as Photo[]).filter(visibleTo(viewerId))));
    });
  } catch (error) {
    console.error("Error getting photos:", error);
    return [];
  }
};

export const getPhotosByCheckpoint = async (checkpointId: string, viewerId: string | null): Promise<Photo[]> =>
  (await getAllPhotos(viewerId)).filter((photo) => photo.checkpointId === checkpointId);

/** The photo, or null when it isn't on this phone. Rejects when the phone couldn't look. */
export const readPhoto = (photoId: string): Promise<Photo | null> =>
  inStore<Photo | null>("readonly", (store, done) => {
    const request = store.get(photoId);
    request.onsuccess = () => done(request.result ?? null);
  });

export const getPhoto = (photoId: string): Promise<Photo | null> =>
  readPhoto(photoId).catch((error) => {
    console.error("Error getting photo:", error);
    return null;
  });

export const deletePhoto = async (photoId: string): Promise<void> => {
  await inStore("readwrite", (store) => void store.delete(photoId));
};

/** What `ownerId` still has to send from this phone. */
export const waitingPhotos = async (ownerId: string): Promise<Photo[]> =>
  (await getAllPhotos(ownerId)).filter((photo) => ownerOf(photo) === ownerId && notInCloudYet(photo));

const deleteWhere = (gone: (photo: Photo) => boolean, change?: (photo: Photo) => Photo): Promise<void> =>
  inStore("readwrite", (store) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const was = cursor.value as Photo;
      const photo = change ? change(was) : was;
      if (gone(photo)) cursor.delete();
      else if (photo !== was) cursor.update(photo);
      cursor.continue();
    };
  });

/**
 * Empty the phone's photos except what other people still have to send, which
 * is only here. In place, so there is no moment when theirs is gone. False
 * when nobody else has any.
 */
export const keepOnlyOthersWaiting = async (ownerId: string): Promise<boolean> => {
  let kept = false;
  await deleteWhere((photo) => {
    const owner = ownerOf(photo);
    const theirs = !!owner && owner !== ownerId && notInCloudYet(photo);
    kept ||= theirs;
    return !theirs;
  });
  return kept;
};

/** Empty this person's photos from the phone, the waiting ones too. */
export const clearPhotosOf = (viewerId: string | null): Promise<void> => deleteWhere(visibleTo(viewerId));

/**
 * Someone else is using this phone now: drop the copies of what the cloud has.
 * Photos still waiting to be sent stay, hidden, for the account they belong to.
 * `queuedFor` says whose the waiting photos of older versions are.
 */
export const forgetOthersPhotos = (nextId: string | null, queuedFor: Map<string, string>): Promise<void> =>
  deleteWhere(
    (photo) => !photo.ownerId || (photo.ownerId !== nextId && !notInCloudYet(photo)),
    (photo) => {
      const ownerId = ownerOf(photo) ?? queuedFor.get(photo.id);
      return photo.ownerId || !ownerId ? photo : { ...photo, ownerId };
    },
  );
