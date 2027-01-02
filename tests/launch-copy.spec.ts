import { test, expect, type Page } from "@playwright/test";

/**
 * The public-launch list, on the running app. Written BEFORE the change.
 *
 * Supabase is stubbed, so this needs no account and touches no data. The dev
 * server has to point at the stub, so it is skipped unless STUB_SUPABASE is set:
 *
 *   VITE_SUPABASE_URL=https://stub.supabase.co VITE_SUPABASE_ANON_KEY=stub npm run dev
 *   STUB_SUPABASE=1 npx playwright test tests/launch-copy.spec.ts --no-deps
 */
test.use({ storageState: { cookies: [], origins: [] } });
test.skip(!process.env.STUB_SUPABASE, "needs a dev server pointed at the stubbed Supabase");

const USER = { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", email: "stub@example.com", created_at: "2026-01-01T00:00:00Z", app_metadata: {}, user_metadata: {} };
const RAW_KEY = "9:00 AM-Breakfast Quest";
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";

/** A promise the test opens when it wants the held requests answered. */
const gate = () => {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => (open = resolve));
  return { open, wait };
};

async function stub(page: Page, { signedIn = false, hold }: { signedIn?: boolean; hold?: { match: RegExp; until: Promise<void> } } = {}) {
  await page.addInitScript(
    ([user, session]) => {
      sessionStorage.setItem("site-lock-session", "true");
      if (session) localStorage.setItem("sb-stub-auth-token", JSON.stringify({ access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user }));
    },
    [USER, signedIn] as const,
  );
  await page.route("https://stub.supabase.co/**", async (route) => {
    const request = route.request();
    const url = request.url();
    if (hold?.match.test(url)) await hold.until;
    const one = (request.headers()["accept"] ?? "").includes("pgrst.object");
    let rows: unknown[] = [];
    if (url.includes("/auth/v1/user")) return route.fulfill({ json: USER });
    if (url.includes("/global_admin_settings")) rows = [{ id: "global", disabled_default_stamps: [], disabled_default_coupons: [], trainer_card_enabled: true, site_lock_enabled: false, last_modified: "2026-01-01T00:00:00Z" }];
    if (url.includes("/profiles")) rows = [{ user_id: USER.id, display_name: "Sam", birthday: "2000-01-01", trainer_name: "Sam", avatar_id: "a", team_id: null, photo_url: null, created_at: USER.created_at, coins: 0, purchases: [], couple_id: null, items: [{ slug: "fire-stone", rarity: "common", source: "shop:fire-stone", at: USER.created_at, qty: 1 }] }];
    if (url.includes("/checkpoint_photos")) rows = [{ photo_id: "p1", user_id: USER.id, checkpoint_id: RAW_KEY, photo_data: PIXEL, storage_url: null, created_at: USER.created_at, caption: null, is_developed: true }];
    if (url.includes("/coupon_achievements")) rows = [{ user_id: USER.id, redeemed_coupon_ids: [1], unlocked_achievements: [], stamps: {}, updated_at: USER.created_at }];
    if (url.includes("/stamps_progress")) rows = [{ user_id: USER.id, stamp_key: RAW_KEY, is_past: true, is_active: false, checked_at: USER.created_at, updated_at: USER.created_at, image_url: null }];
    return route.fulfill({ json: one ? rows[0] ?? null : rows });
  });
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("5 the gallery never captions a photo with its stop's filing name", async ({ page }) => {
  const stops = gate();
  await stub(page, { signedIn: true, hold: { match: /stamps_progress|custom_stamps|admin_settings\?/, until: stops.wait } });
  await page.goto("/");
  const gallery = page.locator("#gallery");
  // The page is drawn again once the account has been read.
  await expect(() => gallery.scrollIntoViewIfNeeded({ timeout: 1000 })).toPass();
  await expect(gallery.getByRole("button", { name: /Turn frame 01 over/ })).toBeVisible();
  await expect(gallery).not.toContainText("9:00 AM-");
  stops.open();
  await expect(gallery.getByRole("button", { name: /Turn frame 01 over/ })).toContainText("Breakfast Quest");
});

test("11 the gallery's envelope counts the photos in plain words", async ({ page }) => {
  await stub(page, { signedIn: true });
  await page.goto("/");
  const envelope = page.locator("#gallery .album-back.mx-auto");
  await expect(() => envelope.scrollIntoViewIfNeeded({ timeout: 1000 })).toPass();
  await expect(envelope).toContainText("Your photos");
  await expect(envelope).toContainText("1 photo");
  await expect(envelope).not.toContainText(/exp|printed|order/i);
});

test("6 Wrapped shows no coupon count until the coupons are in", async ({ page }) => {
  const coupons = gate();
  await stub(page, { signedIn: true, hold: { match: /custom_coupons/, until: coupons.wait } });
  await page.goto("/wrapped");
  const number = page.getByText("Coupons redeemed", { exact: true }).locator("..");
  await expect(page.getByRole("button", { name: "Close" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(number).toBeVisible();
  await page.mouse.move(200, 300);
  await page.mouse.down(); // holds the story on this slide
  await page.waitForTimeout(1500);
  await expect(number).toContainText("–");
  coupons.open();
  await expect(number).toContainText("1");
});

test("2 the Bag calls its covered coupons a surprise", async ({ page }) => {
  await stub(page, { signedIn: true });
  await page.goto("/trainer-card?tab=bag");
  await expect(page.getByRole("button", { name: "Surprise", exact: true })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Teasing");
});

for (const width of [390, 1440]) {
  test.describe(`signed out, ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("7 the Memory Book offers a way in", async ({ page }) => {
      await stub(page);
      await page.goto("/memory-book");
      await page.getByRole("button", { name: "Log in or create an account" }).click();
      await expect(page.getByRole("dialog").getByLabel("Email")).toBeVisible();
      await noOverflow(page);
    });

    test("8 our shop sends a visitor home", async ({ page }) => {
      await stub(page);
      await page.goto("/our-shop");
      await expect(page.getByRole("heading", { name: "Sign in first" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Back to shop" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
      await noOverflow(page);
    });

    test("9, 10 the launch page", async ({ page }) => {
      await stub(page);
      await page.goto("/launch");
      await expect(page.getByRole("link", { name: "Cafés", exact: true }).first()).toBeVisible();
      await expect(page.locator("body")).not.toContainText(/Explore Caf/i);
      await expect(page.locator("body")).toContainText("Our day together.");
      await noOverflow(page);
    });

    test("12 the footer has no version number", async ({ page }) => {
      await stub(page);
      await page.goto("/coupons");
      const footer = page.locator("footer").last();
      await footer.scrollIntoViewIfNeeded();
      await expect(footer).toContainText("Your Special Day");
      await expect(footer).not.toContainText(/v\d+\.\d+/);
      await noOverflow(page);
    });
  });
}
