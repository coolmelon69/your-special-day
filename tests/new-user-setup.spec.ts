import { test, expect, type Locator, type Page } from "@playwright/test";

/**
 * A new account from its first screen to the last setup step, on the running
 * app. Written BEFORE the change, from the 16 screens in "new-user setup flow"
 * and the "Ticket deck" picture. The numbers in the names are those screens'.
 *
 * Supabase is a small made-up database here, so this needs no account and
 * touches no data. The dev server has to point at it:
 *
 *   VITE_SUPABASE_URL=https://stub.supabase.co VITE_SUPABASE_ANON_KEY=stub npm run dev
 *   STUB_SUPABASE=1 npx playwright test tests/new-user-setup.spec.ts --no-deps
 */
test.use({
  storageState: { cookies: [], origins: [] },
  viewport: { width: 390, height: 844 },
  permissions: ["clipboard-read", "clipboard-write"],
  timezoneId: "Asia/Kuala_Lumpur",
  locale: "en-US",
});
test.skip(!process.env.STUB_SUPABASE, "needs a dev server pointed at the stubbed Supabase");

const ME = "00000000-0000-4000-8000-000000000001";
const THEM = "00000000-0000-4000-8000-000000000002";
const COUPLE = "00000000-0000-4000-8000-0000000000cc";
const OLD = "2026-01-01T00:00:00Z";
const NEW = "2027-06-01T00:00:00Z";
const LINKED = "2027-01-02T04:00:00Z";
const EXAMPLES = ["Breakfast Quest", "Flower Gathering", "Feast Time", "Memory Capture", "Melody Hour", "Starlight Banquet"];
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
type Row = Record<string, unknown>;

interface World {
  /** When the account was made. */
  signedUp?: string;
  /** False: nobody is signed in. */
  signedIn?: boolean;
  /** The name on their card. Null: setup hasn't been done. */
  name?: string | null;
  /** Who set the couple up, when they're linked. */
  linkedTo?: { name: string; iRunIt: boolean };
  /** Titles of stops they added. */
  stops?: string[];
  /** Keys of the stops checked in at. */
  stamps?: string[];
  photos?: number;
  cafes?: number;
  /** The examples hidden for everybody who hasn't chosen. Live, that is all six. */
  hiddenForAll?: string[];
  /** Tables and functions that answer with an error. */
  broken?: string[];
  path?: string;
}

/** Opens the site as that person. `db` is what the made-up database holds, `sent` what the site wrote to it. */
async function open(page: Page, world: World = {}) {
  const { signedUp = NEW, signedIn = true, name = "Aina", linkedTo, stops = [], stamps = [], photos = 0, cafes = 0, hiddenForAll = EXAMPLES, path = "/" } = world;
  const user = { id: ME, aud: "authenticated", role: "authenticated", email: "stub@example.com", created_at: signedUp, app_metadata: {}, user_metadata: {}, identities: [] };
  const session = { access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user };
  const broken = new Set(world.broken ?? []);
  const coupleId = linkedTo ? COUPLE : null;
  const profile = (id: string, display: string): Row => ({
    user_id: id, display_name: display, birthday: null, trainer_name: "Star Hopper", avatar_id: "pikachu", team_id: "valor", photo_url: null,
    created_at: signedUp, items: [], coins: 0, purchases: [], card_material: null, card_frame: null, card_title: null, couple_id: coupleId, diary_seen_at: null,
  });
  const db: Record<string, Row[]> = {
    global_admin_settings: [{ id: "global", disabled_default_stamps: hiddenForAll, disabled_default_coupons: [2, 3], trainer_card_enabled: true, site_lock_enabled: false, last_modified: OLD }],
    profiles: name === null ? [] : [profile(ME, name)],
    couples: linkedTo
      ? [{ id: COUPLE, owner_id: linkedTo.iRunIt ? ME : THEM, partner_id: linkedTo.iRunIt ? THEM : ME, invite_code: "ABC234", code_expires_at: OLD, linked_at: LINKED, created_at: OLD }]
      : [],
    couple_settings: [],
    custom_stamps: stops.map((title, i) => ({ id: `s${i}`, user_id: ME, couple_id: coupleId, time: `${i + 1}:00 PM`, title, description: "x", sprite: "coffee", is_active: false, is_past: false, hidden: false, location: null, stamp_key: null, created_at: OLD, updated_at: OLD })),
    stamps_progress: stamps.map((key) => ({ user_id: ME, couple_id: coupleId, stamp_key: key, is_past: true, is_active: false, checked_at: NEW, image_url: null, updated_at: NEW })),
    checkpoint_photos: Array.from({ length: photos }, (_, i) => ({ photo_id: `p${i}`, user_id: ME, couple_id: coupleId, checkpoint_id: stamps[0] ?? "x", photo_data: PIXEL, storage_url: null, created_at: NEW, caption: null, is_developed: true })),
    cafe_categories: cafes ? [{ id: "c1", user_id: ME, couple_id: coupleId, name: "Matcha", slug: "matcha", icon: "M", sort_order: 0, created_at: OLD }] : [],
    cafe_places: Array.from({ length: cafes }, (_, i) => ({ id: `f${i}`, category_id: "c1", user_id: ME, couple_id: coupleId, name: `Cafe ${i}`, status: "wishlist", area: null, rating_him: null, rating_her: null, created_at: OLD })),
  };
  const sent: { to: string; body: Row }[] = [];
  const problems: string[] = [];
  const other = linkedTo?.name ?? "Aina";

  const rpc: Record<string, (args: Row) => unknown> = {
    my_couple_settings: () => db.couple_settings[0] ?? null,
    create_invite: () => {
      if (!db.couples.length) db.couples.push({ id: COUPLE, owner_id: ME, partner_id: null, invite_code: "K7M4QP", code_expires_at: new Date(Date.now() + 7 * 86_400_000 - 1000).toISOString(), linked_at: null, created_at: NEW });
      return "K7M4QP";
    },
    invite_from: ({ p_code }) => (p_code === "K7M4QP" ? "Aina" : null),
    redeem_invite: ({ p_code }) => {
      if (p_code !== "K7M4QP") return "not_found";
      db.couples = [{ id: COUPLE, owner_id: THEM, partner_id: ME, invite_code: "K7M4QP", code_expires_at: OLD, linked_at: LINKED, created_at: NEW }];
      db.profiles[0].couple_id = COUPLE;
      return "linked";
    },
    partner_name: () => (db.couples[0]?.partner_id ? other : null),
  };

  page.on("console", (message) => {
    const text = message.text() + message.location().url;
    if (["error", "warning"].includes(message.type()) && !/fonts\.g|ERR_|React Router Future|WebSocket|realtime/.test(text)) problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.addInitScript((saved) => {
    sessionStorage.setItem("site-lock-session", "true");
    if (saved && !localStorage.getItem("sb-stub-auth-token")) localStorage.setItem("sb-stub-auth-token", JSON.stringify(saved));
  }, signedIn ? session : null);
  await page.route("https://stub.supabase.co/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const auth = url.pathname.match(/\/auth\/v1\/(\w+)/)?.[1];
    if (auth) return route.fulfill({ json: auth === "token" ? session : user });
    const called = url.pathname.match(/\/rpc\/(\w+)/)?.[1];
    const table = url.pathname.split("/").pop()!;
    const body = (request.postDataJSON() ?? {}) as Row | Row[];
    if (broken.has(called ?? table)) return route.fulfill({ status: 400, json: { code: "XX000", message: "made to fail" } });
    if (called) {
      sent.push({ to: called, body: body as Row });
      return route.fulfill({ json: rpc[called]?.(body as Row) ?? null });
    }
    if (request.method() !== "GET") {
      for (const row of [body].flat()) {
        sent.push({ to: table, body: row });
        const rows = (db[table] ??= []);
        const mine = rows.find((r) => (row.id ? r.id === row.id : row.owner_id ? r.owner_id === row.owner_id : row.user_id && table === "profiles" && r.user_id === row.user_id));
        if (mine) Object.assign(mine, row);
        else rows.push(table === "profiles" ? { ...profile(ME, ""), ...row } : { id: `new-${rows.length}`, created_at: NEW, ...row });
      }
      const made = db[table].slice(-1);
      return route.fulfill({ status: 201, json: (request.headers()["accept"] ?? "").includes("pgrst.object") ? made[0] : made });
    }
    const rows = db[table] ?? [];
    const one = (request.headers()["accept"] ?? "").includes("pgrst.object");
    return route.fulfill({ json: one ? rows[0] ?? null : rows });
  });
  await page.goto(path);
  await page.locator("h1, h2, main:not([aria-busy])").first().waitFor();
  return { db, sent, problems, broken };
}

const heading = (page: Page, name: string | RegExp) => page.getByRole("heading", { name });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const card = (page: Page) => page.getByTestId("start-here");
const ticket = (page: Page) => page.getByTestId("start-ticket");
const path = (page: Page) => page.evaluate(() => location.pathname + location.search + location.hash);
const CHECKED_IN = { stops: ["Our bench"], stamps: ["1:00 PM-Our bench"] };
/** What the phone remembers about the steps. */
const onPhone = (page: Page, marks: Row) =>
  page.addInitScript(([id, saved]) => { if (!localStorage.getItem(`start-here:${id}`)) localStorage.setItem(`start-here:${id}`, JSON.stringify(saved)); }, [ME, marks] as const);

const fillNames = async (page: Page) => {
  await page.getByLabel("Your name").fill("Aina");
  await page.getByLabel("Card nickname").fill("Star Hopper");
};
const finishSetup = async (page: Page) => {
  await fillNames(page);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Finish setup" }).click();
};

test.describe("your profile", () => {
  test("01 asks for the name and the nickname on one screen, and needs both", async ({ page }) => {
    await open(page, { name: null });
    await expect(heading(page, "What should we call you?")).toBeVisible();
    await expect(page.getByText("1 / 2")).toBeVisible();
    await expect(page.getByText("Only you and your partner see it.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Privacy and deleting your account" })).toHaveAttribute("href", "/privacy");
    const next = page.getByRole("button", { name: "Next" });
    await expect(next).toBeDisabled();
    await page.getByLabel("Your name").fill("Aina");
    await expect(next).toBeDisabled();
    await page.getByLabel("Card nickname").fill("   ");
    await expect(next).toBeDisabled();
    await page.getByLabel("Card nickname").fill("Star Hopper");
    await next.click();
    await expect(heading(page, "Pick a buddy and a team")).toBeVisible();
    await expect(page.getByText("2 / 2")).toBeVisible();
  });

  test("02 finishes with no birthday, and saves the buddy and the team", async ({ page }) => {
    const { sent } = await open(page, { name: null });
    await fillNames(page);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByRole("button", { name: "Sparky" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Whiskers" }).click();
    await page.getByRole("button", { name: /Team Mystic/ }).click();
    await expect(page.getByRole("button", { name: /Team Valor/ })).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByLabel(/^Birthday/)).toHaveValue("");
    await page.getByRole("button", { name: "Finish setup" }).click();
    await expect(heading(page, "Planning with someone?")).toBeVisible();
    const made = sent.filter((s) => s.to === "profiles");
    expect(made).toHaveLength(1);
    expect(made[0].body).toMatchObject({ display_name: "Aina", trainer_name: "Star Hopper", avatar_id: "meowth", team_id: "mystic", birthday: null });
  });

  test("02 refuses a birthday that hasn't happened, and keeps the answers on Back and on a reload", async ({ page }) => {
    await open(page, { name: null });
    await fillNames(page);
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel(/^Birthday/).fill("2999-01-01");
    await expect(page.getByText("That date hasn't happened yet. Check the year.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Finish setup" })).toBeDisabled();
    await page.getByLabel(/^Birthday/).fill("2000-02-03");
    await page.getByRole("button", { name: "Ember" }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByLabel("Your name")).toHaveValue("Aina");
    await page.getByRole("button", { name: "Next" }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: "Ember" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel(/^Birthday/)).toHaveValue("2000-02-03");
  });

  test("02 a half-finished setup from the old six screens still opens", async ({ page }) => {
    await page.addInitScript((id) => sessionStorage.setItem(`trainer-setup:${id}`, JSON.stringify({ index: 4, displayName: "Aina", trainerName: "Star Hopper" })), ME);
    await open(page, { name: null });
    await expect(heading(page, "Pick a buddy and a team")).toBeVisible();
  });

  test("02 a save that fails says so, and the next try works", async ({ page }) => {
    const { broken } = await open(page, { name: null });
    await fillNames(page);
    await page.getByRole("button", { name: "Next" }).click();
    broken.add("profiles");
    await page.getByRole("button", { name: "Finish setup" }).click();
    await expect(page.getByRole("alert")).toContainText("We couldn't save your trainer card");
    broken.delete("profiles");
    await page.getByRole("button", { name: "Finish setup" }).click();
    await expect(heading(page, "Planning with someone?")).toBeVisible();
  });

  test("01 what it promises is true: name, nickname, buddy and birthday can be changed on the Profile", async ({ page }) => {
    const { db } = await open(page, { path: "/trainer-card" });
    await page.getByRole("button", { name: "Edit your details" }).click();
    await expect(page.getByLabel("Your name")).toHaveValue("Aina");
    await page.getByLabel("Your name").fill("Aina R");
    await page.getByLabel("Card nickname").fill("Moon Hopper");
    await page.getByRole("button", { name: "Puff" }).click();
    await page.getByLabel(/^Birthday/).fill("2000-02-03");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Edit your details" })).toBeVisible();
    expect(db.profiles[0]).toMatchObject({ display_name: "Aina R", trainer_name: "Moon Hopper", avatar_id: "jigglypuff", birthday: "2000-02-03", team_id: "valor" });
    await expect(page.locator("main")).toContainText("Moon Hopper");
  });
});

test.describe("the examples", () => {
  test("are hidden for a new account, whatever the site's own switch says", async ({ page }) => {
    const { db } = await open(page, { name: null, hiddenForAll: [] });
    await finishSetup(page);
    await expect(heading(page, "Planning with someone?")).toBeVisible();
    expect(db.couple_settings).toHaveLength(1);
    expect(db.couple_settings[0]).toMatchObject({ owner_id: ME, disabled_default_stamps: EXAMPLES });
    // Only that one thing was chosen for them.
    expect(db.couple_settings[0]).not.toHaveProperty("disabled_default_coupons");
    expect(db.couple_settings[0]).not.toHaveProperty("trainer_card_enabled");
    await page.getByRole("button", { name: "Skip for now, I'll stay solo" }).click();
    await page.goto("/stamps");
    await expect(heading(page, "Your stops")).toBeVisible();
  });

  test("stay as they are for an account from before, and nothing of theirs is written", async ({ page }) => {
    const { sent } = await open(page, { signedUp: OLD, hiddenForAll: [], path: "/stamps" });
    await expect(page.locator("main")).toContainText("Breakfast Quest");
    await expect(heading(page, "Your stops")).toHaveCount(0);
    expect(sent.filter((s) => s.to === "couple_settings")).toEqual([]);
  });
});

test.describe("the invite", () => {
  test("03 offers both ways and a way past, once the profile is saved", async ({ page }) => {
    await open(page, { name: null });
    await finishSetup(page);
    await expect(heading(page, "Planning with someone?")).toBeVisible();
    await expect(page.getByText("You're set up, Aina")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Make an invite/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Enter a code/ })).toBeVisible();
    await page.getByRole("button", { name: "Skip for now, I'll stay solo" }).click();
    await expect(card(page)).toContainText("2 of 8 done");
    // "For now": the step is still there to do.
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(ticket(page)).toContainText("Invite your partner");
    await expect(ticket(page)).not.toContainText("Skipped");
  });

  test("04 shows the code, the link and what linking does, and copies both", async ({ page }) => {
    await open(page, { name: null });
    await finishSetup(page);
    await page.getByRole("button", { name: /^Make an invite/ }).click();
    await expect(heading(page, "Send this to your partner")).toBeVisible();
    await expect(page.getByText("K7M-4QP")).toBeVisible();
    await expect(page.getByText("Expires in 7 days")).toBeVisible();
    await expect(page.getByTestId("invite-link")).toHaveText(/localhost:\d+\/\?invite=K7M4QP$/);
    // The one who joins loses what they made alone, and that has to be said before it's sent.
    await expect(page.locator("main")).toContainText(/deleted/);
    await page.getByRole("button", { name: "Copy code" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("K7M-4QP");
    await page.getByRole("button", { name: "Copy link" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^https?:\/\/.*\/\?invite=K7M4QP$/);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(heading(page, "Planning with someone?")).toBeVisible();
    await page.getByRole("button", { name: /^Make an invite/ }).click();
    await page.getByRole("button", { name: "Done, go to Home" }).click();
    await expect(card(page)).toBeVisible();
  });

  test("04 Share opens the phone's own share sheet, and copies the link where there is none", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { configurable: true, value: async (what: unknown) => { (window as unknown as { shared: unknown }).shared = what; } });
    });
    await open(page, { path: "/partner?do=invite" });
    await page.getByRole("button", { name: "Share invite link" }).click();
    const shared = await page.evaluate(() => (window as unknown as { shared: { url: string } }).shared);
    expect(shared.url).toMatch(/\/\?invite=K7M4QP$/);
    await page.evaluate(() => Object.defineProperty(navigator, "share", { configurable: true, value: undefined }));
    await page.getByRole("button", { name: "Share invite link" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/\?invite=K7M4QP$/);
  });

  test("04 stays up when they come back from sending it in another app", async ({ page }) => {
    await open(page, { name: null });
    await finishSetup(page);
    await page.getByRole("button", { name: /^Make an invite/ }).click();
    await expect(page.getByText("K7M-4QP")).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(500);
    await expect(page.getByText("K7M-4QP")).toBeVisible();
  });

  test("04 a code that can't be made says so, with a way to try again", async ({ page }) => {
    const { broken } = await open(page, { broken: ["create_invite"], path: "/partner?do=invite" });
    await expect(page.getByRole("alert")).toContainText("We couldn't make your invite");
    broken.delete("create_invite");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("K7M-4QP")).toBeVisible();
  });
});

test.describe("linking", () => {
  test("09 the link leads through setup straight to Link with Aina?", async ({ page }) => {
    const { sent } = await open(page, { name: null, path: "/?invite=K7M4QP" });
    await finishSetup(page);
    await expect(heading(page, "Link with Aina?")).toBeVisible();
    await expect(page.getByText("Aina invited you")).toBeVisible();
    await expect(page.getByText("Invite code K7M-4QP · from Aina's link")).toBeVisible();
    expect(sent.some((s) => s.to === "redeem_invite")).toBe(false);
  });

  test("09 says everything that linking deletes and keeps, before the button", async ({ page }) => {
    await open(page, { path: "/?invite=K7M4QP" });
    await expect(heading(page, "Link with Aina?")).toBeVisible();
    const words = (await page.locator("main").innerText()).replace(/\s+/g, " ");
    for (const part of [
      "You join Aina's day. Their stops, stamps, coupons, diary and photos become yours too, and new ones are shared.",
      "Your bag, coins and trainer card stay yours. You're still two separate trainers.",
      "Linking is permanent.",
      "is deleted when you join",
      "stops, stamps, coupons, photos and cafés",
      "To keep yours, send them your code instead.",
      "Diary pages you wrote before linking aren't deleted",
    ]) expect(words).toContain(part);
    expect(words).not.toMatch(/\b(her|hers|his|she|he)\b/i);
  });

  test("09 Yes links them, and 10 is what they see next", async ({ page }) => {
    const { sent } = await open(page, { name: "Hafiz", path: "/?invite=K7M4QP" });
    await page.getByRole("button", { name: "Yes, link with Aina" }).click();
    await expect(heading(page, "Partner and coins")).toBeVisible();
    await expect(page.getByText("Linked with Aina")).toBeVisible();
    expect(sent.filter((s) => s.to === "redeem_invite").map((s) => s.body)).toEqual([{ p_code: "K7M4QP" }]);
  });

  test("09 Not yet links nothing and keeps the code for later", async ({ page }) => {
    const { sent } = await open(page, { name: null, path: "/?invite=K7M4QP" });
    await finishSetup(page);
    await page.getByRole("button", { name: "Not yet" }).click();
    await expect(card(page)).toBeVisible();
    expect(sent.some((s) => s.to === "redeem_invite")).toBe(false);
    await page.goto("/partner?do=code");
    await expect(page.getByLabel("Invite code")).toHaveValue("K7M-4QP");
  });

  test("09 a code typed in by hand gets the same screen, and doesn't claim to come from a link", async ({ page }) => {
    await open(page, { path: "/partner" });
    await page.getByRole("button", { name: /^Enter a code/ }).click();
    const go = page.getByRole("button", { name: "Continue" });
    await expect(go).toBeDisabled();
    await page.getByLabel("Invite code").fill("k7m 4qp");
    await go.click();
    await expect(heading(page, "Link with Aina?")).toBeVisible();
    await expect(page.getByText(/from Aina's link/)).toHaveCount(0);
  });

  test("09 a wrong code says so and links nothing", async ({ page }) => {
    await open(page, { path: "/partner?do=code" });
    await page.getByLabel("Invite code").fill("ZZZ999");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: /^Yes, link/ }).click();
    await expect(page.getByRole("alert")).toContainText("That code doesn't match anything");
    await expect(page.getByLabel("Invite code")).toHaveValue("ZZZ-999");
  });

  test("09 still works before the database can say whose code it is", async ({ page }) => {
    await open(page, { broken: ["invite_from"], path: "/?invite=K7M4QP" });
    await expect(heading(page, "Link with your partner?")).toBeVisible();
    await expect(page.getByText("You join your partner's day.")).toBeVisible();
    await page.getByRole("button", { name: "Yes, link with your partner" }).click();
    await expect(heading(page, "Partner and coins")).toBeVisible();
  });

  test("10 the linked screen has the date, both names and the way back", async ({ page }) => {
    await open(page, { name: "Hafiz", linkedTo: { name: "Aina", iRunIt: false }, path: "/trainer-card" });
    await page.getByRole("link", { name: /Linked with Aina/ }).click();
    await expect(heading(page, "Partner and coins")).toBeVisible();
    await expect(page.getByText(/^Since January 2, 2027\. You share stamps, coupons, photos and the timeline\.$/)).toBeVisible();
    await expect(page.getByText("Aina and Hafiz each keep their own team, coins and trainer card.")).toBeVisible();
    await page.getByRole("link", { name: "Profile" }).first().click();
    await expect.poll(() => path(page)).toBe("/trainer-card");
  });

  test("the Profile of someone with no partner offers both ways", async ({ page }) => {
    await open(page, { path: "/trainer-card" });
    await page.getByRole("button", { name: /^Make an invite/ }).click();
    await expect(heading(page, "Send this to your partner")).toBeVisible();
  });

  test("signed out, /partner asks them to log in", async ({ page }) => {
    await open(page, { signedIn: false, path: "/partner" });
    await expect(page.getByRole("button", { name: "Log in or create an account" })).toBeVisible();
  });

  test("11 the one who joined is told whose day it is, with two ways on", async ({ page }) => {
    await open(page, { name: "Hafiz", linkedTo: { name: "Aina", iRunIt: false }, path: "/admin" });
    await expect(heading(page, "Only Aina can customise this day.")).toBeVisible();
    await expect(page.locator("main")).toContainText("Aina set up your shared day, so stops, coupons and the Home page wording are theirs to change. You can still check in, add photos and write in the Diary.");
    await expect(page.getByRole("link", { name: "See your shared day" })).toHaveAttribute("href", "/stamps");
    await page.getByRole("link", { name: "Back to Home" }).click();
    await expect.poll(() => path(page)).toBe("/");
  });

  test("11 the one who set the couple up still gets in", async ({ page }) => {
    await open(page, { linkedTo: { name: "Hafiz", iRunIt: true }, path: "/admin" });
    await expect(page.getByRole("button", { name: /^Date plans/ }).first()).toBeVisible();
    await expect(heading(page, /can customise this day/)).toHaveCount(0);
  });
});

test.describe("Start here", () => {
  test("05 a new account is on ticket 3, with the rest of the deck behind it", async ({ page }) => {
    await open(page);
    await expect(card(page).getByRole("heading", { name: "Start here" })).toBeVisible();
    await expect(card(page)).toContainText("2 of 8 done");
    await expect(ticket(page)).toContainText("Step 3 of 8 · Next up");
    await expect(ticket(page).getByRole("heading", { name: "Add your first stop or café" })).toBeVisible();
    await expect(ticket(page)).toContainText("The stops there now are only examples.");
    await expect(ticket(page).getByRole("link", { name: "Add a stop" })).toHaveAttribute("href", "/admin#plans");
    await expect(ticket(page).getByRole("link", { name: "Or add a café" })).toHaveAttribute("href", "/cafes");
    await expect(card(page).getByTestId("start-segment")).toHaveCount(8);
    expect(await card(page).getByTestId("start-segment").evaluateAll((all) => all.map((s) => s.getAttribute("data-state"))))
      .toEqual(["done", "done", "next", "todo", "todo", "todo", "todo", "todo"]);
  });

  test("05 Previous, Next and a swipe turn the tickets, and stop at the ends", async ({ page }) => {
    await open(page);
    const next = page.getByRole("button", { name: "Next", exact: true });
    const previous = page.getByRole("button", { name: "Previous", exact: true });
    await expect(card(page)).toContainText("3 / 8");
    await previous.click();
    await expect(ticket(page)).toContainText("Set up your profile");
    await expect(ticket(page)).toContainText("Step 2 of 8 · Done");
    await previous.click();
    await expect(ticket(page)).toContainText("Sign up and log in");
    await expect(previous).toBeDisabled();
    for (let i = 0; i < 7; i++) await next.click();
    await expect(ticket(page)).toContainText("See your day in Wrapped");
    await expect(next).toBeDisabled();
    await previous.click();
    await expect(ticket(page)).toContainText("Step 7 of 8 · Optional");
    const box = (await ticket(page).boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.3, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, box.y + 64, { steps: 8 });
    await page.mouse.up();
    await expect(ticket(page)).toContainText("Pull your unlocked coupon");
  });

  test("06 Stay solo skips the invite, moves on, and is still skipped after a reload", async ({ page }) => {
    await open(page, CHECKED_IN);
    await expect(ticket(page)).toContainText("Step 4 of 8 · Next up");
    await ticket(page).getByRole("button", { name: "Stay solo" }).click();
    await expect(card(page)).toContainText("5 of 8 done");
    await expect(ticket(page)).toContainText("Step 6 of 8 · Next up");
    await expect(ticket(page)).toContainText("Your first check-in unlocked a coupon. Open it to see what you got.");
    await expect(ticket(page).getByRole("link", { name: "Pull coupon" })).toHaveAttribute("href", "/coupons");
    await page.reload();
    await expect(card(page)).toContainText("5 of 8 done");
    expect(await card(page).getByTestId("start-segment").nth(3).getAttribute("data-state")).toBe("skipped");
    for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Previous", exact: true }).click();
    await expect(ticket(page)).toContainText("Step 4 of 8 · Skipped");
    await expect(ticket(page).getByRole("link", { name: "Invite" })).toBeVisible();
  });

  test("06 opening an unlocked coupon finishes its step, and spends nothing", async ({ page }) => {
    await onPhone(page, { solo: true });
    const { sent } = await open(page, CHECKED_IN);
    await ticket(page).getByRole("link", { name: "Pull coupon" }).click();
    await page.getByRole("button", { name: /^Open the .* ticket$/ }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.goto("/");
    await expect(card(page)).toContainText("6 of 8 done");
    expect(sent.some((s) => s.to === "redeem_coupon")).toBe(false);
  });

  test("06 opening a coupon that's still locked doesn't count", async ({ page }) => {
    await open(page, { stops: ["Our bench"], path: "/coupons" });
    const locked = page.getByRole("button", { name: /^Open the .* ticket$/ }).first();
    await page.getByText("Promises yours to spend").waitFor();
    if (await locked.count()) await locked.click({ force: true });
    await page.goto("/");
    await expect(card(page)).toContainText("3 of 8 done");
  });

  test("08 playing Wrapped counts once there's a check-in to play", async ({ page }) => {
    await open(page, { stops: ["Our bench"], path: "/wrapped" });
    await page.waitForTimeout(1000);
    await page.goto("/");
    await expect(card(page)).toContainText("3 of 8 done");
  });

  test("08 and with a check-in it does", async ({ page }) => {
    await open(page, { ...CHECKED_IN, path: "/wrapped" });
    await page.waitForTimeout(1500);
    await page.goto("/");
    await expect(card(page)).toContainText("5 of 8 done");
    expect(await card(page).getByTestId("start-segment").nth(7).getAttribute("data-state")).toBe("done");
  });

  test("07 folds to one line, stays folded after a reload, and opens again", async ({ page }) => {
    await onPhone(page, { solo: true });
    await open(page, CHECKED_IN);
    await page.getByRole("button", { name: "Show less" }).click();
    await expect(ticket(page)).toHaveCount(0);
    await expect(card(page)).toContainText("5 of 8 done");
    expect((await card(page).boundingBox())!.height).toBeLessThan(140);
    await page.reload();
    await expect(card(page)).toBeVisible();
    await expect(ticket(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Show the steps" }).click();
    await expect(ticket(page)).toBeVisible();
  });

  test("08 all done: the list, Wrapped, and a way to put the card away", async ({ page }) => {
    await onPhone(page, { solo: true, couponOpened: true, wrappedOpened: true });
    await open(page, { ...CHECKED_IN, photos: 1 });
    await expect(heading(page, "You're all set up.")).toBeVisible();
    await expect(card(page)).toContainText("8 of 8 done. Your day is ready to look back on.");
    await expect(card(page).getByRole("listitem")).toHaveCount(8);
    await expect(card(page)).toContainText("Invite your partner (skipped)");
    await expect(card(page).getByRole("link", { name: "Open Wrapped" })).toHaveAttribute("href", "/wrapped");
    await card(page).getByRole("button", { name: "Hide this card" }).click();
    await expect(card(page)).toHaveCount(0);
    await page.reload();
    await expect(heading(page, "Plan your day together.")).toBeVisible();
    await page.waitForTimeout(800);
    await expect(card(page)).toHaveCount(0);
  });

  test("08 the photo is optional, so 7 of 8 is finished too, and it doesn't claim the photo", async ({ page }) => {
    await onPhone(page, { solo: true, couponOpened: true, wrappedOpened: true });
    await open(page, CHECKED_IN);
    await expect(heading(page, "You're all set up.")).toBeVisible();
    await expect(card(page)).toContainText("7 of 8 done");
    await expect(card(page)).toContainText("Add a photo at check-in (optional)");
  });

  test("the cross puts it away for good", async ({ page }) => {
    await open(page);
    await card(page).getByRole("button", { name: "Dismiss" }).click();
    await page.reload();
    await expect(heading(page, "Plan your day together.")).toBeVisible();
    await page.waitForTimeout(800);
    await expect(card(page)).toHaveCount(0);
  });

  const nobody: [string, World][] = [
    ["a couple from before who is set up", { signedUp: OLD, stops: ["Our bench"], linkedTo: { name: "Hafiz", iRunIt: true } }],
    ["the partner who joined", { name: "Hafiz", linkedTo: { name: "Aina", iRunIt: false } }],
    ["someone whose cafés couldn't be read", { broken: ["cafe_places"] }],
    ["a visitor", { signedIn: false }],
  ];
  for (const [who, world] of nobody)
    test(`isn't shown to ${who}`, async ({ page }) => {
      await open(page, world);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForTimeout(2500);
      await expect(card(page)).toHaveCount(0);
    });

  test("16 the location notice sits under the card, in the page", async ({ page }) => {
    await open(page);
    const notice = page.getByRole("complementary", { name: "How check-ins use your location has changed" });
    const deck = (await card(page).boundingBox())!;
    const box = (await notice.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(deck.y + deck.height - 1);
    expect(box.y).toBeLessThan((await heading(page, "Plan your day together.").boundingBox())!.y);
    await page.evaluate(() => window.scrollTo({ top: 300, behavior: "instant" }));
    expect((await notice.boundingBox())!.y).toBeLessThan(box.y);
    await notice.getByRole("button", { name: "Got it" }).click();
    await expect(notice).toHaveCount(0);
    await page.goto("/stamps");
    await heading(page, "Your stops").waitFor();
    await expect(notice).toHaveCount(0);
  });
});

test.describe("empty pages", () => {
  test("12 Stops: six examples, all hidden, and the way to add one", async ({ page }) => {
    await open(page, { path: "/stamps" });
    await expect(heading(page, "Your stops")).toBeVisible();
    await expect(page.locator("main")).toContainText("6 example stops, all hidden for now.");
    await expect(page.getByRole("link", { name: "Add your first stop" })).toHaveAttribute("href", "/admin#plans");
    const rows = page.getByTestId("example-stop");
    await expect(rows).toHaveCount(6);
    for (const [i, title] of EXAMPLES.entries()) await expect(rows.nth(i)).toContainText(title);
    await expect(rows.first()).toContainText("9:00 AM · Example");
    await expect(rows.first()).toContainText("Hidden");
    await page.getByRole("link", { name: "Add your first stop" }).click();
    await expect(page.getByRole("button", { name: "Add stop" })).toBeVisible();
  });

  test("12 with a stop of their own it's the usual page", async ({ page }) => {
    await open(page, { stops: ["Our bench"], path: "/stamps" });
    await expect(page.locator("main")).toContainText("Our bench");
    await expect(heading(page, "Your stops")).toHaveCount(0);
  });

  test("12 the partner who joined isn't sent to a page they can't open", async ({ page }) => {
    await open(page, { name: "Hafiz", linkedTo: { name: "Aina", iRunIt: false }, path: "/stamps" });
    await expect(heading(page, "Your stops")).toBeVisible();
    await expect(page.locator("main")).toContainText("Aina hasn't added any stops yet.");
    await expect(page.getByRole("link", { name: "Add your first stop" })).toHaveCount(0);
    await expect(page.getByTestId("example-stop")).toHaveCount(0);
  });

  test("13 Memory book", async ({ page }) => {
    await open(page, { path: "/memory-book" });
    await expect(heading(page, "Your memories")).toBeVisible();
    await expect(heading(page, "No photos yet")).toBeVisible();
    await expect(page.locator("main")).toContainText("Add a photo when you check in at a stop, and it goes in your Memory book.");
    await expect(page.getByRole("link", { name: "Go to your stops" })).toHaveAttribute("href", "/stamps");
  });

  test("13 signed out it still offers a way in", async ({ page }) => {
    await open(page, { signedIn: false, path: "/memory-book" });
    await expect(page.getByRole("button", { name: "Log in or create an account" })).toBeVisible();
  });

  test("14 Cafés: the first one starts with its list, and lands in it", async ({ page }) => {
    const { db } = await open(page, { path: "/cafes" });
    await expect(heading(page, "Places you've eaten, ranked.")).toBeVisible();
    await expect(heading(page, "Nothing on the list yet")).toBeVisible();
    await expect(page.locator("main")).toContainText("Start with the one you argue about most, like fish and chips, matcha or nasi lemak.");
    await page.getByRole("button", { name: "Add your first café" }).click();
    await page.getByRole("dialog").getByLabel("Name").fill("Nasi lemak");
    await page.getByRole("dialog").getByRole("button", { name: "Add" }).click();
    await expect.poll(() => path(page)).toBe("/cafes/nasi-lemak");
    expect(db.cafe_categories).toHaveLength(1);
  });

  test("15 Diary: a sample page that can't be pressed, and the way to write", async ({ page }) => {
    await open(page, { path: "/diary" });
    await expect(heading(page, "Things we meant to tell each other.")).toBeVisible();
    await expect(heading(page, "The first page is still blank")).toBeVisible();
    await expect(page.locator("main")).toContainText("Start with today, even if nothing much happened. Those are the days worth having written down a year from now.");
    const sample = page.getByTestId("diary-sample");
    await expect(sample).toContainText("The walk after dinner");
    await expect(sample).toHaveAttribute("aria-hidden", "true");
    expect(await sample.evaluate((el) => el.hasAttribute("inert"))).toBe(true);
    await expect(page.getByTestId("diary-entry").and(page.locator(":not([aria-hidden] *)"))).toHaveCount(0);
    await page.getByTestId("diary-new-entry").click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});

/** Every screen, by its number in the design. */
const SCREENS: [string, (page: Page) => Promise<unknown>, string | RegExp][] = [
  ["01", (p) => open(p, { name: null }), "What should we call you?"],
  ["02", async (p) => { await open(p, { name: null }); await fillNames(p); await p.getByRole("button", { name: "Next" }).click(); }, "Pick a buddy and a team"],
  ["03", (p) => open(p, { path: "/partner" }), "Planning with someone?"],
  ["04", (p) => open(p, { path: "/partner?do=invite" }), "Send this to your partner"],
  ["05", (p) => open(p), "Start here"],
  ["06", async (p) => { await onPhone(p, { solo: true }); await open(p, CHECKED_IN); }, /Pull your unlocked coupon/],
  ["07", async (p) => { await onPhone(p, { solo: true, collapsed: true }); await open(p, CHECKED_IN); await p.getByRole("button", { name: "Show the steps" }).waitFor(); }, "Plan your day together."],
  ["08", async (p) => { await onPhone(p, { solo: true, couponOpened: true, wrappedOpened: true }); await open(p, { ...CHECKED_IN, photos: 1 }); }, "You're all set up."],
  ["09", (p) => open(p, { path: "/?invite=K7M4QP" }), "Link with Aina?"],
  ["10", (p) => open(p, { name: "Hafiz", linkedTo: { name: "Aina", iRunIt: false }, path: "/partner" }), "Partner and coins"],
  ["11", (p) => open(p, { name: "Hafiz", linkedTo: { name: "Aina", iRunIt: false }, path: "/admin" }), /Only Aina can/],
  ["12", (p) => open(p, { path: "/stamps" }), "Your stops"],
  ["13", (p) => open(p, { path: "/memory-book" }), "Your memories"],
  ["14", (p) => open(p, { path: "/cafes" }), "Nothing on the list yet"],
  ["15", (p) => open(p, { path: "/diary" }), "The first page is still blank"],
];
/** The part of the page that's new: on Home, only the card. */
const fresh = (page: Page, no: string): Locator => (/^0[5-8]$/.test(no) ? card(page) : page.locator("main").last());

for (const [no, go, title] of SCREENS) {
  for (const width of [320, 390, 1280])
    test(`${no} fits a ${width}px screen, and its buttons are big enough to tap`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await go(page);
      await expect(heading(page, title).first()).toBeVisible();
      await page.waitForTimeout(700);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      const small = await fresh(page, no).locator("a, button, input").evaluateAll((all) =>
        all.filter((el) => !el.closest("[inert]") && !el.closest("footer")).map((el) => ({ el, box: el.getBoundingClientRect() })).filter(({ box }) => box.width > 0 && box.height < 43.5)
          .map(({ el, box }) => `${el.textContent?.trim() || el.getAttribute("aria-label")} ${Math.round(box.height)}px`));
      expect(small).toEqual([]);
    });

  test(`${no} has no emoji, no "her", and nothing goes wrong on it`, async ({ page }) => {
    const { problems } = (await (async () => { const seen: string[] = []; page.on("pageerror", (e) => seen.push(e.message)); await go(page); return { problems: seen }; })());
    await expect(heading(page, title).first()).toBeVisible();
    await page.waitForTimeout(700);
    const words = await fresh(page, no).evaluate((el) => {
      const copy = el.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("[inert]").forEach((part) => part.remove());
      return copy.textContent ?? "";
    });
    expect(words.match(/\p{Extended_Pictographic}/gu)).toBeNull();
    expect(words).not.toMatch(/\b(her|hers|his)\b/i);
    expect(words).not.toMatch(/[—–]/);
    expect(problems).toEqual([]);
  });
}
