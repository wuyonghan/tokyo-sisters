-- Tokyo Sisters starter schema.
-- This is an ADDITIVE setup for a new table only. It does not drop or overwrite
-- existing tables. Review against your existing Supabase schema before running.
create table if not exists public.trip_workspace (
  id text primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.trip_workspace enable row level security;

-- Authenticated users can read/write the shared trip workspace.
-- For a private deployment, replace this broad policy with an explicit allowlist
-- of the three travellers' auth user UUIDs.
drop policy if exists "Authenticated users can read Tokyo Sisters workspace" on public.trip_workspace;
create policy "Authenticated users can read Tokyo Sisters workspace"
  on public.trip_workspace for select to authenticated using (true);

drop policy if exists "Authenticated users can insert Tokyo Sisters workspace" on public.trip_workspace;
create policy "Authenticated users can insert Tokyo Sisters workspace"
  on public.trip_workspace for insert to authenticated with check (true);

drop policy if exists "Authenticated users can update Tokyo Sisters workspace" on public.trip_workspace;
create policy "Authenticated users can update Tokyo Sisters workspace"
  on public.trip_workspace for update to authenticated using (true) with check (true);

grant select, insert, update on public.trip_workspace to authenticated;