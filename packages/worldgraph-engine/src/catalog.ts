import data from "./catalog.json"
import type { Entity, Edge, Graph, Year, Params } from "./types"

export const years = data.years
export const catalog = data.nodes as Omit<Entity, "h" | "z" | "ever">[]
export const relations = data.edges as Omit<Edge, "pruned" | "firesale">[]

export function parameters(year: Year): Params {
  const regime = years[year]
  return {
    selic: regime.selic,
    baseline: regime.selic,
    leverage: regime.levMult,
    liquidity: regime.liqMult,
    noise: 0.07,
    absorbing: true,
    dynamic: true,
  }
}

export function universe(
  year: Year,
  ids = catalog.filter((n) => n.core).map((n) => n.id),
  seedYear = true,
): Graph {
  const active = new Set(ids)
  const regime = years[year]
  const shocks = new Map(regime.seedShocks.map((s) => [s.id, s.z]))
  return {
    nodes: catalog
      .filter((n) => active.has(n.id))
      .map((n) => {
        const z = seedYear ? (shocks.get(n.id) ?? n.baseZ) : n.baseZ
        return {
          ...n,
          z,
          h: z,
          ever: z >= 0.85,
          realized: (regime.realizedDefaults as string[]).includes(n.id),
        }
      }),
    edges: relations
      .filter((e) => active.has(e.source) && active.has(e.target))
      .map((e) => ({ ...e, pruned: false, firesale: false })),
  }
}
