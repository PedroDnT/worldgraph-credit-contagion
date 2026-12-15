import { fan, weight, type Model, type Rollout, type Action, type Simulation } from "@worldgraph/engine"
import { api, type Evaluation, type Observations } from "./client"

export const models: Model[] = ["worldgraph", "static", "hazard"]
type Batch = Record<Model, Rollout[]>

export async function benchmark(
  sim: Simulation,
  events: Action[],
  count: number,
  observations: Observations | null,
  signal: AbortSignal,
) {
  const workers: Worker[] = []
  const partitions = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 1))
  const batch: Batch = { worldgraph: [], static: [], hazard: [] }
  try {
    const results = await Promise.all(
      Array.from(
        { length: partitions },
        (_, i) =>
          new Promise<Batch>((resolve, reject) => {
            const worker = new Worker(new URL("../rollout.worker.ts", import.meta.url), {
              type: "module",
            })
            workers.push(worker)
            signal.addEventListener("abort", () => reject(new Error("Run canceled")), { once: true })
            worker.onerror = () => reject(new Error("The simulation worker stopped"))
            worker.onmessage = (event) => resolve(event.data)
            const offset = Math.floor((i * count) / partitions)
            worker.postMessage({
              sim,
              events,
              offset,
              count: Math.floor(((i + 1) * count) / partitions) - offset,
            })
          }),
      ),
    )
    for (const result of results) for (const key of models) batch[key].push(...result[key])
  } finally {
    workers.forEach((worker) => worker.terminate())
  }
  const ids = new Map(sim.nodes.map((n, i) => [n.id, i]))
  const body = {
    types: sim.nodes.map((n) => n.type),
    seed: sim.seed,
    links: sim.edges.map((e) => ({
      type: e.type,
      source: ids.get(e.source),
      target: ids.get(e.target),
    })),
    initial: { z: sim.nodes.map((n) => n.z), weights: sim.edges.map(weight) },
    observations: observations
      ? {
          source: observations.source,
          reference: observations.reference,
          calibration: observations.calibration,
        }
      : null,
    ...Object.fromEntries(models.map((m) => [m, batch[m].map((r) => r.frames)])),
  }
  const results = await api<Evaluation>("gdd/evaluate", { body, signal })
  const phantom = batch.worldgraph.reduce((a, r) => a + r.phantom, 0) / count
  return { results, fan: fan(batch.worldgraph), phantom }
}
export type Report = Awaited<ReturnType<typeof benchmark>> & {
  context?: {
    step: number
    nodeCount: number
    edgeCount: number
    scenario: string
    asOf: string
    source: string
    seed: number
  }
}
