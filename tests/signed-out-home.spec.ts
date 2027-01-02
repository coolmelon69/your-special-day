import { test, expect, type Page } from "@playwright/test";

/**
 * The homepage before signing in, on the running app. Written BEFORE the change.
 *
 * Supabase is stubbed, so this needs no account and touches no data. The dev
 * server has to point at the stub, so it is skipped unless STUB_SUPABASE is set:
 *
 *   VITE_SUPABASE_URL=https://stub.supabase.co VITE_SUPABASE_ANON_KEY=stub npm run dev
 *   STUB_SUPABASE=1 npx playwright test tests/signed-out-home.spec.ts --no-deps
 */
test.use({ storageState: { cookies: [], origins: [] } });
test.skip(!process.env.STUB_SUPABASE, "needs a dev server pointed at the stubbed Supabase");

const AT = "2026-01-01T00:00:00Z";
const USER = { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", email: "stub@example.com", created_at: AT, app_metadata: {}, user_metadata: {}, identities: [] };
const SESSION = { access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user: USER };
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

interface Setup { signedIn?: boolean; siteLock?: boolean; wrongPassword?: boolean; path?: string }

/** Opens the homepage and returns what was sent to the sign-in service, and what went wrong on the page. */
async function open(page: Page, { signedIn = false, siteLock = false, wrongPassword = false, path = "/" }: Setup = {}) {
  const sent: { to: string; body: Record<string, unknown> }[] = [];
  const problems: string[] = [];
  page.on("console", (message) => {
    // Google's fonts can be out of reach in a test run; that isn't the page's doing.
    if (["error", "warning"].includes(message.type()) && !/fonts\.g|ERR_|React Router Future/.test(message.text() + message.location().url)) problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("response", (response) => { if (response.status() === 404) problems.push(`404 ${response.url()}`); });

  await page.addInitScript(
    ([session, unlocked]) => {
      if (unlocked) sessionStorage.setItem("site-lock-session", "true");
      if (session) localStorage.setItem("sb-stub-auth-token", JSON.stringify(session));
      // Confetti draws on a canvas of its own, put straight on the body.
      (window as unknown as { confetti: number }).confetti = 0;
      new MutationObserver((changes) => {
        for (const change of changes) for (const node of change.addedNodes)
          if (node instanceof HTMLCanvasElement && node.parentElement === document.body) (window as unknown as { confetti: number }).confetti++;
      }).observe(document, { childList: true, subtree: true });
    },
    [signedIn ? SESSION : null, !siteLock] as const,
  );
  await page.route("https://stub.supabase.co/**", async (route) => {
    const request = route.request();
    const url = request.url();
    const auth = url.match(/\/auth\/v1\/(\w+)/)?.[1];
    if (auth && request.method() === "POST") sent.push({ to: auth, body: request.postDataJSON() ?? {} });
    if (auth === "user") return route.fulfill({ json: USER });
    if (auth === "signup") return route.fulfill({ json: USER });
    if (auth === "token") return wrongPassword
      ? route.fulfill({ status: 400, json: { code: "invalid_credentials", message: "Invalid login credentials" } })
      : route.fulfill({ json: SESSION });
    if (auth) return route.fulfill({ json: {} });

    let rows: unknown[] = [];
    if (url.includes("/global_admin_settings")) rows = [{ id: "global", disabled_default_stamps: [], disabled_default_coupons: [], trainer_card_enabled: true, site_lock_enabled: siteLock, last_modified: AT }];
    if (url.includes("/profiles")) rows = [{ user_id: USER.id, display_name: "Sam", birthday: "2000-01-01", trainer_name: "Sam", avatar_id: "a", team_id: null, photo_url: null, created_at: AT, coins: 0, purchases: [], couple_id: null, items: [] }];
    if (url.includes("/checkpoint_photos")) rows = [{ photo_id: "p1", user_id: USER.id, checkpoint_id: "9:00 AM-Breakfast Quest", photo_data: PIXEL, storage_url: null, created_at: AT, caption: null, is_developed: true }];
    const one = (request.headers()["accept"] ?? "").includes("pgrst.object");
    return route.fulfill({ json: one ? rows[0] ?? null : rows });
  });
  await page.goto(path);
  await page.locator("h1, main:not([aria-busy])").first().waitFor();
  // The page is laid out again when its fonts arrive, so measure it after that.
  await page.waitForFunction(() => document.fonts.status === "loaded" && [...document.fonts].some((font) => font.status === "loaded"), null, { timeout: 4000 }).catch(() => undefined);
  return { sent, problems };
}

const account = (page: Page) => page.locator("#account");
const settled = async (page: Page) => {
  let last = NaN;
  await expect.poll(async () => {
    const now = await page.evaluate(() => window.scrollY);
    const still = now === last;
    last = now;
    return still;
  }, { intervals: [200] }).toBe(true);
};
const sidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const confetti = (page: Page) => page.evaluate(() => (window as unknown as { confetti: number }).confetti);

for (const [name, viewport] of Object.entries({ phone: PHONE, desktop: DESKTOP })) {
  test.describe(name, () => {
    test.use({ viewport });

    test("the sections are in the agreed order", async ({ page }) => {
      await open(page);
      const order = [
        page.getByRole("navigation").first(),
        page.getByRole("heading", { level: 1 }),
        page.getByTestId("collage"),
        page.getByRole("heading", { level: 2, name: "How it works" }),
        page.getByRole("heading", { level: 2, name: "Keep the day as a receipt." }),
        page.getByRole("heading", { level: 2, name: "Plan your next date." }),
        page.getByRole("contentinfo"),
      ];
      const tops: number[] = [];
      for (const part of order) tops.push((await part.boundingBox())!.y);
      // On a desktop the collage sits beside the headline.
      if (name === "desktop") tops.splice(2, 1);
      expect(tops).toEqual([...tops].sort((a, b) => a - b));
      const wrapped = page.getByRole("link", { name: /^Wrapped collects/ });
      await expect(wrapped).toHaveAttribute("href", "/wrapped");
      const line = (await wrapped.boundingBox())!.y;
      expect(line).toBeGreaterThan((await order[3].boundingBox())!.y);
      expect(line).toBeLessThan((await order[5].boundingBox())!.y);
    });

    test("170 words or fewer", async ({ page }) => {
      await open(page);
      const words = (await page.evaluate(() => document.body.innerText)).split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
      console.log(`${name}: ${words.length} words`);
      expect(words.length).toBeLessThanOrEqual(170);
    });

    test("sign-up is further down than the first screen", async ({ page }) => {
      await open(page);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      expect((await account(page).boundingBox())!.y).toBeGreaterThanOrEqual(viewport.height);
    });

    test("Get started goes to sign-up, clear of the menu bar, and back returns", async ({ page }) => {
      await open(page);
      await page.getByRole("link", { name: "Get started" }).click();
      await settled(page);
      const heading = account(page).getByRole("heading", { name: "Plan your next date." });
      await expect(heading).toBeFocused();
      const bar = (await page.getByRole("navigation").first().boundingBox())!;
      const card = (await account(page).boundingBox())!;
      expect(card.y).toBeGreaterThanOrEqual(bar.y + bar.height);
      expect(card.y).toBeLessThan(viewport.height / 2);
      await page.goBack();
      await settled(page);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      // On a short screen the card can go all the way up, and must stop below the bar.
      await page.setViewportSize({ width: viewport.width, height: 450 });
      await page.getByRole("link", { name: "Get started" }).click();
      await settled(page);
      const top = (await account(page).boundingBox())!.y - bar.height;
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(30);
    });

    test("Log in, in the bar and in the hero, opens the login form on the page", async ({ page }) => {
      await open(page);
      for (const place of [page.getByRole("navigation").first(), page.locator("main")]) {
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        const logIn = place.getByRole("link", { name: "Log in", exact: true });
        await expect(logIn).toContainText("Log in");
        await logIn.click();
        await settled(page);
        await expect(account(page).getByRole("heading", { name: "Welcome back" })).toBeFocused();
        await expect(account(page).getByRole("heading", { name: "Welcome back" })).toBeInViewport();
        await expect(account(page).getByLabel("Password", { exact: true })).toBeInViewport();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await account(page).getByRole("button", { name: "Sign up" }).click();
        await expect(account(page).getByRole("heading", { name: "Plan your next date." })).toBeVisible();
      }
    });

    test("nothing of the old page is left", async ({ page }) => {
      await open(page);
      await expect(page.locator("#gallery")).toHaveCount(0);
      for (const gone of ["Start the day", "Memory book", "Stamps", "Coupons"])
        await expect(page.locator("main").getByRole("button", { name: gone, exact: true })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Open Camera" })).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText(/Us Gallery|Today's issue|recap/i);
    });

    test("no confetti, no errors, no missing pictures", async ({ page }) => {
      const { problems } = await open(page);
      await page.waitForTimeout(1500);
      await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
      await page.waitForTimeout(500);
      expect(await confetti(page)).toBe(0);
      expect(problems).toEqual([]);
      const pictures = page.getByTestId("collage").locator("img");
      expect(await pictures.count()).toBeGreaterThanOrEqual(2);
      for (const picture of await page.locator("img").all())
        expect(await picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0 && img.hasAttribute("width") && img.hasAttribute("height") && img.hasAttribute("alt"))).toBe(true);
    });
  });
}

// 640 is a 1280 screen at 200% zoom.
for (const width of [320, 390, 640, 768, 1280]) {
  test(`${width}px: nothing sticks out, and Log in is readable`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    const bar = page.getByRole("navigation").first();
    const brand = (await bar.getByRole("link", { name: /Your Special Day/ }).boundingBox())!;
    await expect(bar.getByRole("link", { name: "Log in", exact: true })).toHaveText("Log in", { useInnerText: true });
    const logIn = (await bar.getByRole("link", { name: "Log in", exact: true }).boundingBox())!;
    expect(logIn.width).toBeGreaterThan(40);
    const menu = (await bar.getByRole("button", { name: "Open menu" }).boundingBox())!;
    expect(brand.x + brand.width).toBeLessThanOrEqual(logIn.x);
    expect(logIn.x + logIn.width).toBeLessThanOrEqual(menu.x);
    expect(menu.x + menu.width).toBeLessThanOrEqual(width);
    for (const mode of ["sign up", "log in"]) {
      if (mode === "log in") await account(page).getByRole("button", { name: "Log in" }).click();
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    }
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: PHONE });

  test("the headings step down in order: one h1, h2 sections, h3 steps in a numbered list", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    expect(await page.locator("main :is(h1, h2, h3)").evaluateAll((all) => all.map((h) => h.tagName))).toEqual(["H1", "H2", "H3", "H3", "H3", "H2", "H2"]);
    await expect(page.locator("main ol > li h3")).toHaveText(["Connect with your partner", "Pick your stops", "Check in at each stop to unlock surprise coupons"]);
    await expect(page).toHaveTitle("Your Special Day");
    await expect(page.locator('meta[name="description"]').last()).toHaveAttribute("content", "A date-planning app for couples. Plan your stops together, check in at each one and save your memories.");
  });

  test("every time on the example receipt is level with its stop", async ({ page }) => {
    await open(page);
    const receipt = page.getByRole("figure", { name: "Example Day Receipt" });
    await expect(receipt).toContainText("Breakfast Quest");
    await expect(receipt).not.toContainText(/mochi|melon/i);
    const rows = await receipt.locator("li").evaluateAll((items) => items.map((item) => [...item.children].map((cell) => (cell as HTMLElement).offsetTop)));
    expect(rows.length).toBeGreaterThanOrEqual(4);
    for (const [stop, time] of rows) expect(stop).toBe(time);
  });

  test("the footer names the site once, with Cafés and Privacy", async ({ page }) => {
    await open(page);
    const footer = page.getByRole("contentinfo");
    expect((await footer.innerText()).match(/your special day/gi)).toHaveLength(1);
    await expect(footer.getByRole("link")).toHaveCount(2);
    await expect(footer.getByRole("link", { name: "Cafés" })).toHaveAttribute("href", "/cafes");
    await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  });

  test("the menu still leads everywhere", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Open menu" }).click();
    const menu = page.getByRole("dialog");
    for (const [label, to] of Object.entries({ Home: "/", Stamps: "/stamps", Coupons: "/coupons", "Scan QR": "/scan-qr", "Memory Book": "/memory-book", Diary: "/diary", Cafés: "/cafes" }))
      await expect(menu.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", to);
    await expect(menu.getByText("Profile")).toBeVisible();
  });

  test("signing up takes an email and one password, then says to check the email", async ({ page }) => {
    const { sent } = await open(page);
    const form = account(page);
    await expect(form).toContainText("Start alone, invite your partner later");
    await expect(form).toContainText("At least 6 characters");
    await expect(form.locator("input")).toHaveCount(2);
    await expect(form.getByRole("link", { name: /privacy policy/i })).toHaveAttribute("href", "/privacy");
    await form.getByLabel("Email").fill("ana@example.com");
    await form.getByLabel("Password", { exact: true }).fill("12345");
    await form.getByRole("button", { name: "Create account" }).click();
    await expect(form.getByRole("alert")).toContainText("at least 6 characters");
    await form.getByLabel("Password", { exact: true }).fill("123456");
    await form.getByRole("button", { name: "Create account" }).click();
    await expect(form.getByRole("status").first()).toContainText("Check your email");
    await expect(form.getByRole("button", { name: /Resend email/ })).toBeVisible();
    expect(sent.map((call) => call.to)).toEqual(["signup"]);
    expect(sent[0].body).toMatchObject({ email: "ana@example.com", password: "123456" });
  });

  test("the eye shows and hides the password in both forms, and starts hidden each time", async ({ page }) => {
    await open(page);
    const form = account(page);
    const password = form.getByLabel("Password", { exact: true });
    await form.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(password).toHaveAttribute("autocomplete", "new-password");
    await form.getByRole("button", { name: "Log in" }).click();
    await expect(password).toHaveAttribute("type", "password");
    await expect(password).toHaveAttribute("autocomplete", "current-password");
    await form.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await form.getByRole("button", { name: "Hide password" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });

  test("a wrong password is said out loud; the right one opens the signed-in page", async ({ page }) => {
    await open(page, { wrongPassword: true });
    const form = account(page);
    await form.getByRole("button", { name: "Log in" }).click();
    const fill = async () => {
      await form.getByLabel("Email").fill("stub@example.com");
      await form.getByLabel("Password", { exact: true }).fill("secret1");
      await form.locator("form").getByRole("button", { name: "Log in" }).click();
    };
    await fill();
    await expect(form.getByRole("alert")).toContainText("Invalid login credentials");
    await page.route("https://stub.supabase.co/auth/v1/token**", (route) => route.fulfill({ json: SESSION }));
    await fill();
    await expect(page.locator("#gallery")).toBeVisible();
    await expect(account(page)).toHaveCount(0);
  });

  test("a forgotten password sends the email, and there is a way back", async ({ page }) => {
    const { sent } = await open(page);
    const form = account(page);
    await form.getByRole("button", { name: "Log in" }).click();
    await form.getByRole("button", { name: "Forgot password?" }).click();
    await form.getByLabel("Email").fill("ana@example.com");
    await form.getByRole("button", { name: "Send Reset Link" }).click();
    await expect(form.getByRole("status").first()).toContainText("reset email sent");
    expect(sent.map((call) => call.to)).toEqual(["recover"]);
    expect(sent[0].body).toMatchObject({ email: "ana@example.com" });
    await form.getByRole("button", { name: "Back to log in" }).click();
    await expect(form.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });

  test("the keyboard reaches everything in reading order, with a visible ring", async ({ page }) => {
    await open(page);
    // A drop shadow isn't a ring: the look has to change when the keyboard arrives.
    await page.evaluate(() => document.querySelectorAll<HTMLElement>("a, button, input").forEach((el) => { el.dataset.still = getComputedStyle(el).boxShadow; }));
    const seen: string[] = [];
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      await page.waitForTimeout(250);
      const at = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const look = getComputedStyle(el);
        return { name: (el.getAttribute("aria-label") || el.innerText || el.getAttribute("type") || "").trim(), ring: look.boxShadow !== el.dataset.still || (look.outlineStyle !== "none" && look.outlineWidth !== "0px" && !/, 0\)$|transparent/.test(look.outlineColor)) };
      });
      if (!at) break;
      expect(at.ring, `a ring on "${at.name}"`).toBe(true);
      seen.push(at.name);
      if (at.name === "Privacy") break;
    }
    const order = ["Log in", "Open menu", "Get started", "Log in", "Wrapped collects", "email", "password", "Show password", "Create account", "privacy policy", "Log in", "Cafés", "Privacy"];
    expect(seen.slice(1)).toHaveLength(order.length);
    order.forEach((name, i) => expect(seen[i + 1]).toContain(name));
  });

  test("everything to press is big enough for a thumb", async ({ page }) => {
    await open(page);
    for (const state of ["sign up", "log in", "forgot password"]) {
      if (state !== "sign up") await account(page).getByRole("button", { name: state === "log in" ? "Log in" : "Forgot password?" }).click();
      const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("nav a, nav button, main a, main button, main input, footer a")]
        .filter((el) => el.getClientRects().length)
        // A link inside a sentence is as tall as its line.
        .filter((el) => getComputedStyle(el).display !== "inline")
        .map((el) => { const grown = getComputedStyle(el, "::after"); return { name: el.innerText || el.getAttribute("aria-label") || el.id, w: Math.max(el.offsetWidth, parseFloat(grown.minWidth) || 0), h: Math.max(el.offsetHeight, parseFloat(grown.minHeight) || 0) }; })
        .filter(({ w, h }) => w < 44 || h < 44));
      expect(small, state).toEqual([]);
    }
  });

  test("small writing has enough contrast", async ({ page }) => {
    await open(page, { wrongPassword: true });
    for (const state of ["sign up", "error"]) {
      if (state === "error") {
        await account(page).getByRole("button", { name: "Log in" }).click();
        await account(page).getByLabel("Email").fill("ana@example.com");
        await account(page).getByLabel("Password", { exact: true }).fill("secret1");
        await account(page).locator("form").getByRole("button", { name: "Log in" }).click();
        await expect(account(page).getByRole("alert")).toBeVisible();
      }
      const faint = await page.evaluate(() => {
        const numbers = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
        const light = (color: string) => {
          const [r, g, b] = numbers(color).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const behind = (el: Element | null): string => {
          for (; el; el = el.parentElement) { const color = getComputedStyle(el).backgroundColor, [, , , a = 1] = numbers(color); if (a > 0.85) return color; }
          return "rgb(255, 255, 255)";
        };
        return [...document.querySelectorAll<HTMLElement>("#root *")]
          .filter((el) => el.getClientRects().length && [...el.childNodes].some((node) => node.nodeType === 3 && /[\p{L}\p{N}]/u.test(node.textContent!)))
          .map((el) => {
            const look = getComputedStyle(el), a = light(look.color), b = light(behind(el));
            const size = parseFloat(look.fontSize), large = size >= 24 || (size >= 18.66 && Number(look.fontWeight) >= 700);
            return { text: el.textContent!.slice(0, 40), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), need: large ? 3 : 4.5 };
          })
          .filter(({ ratio, need }) => ratio < need);
      });
      expect(faint, state).toEqual([]);
    }
  });

  test("with reduced motion, Get started jumps at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    await page.getByRole("link", { name: "Get started" }).click();
    await expect(account(page).getByRole("heading", { name: "Plan your next date." })).toBeFocused();
    const at = await page.evaluate(() => window.scrollY);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => window.scrollY)).toBe(at);
    expect(at).toBeGreaterThan(0);
  });

  test("a partner's invite still opens the sign-up window, with one password box", async ({ page }) => {
    await open(page, { path: "/?invite=ABC234" });
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Your partner invited you");
    await expect(dialog.locator("input")).toHaveCount(2);
    await expect(dialog.getByLabel("Password", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("a confirmed email still opens the login window", async ({ page }) => {
    await open(page, { path: "/?confirmed=1" });
    await expect(page.getByRole("dialog")).toContainText("Your email is confirmed");
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });

  test("other pages keep their own login window, with Log in written on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await open(page, { path: "/cafes" });
    const logIn = page.getByRole("button", { name: "Log in", exact: true });
    await expect(logIn).toHaveText("Log in");
    const menu = (await page.getByRole("button", { name: "Open menu" }).boundingBox())!;
    expect(menu.x + menu.width).toBeLessThanOrEqual(320);
    await logIn.click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Sign up" }).click();
    await expect(page.getByRole("dialog").locator("input")).toHaveCount(2);
  });

  test("someone signed in keeps their homepage and photos, and never sees the visitor's page", async ({ page }) => {
    await page.addInitScript(() => {
      new MutationObserver(() => { if (document.getElementById("account")) (window as unknown as { flashed: boolean }).flashed = true; }).observe(document, { childList: true, subtree: true });
    });
    await open(page, { signedIn: true });
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Plan your day together");
    await expect(page.locator("#gallery")).toContainText("Your photos");
    await expect(page.locator("#gallery").getByRole("button", { name: /Turn frame 01 over/ })).toContainText("Breakfast Quest");
    await expect(page.getByRole("link", { name: "Open Camera" })).toBeVisible();
    await expect(page.locator("footer")).toContainText("keep it in one place");
    expect(await page.evaluate(() => (window as unknown as { flashed?: boolean }).flashed)).toBeUndefined();
  });

  test("the site lock still covers the homepage", async ({ page }) => {
    await open(page, { siteLock: true });
    await expect(page.locator("#account")).toHaveCount(0);
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });
});
