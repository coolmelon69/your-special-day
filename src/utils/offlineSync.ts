/**
 * Weak signal mode, browser side: saves the queue on the phone and sends it
 * to Supabase when the connection allows. The rules (merge, order, retries,
 * partner conflicts) live in offlineQueue.ts and are covered by
 * offlineQueue.check.ts. See docs/weak-signal-mode.md.
 *
 * Scope (couple or solo) is resolved fresh at send time, never stored in the
 * queue, matching the "no cached scope" rule in currentScope().
 */
import { supabase, isSupabaseAvailable } from "./supabaseClient";
import { getCurrentSession } from "./auth";
import { currentScope, deleteCheckpointPhoto, scopeColumns, scopeConflict } from "./supabaseSync";
import type { Photo } from "@/components/TimelineSection";
import * as photoStorage from "./photoStorage";
import { removeSentPhoto, sendPhoto } from "./photoUpload";
import { storagePathFromValue } from "./signedPhoto";
import {
  emptyQueue,
  enqueue,
  parseQueue,
  serializeQueue,
  flushQueue,
  reconcileAfterFlush,
  removePhotos,
  removeStamps,
  retryPhotos,
  photoProblems,
  queueWaitingPhotos,
  settleCollect,
  syncStatus,
  PHOTO_MISSING,
  type Executors,
  type ExecResult,
  type FailureInfo,
  type PhotoOp,
  type Place,
  type QueuedOp,
  type QueueState,
  type SyncLabel,
} from "./offlineQueue";
import { parseOffers, settleClaim, type ClaimOutcome, type DropOffer } from "./dropOffers";

const STORAGE_PREFIX = "ysd-offline-queue:";
const CHANGED_EVENT = "ysd-offline-queue-changed";

const storageKey = (userId: string) => `${STORAGE_PREFIX}${userId}`;

export const loadQueue = (userId: string): QueueState => {
  try {
    return parseQueue(localStorage.getItem(storageKey(userId)));
  } catch {
    return emptyQueue();
  }
};

const saveQueue = (userId: string, queue: QueueState): void => {
  try {
    if (queue.ops.length === 0) localStorage.removeItem(storageKey(userId));
    else localStorage.setItem(storageKey(userId), serializeQueue(queue));
  } catch (error) {
    console.error("Could not save the offline queue:", error);
  }
  window.dispatchEvent(new Event(CHANGED_EVENT));
};

/** Save an action on this phone. Always succeeds locally. */
export const queueOp = (userId: string, op: QueuedOp): void => {
  saveQueue(userId, enqueue(loadQueue(userId), op));
};

export const dropQueuedStamps = (userId: string, stampKeys: string[]): void => {
  saveQueue(userId, removeStamps(loadQueue(userId), stampKeys));
};

/** They deleted these photos themselves, so there is nothing to send. */
export const dropQueuedPhoto = (userId: string, photoId: string): void => {
  saveQueue(userId, removePhotos(loadQueue(userId), [photoId]));
};

/** Empty this account's photos from the phone, the ones still waiting too. */
export const clearPhotosHere = async (userId: string | null): Promise<void> => {
  // The photos first: a send in between would otherwise report them as lost.
  await photoStorage.clearPhotosOf(userId);
  if (userId) saveQueue(userId, removePhotos(loadQueue(userId)));
};

/** Whose the queued photos on this phone are, for photos saved before they carried an owner. */
export const queuedPhotoOwners = (): Map<string, string> => {
  const owners = new Map<string, string>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(STORAGE_PREFIX)) continue;
      const userId = key.slice(STORAGE_PREFIX.length);
      for (const op of loadQueue(userId).ops) if (op.kind === "photo") owners.set(op.photoId, userId);
    }
  } catch {
    // no storage: nothing was queued
  }
  return owners;
};

/**
 * Where the phone was when it checked in, by stamp key, from the check to the
 * moment the stamp is queued. Kept off the stop itself so it is never saved
 * with the journey.
 */
const checkInPlaces = new Map<string, Place>();
export const rememberPlace = (stampKey: string, place: Place): void => void checkInPlaces.set(stampKey, place);
export const placeOf = (stampKey: string): Place | undefined => checkInPlaces.get(stampKey);

export const opId = (kind: string, key: string): string => `${kind}:${key}:${Date.now()}`;

// ------------------------------------------------------------- status

let flushing = 0;
let sentCount = 0;
/** How many saved actions have reached the server since the page opened. */
export const sentSoFar = (): number => sentCount;
let failedCount = 0;

export interface OfflineStatus {
  label: SyncLabel;
  pending: number;
  /** Photos the server wouldn't take. They are still on this phone. */
  refusedPhotos?: number;
  /** Photos that were gone from this phone before they could be sent. */
  missingPhotos?: number;
}

export const currentStatus = (userId: string | null): OfflineStatus => {
  if (!userId) return { label: "all-synced", pending: 0 };
  const online = typeof navigator === "undefined" ? true : navigator.onLine;
  const queue = loadQueue(userId);
  const { refused, missing } = photoProblems(queue);
  return {
    ...syncStatus(queue, { online, flushing: flushing > 0, failed: failedCount }),
    ...(refused ? { refusedPhotos: refused } : {}),
    ...(missing ? { missingPhotos: missing } : {}),
  };
};

/** They tapped the message: forget the failures and try the photos again. */
export const clearFailed = (userId: string | null): void => {
  failedCount = 0;
  if (userId) saveQueue(userId, retryPhotos(loadQueue(userId)));
  else window.dispatchEvent(new Event(CHANGED_EVENT));
};

export const subscribeOfflineQueue = (onChange: () => void): (() => void) => {
  const handler = () => onChange();
  window.addEventListener(CHANGED_EVENT, handler);
  window.addEventListener("online", handler);
  window.addEventListener("offline", handler);
  return () => {
    window.removeEventListener(CHANGED_EVENT, handler);
    window.removeEventListener("online", handler);
    window.removeEventListener("offline", handler);
  };
};

// ---------------------------------------------------------- executors

type MaybeError = { message?: string; status?: number | string; statusCode?: number | string } | null | undefined;

const failure = (error: MaybeError, status?: number): ExecResult => {
  const raw = status || Number(error?.status ?? error?.statusCode) || undefined;
  const info: FailureInfo = { message: error?.message ?? "unknown error" };
  if (raw) info.status = raw;
  return { ok: false, error: info };
};

const NO_SCOPE: ExecResult = { ok: false, error: { message: "no scope (offline or signed out)" } };

/** Sent, but the phone had no room to note it on the photo itself. */
const sentPhotos = new Set<string>();

const isSignedIn = async (userId: string): Promise<boolean> => (await getCurrentSession())?.user.id === userId;

/** Give the stamp the picture, unless it already has one. The photo itself is safe by now, so this is best effort. */
const setStampPicture = async (userId: string, stampKey: string, path: string): Promise<void> => {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    if (!supabase || !(await isSignedIn(userId))) return;
    const { error } = await supabase.rpc("set_stamp_photo", { p_stamp_key: stampKey, p_image_url: path });
    if (!error) return;
  }
};

const sendQueuedPhoto = async (userId: string, op: PhotoOp): Promise<ExecResult> => {
  if (!supabase) return NO_SCOPE;
  let photo = await photoStorage.readPhoto(op.photoId); // a phone that can't look right now throws: try later
  if (!photo) return PHOTO_MISSING;

  let path = storagePathFromValue(photo.storageUrl);
  if (!path) {
    const sent = await sendPhoto(photo.src, op.stampKey, photo.id, userId);
    if (sent.ok === false) return { ok: false, error: sent.error };
    path = sent.path;
    // `cloudSynced: false` until its row is in: without it a cloud reload takes
    // the photo for one that was deleted on the other phone, and drops it.
    const marked: Photo = { ...photo, storageUrl: path, cloudSynced: false, ownerId: userId };
    photo = await photoStorage
      .updatePhoto(photo.id, { storageUrl: path, cloudSynced: false, ownerId: userId })
      .catch(() => marked); // no room to note it: carry on, the cloud is where it's going
    if (!photo) {
      await removeSentPhoto(path); // deleted here while it was going up
      return { ok: true };
    }
  }

  // Asked for now, not before the upload: a partner may have linked meanwhile,
  // and a photo saved outside the couple is one neither of them sees.
  const scope = await currentScope();
  if (!scope || scope.userId !== userId) return NO_SCOPE;

  const { error, status } = await supabase.from("checkpoint_photos").upsert(
    [
      {
        ...scopeColumns(scope),
        photo_id: photo.id,
        checkpoint_id: photo.checkpointId,
        storage_url: path,
        caption: photo.caption || null,
        filter: photo.filter || null,
        frame: photo.frame || null,
        stickers: photo.stickers || null,
        created_at: new Date(photo.timestamp).toISOString(),
      },
    ],
    { onConflict: scopeConflict(scope, "photo_id") }
  );
  if (error) return failure(error, status);

  const kept = await photoStorage.updatePhoto(photo.id, { cloudSynced: true }).catch(() => {
    sentPhotos.add(op.photoId);
    return photo;
  });
  if (!kept) {
    await deleteCheckpointPhoto(photo.id);
    await removeSentPhoto(path);
    return { ok: true };
  }

  await setStampPicture(userId, op.stampKey, path);

  return { ok: true, imageUrl: path };
};

/**
 * Only send as the account the queue belongs to. Someone else may sign in on
 * this phone while it is being sent, and a refusal then is about them, so the
 * action goes back to waiting for its owner.
 */
const asOwner =
  <Op extends QueuedOp>(userId: string, send: (op: Op) => Promise<ExecResult>) =>
  async (op: Op): Promise<ExecResult> => {
    if (!(await isSignedIn(userId))) return NO_SCOPE;
    const result = await send(op);
    return result.ok || (await isSignedIn(userId)) ? result : NO_SCOPE;
  };

const executorsFor = (userId: string): Executors => ({
  photo: asOwner(userId, (op) => sendQueuedPhoto(userId, op)),

  stamp: asOwner(userId, async (op) => {
    if (!isSupabaseAvailable() || !supabase) return NO_SCOPE;
    // The server settles it with the other phone's: the earliest time and the
    // first photo stay, and a reset made since wins.
    return settleCollect(await supabase.rpc("collect_stamp", {
      p_stamp_key: op.stampKey,
      p_collected_at: op.checkedAt,
      p_latitude: op.place?.latitude ?? null,
      p_longitude: op.place?.longitude ?? null,
      p_image_url: storagePathFromValue(op.imageUrl) ?? op.imageUrl ?? null, // object path, not a signed URL
      p_next_key: op.nextKey ?? null,
    }));
  }),

  drop: asOwner(userId, async (op) => {
    if (!isSupabaseAvailable() || !supabase) return NO_SCOPE;
    const { data, error, status } = await supabase.rpc("claim_drop", { p_source: op.source });
    if (error) return failure(error, status);
    // An item back means it's in the bag, now or already. Nothing back is a no.
    return data ? { ok: true } : failure({ message: "no drop at this stop" }, 400);
  }),

  reward: asOwner(userId, async (op) => {
    if (!isSupabaseAvailable() || !supabase) return NO_SCOPE;
    const { error, status } = await supabase.rpc("award_coins", { p_reason: op.reason });
    return error ? failure(error, status) : { ok: true };
  }),
});

/**
 * Bank a coin reward now if possible. Resolves the coins paid, or null when
 * the connection failed and the reward was queued to bank later.
 */
export const awardCoinsOrQueue = async (userId: string, reason: string): Promise<number | null> => {
  if (!isSupabaseAvailable() || !supabase) return 0;
  try {
    const { data, error, status } = await supabase.rpc("award_coins", { p_reason: reason });
    if (!error) return typeof data === "number" ? data : 0;
    if (status && status !== 408 && status !== 429 && status < 500) return 0; // refused: as before
  } catch {
    // no answer: fall through and queue
  }
  queueOp(userId, { id: opId("reward", reason), kind: "reward", reason, at: Date.now(), attempts: 0 });
  return null;
};

// -------------------------------------------------------------- drops

const offersKey = (userId: string) => `ysd-drop-offers:${userId}`;

/**
 * Ask what each stop ahead holds, and keep it on this phone for when the
 * signal goes. Best effort: with signal, the claim itself gives the answer.
 */
export const refreshDropOffers = async (userId: string): Promise<void> => {
  if (!isSupabaseAvailable() || !supabase) return;
  try {
    const { data, error } = await supabase.rpc("my_drop_offers");
    if (!error) localStorage.setItem(offersKey(userId), JSON.stringify(parseOffers(data)));
  } catch {
    // keep the list from last time
  }
};

const savedOffer = (userId: string, source: string): DropOffer | null => {
  try {
    return parseOffers(localStorage.getItem(offersKey(userId))).find((o) => o.source === source) ?? null;
  } catch {
    return null;
  }
};

/** Collect a stop's drop now if possible; queue it when the connection fails. */
export const claimDropOrQueue = async (userId: string, source: string): Promise<ClaimOutcome> => {
  if (!isSupabaseAvailable() || !supabase) return { status: "refused" };
  const reply = await Promise.resolve(supabase.rpc("claim_drop", { p_source: source })).catch(() => null);
  const outcome = settleClaim(reply, savedOffer(userId, source));
  if (outcome.status === "waiting") {
    // The item is only kept to show it again. The server banks its own roll.
    const { slug = "", rarity = "" } = outcome.offer ?? {};
    queueOp(userId, { id: opId("drop", source), kind: "drop", source, slug, rarity, at: Date.now(), attempts: 0 });
  }
  return outcome;
};

// ---------------------------------------------------------------- flush

/**
 * Photos are sent apart from everything else: one that is stuck going up on a
 * weak signal must not hold back the small things (stamps, drops, coins).
 */
type Lane = "photos" | "rest";
const laneOf = (op: QueuedOp): Lane => (op.kind === "photo" ? "photos" : "rest");

const stillWaiting = (queue: QueueState, lane: Lane): number =>
  queue.ops.filter((op) => laneOf(op) === lane && !(op.kind === "photo" && op.problem)).length;

const inFlight = new Map<string, Promise<FlushOutcome>>();
type FlushOutcome = { synced: number; pending: number };

const flushLane = async (userId: string, lane: Lane): Promise<FlushOutcome> => {
  const key = `${lane}:${userId}`;
  while (inFlight.has(key)) await inFlight.get(key)!.catch(() => undefined);

  const run = async (): Promise<FlushOutcome> => {
    // Read before the queue, so nothing queued during the wait is written over.
    const waiting = lane === "photos" ? (await photoStorage.waitingPhotos(userId)).filter((photo) => !sentPhotos.has(photo.id)) : [];
    const saved = loadQueue(userId);
    const queue = queueWaitingPhotos(saved, waiting);
    const sent: QueueState = { ops: queue.ops.filter((op) => laneOf(op) === lane) };
    if (sent.ops.length === 0) return { synced: 0, pending: 0 };
    if (queue !== saved) saveQueue(userId, queue);
    flushing++;
    window.dispatchEvent(new Event(CHANGED_EVENT));
    try {
      const result = await flushQueue(sent, executorsFor(userId), Date.now());
      if (result.gaveUp.length > 0) {
        failedCount += result.gaveUp.length;
        console.error("Weak signal mode: the server refused these, so they were dropped:", result.gaveUp);
      }
      sentCount += result.synced;
      const next = reconcileAfterFlush(sent, result.queue, loadQueue(userId));
      flushing--;
      saveQueue(userId, next);
      return { synced: result.synced, pending: stillWaiting(next, lane) };
    } catch (error) {
      console.error("Weak signal mode: flush failed:", error);
      flushing--;
      window.dispatchEvent(new Event(CHANGED_EVENT));
      return { synced: 0, pending: stillWaiting(loadQueue(userId), lane) };
    }
  };

  const running = run();
  inFlight.set(key, running);
  try {
    return await running;
  } finally {
    inFlight.delete(key);
  }
};

/**
 * Send the stamps, drops and coins that are waiting. One flush at a time: a
 * call made while one is running waits for it, then sends whatever is still
 * due. Resolves how many went through and how many are still waiting.
 */
export const flushOfflineQueue = (userId: string): Promise<FlushOutcome> => flushLane(userId, "rest");

/** The same for photos. This can take minutes on a weak signal. */
export const flushWaitingPhotos = (userId: string): Promise<FlushOutcome> => flushLane(userId, "photos");
