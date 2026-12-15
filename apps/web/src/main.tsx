import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import "@fontsource-variable/inter"
import "@fontsource/ibm-plex-mono/500.css"
import "./styles.css"
import App from "./App"

import CrisisReplay from "./components/CrisisReplay"
import { cases, changes, setup } from "./replay"
import { useSim } from "./store/useSimStore"

const params = new URLSearchParams(location.search)
const guided = location.pathname.replace(/\/$/, "") === "/workbench"
const advanced = guided && params.get("advanced") === "1"
if (advanced) {
  const crisis = cases.find((c) => c.id === params.get("case")) ?? cases[0]
  const change = changes.find((c) => c.id === params.get("change"))
  const { initial: start, actions } = setup(crisis, change, params.get("other") ?? undefined)
  useSim.getState().useGraph({
    source: "catalog",
    as_of_date: crisis.year + "-12-31",
    backtest_year: crisis.year,
    nodes_json: start.nodes,
    edges_json: start.edges,
    selic_rate: start.params.selic,
    silo_provenance: {
      replay: {
        step: 0,
        params: start.params,
        seed: start.seed,
        defaultTransitions: 0,
        recoveries: 0,
        events: actions,
      },
    },
  })
  useSim.setState({
    scenarioName: crisis.name + " replay",
    unsaved: false,
    initialEdited: false,
    overlay: false,
  })
}
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 15000, refetchOnWindowFocus: false } },
})
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    {guided && !advanced ? <CrisisReplay /> : <App />}
  </QueryClientProvider>,
)
