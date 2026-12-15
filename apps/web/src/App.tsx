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
import { useSim, replaceRun } from "./store/useSimStore"
import { healthQuery, snapshotsQuery } from "./api/client"
import { Dialog } from "./components/shared"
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
            stroke="currentColor"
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
            <circle key={x + "-" + y} cx={x} cy={y} r="3" fill="currentColor" stroke="var(--panel)" />
          ))}
        </svg>
        <a className="demo-back" href="/The-Silent-Fund.html" target="_blank" rel="noopener">
          ← Demo
        </a>
        <strong>WorldGraph</strong>
        <span>Credit Contagion</span>
      </div>
      <div className="top-controls">
        <div className="year">
          <CalendarDays />
          <select
            value={year}
            aria-label="Historical backtest year"
            onChange={(e) => {
              const next = Number(e.target.value) as Year
              replaceRun(String(next), () => setYear(next))
            }}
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
                if (snap) replaceRun(snap.label, () => useGraph(snap))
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
        <button title="Universe" aria-label="Universe" onClick={() => open("entities")}>
          <Database />
          <span>Universe</span>
        </button>
        <button title="Scenario Studio" aria-label="Scenario Studio" onClick={() => open("scenario")}>
          <Workflow />
          <span>Scenario Studio</span>
        </button>
        <button
          title="Benchmark"
          className="benchmark-link"
          aria-label="Benchmark"
          onClick={() => open("benchmark")}
        >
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

function ReplaceRun() {
  const { pending, open, sim, events } = useSim()
  if (!pending) return null
  return (
    <Dialog title={"Switch to " + pending.destination + "?"} variant="narrow">
      <div className="stack">
        <p>
          Your current run is at step {sim.step}
          {events.length > 0 &&
            " with " + events.length + " scheduled action" + (events.length === 1 ? "" : "s")}
          . Restarting replaces this run and its unsaved changes. Saved snapshots stay available.
        </p>
        <div className="dialog-actions">
          <button onClick={() => open(null)}>Keep run</button>
          <button onClick={() => open("save")}>Save &amp; switch</button>
          <button
            className="danger"
            onClick={() => {
              open(null)
              pending.apply()
            }}
          >
            Restart
          </button>
        </div>
      </div>
    </Dialog>
  )
}
export default function App() {
  const {
    playing,
    speed,
    step,
    modal,
    open,
    focusMode,
    notice,
    notify,
    source,
    asOf,
    scenarioName,
    provenance,
  } = useSim()
  const [panel, setPanel] = useState("")
  const health = useQuery({
    ...healthQuery,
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
      if (s.modal || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === "Escape") {
        if (!s.selected && !s.search) useSim.setState({ focusMode: false })
        s.select(null)
        setPanel("")
        useSim.setState({ search: "" })
        return
      }
      const element = e.target as HTMLElement
      if (element?.closest("input,textarea,select,summary,[contenteditable]")) return
      if (e.key === " " && element?.closest("button")) return
      if (e.key === " ") {
        e.preventDefault()
        s.play()
      }
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "s") {
        e.preventDefault()
        s.step()
      }
      if (e.key.toLowerCase() === "r") s.reset()
      if (e.key.toLowerCase() === "f" && !e.repeat) useSim.setState({ focusMode: !s.focusMode })
    }
    document.addEventListener("keydown", key)
    return () => document.removeEventListener("keydown", key)
  }, [])
  return (
    <div className="app">
      <Header />
      <div className={"workspace " + panel + (focusMode ? " focus-mode" : "")}>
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
          <i className={health.data && !health.isError ? "connected" : ""} />
          {health.isPending
            ? "Connecting…"
            : health.data && !health.isError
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
          <kbd>Space</kbd> Play / Pause <kbd>→</kbd> Step <kbd>R</kbd> Reset{" "}
          <span className="focus-keys">
            <kbd>F</kbd> Focus
          </span>{" "}
          <kbd>Esc</kbd> Deselect
        </div>
        <button className="mobile-btn" onClick={() => setPanel(panel === "right" ? "" : "right")}>
          Telemetry
          <PanelRight />
        </button>
      </footer>
      {(modal === "entities" || modal === "snapshots" || modal === "save") && <UniverseSnapshotModal />}
      {modal === "replace" && <ReplaceRun />}
      {modal === "scenario" && <ScenarioStudio />}
      {modal === "guide" && <GuideModal />}
      {modal === "benchmark" && <BenchmarkDrawer />}
      {notice && !modal && (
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
