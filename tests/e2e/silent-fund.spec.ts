import { test, expect } from "@playwright/test"
import { pathToFileURL } from "node:url"

test("Silent Fund runs offline and withholds the call when Harbor goes dark", async ({
  page,
  context,
}) => {
  const url = pathToFileURL("apps/web/public/The-Silent-Fund.html").href
  const requests: string[] = []
  page.on("request", (request) => requests.push(request.url()))
  await context.setOffline(true)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  const beacon = page.locator('[data-fund="Beacon"] .number')
  await expect(beacon).toHaveText("?")
  await page.getByRole("button", { name: "Infer the links" }).click()
  await expect(page.locator("h1")).toContainText("14 networks")
  const mask = page.getByRole("combobox")
  await mask.selectOption({ label: "Harbor" })
  await expect(page.locator("h1")).toContainText("28 networks")
  await expect(page.locator("h1")).toContainText("No clear call")
  await mask.selectOption({ label: "None" })
  await page.getByRole("button", { name: "Reveal the outcome" }).click()
  await expect(beacon).toHaveText("86")
  await page.getByRole("switch").click()
  await expect(beacon).toHaveText("25")
  expect(requests).toEqual([url])
})
