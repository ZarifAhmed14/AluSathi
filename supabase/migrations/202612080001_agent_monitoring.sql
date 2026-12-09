-- Admin membership is granted through the Auth admin API, never signup metadata.
create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null,
  status text not null check (status in ('queued','running','needs_approval','completed','failed','stopped')),
  stage text not null check (stage in ('discovery','outreach','conversation','followup')),
  updated_at timestamptz not null default now()
);
create table if not exists public.agent_events (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.agent_runs(id) on delete cascade,
  kind text not null check (kind in ('activity','draft','sent','delivered','received','failed')),
  agent text not null check (agent in ('discovery','outreach','conversation','followup')),
  body text not null check (length(body) between 1 and 4000),
  provider_message_id text check (length(provider_message_id) between 1 and 300),
  created_at timestamptz not null default now(),
  check (kind not in ('sent','delivered','received') or provider_message_id is not null)
);
create index if not exists agent_runs_lot on public.agent_runs(lot_id, updated_at desc);
create index if not exists agent_events_run on public.agent_events(run_id, created_at desc);
create unique index if not exists agent_events_provider_receipt on public.agent_events(run_id, kind, provider_message_id) where provider_message_id is not null;
alter table public.agent_runs enable row level security;
alter table public.agent_events enable row level security;
revoke all on public.agent_runs, public.agent_events from anon, authenticated;
grant select on public.agent_runs, public.agent_events to authenticated;
grant all on public.agent_runs, public.agent_events to service_role;
create policy admin_read_runs on public.agent_runs for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'role') = 'admin');
create policy admin_read_events on public.agent_events for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'role') = 'admin');
