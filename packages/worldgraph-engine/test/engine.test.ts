import { describe, it, expect } from "vitest"
import {
  advance,
  applyAction,
  catalog,
  DEFAULT,
  fan,
  initialize,
  layout,
  metrics,
  parameters,
  relations,
  rolloutBatch,
  sample,
  universe,
  weight,
  type Action,
  type Layout,
  type Year,
} from "../src"

const ids = catalog.map((n) => n.id)
const start = (year: Year = 2023) => initialize(universe(year), parameters(year))
const rescue: Action = { step: 1, type: "bailout_node", target: "amer3", value: 0 }
const shock: Action = { ...rescue, type: "default_node", target: "btg_corp" }

describe("reference", () => {
  it("keeps core, extension, seed years and directed edge identity intact", () => {
    expect(start().nodes).toHaveLength(16)
    expect(universe(2024, ids).nodes).toHaveLength(44)
    expect(new Set(ids).size).toBe(44)
    expect(relations).toHaveLength(64)
    expect(relations.every((e) => ids.includes(e.source) && ids.includes(e.target))).toBe(true)
    expect(metrics(start())).toMatchObject({
      defaulted: 1,
      stressed: 1,
      matched: 1,
      realized: 3,
      f1: 0.5,
    })
    expect(metrics(start(2022)).f1).toBeNull()
    expect(metrics(initialize({ nodes: [], edges: [] }, parameters(2026))).drawdown).toBe(0)
    expect(universe(2023, ids, false).nodes.every((n) => n.z === n.baseZ)).toBe(true)
  })
  it("measures weakly connected distress after pruning", () => {
    const s = applyAction(start(), shock)
    expect(metrics(s).lcc).toBe(2)
    expect(metrics(advance(s)).drift).toBeGreaterThan(0)
  })
})
describe("controlled transitions", () => {
  it("keeps absorbing defaults irreversible across steps and bailouts", () => {
    const initial = start()
    let s = applyAction(initial, rescue)
    expect(s.trace[0].text).toContain("blocked")
    for (let step = 0; step < 50; step++) {
      s = advance(s)
      expect(s.nodes.filter((n) => n.ever).every((n) => n.z >= DEFAULT)).toBe(true)
    }
    expect(metrics(s).phantom).toBe(0)
    expect(initial).toEqual(start())
  })
  it("exposes phantom recovery with the mask off and distinguishes intervention", () => {
    let s = start()
    s.params.absorbing = false
    expect(applyAction(s, rescue).nodes[0].z).toBe(0.18)
    s.params.noise = 0
    for (let i = 0; i < 8; i++) s = advance(s)
    expect(metrics(s).phantom).toBeGreaterThan(0)
  })
  it("rewrites only in WorldGraph, with fire sales and pruned liquidity messages", () => {
    const s = start()
    s.params.noise = 0
    const dynamic = advance(s, [shock])
    const fixed = advance(s, [shock], "static")
    const independent = advance(s, [shock], "hazard")
    expect(metrics(dynamic).pruned).toBeGreaterThan(0)
    expect(fixed.edges).toEqual(s.edges)
    expect(fixed.nodes).not.toEqual(independent.nodes)
    s.params.dynamic = false
    expect(advance(s, [shock])).toEqual({ ...fixed, params: s.params })
    const fire = advance(start(), [
      { ...shock, target: "sparta" },
      { ...shock, target: "kapitalo" },
    ])
    const link = fire.edges.find((e) => e.firesale)!
    expect(weight(link)).toBeCloseTo(link.weight * 2.5)
    expect(advance(fire).pulses).toContain(link.id)
    expect(advance(fire).edges.some((e) => weight(e) === 0)).toBe(true)
  })
  it("schedules rate, sector and liquidity events on the requested step", () => {
    const pending: Action = { step: 2, type: "rate_shock", target: "", value: 300 }
    const s = advance(start(2022), [
      pending,
      { ...shock, type: "sector_stress", target: "Retail", value: 0.87 },
    ])
    expect(s.params.selic).toBe(13.75)
    expect(s.nodes.filter((n) => n.z >= DEFAULT)).toHaveLength(2)
    const next = advance(s, [pending])
    expect(next.params.selic).toBe(16.75)
    expect(metrics(applyAction(next, { ...shock, type: "cut_liquidity" })).pruned).toBeGreaterThan(0)
  })
  it("records new defaults after simultaneous transmission and edge pruning", () => {
    let s = start()
    s.params.selic = 40
    for (let k = 0; k < 12; k++) s = advance(s)
    expect(metrics(s).defaulted).toBeGreaterThan(4)
    expect(metrics(s).lcc).toBeGreaterThan(1)
  })
})
describe("layout and distributions", () => {
  it.each<Layout>(["Clustered Columns", "Force-Directed", "Radial Systemic Hub", "Contagion Hop Tree"])(
    "places every node with %s",
    (mode) => {
      const s = advance(start(), [{ ...shock, target: "kapitalo" }])
      const g = universe(2026, ids)
      expect(layout({ nodes: [], edges: [] }, mode).size).toBe(0)
      expect(layout(s, mode).size).toBe(16)
      const pos = layout(g, mode)
      expect(pos.size).toBe(44)
      for (const p of pos.values()) expect([p.x, p.y].every((x) => x > 0 && x < 1)).toBe(true)
      expect(layout(universe(2022, ["amer3"]), mode).size).toBe(1)
    },
  )
  it("reproduces split batches and quantiles for 50 paired samples", () => {
    const s = start()
    const batch = rolloutBatch(s, [], 0, 50)
    expect(rolloutBatch(s, [], 25, 1).static[0]).toEqual(batch.static[25])
    expect(sample(s, [], "worldgraph", 1)).not.toEqual(sample(s, [], "worldgraph", 2))
    const bands = fan(batch.worldgraph)
    expect(bands).toHaveLength(12)
    expect(bands.every((b) => b.p10 <= b.p50 && b.p50 <= b.p90)).toBe(true)
    expect(new Set(batch.worldgraph.map((r) => r.phantom))).toEqual(new Set([0]))
  })
})
