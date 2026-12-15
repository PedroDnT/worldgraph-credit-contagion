import { useEffect, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Download, Play, Save, Upload, LoaderCircle } from "lucide-react"
import { metrics, type Model } from "@worldgraph/engine"
import { useSim } from "../store/useSimStore"
import { api, benchmarksQuery, type Observations, type Benchmark } from "../api/client"
import { benchmark, models, type Report } from "../api/benchmark"
import { Dialog, download, errorText, chartKeys } from "./shared"

const colors = { worldgraph: "var(--accent)", static: "var(--gold)", hazard: "var(--purple)" }
const names = { worldgraph: "WorldGraph", static: "Static GWM", hazard: "Independent hazard" }
function Plot({ data, mode }: { data: Report; mode: "fan" | "drift" }) {
  const [point, setPoint] = useState<number | null>(null)
  const fan = mode === "fan"
  const values: Record<Model, number[]> = fan
    ? {
        worldgraph: data.fan.map((f) => f.p50),
        static: data.fan.map((f) => f.p90),
        hazard: data.fan.map((f) => f.p10),
      }
    : data.results.scores
  const labels = fan ? data.fan.map((f) => f.step) : data.results.horizons
  const max = Math.max(...Object.values(values).flat(), 0.001) * 1.1
  const x = (i: number) => 51 + ((labels[i] - 1) / 11) * 419
  const y = (v: number) => 163 - (v / max) * 141
  const coords = (k: Model) => values[k].map((v, i) => x(i) + "," + y(v))
  const index = point ?? labels.length - 1
  const format = (value: number) => (fan ? value.toFixed(1) + "%" : value.toFixed(3))
  const series: Model[] = fan ? ["worldgraph"] : models
  return (
    <div className="chart">
      <div className="row">
        <h3>{fan ? "NAV drawdown · P10 to P90" : "Graph distribution discrepancy"}</h3>
        <code>k = {labels[index]}</code>
      </div>
      <svg
        viewBox="0 0 490 190"
        role="img"
        aria-label={fan ? "Monte Carlo fan chart" : "GDD drift curves"}
        tabIndex={0}
        aria-describedby={mode + "-value"}
        onKeyDown={(e) => chartKeys(e, index, labels.length, setPoint)}
        onBlur={() => setPoint(null)}
        onMouseLeave={() => setPoint(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect(),
            pos = ((e.clientX - rect.left) * 490) / rect.width
          setPoint(
            labels.reduce(
              (prev, _, i) => (Math.abs(x(i) - pos) < Math.abs(x(prev) - pos) ? i : prev),
              0,
            ),
          )
        }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((p) => (
          <g key={p}>
            <line
              x1="51"
              x2="470"
              y1={y(max * p)}
              y2={y(max * p)}
              stroke="var(--line)"
              strokeDasharray="3 3"
            />
            <text x="42" y={y(max * p) + 3} textAnchor="end">
              {format(max * p)}
            </text>
          </g>
        ))}
        {labels.map((v, i) => (
          <text key={v} x={x(i)} y="181" textAnchor="middle">
            {v}
          </text>
        ))}
        {fan && (
          <polygon
            points={[...coords("static"), ...coords("hazard").reverse()].join(" ")}
            fill="var(--accent)"
            fillOpacity="0.14"
            stroke="var(--accent)"
            strokeOpacity=".45"
          />
        )}
        <line x1={x(index)} x2={x(index)} y1="15" y2="163" stroke="var(--muted)" strokeDasharray="2 3" />
        {series.map((k) => (
          <g key={k}>
            <polyline fill="none" stroke={colors[k]} strokeWidth="2" points={coords(k).join(" ")} />
            {values[k].map((v, i) => (
              <circle key={i} cx={x(i)} cy={y(v)} r={i === index ? 4 : 2.2} fill={colors[k]} />
            ))}
          </g>
        ))}
      </svg>
      <div className="row" aria-live="polite" id={mode + "-value"}>
        {(fan ? (["hazard", "worldgraph", "static"] as const) : models).map((k) => (
          <span key={k} style={{ color: fan ? colors.worldgraph : colors[k] }}>
            {fan ? { hazard: "P10", worldgraph: "P50", static: "P90" }[k] : names[k]}{" "}
            <code>{format(values[k][index])}</code>
          </span>
        ))}
      </div>
    </div>
  )
}

function Results({ report }: { report: Report }) {
  const r = report.results
  return (
    <>
      <div className="note report-context">
        <h3>
          {r.rollout_count} runs per model · {r.reference}
        </h3>
        {report.context ? (
          <p>
            {report.context.scenario} · {report.context.source} · {report.context.asOf}
            <br />
            Step {report.context.step} · {report.context.nodeCount} nodes · {report.context.edgeCount}{" "}
            active edges · Seed {report.context.seed}
          </p>
        ) : (
          <p>Earlier report. Starting graph details were not recorded.</p>
        )}
        <p>
          {r.empirical
            ? `User-supplied observations · ${r.reference_count} reference paths · ${r.calibration_count} held out for calibration`
            : "Illustrative comparison against the frozen starting graph. Fixed kernel scales. These p-values do not establish historical accuracy."}
        </p>
      </div>
      <Plot data={report} mode="fan" />
      <Plot data={report} mode="drift" />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Model</th>
              {r.horizons.map((k) => (
                <th key={k}>p · k{k}</th>
              ))}
              <th>k12 / k1</th>
            </tr>
          </thead>
          <tbody>
            {models.map((m) => (
              <tr key={m}>
                <td style={{ color: colors[m] }}>{names[m]}</td>
                {r.p_values[m].map((p, i) => (
                  <td key={i}>{p.toFixed(3)}</td>
                ))}
                <td className={r.drift[m].passes == null ? "" : r.drift[m].passes ? "mint" : "red"}>
                  {r.drift[m].ratio == null ? "N/A" : r.drift[m].ratio!.toFixed(2) + "×"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        {r.permutations.toLocaleString()} permutations · Drift check &lt; 3× · Mean phantom recovery{" "}
        {(100 * report.phantom).toFixed(2)}%
      </p>
    </>
  )
}

export default function BenchmarkDrawer() {
  const s = useSim()
  const { sim, events } = s
  const [count, setCount] = useState(50)
  const [panel, setPanel] = useState<Observations | null>(null)
  const [failure, setFailure] = useState("")
  const [report, setReport] = useState<Report | null>(null)
  const [stored, setStored] = useState(false)
  const cancel = useRef<AbortController | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const history = useQuery(benchmarksQuery)
  const qc = useQueryClient()
  useEffect(() => () => cancel.current?.abort(), [])
  const run = useMutation({
    mutationFn: () => {
      cancel.current = new AbortController()
      return benchmark(sim, events, count, panel, cancel.current.signal)
    },
    onSuccess: (r) => {
      setReport({
        ...r,
        context: {
          step: sim.step,
          nodeCount: sim.nodes.length,
          edgeCount: sim.edges.filter((e) => !e.pruned).length,
          scenario: s.scenarioName || s.preset || "Workspace",
          asOf: s.asOf,
          source:
            s.source === "catalog"
              ? "Modeled catalog"
              : s.provenance.partial
                ? "SILO + model (partial)"
                : "SILO + model",
          seed: sim.seed,
        },
      })
      setStored(false)
    },
    onError: (e) => setFailure(errorText(e)),
  })
  const save = useMutation({
    mutationFn: () => {
      const r = report!.results
      return api<Benchmark>("benchmarks", {
        body: {
          snapshot_id: s.snapshotId,
          scenario_id: s.scenarioId,
          rollout_count: r.rollout_count,
          horizons: r.horizons,
          gdd_worldgraph: {
            reference: r.reference,
            empirical: r.empirical,
            scores: r.scores.worldgraph,
            report,
            seed: sim.seed,
            parameters: sim.params,
            events,
            as_of: s.asOf,
            step: sim.step,
          },
          gdd_static: { scores: r.scores.static },
          gdd_hazard: { scores: r.scores.hazard },
          p_values: r.p_values,
          backtest_f1: s.source === "silo_v2" && !s.provenance.matched_rj ? null : metrics(sim).f1,
          phantom_recovery_rate: report!.phantom,
        },
      })
    },
    onSuccess: () => {
      setStored(true)
      qc.invalidateQueries({ queryKey: ["benchmarks"] })
    },
    onError: (e) => setFailure(errorText(e)),
  })
  const node_ids = sim.nodes.map((n) => n.id),
    edge_ids = sim.edges.map((e) => e.id)
  return (
    <Dialog
      variant="drawer"
      title="Monte Carlo & GDD"
      subtitle="Compare propagation over the next 12 steps."
    >
      <div className="stack">
        <div className="row run-controls">
          <h3>Next run</h3>
          <div className="segment">
            {[50, 100].map((n) => (
              <button
                disabled={run.isPending}
                key={n}
                aria-pressed={count === n}
                onClick={() => setCount(n)}
              >
                {n} runs
              </button>
            ))}
          </div>
          <button
            className="primary"
            disabled={run.isPending || !sim.edges.length}
            onClick={() => {
              setReport(null)
              setFailure("")
              run.mutate()
            }}
          >
            {run.isPending ? (
              <>
                <LoaderCircle className="animate-spin" /> Evaluating…
              </>
            ) : (
              <>
                <Play />
                Run benchmark
              </>
            )}
          </button>
        </div>
        {report && report.results.rollout_count !== count && (
          <p className="amber" role="status">
            Next run uses {count} paths. The report below uses {report.results.rollout_count}. Save and
            export keep the completed result.
          </p>
        )}
        {!sim.params.dynamic && (
          <p className="amber">
            Dynamic rewiring is off. WorldGraph and Static GWM will use the same topology.
          </p>
        )}
        <details className="note">
          <summary>Reference · {panel?.source || "Frozen starting graph"}</summary>
          <p>
            For empirical GDD, import 12-step observed paths and a separate calibration panel in this
            graph’s node and edge order. See the guide for the schema.
          </p>
          <div className="row">
            <button
              onClick={() =>
                download("observations-template.json", {
                  source: "",
                  node_ids,
                  edge_ids,
                  reference: [],
                  calibration: [],
                })
              }
            >
              <Download />
              Template
            </button>
            <input
              hidden
              type="file"
              ref={file}
              accept=".json"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ""
                if (!f) return
                try {
                  const data = JSON.parse(await f.text())
                  if (
                    !data.source ||
                    typeof data.source !== "string" ||
                    !Array.isArray(data.reference) ||
                    !Array.isArray(data.calibration) ||
                    data.reference.length < 2 ||
                    data.calibration.length < 2 ||
                    JSON.stringify(data.node_ids) !== JSON.stringify(node_ids) ||
                    JSON.stringify(data.edge_ids) !== JSON.stringify(edge_ids)
                  )
                    throw Error()
                  setPanel(data)
                  setFailure("")
                  setReport(null)
                } catch {
                  setFailure("Use a named reference and two panels with matching node and edge IDs.")
                }
              }}
            />
            <button disabled={run.isPending} onClick={() => file.current?.click()}>
              <Upload />
              Import paths
            </button>
            {panel && (
              <button
                disabled={run.isPending}
                onClick={() => {
                  setPanel(null)
                  setReport(null)
                }}
              >
                Clear
              </button>
            )}
          </div>
        </details>
        {failure && (
          <p role="alert" className="error">
            {failure}
          </p>
        )}
        {!report && !run.isPending && (
          <div className="note">
            <h3>What this tests</h3>
            <p>
              Matched seeds isolate dynamic topology, fixed edges and independent hazard. The fan shows
              the central 80% of simulated WorldGraph losses. Lower GDD indicates greater similarity to
              the chosen reference.
            </p>
          </div>
        )}
        {report && (
          <>
            <Results report={report} />
            <div className="dialog-actions">
              <button onClick={() => download("worldgraph-benchmark.json", report)}>
                <Download />
                Export results
              </button>
              <button disabled={stored || save.isPending} onClick={() => save.mutate()}>
                <Save />
                {stored ? "Run saved" : "Save run"}
              </button>
            </div>
          </>
        )}
        <h3>Saved runs</h3>
        {history.isError && <p className="error">{errorText(history.error)}</p>}
        {!history.data?.length && !history.isError && <p>Saved comparisons appear here.</p>}
        {history.data?.map((item) => (
          <button
            className="past-run"
            key={item.id}
            disabled={run.isPending || !item.gdd_worldgraph.report}
            onClick={() => {
              setReport(item.gdd_worldgraph.report as Report)
              setStored(true)
              setFailure("")
            }}
          >
            {new Date(item.created_at).toLocaleString()} · {item.rollout_count} runs ·{" "}
            {item.gdd_worldgraph.reference}
          </button>
        ))}
      </div>
    </Dialog>
  )
}
