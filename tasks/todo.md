# Acceptance checklist

## 1. Seeded simulation

- [x] 1a. Workspace and catalog. Check 16/44 counts, IDs and graph closure with Vitest.
- [x] 1b. Transition and metrics after 1a. Test zero masked recoveries, recovery with mask off and dynamic versus static and independent runs.
- [x] 1c. Layouts and rollouts after 1b. Test finite positions, repeatability and quantile ordering. Check engine coverage.

## 2. SILO

- [x] 2a. Inspect operation schemas and probe anonymous freshness, macro and search. Record deviations.
- [x] 2b. Graph builder after 1a and 2a. Test date filtering, protected operations, partial and empty responses, auth isolation, failures and fallback.

## 3. Repository

- [x] 3a. SQL and repository after 1a. Verify schema, links and row-level protection on isolated PostgreSQL.
- [x] 3b. Resource routes after 3a. Round-trip snapshots, compare changes, validate scenarios and benchmarks on both engines.

## 4. Distribution evaluation

- [x] 4a. Descriptors and kernels after 1c. Test relation sensitivity, real-only bandwidth calibration and labeled subtree differences.
- [x] 4b. Evaluation and storage after 4a and 3b. Check 1,000 shuffles, identical and scrambled fixtures, ratios, invalid input and reproducibility.

## 5. Interactive workspace

- [x] 5a. Shell, store and canvas after 1c. Inspect both graph sizes, pan, drag, zoom, selection, controls, and responsive layout in Chromium.
- [x] 5b. Data and scenarios after 5a, 2b and 3b. Exercise live sync, snapshot reload, comparison and schedule import/export.
- [x] 5c. Telemetry, documentation and workers after 5a and 4b. Verify fan charts, drift plots, reference labels and saved runs.
- [x] 5d. Release checks after 5b and 5c. Verify tests, type checks, production build, Compose configuration, CI definition, browser smoke and documentation.

## Follow-up after the first green build

- [x] Protect active experiments, explain unavailable interventions and clarify completed benchmark inputs.
- [x] Refresh color, contrast, visual hierarchy and narrow layouts. Verify real controls on desktop and phone.
- [x] Avoid overlapping graph and exposure labels. Check keyboard controls, model outcomes and interaction speed.
- [x] Export saved graphs as PyG HeteroData and test explicit SILO captures without a schedule.
- [x] Exercise release checks locally and verify the first public build. Run the [branch workflow](https://github.com/PedroDnT/worldgraph-credit-contagion/actions?query=branch%3Acodex%2Fworldgraph-workbench) on every update.
