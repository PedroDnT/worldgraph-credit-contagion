import { browserRecords } from "./browser"
import type { Action, Edge, Entity, Params, Year, Model, Frame } from "@worldgraph/engine"
import { queryOptions } from "@tanstack/react-query"

export interface Replay {
  step: number
  params: Params
  seed: number
  events: Action[]
  defaultTransitions: number
  recoveries: number
}
export interface Provenance {
  partial?: boolean
  feeds?: Record<
    string,
    {
      status: number
      row_count: number
      accepted: number
      partial: boolean
      error?: string
      retry_after?: number
    }
  >
  freshness?: Record<string, string | null>
  selic_source?: string
  modeled_edges?: number
  matched_rj?: number
  retrieved_at?: string
  replay?: Replay
  [key: string]: unknown
}
export interface GraphData {
  source: "catalog" | "silo_v2"
  as_of_date: string
  backtest_year: Year
  selic_rate: number
  nodes_json: Entity[]
  edges_json: Edge[]
  silo_provenance: Provenance
}
export interface RecordMeta {
  id: string
  created_at: string
}
export type Snapshot = GraphData & RecordMeta & { label: string; node_count: number; edge_count: number }
export interface Scenario {
  name: string
  description: string
  backtest_year: Year
  initial_selic: number
  parameters_json: Params
  events_json: Action[]
  snapshot_id: string | null
}
export type SavedScenario = Scenario & RecordMeta
export interface Diff {
  added_nodes: string[]
  removed_nodes: string[]
  delta_z: Record<string, number>
  removed_edges: Edge[]
  added_edges: Edge[]
  ignited: Edge[]
}
export interface Evaluation {
  horizons: number[]
  scores: Record<Model, number[]>
  p_values: Record<Model, number[]>
  drift: Record<Model, { ratio: number | null; passes: boolean | null }>
  permutations: number
  reference: string
  empirical: boolean
  rollout_count: number
  reference_count: number
  calibration_count: number
}
export type Observations = {
  reference: Frame[][]
  calibration: Frame[][]
  source: string
  node_ids: string[]
  edge_ids: string[]
}
export type Benchmark = RecordMeta & {
  rollout_count: number
  gdd_worldgraph: { report?: unknown; scores: number[]; reference: string; empirical: boolean }
  gdd_static: { scores: number[] }
  gdd_hazard: { scores: number[] }
}

export async function api<T>(
  path: string,
  opts: { body?: unknown; method?: string; token?: string; signal?: AbortSignal } = {},
): Promise<T> {
  if (
    import.meta.env.VITE_BROWSER_STORAGE === "1" &&
    /^(snapshots|scenarios|benchmarks)([/?]|$)/.test(path)
  ) {
    return browserRecords(path, opts.method ?? (opts.body ? "POST" : "GET"), opts.body) as T
  }
  const headers: Record<string, string> = {}
  if (opts.token) headers["X-Silo-Token"] = opts.token.trim()
  if (opts.body) headers["Content-Type"] = "application/json"
  const response = await fetch("/api/" + path, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers,
    signal: opts.signal,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  })
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const info = Array.isArray(data?.detail) ? data.detail[0].msg : data?.detail
    const messages: Record<number, string> = {
      401: "SILO token rejected",
      402: "This feed requires a paid tier",
      403: "Restricted feed",
      429: "Rate limited. Try again shortly.",
    }
    throw Error(info || messages[response.status] || "Service unavailable. Check FastAPI on port 8000.")
  }
  return data as T
}
export const healthQuery = queryOptions({
  queryKey: ["health"],
  queryFn: () => api<{ storage: string; pyg_export: boolean }>("health"),
})
export const snapshotsQuery = queryOptions({
  queryKey: ["snapshots"],
  queryFn: () => api<Snapshot[]>("snapshots?limit=100"),
})
export const scenariosQuery = queryOptions({
  queryKey: ["scenarios"],
  queryFn: () => api<SavedScenario[]>("scenarios?limit=100"),
})
export const benchmarksQuery = queryOptions({
  queryKey: ["benchmarks"],
  queryFn: () => api<Benchmark[]>("benchmarks?limit=100"),
})
