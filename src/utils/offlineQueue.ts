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

export interface StampOp extends OpBase {
  kind: "stamp";
  /** Final stamp key, live plan already baked in. */
  stampKey: string;
  checkedAt: string;
  imageUrl?: string | null;
  /** The stop that lit up as "up next" when this one was collected. */
  nextKey?: string;
}

export interface PhotoOp extends OpBase {
  kind: "photo";
  photoId: string;
  checkpointId: string;
  /** Plan-aware stamp key, matching a queued StampOp's key. */
  stampKey: string;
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

export interface RemoteStampRow {
  stamp_key: string;
  is_past: boolean;
  checked_at: string | null;
  image_url: string | null;
  updated_at: string;
}

export interface StampWriteRow {
  stamp_key: string;
  is_past: true;
  is_active: false;
  checked_at: string;
  image_url: string | null;
}

export type ConflictResult = { action: "write"; row: StampWriteRow } | { action: "skip" };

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
 * Decide what a queued collect does to the server's row for that stamp.
 * A reset made after this phone collected wins; otherwise collected wins,
 * with the earliest time and any image already on the server kept.
 */
export const resolveStampConflict = (op: StampOp, remote: RemoteStampRow | null): ConflictResult => {
  if (!remote) {
    return {
      action: "write",
      row: { stamp_key: op.stampKey, is_past: true, is_active: false, checked_at: op.checkedAt, image_url: op.imageUrl ?? null },
    };
  }
  if (!remote.is_past) {
    if (Date.parse(remote.updated_at) > op.at) return { action: "skip" };
    return {
      action: "write",
      row: {
        stamp_key: op.stampKey,
        is_past: true,
        is_active: false,
        checked_at: op.checkedAt,
        image_url: remote.image_url ?? op.imageUrl ?? null,
      },
    };
  }
  const checkedAt = remote.checked_at ? earlierIso(remote.checked_at, op.checkedAt) : op.checkedAt;
  const imageUrl = remote.image_url ?? op.imageUrl ?? null;
  if (checkedAt === remote.checked_at && imageUrl === remote.image_url) return { action: "skip" };
  return {
    action: "write",
    row: { stamp_key: op.stampKey, is_past: true, is_active: false, checked_at: checkedAt, image_url: imageUrl },
  };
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

export const nextRetryDelay = (attempts: number): number => Math.min(2000 * 2 ** Math.max(0, attempts), 60000);

export const syncStatus = (
  queue: QueueState,
  state: { online: boolean; flushing: boolean; failed: number }
): { label: SyncLabel; pending: number } => {
  const pending = queue.ops.length;
  if (state.failed > 0) return { label: "needs-attention", pending };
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
    if (!op || isWaiting(op, now)) continue;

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

    const kind = classifyFailure((result as Extract<ExecResult, { ok: false }>).error);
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
