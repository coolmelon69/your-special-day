/**
 * The admin page's sections: what they're called and how they're grouped. All
 * of them are the couple's own, for whoever set the couple up. The site lock,
 * the one whole-site setting, is on /site-lock instead. Pure, so `node src/utils/adminSections.check.ts` can test it.
 *
 * To add a section: add it here, give it an icon in
 * src/components/admin/adminIcons.ts and a component in src/pages/AdminPanelPage.tsx, and it shows up in the contents
 * list, the desktop rail and the phone's section switcher.
 */

export type AdminGroupId = "day" | "keepsakes" | "pair";

export const ADMIN_SECTIONS = [
  { id: "plans", label: "Date plans", hint: "The stops of each date", group: "day" },
  { id: "coupons", label: "Coupons", hint: "What stamps unlock", group: "day" },
  { id: "gifts", label: "Gifts", hint: "Printed cards to hide", group: "day" },
  { id: "shop", label: "Shop", hint: "Items, prices and coin rewards", group: "day" },
  { id: "cards", label: "Diary cards", hint: "Postcards to send an entry in", group: "keepsakes" },
  { id: "wrapped", label: "Wrapped", hint: "Slide words, extra slides and soundtrack", group: "keepsakes" },
  { id: "home", label: "Home page", hint: "The words you both see first", group: "pair" },
  { id: "partner", label: "Partner and coins", hint: "Link, teams, coins, start over", group: "pair" },
  { id: "trainer", label: "Trainer ranks", hint: "Trainer card, XP and ranks", group: "pair" },
] as const satisfies readonly { id: string; label: string; hint: string; group: AdminGroupId }[];

export type AdminSection = (typeof ADMIN_SECTIONS)[number];
export type AdminSectionId = AdminSection["id"];

const GROUPS: { id: AdminGroupId; label: string }[] = [
  { id: "day", label: "The day" },
  { id: "keepsakes", label: "Keepsakes" },
  { id: "pair", label: "The two of you" },
];

/** The groups, each with its sections. */
export const adminGroups = () =>
  GROUPS.map((group) => ({ ...group, sections: ADMIN_SECTIONS.filter((s) => s.group === group.id) }));

/** Which section a link like /admin#coupons opens. Anything unknown is the contents page. */
export const sectionFromHash = (hash: string): AdminSectionId | "contents" => {
  const id = hash.replace(/^#/, "");
  return ADMIN_SECTIONS.find((s) => s.id === id)?.id ?? "contents";
};

/** "7 stops, 1 hidden". The total counts the hidden ones, so it matches the rows underneath. */
export const countLine = (total: number, hidden: number, word: string): string =>
  `${total} ${word}${total === 1 ? "" : "s"}${hidden > 0 ? `, ${hidden} hidden` : ""}`;
