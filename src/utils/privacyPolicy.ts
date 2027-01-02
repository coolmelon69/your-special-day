/**
 * The privacy policy, as data. PrivacyPage.tsx draws it, and
 * privacyPolicy.check.ts compares it with the code: every outside service the
 * site talks to and every table it saves to has to be covered here.
 *
 * In `items`, the words before the first colon are shown in bold.
 */

/**
 * Where people write about their information. While this is null the page
 * carries a "Draft" notice, because a policy nobody can answer isn't finished.
 */
export const CONTACT_EMAIL: string | null = "adaamdanial123@gmail.com";

export const POLICY_DATE = "2 January 2027";

export interface PolicySection {
  id: string;
  title: string;
  paragraphs: string[];
  items?: string[];
}

/** Every service outside the site's own code, and the addresses it's reached at. */
export const OUTSIDE_SERVICES: ReadonlyArray<{ name: string; hosts: string[] }> = [
  { name: "Supabase", hosts: [] },
  { name: "Vercel", hosts: ["special-day-alpha.vercel.app"] },
  {
    name: "Google",
    hosts: [
      "fonts.googleapis.com",
      "fonts.gstatic.com",
      "www.google.com",
    ],
  },
  { name: "Groq", hosts: ["api.groq.com"] },
  { name: "OpenStreetMap", hosts: ["nominatim.openstreetmap.org"] },
  { name: "jsDelivr", hosts: ["cdn.jsdelivr.net"] },
  { name: "PokéAPI", hosts: ["pokeapi.co"] },
  { name: "Unsplash", hosts: ["images.unsplash.com"] },
  { name: "Waze", hosts: ["waze.com"] },
];

/** Table -> the words in "What's saved" that cover it. Null: nothing about a person. */
export const SAVED_TABLES: Record<string, string | null> = {
  profiles: "trainer card",
  couples: "invite code",
  checkpoint_photos: "photos",
  diary_entries: "diary entries",
  diary_gifts: "gifts you send with a page",
  diary_reactions: "reactions",
  postcard_designs: "diary cards",
  postcard_hidden: "settings",
  stamps_progress: "stamps",
  custom_stamps: "stops",
  custom_coupons: "coupons",
  coupon_achievements: "coupons",
  custom_wrapped_slides: "Wrapped slides",
  couple_wrapped_copy: "Wrapped slides and wording",
  couple_hero_copy: "settings",
  couple_settings: "settings",
  date_plans: "date plans",
  admin_settings: "settings",
  cafe_categories: "lists",
  cafe_places: "ratings",
  coin_rewards: "settings",
  global_admin_settings: null,
  item_shop: "shop items",
  shop_settings: "settings",
  wrapped_template_copy: null,
  push_subscriptions: "notifications",
  push_events: null,
  push_vapid_keys: null,
};

export const POLICY_SUMMARY: string[] = [
  "What you put here is for you and the partner you link with. It isn't sold, and there are no ads or trackers.",
  "You can delete your account yourself, and your photos and diary go with it.",
];

export const POLICY_SECTIONS: PolicySection[] = [
  {
    id: "who",
    title: "Who runs this",
    paragraphs: [
      "Your Special Day is built and run by one person in Malaysia, who signs the site as Melon. \"I\" and \"me\" on this page mean that person.",
    ],
  },
  {
    id: "what-we-save",
    title: "What's saved",
    paragraphs: [
      "You need an email and a password to have an account, and a name and nickname for your trainer card. Everything else is up to you.",
      "It's all used for one thing, which is running the site for you and your partner.",
    ],
    items: [
      "Your account: your email, your password in scrambled form, and the time, browser and IP address of each sign-in.",
      "Your trainer card: your name, birthday if you give one, nickname, buddy, team and photo, and your coins and items.",
      "Your partner: which account you're linked with, and the invite code.",
      "What you add: photos and captions, diary entries and reactions, gifts you send with a page and when they're opened, diary cards made from a photo, stamps, stops, coupons, date plans, Wrapped slides and wording, shop items, gifts and settings.",
      "Cafés: your lists, ratings, notes and visit dates.",
      "Notifications: if you tap Notify me in the diary, the address your phone gives for notifications, so it can tell you when your partner writes a page.",
      "Crystal ball: how many times a day you ask it something, because there's a daily limit. The answers aren't saved.",
    ],
  },
  {
    id: "device",
    title: "What stays on your phone",
    paragraphs: [
      "Your browser keeps you signed in and holds a copy of your stamps, plans and photos, so the site still works on a weak signal. Film you haven't developed yet is only there. It also remembers which setup steps you've done. None of it is used to follow you around.",
    ],
  },
  {
    id: "location",
    title: "Your location",
    paragraphs: [
      "The site asks for your location to check you in at a stop, to guide you to a secret one, and to remind you when you're near the next stop. Your phone works out the distance by itself.",
      "When you check in at a stop with a set place, your phone also sends where you are to our server, to check you're there. The server compares the two places and forgets yours: it's not saved with the stamp, and your partner can't see it. Without a signal it waits on your phone until the stamp is sent.",
      "When you tap Foodies on the crystal ball, your location goes to OpenStreetMap to look up the name of your town. The town's name then goes to Groq, which writes the answer.",
      "You can say no to location in your browser. Checking in at a stop with a set place won't work without it, but the rest of the site will.",
    ],
  },
  {
    id: "who-sees",
    title: "Who can see your things",
    paragraphs: [
      "You can. Once you link with a partner, you both see the shared things: photos, diary entries and cards, stamps, stops, coupons, date plans and cafés. Whoever made the invite can also see the other person's name, team and coins.",
      "Before you link, anyone signed in who has your invite code can see your first name, so they know whose day they're joining.",
      "The person running this site can open the database when something needs fixing, so I could see what's in it. I only open it to fix a problem.",
    ],
  },
  {
    id: "others",
    title: "Other services involved",
    paragraphs: [
      "The site uses a few outside services. Any service your browser loads something from can see your IP address.",
      "Your things are never sold or used for ads. I'd only hand something over if the law made me.",
    ],
    items: [
      "Supabase: stores the database, the photos and the sign-ins, and sends the sign-up and password emails.",
      "Vercel: puts the site on the internet.",
      "Google: provides fonts and the site's small tab icon. Google Maps opens only when you tap a place, and it gets that place's name or location.",
      "Groq: writes the crystal ball's answers. It gets what kind of answer you want, never your name or email.",
      "OpenStreetMap: finds your town's name when you tap Foodies.",
      "jsDelivr and PokéAPI: provide the item pictures and names.",
      "Unsplash: provides some of the photos on the home page.",
      "Waze: opens only when you tap it for directions.",
      "Your phone's notification service (Apple, Google or Mozilla): if you turn on notifications, it carries each one to your phone. The message is locked, so the service can't read it. It says who wrote a page and whether a gift came with it, never what they wrote or what the gift is.",
    ],
  },
  {
    id: "where",
    title: "Where it's kept, and for how long",
    paragraphs: [
      "The database and photos are in Supabase's data centre in Mumbai, India. Photos are private, and a link to one stops working after an hour.",
      "Your things stay until you delete them or your account. If Supabase has made a backup, a deleted thing can stay in that backup until a newer one replaces it.",
    ],
  },
  {
    id: "deleting",
    title: "Deleting your account",
    paragraphs: [
      "Choose Delete account in the account menu and type your password. It happens straight away, and it can't be undone.",
    ],
    items: [
      "What goes: your sign-in, trainer card, coins, photos, diary entries and reactions, and the phones you turned notifications on for.",
      "If you have a partner: the things you share stay with your partner, with your photos taken out. That's the date plans, stops, stamps, coupons, cafés, Wrapped and your shop, and any notes you wrote in them. Diary cards you made from a photo stay too, picture included.",
      "What your partner added: nothing of theirs is deleted. Gifts they've already opened stay theirs, without your name on them. They get their coins back for any gift you hadn't opened yet, and the two accounts are unlinked.",
      "If you don't have a partner: everything goes.",
    ],
  },
  {
    id: "your-choices",
    title: "Seeing and fixing your information",
    paragraphs: [
      "You can see and change most of it on the site. If you want a copy of everything, want me to correct something you can't change, or have a complaint, write to me.",
    ],
  },
  {
    id: "age",
    title: "Age",
    paragraphs: ["The site is for adults. Please don't sign up if you're under 18."],
  },
  {
    id: "changes",
    title: "If this changes",
    paragraphs: ["The date at the top changes with the page. If it's something that matters to you, I'll say so on the site before it starts."],
  },
];
