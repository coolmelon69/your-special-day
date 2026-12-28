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
import { currentScope, applyScope, scopeColumns, scopeConflict } from "./supabaseSync";
import * as photoStorage from "./photoStorage";
import { uploadPhotoToStorage } from "./photoUpload";
import {
  emptyQueue,
  enqueue,
  parseQueue,
  serializeQueue,
  flushQueue,
  reconcileAfterFlush,
  removeStamps,
  resolveStampConflict,
  syncStatus,
  type Executors,
  type ExecResult,
  type FailureInfo,
  type QueuedOp,
  type QueueState,
  type RemoteStampRow,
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

export const opId = (kind: string, key: string): string => `${kind}:${key}:${Date.now()}`;

// ------------------------------------------------------------- status

let flushing = false;
let failedCount = 0;

export interface OfflineStatus {
  label: SyncLabel;
  pending: number;
}

export const currentStatus = (userId: string | null): OfflineStatus => {
  if (!userId) return { label: "all-synced", pending: 0 };
  const online = typeof navigator === "undefined" ? true : navigator.onLine;
  return syncStatus(loadQueue(userId), { online, flushing, failed: failedCount });
};

export const clearFailed = (): void => {
  failedCount = 0;
  window.dispatchEvent(new Event(CHANGED_EVENT));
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

const executors: Executors = {
  photo: async (op) => {
    if (!isSupabaseAvailable() || !supabase) return NO_SCOPE;
    const photo = await photoStorage.getPhoto(op.photoId);
    if (!photo) return { ok: true }; // deleted on this phone since: nothing to send

    const scope = await currentScope();
    if (!scope) return NO_SCOPE;

    let storageUrl = photo.storageUrl;
    if (!storageUrl) {
      // Same upload (and any checks it does) as a photo saved with signal.
      // It reports failure only as null, so that counts as "try again later".
      storageUrl = (await uploadPhotoToStorage(photo.src, op.stampKey, photo.id)) ?? undefined;
      if (!storageUrl) return { ok: false, error: { message: "photo upload failed" } };
      await photoStorage.upsertPhoto({ ...photo, storageUrl });
    }

    const { error, status } = await supabase.from("checkpoint_photos").upsert(
      [
        {
          ...scopeColumns(scope),
          photo_id: photo.id,
          checkpoint_id: photo.checkpointId,
          storage_url: storageUrl,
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

    // First photo of a stamp that's already on the server: give it the image,
    // never replacing one that's there.
    await applyScope(
      supabase.from("stamps_progress").update({ image_url: storageUrl }).eq("stamp_key", op.stampKey),
      scope
    ).is("image_url", null);

    return { ok: true, imageUrl: storageUrl };
  },

  stamp: async (op) => {
    if (!isSupabaseAvailable() || !supabase) return NO_SCOPE;
    const scope = await currentScope();
    if (!scope) return NO_SCOPE;

    const read = await applyScope(
      supabase.from("stamps_progress").select("stamp_key,is_past,checked_at,image_url,updated_at").eq("stamp_key", op.stampKey),
      scope
    ).maybeSingle();
    if (read.error) return failure(read.error, read.status);

    const decision = resolveStampConflict(op, (read.data as RemoteStampRow | null) ?? null);
    if (decision.action === "write") {
      const { error, status } = await supabase
        .from("stamps_progress")
        .upsert([{ ...scopeColumns(scope), ...decision.row, updated_at: new Date().toISOString() }], {
          onConflict: scopeConflict(scope, "stamp_key"),
        });
      if (error) return failure(error, status);
    }

    // Light up the next stop for the other phone, without ever touching
    // whether it is collected. Best effort.
    if (op.nextKey) {
      const next = await applyScope(
        supabase.from("stamps_progress").select("is_past").eq("stamp_key", op.nextKey),
        scope
      ).maybeSingle();
      if (!next.error && !next.data) {
        await supabase.from("stamps_progress").upsert(
          [{ ...scopeColumns(scope), stamp_key: op.nextKey, is_past: false, is_active: true, updated_at: new Date().toISOString() }],
          { onConflict: scopeConflict(scope, "stamp_key"), ignoreDuplicates: true }
        );
      } else if (!next.error && next.data && !(next.data as { is_past: boolean }).is_past) {
        await applyScope(
          supabase.from("stamps_progress").update({ is_active: true }).eq("stamp_key", op.nextKey),
          scope
        ).eq("is_past", false);
      }
    }
    return { ok: true };
  },

  drop: async (op) => {
    if (!isSupabaseAvailable() || !supabase) return NO_SCOPE;
    const { data, error, status } = await supabase.rpc("claim_drop", { p_source: op.source });
    if (error) return failure(error, status);
    // An item back means it's in the bag, now or already. Nothing back is a no.
    return data ? { ok: true } : failure({ message: "no drop at this stop" }, 400);
  },

  reward: async (op) => {
    if (!isSupabaseAvailable() || !supabase) return NO_SCOPE;
    const { error, status } = await supabase.rpc("award_coins", { p_reason: op.reason });
    return error ? failure(error, status) : { ok: true };
  },
};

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
 * Send what's waiting. One flush at a time: a call made while one is running
 * waits for it, then sends whatever is still due. Resolves how many ops went
 * through and how many are still waiting.
 */
let inFlight: Promise<{ synced: number; pending: number }> | null = null;

export const flushOfflineQueue = async (userId: string): Promise<{ synced: number; pending: number }> => {
  while (inFlight) await inFlight.catch(() => undefined);
  const sent = loadQueue(userId);
  if (sent.ops.length === 0) return { synced: 0, pending: 0 };

  const run = async () => {
    flushing = true;
    window.dispatchEvent(new Event(CHANGED_EVENT));
    try {
      const result = await flushQueue(sent, executors, Date.now());
      if (result.gaveUp.length > 0) {
        failedCount += result.gaveUp.length;
        console.error("Weak signal mode: the server refused these, so they were dropped:", result.gaveUp);
      }
      const next = reconcileAfterFlush(sent, result.queue, loadQueue(userId));
      flushing = false;
      saveQueue(userId, next);
      return { synced: result.synced, pending: next.ops.length };
    } catch (error) {
      console.error("Weak signal mode: flush failed:", error);
      flushing = false;
      window.dispatchEvent(new Event(CHANGED_EVENT));
      return { synced: 0, pending: loadQueue(userId).ops.length };
    }
  };

  inFlight = run();
  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
};
