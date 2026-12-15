import { rolloutBatch, type Simulation, type Action } from "@worldgraph/engine"

self.onmessage = ({
  data,
}: {
  data: { sim: Simulation; events: Action[]; offset: number; count: number }
}) => {
  self.postMessage(rolloutBatch(data.sim, data.events, data.offset, data.count))
}
