import { create } from "zustand"
import {
  advance,
  applyAction,
  initialize,
  metrics,
  parameters,
  universe,
  catalog,
  relations,
  type Action,
  type Graph,
  type Layout,
  type Params,
  type Simulation,
  type Trace,
  type Year,
} from "@worldgraph/engine"
import type { GraphData, Provenance, Scenario, Snapshot } from "../api/client"

export type Modal =
  "entities" | "snapshots" | "scenario" | "benchmark" | "guide" | "save" | "replace" | null
export const presets = ["Calm Baseline", "Retail & Agro", "Selic +300 bps", "FIDC Freeze"] as const
type Preset = (typeof presets)[number]
type Metric = ReturnType<typeof metrics>
export type Log = Trace | { step: number; kind: "info"; text: string }

interface Workspace {
  year: Year
  sim: Simulation
  initial: Simulation
  history: Metric[]
  logs: Log[]
  source: GraphData["source"]
  asOf: string
  provenance: Provenance
  snapshotId: string | null
  events: Action[]
  scenarioId: string | null
  scenarioName: string
  preset: Preset | null
  playing: boolean
  speed: number
  overlay: boolean
  labels: boolean
  focusMode: boolean
  layout: Layout
  selected: string | null
  search: string
  modal: Modal
  notice: string
  unsaved: boolean
  initialEdited: boolean
  pending: { destination: string; apply: () => void } | null
  version: number
  play: () => void
  step: () => void
  reset: () => void
  setYear: (year: Year) => void
  setUniverse: (ids: string[]) => void
  useGraph: (data: GraphData | Snapshot) => void
  setPreset: (preset: Preset) => void
  configure: (params: Partial<Params>) => void
  act: (a: Action) => void
  runScenario: (scenario: Scenario, id: string | null, snapshot?: Snapshot) => void
  open: (modal: Modal) => void
  notify: (text: string) => void
  select: (id: string | null) => void
}

export const endDate = (year: Year) =>
  [
    new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()),
    year + "-12-31",
  ].sort()[0]
function start(sim: Simulation, title: string) {
  const logs: Log[] = [{ step: sim.step, kind: "info", text: title }]
  for (const n of sim.nodes.filter((n) => n.z >= 0.45))
    logs.unshift({
      step: sim.step,
      kind: n.z >= 0.85 ? "shock" : "action",
      text: n.name + (n.z >= 0.85 ? " · Default" : " · Elevated stress"),
    })
  return {
    sim,
    initial: sim,
    playing: false,
    pending: null,
    notice: "",
    unsaved: false,
    initialEdited: false,
    history: [metrics(sim)],
    logs,
    selected: null,
    search: "",
    modal: null,
    preset: null,
  }
}
function base(year: Year, ids?: string[]) {
  const sim = initialize(universe(year, ids), parameters(year))
  return {
    ...start(sim, year + " catalog loaded"),
    year,
    source: "catalog" as const,
    provenance: {},
    asOf: endDate(year),
    events: [],
    scenarioId: null,
    scenarioName: "",
    snapshotId: null,
  }
}

export const useSim = create<Workspace>((set, get) => ({
  ...base(2023),
  speed: 1,
  labels: false,
  focusMode: false,
  overlay: true,
  layout: "Clustered Columns",
  version: 0,
  play: () => set((s) => ({ playing: !s.playing && s.sim.step < 120 })),
  step: () =>
    set((s) => {
      if (s.sim.step >= 120) return { playing: false }
      const sim = advance(s.sim, s.events)
      return {
        sim,
        unsaved: true,
        notice:
          sim.trace.find((event) => event.text.includes("blocked by default mask"))?.text ?? s.notice,
        history: [...s.history, metrics(sim)],
        logs: [...[...sim.trace].reverse(), ...s.logs].slice(0, 250),
        playing: s.playing && sim.step < 120,
      }
    }),
  reset: () =>
    set((s) => ({
      ...start(s.initial, s.scenarioName || "Simulation reset"),
      preset: s.preset,
      unsaved: s.initialEdited,
      initialEdited: s.initialEdited,
      notice: "Returned to step " + s.initial.step,
    })),
  setYear: (year) => set((s) => ({ ...base(year), version: s.version + 1 })),
  setUniverse: (ids) => {
    if (matchesCatalog(get().sim, get().source, ids)) return
    replaceRun(ids.length === 16 ? "Core 16" : "Full 44", () =>
      set((s) => ({ ...base(s.year, ids), version: s.version + 1, notice: "" })),
    )
  },
  useGraph: (data) =>
    set((s) => {
      const replay = data.silo_provenance.replay
      const initial = initialize(
        { nodes: data.nodes_json, edges: data.edges_json },
        replay?.params ?? {
          ...parameters(data.backtest_year),
          selic: data.selic_rate,
          baseline: data.selic_rate,
        },
        replay?.seed,
      )
      const sim = replay
        ? {
            ...initial,
            step: replay.step,
            defaultTransitions: replay.defaultTransitions,
            recoveries: replay.recoveries,
          }
        : initial
      return {
        ...start(
          sim,
          "label" in data
            ? data.label
            : data.source === "catalog"
              ? "Offline catalog loaded"
              : "SILO v2 observations loaded",
        ),
        year: data.backtest_year,
        source: data.source,
        asOf: data.as_of_date,
        provenance: data.silo_provenance,
        events: replay?.events ?? [],
        snapshotId: "id" in data ? data.id : null,
        unsaved: !("id" in data),
        initialEdited: !("id" in data),
        scenarioId: null,
        scenarioName: "",
        version: s.version + 1,
      }
    }),
  setPreset: (preset) =>
    set((s) => {
      const graph: Graph = {
        nodes: s.initial.nodes.map((n) => ({ ...n, z: n.baseZ, h: n.baseZ, ever: false })),
        edges: s.initial.edges.map((e) => ({ ...e, pruned: false, firesale: false })),
      }
      const params = {
        ...s.initial.params,
        noise: preset === "Calm Baseline" ? 0.02 : 0.07,
        selic: s.initial.params.baseline + (preset === "Selic +300 bps" ? 3 : 0),
      }
      if (preset === "FIDC Freeze") params.liquidity = 0.48
      for (const n of graph.nodes) {
        if (
          (preset === "Retail & Agro" && /retail|agri|agro/i.test(n.sector)) ||
          (preset === "FIDC Freeze" && n.type === "vehicle")
        ) {
          n.z = n.h = n.id === "amer3" || n.id === "fidc_sifra" ? 0.96 : 0.74
          n.ever = n.z >= 0.85
        }
      }
      return {
        ...start(initialize(graph, params), preset),
        preset,
        notice: preset + " applied",
        scenarioName: "",
        scenarioId: null,
        events: [],
      }
    }),
  configure: (params) =>
    set((s) => {
      const sim = { ...s.sim, params: { ...s.sim.params, ...params } }
      return {
        sim,
        unsaved: true,
        initialEdited: s.initialEdited || s.sim.step === s.initial.step,
        initial: s.sim.step === s.initial.step ? { ...s.initial, params: sim.params } : s.initial,
        preset: null,
      }
    }),
  act: (a) =>
    set((s) => {
      const sim = applyAction(s.sim, a)
      return {
        sim,
        unsaved: true,
        notice: sim.trace.map((event) => event.text).join(" · "),
        history: [...s.history.slice(0, -1), metrics(sim)],
        logs: [...sim.trace, ...s.logs].slice(0, 250),
        preset: null,
      }
    }),
  runScenario: (scenario, id, snapshot) => {
    if (snapshot) get().useGraph(snapshot)
    if (scenario.backtest_year !== get().year) get().setYear(scenario.backtest_year)
    set((s) => {
      const sim = initialize(
        s.initial,
        { ...parameters(s.year), ...scenario.parameters_json, selic: scenario.initial_selic },
        s.initial.seed,
      )
      return {
        ...start(sim, scenario.name),
        initialEdited: true,
        unsaved: true,
        events: scenario.events_json,
        scenarioId: id,
        scenarioName: scenario.name,
      }
    })
  },
  open: (modal) =>
    set((s) => ({
      modal,
      pending: s.modal === "replace" && modal === "save" ? s.pending : null,
      playing: modal ? false : s.playing,
    })),
  notify: (notice) => set({ notice }),
  select: (selected) => set({ selected }),
}))

export function matchesCatalog(sim: Simulation, source: GraphData["source"], ids: string[]) {
  return (
    source === "catalog" && sim.nodes.length === ids.length && sim.nodes.every((n) => ids.includes(n.id))
  )
}

// A graph switch can replace a running experiment, even before its first step.
export function replaceRun(destination: string, apply: () => void) {
  const s = useSim.getState()
  if (!s.unsaved && !s.playing) return apply()
  useSim.setState({ modal: "replace", pending: { destination, apply }, playing: false })
}

export function snapshotPayload(s: Workspace): GraphData {
  const { step, params, seed, defaultTransitions, recoveries } = s.sim
  return {
    source: s.source,
    as_of_date: s.asOf,
    backtest_year: s.year,
    selic_rate: params.selic,
    nodes_json: s.sim.nodes,
    edges_json: s.sim.edges,
    silo_provenance: {
      ...s.provenance,
      replay: { step, params, seed, events: s.events, defaultTransitions, recoveries },
    },
  }
}

export function addEntity(node: Simulation["nodes"][number]) {
  const s = useSim.getState()
  if (s.sim.nodes.some((n) => n.id === node.id) || s.sim.nodes.length >= 250) return
  const nodes = [...s.sim.nodes, node]
  const ids = new Set(nodes.map((n) => n.id))
  const extra = relations.filter(
    (e) => (e.source === node.id || e.target === node.id) && ids.has(e.source) && ids.has(e.target),
  )
  const sim = {
    ...s.sim,
    nodes,
    edges: [...s.sim.edges, ...extra.map((e) => ({ ...e, pruned: false, firesale: false }))],
  }
  useSim.setState({
    ...start(sim, "Entity added · " + node.name),
    initialEdited: true,
    unsaved: true,
    version: s.version + 1,
    selected: node.id,
    snapshotId: null,
    scenarioId: null,
  })
}
export const fullIds = catalog.map((n) => n.id)
export const coreIds = catalog.filter((n) => n.core).map((n) => n.id)
