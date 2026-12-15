import type { Snapshot, Diff, RecordMeta } from "./client"

function compare(a: Snapshot, b: Snapshot): Diff {
  const active = (s: Snapshot) =>
    new Map(
      s.edges_json
        .filter((e) => !e.pruned)
        .map((e) => [JSON.stringify([e.source, e.target, e.type]), e]),
    )
  const left = active(a),
    right = active(b)
  const nodes = (s: Snapshot) => new Map(s.nodes_json.map((n) => [n.id, n.z]))
  const before = nodes(a),
    after = nodes(b)
  const prev = [...before.keys()].sort(),
    next = [...after.keys()].sort()
  return {
    added_nodes: next.filter((id) => !before.has(id)),
    removed_nodes: prev.filter((id) => !after.has(id)),
    delta_z: Object.fromEntries(
      next
        .filter((id) => before.has(id))
        .map((id) => [id, Number((after.get(id)! - before.get(id)!).toFixed(6))]),
    ),
    removed_edges: [...left].filter(([k]) => !right.has(k)).map(([, e]) => e),
    added_edges: [...right].filter(([k]) => !left.has(k)).map(([, e]) => e),
    ignited: [...right]
      .filter(([k, e]) => left.has(k) && !left.get(k)!.firesale && e.firesale)
      .map(([, e]) => e),
  }
}

export function browserRecords(path: string, method: string, body?: unknown) {
  const url = new URL(path, location.origin)
  const [, collection, id] = url.pathname.split("/")
  const prefix = "worldgraph:v1:" + collection + ":"
  const read = (key: string) => {
    const raw = localStorage.getItem(prefix + key)
    if (!raw) throw Error("Record unavailable in this browser")
    return JSON.parse(raw)
  }
  if (collection === "snapshots" && id === "diff") {
    return compare(read(url.searchParams.get("a")!), read(url.searchParams.get("b")!))
  }
  if (method === "GET") {
    if (id) return read(id)
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .map((k) => read(k.slice(prefix.length)) as RecordMeta)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 100)
  }
  if (method === "DELETE" && id) return localStorage.removeItem(prefix + id)
  const key = id || crypto.randomUUID()
  const record = {
    ...(body as object),
    id: key,
    created_at: id ? read(id).created_at : new Date().toISOString(),
  }
  if (collection === "snapshots") {
    const s = body as Snapshot
    Object.assign(record, { node_count: s.nodes_json.length, edge_count: s.edges_json.length })
  }
  try {
    localStorage.setItem(prefix + key, JSON.stringify(record))
  } catch {
    throw Error("Cannot save in this browser. Check available space and site permissions.")
  }
  return record
}
