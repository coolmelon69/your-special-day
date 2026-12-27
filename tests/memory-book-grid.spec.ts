import { test, expect } from "./helpers";

// Photos live in IndexedDB on the device, so the test files a few under the
// built-in stops (no sign-in needed) and reloads the Memory Book.
const STOPS = [
  { key: "9:00 AM-Breakfast Quest", count: 2 },
  { key: "11:00 AM-Flower Gathering", count: 1 },
  { key: "1:00 PM-Feast Time", count: 7 },
  { key: "3:30 PM-Memory Capture", count: 3 },
];

async function seedPhotos(page: import("@playwright/test").Page) {
  await page.goto("/memory-book");
  await page.evaluate(async (stops) => {
    const db: IDBDatabase = await new Promise((resolve, reject) => {
      const req = indexedDB.open("adventure-photos-db", 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore("photos", { keyPath: "id" });
        store.createIndex("checkpointId", "checkpointId", { unique: false });
        store.createIndex("timestamp", "timestamp", { unique: false });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction("photos", "readwrite");
    const store = tx.objectStore("photos");
    let t = Date.now();
    for (const stop of stops) {
      for (let i = 0; i < stop.count; i++) {
        store.put({
          id: `test-${stop.key}-${i}`,
          checkpointId: stop.key,
          src: "/images/gallery/cat.jpg",
          timestamp: t++,
          isDeveloped: true,
        });
      }
    }
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  }, STOPS);
  await page.reload();
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(800);
}

test.describe("memory book layout", () => {
  test("desktop shows three stop cards side by side in a row", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedPhotos(page);

    const cards = page.getByTestId("memory-grid-card");
    await expect(cards).toHaveCount(STOPS.length);
    await expect(page.getByTestId("memory-stop-card").first()).toBeHidden();

    const boxes = await Promise.all([0, 1, 2, 3].map((i) => cards.nth(i).boundingBox()));
    const [a, b, c, d] = boxes.map((box) => box!);

    // First three share a row, left to right, without overlapping.
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    expect(Math.abs(a.y - c.y)).toBeLessThan(2);
    expect(a.x + a.width).toBeLessThanOrEqual(b.x);
    expect(b.x + b.width).toBeLessThanOrEqual(c.x);
    // Equal widths, and equal heights across the row.
    expect(Math.abs(a.width - c.width)).toBeLessThan(2);
    expect(Math.abs(a.height - c.height)).toBeLessThan(2);
    // The fourth wraps to the next row, under the first.
    expect(d.y).toBeGreaterThan(a.y + a.height - 1);
    expect(Math.abs(d.x - a.x)).toBeLessThan(2);

    // A stop with seven photos shows four tiles and a "+3".
    const feast = cards.filter({ hasText: "Feast Time" });
    await expect(feast.getByTestId("memory-grid-tile")).toHaveCount(4);
    await expect(feast.getByText("+3")).toBeVisible();
  });

  test("the viewer steps through every photo of a stop", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedPhotos(page);

    const feast = page.getByTestId("memory-grid-card").filter({ hasText: "Feast Time" });
    await feast.getByTestId("memory-grid-tile").first().locator("button").first().click();
    await expect(page.getByText("1 / 7")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText("2 / 7")).toBeVisible();
    await page.getByRole("button", { name: "Previous photo" }).click();
    await expect(page.getByText("1 / 7")).toBeVisible();
  });

  test("phone width keeps today's one-stop-per-row cards", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedPhotos(page);

    await expect(page.getByTestId("memory-stop-card")).toHaveCount(STOPS.length);
    await expect(page.getByTestId("memory-stop-card").first()).toBeVisible();
    await expect(page.getByTestId("memory-grid-card").first()).toBeHidden();
  });
});
