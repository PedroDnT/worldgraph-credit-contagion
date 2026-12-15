import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  CalendarDays,
  ChartNoAxesCombined,
  ChartSpline,
  Database,
  LibraryBig,
  PanelLeft,
  PanelRight,
  Save,
  Workflow,
  BookOpen,
  X,
} from "lucide-react"
import type { Year } from "@worldgraph/engine"
import { useSim } from "./store/useSimStore"
import { api, snapshotsQuery } from "./api/client"
import GraphCanvas from "./components/GraphCanvas"
import ControlSidebar from "./components/ControlSidebar"
import TelemetryPanel from "./components/TelemetryPanel"
import UniverseSnapshotModal from "./components/UniverseSnapshotModal"
import ScenarioStudio from "./components/ScenarioStudio"
import GuideModal from "./components/GuideModal"
import BenchmarkDrawer from "./components/BenchmarkDrawer"

function Header() {
  const { year, setYear, open, snapshotId, useGraph } = useSim()
  const { data: snapshots = [] } = useQuery(snapshotsQuery)
  return (
    <header className="topbar">
      <div className="brand">
        <svg viewBox="0 0 36 36" width="31" height="31" fill="none" aria-hidden="true">
          <path
            d="M18 3 32 11v14l-14 8L4 25V11Z M4 11l14 8 14-8M18 19v14M4 25l14-22 14 22Z"
            stroke="#79bcff"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          {[
            [18, 3],
            [32, 11],
            [32, 25],
            [18, 33],
            [4, 25],
            [4, 11],
            [18, 19],
          ].map(([x, y]) => (
            <circle key={x + "-" + y} cx={x} cy={y} r="3" fill="#9bd2ff" stroke="#101a29" />
          ))}
        </svg>
        <strong>WorldGraph</strong>
        <span>Credit Contagion</span>
      </div>
      <div className="top-controls">
        <div className="year">
          <CalendarDays />
          <select
            value={year}
            aria-label="Historical backtest year"
            onChange={(e) => setYear(Number(e.target.value) as Year)}
          >
            {[2022, 2023, 2024, 2025, 2026].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <div className="save-group">
          <div>
            <LibraryBig />
            <select
              aria-label="Snapshot switcher"
              value={snapshotId ?? ""}
              onChange={(e) => {
                const snap = snapshots.find((s) => s.id === e.target.value)
                if (snap) useGraph(snap)
                else open("snapshots")
              }}
            >
              <option value="" disabled>
                Snapshots
              </option>
              <option value="manage">Manage snapshots</option>
              {snapshots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <button
            className="icon"
            title="Save snapshot"
            aria-label="Save snapshot"
            onClick={() => open("save")}
          >
            <Save />
          </button>
        </div>
      </div>
      <nav>
        <button aria-label="Universe" onClick={() => open("entities")}>
          <Database />
          <span>Universe</span>
        </button>
        <button aria-label="Scenario Studio" onClick={() => open("scenario")}>
          <Workflow />
          <span>Scenario Studio</span>
        </button>
        <button className="primary" aria-label="Benchmark" onClick={() => open("benchmark")}>
          <ChartNoAxesCombined />
          <span>Benchmark</span>
        </button>
        <button
          className="icon"
          title="Guide and math reference"
          aria-label="Guide"
          onClick={() => open("guide")}
        >
          <BookOpen />
        </button>
      </nav>
    </header>
  )
}

export default function App() {
  const { playing, speed, step, modal, open, notice, notify, source, asOf, scenarioName, provenance } =
    useSim()
  const [panel, setPanel] = useState("")
  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api<{ storage: string }>("health"),
    refetchInterval: 30000,
  })
  useEffect(() => {
    if (!playing) return
    const id = setInterval(step, 1100 / speed)
    return () => clearInterval(id)
  }, [playing, speed, step])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => notify(""), 4600)
    return () => clearTimeout(id)
  }, [notice, notify])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const s = useSim.getState()
      if (s.modal || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === "Escape") {
        s.select(null)
        setPanel("")
        useSim.setState({ search: "" })
        return
      }
      if ((e.target as HTMLElement)?.closest("input,textarea,button,select,summary,[contenteditable]"))
        return
      if (e.key === " ") {
        e.preventDefault()
        s.play()
      }
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "s") {
        e.preventDefault()
        s.step()
      }
      if (e.key.toLowerCase() === "r") s.reset()
    }
    document.addEventListener("keydown", key)
    return () => document.removeEventListener("keydown", key)
  }, [])
  return (
    <div className="app">
      <Header />
      <div className={"workspace " + panel}>
        <ControlSidebar />
        <GraphCanvas />
        <TelemetryPanel />
        {panel && <button className="scrim" aria-label="Dismiss panel" onClick={() => setPanel("")} />}
      </div>
      <footer>
        <button className="mobile-btn" onClick={() => setPanel(panel === "left" ? "" : "left")}>
          <PanelLeft />
          Controls
        </button>
        <span>
          <i className={health.data ? "connected" : ""} />
          {health.data
            ? health.data.storage === "sqlite"
              ? "Local SQLite"
              : health.data.storage
            : "API offline"}
        </span>
        <span className="source">
          {source === "catalog"
            ? "Modeled catalog"
            : `SILO v2 + model${provenance.partial ? " · Partial" : ""} · ${asOf}`}
        </span>
        {scenarioName && (
          <button className="ghost scenario-tag" onClick={() => open("scenario")}>
            <ChartSpline />
            {scenarioName}
          </button>
        )}
        <div className="shortcuts">
          <kbd>Space</kbd> Play / Pause <kbd>→</kbd> Step <kbd>R</kbd> Reset <kbd>Esc</kbd> Deselect
        </div>
        <button className="mobile-btn" onClick={() => setPanel(panel === "right" ? "" : "right")}>
          Telemetry
          <PanelRight />
        </button>
      </footer>
      {(modal === "entities" || modal === "snapshots" || modal === "save") && <UniverseSnapshotModal />}
      {modal === "scenario" && <ScenarioStudio />}
      {modal === "guide" && <GuideModal />}
      {modal === "benchmark" && <BenchmarkDrawer />}
      {notice && (
        <div role="status" className="toast floating">
          {notice}
          <button className="icon ghost" aria-label="Dismiss" onClick={() => notify("")}>
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
