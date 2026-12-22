import { expect, test } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"

for (const width of [1440, 390]) {
  test("demo to historical replay and isolated comparison at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto("/The-Silent-Fund.html")
    const launch = page.getByRole("link", { name: "Open full simulator" })
    await expect(launch).toBeHidden()
    await page.getByRole("button", { name: "Infer the links" }).click()
    await page.getByRole("button", { name: "Reveal the outcome" }).click()
    await expect(launch).toBeVisible()
    if (process.env.REPLAY_CAPTURE)
      await page.screenshot({ path: "test-results/demo" + width + ".png", fullPage: true })
    await launch.click()
    await expect(page.locator(".map-heading")).toContainText("44 entities")
    await page.evaluate(() => document.fonts.ready)
    if (process.env.REPLAY_CAPTURE)
      await page.screenshot({ path: "test-results/replay" + width + ".png", fullPage: true })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    const checks = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()
    expect(checks.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
    await page.getByText("Compare all 44 entities").click()
    await expect(page.locator("tbody tr")).toHaveCount(44)
    await page.getByLabel(/historical event/).selectOption("agxy3")
    await page.getByLabel(/one assumption/).selectOption("second")
    await page.getByLabel("Second entity").selectOption("ligt3")
    await page.getByRole("slider").press("ArrowLeft")
    const pending = page.waitForEvent("popup")
    await page.getByRole("link", { name: "Compare in new tab" }).click()
    const tab = await pending
    await expect(tab.getByRole("slider")).toHaveValue("11")
    await expect(tab.locator("h1")).toHaveText("What changed?")
    await expect(tab.locator(".replay-summary")).toContainText("AgroGalaxy")
    await expect(tab.locator(".replay-summary")).toContainText("Light")
    await tab.getByText("Compare all 44 entities").click()
    const light = tab.getByRole("row").filter({ hasText: "Light S.A." })
    expect(Number(await light.locator("td").nth(2).innerText())).toBeGreaterThanOrEqual(85)
    await tab.getByRole("slider").press("Home")
    await expect(light.locator("td").last()).toHaveText("0")
    await expect(page.getByRole("slider")).toHaveValue("11")
    await page.getByRole("link", { name: "Back to demo" }).click()
    await expect(page.locator("#story")).toBeVisible()
    await expect(page.locator("#headline")).toContainText("EXES")
  })
}
test("advanced tools open the full catalog with the selected shock", async ({ page }) => {
  await page.goto("/workbench?advanced=1&case=ligt3")
  await expect(page.locator(".counts")).toContainText("44 nodes")
  await page.getByRole("button", { name: "Step +1", exact: true }).click()
  await expect(page.getByRole("button", { name: "Light replay", exact: true })).toBeAttached()
})

test("compare matched paths with lower exposure and higher rates", async ({ page }) => {
  for (const change of ["half", "rates"]) {
    await page.goto("/workbench?case=amer3&compare=1&change=" + change)
    await page.getByText("Compare all 44 entities").click()
    const values = await page.locator("tbody td:last-child").allTextContents()
    expect(values.some((v) => (change === "half" ? Number(v) < 0 : Number(v) > 0))).toBeTruthy()
    await page.getByRole("slider").press("Home")
    await expect(page.locator("tbody td:last-child")).toHaveText(Array(44).fill("0"))
  }
})
