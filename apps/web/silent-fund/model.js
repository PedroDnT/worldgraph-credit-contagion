import { advance, initialize, DEFAULT, STRESS } from "../../../packages/worldgraph-engine/src/engine.ts"

const funds = ["Atlas", "Beacon", "Cove", "Delta", "Echo", "Fjord", "Grove", "Harbor"]
const borrower = "Luma"
const target = 1,
  cutoff = 8,
  horizon = 24,
  tolerance = 2
const companies = [borrower, ...funds]
const accounts = companies.map((name, i) => ({
  id: name,
  name,
  type: i ? "fund" : "issuer",
  sector: "Fictional",
  core: true,
  amount: null,
  baseLiq: 1,
  baseLev: 1,
  baseCov: 1,
  exposureWeight: 1,
  baseZ: 0.2,
  h: 0.2,
  z: 0.2,
  ever: false,
}))
const settings = {
  selic: 10,
  baseline: 10,
  leverage: 1,
  liquidity: 1,
  noise: 0,
  absorbing: true,
  dynamic: true,
}
const actions = [{ step: 1, type: "default_node", target: borrower, value: 1 }]
function position(from, to, weight, relation) {
  return {
    source: from,
    target: to,
    id: from + "-" + to,
    type: relation,
    weight,
    amount: null,
    pruned: false,
    firesale: false,
  }
}
const direct = [0, 4].map((i) => position(borrower, funds[i], 0.3, "holds_debt"))
const pairCode = (a, b) => (a < b ? a * 8 + b : b * 8 + a)
const pair = (code) => [Math.floor(code / 8), code % 8]
const pairs = new Map()
for (let i = 0; i < 8; i++)
  for (let j = i + 1; j < 8; j++) {
    pairs.set(pairCode(i, j), position(funds[i], funds[j], 0.2, "co_holds_illiquid"))
  }

// Every labelled, simple graph with two neighbors per fund. Disconnected graphs are allowed.
function enumerate() {
  const graphs = [],
    degrees = Array(8).fill(2),
    edges = []
  function visit(i, j) {
    if (i === 8) {
      graphs.push(edges.slice())
      return
    }
    if (degrees[i] === 0) {
      visit(i + 1, i + 2)
      return
    }
    if (8 - j < degrees[i]) return
    for (let k = j; k < 8; k++) {
      if (degrees[k] === 0) continue
      --degrees[i]
      --degrees[k]
      edges.push(pairCode(i, k))
      visit(i, k + 1)
      ++degrees[i]
      ++degrees[k]
      edges.pop()
    }
  }
  visit(0, 1)
  return graphs
}

function simulate(edges, stop = horizon, dynamic = true, overlap = 0.2) {
  let state = initialize(
    {
      nodes: accounts,
      edges: [
        ...direct,
        ...edges.map((code) =>
          overlap === 0.2 ? pairs.get(code) : { ...pairs.get(code), weight: overlap },
        ),
      ],
    },
    settings,
  )
  const rows = []
  for (let step = 1; step <= stop; step++) {
    state = advance(state, actions, dynamic ? "worldgraph" : "static")
    rows.push(state.nodes.slice(1).map((n) => n.z * 100))
  }
  return rows
}

// Input available to the analyst. Columns follow the fund names above.
// Only the first eight model steps. No observed Beacon scores at any step.
const tape = [
  [30, null, 20, 20, 30, 20, 20, 20],
  [41, null, 20, 20, 41, 20, 20, 20],
  [49, null, 20, 20, 49, 20, 20, 20],
  [55, null, 20, 20, 55, 20, 20, 20],
  [59, null, 20, 20, 59, 20, 20, 20],
  [62, null, 20, 20, 62, 20, 20, 20],
  [63, null, 20, 25, 63, 20, 20, 25],
  [64, null, 20, 30, 64, 20, 20, 30],
]
function observed(muted = null) {
  return tape.map((row) => row.map((v, i) => (i === muted ? null : v)))
}
function outcome(rows) {
  const t = rows.findIndex((row) => row.some((s) => s >= 100 * DEFAULT))
  return {
    at: t === -1 ? null : t + 1,
    first: t === -1 ? [] : rows[t].flatMap((s, i) => (s >= 100 * DEFAULT ? [i] : [])),
  }
}
function fits(predicted, data) {
  return data.every((row, t) =>
    row.every((s, i) => s === null || Math.abs(predicted[t][i] - s) <= tolerance),
  )
}

const possible = enumerate()
let prefixes
function infer(data, overlap = 0.2) {
  // The forecast sees the observed tape, a degree constraint and a fixed simulator only.
  prefixes ??= possible.map((graph) => simulate(graph, cutoff))
  const graphs = possible.filter((g, i) =>
    fits(overlap === 0.2 ? prefixes[i] : simulate(g, cutoff, true, overlap), data),
  )
  if (!graphs.length) throw new Error("No graph fits these readings.")
  const shared = graphs[0].filter((code) => graphs.every((g) => g.includes(code)))
  const calls = graphs.map((graph) => {
    const rows = simulate(graph, horizon, true, overlap)
    return { ...outcome(rows), targetStep: rows.findIndex((row) => row[target] >= 100 * DEFAULT) + 1 }
  })
  const votes = funds.map((_, i) => calls.filter((r) => r.first.includes(i)).length)
  const date = calls.every((r) => r.at === calls[0].at) ? calls[0].at : null
  return { count: graphs.length, shared, votes, date, calls, graphs }
}

// Only the outcome screen opens this synthetic case file. The inference function does not see it.
function openCase() {
  const holdings = [
    [0, 1],
    [1, 4],
    [4, 3],
    [3, 2],
    [2, 5],
    [5, 6],
    [6, 7],
    [7, 0],
  ]
  const edges = holdings.map(([a, b]) => pairCode(a, b))
  const rows = simulate(edges)
  return { rows, edges, ...outcome(rows) }
}

function sensitivity(percent) {
  const group = infer(observed(), percent / 100)
  const steps = [...new Set(group.calls.map((c) => c.targetStep))]
  const common = group.shared.filter((code) => pair(code).includes(target))
  return {
    percent,
    count: group.count,
    both: common.includes(pairCode(0, target)) && common.includes(pairCode(4, target)),
    first: group.votes[target] === group.count,
    steps,
  }
}

export {
  DEFAULT,
  STRESS,
  funds,
  target,
  cutoff,
  horizon,
  pairCode,
  pair,
  pairs,
  possible,
  tape,
  observed,
  simulate,
  infer,
  openCase,
  sensitivity,
}
