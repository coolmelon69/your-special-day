import { test as base, expect, gotoMobile } from "./helpers";
import type { Page } from "@playwright/test";

/* The redesigned admin page. Written before it was built.
   Runs signed out with an admin session, so everything here comes from the
   built-in stops and coupons and stays in the test browser. */
const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      sessionStorage.setItem("admin-session", JSON.stringify({ timestamp: Date.now() }));
    });
    await use(page);
  },
});

const row = (page: Page, title: string) => page.getByRole("main").getByRole("listitem").filter({ hasText: title }).first();
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("opens on a contents page that reaches every section", async ({ page }) => {
  await gotoMobile(page, "/admin");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Customise");
  for (const name of ["Date plans", "Coupons", "Gifts", "Shop", "Diary cards", "Wrapped", "Home page", "Partner and coins", "Trainer ranks"]) {
    await page.goto("/admin");
    await page.getByRole("main").getByRole("button", { name: new RegExp(`^${name}`) }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await sideways(page), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  }
  // The site lock isn't the couple's, so it isn't here, not even by link.
  await page.goto("/admin#site");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Customise");
  await expect(page.getByRole("switch", { name: /Site lock/ })).toHaveCount(0);
});

test("a stop is one line, and its menu holds the rest", async ({ page }) => {
  await gotoMobile(page, "/admin#plans");
  const stop = row(page, "Breakfast Quest");
  await expect(stop.getByRole("button")).toHaveCount(2); // the row itself, and its menu
  await stop.getByRole("button", { name: /^More for/ }).click();
  for (const name of ["Open", "Hide", "Copy", "Move up", "Move down", "Mark as not collected"]) {
    await expect(page.getByRole("menuitem", { name })).toBeVisible();
  }
});

test("hiding a stop can be undone", async ({ page }) => {
  await gotoMobile(page, "/admin#plans");
  const stop = row(page, "Flower Gathering");
  await stop.getByRole("button", { name: /^More for/ }).click();
  await page.getByRole("menuitem", { name: "Hide" }).click();
  await expect(stop).toContainText("Hidden");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(stop).not.toContainText("Hidden");
});

test("moving a stop down works without dragging, and sticks", async ({ page }) => {
  await gotoMobile(page, "/admin#plans");
  const titles = () => page.locator("[data-row-title]").allTextContents();
  const before = await titles();
  await row(page, before[0]).getByRole("button", { name: /^More for/ }).click();
  await page.getByRole("menuitem", { name: "Move down" }).click();
  await expect.poll(titles).toEqual([before[1], before[0], ...before.slice(2)]);
  await page.reload();
  await expect.poll(titles).toEqual([before[1], before[0], ...before.slice(2)]);
});

test("a new coupon saves, can be edited, and warns before losing changes", async ({ page }) => {
  await gotoMobile(page, "/admin#coupons");
  await page.getByRole("button", { name: "Add coupon" }).click();
  await page.getByLabel("Title").fill("Test foot rub");
  await page.getByLabel("Description").fill("Ten minutes");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row(page, "Test foot rub")).toBeVisible();

  await row(page, "Test foot rub").getByRole("button").first().click();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0); // nothing changed yet
  await page.getByLabel("Title").fill("Test back rub");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Leave without saving?");
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Test back rub");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row(page, "Test back rub")).toBeVisible();
});

test("deleting and resetting everything ask first", async ({ page }) => {
  await gotoMobile(page, "/admin#partner");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("photos");
  await expect(dialog.getByRole("button", { name: "Reset", exact: true })).toBeDisabled();
  await dialog.getByRole("textbox").fill("RESET");
  await expect(dialog.getByRole("button", { name: "Reset", exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
});

for (const section of ["", "#plans", "#coupons", "#gifts", "#shop", "#cards", "#wrapped", "#home", "#partner"]) {
  test(`admin${section}: every control is at least 44px`, async ({ page }) => {
    await gotoMobile(page, `/admin${section}`);
    const small = await page.getByRole("main").evaluate((main) =>
      [...main.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [role="switch"], [role="tab"]')]
        .map((el) => ({ el, r: el.getBoundingClientRect(), after: getComputedStyle(el, "::after") }))
        .filter(({ el, r, after }) => {
          if (r.width === 0 || getComputedStyle(el).visibility === "hidden") return false;
          if (after.content !== "none" && parseFloat(after.width) >= 44 && parseFloat(after.height) >= 44) return false;
          return r.width < 43.5 || r.height < 43.5;
        })
        .map(({ el, r }) => `${el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 30)} ${Math.round(r.width)}x${Math.round(r.height)}`),
    );
    expect(small).toEqual([]);
  });
}
