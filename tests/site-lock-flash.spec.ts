import { test, expect } from "@playwright/test";

/**
 * Regression: with the site password switched OFF, the password screen used
 * to flash for 1–2 seconds on every visit before the page appeared. The gate
 * drew the lockscreen while the toggle was still loading from Supabase.
 *
 * We hold the toggle's response back for 2 seconds (a slow phone network)
 * and check the password box never appears, not even for a moment.
 */
const DELAY_MS = 2000;

test("password off + slow settings load: password screen never flashes", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.removeItem("site-lock-session"));
  await page.route("**/rest/v1/global_admin_settings*", async (route) => {
    await new Promise((r) => setTimeout(r, DELAY_MS));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "global",
        disabled_default_stamps: [],
        disabled_default_coupons: [],
        trainer_card_enabled: true,
        site_lock_enabled: false,
        last_modified: new Date().toISOString(),
      }),
    });
  });

  // Record every moment the password box is in the page, from the very start.
  await page.addInitScript(() => {
    (window as unknown as { __lockSeen: boolean }).__lockSeen = false;
    new MutationObserver(() => {
      if (document.querySelector('input[type="password"]')) {
        (window as unknown as { __lockSeen: boolean }).__lockSeen = true;
      }
    }).observe(document, { childList: true, subtree: true });
  });

  await page.goto("/");

  // After the toggle arrives, the home page shows.
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: DELAY_MS + 10_000 });
  await expect(page.getByPlaceholder(/password/i)).toHaveCount(0);

  // And at no point before that did the password screen render.
  const lockSeen = await page.evaluate(() => (window as unknown as { __lockSeen: boolean }).__lockSeen);
  expect(lockSeen, "password screen flashed while settings were loading").toBe(false);
});

test("password on + slow settings load: still locked, site never shown", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.removeItem("site-lock-session"));
  await page.route("**/rest/v1/global_admin_settings*", async (route) => {
    await new Promise((r) => setTimeout(r, DELAY_MS));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "global",
        disabled_default_stamps: [],
        disabled_default_coupons: [],
        trainer_card_enabled: true,
        site_lock_enabled: true,
        last_modified: new Date().toISOString(),
      }),
    });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Open menu" })).toHaveCount(0);
  await expect(page.getByPlaceholder(/password/i)).toBeVisible({ timeout: DELAY_MS + 10_000 });
});
