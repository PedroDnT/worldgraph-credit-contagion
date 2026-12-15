# WorldGraph Credit Contagion

A local research workbench for exploring how credit stress travels through Brazilian issuers, receivables vehicles, originators and funds. Start with 16 entities, expand to the 44-entity catalog, or enrich a graph with dated SILO v2 observations.

**Interpretation matters.** Catalog exposures, historical scenarios, event labels, drawdown targets and model parameters are illustrative. They are not a verified list of defaults or a fitted forecast. The simulator uses hand-set recurrent transitions. Live previews can be partial, and some feeds lack original publication timestamps.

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

1. Choose 2023 and press **Step +1**. Inspect a pruned liquidity line and follow its counterparties.
2. Open **Scenario Studio** to schedule a sector shock, default, bailout, rate move or credit-line cut. Export JSON or save the schedule. Link a snapshot to preserve the starting graph.
3. Expand **SILO v2** to select a cutoff, issuer ticker and FIDC CNPJ. The graph combines the modeled core and eligible returned rows. Preview calls use bounded first pages. Inspect each feed's status before interpreting the result.
4. Save a snapshot and compare it with another under **Universe → Saved snapshots**. Snapshots include active edges, stress states, the random generator state, settings and scheduled events.
5. Open **Benchmark** for 50 or 100 paired paths per model, fan charts, permutation tests and drift ratios. The guide explains shortcuts and equations.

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

The browser tests launch isolated servers with in-memory SQLite. Set `LIVE_SILO=1` for a real anonymous graph round trip. Set `MIN_DRAG_FPS=55` for the optional performance gate on a 60 Hz browser. Set `TEST_DATABASE_URL` to a disposable migrated PostgreSQL database named `worldgraph_test` to repeat the snapshot tests. CI runs the offline suite, PostgreSQL checks, type checking and production build.
