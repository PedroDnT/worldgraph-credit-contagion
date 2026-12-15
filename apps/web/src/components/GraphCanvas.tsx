import { memo, useLayoutEffect, useRef, useState } from "react"
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Expand,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Search,
  X,
  Layers,
  Pause,
  Play,
  StepForward,
  RotateCcw,
} from "lucide-react"
import { type Layout, type Entity, type ActionType, weight } from "@worldgraph/engine"
import { useSim, fullIds, coreIds, matchesCatalog } from "../store/useSimStore"
import { mountNetwork } from "./network"
import { tone, money, relationNames, risk, shortName, typeLabels } from "./shared"

const layouts: Layout[] = [
  "Clustered Columns",
  "Radial Systemic Hub",
  "Contagion Hop Tree",
  "Force-Directed",
]

function EntityInspector({ entity: n }: { entity: Entity }) {
  const { sim, select, act } = useSim()
  const blocked = sim.params.absorbing && n.ever
  const inspector = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  useLayoutEffect(() => {
    const el = inspector.current
    if (!el) return
    el.scrollTop = 0
    if (document.activeElement?.matches(".find input")) el.focus({ preventScroll: true })
  }, [n.id])
  const peers = sim.edges
    .filter((e) => e.source === n.id || e.target === n.id)
    .sort((a, b) => weight(b) - weight(a))
  return (
    <div
      className={"inspector floating stack" + (expanded ? " expanded" : "")}
      ref={inspector}
      tabIndex={-1}
      role="region"
      aria-label="Entity inspector"
    >
      <header>
        <div>
          <h2>{n.name}</h2>
          <p>
            {typeLabels[n.type]} · {n.sector}
          </p>
        </div>
        <button
          className="ghost icon sheet-toggle"
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse inspector" : "Expand inspector"}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <ChevronDown /> : <ChevronUp />}
        </button>
        <button className="ghost icon" onClick={() => select(null)} aria-label="Close inspector">
          <X />
        </button>
      </header>
      <div className="row" style={{ color: tone(n) }}>
        <strong>{risk(n)}</strong>
        <code>z {n.z.toFixed(3)}</code>
      </div>
      <div className="sheet-content stack">
        <div className="gauge">
          <i style={{ width: 100 * n.z + "%", background: tone(n) }} />
        </div>
        <dl className="stats">
          <div>
            <dt>Exposure</dt>
            <dd>{money(n.amount)}</dd>
          </div>
          <div>
            <dt>Hidden state</dt>
            <dd>{n.h.toFixed(3)}</dd>
          </div>
          <div>
            <dt>Leverage</dt>
            <dd>{(n.baseLev * sim.params.leverage).toFixed(2)}×</dd>
          </div>
          <div>
            <dt>Cushion</dt>
            <dd>{(n.baseLiq * sim.params.liquidity).toFixed(2)}×</dd>
          </div>
        </dl>
        <p>
          {!n.origin || n.origin === "catalog"
            ? "Catalog · modeled exposure"
            : `SILO · ${n.origin} · model priors`}
        </p>
        <div className="row">
          <button
            className="danger"
            onClick={() => act({ type: "default_node", step: sim.step, target: n.id, value: 0 })}
          >
            Inject default
          </button>
          <button
            className="success"
            disabled={blocked}
            aria-describedby={blocked ? "inspector-mask" : undefined}
            onClick={() => act({ type: "bailout_node", step: sim.step, target: n.id, value: 0 })}
          >
            Bailout
          </button>
        </div>
        {blocked && (
          <p className="mask-reason" id="inspector-mask">
            The default mask prevents a bailout after default. Change it in Simulation.
          </p>
        )}
        <h3>Counterparties · {peers.length}</h3>
        <div>
          {peers.map((e) => {
            const incoming = e.target === n.id
            const peer = sim.nodes.find((n) => n.id === (incoming ? e.source : e.target))!
            return (
              <button className="peer" key={e.id} onClick={() => select(peer.id)}>
                {incoming ? <ArrowDownLeft /> : <ArrowUpRight />}
                <span>
                  <b style={{ color: tone(peer) }}>{shortName(peer)}</b>
                  <small>
                    {relationNames[e.type]} · {money(e.amount)}
                    {e.pruned ? " · Pruned" : e.firesale ? " · Fire sale" : ""}
                  </small>
                </span>
                <ChevronRight />
              </button>
            )
          })}
          {!peers.length && <p>No verified links in this universe.</p>}
        </div>
      </div>
    </div>
  )
}

const actionNames: Record<ActionType, string> = {
  default_node: "Inject default",
  bailout_node: "Bailout",
  rate_shock: "Selic shock",
  sector_stress: "Sector stress",
  cut_liquidity: "Cut liquidity lines",
}
function Playback() {
  const { playing, speed, play, step, reset, sim, events, scenarioName, open } = useSim()
  const next = events.filter((event) => event.step > sim.step).sort((a, b) => a.step - b.step)[0]
  const target = next && sim.nodes.find((node) => node.id === next.target)
  const upcoming = next
    ? "Step " +
      next.step +
      " · " +
      actionNames[next.type] +
      " · " +
      (next.type === "rate_shock"
        ? (next.value > 0 ? "+" : "") + next.value + " bps"
        : target
          ? shortName(target)
          : next.target)
    : "Schedule complete"
  return (
    <div className="playback">
      {(scenarioName || events.length > 0) && (
        <button className="next-action ghost" title={upcoming} onClick={() => open("scenario")}>
          <span>{scenarioName || "Scheduled actions"}</span>
          <strong aria-live="polite">{upcoming}</strong>
          <ChevronRight />
        </button>
      )}
      <div className="playbar">
        <button
          className="primary play"
          aria-label={playing ? "Pause" : "Play"}
          onClick={play}
          disabled={sim.step >= 120}
          title="Space"
        >
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          <span>{playing ? "Pause" : "Play"}</span>
        </button>
        <button
          className="step-once"
          aria-label="Step +1"
          onClick={step}
          disabled={sim.step >= 120}
          title="Right arrow"
        >
          <StepForward /> <span>Step +1</span>
        </button>
        <button className="icon ghost" onClick={reset} title="Reset (R)" aria-label="Reset">
          <RotateCcw />
        </button>
        <div className="divider" />
        <span className="step">
          <span>Step </span>
          <b>{String(sim.step).padStart(2, "0")}</b>
          <span className="limit"> / 120</span>
        </span>
        <progress className="step-track" max={120} value={sim.step} aria-label="Simulation progress" />
        <div className="segment speed">
          {[0.5, 1, 2].map((n) => (
            <button key={n} aria-pressed={speed === n} onClick={() => useSim.setState({ speed: n })}>
              {n}×
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

type NetworkView = Parameters<typeof mountNetwork>[4]
export const Canvas = memo(function Canvas({
  view: preview,
  onSelect,
}: {
  view?: NetworkView
  onSelect?: (id: string | null) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    packets = useRef<HTMLCanvasElement>(null)
  const hud = useRef<HTMLDivElement>(null),
    zoom = useRef<HTMLSpanElement>(null)
  const network = useRef<ReturnType<typeof mountNetwork> | null>(null)
  useLayoutEffect(() => {
    const view = mountNetwork(
      canvas.current!,
      packets.current!,
      hud.current!,
      zoom.current!,
      preview ?? useSim.getState(),
      onSelect ?? useSim.getState().select,
    )
    network.current = view
    if (preview) return () => view.dispose()
    const unsubscribe = useSim.subscribe((s, prev) => {
      if (
        ["sim", "selected", "layout", "version", "search", "overlay", "labels"].some(
          (k) => s[k as keyof typeof s] !== prev[k as keyof typeof prev],
        )
      )
        view.redraw(s)
    })
    return () => {
      unsubscribe()
      view.dispose()
    }
  }, [])
  useLayoutEffect(() => {
    if (preview) network.current?.redraw(preview)
  }, [preview])
  return (
    <div className="plot">
      <canvas
        ref={canvas}
        role="img"
        aria-label={
          preview
            ? "Modeled credit network. Choose an entity below to inspect it."
            : "Brazilian credit network. Search an entity and press Enter to inspect it."
        }
      />
      <canvas className="packets" ref={packets} aria-hidden="true" />
      <div ref={hud} className="hud floating" hidden />
      <div className="zoom floating">
        <button aria-label="Zoom out" onClick={() => network.current?.zoomBy(0.8)}>
          <Minus />
        </button>
        <span ref={zoom}>100%</span>
        <button aria-label="Zoom in" onClick={() => network.current?.zoomBy(1.25)}>
          <Plus />
        </button>
        <button aria-label="Fit graph" onClick={() => network.current?.fit()}>
          <Expand />
        </button>
      </div>
    </div>
  )
})

export default function GraphCanvas() {
  const { sim, layout, selected, select, search, setUniverse, source, labels, overlay, focusMode } =
    useSim()
  const active = sim.nodes.find((n) => n.id === selected)
  const matches = sim.nodes.filter((n) =>
    (n.name + " " + n.id + " " + n.sector).toLowerCase().includes(search.toLowerCase().trim()),
  )
  const choose = (id: string) => {
    select(id)
    useSim.setState({ search: "" })
  }
  return (
    <main className="network">
      <div className="network-head">
        <div className="row">
          <h1>Credit network</h1>
          <span className="counts">
            {sim.nodes.length} nodes <b>·</b> {sim.edges.filter((e) => !e.pruned).length} edges
          </span>
        </div>
        <div className="segment">
          <button
            aria-pressed={matchesCatalog(sim, source, coreIds)}
            onClick={() => setUniverse(coreIds)}
          >
            Core 16
          </button>
          <button
            aria-pressed={matchesCatalog(sim, source, fullIds)}
            onClick={() => setUniverse(fullIds)}
          >
            Full 44
          </button>
        </div>
      </div>
      <div className="map-tools">
        <div className="find">
          <Search />
          <input
            placeholder="Find entity"
            aria-label="Find entity"
            value={search}
            onChange={(e) => useSim.setState({ search: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches[0]) choose(matches[0].id)
              if (e.key === "Escape") useSim.setState({ search: "" })
            }}
          />
          {search && (
            <div className="search-results floating">
              {matches.slice(0, 6).map((n) => (
                <button key={n.id} onClick={() => choose(n.id)}>
                  {n.name}
                </button>
              ))}
              {!matches.length && <p>No matches</p>}
            </div>
          )}
        </div>
        <div className="layout">
          <Layers />
          <select
            aria-label="Graph layout"
            value={layout}
            onChange={(e) => useSim.setState({ layout: e.target.value as Layout })}
          >
            {layouts.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </div>
        <button
          title="Show exposure amounts. Hover or select a connection for exact values."
          aria-pressed={labels}
          onClick={() => useSim.setState({ labels: !labels })}
        >
          R$
        </button>
        <button
          className="focus-button icon"
          title={focusMode ? "Show panels (F)" : "Focus network (F)"}
          aria-label={focusMode ? "Show panels" : "Focus network"}
          aria-pressed={focusMode}
          onClick={() => useSim.setState({ focusMode: !focusMode })}
        >
          {focusMode ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <div className="stage">
        <Canvas />
        {labels && <p className="map-hint">Largest exposures · Select an entity for all links</p>}
        {sim.nodes.length > 24 && !labels && (
          <p className="map-hint dense-hint">Tap an entity or zoom in for names</p>
        )}
      </div>
      {active && <EntityInspector entity={active} />}
      <div className="legend">
        <span>
          <i className="issuer" />
          Issuer
        </span>
        <span>
          <i className="vehicle" />
          Vehicle
        </span>
        <span>
          <i className="fund" />
          Fund
        </span>
        <span>
          <i className="originator" />
          Originator
        </span>
        <span className="divider" />
        <span>
          <i className="stressed" />
          Stressed
        </span>
        <span>
          <i className="defaulted" />
          Defaulted
        </span>
        {overlay && (
          <span
            title={source === "catalog" ? "Illustrative backtest label" : "Matched judicial recovery"}
          >
            <i className="realized" />
            {source === "catalog" ? "Reference" : "Realized"}
          </span>
        )}
      </div>
      <Playback />
    </main>
  )
}
