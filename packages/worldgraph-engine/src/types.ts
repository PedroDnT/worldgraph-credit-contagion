export type EntityType = "issuer" | "vehicle" | "fund" | "originator"
export type Relation = "holds_debt" | "owes_receivable" | "provides_liquidity" | "co_holds_illiquid"
export type Model = "worldgraph" | "static" | "hazard"
export type Year = 2022 | 2023 | 2024 | 2025 | 2026

export interface Entity {
  id: string
  name: string
  type: EntityType
  sector: string
  core: boolean
  baseLev: number
  baseLiq: number
  baseCov: number
  baseZ: number
  exposureWeight: number
  amount: number | null
  origin?: string
  realized?: boolean
  h: number
  z: number
  ever: boolean
}
export interface Edge {
  id: string
  source: string
  target: string
  type: Relation
  weight: number
  amount: number | null
  pruned: boolean
  firesale: boolean
  origin?: string
}
export interface Graph {
  nodes: Entity[]
  edges: Edge[]
}
export interface Params {
  selic: number
  baseline: number
  leverage: number
  liquidity: number
  noise: number
  dynamic: boolean
  absorbing: boolean
}
export type ActionType =
  "default_node" | "bailout_node" | "sector_stress" | "rate_shock" | "cut_liquidity"
export interface Action {
  step: number
  type: ActionType
  target: string
  value: number
}
export interface Trace {
  step: number
  kind: "shock" | "prune" | "fire" | "recovery" | "action"
  text: string
}
export interface Simulation extends Graph {
  params: Params
  seed: number
  step: number
  recoveries: number
  defaultTransitions: number
  trace: Trace[]
  pulses: string[]
}
export type Point = { x: number; y: number }
export type Layout =
  "Clustered Columns" | "Radial Systemic Hub" | "Contagion Hop Tree" | "Force-Directed"
