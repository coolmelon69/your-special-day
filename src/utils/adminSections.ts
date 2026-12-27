/**
 * The admin page's sections: what they're called, how they're grouped and who
 * sees them. Pure, so `node src/utils/adminSections.check.ts` can test it.
 *
 * To add a section: add it here, give it an icon in
 * src/components/admin/adminIcons.ts and a component in src/pages/AdminPanelPage.tsx, and it shows up in the contents
 * list, the desktop rail and the phone's section switcher.
 */
import { SITE_OWNER_ONLY_TABS, visibleAdminTabs } from "./siteAccess.ts";

export type AdminGroupId = "day" | "keepsakes" | "pair" | "site";

export const ADMIN_SECTIONS = [
  { id: "plans", label: "Date plans", hint: "The stops of each date", group: "day" },
  { id: "coupons", label: "Coupons", hint: "What stamps unlock", group: "day" },
  { id: "gifts", label: "Gifts", hint: "Printed cards to hide", group: "day" },
  { id: "shop", label: "Shop", hint: "Items, prices and coin rewards", group: "day" },
  { id: "cards", label: "Diary cards", hint: "Postcards to send an entry in", group: "keepsakes" },
  { id: "wrapped", label: "Wrapped", hint: "The words on the slides", group: "keepsakes" },
  { id: "home", label: "Home page", hint: "The words you both see first", group: "pair" },
  { id: "partner", label: "Partner and coins", hint: "Link, teams, coins, start over", group: "pair" },
  { id: "trainer", label: "Trainer ranks", hint: "XP and where each rank starts", group: "site" },
  { id: "site", label: "Site settings", hint: "Site lock and trainer card", group: "site" },
] as const satisfies readonly { id: string; label: string; hint: string; group: AdminGroupId }[];

export type AdminSection = (typeof ADMIN_SECTIONS)[number];
export type AdminSectionId = AdminSection["id"];

const GROUPS: { id: AdminGroupId; label: string; note?: string }[] = [
  { id: "day", label: "The day" },
  { id: "keepsakes", label: "Keepsakes" },
  { id: "pair", label: "The two of you" },
  { id: "site", label: "Whole site", note: "only your account sees these" },
];

const visibleIds = (siteOwner: boolean): readonly string[] =>
  visibleAdminTabs(ADMIN_SECTIONS.map((s) => s.id), siteOwner);

/** The groups this account sees, each with its sections. Empty groups are left out. */
export const adminGroups = (siteOwner: boolean) => {
  const visible = visibleIds(siteOwner);
  return GROUPS.map((group) => ({
    ...group,
    sections: ADMIN_SECTIONS.filter((s) => s.group === group.id && visible.includes(s.id)),
  })).filter((group) => group.sections.length > 0);
};

/** Which section a link like /admin#coupons opens. Anything unknown, or not this account's, is the contents page. */
export const sectionFromHash = (hash: string, siteOwner: boolean): AdminSectionId | "contents" => {
  const id = hash.replace(/^#/, "");
  return visibleIds(siteOwner).includes(id) ? (id as AdminSectionId) : "contents";
};

/** Whether a link points at a section only the site owner has, so the page can wait for that check. */
export const isOwnerOnlyHash = (hash: string): boolean => SITE_OWNER_ONLY_TABS.includes(hash.replace(/^#/, ""));

/** "7 stops, 1 hidden". The total counts the hidden ones, so it matches the rows underneath. */
export const countLine = (total: number, hidden: number, word: string): string =>
  `${total} ${word}${total === 1 ? "" : "s"}${hidden > 0 ? `, ${hidden} hidden` : ""}`;
