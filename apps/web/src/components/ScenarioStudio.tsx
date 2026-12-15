import { useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Download, Upload, Save, Play, Plus, Trash2 } from "lucide-react"
import { z } from "zod"
import { universe, type Action, type ActionType } from "@worldgraph/engine"
import { useSim } from "../store/useSimStore"
import { api, scenariosQuery, snapshotsQuery, type Scenario, type SavedScenario } from "../api/client"
import { Dialog, download, errorText } from "./shared"

const actions = {
  default_node: "Inject default",
  bailout_node: "Liquidity bailout",
  sector_stress: "Sector stress",
  rate_shock: "Selic shock",
  cut_liquidity: "Cut liquidity lines",
}
const spec = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000),
  snapshot_id: z.string().uuid().nullable(),
  backtest_year: z.literal([2022, 2023, 2024, 2025, 2026]),
  initial_selic: z.number().min(0).max(50),
  parameters_json: z.object({
    selic: z.number().min(0).max(50),
    baseline: z.number().min(0).max(50),
    leverage: z.number().min(0.1).max(5),
    liquidity: z.number().min(0.1).max(5),
    noise: z.number().min(0).max(1),
    absorbing: z.boolean(),
    dynamic: z.boolean(),
  }),
  events_json: z
    .array(
      z.object({
        step: z.int().min(1).max(120),
        type: z.enum(Object.keys(actions) as ActionType[]),
        target: z.string().max(120),
        value: z.number().min(-5000).max(5000),
      }),
    )
    .max(120),
})
export default function ScenarioStudio() {
  const s = useSim()
  const file = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<Scenario>({
    name: s.scenarioName || "Credit stress " + s.year,
    description: "",
    backtest_year: s.year,
    initial_selic: s.sim.params.selic,
    parameters_json: s.sim.params,
    snapshot_id: s.snapshotId,
    events_json: s.events,
  })
  const [id, setId] = useState(s.scenarioId)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const saved = useQuery(scenariosQuery)
  const { data: snaps = [] } = useQuery(snapshotsQuery)
  const snapshot = snaps.find((n) => n.id === draft.snapshot_id)
  const nodes =
    snapshot?.nodes_json ??
    (draft.backtest_year === s.year ? s.initial.nodes : universe(draft.backtest_year).nodes)
  const sectors = [...new Set(nodes.map((n) => n.sector))]
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: (body: Scenario) =>
      api<SavedScenario>(id ? "scenarios/" + id : "scenarios", { body, method: id ? "PUT" : "POST" }),
    onSuccess: (data) => {
      setId(data.id)
      setMessage("Saved · " + data.name)
      client.invalidateQueries({ queryKey: ["scenarios"] })
    },
    onError: (e) => setError(errorText(e)),
  })
  function change(patch: Partial<Scenario>) {
    setDraft({ ...draft, ...patch })
    setError("")
    setMessage("")
  }
  function edit(i: number, patch: Partial<Action>) {
    change({ events_json: draft.events_json.map((e, j) => (i === j ? { ...e, ...patch } : e)) })
  }
  function load(raw: unknown, key: string | null) {
    const parsed = spec.safeParse(raw)
    if (!parsed.success) {
      setError("Invalid scenario. Check the year, model parameters and scheduled actions.")
      return
    }
    setDraft(parsed.data)
    setId(key)
    setMessage("")
    setError("")
  }
  function submit(mode: "save" | "run" | "export") {
    const parsed = spec.safeParse(draft)
    if (!parsed.success) {
      setError("Check the name, event step (1–120) and magnitudes.")
      return
    }
    if (draft.snapshot_id && !snapshot) {
      setError("The linked snapshot is unavailable. Select a different starting graph.")
      return
    }
    const events = draft.events_json
    for (const a of events) {
      if (a.type === "sector_stress" && (!sectors.includes(a.target) || a.value < 0 || a.value > 1)) {
        setError("Choose a valid sector and stress from 0 to 1.")
        return
      }
      if (!["sector_stress", "rate_shock"].includes(a.type) && !nodes.some((n) => n.id === a.target)) {
        setError("One or more targets are missing from the starting graph.")
        return
      }
    }
    const body = { ...parsed.data, events_json: [...events].sort((a, b) => a.step - b.step) }
    if (mode === "export") download("worldgraph-scenario.json", body)
    if (mode === "save") save.mutate(body)
    if (mode === "run") {
      s.runScenario(body, id, snapshot)
      s.notify("Schedule ready · press Play or Step +1")
    }
  }
  return (
    <Dialog
      title="Scenario Studio"
      subtitle="Schedule shocks and interventions before each simulation step."
    >
      <div className="stack">
        <div className="row studio-top">
          <select
            aria-label="Saved scenarios"
            value={id || ""}
            onChange={(e) => {
              const chosen = saved.data?.find((sc) => sc.id === e.target.value)
              if (chosen) load(chosen, chosen.id)
              else setId(null)
            }}
          >
            <option value="">New scenario</option>
            {saved.data?.map((sc) => (
              <option value={sc.id} key={sc.id}>
                {sc.name}
              </option>
            ))}
          </select>
          <input
            hidden
            type="file"
            ref={file}
            accept=".json,application/json"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ""
              if (f)
                try {
                  load(JSON.parse(await f.text()), null)
                } catch {
                  setError("Could not parse the JSON file.")
                }
            }}
          />
          <button onClick={() => file.current?.click()}>
            <Upload />
            Import
          </button>
          <button onClick={() => submit("export")}>
            <Download />
            Export
          </button>
        </div>
        <div className="field-grid">
          <label>
            Scenario name
            <input
              maxLength={120}
              value={draft.name}
              onChange={(e) => change({ name: e.target.value })}
            />
          </label>
          <label>
            Starting graph
            <select
              value={draft.snapshot_id ?? ""}
              onChange={(e) => {
                const snap = snaps.find((n) => n.id === e.target.value)
                change({
                  snapshot_id: snap?.id ?? null,
                  backtest_year: snap?.backtest_year ?? s.year,
                  initial_selic: snap?.selic_rate ?? s.initial.params.selic,
                  parameters_json: snap?.silo_provenance.replay?.params ?? s.initial.params,
                })
              }}
            >
              <option value="">Workspace · {draft.backtest_year}</option>
              {snaps.map((snap) => (
                <option key={snap.id} value={snap.id}>
                  {snap.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Description
            <input
              placeholder="Optional notes"
              value={draft.description}
              onChange={(e) => change({ description: e.target.value })}
            />
          </label>
          <label>
            Starting Selic (%)
            <input
              type="number"
              min="0"
              max="50"
              step="0.25"
              value={draft.initial_selic}
              onChange={(e) => change({ initial_selic: +e.target.value })}
            />
          </label>
        </div>
        <div className="row">
          <h3>Scheduled actions · {draft.events_json.length}</h3>
          <button
            disabled={draft.events_json.length >= 120}
            onClick={() =>
              change({
                events_json: [
                  ...draft.events_json,
                  {
                    step: Math.min(120, 1 + Math.max(0, ...draft.events_json.map((e) => e.step))),
                    type: "default_node",
                    target: nodes.find((n) => !n.ever)?.id ?? nodes[0].id,
                    value: 0,
                  },
                ],
              })
            }
          >
            <Plus />
            Add action
          </button>
        </div>
        {draft.events_json.map((a, i) => (
          <div className="event-row" key={i}>
            <label>
              Step
              <input
                type="number"
                min={1}
                max={120}
                value={a.step}
                onChange={(e) => edit(i, { step: +e.target.value })}
              />
            </label>
            <label>
              Action
              <select
                value={a.type}
                onChange={(e) => {
                  const type = e.target.value as ActionType
                  edit(i, {
                    type,
                    target:
                      type === "sector_stress" ? sectors[0] : type === "rate_shock" ? "" : nodes[0].id,
                    value: type === "rate_shock" ? 300 : type === "sector_stress" ? 0.35 : 0,
                  })
                }}
              >
                {Object.entries(actions).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {a.type === "rate_shock" ? (
              <label>
                Basis points
                <input
                  type="number"
                  value={a.value}
                  onChange={(e) => edit(i, { value: +e.target.value })}
                />
              </label>
            ) : (
              <label>
                {a.type === "sector_stress" ? "Sector" : "Entity"}
                <select value={a.target} onChange={(e) => edit(i, { target: e.target.value })}>
                  {a.type === "sector_stress"
                    ? sectors.map((n) => <option key={n}>{n}</option>)
                    : nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                </select>
              </label>
            )}
            {a.type === "sector_stress" && (
              <label>
                Stress Δ
                <input
                  type="number"
                  min="0"
                  max="1"
                  step=".05"
                  value={a.value}
                  onChange={(e) => edit(i, { value: +e.target.value })}
                />
              </label>
            )}
            <button
              aria-label="Remove action"
              className="icon ghost"
              onClick={() => change({ events_json: draft.events_json.filter((_, j) => j !== i) })}
            >
              <Trash2 />
            </button>
          </div>
        ))}
        {!draft.events_json.length && (
          <p className="note">
            Add an action to set its step and target. Actions at the same step run from top to bottom.
          </p>
        )}
        <p>
          {snapshot
            ? "The selected snapshot starts at step zero for this scenario."
            : "This schedule uses workspace inputs. Link a saved snapshot to preserve an exact initial graph."}
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="mint" role="status">
            {message}
          </p>
        )}
        <div className="dialog-actions">
          <button disabled={save.isPending} onClick={() => submit("save")}>
            <Save />
            {id ? "Update scenario" : "Save scenario"}
          </button>
          <button className="primary" onClick={() => submit("run")}>
            <Play />
            Apply scenario
          </button>
        </div>
      </div>
    </Dialog>
  )
}
