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
      await page.click('a[href="?caso=comparar"]')
      const results = page.locator(".twins strong")
      assert.deepEqual(await results.allTextContents(), ["5", "5", "5", "0", "0", "0", "1", "2", "2"])
      if (process.env.CAPTURE)
        await page.screenshot({ path: "test-results/agro/three" + width + ".png" })
      await page.selectOption("#measure", "15")
      assert.deepEqual(await results.allTextContents(), ["5", "5", "5", "1", "1", "1", "5", "4", "5"])
      await page.selectOption("#measure", "6")
      assert.deepEqual(await results.allTextContents(), ["5", "5", "5", "0", "0", "0", "1", "2", "2"])
      await page.selectOption("#size", "100")
      assert.match(await page.locator(".twins").innerText(), /Sem lista de 100/)
      assert.deepEqual(await results.allTextContents(), ["65", "65", "80", "1", "1", "1"])
      await page.selectOption("#measure", "15")
      assert.deepEqual(await results.allTextContents(), ["92", "92", "90", "3", "3", "3"])
      await page.selectOption("#measure", "9")
      assert.deepEqual(await results.allTextContents(), ["68", "68", "81", "23", "22", "41"])
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      if (process.env.CAPTURE) await page.screenshot({ path: "test-results/compare" + width + ".png" })
      await page.click('.twins a[href="?caso=light"]')
      assert.equal(await page.locator("#actual").innerText(), "0,34%")
      assert.equal(await page.locator("#total").innerText(), "1,37%")
      assert.equal(await page.locator("#network path").count(), 3)
      assert.equal(await page.locator("#bars strong").last().innerText(), "1 / 100")
      await page.selectOption("#day", "11")
      assert.equal(await page.locator("#bars strong").last().innerText(), "3 / 100")
      await page.click("#example")
      assert.equal(await page.locator("tbody tr").count(), 2)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.click('.tabs a[href="?caso=agrogalaxy"]')
      assert.equal(await page.locator("#total").innerText(), "2,18%")
      assert.equal(await page.locator("#actual").innerText(), "-2,26%")
      assert.match(await page.locator("#network").textContent(), /CRA022009KI/)
      if (process.env.CAPTURE) await page.screenshot({ path: "test-results/agro/exes" + width + ".png" })
      assert.equal(await page.locator("#vehicleList button").count(), 3)
      for (const btn of await page.locator("#vehicleList button").all()) {
        await btn.click()
        assert.ok(
          (await page.locator("#network").textContent()).includes(
            (await btn.innerText()).split("\n")[0],
          ),
        )
      }
      await page.click("#cap")
      assert.match(await page.locator("#basis").innerText(), /inferida/)
      assert.equal(await page.locator("#actual").innerText(), "-33,89%")
      await page.click("#more")
      assert.equal(await page.locator("tbody tr").count(), 20)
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
