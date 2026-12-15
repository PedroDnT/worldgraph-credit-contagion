begin;

create table if not exists public.graph_snapshots (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(trim(label)) between 1 and 120),
  source text not null check (source in ('silo_v2', 'catalog')),
  as_of_date date not null,
  backtest_year integer not null check (backtest_year between 2022 and 2026),
  selic_rate numeric not null check (selic_rate between 0 and 50),
  node_count integer not null check (node_count between 1 and 250),
  edge_count integer not null check (edge_count between 0 and 1000),
  nodes_json jsonb not null check (jsonb_array_length(nodes_json) = node_count),
  edges_json jsonb not null check (jsonb_array_length(edges_json) = edge_count),
  silo_provenance jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (extract(year from as_of_date) = backtest_year)
);

create table if not exists public.scenarios (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  description text not null default '',
  backtest_year integer not null check (backtest_year between 2022 and 2026),
  initial_selic numeric not null check (initial_selic between 0 and 50),
  parameters_json jsonb not null,
  events_json jsonb not null check (jsonb_typeof(events_json) = 'array'),
  snapshot_id uuid references public.graph_snapshots(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.benchmark_runs (
  id uuid primary key default gen_random_uuid(),
  snapshot_id uuid references public.graph_snapshots(id) on delete set null,
  scenario_id uuid references public.scenarios(id) on delete set null,
  rollout_count integer not null check (rollout_count between 1 and 100),
  horizons int[] not null check (horizons = array[1,3,6,12]),
  gdd_worldgraph jsonb not null,
  gdd_static jsonb not null,
  gdd_hazard jsonb not null,
  p_values jsonb not null,
  backtest_f1 numeric check (backtest_f1 between 0 and 1),
  phantom_recovery_rate numeric not null check (phantom_recovery_rate between 0 and 1),
  created_at timestamptz not null default now()
);

create index if not exists graph_snapshots_date on public.graph_snapshots(as_of_date desc, created_at desc);
create index if not exists scenarios_snapshot on public.scenarios(snapshot_id);
create index if not exists benchmark_runs_snapshot on public.benchmark_runs(snapshot_id);
create index if not exists benchmark_runs_scenario on public.benchmark_runs(scenario_id);
-- Private workspace. Only the server owner or Supabase service role can access these rows.
alter table public.graph_snapshots enable row level security;
alter table public.scenarios enable row level security;
alter table public.benchmark_runs enable row level security;
revoke all on public.graph_snapshots, public.scenarios, public.benchmark_runs from public;
do $$
begin
  if exists (select from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on public.graph_snapshots, public.scenarios, public.benchmark_runs to service_role;
  end if;
end $$;
commit;
