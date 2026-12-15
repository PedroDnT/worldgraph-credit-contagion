import { test, expect, type Page } from "@playwright/test"
import { catalog, universe } from "../../packages/worldgraph-engine/src"

const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true })
const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  errors.set(page, [])
  page.on("pageerror", (e) => errors.get(page)!.push(e.message))
  await page.goto("/")
  await expect(page.getByText("16 nodes", { exact: false })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
})
test.afterEach(async ({ page }) => expect(errors.get(page)).toEqual([]))

test("canvas, drag, zoom, highlighting, actions, shortcuts and layouts", async ({ page }) => {
  const canvas = page.locator(".plot canvas").first()
  const box = (await canvas.boundingBox())!
  const pad = Math.min(box.width * 0.095, Math.max(30, box.height * 0.082))
  const x = box.x + pad + 0.463 * (box.width - 2 * pad),
    y = box.y + pad + 0.36 * (box.height - 2 * pad)
  await page.mouse.move(x, y)
  await expect(page.locator(".hud")).toContainText("Americanas")
  await page.mouse.down()
  await page.mouse.move(x + 81, y - 40, { steps: 12 })
  await page.mouse.up()
  await page.mouse.click(x + 81, y - 40)
  await expect(page.getByRole("region", { name: "Entity inspector" })).toContainText("Americanas")
  await page.locator(".peer").first().click()
  await expect(page.locator(".inspector h2")).not.toContainText("Americanas")
  await page.keyboard.press("Escape")
  await expect(page.locator(".inspector")).toHaveCount(0)
  await page.keyboard.press("ArrowRight")
  await expect(page.locator(".step b")).toHaveText("01")
  await page.keyboard.press("r")
  await expect(page.locator(".step b")).toHaveText("00")
  await button(page, "Zoom in").click()
  await expect(page.locator(".zoom span")).toHaveText("125%")
  await button(page, "Fit graph").click()
  await button(page, "Full 44").click()
  await expect(page.locator(".counts")).toContainText("44 nodes")
  for (const layout of [
    "Radial Systemic Hub",
    "Contagion Hop Tree",
    "Force-Directed",
    "Clustered Columns",
  ]) {
    await page.getByLabel("Graph layout").selectOption(layout)
    await page.evaluate(() => new Promise(requestAnimationFrame))
  }
  await page.getByLabel("Find entity").fill("braskem")
  await page.getByLabel("Find entity").press("Enter")
  await expect(page.locator(".inspector h2")).toContainText("Braskem")
  await button(page, "Inject default").click()
  await expect(page.locator(".inspector")).toContainText("Defaulted")
  await button(page, "Close inspector").click()
  await button(page, "Core 16").click()
  await button(page, "Restart").click()
  await button(page, "Play").click()
  await expect.poll(() => page.locator(".step b").innerText()).not.toEqual("00")
  await button(page, "Pause").click()
  await button(page, "Reset").click()
  await button(page, "Selic +300 bps").click()
  await expect(page.getByLabel("Selic", { exact: true })).toHaveValue("16.75")
})

async function save(page: Page, label: string) {
  await button(page, "Save snapshot").click()
  await page.getByLabel("Snapshot name").fill(label)
  await button(page, "Save to database").click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(page.locator(".save-group option:checked")).toHaveText(label)
}
test("snapshot comparison, reload and exact random replay", async ({ page }) => {
  const tag = Date.now()
  await save(page, "Baseline " + tag)
  await button(page, "Step +1").click()
  await save(page, "Step 1 " + tag)
  await button(page, "Step +1").click()
  const values = await page.locator(".kpi b").allTextContents()
  await page.reload()
  await button(page, "Universe").click()
  await button(page, "Saved snapshots").click()
  await page.getByLabel("Compare Baseline " + tag).check()
  await page.getByLabel("Compare Step 1 " + tag).check()
  await expect(page.locator(".mini-graph")).toHaveCount(2)
  await expect(page.getByText("Pruned", { exact: true })).toBeVisible()
  if ((await (await page.request.get("/api/health")).json()).pyg_export) {
    const file = page.waitForEvent("download")
    await page.getByRole("link", { name: "Download PyG for Step 1 " + tag }).click()
    expect((await file).suggestedFilename()).toMatch(/^worldgraph-.+\.pt$/)
    expect(await (await file).failure()).toBeNull()
  }
  await expect(page.getByText("Stress change Δz", { exact: false })).toBeVisible()
  await page
    .locator(".saved-row")
    .filter({ hasText: "Step 1 " + tag })
    .getByRole("button", { name: "Load", exact: true })
    .click()
  await expect(page.locator(".step b")).toHaveText("01")
  await button(page, "Step +1").click()
  await expect(page.locator(".kpi b")).toHaveText(values)
})

test("dated debtor ranks stay separate and comparisons fit on phones", async ({ page }) => {
  const graph = universe(2023)
  const debtor = graph.nodes.find((n) => n.type === "originator")!
  const fund = graph.nodes.find((n) => n.type === "vehicle")!
  const labels: string[] = []
  for (const date of ["2023-03-31", "2023-12-31"]) {
    const id = "rank:fixture:" + date + ":1"
    const label = "Preview " + date + " " + Date.now()
    labels.push(label)
    const response = await page.request.post("/api/snapshots", {
      data: {
        label,
        source: "silo_v2",
        as_of_date: date,
        backtest_year: 2023,
        selic_rate: 13.75,
        nodes_json: [fund, { ...debtor, id, name: "Anonymous debtor #1", origin: "fidc/sacados" }],
        // The same local edge ID can refer to a different debtor in each period.
        edges_json: [
          { ...graph.edges[0], id: "live28", type: "owes_receivable", source: id, target: fund.id },
        ],
        silo_provenance: { partial: true },
      },
    })
    expect(response.status()).toBe(201)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await button(page, "Universe").click()
  await button(page, "Saved snapshots").click()
  for (const label of labels) await page.getByLabel("Compare " + label).check()
  await expect(page.getByText("Link changes · 2")).toBeVisible()
  await expect(page.locator(".comparison-note")).toContainText("Anonymous debtor ranks")
  await expect(page.locator(".comparison-note")).toContainText("Partial coverage")
  await expect(page.getByText("Stress change Δz · 1 common entity")).toBeVisible()
  for (const width of [320, 390, 620, 660]) {
    await page.setViewportSize({ width, height: 844 })
    expect(
      await page.locator(".dialog-content").evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThan(2)
    expect(
      await button(page, "Save current").evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThan(2)
  }
})

test("schedule interventions, persist and export/import JSON", async ({ page }) => {
  await button(page, "Scenario Studio").click()
  await page.getByLabel("Scenario name").fill("Rate intervention")
  await button(page, "Add action").click()
  await page.locator(".event-row select").first().selectOption("rate_shock")
  await button(page, "Add action").click()
  await page.locator(".event-row").last().getByLabel("Entity").selectOption("movi3")
  await button(page, "Save scenario").click()
  await expect(page.getByText("Saved · Rate intervention")).toBeVisible()
  const dl = page.waitForEvent("download")
  await button(page, "Export").click()
  await page.locator("input[type=file]").setInputFiles(await (await dl).path())
  await expect(button(page, "Save scenario")).toBeVisible()
  await button(page, "Apply scenario").click()
  await button(page, "Step +1").click()
  await expect(page.locator(".log-lines")).toContainText("16.75%")
  await button(page, "Step +1").click()
  await expect(page.locator(".log-lines")).toContainText("Movida")
})

test("worker rollouts, FastAPI evaluation and saved report", async ({ page }) => {
  await button(page, "Benchmark").click()
  await button(page, "Run benchmark").click()
  await expect(page.getByRole("img", { name: "GDD drift curves" })).toBeVisible({ timeout: 45000 })
  await expect(page.getByRole("img", { name: "Monte Carlo fan chart" })).toBeVisible()
  await expect(page.getByText("50 runs per model", { exact: false })).toBeVisible()
  await button(page, "Save run").click()
  await expect(button(page, "Run saved")).toBeVisible()
  await button(page, "Close").click()
  await button(page, "Benchmark").click()
  await page.locator(".past-run").first().click()
  await expect(page.getByRole("img", { name: "GDD drift curves" })).toBeVisible()
})

test("mobile controls and guide fit narrow displays", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, "Controls").click()
  await button(page, "FIDC Freeze").click()
  await button(page, "Dismiss panel").click()
  await button(page, "Telemetry").click()
  await expect(page.getByText("Distressed LCC", { exact: true })).toBeVisible()
  await page.keyboard.press("Escape")
  await button(page, "Guide").click()
  for (const name of ["Nodes & edges", "System KPIs", "Backtest & GDD", "Graph-RSSM"]) {
    await button(page, name).click()
    expect(
      await page.locator(".dialog-content").evaluate((n) => n.scrollWidth - n.clientWidth),
    ).toBeLessThan(2)
  }
  await page.keyboard.press("Escape")
  expect(await page.locator(".topbar").evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThan(2)
})

test("200 nodes remain interactive during drag", async ({ page }) => {
  const base = universe(
    2022,
    catalog.map((n) => n.id),
  )
  const nodes = Array.from({ length: 200 }, (_, i) => ({
    ...base.nodes[i % 44],
    name: "Stress fixture " + i,
    id: "n" + i,
  }))
  const edges = Array.from({ length: 380 }, (_, i) => ({
    ...base.edges[i % 64],
    source: "n" + (i % 200),
    target: "n" + ((i + 13 + (i % 7)) % 200),
    id: "e" + i,
  }))
  await page.route("**/api/silo/graph?*", (r) =>
    r.fulfill({
      json: {
        source: "catalog",
        nodes_json: nodes,
        edges_json: edges,
        selic_rate: 13.75,
        backtest_year: 2023,
        as_of_date: "2023-12-31",
        silo_provenance: {},
      },
    }),
  )
  await page.locator(".connector summary").click()
  await button(page, "Sync Live SILO v2").click()
  await expect(page.locator(".counts")).toContainText("200 nodes")
  const plot = page.locator(".plot canvas").first()
  const box = (await plot.boundingBox())!
  // Find a real hit target in the first column; the exact geometry depends on density.
  const counts = nodes.filter((n) => n.type === "originator").length
  const rows = Math.ceil(Math.sqrt(nodes.length * 1.2))
  const total = ["originator", "issuer", "vehicle", "fund"].reduce(
    (sum, type) => sum + Math.ceil(nodes.filter((n) => n.type === type).length / rows),
    0,
  )
  const pad = Math.min(box.width * 0.095, Math.max(30, box.height * 0.082))
  const x = box.x + pad + (0.5 / total) * (box.width - 2 * pad)
  const y = box.y + pad + (0.5 / Math.ceil(counts / Math.ceil(counts / rows))) * (box.height - 2 * pad)
  await page.mouse.move(x, y)
  await expect(page.locator(".hud")).toContainText("Stress fixture")
  await page.mouse.down()
  const stats = await plot.evaluate(
    async (canvas, { x, y }) => {
      const times: number[] = []
      const ctx = (canvas as HTMLCanvasElement).getContext("2d")!
      const clear = ctx.clearRect.bind(ctx)
      let draws = 0
      ctx.clearRect = (...args) => {
        draws++
        clear(...args)
      }
      for (let i = 0; i < 60; i++) {
        canvas.dispatchEvent(
          new PointerEvent("pointermove", {
            clientX: x + i,
            clientY: y + Math.sin(i / 10) * 20,
            pointerId: 1,
          }),
        )
        times.push(await new Promise<number>((resolve) => requestAnimationFrame(resolve)))
      }
      ctx.clearRect = clear
      return { fps: (1000 * (times.length - 1)) / (times[times.length - 1] - times[0]), draws }
    },
    { x, y },
  )
  await page.mouse.up()
  console.log("200-node drag", stats.fps.toFixed(1), "fps and", stats.draws, "draws")
  expect(stats.draws).toBeGreaterThan(50)
  if (process.env.MIN_DRAG_FPS)
    expect(stats.fps).toBeGreaterThanOrEqual(Number(process.env.MIN_DRAG_FPS))
  await page.getByLabel("Find entity").fill("Stress fixture 199")
  await page.getByLabel("Find entity").press("Enter")
  await expect(page.locator(".inspector h2")).toHaveText("Stress fixture 199")
})

test("live SILO preview via the Vite proxy and database replay", async ({ page }) => {
  test.skip(!process.env.LIVE_SILO, "Requires anonymous SILO connectivity")
  await page.locator(".connector summary").click()
  const response = page.waitForResponse((r) => r.url().includes("/api/silo/graph?"))
  await button(page, "Sync Live SILO v2").click()
  const data = await (await response).json()
  expect(data.source).toBe("silo_v2")
  expect(data.silo_provenance.feeds["macro/series"].accepted).toBeGreaterThan(0)
  await expect(page.locator(".counts")).toContainText(data.nodes_json.length + " nodes")
  const label = "SILO " + Date.now()
  await save(page, label)
  await button(page, "Core 16").click()
  await page.getByLabel("Snapshot switcher").selectOption({ label })
  await expect(page.locator(".counts")).toContainText(data.nodes_json.length + " nodes")
})
