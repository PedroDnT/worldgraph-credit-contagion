import type { Action, Edge, Graph, Model, Params, Simulation, Trace } from "./types"

export const DEFAULT = 0.85
export const STRESS = 0.45
export const clamp = (x: number, min = 0, max = 1) => Math.max(min, Math.min(max, x))
export const weight = (e: Edge) => (e.pruned ? 0 : e.weight * (e.firesale ? 2.5 : 1))

export function initialize(graph: Graph, params: Params, seed = 42): Simulation {
  return {
    nodes: graph.nodes,
    edges: graph.edges,
    params,
    seed,
    step: 0,
    trace: [],
    pulses: [],
    recoveries: 0,
    defaultTransitions: graph.nodes.filter((n) => n.z >= DEFAULT).length,
  }
}

function record(s: Simulation, kind: Trace["kind"], text: string) {
  s.trace.push({ step: s.step, kind, text })
}

function intervene(s: Simulation, a: Action) {
  const targets = s.nodes.filter((n) =>
    a.type === "sector_stress" ? n.sector === a.target : n.id === a.target,
  )
  if (a.type === "rate_shock") {
    s.params.selic = clamp(s.params.selic + a.value / 100, 0, 50)
    record(s, "action", `Selic → ${s.params.selic.toFixed(2)}%`)
  }
  for (const n of targets) {
    const previous = n.z
    switch (a.type) {
      case "default_node":
        n.h = n.z = 0.96
        break
      case "bailout_node":
        if (s.params.absorbing && n.ever) {
          record(s, "action", `Bailout blocked by default mask · ${n.name}`)
          continue
        }
        n.z = 0.18
        n.h = 0.2
        break
      case "sector_stress":
        n.h = n.z = clamp(n.z + a.value)
        break
      case "cut_liquidity":
        for (const edge of s.edges) {
          if (edge.type === "provides_liquidity" && (edge.source === n.id || edge.target === n.id))
            edge.pruned = true
        }
        break
    }
    if (previous < DEFAULT && n.z >= DEFAULT) {
      s.defaultTransitions++
      n.ever = true
    }
    // Explicit rescue is an intervention, not spontaneous model recovery.
    record(s, "action", `${a.type.replaceAll("_", " ")} · ${n.name}`)
  }
}

function copy(s: Simulation): Simulation {
  return {
    ...s,
    nodes: s.nodes.map((n) => ({ ...n })),
    edges: s.edges.map((e) => ({ ...e })),
    params: { ...s.params },
    trace: [],
    pulses: [],
  }
}

export function applyAction(sim: Simulation, action: Action) {
  const next = copy(sim)
  intervene(next, action)
  return next
}

// SplitMix32 stream stored on the state, so snapshot replay consumes the same variates.
function uniform(s: Simulation) {
  s.seed = (s.seed + 0x9e3779b9) >>> 0
  let x = s.seed
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad)
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97)
  return (((x ^ (x >>> 15)) >>> 0) + 0.5) / 4294967296
}
function normal(s: Simulation) {
  return Math.sqrt(-2 * Math.log(uniform(s))) * Math.cos(2 * Math.PI * uniform(s))
}

export function advance(
  sim: Simulation,
  actions: Action[] = [],
  model: Model = "worldgraph",
): Simulation {
  const s = copy(sim)
  s.step++
  for (const a of actions) if (a.step === s.step) intervene(s, a)
  const p = s.params
  const nodes = new Map(s.nodes.map((n) => [n.id, n]))
  const messages = new Map(s.nodes.map((n) => [n.id, 0]))
  function transmit(edge: Edge, id: string, amount: number) {
    messages.set(id, messages.get(id)! + amount)
    if (amount > 0.04) s.pulses.push(edge.id)
  }
  if (model !== "hazard")
    for (const e of s.edges) {
      if (e.pruned) continue
      const src = nodes.get(e.source)!,
        dst = nodes.get(e.target)!
      if (e.type === "provides_liquidity") {
        if (src.z < 0.5) transmit(e, dst.id, -0.03 * p.liquidity)
      } else if (e.type === "co_holds_illiquid") {
        const fire = weight(e) * (e.firesale ? 2.4 : 0.6) * 0.65
        if (src.z > 0.55) transmit(e, dst.id, (src.z - 0.5) * fire)
        if (dst.z > 0.55) transmit(e, src.id, (dst.z - 0.5) * fire)
      } else if (src.z > 0.35) {
        const severity = src.z >= DEFAULT ? 1.35 : (src.z - 0.35) * 1.45
        transmit(e, dst.id, severity * weight(e) * (e.type === "holds_debt" ? 0.52 : 0.55))
      }
    }
  const previous = new Set(s.nodes.filter((n) => n.z >= DEFAULT).map((n) => n.id))
  for (const n of s.nodes) {
    const liq = n.baseLiq * p.liquidity
    const pressure =
      ((Math.max(0, p.selic - p.baseline) / 100) * n.baseLev * p.leverage * 2.2) / Math.max(0.4, liq)
    const incoming = messages.get(n.id)!
    const target = clamp(n.baseZ + pressure + incoming - 0.045 * (liq - 1), 0.05)
    n.h = clamp(0.62 * n.h + 0.38 * target + incoming * 0.45, 0.04)
    n.z = clamp(0.42 * n.z + 0.58 * n.h + normal(s) * p.noise * 0.45, 0.03)
    if (p.absorbing && n.ever) {
      n.z = Math.max(n.z, 0.9)
      n.h = Math.max(n.h, 0.9)
    }
  }
  // Decide all topology updates from the same post-transition state.
  const hits = new Map<string, number>()
  if (model === "worldgraph" && p.dynamic)
    for (const edge of s.edges) {
      const src = nodes.get(edge.source)!,
        dst = nodes.get(edge.target)!
      if (!edge.pruned && edge.type === "provides_liquidity" && (src.z > 0.55 || dst.z >= DEFAULT)) {
        edge.pruned = true
        hits.set(dst.id, (hits.get(dst.id) ?? 0) + 1)
        record(s, "prune", `Line cut · ${src.name} → ${dst.name}`)
      }
      if (edge.type === "co_holds_illiquid") {
        const sale = Math.max(src.z, dst.z) > 0.6
        if (sale && !edge.firesale) record(s, "fire", `Fire sale · ${src.name} ↔ ${dst.name}`)
        edge.firesale = sale
      }
    }
  for (const n of s.nodes) {
    const hit = hits.get(n.id) ?? 0
    n.z = clamp(n.z + (hit * 0.14) / Math.max(0.5, p.liquidity))
    n.h = clamp(n.h + hit * 0.12)
    if (n.z >= DEFAULT) {
      n.ever = true
      if (!previous.has(n.id)) {
        s.defaultTransitions++
        record(s, "shock", `Default · ${n.name}`)
      }
    } else if (previous.has(n.id)) {
      s.recoveries++
      record(s, "recovery", `Phantom recovery · ${n.name}`)
    }
  }
  return s
}
