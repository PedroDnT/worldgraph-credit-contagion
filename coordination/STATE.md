# WorldGraph delivery

## Goal and boundaries

Codex owns implementation and verification on `codex/worldgraph-workbench`. The approved scope includes the five [checkpoints](../tasks/todo.md), the public branch push and GitHub CI verification. Protect main, existing reference material and private environment files. Production credentials and deployments are outside this work. Preserve the stopped, project-local PostgreSQL cluster and the isolated Docker VM for reuse.

## Implementation and local evidence

1. The seeded 16- and 44-entity graphs share a typed catalog. The engine passed 12 tests with full measured coverage.
2. The anonymous SILO preview, save and reload succeeded. The December 2023 sample returned 27 nodes and 38 edges with partial coverage. Macro series requires a series code and date range. The help query in the guide returned HTTP 400.
3. SQLite and PostgreSQL 16 repository tests passed. Both local container configurations were exercised. Hosted Supabase REST has mock transport coverage only.
4. Graph evaluation uses a multiscale exponential radial kernel on histogram W1, a labeled subtree kernel and 1,000 permutations. Observed trajectories require a separate calibration panel. Frozen-reference results are illustrative. The default demonstration exceeded the drift target of 3.
5. Type checks, Vite build, 21 backend tests and seven browser journeys passed locally. A synthetic 200-node drag measured 60 fps in headless Chromium. Recheck on target hardware.

## Current handoff

The design review and the independent browser detector completed. The local review identified experiment resets, mobile controls, dense labels, unavailable bailouts and stale benchmark settings. No design changes were authorized by the critique alone. Next verify CI against the published branch commit. See [the plan](../IMPLEMENTATION_PLAN.md) for the interfaces and follow-on scope.
