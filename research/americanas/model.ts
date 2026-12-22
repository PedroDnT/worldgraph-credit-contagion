import { replay, cases, changes } from "../../apps/web/src/replay"
import {
  advance,
  initialize,
  parameters,
  universe,
  catalog,
} from "../../packages/worldgraph-engine/src/index"
import fs from "node:fs"
const p = JSON.parse(fs.readFileSync(0, "utf8"))
const ids = Object.keys(p)
  .filter((k) => p[k][2] + p[k][3] > 0)
  .sort()
const ticker = process.argv[1] ?? "amer3"
const issuer = universe(2023, [ticker], false).nodes[0]
const nodes = [
  issuer,
  ...ids.map((id) => ({
    id,
    name: p[id][0],
    type: "fund",
    baseZ: 0.18,
    h: 0.18,
    z: 0.18,
    ever: false,
    baseLev: 2.5,
    baseLiq: 1,
    baseCov: 20,
    core: false,
    sector: "SILO",
    exposureWeight: 1,
    amount: p[id][1] / 1e6,
  })),
]
const edges = []
function link(source, target, weight) {
  edges.push({
    id: String(edges.length),
    source,
    target,
    type: "holds_debt",
    weight,
    pruned: false,
    firesale: false,
    amount: (weight * p[target][1]) / 1e6,
  })
}
for (const k of ids) {
  if (p[k][2]) link(ticker, k, p[k][2])
  for (const [target, v] of p[k][7]) link(target, k, v / p[k][1])
}
let a = initialize({ nodes, edges }, parameters(2023), 42),
  b = a
const output = Object.fromEntries(ids.map((id) => [id, []]))
for (let i = 1; i <= 12; i++) {
  a = advance(a, [{ step: 1, type: "default_node", target: ticker, value: 0 }])
  b = advance(b)
  if ([1, 3, 6, 12].includes(i))
    a.nodes.slice(1).forEach((n, j) => output[n.id].push([n.z, b.nodes[j + 1].z]))
}
const paths = [replay(cases[0]), replay(cases[0], null), replay(cases[0], changes[0])]
const g = universe(
  2023,
  catalog.map((n) => n.id),
  false,
)
g.edges = g.edges.filter((e) => e.id !== "r28")
let s = initialize(g, parameters(2023))
const noOverlap = [s]
for (let i = 1; i <= 12; i++)
  noOverlap.push((s = advance(s, [{ type: "default_node", target: "amer3", step: 1, value: 0 }])))
paths.push(noOverlap)

console.log(
  JSON.stringify({
    output,
    bank: paths.map((p) => p.map((s) => s.nodes.find((n) => n.id === "btg_corp").z)),
  }),
)
