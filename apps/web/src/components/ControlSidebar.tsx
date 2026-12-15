import { useState, useRef } from "react"
import { useMutation } from "@tanstack/react-query"
import {
  Activity,
  CloudDownload,
  Database,
  Flame,
  Unplug,
  Snowflake,
  TrendingUp,
  ShieldPlus,
  Save,
  ChevronDown,
  SlidersHorizontal,
  Zap,
} from "lucide-react"
import type { Params, ActionType } from "@worldgraph/engine"
import { useSim, presets, endDate, replaceRun } from "../store/useSimStore"
import { api, type GraphData } from "../api/client"
import { errorText } from "./shared"

const sliders = [
  ["selic", "Selic", 0, 30, 0.25, "%"],
  ["leverage", "Leverage", 0.5, 2.5, 0.05, "×"],
  ["liquidity", "Liquidity cushion", 0.25, 2, 0.01, "×"],
  ["noise", "Stochastic noise", 0, 0.5, 0.01, ""],
] as const
const icons = [Activity, Flame, TrendingUp, Snowflake]

function Toggle({ name, on, change }: { name: string; on: boolean; change: () => void }) {
  return (
    <label className="toggle">
      {name}
      <input type="checkbox" role="switch" checked={on} onChange={change} />
    </label>
  )
}

export function Connector() {
  const { year, useGraph, notify, asOf, provenance, open, source } = useSim()
  const token = useRef<HTMLInputElement>(null)
  const [date, setDate] = useState(asOf)
  const [issuer, setIssuer] = useState("LIGT3")
  const [fidc, setFidc] = useState("43616756000172")
  const sync = useMutation({
    mutationFn: () =>
      api<GraphData>(
        "silo/graph?" + new URLSearchParams({ year: String(year), as_of: date, issuer, fidc }),
        { token: token.current?.value },
      ),
    onSuccess: (g) => {
      if (useSim.getState().year !== g.backtest_year) return
      replaceRun(g.source === "catalog" ? "offline catalog" : "SILO graph", () => {
        useGraph(g)
        const statuses = Object.values(g.silo_provenance.feeds ?? {}).map((row) => row.status)
        const issue = statuses.includes(401)
          ? "Token rejected"
          : statuses.includes(429)
            ? "SILO rate limited"
            : statuses.includes(402) || statuses.includes(403)
              ? "Restricted SILO access"
              : "SILO unavailable"
        notify(
          g.source === "catalog"
            ? issue + " · 44-entity fallback loaded"
            : `SILO synced · ${g.nodes_json.length} entities${g.silo_provenance.partial ? " · Partial coverage" : ""}`,
        )
      })
    },
    onSettled: () => {
      if (token.current) token.current.value = ""
    },
  })
  const freshness = Object.entries(provenance.freshness ?? {})
  const feeds = Object.entries(provenance.feeds ?? {})
  return (
    <details
      className="connector"
      onToggle={(e) => {
        if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: "nearest" })
      }}
    >
      <summary>
        <Database /> SILO v2{" "}
        <span className={"pill " + (source === "silo_v2" ? "mint" : "")}>
          {source === "catalog" ? "Catalog" : provenance.partial ? "Partial" : "Synced"}
        </span>
        <ChevronDown />
      </summary>
      <div className="stack">
        <label>
          As of
          <input
            type="date"
            min={year + "-01-01"}
            max={endDate(year)}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <div className="row">
          <label>
            Issuer
            <input value={issuer} onChange={(e) => setIssuer(e.target.value)} maxLength={14} />
          </label>
          <label>
            FIDC CNPJ
            <input value={fidc} onChange={(e) => setFidc(e.target.value)} maxLength={14} />
          </label>
        </div>
        {import.meta.env.VITE_BROWSER_STORAGE !== "1" && (
          <input
            type="password"
            aria-label="Optional SILO token"
            placeholder="Optional SILO token"
            ref={token}
            autoComplete="off"
          />
        )}
        <button
          className="primary"
          disabled={sync.isPending || !date || !issuer || !/^\d{14}$/.test(fidc)}
          onClick={() => sync.mutate()}
        >
          <CloudDownload />
          {sync.isPending ? "Syncing…" : "Sync Live SILO v2"}
        </button>
        <button onClick={() => open("save")}>
          <Save /> Save snapshot to DB
        </button>
        {sync.isError && <p className="error">{errorText(sync.error)}</p>}
        {feeds.length > 0 && (
          <div className="feeds">
            <h4>
              {asOf} · {provenance.partial ? "Partial sample" : "Complete sample"}
            </h4>
            {feeds.map(([name, feed]) => (
              <div key={name}>
                <span>{name.split("/").at(-1)}</span>
                <b>{feed.error ? feed.status : feed.accepted + " rows" + (feed.partial ? " +" : "")}</b>
              </div>
            ))}
            {freshness.length > 0 && (
              <>
                <h4>Data through</h4>
                {freshness.map(([name, through]) => (
                  <div key={name}>
                    <span>{name}</span>
                    <b>{through || "Unknown"}</b>
                  </div>
                ))}
              </>
            )}
            <p>
              Feed dates may exceed the selected cutoff. Only dated observations through the cutoff enter
              the graph.
            </p>
          </div>
        )}
      </div>
    </details>
  )
}

export default function ControlSidebar() {
  const { sim, preset, setPreset, configure, overlay, act, selected, year, asOf } = useSim()
  const [pick, setPick] = useState("")
  const target =
    sim.nodes.find((n) => n.id === (selected || pick)) ??
    sim.nodes.find((n) => n.z < 0.85) ??
    sim.nodes[0]
  const blocked = target.ever && sim.params.absorbing
  const inject = (type: ActionType) => act({ step: sim.step, type, target: target.id, value: 0 })
  return (
    <aside className="control rail" aria-label="Simulation controls">
      <div className="rail-title">
        <SlidersHorizontal />
        <h2>Simulation</h2>
      </div>
      <section>
        <h3>Stress presets</h3>
        <div className="presets grid grid-cols-2 gap-2">
          {presets.map((name, i) => {
            const Icon = icons[i]
            return (
              <button
                key={name}
                aria-pressed={preset === name}
                onClick={() => {
                  if (preset !== name) replaceRun(name, () => setPreset(name))
                }}
              >
                <Icon />
                {name}
              </button>
            )
          })}
        </div>
      </section>
      <section>
        <h3>Graph-RSSM</h3>
        <div className="sliders">
          {sliders.map(([key, name, min, max, step, suffix]) => {
            const value = sim.params[key]
            return (
              <label key={key}>
                <span>
                  {name}
                  <output>
                    {value.toFixed(2)}
                    {suffix}
                  </output>
                </span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={value}
                  aria-label={name}
                  style={{
                    background: `linear-gradient(to right,var(--accent) ${(100 * (value - min)) / (max - min)}%,var(--track) 0)`,
                  }}
                  onChange={(e) => configure({ [key]: Number(e.target.value) } as Partial<Params>)}
                />
              </label>
            )
          })}
        </div>
      </section>
      <section>
        <h3>WorldGraph</h3>
        <div className="toggles">
          <Toggle
            name="Dynamic rewiring"
            on={sim.params.dynamic}
            change={() => configure({ dynamic: !sim.params.dynamic })}
          />
          <Toggle
            name="Absorbing default mask"
            on={sim.params.absorbing}
            change={() => configure({ absorbing: !sim.params.absorbing })}
          />
          <Toggle
            name="Realized default overlay"
            on={overlay}
            change={() => useSim.setState({ overlay: !overlay })}
          />
        </div>
      </section>
      <section>
        <h3>Action node</h3>
        <select
          aria-label="Action node"
          value={target.id}
          onChange={(e) => {
            setPick(e.target.value)
            useSim.setState({ selected: null })
          }}
        >
          {sim.nodes.map((n) => (
            <option key={n.id} value={n.id}>
              {n.name}
            </option>
          ))}
        </select>
        <div className="actions grid grid-cols-2 gap-2 mt-2">
          <button className="danger" onClick={() => inject("default_node")}>
            <Zap /> Default
          </button>
          <button
            className="success"
            disabled={blocked}
            aria-describedby={blocked ? "control-mask" : undefined}
            onClick={() => inject("bailout_node")}
          >
            <ShieldPlus /> Bailout
          </button>
        </div>
        {blocked && (
          <p id="control-mask" className="mask-reason">
            The default mask prevents a bailout after default. Change it in WorldGraph above.
          </p>
        )}
        <button className="cut" onClick={() => inject("cut_liquidity")}>
          <Unplug />
          Cut liquidity lines
        </button>
      </section>
      <Connector key={year + "-" + asOf} />
    </aside>
  )
}
