import { test, expect, type Page } from "@playwright/test";

/**
 * Gifts sent with a diary page, on the running app. Written BEFORE the change.
 *
 * Supabase is stubbed by a small stand-in that remembers what it was sent, so
 * this needs no account and touches no data:
 *
 *   VITE_SUPABASE_URL=https://stub.supabase.co VITE_SUPABASE_ANON_KEY=stub npm run dev
 *   STUB_SUPABASE=1 npx playwright test tests/diary-gifts.spec.ts --no-deps --project=pixel-5
 */
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });
test.skip(!process.env.STUB_SUPABASE, "needs a dev server pointed at the stubbed Supabase");

const ME = "00000000-0000-4000-8000-000000000001";
const THEM = "00000000-0000-4000-8000-000000000002";
const PAIR = "00000000-0000-4000-8000-0000000000aa";
const DAY = "2026-12-20T10:00:00Z";
const USER = { id: ME, aud: "authenticated", role: "authenticated", email: "stub@example.com", created_at: "2026-01-01T00:00:00Z", app_metadata: {}, user_metadata: {} };
const PRICES: Record<string, number> = { daisy: 4, balloon: 6, rose: 8, cake: 12, chocolates: 15, bear: 25, bouquet: 30, globe: 40 };

interface Gift { id: string; entry_id: string | null; gift: string; price: number; sent_at: string; opened_at: string | null; mine: boolean }
interface World {
  coins: number; linked: boolean; entries: Record<string, unknown>[]; gifts: Gift[];
  /** What the next sends answer instead of working. */
  sends: Array<"down" | "short" | "price" | "lost reply">;
  /** False: the database hasn't been given gifts yet. */
  ready: boolean; paid: boolean; openFails: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  calls: Array<{ name: string; body: any }>;
}
const entry = (id: string, user: string, body: string, more = {}) => ({ id, user_id: user, couple_id: PAIR, entry_date: "2026-12-20", title: null, body, mood: null, photos: [], design: null, created_at: DAY, updated_at: DAY, ...more });
const gift = (id: string, entry_id: string | null, key: string, more: Partial<Gift> = {}): Gift => ({ id, entry_id, gift: key, price: PRICES[key], sent_at: DAY, opened_at: null, mine: false, ...more });

async function open(page: Page, over: Partial<World> = {}) {
  const w: World = { coins: 50, linked: true, entries: [entry("e0", THEM, "An older page")], gifts: [], sends: [], ready: true, paid: true, openFails: false, calls: [], ...over };
  await page.addInitScript((user) => {
    sessionStorage.setItem("site-lock-session", "true");
    localStorage.setItem("sb-stub-auth-token", JSON.stringify({ access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user }));
  }, USER);
  const payDay = () => { if (!w.paid) { w.paid = true; w.coins += 3; } };
  await page.route("https://stub.supabase.co/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.postData() ? JSON.parse(request.postData()!) : null;
    const one = (request.headers()["accept"] ?? "").includes("pgrst.object");
    const ok = (json: unknown) => route.fulfill({ json });
    if (url.pathname.includes("/auth/v1/user")) return ok(USER);
    const rpc = url.pathname.split("/rpc/")[1];
    if (rpc) {
      w.calls.push({ name: rpc, body });
      if (rpc === "couple_names") return ok(w.linked ? [{ user_id: ME, name: "Aiman" }, { user_id: THEM, name: "Maya" }] : [{ user_id: ME, name: "Aiman" }]);
      const gifts = ["send_gift_page", "my_diary_gifts", "open_diary_gift"].includes(rpc);
      if (gifts && !w.ready) return route.fulfill({ status: 404, json: { code: "PGRST202", message: "Could not find the function" } });
      if (rpc === "my_diary_gifts") return ok(w.gifts.map((g) => (g.mine || g.opened_at ? g : { ...g, gift: null, price: null })));
      if (rpc === "open_diary_gift") {
        if (w.openFails) return route.abort();
        const g = w.gifts.find((x) => x.id === body.p_id && !x.mine);
        if (!g) return ok(null);
        g.opened_at ??= new Date().toISOString();
        return ok(g.gift);
      }
      if (rpc === "send_gift_page") {
        const how = w.sends.shift();
        if (how === "down") return route.abort();
        if (how === "short" || how === "price") return ok({ status: how, coins: w.coins });
        let row = w.entries.find((e) => e.id === body.p_id);
        if (!row) {
          row = entry(body.p_id, ME, body.p_body, { title: body.p_title, mood: body.p_mood, design: body.p_design, entry_date: body.p_entry_date, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
          w.entries.unshift(row);
          payDay();
          w.coins -= PRICES[body.p_gift];
          w.gifts.unshift(gift(`g-${w.gifts.length + 1}`, body.p_id, body.p_gift, { mine: true, sent_at: new Date().toISOString() }));
        }
        if (how === "lost reply") return route.abort();
        return ok({ status: "sent", entry: row, coins: w.coins });
      }
      return ok(null);
    }
    let rows: unknown[] = [];
    if (url.pathname.includes("/global_admin_settings")) rows = [{ id: "global", disabled_default_stamps: [], disabled_default_coupons: [], trainer_card_enabled: true, site_lock_enabled: false, last_modified: DAY }];
    if (url.pathname.includes("/profiles")) rows = [{ user_id: ME, display_name: "Aiman", birthday: "2000-01-01", trainer_name: "Aiman", avatar_id: "a", team_id: "mystic", photo_url: null, created_at: USER.created_at, coins: w.coins, purchases: [], couple_id: w.linked ? PAIR : null, items: [], diary_seen_at: DAY }];
    if (url.pathname.includes("/couples")) rows = w.linked ? [{ id: PAIR, owner_id: ME, partner_id: THEM, invite_code: "AAAAAA", code_expires_at: DAY, linked_at: DAY }] : [];
    if (url.pathname.endsWith("/diary_entries")) {
      const id = url.searchParams.get("id")?.replace("eq.", "");
      if (request.method() === "POST") {
        w.calls.push({ name: "insert page", body });
        const row = entry(crypto.randomUUID(), ME, body.body, { ...body, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
        w.entries.unshift(row); payDay(); rows = [row];
      } else if (request.method() === "PATCH") {
        w.calls.push({ name: "change page", body });
        const row = w.entries.find((e) => e.id === id); Object.assign(row ?? {}, body); rows = row ? [row] : [];
      } else if (request.method() === "DELETE") {
        w.calls.push({ name: "delete page", body: id });
        rows = w.entries.filter((e) => e.id === id).map((e) => ({ id: e.id }));
        w.entries = w.entries.filter((e) => e.id !== id);
        for (const g of w.gifts.filter((x) => x.entry_id === id)) { if (g.opened_at) g.entry_id = null; else { w.coins += g.price; w.gifts = w.gifts.filter((x) => x !== g); } }
      } else rows = id ? w.entries.filter((e) => e.id === id) : w.entries;
    }
    return ok(one ? rows[0] ?? null : rows);
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/diary");
  await expect(page.getByTestId("diary-page")).toBeVisible();
  if (w.entries.length) await expect(page.getByTestId("diary-entry").first()).toBeVisible();
  return { w, errors, sent: (name: string) => w.calls.filter((c) => c.name === name) };
}

/** Opens the composer and writes a page. */
async function write(page: Page, body = "You fell asleep before the bridge.") {
  await page.getByTestId("diary-new-entry").first().click();
  await page.getByTestId("diary-body").fill(body);
}
const pick = (page: Page, key: string) => page.getByTestId(`gift-pick-${key}`);
/** To the last step, past the half second that guards against a double tap. */
async function toLastStep(page: Page) {
  await page.getByTestId("diary-next").click();
  await expect(page.getByTestId("diary-submit")).toBeVisible();
  await page.waitForTimeout(550);
}
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test("1 the eight gifts are on offer while writing, with prices and what you have", async ({ page }) => {
  await open(page);
  await write(page);
  const picker = page.getByTestId("gift-picker");
  await expect(picker).toContainText("Add a gift (optional)");
  await expect(picker).toContainText("You have 50");
  await expect(picker.getByRole("button", { name: /coins/ })).toHaveCount(8);
  for (const [name, price] of [["Daisy", 4], ["Rose", 8], ["Snow globe", 40]]) await expect(picker.getByRole("button", { name: `${name}, ${price} coins` })).toBeVisible();
  for (const b of await picker.getByRole("button", { name: /coins/ }).all()) { const box = (await b.boundingBox())!; expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44); }
  await noOverflow(page);
});

test("2 a gift can be chosen, changed and taken off again", async ({ page }) => {
  await open(page);
  await write(page);
  await expect(page.getByTestId("gift-none")).toHaveCount(0);
  await pick(page, "rose").click();
  await expect(pick(page, "rose")).toHaveAttribute("aria-pressed", "true");
  await pick(page, "cake").click();
  await expect(pick(page, "rose")).toHaveAttribute("aria-pressed", "false");
  await expect(pick(page, "cake")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("gift-none").click();
  await expect(pick(page, "cake")).toHaveAttribute("aria-pressed", "false");
  await toLastStep(page);
  await expect(page.getByTestId("gift-receipt")).toHaveCount(0);
  await expect(page.getByTestId("diary-submit")).toHaveText("Send it");
});

test("3 the last step shows the cost, then the page and the coins go together", async ({ page }) => {
  const { w, sent, errors } = await open(page);
  await write(page);
  await page.getByTestId("diary-title").fill("The long way home");
  await page.getByTestId("postcard-pick-seaside").click();
  await pick(page, "rose").click();
  await toLastStep(page);
  const receipt = page.getByTestId("gift-receipt");
  await expect(receipt).toContainText("Rose");
  await expect(receipt).toContainText("Coins left after this");
  await expect(receipt).toContainText("42");
  await expect(receipt).toContainText("your coins come back");
  await expect(page.getByTestId("diary-submit")).toHaveText("Send it for 8 coins");
  await page.getByTestId("diary-submit").click();
  await expect(page.getByTestId("diary-composer")).toBeHidden();
  expect(sent("send_gift_page")).toHaveLength(1);
  expect(sent("insert page")).toHaveLength(0);
  const { p_id, p_entry_date, ...rest } = sent("send_gift_page")[0].body;
  expect(p_id).toMatch(/^[0-9a-f-]{36}$/);
  expect(p_entry_date).toMatch(/^\d{4}-\d\d-\d\d$/);
  expect(rest).toEqual({ p_title: "The long way home", p_body: "You fell asleep before the bridge.", p_mood: null, p_design: "seaside", p_gift: "rose", p_price: 8 });
  expect(w.coins).toBe(42);
  const card = page.getByTestId("diary-entry").first();
  await expect(card.getByTestId("page-gift")).toContainText("Rose");
  await expect(card.getByTestId("page-gift")).toContainText("Maya hasn't opened it yet");
  await write(page, "another");
  await expect(page.getByTestId("gift-picker")).toContainText("You have 42");
  expect(errors).toEqual([]);
});

test("4 a page without a gift is saved as it always was", async ({ page }) => {
  const { sent, w } = await open(page);
  await write(page);
  await toLastStep(page);
  await page.getByTestId("diary-submit").click();
  await expect(page.getByTestId("diary-composer")).toBeHidden();
  expect(sent("insert page")).toHaveLength(1);
  expect(sent("send_gift_page")).toHaveLength(0);
  expect(w.coins).toBe(50);
  await expect(page.getByTestId("page-gift")).toHaveCount(0);
});

test("5 a gift you can't afford says how many coins are missing, and can't be picked", async ({ page }) => {
  await open(page, { coins: 28 });
  await write(page);
  await expect(pick(page, "globe")).toContainText("12 more");
  // Forced, because it is marked as not available; so wait for the sheet to stop moving first.
  await pick(page, "globe").scrollIntoViewIfNeeded();
  await pick(page, "globe").click({ force: true });
  await expect(pick(page, "globe")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("gift-note")).toContainText("12 more coins");
  await pick(page, "bear").click();
  await expect(pick(page, "bear")).toHaveAttribute("aria-pressed", "true");
});

test("6 with no partner yet there's nothing to buy, only a way to link one", async ({ page }) => {
  const { sent } = await open(page, { linked: false, entries: [] });
  await write(page);
  await expect(page.getByTestId("gift-picker")).toContainText("Link your partner to send a gift");
  await expect(page.getByTestId("gift-picker").getByRole("link", { name: "Link your partner to send a gift" })).toHaveAttribute("href", "/partner");
  await expect(page.getByTestId("gift-picker").getByRole("button", { name: /coins/ })).toHaveCount(0);
  await toLastStep(page);
  await page.getByTestId("diary-submit").click();
  await expect(page.getByTestId("diary-composer")).toBeHidden();
  expect(sent("insert page")).toHaveLength(1);
});

test("7 no signal: the words stay, and trying again sends the same page once", async ({ page }) => {
  const { w, sent } = await open(page, { sends: ["down", "lost reply"] });
  await write(page);
  await pick(page, "rose").click();
  await toLastStep(page);
  await page.getByTestId("diary-submit").click();
  await expect(page.getByTestId("diary-error")).toContainText("trying again never pays twice");
  expect(w.coins).toBe(50);
  // This one arrives, but the answer is lost on the way back.
  await page.getByTestId("diary-submit").click();
  await expect.poll(() => sent("send_gift_page").length).toBe(2);
  await expect(page.getByTestId("diary-error")).toBeVisible();
  await page.getByTestId("diary-back").click();
  await expect(page.getByTestId("diary-body")).toHaveValue("You fell asleep before the bridge.");
  await expect(pick(page, "rose")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("diary-body").fill("You fell asleep before the bridge. Again.");
  await toLastStep(page);
  await page.getByTestId("diary-submit").click();
  await expect(page.getByTestId("diary-composer")).toBeHidden();
  expect(new Set(sent("send_gift_page").map((c) => c.body.p_id)).size).toBe(1);
  expect(w.coins).toBe(42);
  expect(w.gifts).toHaveLength(1);
  // The words changed between the tries, so the page has the newest ones.
  await expect(page.getByTestId("diary-entry").first()).toContainText("Again.");
});

test("8 the server's no is passed on in plain words, and nothing closes", async ({ page }) => {
  await open(page, { sends: ["short", "price"] });
  await write(page);
  await pick(page, "rose").click();
  await toLastStep(page);
  await page.getByTestId("diary-submit").click();
  await expect(page.getByTestId("diary-error")).toContainText("enough coins");
  await page.getByTestId("diary-submit").click();
  await expect(page.getByTestId("diary-error")).toContainText("price");
  await expect(page.getByTestId("diary-composer")).toBeVisible();
});

test("9 it arrives wrapped, and one tap opens it", async ({ page }) => {
  const { w, errors } = await open(page, { entries: [entry("e1", THEM, "For you")], gifts: [gift("g1", "e1", "bear")] });
  const on = page.getByTestId("page-gift");
  await expect(on).toContainText("A gift came with this");
  await expect(page.locator("body")).not.toContainText(/teddy bear/i);
  await on.getByRole("button", { name: "Open it" }).click();
  const shown = page.getByRole("dialog", { name: "A teddy bear" });
  await expect(shown).toBeVisible();
  await expect(shown).toContainText("For Aiman, from Maya");
  expect(w.gifts[0].opened_at).not.toBeNull();
  await noOverflow(page);
  await shown.getByRole("button", { name: "Put it on the shelf" }).click();
  await expect(page.getByTestId("gift-shelf")).toBeVisible();
  await expect(page.getByTestId("gift-shelf")).toContainText("Teddy bear");
  await page.keyboard.press("Escape");
  await expect(on).toContainText("Teddy bear");
  await expect(on.getByRole("button", { name: "Open it" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("10 a gift that won't open stays wrapped and says so", async ({ page }) => {
  await open(page, { entries: [entry("e1", THEM, "For you")], gifts: [gift("g1", "e1", "bear")], openFails: true });
  await page.getByTestId("page-gift").getByRole("button", { name: "Open it" }).click();
  await expect(page.getByText("That wouldn't open. Try again in a moment.")).toBeVisible();
  await expect(page.getByTestId("page-gift")).toContainText("A gift came with this");
});

test("11 the sender sees when it was opened", async ({ page }) => {
  await open(page, { entries: [entry("e1", ME, "From me")], gifts: [gift("g1", "e1", "rose", { mine: true, opened_at: "2026-12-21T12:14:00Z" })] });
  await expect(page.getByTestId("page-gift")).toContainText(/Maya opened it on 21 Dec/);
});

test("12 rewriting a page leaves its gift alone", async ({ page }) => {
  const { sent } = await open(page, { entries: [entry("e1", ME, "From me")], gifts: [gift("g1", "e1", "rose", { mine: true })] });
  await page.getByTestId("diary-edit").click();
  await expect(page.getByTestId("diary-body")).toHaveValue("From me");
  await expect(page.getByTestId("gift-picker")).toHaveCount(0);
  await page.getByTestId("diary-body").fill("New words");
  await toLastStep(page);
  await expect(page.getByTestId("diary-submit")).toHaveText("Save the rewrite");
  await page.getByTestId("diary-submit").click();
  await expect(page.getByTestId("diary-composer")).toBeHidden();
  expect(sent("change page").length).toBeGreaterThan(0);
  await expect(page.getByTestId("page-gift")).toContainText("Rose");
});

test("13 tearing out a page says what happens to the gift, opened or not", async ({ page }) => {
  const { w } = await open(page, {
    entries: [entry("e1", ME, "Wrapped one"), entry("e2", ME, "Opened one")],
    gifts: [gift("g1", "e1", "rose", { mine: true }), gift("g2", "e2", "cake", { mine: true, opened_at: DAY })],
  });
  await page.locator('[data-entry-id="e2"]').getByTestId("diary-delete").click();
  await expect(page.getByRole("alertdialog")).toContainText("Maya has opened the gift, so it stays with them");
  await page.getByRole("button", { name: "Keep it" }).click();
  await page.locator('[data-entry-id="e1"]').getByTestId("diary-delete").click();
  await expect(page.getByRole("alertdialog")).toContainText("The gift hasn't been opened, so your 8 coins come back");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.locator('[data-entry-id="e1"]')).toHaveCount(0);
  expect(w.coins).toBe(58);
  await write(page);
  await expect(page.getByTestId("gift-picker")).toContainText("You have 58");
});

test("14 the shelf keeps what you got and what you gave", async ({ page }) => {
  await open(page, {
    entries: [entry("e1", THEM, "Our usual table", { title: "Our usual table" }), entry("e2", ME, "mine")],
    gifts: [gift("g1", "e1", "rose", { opened_at: DAY }), gift("g2", null, "globe", { opened_at: DAY, sent_at: "2026-12-14T10:00:00Z" }), gift("g3", "e2", "daisy", { mine: true })],
  });
  await page.getByTestId("gift-shelf-open").click();
  const shelf = page.getByTestId("gift-shelf");
  await expect(shelf.getByTestId("shelf-gift")).toHaveCount(2);
  await expect(shelf).toContainText("Came with “Our usual table”");
  await shelf.getByRole("button", { name: /Snow globe/ }).click();
  await expect(shelf).toContainText("14 Dec 2026");
  await expect(shelf).toContainText("Its page has been torn out");
  await shelf.getByRole("button", { name: "From you" }).click();
  await expect(shelf.getByTestId("shelf-gift")).toHaveCount(1);
  await expect(shelf).toContainText("Daisy");
  await shelf.getByRole("button", { name: "From Maya" }).click();
  await shelf.getByRole("button", { name: /Rose/ }).click();
  await shelf.getByRole("button", { name: "Read that page" }).click();
  await expect(shelf).toBeHidden();
  await expect(page.locator('[data-entry-id="e1"]')).toBeInViewport();
});

test("15 with no gifts yet there's no shelf to open", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("gift-shelf-open")).toHaveCount(0);
});

test("16 the day's first page pays 3 coins and says so, once", async ({ page }) => {
  await open(page, { paid: false });
  await write(page);
  await toLastStep(page);
  await page.getByTestId("diary-submit").click();
  await expect(page.getByText("3 coins for today's page")).toBeVisible();
  await write(page, "second");
  await expect(page.getByTestId("gift-picker")).toContainText("You have 53");
  await pick(page, "daisy").click();
  await toLastStep(page);
  await page.getByTestId("diary-submit").click();
  await expect(page.getByTestId("diary-composer")).toBeHidden();
  await write(page, "third");
  await expect(page.getByTestId("gift-picker")).toContainText("You have 49");
});

test("17 before the database has gifts, the diary is as it was", async ({ page }) => {
  const { sent, errors } = await open(page, { ready: false });
  await expect(page.getByTestId("diary-entry")).toHaveCount(1);
  await write(page);
  await expect(page.getByTestId("gift-picker")).toHaveCount(0);
  await toLastStep(page);
  await page.getByTestId("diary-submit").click();
  await expect(page.getByTestId("diary-composer")).toBeHidden();
  expect(sent("insert page")).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("18 a photo goes with a gift page too", async ({ page }) => {
  const { sent } = await open(page);
  await page.route("https://stub.supabase.co/storage/**", (r) => r.fulfill({ json: { Key: "k", path: "p", Id: "i" } }));
  await write(page);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await page.getByTestId("diary-composer").locator('input[type="file"]').first().setInputFiles({ name: "a.png", mimeType: "image/png", buffer: png });
  await pick(page, "rose").click();
  await toLastStep(page);
  await page.getByTestId("diary-submit").click();
  await expect(page.getByTestId("diary-composer")).toBeHidden();
  expect(sent("change page").some((c) => c.body.photos?.length === 1)).toBe(true);
});

for (const width of [320, 1280]) {
  test(`19 nothing sticks out at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, { entries: [entry("e1", THEM, "For you")], gifts: [gift("g1", "e1", "chocolates")] });
    await noOverflow(page);
    await write(page);
    await pick(page, "chocolates").click();
    for (const b of await page.getByTestId("gift-picker").getByRole("button", { name: /coins/ }).all()) expect(await b.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await toLastStep(page);
    await noOverflow(page);
    await page.keyboard.press("Escape");
    await page.getByTestId("page-gift").getByRole("button", { name: "Open it" }).click();
    await expect(page.getByRole("dialog", { name: "A box of chocolates" })).toBeVisible();
    await noOverflow(page);
    await page.getByRole("button", { name: "Put it on the shelf" }).click();
    await noOverflow(page);
  });
}
