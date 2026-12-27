import { isCustomSlug } from "./customItems.ts";

export type ItemDetails = {
  name: string;
  spriteUrl: string | null;
  flavorText: string | null;
};

export const CHECKPOINT_ITEM_MAP: Record<string, string> = {
  "Breakfast Quest": "oran-berry",
  "Flower Gathering": "sun-stone",
  "Feast Time": "sitrus-berry",
  "Memory Capture": "heart-scale",
  "Melody Hour": "lucky-egg",
  "Starlight Banquet": "star-piece",
};

export const ITEM_POOL: string[] = Object.values(CHECKPOINT_ITEM_MAP);

export const getItemSlugForCheckpoint = (title: string, index: number): string => {
  const mapped = CHECKPOINT_ITEM_MAP[title];
  if (mapped) return mapped;
  return ITEM_POOL[index % ITEM_POOL.length];
};

export type Rarity = "common" | "rare";

export const RARE_POOL: string[] = ["rare-candy", "shiny-charm", "master-ball"];

/** Odds a non-finale checkpoint upgrades to a rare, when nothing says otherwise.
 *  The live value is the `rare_chance` row of `coin_rewards`, editable in the
 *  admin panel; this is the fallback for a database that hasn't been migrated
 *  and the number the economy is sized against. */
export const RARE_CHANCE = 0.15;

/**
 * Default payout per checkpoint, and the sizing the whole economy is argued
 * from. The live values are the `drop_common` / `drop_rare` rows of
 * `coin_rewards`, which `record_drop` reads when it pays
 * (sql/2026-08-30-drop-tuning.sql); keep these in step with that file's seed.
 *
 * Sized against the shelf, not picked for feel: a seven-stop journey that never
 * rolls a rare still banks 6×25 + 55 = 205, which covers two trainer-card
 * cosmetics, a sticker pack and three items off each of the three item shelves
 * (~167) with room left over. The floor is the number that matters — the target
 * basket has to be reachable on the unluckiest possible run, not the average one.
 */
export const COINS_BY_RARITY: Record<Rarity, number> = { common: 25, rare: 55 };

/**
 * What the admin has tuned the drops to, when it differs from the constants
 * above. Both halves optional: a caller that hasn't loaded `coin_rewards` yet
 * passes nothing and gets the defaults the economy was sized against.
 */
export type DropTuning = {
  /** Fraction, not percent — `rareChanceFrom` does that conversion. */
  rareChance?: number;
  coins?: Record<Rarity, number>;
};

export interface Drop {
  slug: string;
  rarity: Rarity;
  coins: number;
}

/**
 * Decide what a checkpoint drops.
 *
 * The last checkpoint of the journey is *always* rare. At a flat 15% across
 * six stops there is a 38% chance of seeing no rare at all — better than one
 * day in three where the rare reveal never plays. Guaranteeing the finale
 * costs one branch and makes the last stop land like an ending.
 *
 * Called once per checkpoint: `record_drop` refuses a second payout for the
 * same source, so a re-roll can never overwrite what she already got.
 * `rng` is injectable for the self-check; `tuning` carries the admin's odds
 * and payouts, and the coins it returns are for the reveal to show — the
 * database reads the same rows itself when it actually pays.
 */
export const rollDrop = (
  title: string,
  index: number,
  isFinale: boolean,
  rng: () => number = Math.random,
  tuning: DropTuning = {},
): Drop => {
  const rareChance = tuning.rareChance ?? RARE_CHANCE;
  const coins = tuning.coins ?? COINS_BY_RARITY;
  const roll = rng();
  const isRare = isFinale || roll < rareChance;

  if (!isRare) {
    return { slug: getItemSlugForCheckpoint(title, index), rarity: "common", coins: coins.common };
  }

  // Reuse the same roll to pick which rare — one source of randomness, so the
  // self-check can drive the whole decision with a single stubbed value.
  const rareSlug = RARE_POOL[Math.floor(roll * RARE_POOL.length * 1000) % RARE_POOL.length];
  return { slug: rareSlug, rarity: "rare", coins: coins.rare };
};

const itemDetailsCache = new Map<string, ItemDetails>();

type PokeApiFlavorEntry = { language: { name: string }; text: string };
type PokeApiItemResponse = {
  name: string;
  sprites?: { default?: string | null };
  flavor_text_entries?: PokeApiFlavorEntry[];
};

export const fetchItemDetails = async (slug: string): Promise<ItemDetails> => {
  // A couple's own item isn't in PokéAPI. Its look comes from its row, or in the
  // bag from the copy that was bought; this name is only for a copy that's broken.
  if (isCustomSlug(slug)) return { name: "your own item", spriteUrl: null, flavorText: null };

  const cached = itemDetailsCache.get(slug);
  if (cached) return cached;

  try {
    const response = await fetch(`https://pokeapi.co/api/v2/item/${slug}`);
    if (!response.ok) {
      throw new Error(`PokéAPI item fetch failed: ${response.status}`);
    }
    const data = (await response.json()) as PokeApiItemResponse;
    const englishEntry = (data.flavor_text_entries ?? []).find(
      (entry) => entry.language.name === "en",
    );
    const details: ItemDetails = {
      name: data.name,
      spriteUrl: data.sprites?.default ?? null,
      flavorText: englishEntry?.text?.replace(/\f/g, " ") ?? null,
    };
    itemDetailsCache.set(slug, details);
    return details;
  } catch {
    // Network/parse failure: delight feature, not critical path — fall back silently.
    return { name: slug, spriteUrl: null, flavorText: null };
  }
};
