/**
 * The made-up day a visitor sees before signing in, on Stamps and Coupons.
 * Accounts never get these: theirs are the built-in stops and coupons, whose
 * names and places the database knows too (utils/serverStamps.check.ts).
 *
 * Import-free, so publicPolish.check.ts can run it under plain node.
 */

/** The middle of Kuala Lumpur: nobody's own place. */
const KL = { latitude: 3.139, longitude: 101.6869, radius: 100 };

/** `formerly` keeps stamps a visitor collected on their phone under the older names. */
export const SAMPLE_STOPS = [
  { time: "9:00 AM", title: "Coffee stop", formerly: "Breakfast Quest", description: "Start with a coffee somewhere you both like", sprite: "coffee" },
  { time: "11:00 AM", title: "Flower market", formerly: "Flower Gathering", description: "Pick out something for the table", sprite: "flower" },
  { time: "1:00 PM", title: "Lunch for two", formerly: "Feast Time", description: "A long lunch, with nowhere to rush to", sprite: "food" },
  { time: "3:30 PM", title: "Park walk", formerly: "Memory Capture", description: "Take the long way round and stop for a photo", sprite: "camera" },
  { time: "6:00 PM", title: "Live music", formerly: "Melody Hour", description: "Get there early for a good seat", sprite: "music" },
  { time: "9:00 PM", title: "Late dinner", formerly: "Starlight Banquet", description: "End the day at a table for two", sprite: "dinner" },
].map((stop, i) => ({ ...stop, isActive: i === 0, isPast: false, location: KL }));

export const SAMPLE_COUPONS = [
  {
    id: 1,
    title: "Breakfast in bed",
    description: "Stay where you are, it's coming to you",
    emoji: "🍳",
    color: "from-pink-400 to-rose-500",
    requiredStamps: 1,
    category: "romantic",
  },
  {
    id: 2,
    title: "Movie night, your pick",
    description: "You choose the film, no complaints",
    emoji: "🎬",
    color: "from-amber-400 to-orange-500",
    requiredStamps: 2,
    category: "romantic",
  },
  {
    id: 3,
    title: "Dinner out, you choose",
    description: "Any place you like",
    emoji: "🍽️",
    color: "from-purple-400 to-indigo-500",
    requiredStamps: 3,
    category: "romantic",
  },
];
