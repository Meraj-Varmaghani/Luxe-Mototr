import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function seriousAxeViolations(page: Page) {
  await page.waitForLoadState("networkidle");
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map(
      (violation) =>
        `${violation.id} [${violation.impact}] ${violation.help} -> ${violation.nodes
          .map((node) => node.target.join(" "))
          .join(", ")}`,
    );
}

test.describe("accessibility smoke", () => {
  test("home has no serious or critical axe violations", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("main article").first()).toBeVisible();
    expect(await seriousAxeViolations(page)).toEqual([]);
  });

  test("/cars has no serious or critical axe violations", async ({ page }) => {
    await page.goto("/cars");
    await expect(page.locator("main article")).toHaveCount(3);
    expect(await seriousAxeViolations(page)).toEqual([]);
  });

  test("/login has no serious or critical axe violations", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1, name: "ورود به پنل مدیریت" })).toBeVisible();
    expect(await seriousAxeViolations(page)).toEqual([]);
  });

  test("skip link is the first tab stop and visibly focused", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Tab");

    const skip = page.getByRole("link", { name: "پرش به محتوای اصلی" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();

    const box = await skip.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(20);
    expect(box!.height).toBeGreaterThan(10);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);

    const style = await skip.evaluate((element) => {
      const computed = getComputedStyle(element);
      return {
        clip: computed.clip,
        clipPath: computed.clipPath,
        backgroundColor: computed.backgroundColor,
      };
    });
    // The sr-only clip must be lifted and a visible focus style applied.
    expect(["auto", ""]).toContain(style.clip);
    expect(["none", ""]).toContain(style.clipPath);
    expect(style.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
  });
});
