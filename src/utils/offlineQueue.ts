/**
 * Weak signal mode: the rules for the phone's queue of actions that still
 * have to reach Supabase. See docs/weak-signal-mode.md.
 *
 * Client-free on purpose (no Supabase, no Vite, no window), so the rules run
 * under plain `node src/utils/offlineQueue.check.ts`. The browser side, which
 * saves the queue and talks to Supabase, lives in offlineSync.ts.
 */

interface OpBase {
  id: string;
  /** When the action happened on this phone (ms). */
  at: number;
  /** Failed send attempts so far. */
  attempts: number;
  /** When the last failed attempt was made (ms). */
  lastTriedAt?: number;
}

export type Place = { latitude: number; longitude: number };

export interface StampOp extends OpBase {
  kind: "stamp";
  /** Final stamp key, live plan already baked in. */
  stampKey: string;
  checkedAt: string;
  imageUrl?: string | null;
  /** The stop that lit up as "up next" when this one was collected. */
  nextKey?: string;
  /** Where the phone was, for the server to check. Missing when the stop has no set place. */
  place?: Place;
}

export interface PhotoOp extends OpBase {
  kind: "photo";
  photoId: string;
  checkpointId: string;
  /** Plan-aware stamp key, matching a queued StampOp's key. */
  stampKey: string;
  /**
   * Why this photo isn't being sent. It stays listed until the person has seen
   * it: "refused" is still on the phone and can be tried again, "missing" isn't.
   */
  problem?: "refused" | "missing";
}

export interface DropOp extends OpBase {
  kind: "drop";
  source: string;
  slug: string;
  rarity: string;
}

export interface RewardOp extends OpBase {
  kind: "reward";
  reason: string;
}

export type QueuedOp = StampOp | PhotoOp | DropOp | RewardOp;
export type OpKind = QueuedOp["kind"];

export interface QueueState {
  ops: QueuedOp[];
}

export interface FailureInfo {
  status?: number;
  message?: string;
}

export type FailureKind = "retry" | "wait-for-sign-in" | "give-up";

export type ExecResult = { ok: true; imageUrl?: string } | { ok: false; error: FailureInfo };

export interface Executors {
  photo: (op: PhotoOp) => Promise<ExecResult>;
  stamp: (op: StampOp) => Promise<ExecResult>;
  drop: (op: DropOp) => Promise<ExecResult>;
  reward: (op: RewardOp) => Promise<ExecResult>;
}

export interface FlushResult {
  queue: QueueState;
  synced: number;
  gaveUp: QueuedOp[];
}

export type SyncLabel = "all-synced" | "saved-on-phone" | "syncing" | "needs-attention";

export const emptyQueue = (): QueueState => ({ ops: [] });

const sameTarget = (a: QueuedOp, b: QueuedOp): boolean => {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case "stamp":
      return a.stampKey === (b as StampOp).stampKey;
    case "photo":
      return a.photoId === (b as PhotoOp).photoId;
    case "drop":
      return a.source === (b as DropOp).source;
    case "reward":
      return a.reason === (b as RewardOp).reason;
  }
};

const earlierIso = (a: string, b: string): string => (Date.parse(a) <= Date.parse(b) ? a : b);

const mergeStamp = (existing: StampOp, incoming: StampOp): StampOp => {
  const merged: StampOp = {
    ...existing,
    checkedAt: earlierIso(existing.checkedAt, incoming.checkedAt),
    at: Math.min(existing.at, incoming.at),
  };
  const imageUrl = incoming.imageUrl ?? existing.imageUrl;
  if (imageUrl) merged.imageUrl = imageUrl;
  const nextKey = incoming.nextKey ?? existing.nextKey;
  if (nextKey) merged.nextKey = nextKey;
  const place = existing.place ?? incoming.place;
  if (place) merged.place = place;
  return merged;
};

/** Add an action. Never mutates the queue it is given. */
export const enqueue = (queue: QueueState, op: QueuedOp): QueueState => {
  const index = queue.ops.findIndex((existing) => sameTarget(existing, op));
  if (index === -1) return { ops: [...queue.ops, op] };
  const existing = queue.ops[index];
  // Photos, drops (never re-rolled) and coin reasons: the first one stays.
  if (existing.kind !== "stamp") return queue;
  const ops = [...queue.ops];
  ops[index] = mergeStamp(existing, op as StampOp);
  return { ops };
};

/** Take stamps out of the queue, e.g. when those stops are reset. */
export const removeStamps = (queue: QueueState, stampKeys: string[]): QueueState => {
  const keys = new Set(stampKeys);
  return { ops: queue.ops.filter((op) => !(op.kind === "stamp" && keys.has(op.stampKey))) };
};

/** Take photos out of the queue, e.g. when they are deleted. No ids: all of them. */
export const removePhotos = (queue: QueueState, photoIds?: string[]): QueueState => ({
  ops: queue.ops.filter((op) => op.kind !== "photo" || (photoIds && !photoIds.includes(op.photoId))),
});

/**
 * Make sure every photo waiting on the phone is in the queue. The photo store
 * is what counts: the queue can miss one if the page closed between the two
 * saves, or the phone had no room for the list.
 */
export const queueWaitingPhotos = (
  queue: QueueState,
  waiting: Array<{ id: string; checkpointId: string; timestamp: number }>
): QueueState =>
  waiting.reduce(
    (q, photo) =>
      enqueue(q, {
        id: `photo:${photo.id}`,
        kind: "photo",
        photoId: photo.id,
        checkpointId: photo.checkpointId,
        stampKey: photo.checkpointId,
        at: photo.timestamp,
        attempts: 0,
      }),
    queue
  );

/** Photos that couldn't be sent, by reason. */
export const photoProblems = (queue: QueueState): { refused: number; missing: number } => {
  const count = (problem: PhotoOp["problem"]) => queue.ops.filter((op) => op.kind === "photo" && op.problem === problem).length;
  return { refused: count("refused"), missing: count("missing") };
};

/** They've seen the message: try the refused photos again, and let go of the missing ones. */
export const retryPhotos = (queue: QueueState): QueueState => ({
  ops: queue.ops.flatMap((op): QueuedOp[] => {
    if (op.kind !== "photo" || !op.problem) return [op];
    if (op.problem === "missing") return [];
    const { problem: _seen, lastTriedAt: _tried, ...again } = op;
    return [{ ...again, attempts: 0 }];
  }),
});

export const serializeQueue = (queue: QueueState): string => JSON.stringify(queue);

const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const validOp = (raw: unknown): raw is QueuedOp => {
  if (!raw || typeof raw !== "object") return false;
  const op = raw as Record<string, unknown>;
  if (!isStr(op.id) || !isNum(op.at) || !isNum(op.attempts)) return false;
  switch (op.kind) {
    case "stamp":
      return isStr(op.stampKey) && isStr(op.checkedAt);
    case "photo":
      return isStr(op.photoId) && isStr(op.checkpointId) && isStr(op.stampKey);
    case "drop":
      return isStr(op.source) && isStr(op.slug) && isStr(op.rarity);
    case "reward":
      return isStr(op.reason);
    default:
      return false;
  }
};

/** Read a saved queue. Missing or broken data is an empty queue, never a throw. */
export const parseQueue = (raw: string | null | undefined): QueueState => {
  if (!raw) return emptyQueue();
  try {
    const parsed = JSON.parse(raw) as { ops?: unknown };
    if (!parsed || !Array.isArray(parsed.ops)) return emptyQueue();
    return { ops: parsed.ops.filter(validOp) };
  } catch {
    return emptyQueue();
  }
};

const KIND_ORDER: Record<OpKind, number> = { photo: 0, stamp: 1, drop: 2, reward: 3 };

/** Photos first (for the Storage URL), then stamps, drops, coins; oldest first within a kind. */
export const flushOrder = (queue: QueueState): QueuedOp[] =>
  [...queue.ops].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.at - b.at);

/** Lay queued stamps over a list (e.g. a fresh cloud load) so they still show as collected. */
export const applyPendingStamps = <
  T extends { time: string; title: string; isPast: boolean; isActive?: boolean; checkedAt?: string | null; imageUrl?: string | null },
>(
  items: T[],
  queue: QueueState,
  keyOf: (item: T) => string
): T[] => {
  const pending = new Map<string, StampOp>();
  for (const op of queue.ops) if (op.kind === "stamp") pending.set(op.stampKey, op);
  if (pending.size === 0) return items;
  return items.map((item) => {
    const op = pending.get(keyOf(item));
    if (!op) return item;
    const next: T = { ...item, isPast: true, isActive: false };
    if (!item.checkedAt) next.checkedAt = op.checkedAt;
    if (!item.imageUrl && op.imageUrl) next.imageUrl = op.imageUrl;
    return next;
  });
};

export const pendingPhotoIds = (queue: QueueState): Set<string> =>
  new Set(queue.ops.flatMap((op) => (op.kind === "photo" ? [op.photoId] : [])));

/** Cloud photos, plus local ones still waiting to upload. The cloud copy wins. */
export const keepUnsyncedPhotos = <P extends { id: string; storageUrl?: string }>(local: P[], cloud: P[], pendingIds: Set<string>): P[] => {
  const cloudIds = new Set(cloud.map((p) => p.id));
  return [...cloud, ...local.filter((p) => pendingIds.has(p.id) && !cloudIds.has(p.id))];
};

/**
 * No status means the request never got an answer (no signal, timeout), so
 * it is retried. 401 waits for sign-in. Other 4xx are refusals: retrying
 * would only fail again.
 */
export const classifyFailure = (error: FailureInfo): FailureKind => {
  const status = error.status;
  if (status === 401) return "wait-for-sign-in";
  if (status === undefined || status === 0) return "retry";
  if (status === 408 || status === 429 || status >= 500) return "retry";
  if (status >= 400) return "give-up";
  return "retry";
};

/**
 * What `collect_stamp` answered. "reset" means the owner reset the stop after
 * this phone collected it: the reset wins, and there is nothing left to send.
 * A database that doesn't have the function yet keeps the stamp waiting.
 */
export const settleCollect = (reply: {
  data: unknown;
  error: { message?: string; code?: string } | null;
  status?: number;
}): ExecResult => {
  if (reply.error) {
    const message = reply.error.message ?? "unknown error";
    const status = reply.error.code === "PGRST202" ? undefined : reply.status;
    return { ok: false, error: status ? { status, message } : { message } };
  }
  if (reply.data === "collected" || reply.data === "reset") return { ok: true };
  return { ok: false, error: { status: 400, message: `stamp refused: ${String(reply.data)}` } };
};

/** A queued photo whose picture is no longer on the phone. */
export const PHOTO_MISSING: ExecResult = { ok: false, error: { status: 410, message: "the picture is no longer on this phone" } };

export const nextRetryDelay = (attempts: number): number => Math.min(2000 * 2 ** Math.max(0, attempts), 60000);

export const syncStatus = (
  queue: QueueState,
  state: { online: boolean; flushing: boolean; failed: number }
): { label: SyncLabel; pending: number } => {
  const { refused, missing } = photoProblems(queue);
  const pending = queue.ops.length - refused - missing;
  if (state.failed + refused + missing > 0) return { label: "needs-attention", pending };
  if (pending === 0) return { label: "all-synced", pending };
  if (state.flushing && state.online) return { label: "syncing", pending };
  return { label: "saved-on-phone", pending };
};

const isWaiting = (op: QueuedOp, now: number): boolean =>
  op.attempts > 0 && op.lastTriedAt !== undefined && now - op.lastTriedAt < nextRetryDelay(op.attempts - 1);

const run = async (op: QueuedOp, executors: Executors): Promise<ExecResult> => {
  try {
    switch (op.kind) {
      case "photo":
        return await executors.photo(op);
      case "stamp":
        return await executors.stamp(op);
      case "drop":
        return await executors.drop(op);
      case "reward":
        return await executors.reward(op);
    }
  } catch (error) {
    return { ok: false, error: { message: error instanceof Error ? error.message : String(error) } };
  }
};

/**
 * Send what's waiting, in order. Stops at the first sign of a lost
 * connection (the rest stays queued); drops and reports an op the server
 * refuses. Returns the queue that is left.
 */
export const flushQueue = async (queue: QueueState, executors: Executors, now: number): Promise<FlushResult> => {
  const current = new Map(queue.ops.map((op) => [op.id, op] as const));
  const gaveUp: QueuedOp[] = [];
  let synced = 0;

  for (const planned of flushOrder(queue)) {
    const op = current.get(planned.id);
    if (!op || isWaiting(op, now) || (op.kind === "photo" && op.problem)) continue;

    const result = await run(op, executors);
    if (result.ok) {
      current.delete(op.id);
      synced++;
      if (op.kind === "photo" && result.imageUrl) {
        for (const [id, other] of current) {
          if (other.kind === "stamp" && other.stampKey === op.stampKey && !other.imageUrl) {
            current.set(id, { ...other, imageUrl: result.imageUrl });
          }
        }
      }
      continue;
    }

    const { error } = result as Extract<ExecResult, { ok: false }>;
    const kind = classifyFailure(error);
    if (kind === "give-up" && op.kind === "photo") {
      // Nobody can take this photo again, so it never just goes.
      current.set(op.id, { ...op, problem: error.status === 410 ? "missing" : "refused" });
      continue;
    }
    if (kind === "give-up") {
      current.delete(op.id);
      gaveUp.push(op);
      continue;
    }
    current.set(op.id, { ...op, attempts: op.attempts + 1, lastTriedAt: now });
    break;
  }

  return { queue: { ops: queue.ops.filter((op) => current.has(op.id)).map((op) => current.get(op.id)!) }, synced, gaveUp };
};

/**
 * Fold a flush's outcome into the queue as it is now, since actions can be
 * queued (or merged) while a flush is running.
 */
export const reconcileAfterFlush = (sent: QueueState, result: QueueState, latest: QueueState): QueueState => {
  const sentById = new Map(sent.ops.map((op) => [op.id, JSON.stringify(op)] as const));
  const resultById = new Map(result.ops.map((op) => [op.id, op] as const));
  const ops: QueuedOp[] = [];
  for (const op of latest.ops) {
    const sentVersion = sentById.get(op.id);
    if (sentVersion === undefined || sentVersion !== JSON.stringify(op)) {
      ops.push(op); // new, or changed during the flush: keep as it is now
    } else if (resultById.has(op.id)) {
      ops.push(resultById.get(op.id)!); // still waiting, with its new retry count
    }
    // else: sent and done (or given up)
  }
  return { ops };
};
