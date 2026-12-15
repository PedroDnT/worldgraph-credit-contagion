const { chromium } = require("@playwright/test")
const { pathToFileURL } = require("node:url")
const assert = require("node:assert/strict")
;(async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 880 },
        offline: !process.env.LIVE_URL,
      })
      const errors = []
      page.on("pageerror", (e) => errors.push(e.message))
      await page.goto(process.env.LIVE_URL || pathToFileURL("apps/web/public/Americanas.html").href)
      assert.equal(await page.locator("#bars strong").last().textContent(), "80 / 100")
      assert.equal(await page.locator("#total").innerText(), "2,69%")
      assert.equal(await page.locator("#actual").innerText(), "-2,15%")
      assert.equal(await page.locator("#network path").count(), 5)
      if (process.env.CAPTURE)
        await page.screenshot({ path: "test-results/americanas" + width + ".png" })
      await page.locator("tbody button").first().click()
      assert.doesNotMatch(await page.locator("#selection").innerText(), /IAJA WA 4/)
      await page.click("#reset")
      await page.selectOption("#top", "50")
      assert.equal(await page.locator("#bars strong").last().textContent(), "45 / 50")
      await page.selectOption("#day", "12")
      assert.equal(await page.locator("#bars strong").last().textContent(), "39 / 49")
      await page.click("#example")
      assert.equal(await page.locator("tbody tr").count(), 2)
      assert.match(await page.locator("tbody").innerText(), /-2,15%/)
      await page.selectOption("#filter", "all")
      await page.fill("#search", "36.875.602/0001-30")
      assert.equal(await page.locator("tbody tr").count(), 1)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      if (process.env.LIVE_URL) {
        await page.locator("header a").last().click()
        await page.waitForSelector(".map-heading")
        await page.getByRole("link", { name: "Back to demo" }).click()
        await page.waitForSelector("#network path", { state: "attached" })
      }
      assert.deepEqual(errors, [])
      console.log(width, "OK")
      await page.close()
    }
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
