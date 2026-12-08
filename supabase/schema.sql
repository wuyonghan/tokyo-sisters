-- Tokyo Sisters shared trip schema.
-- Run this in Supabase SQL Editor after creating the project.

create extension if not exists pgcrypto;

create table if not exists public.trip_members (
  trip_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_name text not null check (member_name in ('吳','翁','盧')),
  created_at timestamptz not null default now(),
  primary key (trip_id, user_id),
  unique (trip_id, member_name)
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  member_name text check (member_name in ('吳','翁','盧')),
  created_at timestamptz not null default now()
);

create table if not exists public.trip_links (
  id uuid primary key default gen_random_uuid(),
  trip_id text not null,
  url text not null,
  note text default '',
  shared_by text not null check (shared_by in ('吳','翁','盧')),
  status text not null default '待整理',
  category text not null default '待分類',
  place_name text,
  address text,
  area text,
  ai_summary text,
  duplicate_key text,
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id text not null,
  title text not null,
  amount_jpy numeric(12,0) not null check (amount_jpy > 0),
  payer text not null check (payer in ('吳','翁','盧')),
  category text not null default '其他',
  shared_by uuid references auth.users(id),
  spent_at timestamptz not null default now()
);

create table if not exists public.trip_memos (
  id uuid primary key default gen_random_uuid(),
  trip_id text not null,
  title text not null,
  body text default '',
  category text default '備忘',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.trip_members enable row level security;
alter table public.profiles enable row level security;
alter table public.trip_links enable row level security;
alter table public.expenses enable row level security;
alter table public.trip_memos enable row level security;

-- Members can read their trip's shared data.
create or replace function public.is_trip_member(target_trip text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.trip_members
    where trip_id = target_trip and user_id = auth.uid()
  );
$$;

create policy "members read own trip membership" on public.trip_members
for select to authenticated using (user_id = auth.uid());

create policy "users read own profile" on public.profiles
for select to authenticated using (id = auth.uid());
create policy "users insert own profile" on public.profiles
for insert to authenticated with check (id = auth.uid());
create policy "users update own profile" on public.profiles
for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "trip members read links" on public.trip_links
for select to authenticated using (public.is_trip_member(trip_id));
create policy "trip members add links" on public.trip_links
for insert to authenticated with check (public.is_trip_member(trip_id));
create policy "trip members update links" on public.trip_links
for update to authenticated using (public.is_trip_member(trip_id)) with check (public.is_trip_member(trip_id));
create policy "trip members delete links" on public.trip_links
for delete to authenticated using (public.is_trip_member(trip_id));

create policy "trip members read expenses" on public.expenses
for select to authenticated using (public.is_trip_member(trip_id));
create policy "trip members add expenses" on public.expenses
for insert to authenticated with check (public.is_trip_member(trip_id));
create policy "trip members update expenses" on public.expenses
for update to authenticated using (public.is_trip_member(trip_id)) with check (public.is_trip_member(trip_id));
create policy "trip members delete expenses" on public.expenses
for delete to authenticated using (public.is_trip_member(trip_id));

create policy "trip members read memos" on public.trip_memos
for select to authenticated using (public.is_trip_member(trip_id));
create policy "trip members add memos" on public.trip_memos
for insert to authenticated with check (public.is_trip_member(trip_id));
create policy "trip members update memos" on public.trip_memos
for update to authenticated using (public.is_trip_member(trip_id)) with check (public.is_trip_member(trip_id));
create policy "trip members delete memos" on public.trip_memos
for delete to authenticated using (public.is_trip_member(trip_id));

-- Bootstrap: after the first user signs up, insert them as member 吳.
-- Add the other two users from their auth.users UUIDs and assign 翁 / 盧.
-- Example:
-- insert into public.trip_members(trip_id,user_id,member_name)
-- values ('tokyo-sisters-2027','UUID-FOR-FIRST-USER','吳');
-- Repeat for 翁 and 盧. Do not expose service_role keys in frontend code.
