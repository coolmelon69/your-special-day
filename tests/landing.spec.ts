import { test as base, expect } from "@playwright/test";

base.describe("launch landing", () => {
  base("opens without the site password", async ({ page }) => {
    await page.addInitScript(() => sessionStorage.removeItem("site-lock-session"));
    await page.goto("/launch");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("keepsake");
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });

  base("desktop 1440px has no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await page.goto("/launch");
    await page.waitForTimeout(600);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(overflow).toBe(true);
  });

  base("mobile 390px has no horizontal overflow and 44px targets", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/launch");
    await page.waitForTimeout(600);

    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);

    const small = await page.evaluate(() => {
      const sel = 'a[href], button, [role="button"]';
      const out: { label: string; w: number; h: number }[] = [];
      for (const el of Array.from(document.querySelectorAll(sel))) {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.width < 44 || r.height < 44) {
          out.push({
            label: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 40),
            w: Math.round(r.width),
            h: Math.round(r.height),
          });
        }
      }
      return out;
    });
    expect(small, JSON.stringify(small, null, 2)).toHaveLength(0);
  });
});
