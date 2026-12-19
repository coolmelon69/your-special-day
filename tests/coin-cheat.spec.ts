import { test, expect } from "./helpers";
import type { Page, Route } from "@playwright/test";

/**
 * Coin cheat page (/cheats). Written before the page exists, so these fail
 * until it is built. Plan: docs/plans/2026-12-19-coin-cheat-page.md
 *
 * Every Supabase call is stubbed, so no real coins move. The real guard is in
 * SQL (sql/tests/2026-12-19-coin-cheat.test.sql); these check the page.
 */

type Setup = { isOwner: boolean; hasPartner: boolean; grantError?: string };

async function stubCheat(page: Page, s: Setup) {
  const grants: Array<Record<string, unknown>> = [];
  const balances = [
    { user_id: "u-owner", display_name: "Shafeeq", coins: 120, is_self: true },
    ...(s.hasPartner ? [{ user_id: "u-partner", display_name: "Partner", coins: 40, is_self: false }] : []),
  ];

  await page.route("**/rest/v1/rpc/is_pair_owner*", (r: Route) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(s.isOwner) }),
  );
  await page.route("**/rest/v1/rpc/couple_coin_balances*", (r: Route) =>
    s.isOwner
      ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(balances) })
      : r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: "only the pair owner can see both balances" }) }),
  );
  await page.route("**/rest/v1/rpc/grant_coins*", async (r: Route) => {
    const body = r.request().postDataJSON() as Record<string, unknown>;
    grants.push(body);
    if (s.grantError) {
      return r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: s.grantError }) });
    }
    const target = (body.p_target as string | undefined) ?? "u-owner";
    const row = balances.find((b) => b.user_id === target);
    if (row) row.coins += Number(body.p_amount);
    return r.fulfill({ status: 200, contentType: "application/json", body: "true" });
  });
  await page.route("**/rest/v1/coin_grants*", (r: Route) =>
    r.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  return grants;
}

test.describe("coin cheat page", () => {
  test("UI-1 setter sees both balances and the presets", async ({ page }) => {
    await stubCheat(page, { isOwner: true, hasPartner: true });
    await page.goto("/cheats");
    await expect(page.getByRole("heading", { name: "Cheats" })).toBeVisible();
    await expect(page.getByText("120")).toBeVisible();
    await expect(page.getByText("40")).toBeVisible();
    for (const n of [50, 100, 250, 500]) {
      await expect(page.getByRole("button", { name: `+${n}` })).toBeVisible();
    }
  });

  test("UI-2 setter tops up self with a preset, balance updates without reload", async ({ page }) => {
    const grants = await stubCheat(page, { isOwner: true, hasPartner: true });
    await page.goto("/cheats");
    await page.getByRole("button", { name: "Me" }).click();
    await page.getByRole("button", { name: "+100" }).click();
    await page.getByRole("button", { name: "Add coins" }).click();
    await page.getByRole("button", { name: "Yes, add 100" }).click();
    await expect(page.getByText("220")).toBeVisible();
    expect(grants).toHaveLength(1);
    expect(grants[0].p_amount).toBe(100);
    expect(grants[0].p_target ?? null).toBeNull();
  });

  test("UI-3 setter tops up partner with a custom amount and a note", async ({ page }) => {
    const grants = await stubCheat(page, { isOwner: true, hasPartner: true });
    await page.goto("/cheats");
    await page.getByRole("button", { name: "Partner" }).click();
    await page.getByLabel("Coin amount").fill("75");
    await page.getByLabel("Note (optional)").fill("for the café run");
    await page.getByRole("button", { name: "Add coins" }).click();
    await page.getByRole("button", { name: "Yes, add 75" }).click();
    await expect(page.getByText("115")).toBeVisible();
    expect(grants[0]).toMatchObject({ p_amount: 75, p_target: "u-partner", p_note: "for the café run" });
  });

  test("UI-4 amount over 500 is stopped before any call", async ({ page }) => {
    const grants = await stubCheat(page, { isOwner: true, hasPartner: true });
    await page.goto("/cheats");
    await page.getByLabel("Coin amount").fill("501");
    await page.getByRole("button", { name: "Add coins" }).click();
    await expect(page.getByText("Up to 500 coins at a time.")).toBeVisible();
    expect(grants).toHaveLength(0);
  });

  test("UI-5 cancelling the confirm sends nothing", async ({ page }) => {
    const grants = await stubCheat(page, { isOwner: true, hasPartner: true });
    await page.goto("/cheats");
    await page.getByRole("button", { name: "+50" }).click();
    await page.getByRole("button", { name: "Add coins" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    expect(grants).toHaveLength(0);
  });

  test("UI-6 no partner linked: Partner is disabled", async ({ page }) => {
    await stubCheat(page, { isOwner: true, hasPartner: false });
    await page.goto("/cheats");
    await expect(page.getByRole("button", { name: "Partner" })).toBeDisabled();
    await expect(page.getByText("Link your partner first to top them up.")).toBeVisible();
  });

  test("UI-7 the partner (not the setter) is shown no controls", async ({ page }) => {
    const grants = await stubCheat(page, { isOwner: false, hasPartner: true });
    await page.goto("/cheats");
    await expect(page.getByText("Only the setter can use cheats.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add coins" })).toHaveCount(0);
    expect(grants).toHaveLength(0);
  });

  test("UI-8 nav link shows for the setter only", async ({ page }) => {
    await stubCheat(page, { isOwner: true, hasPartner: true });
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("link", { name: "Cheats" })).toBeVisible();
  });

  test("UI-9 nav link is hidden from the partner", async ({ page }) => {
    await stubCheat(page, { isOwner: false, hasPartner: true });
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("link", { name: "Cheats" })).toHaveCount(0);
  });

  test("UI-10 a server refusal is shown in plain words", async ({ page }) => {
    await stubCheat(page, { isOwner: true, hasPartner: true, grantError: "only the pair owner can grant coins" });
    await page.goto("/cheats");
    await page.getByRole("button", { name: "+50" }).click();
    await page.getByRole("button", { name: "Add coins" }).click();
    await page.getByRole("button", { name: "Yes, add 50" }).click();
    await expect(page.getByText("Only the setter can use cheats.")).toBeVisible();
    await expect(page.getByText("120")).toBeVisible();
  });
});
