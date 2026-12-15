import { test } from "node:test"
import assert from "node:assert/strict"
import { possible, pair, observed, infer, openCase, simulate, sensitivity } from "./model.js"

test("enumerate all simple degree-two graphs on eight labeled funds", () => {
  assert.equal(possible.length, 2520 + 672 + 315)
  assert.equal(new Set(possible.map((g) => g.join("-"))).size, 3507)
  for (const graph of possible) {
    assert.equal(new Set(graph).size, 8)
    const degrees = Array(8).fill(0)
    for (const code of graph) {
      const [a, b] = pair(code)
      assert.ok(a < b)
      degrees[a]++
      degrees[b]++
    }
    assert.deepEqual(degrees, Array(8).fill(2))
  }
})
test("blind forecast, missing feeds and held-out outcome", () => {
  const input = observed()
  assert.equal(input.length, 8)
  assert.ok(input.every((row) => row[1] === null))
  const result = infer(input)
  assert.equal(result.count, 14)
  assert.deepEqual(result.shared.map(pair), [
    [0, 1],
    [1, 4],
  ])
  assert.equal(result.date, 14)
  assert.equal(result.votes[1], 14)
  const split = infer(observed(7))
  assert.deepEqual([split.count, split.votes[1], split.votes[7]], [28, 14, 14])
  const sparse = infer(observed(2))
  assert.equal(sparse.count, 136)
  assert.equal(sparse.calls.filter((c) => !c.at).length, 108)
  const truth = openCase()
  assert.deepEqual(
    input,
    truth.rows.slice(0, 8).map((row) => row.map((x, i) => (i === 1 ? null : Math.round(x)))),
  )
  assert.equal(truth.at, 14)
  assert.deepEqual(truth.first, [0, 1, 4])
  assert.equal(Math.round(truth.rows[13][1]), 86)
  assert.equal(Math.round(simulate(truth.edges, 14, false)[13][1]), 25)
})
test("timing changes while the two inferred links persist", () => {
  for (const [i, w] of [18, 19, 20, 21, 22].entries()) {
    const r = sensitivity(w)
    assert.equal(r.count, 14)
    assert.ok(r.both)
    assert.deepEqual(r.steps, [[16, 15, 14, 14, 14][i]])
    assert.equal(r.first, w !== 22)
  }
})
