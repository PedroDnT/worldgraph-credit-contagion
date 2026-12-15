import { advance, weight } from "./engine"
import { metrics } from "./metrics"
import type { Simulation, Action, Model } from "./types"

export const horizons = [1, 3, 6, 12] as const
export interface Frame {
  z: number[]
  weights: number[]
}
export interface Rollout {
  frames: Frame[]
  drawdown: number[]
  phantom: number
}

export function sample(start: Simulation, events: Action[], model: Model, seed: number): Rollout {
  let s = { ...start, seed }
  const frames: Frame[] = []
  const drawdown: number[] = []
  for (let k = 1; k <= 12; k++) {
    s = advance(s, events, model)
    frames.push({ z: s.nodes.map((n) => +n.z.toFixed(5)), weights: s.edges.map((e) => weight(e)) })
    drawdown.push(metrics(s).drawdown)
  }
  return { frames, drawdown, phantom: metrics(s).phantom }
}

export function rolloutBatch(start: Simulation, events: Action[], offset: number, count: number) {
  const models: Record<Model, Rollout[]> = { worldgraph: [], static: [], hazard: [] }
  for (let i = offset; i < offset + count; i++) {
    const seed = (start.seed + Math.imul(i + 1, 0x85ebca6b)) >>> 0
    for (const model of ["worldgraph", "static", "hazard"] as const)
      models[model].push(sample(start, events, model, seed))
  }
  return models
}

export function fan(runs: Rollout[]) {
  return runs[0].drawdown.map((_, index) => {
    const values = runs.map((run) => run.drawdown[index]).sort((a, b) => a - b)
    function q(p: number) {
      const position = p * (values.length - 1)
      const i = Math.floor(position)
      return values[i] + (values[Math.ceil(position)] - values[i]) * (position - i)
    }
    return { step: index + 1, p10: q(0.1), p50: q(0.5), p90: q(0.9) }
  })
}
