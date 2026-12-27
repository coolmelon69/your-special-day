/**
 * Nothing got lost in the admin redesign. Written BEFORE the redesign, from
 * the list of functions the old admin page used.
 *
 *   node src/utils/adminReach.check.ts
 *
 * Every function below did something on the old page (saved a stop, reset a
 * coupon, made an invite...). Each must still be imported and called from the
 * admin page or its components.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const USED: Record<string, string> = {
  "@/utils/adminAuth": "logout isAuthenticated shouldRedirectToLogin",
  "@/utils/adminStorage":
    "addCustomCoupon addCustomStamp addCustomWrappedSlide deleteCustomCoupon deleteCustomStamp deleteCustomWrappedSlide getAdminSettings getAllCustomCoupons getAllCustomStamps getAllCustomWrappedSlides getWrappedTemplateCopy reorderCustomWrappedSlides saveCustomCouponsToIndexedDB saveCustomStampsToIndexedDB saveCustomWrappedSlidesToIndexedDB updateAdminSettings updateCustomCoupon updateCustomStamp updateCustomWrappedSlide updateWrappedTemplateCopy",
  "@/utils/coinRewards": "loadCoinRewards saveCoinReward",
  "@/utils/couples": "createInvite formatInviteCode grantCoins isCodeExpired isSiteOwner loadCouple loadCoupleTeams setTeam unlinkCouple",
  "@/utils/datePlans": "archivePlan createPlan duplicatePlan planProgressKey renamePlan setPlanDate setPlanStops sortPlans unarchivePlan withLegacyPlan",
  "@/utils/datePlansSync": "loadDatePlans saveDatePlan setLivePlan",
  "@/utils/duplicateAdminItems": "carryStampXp duplicateCouponDraft duplicateStampDraft insertAfter",
  "@/utils/heroCopy": "cleanHeroForSave heroPageTitle loadHeroCopy pinkIsMissing resolveHeroCopy saveHeroCopy writeCachedHero",
  "@/utils/itemShopConfig": "loadItemShop loadShopOpen saveItemShopRow saveShopOpen",
  "@/utils/mysteryGifts": "createMysteryGift deleteMysteryGift formatGiftCode generateGiftCode giftQRValue listMyMysteryGifts",
  "@/utils/redeemCoupon": "convertCouponId resetAllCoupons resetCoupon",
  "@/utils/stopKey": "frozenKeyForEdit keyForNewStamp",
  "@/utils/supabaseSync":
    "currentScope customStampKeyColumnReady loadCustomCouponsResult loadCustomStampsResult loadCustomWrappedSlides loadGlobalAdminSettings resetAllStamps resetStamp syncCouponAchievements syncStampsProgress syncTrainerCardConfig",
  "@/utils/trainerCard": "collectedStampXp computeTrainerStats stampKeyOf teamFor validateTrainerConfig",
  "@/utils/wrappedCopyScope": "canEditWrappedCopy",
  "@/utils/wrappedTemplate": "applyHeadingTokens applyTokens",
};
/** Database functions called by name, and the photo clear inside "Reset all progress". */
const CALLS = ['rpc("site_lock_is_set")', '"set_site_lock_password"', '"clear_site_lock_password"', "photoStorage.clearAllPhotos()", "/print/gifts?ids="];

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const files = [...walk("src/components/admin"), "src/pages/AdminPanelPage.tsx"].filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"));
const sources = files.map((f) => readFileSync(f, "utf8"));
const withoutImports = sources.map((s) => s.replace(/import[\s\S]*?from\s+"[^"]+";/g, "")).join("\n");
const imports = sources.join("\n");

const problems: string[] = [];
for (const [module, names] of Object.entries(USED)) {
  for (const name of names.split(" ")) {
    const imported = new RegExp(`import[^;]*\\b${name}\\b[^;]*from "${module}"`).test(imports);
    // An alias ("grantCoins as grantCoinsToTarget") counts through its new name.
    const alias = imports.match(new RegExp(`\\b${name} as (\\w+)`))?.[1] ?? name;
    if (!imported) problems.push(`${name} (${module}) is no longer imported`);
    else if (!new RegExp(`\\b${alias}\\b`).test(withoutImports)) problems.push(`${name} (${module}) is imported but never used`);
  }
}
for (const call of CALLS) if (!imports.includes(call)) problems.push(`${call} is gone`);

// The clutter itself: browser pop-ups can't be styled, can't be undone and
// block the page. The new page asks in its own dialogs. ShopManager is being
// rebuilt in the per-couple shop branch, so it is left out until that lands.
for (const [i, file] of files.entries()) {
  if (file.endsWith("ShopManager.tsx")) continue;
  if (/\b(window\.)?(confirm|alert)\(/.test(sources[i].replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""))) problems.push(`${file} still uses a browser pop-up`);
}

assert.equal(problems.length, 0, `${problems.length} problems\n${problems.join("\n")}`);
console.log("adminReach.check: every old admin function is still used");
