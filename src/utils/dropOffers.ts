/**
 * What a stop drops is decided by the server (sql/server-drops/). The phone
 * says which stop and shows the answer.
 *
 * So that a stop collected with no signal can still show its item, the phone
 * asks ahead what each stop holds and keeps the list: those are the offers.
 * Banking later goes by the stop alone, so changing the list changes nothing.
 *
 * Client-free, so serverDrops.check.ts can run it under plain node. The calls
 * themselves are in offlineSync.ts.
 */
import { classifyFailure } from "./offlineQueue.ts";
import type { Drop, Rarity } from "./pokeItems.ts";

export type DropOffer = { source: string; slug: string; rarity: Rarity };

export type ClaimOutcome =
  /** Banked, now or earlier. */
  | { status: "won"; drop: Drop }
  /** No answer yet: it goes in the queue. The offer is what to show, if there is one. */
  | { status: "waiting"; offer: DropOffer | null }
  /** The server said no: not a stop on this journey, or too many in a day. */
  | { status: "refused" };

/** What the reveal says when there is no item to show. */
export const NO_ITEM_NOTE = "There's no item at this stop.";
export const ITEM_LATER_NOTE = "Your item will be in your bag once the signal is back.";

const isRarity = (value: unknown): value is Rarity => value === "common" || value === "rare";

/** Offers from the server, or from this phone's storage. Anything odd is left out. */
export const parseOffers = (raw: unknown): DropOffer[] => {
  let list = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.filter(
    (o): o is DropOffer => !!o && typeof o.source === "string" && typeof o.slug === "string" && isRarity(o.rarity),
  );
};

type ClaimReply = { data: unknown; error: { message?: string } | null; status?: number };

/** Read the server's reply to a claim. A null reply means there was none. */
export const settleClaim = (reply: ClaimReply | null, offer: DropOffer | null): ClaimOutcome => {
  if (!reply) return { status: "waiting", offer };
  if (reply.error) {
    const kind = classifyFailure({ status: reply.status, message: reply.error.message });
    return kind === "give-up" ? { status: "refused" } : { status: "waiting", offer };
  }
  const won = reply.data as Partial<Drop> | null;
  if (!won || typeof won.slug !== "string" || !isRarity(won.rarity) || typeof won.coins !== "number") {
    return { status: "refused" };
  }
  return { status: "won", drop: { slug: won.slug, rarity: won.rarity, coins: won.coins } };
};
