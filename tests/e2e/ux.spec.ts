import { test, expect, type Page } from "@playwright/test"

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
test.beforeEach(async ({ page }) => {
  await page.goto("/")
  await expect(page.locator(".counts")).toContainText("16 nodes")
  await page.evaluate(() => document.fonts.ready)
})

test("a view change never silently discards a run or schedule", async ({ page }) => {
  await button(page, "Scenario Studio").click()
  await button(page, "Add action").click()
  await button(page, "Add action").click()
  await button(page, "Apply scenario").click()
  await button(page, "Step +1").click()
  await button(page, "Core 16").click()
  await expect(page.locator(".step b")).toHaveText("01")
  await expect(page.locator(".next-action")).toContainText("Step 2")
  await button(page, "Full 44").click()
  await expect(page.getByRole("dialog")).toContainText("2 scheduled actions")
  await button(page, "Keep run").click()
  await expect(page.locator(".step b")).toHaveText("01")
  await button(page, "Step +1").click()
  await page.keyboard.press("ArrowRight")
  await expect(page.locator(".step b")).toHaveText("03")
  await page.getByLabel("Historical backtest year").selectOption("2024")
  await page.keyboard.press("Escape")
  await expect(page.getByLabel("Historical backtest year")).toHaveValue("2023")
  await button(page, "Full 44").click()
  await button(page, "Restart").click()
  await expect(page.locator(".counts")).toContainText("44 nodes")
  await expect(page.locator(".step b")).toHaveText("00")
})

test("save and switch waits for success and restores the active step and schedule", async ({ page }) => {
  const label = "Before Full 44 " + Date.now()
  await button(page, "Scenario Studio").click()
  await button(page, "Add action").click()
  await button(page, "Add action").click()
  await button(page, "Apply scenario").click()
  await button(page, "Step +1").click()
  await button(page, "Full 44").click()
  await button(page, "Save & switch").click()
  await page.getByLabel("Snapshot name").fill(label)
  await page.route("**/api/snapshots", async (route) => {
    if (route.request().method() === "POST") {
      await route.fulfill({ status: 503, json: { detail: "Test storage unavailable" } })
    } else await route.continue()
  })
  await button(page, "Save & switch").click()
  await expect(page.getByRole("dialog").locator(".error")).toBeVisible()
  await expect(page.locator(".counts")).toContainText("16 nodes")
  await expect(page.locator(".step b")).toHaveText("01")
  await page.unroute("**/api/snapshots")
  await button(page, "Save & switch").click()
  await expect(page.locator(".counts")).toContainText("44 nodes")
  await page.getByLabel("Snapshot switcher").selectOption({ label })
  await expect(page.locator(".counts")).toContainText("16 nodes")
  await expect(page.locator(".step b")).toHaveText("01")
  await expect(page.locator(".next-action")).toContainText("Step 2")
})

test("the default mask blocks bailout in the inspector, controls and schedule", async ({ page }) => {
  await button(page, "Scenario Studio").click()
  await button(page, "Add action").click()
  await page.locator(".event-row select").first().selectOption("bailout_node")
  await expect(page.locator('.event-row option[value="amer3"]')).toBeDisabled()
  await expect(page.locator('.event-row option[value="amer3"]')).toContainText("Blocked by default mask")
  await button(page, "Close").click()
  await page.getByLabel("Find entity").fill("Americanas")
  await page.getByLabel("Find entity").press("Enter")
  const inspector = (await page.locator(".inspector").boundingBox())!
  const legend = (await page.locator(".legend").boundingBox())!
  expect(inspector.y + inspector.height).toBeLessThanOrEqual(legend.y)
  await button(page, "Zoom in").click()
  await expect(page.locator(".zoom span")).toHaveText("125%")
  for (const area of [".inspector", ".control"]) {
    const region = page.locator(area)
    await expect(region.getByRole("button", { name: "Bailout", exact: true })).toBeDisabled()
    await expect(region.getByText(/mask prevents a bailout/i)).toBeVisible()
  }
  await page.getByRole("switch", { name: "Absorbing default mask" }).uncheck()
  await page.locator(".inspector").getByRole("button", { name: "Bailout", exact: true }).click()
  await expect(page.locator(".inspector")).toContainText("Healthy")
  await expect(page.locator(".toast")).toContainText("Americanas")
})

test("phone scenarios keep actions legible, feedback clear of playback and an inspector sheet", async ({
  page,
}) => {
  for (const width of [320, 390, 620]) {
    await page.setViewportSize({ width, height: 844 })
    await button(page, "Scenario Studio").click()
    await button(page, "Add action").click()
    const action = page.locator(".event-row select").first()
    for (const value of [
      "cut_liquidity",
      "sector_stress",
      "bailout_node",
      "rate_shock",
      "default_node",
    ]) {
      await action.selectOption(value)
      if (width === 390 && value === "sector_stress") {
        await expect(button(page, "Apply scenario")).toBeInViewport({ ratio: 1 })
        await page.locator(".scenario-inputs summary").click()
        await page.getByLabel("Starting Selic (%)").fill("12.5")
        await page.locator(".scenario-inputs summary").click()
        await expect(page.locator(".scenario-inputs summary")).toContainText("12.50%")
      }
      expect((await action.boundingBox())!.width).toBeGreaterThan(150)
      expect(
        await page.locator(".dialog-content").evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThan(2)
    }
    await page.locator(".event-row input").first().fill("121")
    await expect(page.getByText("Step must be 1–120.")).toBeVisible()
    await page.locator(".event-row input").first().fill("1")
    if (width !== 620) await button(page, "Close").click()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, "Apply scenario").click()
  await expect(page.locator(".next-action")).toContainText("Step 1")
  for (const name of ["Step +1", "Reset"]) {
    expect(
      await button(page, name).evaluate((el) => {
        const box = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
      }),
    ).toBeTruthy()
  }
  await button(page, "Step +1").click()
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(page.locator(".step b")).toBeVisible()
  await page.getByLabel("Find entity").fill("Americanas")
  await page.getByLabel("Find entity").press("Enter")
  await button(page, "Expand inspector").click()
  await expect(page.locator(".peer").first()).toBeVisible()
  await button(page, "Collapse inspector").click()
  expect((await page.locator(".inspector").boundingBox())!.height).toBeLessThan(128)
})

test("report preserves evaluated settings while the next sample size changes", async ({ page }) => {
  await button(page, "Benchmark").click()
  await button(page, "Run benchmark").click()
  await expect(page.getByText(/50 runs per model/)).toBeVisible({ timeout: 45000 })
  await button(page, "100 runs").click()
  await expect(page.getByText(/Next run uses 100/)).toBeVisible()
  await expect(page.locator(".report-context")).toContainText("16 nodes")
  await expect(page.locator(".report-context")).toContainText("Step 0")
  const chart = page.getByRole("img", { name: "GDD drift curves" })
  await chart.focus()
  await page.keyboard.press("ArrowLeft")
  await expect(page.getByText("k = 6", { exact: true })).toBeVisible()
  const result = page.waitForResponse(
    (r) => r.url().endsWith("/api/benchmarks") && r.request().method() === "POST",
  )
  await button(page, "Save run").click()
  expect((await (await result).json()).rollout_count).toBe(50)
})

test("Full 44 avoids text collisions and Focus view keeps the current step", async ({ page }) => {
  await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(".plot canvas")!
    const ctx = canvas.getContext("2d")!
    const fill = ctx.fillText.bind(ctx),
      clear = ctx.clearRect.bind(ctx)
    type Label = { name: string; x: number; y: number; width: number }
    const labels: Label[] = []
    Object.assign(window, { graphText: labels })
    ctx.clearRect = (...args) => {
      labels.length = 0
      canvas.dataset.lastDraw = canvas.clientWidth + "x" + canvas.clientHeight
      clear(...args)
    }
    ctx.fillText = (text, x, y, maxWidth) => {
      if (!/^\.?[\d.]+$/.test(text))
        labels.push({ name: text, x, y, width: ctx.measureText(text).width })
      fill(text, x, y, maxWidth)
    }
  })
  await button(page, "Full 44").click()
  await button(page, "R$").click()
  await button(page, "Step +1").click()
  await button(page, "Focus network").click()
  await expect(page.locator(".telemetry")).toBeHidden()
  await expect(page.locator(".step b")).toHaveText("01")
  await page.keyboard.press("f")
  await expect(page.locator(".telemetry")).toBeVisible()
  await expect(page.locator(".step b")).toHaveText("01")
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [390, 844],
    [375, 667],
    [320, 740],
  ]) {
    await page.setViewportSize({ width, height })
    // Wait for the network's redraw after ResizeObserver, not an earlier frame.
    await page.waitForFunction(() => {
      const canvas = document.querySelector<HTMLCanvasElement>(".plot canvas")!
      return canvas.dataset.lastDraw === canvas.clientWidth + "x" + canvas.clientHeight
    })
    const rendered = await page.evaluate(() => {
      const labels = (
        window as typeof window & { graphText: { name: string; x: number; y: number; width: number }[] }
      ).graphText
      const clashes = labels.flatMap((a, i) =>
        labels
          .slice(i + 1)
          .filter((b) => Math.abs(b.x - a.x) < (b.width + a.width) / 2 && Math.abs(b.y - a.y) < 12)
          .map((b) => [a.name, b.name]),
      )
      return {
        clashes,
        amounts: labels.filter((l) => l.name.startsWith("R$")).length,
        names: labels.map((l) => l.name),
        overflows: [...document.querySelectorAll(".topbar,.legend,.playbar,.map-tools,.presets button")]
          .filter((n) => n.scrollWidth - n.clientWidth > 1)
          .map((n) => n.className),
      }
    })
    expect(rendered.clashes).toEqual([])
    expect(rendered.amounts, "visible exposures at " + width + "×" + height).toBeGreaterThan(0)
    expect(rendered.names).toContain("Americanas")
    expect(rendered.overflows).toEqual([])
  }
})

test("hover and drag redraw the canvas without a React commit", async ({ page }) => {
  await page.addInitScript(() => {
    let commits = 0
    Object.defineProperty(window, "__REACT_DEVTOOLS_GLOBAL_HOOK__", {
      value: {
        supportsFiber: true,
        renderers: new Map(),
        inject: () => 1,
        onCommitFiberRoot: () => {
          commits++
        },
        onCommitFiberUnmount: () => {},
        onPostCommitFiberRoot: () => {},
      },
    })
    Object.defineProperty(window, "commitsDuringTest", { get: () => commits })
  })
  await page.reload({ waitUntil: "networkidle" })
  await page.evaluate(() => document.fonts.ready)
  const count = () =>
    page.evaluate(() => (window as typeof window & { commitsDuringTest: number }).commitsDuringTest)
  const canvas = page.locator(".plot canvas").first()
  const box = (await canvas.boundingBox())!
  const pad = Math.min(box.width * 0.095, Math.max(30, box.height * 0.082))
  const x = box.x + pad + 0.463 * (box.width - 2 * pad),
    y = box.y + pad + 0.36 * (box.height - 2 * pad)
  const initial = await count()
  expect(initial).toBeGreaterThan(0)
  await page.mouse.move(x, y)
  await expect(page.locator(".hud")).toContainText("Americanas")
  await page.mouse.down()
  await page.mouse.move(x - 70, y + 40, { steps: 16 })
  await page.mouse.up()
  await page.evaluate(() => new Promise(requestAnimationFrame))
  expect(await count()).toBe(initial)
  await button(page, "Step +1").click()
  await expect.poll(count).toBeGreaterThan(initial)
})
