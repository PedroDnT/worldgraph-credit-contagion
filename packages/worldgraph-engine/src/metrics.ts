import { DEFAULT, STRESS, weight } from "./engine"
import type { Graph, Simulation } from "./types"

export function degrees(g: Graph, original = false) {
  const result = new Map(g.nodes.map((n) => [n.id, 0]))
  for (const e of g.edges) {
    const w = original ? e.weight : weight(e)
    for (const id of [e.source, e.target]) result.set(id, result.get(id)! + w)
  }
  return result
}

export function metrics(s: Simulation) {
  const distressed = new Set(s.nodes.filter((n) => n.z >= STRESS).map((n) => n.id))
  const adj = new Map([...distressed].map((id) => [id, new Set<string>()]))
  for (const e of s.edges)
    if (!e.pruned && distressed.has(e.source) && distressed.has(e.target)) {
      adj.get(e.source)!.add(e.target)
      adj.get(e.target)!.add(e.source)
    }
  let lcc = 0
  for (const id of distressed) {
    const queue = new Set([id])
    for (const v of queue) {
      distressed.delete(v)
      for (const next of adj.get(v)!) queue.add(next)
    }
    lcc = Math.max(lcc, queue.size)
  }
  const original = degrees(s, true),
    current = degrees(s)
  let total = 0,
    loss = 0,
    matched = 0,
    realized = 0,
    defaulted = 0,
    stressed = 0,
    diff = 0
  for (const n of s.nodes) {
    total += n.exposureWeight
    if (n.realized) realized++
    if (n.z >= DEFAULT) {
      defaulted++
      if (n.realized) matched++
      loss += n.exposureWeight * 0.65
    } else if (n.z >= STRESS) {
      stressed++
      loss += n.exposureWeight * (n.z - 0.35) * 0.55
    }
    diff += (current.get(n.id)! - original.get(n.id)!) ** 2
  }
  return {
    step: s.step,
    defaulted,
    stressed,
    pruned: s.edges.filter((e) => e.pruned).length,
    lcc,
    drawdown: total ? (100 * loss) / total : 0,
    matched,
    realized,
    f1: defaulted + realized ? (2 * matched) / (defaulted + realized) : null,
    drift: Math.sqrt(diff / Math.max(s.nodes.length, 1)),
    phantom: s.defaultTransitions ? s.recoveries / s.defaultTransitions : 0,
  }
}
