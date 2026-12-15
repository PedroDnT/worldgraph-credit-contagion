import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Plus, Globe, Trash2, Save, ArrowRight, Check, FolderOpen } from "lucide-react"
import { catalog, layout, universe, type Entity, type Edge } from "@worldgraph/engine"
import { api, healthQuery, snapshotsQuery, type Snapshot, type Diff } from "../api/client"
import { useSim, addEntity, snapshotPayload, replaceRun } from "../store/useSimStore"
import { Dialog, shortName, typeLabels, money, tone, errorText, relationNames } from "./shared"

function SaveSnapshot() {
  const s = useSim()
  const client = useQueryClient()
  const [label, setLabel] = useState(
    `${s.year} · ${s.scenarioName || s.preset || "Credit network"} · t${s.sim.step}`,
  )
  const save = useMutation({
    mutationFn: () =>
      api<Snapshot>("snapshots", { body: { ...snapshotPayload(s), label: label.trim() } }),
    onSuccess: (data) => {
      client.invalidateQueries({ queryKey: ["snapshots"] })
      const current = useSim.getState()
      // A late response may refresh the list, but cannot switch a dismissed dialog.
      if (current.sim !== s.sim || current.modal !== "save" || current.pending !== s.pending) return
      useSim.setState({ snapshotId: data.id, unsaved: false })
      s.open(null)
      s.pending?.apply()
      if (!s.pending || !useSim.getState().notice) s.notify("Saved snapshot · " + data.label)
    },
  })
  return (
    <Dialog
      title="Save snapshot"
      subtitle={
        s.pending
          ? "Save the current run before switching to " + s.pending.destination + "."
          : "Keep this graph, its inputs and its random state for replay."
      }
      variant="narrow"
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate()
        }}
      >
        <label>
          Snapshot name
          <input
            autoFocus
            required
            maxLength={120}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
        <div className="note">
          <b>
            {s.source === "catalog" ? "Modeled catalog" : "SILO v2 + model"} · {s.asOf}
          </b>
          <p>
            {s.sim.nodes.length} entities · {s.sim.edges.length} edges · {s.sim.params.selic.toFixed(2)}%
            Selic · step {s.sim.step}
          </p>
        </div>
        {save.isError && <p className="error">{errorText(save.error)}</p>}
        <button className="primary" disabled={!label.trim() || save.isPending}>
          <Save />
          {save.isPending ? "Saving…" : s.pending ? "Save & switch" : "Save to database"}
        </button>
      </form>
    </Dialog>
  )
}

function Entities() {
  const s = useSim()
  const [q, setQ] = useState("")
  const [type, setType] = useState("")
  const lookup = useMutation({
    mutationFn: (term: string) =>
      api<{ entities: Entity[]; meta: { partial: boolean } }>(
        "silo/search/any?limit=10&q=" + encodeURIComponent(term),
      ),
  })
  const included = new Set(s.sim.nodes.map((n) => n.id))
  const items = universe(
    s.year,
    catalog.map((n) => n.id),
    s.source === "catalog",
  ).nodes
  const filtered = items.filter((n) =>
    (n.name + " " + n.sector + " " + n.id).toLowerCase().includes(q.toLowerCase().trim()),
  )
  function row(node: Entity) {
    const present = included.has(node.id)
    return (
      <div className="entity-row" key={node.id}>
        <div>
          <h4>{node.name}</h4>
          <p>
            {typeLabels[node.type]} · {node.sector}
          </p>
        </div>
        <code>{money(node.amount)}</code>
        <button
          disabled={!present && s.sim.nodes.length >= 250}
          onClick={() => {
            if (present) {
              s.select(node.id)
              s.open(null)
            } else addEntity(node)
          }}
        >
          {present ? (
            <>
              <Check /> Inspect
            </>
          ) : (
            <>
              <Plus /> Add
            </>
          )}
        </button>
      </div>
    )
  }
  return (
    <div className="stack">
      <form
        className="row search-bar"
        onSubmit={(e) => {
          e.preventDefault()
          if (q.trim().length >= 2) lookup.mutate(q.trim())
        }}
      >
        <input
          type="search"
          aria-label="Search catalog"
          placeholder="Search name, ticker or sector"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            lookup.reset()
          }}
        />
        <select value={type} aria-label="Entity class" onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {Object.entries(typeLabels).map(([t, label]) => (
            <option key={t} value={t}>
              {label}
            </option>
          ))}
        </select>
        <button className="primary" disabled={q.trim().length < 2 || lookup.isPending}>
          <Globe />
          {lookup.isPending ? "Searching…" : "Search SILO"}
        </button>
      </form>
      {lookup.isError && <p className="error">{errorText(lookup.error)}</p>}
      {lookup.data && (
        <div className="note">
          <h3>SILO results {lookup.data.meta.partial ? "· Partial" : ""}</h3>
          <p>New identifiers start with model priors. Unverified exposures stay unlinked.</p>
          {lookup.data.entities.filter((n) => !type || n.type === type).map(row)}
          {!lookup.data.entities.length && <p>No results for this identifier.</p>}
        </div>
      )}
      <h3>Brazilian catalog · {s.sim.nodes.length} active</h3>
      <div>
        {filtered.filter((n) => !type || n.type === type).map(row)}
        {!filtered.some((n) => !type || n.type === type) && <p>No matches in the 44-entity catalog.</p>}
      </div>
    </div>
  )
}

function MiniGraph({ snap, changed, color }: { snap: Snapshot; changed: Edge[]; color: string }) {
  const coords = layout({ nodes: snap.nodes_json, edges: snap.edges_json }, "Clustered Columns")
  const point = (id: string) => ({ x: coords.get(id)!.x * 314 + 7, y: coords.get(id)!.y * 165 + 8 })
  const highlights = new Set(changed.map((e) => e.id))
  return (
    <div className="mini-graph">
      <h3>{snap.label}</h3>
      <p>
        {snap.as_of_date} · {snap.selic_rate}% Selic · {snap.node_count} nodes
        {snap.silo_provenance.partial && " · Partial"}
      </p>
      <svg viewBox="0 0 328 181" aria-label={snap.label + " network"} role="img">
        {snap.edges_json
          .filter((e) => !e.pruned)
          .sort((a, b) => Number(highlights.has(a.id)) - Number(highlights.has(b.id)))
          .map((e) => {
            const from = point(e.source),
              to = point(e.target)
            return (
              <line
                key={e.id}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={highlights.has(e.id) ? color : "#515c61"}
                strokeWidth={highlights.has(e.id) ? 2.3 : 0.8}
              />
            )
          })}
        {snap.nodes_json.map((n) => (
          <circle
            key={n.id}
            cx={point(n.id).x}
            cy={point(n.id).y}
            r={snap.node_count > 30 ? 3 : 5}
            fill={tone(n)}
          >
            <title>
              {n.name} · {n.z.toFixed(2)}
            </title>
          </circle>
        ))}
      </svg>
    </div>
  )
}
function Compare({ a, b }: { a: Snapshot; b: Snapshot }) {
  const { data: diff, isError } = useQuery({
    queryKey: ["diff", a.id, b.id],
    queryFn: () => api<Diff>("snapshots/diff?a=" + a.id + "&b=" + b.id),
  })
  if (!diff) return <p>{isError ? "Could not compare snapshots." : "Comparing graphs…"}</p>
  const names = new Map([...a.nodes_json, ...b.nodes_json].map((n) => [n.id, shortName(n)]))
  const deltas = Object.entries(diff.delta_z).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
  const ranks = [...diff.added_nodes, ...diff.removed_nodes].some((id) => id.startsWith("rank:"))
  const partial = a.silo_provenance.partial || b.silo_provenance.partial
  const changes = [...diff.removed_edges, ...diff.added_edges, ...diff.ignited]
  const pruned = b.edges_json.filter((edge) => edge.pruned)
  const totals = (links: number, nodes: number) =>
    links + (links === 1 ? " link" : " links") + " · " + nodes + (nodes === 1 ? " node" : " nodes")
  return (
    <div className="note stack">
      <div className="compare-grid">
        <MiniGraph snap={a} changed={diff.removed_edges} color="#ff8c82" />
        <MiniGraph snap={b} changed={[...diff.added_edges, ...diff.ignited]} color="#8ad9bd" />
      </div>
      <p>
        <b className="red">Only in first</b> ·{" "}
        {totals(diff.removed_edges.length, diff.removed_nodes.length)}
        <br />
        <b className="mint">Only in second</b> ·{" "}
        {totals(diff.added_edges.length, diff.added_nodes.length)}
        <br />
        New fire sales · {diff.ignited.length}
      </p>
      {(partial || ranks) && (
        <p className="comparison-note">
          {partial && "Partial coverage can explain missing links. "}
          {ranks &&
            "Anonymous debtor ranks are specific to each period. They cannot show whether a borrower joined or left."}
        </p>
      )}
      {changes.length > 0 && (
        <details open={changes.length <= 3}>
          <summary>Link changes · {changes.length}</summary>
          {changes.map((e, i) => {
            const removed = diff.removed_edges.includes(e)
            const cut =
              removed &&
              pruned.some((n) => n.source === e.source && n.target === e.target && n.type === e.type)
            return (
              <p key={i}>
                <b className={removed ? "red" : "mint"}>
                  {cut
                    ? "Pruned"
                    : removed
                      ? "First only"
                      : diff.ignited.includes(e)
                        ? "Fire sale"
                        : "Second only"}
                </b>{" "}
                {relationNames[e.type]} · {names.get(e.source)} → {names.get(e.target)}
              </p>
            )
          })}
        </details>
      )}
      <details>
        <summary>
          Stress change Δz · {deltas.length} common {deltas.length === 1 ? "entity" : "entities"}
        </summary>
        {deltas.map(([id, delta]) => (
          <div key={id} className="delta row">
            <span>{names.get(id)}</span>
            <code className={delta > 0 ? "red" : delta < 0 ? "mint" : ""}>
              {delta > 0 ? "+" : ""}
              {delta.toFixed(3)}
            </code>
          </div>
        ))}
      </details>
    </div>
  )
}

function Snapshots() {
  const { open, useGraph, snapshotId } = useSim()
  const client = useQueryClient()
  const { data: items = [], error, isLoading } = useQuery(snapshotsQuery)
  const health = useQuery(healthQuery)
  const [pair, setPair] = useState<string[]>([])
  const [deleting, setDeleting] = useState("")
  const remove = useMutation({
    mutationFn: (id: string) => api("snapshots/" + id, { method: "DELETE" }),
    onSuccess: (_, id) => {
      if (snapshotId === id) useSim.setState({ snapshotId: null })
      setDeleting("")
      setPair(pair.filter((p) => p !== id))
      client.invalidateQueries({ queryKey: ["snapshots"] })
      client.invalidateQueries({ queryKey: ["scenarios"] })
    },
  })
  const [a, b] = pair.map((id) => items.find((s) => s.id === id))
  return (
    <div className="stack">
      <div className="snapshot-actions">
        <p>Select two snapshots in the order you want to compare them.</p>
        <button onClick={() => open("save")}>
          <Save />
          Save current
        </button>
      </div>
      {a && b && <Compare a={a} b={b} />}
      {error && <p className="error">{errorText(error)}</p>}
      {remove.isError && <p className="error">{errorText(remove.error)}</p>}
      {!items.length && !error && (
        <p className="note">
          {isLoading ? "Loading…" : "No saved snapshots. Save the current graph to revisit it here."}
        </p>
      )}
      <div>
        {items.map((s) => (
          <div className="saved-row" key={s.id}>
            <input
              type="checkbox"
              aria-label={"Compare " + s.label}
              checked={pair.includes(s.id)}
              onChange={() =>
                setPair(
                  pair.includes(s.id) ? pair.filter((id) => id !== s.id) : [...pair.slice(-1), s.id],
                )
              }
            />
            <div>
              <h3>{s.label}</h3>
              <p>
                {s.as_of_date} · {s.selic_rate}% Selic · {s.node_count} nodes · {s.edge_count} edges
              </p>
              <p>
                {s.source === "catalog" ? "Catalog" : "SILO v2 + model"}{" "}
                {s.silo_provenance.partial ? "· Partial" : ""} · Step{" "}
                {s.silo_provenance.replay?.step ?? 0}
              </p>
              {health.data?.pyg_export && (
                <a
                  className="pyg-link"
                  download
                  href={"/api/snapshots/" + s.id + "/export/pyg"}
                  aria-label={"Download PyG for " + s.label}
                >
                  Download PyG (.pt)
                </a>
              )}
              {s.silo_provenance.feeds && (
                <details>
                  <summary>Provenance</summary>
                  {Object.entries(s.silo_provenance.feeds).map(([key, feed]) => (
                    <p key={key}>
                      {key} · {feed.status} · {feed.accepted} rows
                    </p>
                  ))}
                </details>
              )}
            </div>
            {deleting === s.id ? (
              <>
                <button onClick={() => setDeleting("")}>Cancel</button>
                <button
                  className="danger"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(s.id)}
                >
                  Delete
                </button>
              </>
            ) : (
              <>
                <button onClick={() => replaceRun(s.label, () => useGraph(s))}>
                  <FolderOpen />
                  Load
                </button>
                <button
                  className="ghost icon"
                  aria-label={"Delete " + s.label}
                  onClick={() => setDeleting(s.id)}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function UniverseSnapshotModal() {
  const { modal, open } = useSim()
  if (modal === "save") return <SaveSnapshot />
  return (
    <Dialog title="Universe & snapshots">
      <div className="tabs">
        <button aria-pressed={modal === "entities"} onClick={() => open("entities")}>
          Entities
        </button>
        <button aria-pressed={modal === "snapshots"} onClick={() => open("snapshots")}>
          Saved snapshots <ArrowRight />
        </button>
      </div>
      {modal === "entities" ? <Entities /> : <Snapshots />}
    </Dialog>
  )
}
