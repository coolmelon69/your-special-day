import fs from "fs";
import os from "os";
import path from "path";
import type { Locator, Page } from "@playwright/test";
import { test, expect, gotoMobile } from "./helpers";

/**
 * These tests write to the real Supabase account shared by every project, so
 * the whole file runs serially: two workers creating and deleting rows in the
 * same feed would otherwise read each other's half-finished state.
 */
test.describe.configure({ mode: "serial" });

/**
 * Every row this file creates carries this marker, so cleanup can delete
 * exactly what this worker made and nothing the other device project — or a
 * previous run, or a human — left behind. Date.now() alone is not enough:
 * iphone-13 and pixel-5 start within the same millisecond often enough.
 */
const RUN = `pw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const NETWORK = 20_000; // a Supabase round trip on a cold dev server
const UPLOAD = 60_000; // …plus image compression and a Storage PUT

/**
 * A 48x48 JPEG, inlined rather than committed as a fixture. It has to be a
 * real decodable image: the composer compresses through canvas before upload,
 * and a 1x1 or a fake byte string dies there instead of in the assertion.
 */
const TINY_JPEG_BASE64 =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4p" +
  "LSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09P" +
  "T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAwADADASIA" +
  "AhEBAxEB/8QAFwABAQEBAAAAAAAAAAAAAAAABAAFAf/EACAQAAEBCAMAAAAAAAAAAAAAAABjBREV" +
  "Q4GiweETNfH/xAAXAQADAQAAAAAAAAAAAAAAAAAAAgME/8QAKxEAAAUBBwMDBQAAAAAAAAAAAAEC" +
  "AxExBBITFCEjQSIkMjM0cVFhYoGR/9oADAMBAAIRAxEAPwDoBpyq4KIo3aLsE+Or3+GlKTQd5VBs" +
  "ffbtDZtNHKjADeAQ5a3ZRFG7Qy9zxEbL2k42k05p8CacquAA/sE+Or3+FDlrdjJUSCuqqJPsOWhw" +
  "3WilJgA9mTaZHgGnKrgW/idIrlcpvTMcUroHmCRvB6X3kHv/AMbv7r/PoAMybTI8A05VcAAuYnUD" +
  "NZTZiY5pXUPiKN2i7BPjq9/gAezJtMjKSSCvJqJMPuWhwmnTlJihy1uyiKN2h5gio3PIVtXaRg6T" +
  "XmnyH9gnx1e/woctbsmZNpkeKpRoO6mgsww3aGyddKVGP//Z";

/** Set the moment a save is attempted, so a half-succeeded write still gets cleaned. */
let createdAny = false;

const entryBody = (label: string) => `${RUN} ${label} — dear diary`;

/** One entry card, found by the run-unique text it contains. */
const cardFor = (page: Page, body: string) =>
  page.getByTestId("diary-entry").filter({ hasText: body });

/** Everything this worker created, still on the feed. */
const ownRunCards = (page: Page) =>
  page.locator('[data-testid="diary-entry"][data-own="true"]').filter({ hasText: RUN });

/**
 * The feed fetches after mount, so "no entries yet" and "entries not loaded
 * yet" look identical for a moment. Wait until one of the two real end states
 * has rendered before counting anything.
 */
async function feedSettled(page: Page) {
  await expect(
    page.getByTestId("diary-entry").first().or(page.getByTestId("diary-empty"))
  ).toBeVisible({ timeout: NETWORK });
}

async function openComposer(page: Page) {
  await page.getByTestId("diary-new-entry").click();
  const composer = page.getByTestId("diary-composer");
  await expect(composer).toBeVisible({ timeout: NETWORK });
  return composer;
}

/** Past the card step without choosing one, which keeps the plain page. */
async function submitPlain(composer: Locator) {
  await composer.getByTestId("diary-next").click();
  // Send ignores a tap in the first half second, so a double tap can't send.
  await composer.page().waitForTimeout(600);
  await composer.getByTestId("diary-submit").click();
}

async function createEntry(page: Page, body: string, mood?: string) {
  const composer = await openComposer(page);
  await composer.getByTestId("diary-body").fill(body);
  if (mood) await composer.getByTestId(`diary-mood-${mood}`).click();
  // Flagged before the click, not after: if the insert lands but the sheet
  // never closes, afterEach still has to remove the row.
  createdAny = true;
  await submitPlain(composer);
  await expect(composer).toBeHidden({ timeout: NETWORK });

  const card = cardFor(page, body);
  await expect(card).toBeVisible({ timeout: NETWORK });
  return card;
}

async function removeEntry(page: Page, card: Locator) {
  // Pin the row by id first: once the delete lands the feed re-renders and a
  // text-based handle can re-resolve onto a different card.
  const id = await card.getAttribute("data-entry-id");
  const pinned = id
    ? page.locator(`[data-testid="diary-entry"][data-entry-id="${id}"]`)
    : card;

  await card.getByTestId("diary-delete").click();

  // The contract names no testid for the confirmation step, so both shapes are
  // tolerated: a confirm dialog, or a delete that just happens. The bounded
  // wait is for a conditional element, not a blind pause — if no dialog is
  // coming, the delete has already been observed by the assertion below.
  const confirm = page
    .locator('[role="alertdialog"], [role="dialog"]')
    .getByRole("button", { name: /delete|remove|confirm|yes/i })
    .first();
  const confirming = await confirm
    .waitFor({ state: "visible", timeout: 3_000 })
    .then(() => true)
    .catch(() => false);
  if (confirming) await confirm.click();

  await expect(pinned).toHaveCount(0, { timeout: NETWORK });
}

test.beforeEach(async ({ page }) => {
  // A native window.confirm on delete would be auto-dismissed by Playwright,
  // silently cancelling every cleanup. Accept instead.
  page.on("dialog", (dialog) => void dialog.accept().catch(() => {}));
});

/**
 * The account is real and re-used forever, so no test may leave a row behind.
 * Only this run's rows are touched — the other device project is writing to
 * the same account at the same time.
 */
test.afterEach(async ({ page }) => {
  if (!createdAny) return;
  createdAny = false;

  if (!page.url().includes("/diary")) await gotoMobile(page, "/diary");
  await feedSettled(page);

  const mine = ownRunCards(page);
  // One at a time: each delete re-renders the list, so the whole set cannot be
  // iterated by index. The bound just stops a runaway loop if delete no-ops.
  for (let i = 0; i < 8 && (await mine.count()) > 0; i++) {
    await removeEntry(page, mine.first());
  }
  await expect(mine, "cleanup left diary rows behind").toHaveCount(0, { timeout: NETWORK });
});

test("the nav offers Diary and it opens /diary", async ({ page }) => {
  await gotoMobile(page, "/");

  // Below lg the nav folds into a sheet, which is every device project here.
  await page.getByRole("button", { name: "Open menu" }).click();
  const menu = page.getByRole("dialog");
  await expect(menu).toBeVisible();

  // The item may live in the sheet or stay in the bar behind it; prefer the
  // sheet's copy so the click is never aimed at an overlaid element.
  const inMenu = menu.getByRole("link", { name: "Diary" });
  const link = (await inMenu.count()) ? inMenu.first() : page.getByRole("link", { name: "Diary" }).first();

  await expect(link).toBeVisible();
  await link.click();

  await expect(page).toHaveURL(/\/diary$/, { timeout: NETWORK });
  await expect(page.getByTestId("diary-page")).toBeVisible({ timeout: NETWORK });
});

test("the page renders, and shows the empty state only when it is truly empty", async ({ page }) => {
  await gotoMobile(page, "/diary");
  await expect(page.getByTestId("diary-page")).toBeVisible({ timeout: NETWORK });
  await feedSettled(page);

  // The shared test account may already hold entries (including the other
  // project's, mid-run), so the empty state is asserted conditionally.
  if ((await page.getByTestId("diary-entry").count()) === 0) {
    await expect(page.getByTestId("diary-empty")).toBeVisible();
  } else {
    await expect(page.getByTestId("diary-empty")).toHaveCount(0);
  }
});

test("an empty body is rejected and writes nothing", async ({ page }) => {
  const marker = `${RUN} empty-body-guard`;

  await gotoMobile(page, "/diary");
  await feedSettled(page);

  const composer = await openComposer(page);
  // The title carries the marker so the "nothing was written" check works even
  // while the other project is adding its own rows to the same feed.
  await composer.getByTestId("diary-title").fill(marker);
  await composer.getByTestId("diary-body").fill("");
  await composer.getByTestId("diary-next").click();

  await expect(page.getByTestId("diary-error")).toBeVisible({ timeout: NETWORK });
  await expect(composer).toBeVisible();

  // Reload rather than trust the open list: the claim under test is that no
  // row reached Supabase, not that an optimistic feed stayed put.
  await gotoMobile(page, "/diary");
  await feedSettled(page);
  await expect(page.getByTestId("diary-entry").filter({ hasText: marker })).toHaveCount(0);
});

test("saving an entry renders an own card with its mood and controls", async ({ page }) => {
  const body = entryBody("happy path");

  await gotoMobile(page, "/diary");
  await feedSettled(page);

  const card = await createEntry(page, body, "loved");

  await expect(card).toHaveAttribute("data-own", "true");
  await expect(card.getByTestId("diary-entry-body")).toContainText(body);
  await expect(card.getByTestId("diary-entry-mood")).toBeVisible();
  await expect(card.getByTestId("diary-edit")).toBeVisible();
  await expect(card.getByTestId("diary-delete")).toBeVisible();
});

test("the heart reaction toggles on and back off", async ({ page }) => {
  const body = entryBody("reaction");

  await gotoMobile(page, "/diary");
  await feedSettled(page);

  const card = await createEntry(page, body, "happy");
  const heart = card.getByTestId("diary-react-heart");

  // A brand new entry cannot already carry this user's reaction.
  await expect(heart).toHaveAttribute("aria-pressed", "false");

  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true", { timeout: NETWORK });

  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "false", { timeout: NETWORK });
});

test("editing reopens the composer prefilled and updates the card", async ({ page }) => {
  const body = entryBody("edit");
  const edited = `${body} (rewritten)`;

  await gotoMobile(page, "/diary");
  await feedSettled(page);

  const card = await createEntry(page, body);
  await card.getByTestId("diary-edit").click();

  const composer = page.getByTestId("diary-composer");
  await expect(composer).toBeVisible({ timeout: NETWORK });
  await expect(composer.getByTestId("diary-body")).toHaveValue(body);

  await composer.getByTestId("diary-body").fill(edited);
  await submitPlain(composer);
  await expect(composer).toBeHidden({ timeout: NETWORK });

  await expect(cardFor(page, edited).getByTestId("diary-entry-body")).toContainText(edited, {
    timeout: NETWORK,
  });
});

test("a photo round-trips from the composer into the saved entry", async ({ page }) => {
  // Compression plus a Supabase Storage upload and its public-URL fetch; the
  // default per-test budget is not enough on a cold dev server.
  test.setTimeout(180_000);

  const file = path.join(os.tmpdir(), `diary-${RUN}.jpg`);
  fs.writeFileSync(file, Buffer.from(TINY_JPEG_BASE64, "base64"));

  try {
    const body = entryBody("photo");

    await gotoMobile(page, "/diary");
    await feedSettled(page);

    const composer = await openComposer(page);
    await composer.getByTestId("diary-body").fill(body);

    // The input is hidden behind a styled trigger, so drive it directly rather
    // than trying to click something the user never sees.
    await composer.getByTestId("diary-photo-input").setInputFiles(file);
    await expect(composer.getByTestId("diary-photo-preview").first()).toBeVisible({
      timeout: UPLOAD,
    });

    createdAny = true;
    await submitPlain(composer);
    await expect(composer).toBeHidden({ timeout: UPLOAD });

    const card = cardFor(page, body);
    await expect(card).toBeVisible({ timeout: UPLOAD });
    await expect(card.getByTestId("diary-entry-photo").first()).toBeVisible({ timeout: UPLOAD });
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test("partner entries expose no edit or delete affordance", async ({ page }) => {
  await gotoMobile(page, "/diary");
  await feedSettled(page);

  const partnerCards = page.locator('[data-testid="diary-entry"][data-own="false"]');
  const count = await partnerCards.count();

  // A solo account is a supported state, not a failure — there is simply
  // nothing to assert against when the account has no partner.
  test.skip(count === 0, "account holds no partner entries");

  for (let i = 0; i < count; i++) {
    await expect(partnerCards.nth(i).getByTestId("diary-edit")).toHaveCount(0);
    await expect(partnerCards.nth(i).getByTestId("diary-delete")).toHaveCount(0);
  }
});

test("an entry sent as a postcard shows as one, and turns over", async ({ page }) => {
  await gotoMobile(page, "/diary");
  await feedSettled(page);
  const body = entryBody("postcard");
  const composer = await openComposer(page);
  await composer.getByTestId("diary-body").fill(body);
  // The cards are there while writing, not only on the next screen.
  await composer.getByTestId("postcard-pick-seaside").click();
  await composer.getByTestId("diary-next").click();
  await expect(composer.getByTestId("postcard")).toHaveAttribute("data-design", "seaside");
  await page.waitForTimeout(600);
  createdAny = true;
  await composer.getByTestId("diary-submit").click();
  await expect(composer).toBeHidden({ timeout: NETWORK });

  const postcard = cardFor(page, body).getByTestId("postcard");
  await expect(postcard).toHaveAttribute("data-side", "front", { timeout: NETWORK });
  await postcard.click();
  await expect(postcard).toHaveAttribute("data-side", "back");
});
