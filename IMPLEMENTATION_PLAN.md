# WorldGraph Credit Contagion

## Main plan

Deliver one local-first workbench using the layout, database columns, and stack in the supplied build guide. The acceptance path is an interactive 16-node cascade, expansion to the reference 44, an anonymous SILO sync with explicit coverage, and a reproducible save, reload, scenario, and distribution comparison.

1. **Engine.** Extract the catalog, relations and scenario years from the supplied WorldGraph HTML. Share versioned data with Python. Keep the TypeScript simulation independent of UI state. Use seeded transitions, simultaneous per-relation messages, threshold masks, explicit interventions, topology changes, deterministic layouts and reusable rollout traces.
2. **Data.** A single FastAPI service proxies only allowlisted SILO v2 operations. Normalize partial and failed responses, isolate caches by caller, and retain the exact observation window, dates, coverage and row counts. Use anonymous reads for verification. Never substitute an invented holding or a future observation for missing evidence.
3. **Storage.** Use one repository contract for async SQLAlchemy (Postgres or local SQLite) and Supabase REST. Keep the guide's three tables, JSON payloads, nullable links, server timestamps, checks, indexes and RLS. The local app uses SQLite without credentials. An explicitly configured failing remote fails visibly. Test disposable PostgreSQL 16 and SQLite independently.
4. **Evaluation.** Run the three models against matched seeds in workers. Send compact trajectories to FastAPI for relation-stratified descriptor, kernel, permutation and drift tests. Calibrate bandwidths on reference samples alone. Require explicit observed trajectories for empirical interpretation. Keep illustrative catalog comparisons visibly separate and preserve their provenance in saved results.
5. **Workspace.** A Vite React app binds the engine through Zustand, with TanStack Query managing persisted data. Use canvas refs for bounded zoom, pan, hover, drag and packets, with native dialogs, controls and accessible chart labels. Validate production build, test suites, local servers, real SILO preview and browser interactions.

## Boundaries and contracts

| Directory | Contract |
| --- | --- |
| packages/worldgraph-engine | Public typed graph, year presets, actions, transition, metrics, layout and sampling functions. Edges point along loss transmission. |
| apps/web | Same-origin /api calls via Vite on 5173, private token only in the connector during use. |
| apps/api | FastAPI on 8000. GET /api/health, /api/silo/graph, /api/silo/search/any and allowlisted upstream operations. POST /api/gdd/evaluate. Interactive schemas at /docs. |
| apps/api/app/db | List, create, read, update and delete through /api/snapshots, /api/scenarios, /api/benchmarks. GET /api/snapshots/diff?a=...&b=... compares graph structure and per-node stress. |
| supabase/migrations | 001_initial_schema.sql defines graph_snapshots (source, date, year, Selic, counts, graph and provenance), scenarios (parameters, events and optional snapshot), benchmark_runs (horizons, model scores, significance, diagnostics and optional links). |

The supplied HTML is docs/reference/credit_contagion_worldgraph_simulatorf.html. Its years include illustrative stress events and NAV targets, so the screen must distinguish reference labels from observed judicial recoveries. Verify operation-level schemas under the local SILO-BZ copy. Do not modify either reference repository, use the pre-existing .env, publish a deployment, or change main. The guide's later PyG and daily capture extensions are outside this first release. Include snapshot comparison now.

## Verification and decisions

See [tasks](tasks/todo.md) and [current state](coordination/STATE.md). All five checkpoints must have concrete evidence or an explicit blocker. The current Docker context has no running daemon. Test migration and repository with a private local PostgreSQL 16 cluster if Compose cannot start. Never depend on a mixed production environment for tests. Test the graph frame budget in a real browser and report the hardware-dependent result separately from correctness.

## Follow-up after the first passing CI run

The existing snapshot comparison covers historical differences. Add an optional CPU-only PyTorch Geometric export to the API with a typed, versioned feature inventory. Keep the default installation light. Add explicit point-in-time SILO capture, preserving coverage and refusing to archive an offline catalog as live history. No scheduler or hosted API is enabled. Apply the approved interaction fixes and simplify the dark interface. Test both the new functionality and the original end-to-end paths.
