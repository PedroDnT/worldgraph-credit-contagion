import { clamp } from "./engine"
import { degrees } from "./metrics"
import type { Graph, Layout, Point } from "./types"

// Coordinates are normalized to the plot. Force relaxation runs only when the layout changes.
export function layout(g: Graph, mode: Layout): Map<string, Point> {
  const points = new Map<string, Point>()
  const ids = g.nodes.map((n) => n.id)
  if (!ids.length) return points
  function column(group: string[], i: number, count: number) {
    group.forEach((id, j) => points.set(id, { x: (i + 0.5) / count, y: (j + 0.5) / group.length }))
  }
  const d = degrees(g)
  const ranked = ids.slice().sort((a, b) => d.get(b)! - d.get(a)!)
  if (mode === "Clustered Columns") {
    const types = [...new Set(g.nodes.map((n) => n.type))]
    const order = ["originator", "issuer", "vehicle", "fund"].filter((t) =>
      types.some((type) => type === t),
    )
    order.forEach((type, i) =>
      column(
        g.nodes.filter((n) => n.type === type).map((n) => n.id),
        i,
        order.length,
      ),
    )
  } else if (mode === "Contagion Hop Tree") {
    const root = g.nodes.slice().sort((a, b) => b.z - a.z)[0].id
    const unseen = new Set(ids)
    const buckets = [[root]]
    unseen.delete(root)
    for (const layer of buckets) {
      const next = new Set<string>()
      for (const e of g.edges)
        if (!e.pruned) {
          if (layer.includes(e.source) && unseen.delete(e.target)) next.add(e.target)
          if (e.type === "co_holds_illiquid" && layer.includes(e.target) && unseen.delete(e.source))
            next.add(e.source)
        }
      if (next.size) buckets.push([...next])
    }
    if (unseen.size) buckets.push([...unseen])
    buckets.forEach((group, i) => column(group, i, buckets.length))
  } else {
    points.set(ranked[0], { x: 0.5, y: 0.5 })
    let first = 1,
      ring = 1
    const count = Math.ceil((Math.sqrt(1 + (ranked.length - 1)) - 1) / 2)
    while (first < ranked.length) {
      const group = ranked.slice(first, first + 8 * ring)
      const radius = (0.45 * ring) / count
      group.forEach((id, i) => {
        const theta = (2 * Math.PI * i) / group.length + ring * 0.3
        points.set(id, { x: 0.5 + radius * Math.cos(theta), y: 0.5 + radius * Math.sin(theta) })
      })
      first += group.length
      ring++
    }
    if (mode === "Force-Directed") {
      const k = 0.7 / Math.sqrt(ids.length)
      for (let iter = 0; iter < 65; iter++) {
        const delta = new Map(ids.map((id) => [id, { x: 0, y: 0 }]))
        function apply(a: string, b: string, attract: boolean) {
          const u = points.get(a)!,
            v = points.get(b)!
          const x = u.x - v.x,
            y = u.y - v.y
          const dist = Math.max(Math.hypot(x, y), 0.001)
          const scale = attract ? -dist / k : (k / dist) ** 2
          const da = delta.get(a)!,
            db = delta.get(b)!
          da.x += x * scale
          da.y += y * scale
          db.x -= x * scale
          db.y -= y * scale
        }
        ids.forEach((id, i) => {
          for (let j = 0; j < i; j++) apply(id, ids[j], false)
        })
        for (const e of g.edges) if (!e.pruned) apply(e.source, e.target, true)
        for (const [id, p] of points) {
          const move = delta.get(id)!
          const temp = 0.05 * (1 - iter / 65)
          const gain = temp / Math.max(temp, Math.hypot(move.x, move.y))
          p.x = clamp(p.x + move.x * gain, 0.05, 0.95)
          p.y = clamp(p.y + move.y * gain, 0.05, 0.95)
        }
      }
    }
  }
  return points
}
