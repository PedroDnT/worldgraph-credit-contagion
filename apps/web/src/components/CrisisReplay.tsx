import { useMemo, useState, useEffect } from "react"
import { ArrowLeft, ArrowUpRight, Pause, Play, RotateCcw } from "lucide-react"
import { catalog, STRESS, type Simulation } from "@worldgraph/engine"
import { cases, changes, horizon, replay, type Crisis, type Change } from "../replay"
import { Canvas } from "./GraphCanvas"
import { shortName } from "./shared"
import "./replay.css"

const query = new URLSearchParams(location.search)
const initialCase = cases.find((c) => c.id === query.get("case")) ?? cases[0]
const comparing = query.get("compare") === "1"
const score = (n: number) => (100 * n).toFixed(1)
const count = (s: Simulation) => s.nodes.filter((n) => n.z >= STRESS).length
const link = (args: Record<string, string>) => "/workbench?" + new URLSearchParams(args)
const entities = [...catalog].sort((a, b) => a.name.localeCompare(b.name))

export default function CrisisReplay() {
  const [crisis, setCrisis] = useState<Crisis>(initialCase)
  const [change, setChange] = useState<Change>(
    changes.find((c) => c.id === query.get("change")) ?? changes[0],
  )
  const [other, setOther] = useState(query.get("other"))
  const second =
    entities.find((n) => n.id === other && n.id !== crisis.id) ??
    catalog.find((n) => n.id !== crisis.id)!
  const [step, setStep] = useState(() => {
    const requested = Number(query.get("step") ?? horizon)
    return Number.isInteger(requested) && requested >= 0 && requested <= horizon ? requested : horizon
  })
  const [playing, setPlaying] = useState(false)
  const [selected, select] = useState<string | null>(null)
  const base = useMemo(() => replay(crisis), [crisis])
  const frames = useMemo(
    () => (comparing ? replay(crisis, change, second.id) : base),
    [base, crisis, change, second.id],
  )
  const current = frames[step]
  const control = useMemo(() => (comparing ? base : replay(crisis, null)), [crisis, base])
  const before = control[step]
  const difference = count(current) - count(before)
  const outcome =
    difference === 0
      ? "The number of entities under stress stays the same."
      : Math.abs(difference) +
        " " +
        (difference > 0 ? "more" : "fewer") +
        " " +
        (Math.abs(difference) === 1 ? "entity is" : "entities are") +
        " under stress."
  const rows = current.nodes
    .map((n, i) => ({ n, i, from: before.nodes[i].z, delta: n.z - before.nodes[i].z }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
  const focus =
    rows.find((r) => r.n.id === selected) ??
    rows.find(
      (r) => r.n.id !== crisis.id && (change.id !== "second" || !comparing || r.n.id !== second.id),
    )!
  const params = { case: crisis.id, change: change.id, other: second.id, step: String(step) }
  useEffect(() => {
    if (!playing) return
    if (step === horizon) {
      setPlaying(false)
      return
    }
    const timer = setTimeout(() => setStep((s) => Math.min(s + 1, horizon)), 550)
    return () => clearTimeout(timer)
  }, [playing, step])
  const heading = comparing ? "What changed?" : "Where does the shock spread?"
  const description = change.id === "second" ? "Also shock " + second.name : change.label
  const view = {
    sim: current,
    selected,
    points: true,
    labels: false,
    overlay: false,
    layout: "Clustered Columns" as const,
    version: crisis.year,
    search: "",
  }
  const baselineLabel = comparing ? "Original" : "No shock"
  const resultLabel = comparing ? "Changed" : "With shock"
  return (
    <main className="replay">
      <header>
        <a href="/Americanas.html">
          <ArrowLeft /> Back to demo
        </a>
        <strong>WorldGraph</strong>
        <a
          href={link({ advanced: "1", ...(comparing ? params : { case: crisis.id }) })}
          target="_blank"
          rel="noopener"
        >
          Advanced tools <ArrowUpRight />
        </a>
      </header>
      <div className="replay-grid">
        <section className="replay-options">
          <small>{comparing ? "Scenario comparison" : "Brazil · Crisis simulator"}</small>
          <h1>{heading}</h1>
          {comparing ? (
            <div className="replay-summary">
              <b>
                {crisis.name} · {crisis.year}
              </b>
              <p>{description}</p>
              <p className="result-sentence">
                Step {step} · {outcome}
              </p>
            </div>
          ) : (
            <label>
              1. Choose a historical event
              <select
                value={crisis.id}
                onChange={(e) => {
                  setCrisis(cases.find((c) => c.id === e.target.value)!)
                  setPlaying(false)
                  setStep(horizon)
                  select(null)
                }}
              >
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.year}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p>
            <a href={crisis.source} target="_blank" rel="noopener noreferrer">
              {crisis.name} entered judicial reorganization in {crisis.year}.
            </a>{" "}
            We model that event as a default. Exposures are illustrative. Bank scores cannot establish
            insolvency because the model lacks capital and liquidity buffers from bank filings.
          </p>
          {crisis.id === "amer3" && (
            <a href="/Americanas.html?caso=americanas" target="_blank" rel="noopener">
              See actual fund returns · SILO + CVM ↗
            </a>
          )}
          {!comparing && (
            <>
              <label>
                2. Change one assumption
                <select
                  value={change.id}
                  onChange={(e) => setChange(changes.find((c) => c.id === e.target.value)!)}
                >
                  {changes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              {change.id === "second" && (
                <label>
                  Second entity
                  <select value={second.id} onChange={(e) => setOther(e.target.value)}>
                    {entities
                      .filter((n) => n.id !== crisis.id)
                      .map((n) => (
                        <option value={n.id} key={n.id}>
                          {n.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </>
          )}
          {comparing ? (
            <a className="run-link" href={link(params)}>
              Try another change <RotateCcw />
            </a>
          ) : (
            <a
              className="run-link"
              href={link({ ...params, compare: "1" })}
              target="_blank"
              rel="noopener"
            >
              Compare in new tab <ArrowUpRight />
            </a>
          )}
          <details>
            <summary>How it works</summary>
            <p>
              At step 1 the selected company stops paying. Its creditors come under stress. A lender can
              withdraw credit, and forced sales can hurt other funds holding the same assets.
            </p>
            <p>
              We repeat this calculation 12 times. Each step is an update, not a day. A score of 45
              signals stress and 85 triggers a model default. Scores are not probabilities.
            </p>
            <p>
              The first view compares the shock with a run without it. The new tab compares your change
              with the original shock at the same step. Both runs use the same 44 entities, year settings
              and random seed. Halving exposures cuts the weight of debt and receivables from the
              selected company. Rate changes and additional defaults start at step 1.
            </p>
          </details>
        </section>
        <section className="replay-map">
          <div className="map-heading">
            <b>{comparing ? "Changed network" : "Original network"}</b>
            <span>
              {current.nodes.length} entities · {current.edges.length} links
            </span>
          </div>
          <div className="replay-key">
            <span>Stress · 0 to 100</span>
            <span>45+ elevated</span>
            <span>85+ model threshold</span>
          </div>
          <Canvas view={view} onSelect={select} />
          <div className="replay-time">
            <button
              aria-label={playing ? "Pause replay" : "Play replay"}
              onClick={() => {
                if (step === horizon) setStep(0)
                setPlaying(!playing)
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <input
              aria-label="Simulation step"
              type="range"
              min={0}
              max={horizon}
              value={step}
              onChange={(e) => {
                setPlaying(false)
                setStep(Number(e.target.value))
              }}
            />
            <span>
              Step {step} / {horizon}
            </span>
          </div>
        </section>
      </div>
      <section className="replay-impact">
        <div>
          <small>Entities at 45+ stress</small>
          <h2>
            {count(before)} → {count(current)}
          </h2>
          <p>
            {baselineLabel} → {resultLabel} · Includes defaults
          </p>
        </div>
        <div>
          <small>{selected ? "Selected entity" : "Biggest spillover"}</small>
          <h2>{shortName(focus.n)}</h2>
          <p>
            {score(focus.from)} → {score(focus.n.z)} stress points{" "}
            {selected && <button onClick={() => select(null)}>Clear</button>}
          </p>
        </div>
        <div className="replay-trend">
          <svg viewBox="0 0 300 90" role="img" aria-label={focus.n.name + " stress over 12 steps"}>
            {[45, 85].map((v) => (
              <g key={v}>
                <path stroke="#465655" strokeDasharray="3 4" d={`M0 ${90 - v * 0.9} H270`} />
                <text x="277" y={94 - v * 0.9} fill="#afbfbb" fontSize="11">
                  {v}
                </text>
              </g>
            ))}
            {[control, frames].map((series, i) => (
              <polyline
                key={i}
                points={series
                  .map((s, t) => `${(t * 270) / horizon},${90 - s.nodes[focus.i].z * 90}`)
                  .join(" ")}
                fill="none"
                stroke={i ? "#bdeaa1" : "#a8b9cd"}
                strokeDasharray={i ? undefined : "5 4"}
                strokeWidth="2.5"
              />
            ))}
            <circle cx={(step * 270) / horizon} cy={90 - focus.n.z * 90} r="4" fill="#bdeaa1" />
          </svg>
          <p>
            ┄ {baselineLabel}　<span>━ {resultLabel}</span> · 12 steps
          </p>
        </div>
      </section>
      <details className="replay-list">
        <summary>Compare all {rows.length} entities</summary>
        <table>
          <thead>
            <tr>
              <th>Entity</th>
              <th>{baselineLabel}</th>
              <th>{resultLabel}</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ n, from, delta }) => (
              <tr key={n.id}>
                <td>
                  <button
                    onClick={() => {
                      select(n.id)
                      document.querySelector(".replay-map")?.scrollIntoView({ block: "center" })
                    }}
                  >
                    {n.name}
                  </button>
                </td>
                <td>{score(from)}</td>
                <td>{score(n.z)}</td>
                <td>
                  {Number(score(delta)) > 0 ? "+" : ""}
                  {Number(score(delta)) || 0}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </main>
  )
}
