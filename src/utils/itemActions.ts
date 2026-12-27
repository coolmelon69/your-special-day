/**
 * What each Poké item actually *does* in real life.
 *
 * Every item in the bag is a coupon: PokéAPI supplies the sprite and the
 * in-game flavour text, this file supplies the promise attached to it. The two
 * are shown together — theirs on top, ours underneath — so the joke lands: the
 * action is a translation of the real effect, not a random favour. A 20 HP
 * Potion is a small favour; 100 HP of Moomoo Milk is a whole cooked meal; a
 * catch-rate ball is "you can't say no".
 *
 * Redeeming consumes the coupon (`redeem_item` stamps `redeemedAt`), so the
 * wording is always a single, finishable thing — never a standing rule.
 *
 * `spicy` items are hidden behind the reveal toggle. They're teasing, not
 * explicit, but they're nobody's business on a shared screen.
 */

export interface ItemAction {
  /** The promise. Second person, imperative-ish, one sentence. */
  action: string;
  /** Hidden until the reveal toggle is on. */
  spicy?: boolean;
}

export const ITEM_ACTIONS: Record<string, ItemAction> = {
  // ---- Shop shelf: healing ------------------------------------------------
  // Restore-HP items scale with the number in their flavour text.
  "berry-juice": { action: "I make you a drink from your recipe, in your glass, and bring it to you." },
  "fresh-water": { action: "I bring you water and you drink the whole thing, right now." },
  potion: { action: "A five-minute shoulder rub, with no phone in my other hand." },
  "soda-pop": { action: "Fizzy drink and a snack, delivered, and no comment about the sugar." },
  casteliacone: { action: "I go on an ice cream run, whatever the weather or the time." },
  "sweet-heart": { action: "I hand-feed you chocolate in the passenger seat, and your hands stay down.", spicy: true },
  lemonade: { action: "Dessert run at a stupid hour. I drive, you choose." },
  "moomoo-milk": { action: "I cook you a full meal start to finish. You don't touch the kitchen." },
  "super-potion": { action: "A proper fifteen-minute back massage, not the lazy version." },
  leftovers: { action: "I bring you tea every night for a week. All seven nights, I'm counting." },
  revive: { action: "For a bad day: I do every chore tonight and you do nothing at all." },
  "max-revive": { action: "Sleep in as long as you want and I'll handle the whole day." },
  "full-restore": { action: "A reset day with nothing on the calendar, and you pick every single thing." },

  // ---- Shop shelf: status cures -----------------------------------------
  "pecha-berry": { action: "This cancels one bad mood. We drop the argument and I never bring it back up." },
  // Paralysis heals → so you don't have to move.
  "cheri-berry": { action: "You don't get up for the next hour. Whatever you need, I fetch." },
  // Burn heals → I take the thing that's smouldering.
  "rawst-berry": { action: "I do the dishes tonight. All of them, and you don't come and check." },
  "full-heal": { action: "One do-over. Whatever went wrong today, we agree it didn't happen." },
  "leppa-berry": { action: "Coffee or boba, your order, I go and get it." },
  "escape-rope": { action: "Get out of anything, like a dinner, a party or a phone call. I make the excuse." },
  // Attracts what's out there → so does saying it out loud.
  honey: { action: "One compliment every hour, out loud, for a whole day." },

  // ---- Shop shelf: capture ----------------------------------------------
  // Catch rate becomes "how hard is it for me to refuse you".
  "great-ball": { action: "I say yes to one small thing, no questions asked.", spicy: true },
  "ultra-ball": { action: "I say yes to one big thing. You already know which one.", spicy: true },
  "love-ball": {
    action: "Three minutes of kissing in the car before either of us goes inside. Timer on.",
    spicy: true,
  },

  // ---- Shop shelf: hold items -------------------------------------------
  everstone: {
    action: "Park somewhere quiet and neither of us gets out for thirty minutes. Engine off.",
    spicy: true,
  },
  "soothe-bell": { action: "Twenty minutes of cuddling with both phones in another room." },
  "amulet-coin": { action: "Double coins for a day, and I match it for real by paying for what you spend." },
  // Takes a share of everything earned.
  "exp-share": { action: "Whatever good thing happens to me this week, you get half of it." },
  // Rewards the move used again and again.
  metronome: { action: "We do our favourite thing again, same place and same order." },
  // A pair item — it only ever works on two of them.
  "soul-dew": { action: "One thing we only ever do together. You choose it, I don't get a say." },
  "destiny-knot": {
    action: "Whatever I feel, you feel. We match something, like an outfit, ink or a promise, and you pick.",
    spicy: true,
  },

  // ---- Shop shelf: evolution stones -------------------------------------
  // "Makes certain species evolve" → the night changes into something else.
  "fire-stone": {
    action: "My hand goes wherever you put it, and stays there the whole drive home.",
    spicy: true,
  },
  "water-stone": {
    action: "Drive out to water and stay in the car until it's dark. What happens in there is your call.",
    spicy: true,
  },
  "thunder-stone": { action: "We drop everything right now and go out with no plan and no destination." },
  // Sparkles like eyes, first thing.
  "dawn-stone": { action: "I get up before you, make the coffee, open the curtains and sort out the morning." },
  // As dark as dark can be.
  "dusk-stone": { action: "One whole evening with both phones off, nowhere to be and nobody else invited." },
  "moon-stone": { action: "Late-night walk, just us, until one of us wants to turn back." },

  // ---- Checkpoint drops --------------------------------------------------
  "oran-berry": { action: "I bring you a snack wherever you are, whatever you're doing." },
  "sitrus-berry": { action: "Breakfast in bed tomorrow morning. You stay horizontal." },
  "sun-stone": { action: "A sunrise or a sunset, together. Your call which one." },
  "heart-scale": { action: "One honest thing I've never said out loud. Ask and I answer." },
  "lucky-egg": { action: "You pick everything for a whole day. I don't get a veto." },
  "star-piece": { action: "The next date is on me, and we don't talk about the bill." },

  // ---- Rares -------------------------------------------------------------
  "rare-candy": { action: "One wish, granted on the spot. You can't save it for later.", spicy: true },
  "shiny-charm": { action: "You dress up however you want and I shoot a whole photo set of you." },
  "master-ball": { action: "Ask me for any one thing and I can't say no.", spicy: true },
};

export const actionFor = (slug: string): ItemAction | null => ITEM_ACTIONS[slug] ?? null;

/** Just the part of an `item_shop` row this file needs, so it stays free of the
 *  Supabase client and the self-check can run under plain node. */
type PromiseOverrides = Record<string, { action: string | null; covered?: boolean } | undefined>;

/**
 * The promise an item actually shows: the admin's custom text from the Shop
 * manager when there is one, otherwise the built-in one above. Every screen
 * that reads an item's promise goes through this — the shop, the Bag and the
 * used-it fanfare — so they can't drift apart again.
 *
 * The teasing cover comes from the built-in entry either way: rewriting the
 * words doesn't make a spicy coupon safe for a shared screen. An item the
 * couple made has no built-in entry, so its own `covered` switch decides.
 */
export const resolveAction = (slug: string, overrides: PromiseOverrides | null | undefined): ItemAction | null => {
  const builtIn = actionFor(slug);
  const custom = overrides?.[slug]?.action?.trim();
  if (custom) return { action: custom, spicy: builtIn?.spicy ?? overrides?.[slug]?.covered ?? false };
  return builtIn;
};

/** Reveal toggle for the teasing coupons. Device-local on purpose: it's a
 *  "someone is looking over my shoulder" switch, not a preference worth syncing
 *  to a row her partner can read. */
const SPICY_KEY = "bag-reveal-teasing";

export const loadSpicyRevealed = (): boolean => {
  try {
    return localStorage.getItem(SPICY_KEY) === "1";
  } catch {
    return false;
  }
};

export const saveSpicyRevealed = (on: boolean): void => {
  try {
    localStorage.setItem(SPICY_KEY, on ? "1" : "0");
  } catch {
    // Private mode / storage disabled: the toggle just doesn't persist.
  }
};
