import { useMemo, useState } from "react"
import { advance, metrics, years } from "@worldgraph/engine"
import { Activity, ChartSpline, ListFilter } from "lucide-react"
import { useSim } from "../store/useSimStore"
import { Info, chartKeys } from "./shared"

function Cascade() {
  const { sim, history, events } = useSim()
  const [hover, setHover] = useState<number | null>(null)
  const points = useMemo(() => {
    const data = history.slice(-13)
    let next = sim
    while (data.length < 13 && next.step < 120) {
      next = advance(next, events)
      data.push(metrics(next))
    }
    return data
  }, [sim, history, events])
  const peak = Math.max(4, ...points.map((p) => Math.max(p.defaulted, p.stressed)))
  const x = (i: number) => 22 + (230 * i) / 12,
    y = (v: number) => 95 - (v / peak) * 82
  const pos = points.findIndex((p) => p.step === sim.step)
  const at = hover == null ? pos : Math.min(points.length - 1, hover)
  const current = points[at]
  return (
    <section className="cascade">
      <div className="section-title">
        <ChartSpline />
        <h3>Cascade</h3>
        <span>{pos < points.length - 1 ? "Dashed forecast" : "Last 12 steps"}</span>
      </div>
      <svg
        role="img"
        aria-label="Cascade chart"
        tabIndex={0}
        aria-describedby="cascade-point"
        onKeyDown={(e) => chartKeys(e, at, points.length, setHover)}
        onBlur={() => setHover(null)}
        viewBox="0 0 263 118"
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          setHover(
            Math.round(
              Math.max(0, Math.min(12, ((((e.clientX - box.left) / box.width) * 263 - 22) / 230) * 12)),
            ),
          )
        }}
        onMouseLeave={() => setHover(null)}
      >
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <path d={`M22 ${y(peak * t)}H252`} stroke="var(--line)" strokeDasharray="3 4" />
            <text x="4" y={y(peak * t) + 3}>
              {+(t * peak).toFixed(1)}
            </text>
          </g>
        ))}
        {points.map(
          (p, i) =>
            i % 3 === 0 && (
              <text key={p.step} x={x(i)} y="113" textAnchor="middle">
                t{p.step}
              </text>
            ),
        )}
        {(["stressed", "defaulted"] as const).map((key) => {
          const line = points.map((p, i) => [x(i), y(p[key])].join(","))
          const color = key === "stressed" ? "var(--gold)" : "var(--red)"
          return (
            <g key={key} stroke={color} strokeWidth="2" fill="none" strokeLinejoin="round">
              <polyline points={line.slice(0, pos + 1).join(" ")} />
              <polyline points={line.slice(pos).join(" ")} strokeDasharray="4 3" strokeOpacity=".8" />
              <circle cx={x(at)} cy={y(current[key])} r="3.5" fill={color} stroke="var(--bg)" />
            </g>
          )
        })}
        <line x1={x(at)} x2={x(at)} y1="7" y2="96" stroke="var(--muted)" opacity=".4" />
      </svg>
      <div className="chart-key" aria-live="polite" id="cascade-point">
        <span>t{current.step}</span>
        <b className="red">● {current.defaulted} Defaulted</b>
        <b className="amber">● {current.stressed} Stressed</b>
      </div>
    </section>
  )
}
export default function TelemetryPanel() {
  const { history, year, logs, source, provenance } = useSim()
  const [filter, setFilter] = useState("All")
  const m = history[history.length - 1]
  const previous = history.at(-2)
  const changes: Record<string, number> = previous
    ? { Defaulted: m.defaulted - previous.defaulted, Stressed: m.stressed - previous.stressed }
    : {}
  const empirical = source === "silo_v2"
  const available = !empirical || Boolean(provenance.matched_rj)
  const kpis = [
    ["Defaulted", m.defaulted, "red", "Entities with latent stress z ≥ 0.85."],
    ["Stressed", m.stressed, "amber", "Entities with z between 0.45 and the default threshold."],
    ["Pruned lines", m.pruned, "purple", "Liquidity lines removed by stress or intervention."],
    [
      "Distressed LCC",
      m.lcc,
      "cyan",
      "Nodes in the largest connected distressed component. Direction is ignored.",
    ],
    [
      "NAV drawdown",
      m.drawdown.toFixed(1) + "%",
      "red",
      "Exposure-weighted modeled loss. Defaults incur a 65% haircut.",
    ],
    [
      "GDD proxy",
      m.drift.toFixed(3),
      "blue",
      "Live proxy using RMS change in weighted degree. Run Benchmark for distribution tests.",
    ],
  ] as const
  return (
    <aside className="telemetry rail" aria-label="Telemetry">
      <div className="rail-title">
        <Activity />
        <h2>Telemetry</h2>
        <small className="live">
          <i />
          Step {m.step}
        </small>
      </div>
      <div className="kpis">
        {kpis.map(([name, val, color, hint]) => (
          <div className="kpi" key={name}>
            <div>
              <span>{name}</span>
              <Info label={name}>{hint}</Info>
            </div>
            <div className={color}>
              <b>{val}</b>
              {Boolean(changes[name]) && (
                <span title="Since previous step" className="change">
                  {changes[name] > 0 ? "+" : ""}
                  {changes[name]}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
      <section className="calibration">
        <div className="section-title">
          <h3>Backtest · {year}</h3>
          <span>{empirical ? "SILO sample" : "Illustrative"}</span>
        </div>
        <dl>
          <div>
            <dt>Default F1</dt>
            <dd>{available && m.f1 != null ? m.f1.toFixed(3) : "N/A"}</dd>
          </div>
          <div>
            <dt>{empirical ? "Matched RJ" : "Matched labels"}</dt>
            <dd>{available ? m.matched + " / " + m.realized : "N/A"}</dd>
          </div>
          <div>
            <dt>NAV error</dt>
            <dd>
              {empirical ? "N/A" : Math.abs(m.drawdown - years[year].actualDrawdown).toFixed(1) + " pp"}
            </dd>
          </div>
        </dl>
      </section>
      <Cascade />
      <section className="trace">
        <div className="section-title">
          <h3>Event trace</h3>
          <ListFilter />
          <select aria-label="Filter events" value={filter} onChange={(e) => setFilter(e.target.value)}>
            {["All", "Shock", "Action", "Prune", "Fire", "Recovery", "Info"].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        <div className="log-lines">
          {logs
            .filter((l) => filter === "All" || filter.toLowerCase() === l.kind)
            .map((l, i) => (
              <div className={l.kind} key={i}>
                <code>t{String(l.step).padStart(2, "0")}</code>
                <i />
                <span>{l.text}</span>
              </div>
            ))}
          {!logs.some((l) => filter === "All" || filter.toLowerCase() === l.kind) && (
            <p>No events for this filter.</p>
          )}
        </div>
      </section>
    </aside>
  )
}
