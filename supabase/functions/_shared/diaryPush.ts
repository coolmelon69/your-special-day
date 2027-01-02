/**
 * The rules behind "your partner wrote in the diary" pushes.
 *
 * Plain TypeScript with no imports, so the same file runs in the Supabase Edge
 * Function (Deno) and in `node src/utils/diaryPush.check.ts`. Everything that
 * talks to the database or the push service is handed in as `NotifyDeps`.
 *
 * Built so other kinds (a reaction, say) can be added to `NotifyKind` later;
 * only "diary_entry" is accepted today.
 */

export type NotifyKind = "diary_entry";
export const NOTIFY_KINDS: readonly NotifyKind[] = ["diary_entry"];

/** An entry older than this never triggers a push, so old ids can't be replayed. */
export const DIARY_PUSH_WINDOW_MS = 15 * 60 * 1000;

const NAME_MAX = 40;

export interface CoupleRow {
  id: string;
  owner_id: string;
  partner_id: string | null;
}

export interface DiaryEntryRow {
  id: string;
  user_id: string;
  couple_id: string | null;
  created_at: string;
}

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface NotifyRequest {
  kind: NotifyKind;
  id: string;
}

export type NotifyResult =
  | { status: "sent"; sent: number; removed: number }
  | { status: "already-sent" }
  | { status: "skipped"; reason: string }
  | { status: "bad-request"; reason: string };

export interface NotifyDeps {
  now: () => number;
  loadEntry: (id: string) => Promise<DiaryEntryRow | null>;
  /** Whether a gift was sent with this page. Left out, nothing is said about one. */
  hasGift?: (entryId: string) => Promise<boolean>;
  /** True only the first time a (kind, id) is claimed. */
  claimEvent: (kind: NotifyKind, refId: string) => Promise<boolean>;
  loadCouple: (id: string) => Promise<CoupleRow | null>;
  loadDisplayName: (userId: string) => Promise<string | null>;
  loadSubscriptions: (userId: string) => Promise<PushSubscriptionRow[]>;
  sendPush: (sub: PushSubscriptionRow, payload: string) => Promise<{ status: number }>;
  deleteSubscription: (id: string) => Promise<void>;
}

/** The other member of the couple, or null if there isn't one. */
export const partnerOf = (couple: CoupleRow | null, userId: string): string | null => {
  if (!couple || !couple.partner_id) return null;
  if (couple.owner_id === userId) return couple.partner_id;
  if (couple.partner_id === userId) return couple.owner_id;
  return null;
};

/** Only the author, only a couple entry, only a fresh one. */
export const shouldNotify = (entry: DiaryEntryRow | null, callerId: string, now: number): boolean => {
  if (!entry || entry.user_id !== callerId || !entry.couple_id) return false;
  const created = Date.parse(entry.created_at);
  if (Number.isNaN(created)) return false;
  return now - created <= DIARY_PUSH_WINDOW_MS;
};

/** Says who wrote, never what, and that a gift came, never which. The lock screen is not private. */
export const buildDiaryPushPayload = (authorName: string | null | undefined, withGift = false): PushPayload => {
  const trimmed = (authorName ?? "").trim();
  const name = trimmed ? trimmed.slice(0, NAME_MAX) : "your partner";
  return { title: "New diary entry", body: `From ${name}${withGift ? ", with a gift" : ""}`, url: "/diary", tag: "diary-entry" };
};

/** 404 / 410: the phone unsubscribed or the address expired. Anything else may recover. */
export const isGoneStatus = (status: number): boolean => status === 404 || status === 410;

const isRequest = (body: unknown): body is NotifyRequest => {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  return (
    typeof b.kind === "string" &&
    (NOTIFY_KINDS as readonly string[]).includes(b.kind) &&
    typeof b.id === "string" &&
    b.id.length > 0 &&
    b.id.length <= 64
  );
};

export const handleNotify = async (
  deps: NotifyDeps,
  callerId: string,
  body: unknown,
): Promise<NotifyResult> => {
  if (!isRequest(body)) return { status: "bad-request", reason: "unknown kind or missing id" };

  const entry = await deps.loadEntry(body.id);
  // Checked before claiming, so a refused call doesn't use up the entry's one push.
  if (!shouldNotify(entry, callerId, deps.now())) return { status: "skipped", reason: "not notifiable" };

  const couple = await deps.loadCouple(entry!.couple_id!);
  const partnerId = partnerOf(couple, callerId);
  if (!partnerId) return { status: "skipped", reason: "no partner" };

  if (!(await deps.claimEvent(body.kind, body.id))) return { status: "already-sent" };

  const [name, subs, withGift] = await Promise.all([
    deps.loadDisplayName(callerId),
    deps.loadSubscriptions(partnerId),
    // A gift that can't be looked up must not cost them the notification.
    deps.hasGift ? deps.hasGift(body.id).catch(() => false) : false,
  ]);
  const payload = JSON.stringify(buildDiaryPushPayload(name, withGift));

  let sent = 0;
  let removed = 0;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        const { status } = await deps.sendPush(sub, payload);
        if (status >= 200 && status < 300) {
          sent++;
        } else if (isGoneStatus(status)) {
          await deps.deleteSubscription(sub.id);
          removed++;
        }
      } catch {
        // One phone failing must not stop the others.
      }
    }),
  );
  return { status: "sent", sent, removed };
};
