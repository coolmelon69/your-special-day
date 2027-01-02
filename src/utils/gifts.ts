/**
 * The gifts one partner can send the other with a diary page: what there is,
 * what it costs, and the rules the screens share. No React and no Supabase, so
 * gifts.check.ts runs the real thing under plain `node`.
 *
 * They are keepsakes, apart from the shop's items: nothing to use up, no promise
 * attached, never in the bag. The pictures are all in giftArt.ts.
 *
 * The prices here are what people are shown. `send_gift_page` charges its own
 * copy (sql/diary-gifts/) and refuses when the two differ, so change both.
 */
export type GiftKey = "daisy" | "balloon" | "rose" | "cake" | "chocolates" | "bear" | "bouquet" | "globe";

export interface GiftKind {
  key: GiftKey;
  name: string;
  /** As a whole thing: "A box of chocolates". */
  one: string;
  price: number;
}

/** Cheapest first, which is the order they're shown in. */
export const GIFTS: readonly GiftKind[] = [
  { key: "daisy", name: "Daisy", one: "A daisy", price: 4 },
  { key: "balloon", name: "Heart balloon", one: "A heart balloon", price: 6 },
  { key: "rose", name: "Rose", one: "A rose", price: 8 },
  { key: "cake", name: "Slice of cake", one: "A slice of cake", price: 12 },
  { key: "chocolates", name: "Box of chocolates", one: "A box of chocolates", price: 15 },
  { key: "bear", name: "Teddy bear", one: "A teddy bear", price: 25 },
  { key: "bouquet", name: "Bouquet", one: "A bouquet", price: 30 },
  { key: "globe", name: "Snow globe", one: "A snow globe", price: 40 },
];

/** Null for a gift this version doesn't know, such as one added after the page was opened. */
export const giftByKey = (key: string | null | undefined): GiftKind | null => GIFTS.find((g) => g.key === key) ?? null;

/** How many more coins it takes. 0 is enough. */
export const coinsShort = (coins: number, price: number): number => Math.max(0, price - coins);

/** A gift already sent. `gift` and `price` are null while it's wrapped and for
 *  the reader: the database doesn't say what's inside until it's opened. */
export interface DiaryGift {
  id: string;
  /** Null once an opened gift's page has been torn out. */
  entryId: string | null;
  gift: string | null;
  price: number | null;
  sentAt: string;
  openedAt: string | null;
  /** The signed-in person sent it. */
  mine: boolean;
}

/** One row of `my_diary_gifts()`. */
export interface DiaryGiftRow {
  id: string;
  entry_id: string | null;
  gift: string | null;
  price: number | null;
  sent_at: string;
  opened_at: string | null;
  mine: boolean;
}

export const rowToGift = (row: DiaryGiftRow): DiaryGift => ({
  id: row.id,
  entryId: row.entry_id ?? null,
  gift: row.gift ?? null,
  price: row.price ?? null,
  sentAt: row.sent_at,
  openedAt: row.opened_at ?? null,
  mine: row.mine === true,
});

export const giftsByEntry = (gifts: readonly DiaryGift[]): Map<string, DiaryGift> =>
  new Map(gifts.filter((g) => g.entryId).map((g) => [g.entryId as string, g]));

export type ShelfSide = "received" | "given";

export const giftShelf = (gifts: readonly DiaryGift[], side: ShelfSide): DiaryGift[] =>
  gifts.filter((g) => g.mine === (side === "given")).sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt));

/** Why a page with a gift wasn't sent. */
export type GiftRefusal = "short" | "price" | "no_partner" | "failed";

const REFUSALS: Record<GiftRefusal, string> = {
  short: "You don't have enough coins for that gift any more. Pick another one, or send the page without it.",
  price: "That gift's price has changed. Your words are still here, so copy them, then reload the page.",
  no_partner: "There's nobody linked to open a gift right now. You can still save the page without it.",
  failed: "That didn't send. Your words are still here, and trying again never pays twice.",
};
export const giftRefusal = (why: GiftRefusal): string => REFUSALS[why];

/** What the day's first page paid: whatever the balance went up by, once the
 *  gift is counted. 0 when either balance isn't known. */
export const pageCoins = (before: number | null, after: number | null, spent: number): number =>
  before === null || after === null ? 0 : Math.max(0, after + spent - before);
