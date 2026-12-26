# WorldGraph Credit Contagion

A local research workbench for exploring how credit stress travels through Brazilian issuers, receivables vehicles, originators and funds. Start with 16 entities, expand to the 44-entity catalog, or enrich a graph with dated SILO v2 observations.

**Interpretation matters.** Catalog exposures, historical scenarios, event labels, drawdown targets and model parameters are illustrative. They are not a verified list of defaults or a fitted forecast. The simulator uses hand-set recurrent transitions. Live previews can be partial, and some feeds lack original publication timestamps.

[Open the EXES demo](https://the-silent-fund.vercel.app/) to trace AgroGalaxy exposure through FIAGRO Araguaia and compare it with the observed quota return.

[Compare Americanas, Light and AgroGalaxy](https://the-silent-fund.vercel.app/?caso=comparar) using [CRA and FIAGRO holdings](research/agrogalaxy/README.md) and the [same frozen model](research/light/README.md). [Explore Americanas in January 2023](https://the-silent-fund.vercel.app/?caso=americanas). The [historical reconstruction](research/americanas/README.md) traces December 2022 portfolios through one layer of fund holdings and compares exposure rankings with observed quota returns. It is a retrospective test conditional on a shock.

[Open the public workbench](https://the-silent-fund.vercel.app/workbench) or [try The Silent Fund](https://the-silent-fund.vercel.app/The-Silent-Fund.html). The public version saves snapshots, scenarios and benchmark reports in this browser only. Clearing site data removes them. SILO previews are anonymous. Benchmark inputs go to the calculation API. Server storage, scheduled capture and optional PyG exports require a private installation.

[Trace exposure through multiple fund holdings](research/discovery/README.md) to find additional links in the three historical crises.

## Crisis simulator

[Choose an event](https://the-silent-fund.vercel.app/workbench) and use the timeline to inspect all 44 catalog entities. The first comparison isolates one modeled default against the same year without that shock. Select one change and open the comparison in a new tab. The new tab compares both runs at the same step with a matched random seed. Advanced tools open the selected setup at step zero.

The linked sources document judicial reorganizations. Using a default at step one is a modeling assumption. The links, magnitudes and subsequent outcomes are illustrative. The twelve steps have no calendar frequency.

## The Silent Fund

**Can a fund fail even if it owns none of the defaulted debt?** Beacon’s entire stress history is hidden. The model searches 3,507 possible networks for the links that explain the readings from the other seven funds.

[Open the standalone HTML file](apps/web/public/The-Silent-Fund.html) and choose **Download raw file** on GitHub. Open the downloaded file in a browser. It runs offline. Choose **Infer the links**, hide Harbor’s feed, then restore it and reveal the outcome.

![The Silent Fund shows the two links shared by all 14 matching networks](apps/web/silent-fund/preview.png)

The [inference code](apps/web/silent-fund/model.js) uses only the first eight steps. The same simulator generates the synthetic case and evaluates candidates. This exercise demonstrates which links can be inferred under fixed assumptions. Real-world forecasting accuracy remains untested.

After installing dependencies, run `pnpm --filter @worldgraph/web silent-fund` to rebuild the file. Run `pnpm test` to verify the model and check that the bundled HTML matches the source. The development server also serves [the demo](http://localhost:5173/The-Silent-Fund.html).

## Run

For a local stack with persistent SQLite and no keys, run the following from the repository root.

```sh
docker compose up --build
```

Open [the workbench](http://localhost:5173), [API documentation](http://localhost:8000/docs) or [storage status](http://localhost:8000/api/health). Ports bind to loopback. The API is a single trusted workspace without application-level authentication. Keep it private.

To use the included PostgreSQL 16 service instead, run the command below. Its local development password is intentionally disposable. The initial migration runs when the volume is created.

```sh
WORLDGRAPH_DATABASE_URL=postgresql+asyncpg://worldgraph:worldgraph_local@postgres:5432/worldgraph_test \
  docker compose --profile postgres up --build
```

### Native development

Use Python 3.11, uv, Node 24 and the pnpm version pinned in package.json. Run the web and API processes in separate terminals at the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

```sh
uv sync --project apps/api --python 3.11 --frozen
cd apps/api
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Native FastAPI reads exported settings, or an explicit uvicorn `--env-file`. See [.env.example](.env.example). Compose uses the `WORLDGRAPH_` prefix so unrelated project credentials aren't picked up by the services. Server settings stay outside the Vite bundle.

| Setting | Behavior |
| --- | --- |
| `DATABASE_URL` | PostgreSQL via asyncpg. Apply [the migration](supabase/migrations/001_initial_schema.sql) first. |
| `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` | Supabase REST with server privileges when no database URL is set. The schema enables RLS with no anonymous access policies. |
| Neither | SQLite in the API working directory or the Compose data volume. Configured remote failures surface as errors. |
| `SILO_API_KEY` | Optional server credential. A per-request `X-Silo-Token` overrides it. Anonymous preview is the default. |

## Try a cascade

1. Choose 2023 and press **Step +1**. Follow a pruned credit line to its counterparties. Press **F** on desktop for a larger graph, then **F** again to bring back the panels.
2. Open **Scenario Studio** to schedule a sector shock, default, bailout, rate move or credit-line cut. Export JSON or save the schedule. Link a snapshot to preserve the starting graph.
3. Expand **SILO v2** to select a cutoff, issuer ticker and FIDC CNPJ. The graph combines the modeled core and eligible returned rows. Preview calls use bounded first pages. Inspect each feed's status before interpreting the result.
4. Save a snapshot and compare it with another under **Universe → Saved snapshots**. Snapshots include active edges, stress states, the random generator state, settings and scheduled events.
5. Open **Benchmark** for 50 or 100 paired paths per model, fan charts, permutation tests and drift ratios. The guide explains shortcuts and equations.

The active universe button preserves the current experiment. Choose **Save & switch** to preserve the current step and schedule before changing networks. If storage fails, the current run stays open. The **R$** view places the largest amounts that fit without covering entity names. Select a node for the full list of counterparties, or point to a link for its endpoints. The on-screen step track covers all 120 steps. Focus a chart and use the left and right arrows to read individual points.

The snapshot comparison matches active links by their source, target and relation. Edge IDs are local to a snapshot. A link marked **Pruned** was explicitly disabled. A link that appears in only one graph can also reflect partial coverage or a different reporting period. Anonymous debtor ranks cannot establish individual borrower turnover.

### Capture and export

To save an observation directly, call the local API. An empty JSON body uses today's date in São Paulo within the supported years. The following example explicitly accepts partial data.

```sh
curl --fail-with-body http://localhost:8000/api/snapshots/capture \
  -H 'Content-Type: application/json' \
  -d '{"as_of":"2023-12-31","allow_partial":true}'
```

The route rejects partial coverage by default with HTTP 409 and always rejects an offline-only catalog with HTTP 503. Each successful request creates one snapshot. No background schedule is enabled.

For the optional [PyTorch Geometric HeteroData](https://pytorch-geometric.readthedocs.io/en/latest/generated/torch_geometric.data.HeteroData.html) download, install the CPU dependencies after the base sync, then start or restart FastAPI. The base API and web app also run without these packages.

```sh
uv pip install --python apps/api/.venv/bin/python --torch-backend=cpu -r apps/api/requirements-pyg.txt
# For a container build, use this instead
WORLDGRAPH_WITH_PYG=true docker compose up --build
```

Under **Universe → Saved snapshots** choose **Download PyG (.pt)**. The route is `GET /api/snapshots/{id}/export/pyg`. It exports separate node stores and directed relation triples with local indices, feature names, identifiers, an amount-availability flag and an active-edge mask. Apply `active_mask` to omit pruned edges before unweighted message passing. Effective `edge_weight` is zero for pruned edges. Historical reference flags are separate from node features. The snapshot source and partial-coverage flag travel with the graph.

Use [PyTorch serialization guidance](https://docs.pytorch.org/docs/stable/notes/serialization.html) for these object files. Load only files you produced and trust. The service never deserializes uploaded PyTorch objects.

### What the comparisons measure

The browser runs seeded Graph-RSSM style transitions in workers. WorldGraph rewrites liquidity and shared-paper edges. Static GWM freezes endogenous rewiring. Independent hazard also disables messages. All three receive the same external actions. A masked default is absorbing. Turning the mask off can produce spontaneous recovery.

FastAPI evaluates k = 1, 3, 6 and 12. Each relation contributes degree, clustering, normalized Laplacian spectrum, distressed connectivity, default assortativity, density, cascade timing, phantom recovery and a labeled subtree kernel. The live degree-drift card is a separate proxy. The benchmark uses an exponential radial kernel over histogram 1-Wasserstein distance, averaged over 0.1, 0.5, 1, 2 and 5 times the reference scale. The empirical discrepancy is the square root of biased MMD². P-values use 1,000 label permutations and the plus-one correction. A k12/k1 ratio below 3 passes the drift check. A zero denominator is undefined.

The default comparison freezes the starting graph and uses fixed widths. It measures departure from the starting state. For empirical comparisons, download the ID template from the drawer and provide independently observed `reference` and `calibration` arrays, a named source and identical node and edge ordering. Each panel holds 2–100 paths with 12 frames per path. A frame has a `z` array and an active `weights` array. Zero indicates removal. Only calibration paths determine median bandwidths. A degenerate median falls back to a fixed 0.1. The caller must establish panel provenance, independence and comparability before interpreting significance.

The statistical implementation draws on [Gretton et al. on two-sample testing](https://www.jmlr.org/papers/v13/gretton12a.html), [Shervashidze et al. on labeled graph kernels](https://www.jmlr.org/papers/v12/shervashidze11a.html) and [O’Bray et al. on evaluating graph generators](https://arxiv.org/abs/2106.01098).

## Verify

```sh
pnpm test
pnpm build
apps/api/.venv/bin/python -m pytest -q apps/api/tests
pnpm exec playwright install chromium --only-shell
pnpm test:e2e
```

The browser tests launch isolated servers with in-memory SQLite. Set `LIVE_SILO=1` for a real anonymous graph round trip. Set `MIN_DRAG_FPS=55` for the optional performance gate on a 60 Hz browser. Set `TEST_DATABASE_URL` to a disposable migrated PostgreSQL database named `worldgraph_test` to repeat the snapshot tests. CI runs the offline suite, automated accessibility checks, PostgreSQL checks, type checking, the production build and a CPU-only PyG round trip.
