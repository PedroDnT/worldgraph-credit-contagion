import { test, expect } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"

for (const width of [1440, 390]) {
  test(
    "workbench and dialogs expose labels, contrast and keyboard controls at " + width + "px",
    async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      await page.goto("/")
      await expect(page.locator(".counts")).toContainText("16 nodes")
      await page.evaluate(() => document.fonts.ready)
      const button = (name: string) => page.getByRole("button", { name, exact: true })
      const check = async (view: string) => {
        await page.evaluate(() =>
          Promise.all(
            document
              .getAnimations()
              .filter((a) => a.effect?.getTiming().iterations === 1)
              .map((a) => a.finished.catch(() => {})),
          ),
        )
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze()
        expect(
          results.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })),
          view,
        ).toEqual([])
      }
      await check("Network")
      if (width === 390)
        for (const panel of ["Controls", "Telemetry"]) {
          await button(panel).click()
          await check(panel)
          await page.keyboard.press("Escape")
        }
      for (const name of ["Scenario Studio", "Guide", "Universe", "Benchmark"]) {
        await button(name).click()
        if (name === "Scenario Studio") await button("Add action").click()
        if (name === "Benchmark") {
          await button("Run benchmark").click()
          await expect(page.getByRole("img", { name: "GDD drift curves" })).toBeVisible({
            timeout: 45000,
          })
        }
        await check(name)
        await button("Close").click()
      }
    },
  )
}
