import { advance, catalog, initialize, parameters, universe, type Action } from "@worldgraph/engine"

export const cases = [
  {
    id: "amer3",
    name: "Americanas",
    year: 2023,
    source:
      "https://agenciabrasil.ebc.com.br/economia/noticia/2026-10/justica-decreta-fim-da-recuperacao-judicial-da-americanas",
  },
  {
    id: "ligt3",
    name: "Light",
    year: 2023,
    source: "https://www.tjrj.jus.br/consultas/relacao-nominal-de-credores/3-vara-empresarial",
  },
  {
    id: "agxy3",
    name: "AgroGalaxy",
    year: 2024,
    source:
      "https://agrogalaxy.com.br/wp-content/uploads/2024/10/Fato-Relevante-Deferimento-Recuperacao-Judicial.pdf",
  },
] as const
export const changes = [
  { id: "half", label: "Halve direct exposures" },
  { id: "rates", label: "Raise Selic by 3 percentage points" },
  { id: "second", label: "Add a second default" },
] as const
export const horizon = 12
export type Crisis = (typeof cases)[number]
export type Change = (typeof changes)[number]

export function setup(crisis: Crisis, change?: Change | null, second?: string) {
  // Isolate one historical trigger instead of applying the catalog's full year preset.
  const graph = universe(
    crisis.year,
    catalog.map((n) => n.id),
    false,
  )
  if (change?.id === "half") {
    for (const edge of graph.edges) {
      if (edge.source === crisis.id && (edge.type === "holds_debt" || edge.type === "owes_receivable")) {
        edge.weight /= 2
        if (edge.amount !== null) edge.amount /= 2
      }
    }
  }
  const actions: Action[] =
    change === null ? [] : [{ step: 1, type: "default_node", target: crisis.id, value: 0 }]
  if (change?.id === "rates") actions.push({ step: 1, type: "rate_shock", target: "", value: 300 })
  if (change?.id === "second" && second && second !== crisis.id)
    actions.push({ step: 1, type: "default_node", target: second, value: 0 })
  return { initial: initialize(graph, parameters(crisis.year), 42), actions }
}

// Passing null runs the same year without the selected default.
export function replay(crisis: Crisis, change?: Change | null, second?: string) {
  const { initial, actions } = setup(crisis, change, second)
  const frames = [initial]
  for (let i = 0; i < horizon; i++) frames.push(advance(frames[i], actions))
  return frames
}
