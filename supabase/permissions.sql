-- Tokyo Sisters 權限控管（per-trip access control）
-- ============================================================
-- 執行順序：
--   1. 先在 Supabase SQL Editor 執行本檔（permissions.sql）。
--   2. 部署新版前端並確認登入、行程、成員權限都正常。
--   3. 最後才執行 permissions_lockdown.sql，把舊的 trip_workspace
--      鎖成只有管理員能讀寫（在此之前舊版前端還能照常運作）。
--
-- 本檔可重複執行（idempotent）：建表用 if not exists、policy 先 drop
-- 再 create、資料遷移用 on conflict do nothing。
-- 注意：遷移只在第一次執行時把當下的 trip_workspace 內容搬進 trips；
-- 之後若舊版前端又寫了新資料進 trip_workspace，重跑本檔不會覆蓋
-- trips 裡已有的行程（do nothing）。所以請在部署新版前後不要再用
-- 舊版前端改資料。
--
-- 管理員判定：profiles.is_admin = true。本檔最後會把
-- hannahwu0322@gmail.com 的 auth 使用者設為管理員。
-- 之後要換/加管理員，只能在 SQL Editor 手動改（見檔尾範例），
-- 前端 API 無法改 is_admin（trigger 擋住，見 protect_profile_admin）。
-- ============================================================

-- ---------- 1. 資料表 ----------
create table if not exists public.profiles (
  id uuid primary key,
  email text,
  name text not null default '',
  avatar text not null default '',
  is_admin boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 若 profiles 表已存在但欄位不齊（例如舊範本建的），補上缺的欄位
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists name text not null default '';
alter table public.profiles add column if not exists avatar text not null default '';
alter table public.profiles add column if not exists is_admin boolean not null default false;
alter table public.profiles add column if not exists nickname text not null default '';
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

create table if not exists public.trips (
  id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.trips add column if not exists payload jsonb;
alter table public.trips add column if not exists updated_at timestamptz not null default now();

create table if not exists public.trip_access (
  trip_id text not null references public.trips(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (trip_id, user_id)
);

-- ---------- 2. 輔助函式（security definer，避免 RLS 遞迴） ----------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false)
$$;

create or replace function public.has_trip_access(p_trip_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.trip_access ta
    where ta.trip_id = p_trip_id and ta.user_id = auth.uid()
  )
$$;

-- 防止任何人透過前端 API 改 is_admin（包含管理員自己）：
-- auth.uid() 非 null 代表走 PostgREST/前端，一律擋下 is_admin 變更；
-- SQL Editor 執行時 auth.uid() 為 null，仍可手動調整管理員。
-- 順便維護 updated_at。
create or replace function public.protect_profile_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_admin is distinct from old.is_admin and auth.uid() is not null then
    raise exception 'is_admin can only be changed from the SQL editor';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_protect_admin on public.profiles;
create trigger profiles_protect_admin
  before update on public.profiles
  for each row execute function public.protect_profile_admin();

-- trips.updated_at 自動維護
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trips_touch_updated_at on public.trips;
create trigger trips_touch_updated_at
  before update on public.trips
  for each row execute function public.touch_updated_at();

-- ---------- 3. RLS ----------
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_access enable row level security;

-- profiles：登入者可看全部名單（管理員要從名單勾選；成員也要看到
-- 彼此名字/頭貼）。只能新增自己的列且 is_admin 必須為 false；
-- 只能改自己的列（管理員可改任何人，但 trigger 擋 is_admin 變更）。
drop policy if exists "profiles select authenticated" on public.profiles;
create policy "profiles select authenticated"
  on public.profiles for select to authenticated using (true);

drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own"
  on public.profiles for insert to authenticated
  with check (id = auth.uid() and is_admin = false);

drop policy if exists "profiles update own or admin" on public.profiles;
create policy "profiles update own or admin"
  on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- profiles 不開放 delete（刪 auth 使用者時需手動處理，避免誤刪名單）。

-- trips：管理員看全部；成員只看被開放的。新增/刪除只有管理員；
-- 更新（協作編輯內容）管理員或被開放的成員都可以。
drop policy if exists "trips select admin or granted" on public.trips;
create policy "trips select admin or granted"
  on public.trips for select to authenticated
  using (public.is_admin() or public.has_trip_access(id));

drop policy if exists "trips insert admin" on public.trips;
create policy "trips insert admin"
  on public.trips for insert to authenticated
  with check (public.is_admin());

drop policy if exists "trips update admin or granted" on public.trips;
create policy "trips update admin or granted"
  on public.trips for update to authenticated
  using (public.is_admin() or public.has_trip_access(id))
  with check (public.is_admin() or public.has_trip_access(id));

drop policy if exists "trips delete admin" on public.trips;
create policy "trips delete admin"
  on public.trips for delete to authenticated
  using (public.is_admin());

-- trip_access：管理員全權；成員可讀自己的授權列。
drop policy if exists "trip_access select admin or own" on public.trip_access;
create policy "trip_access select admin or own"
  on public.trip_access for select to authenticated
  using (public.is_admin() or user_id = auth.uid());

drop policy if exists "trip_access insert admin" on public.trip_access;
create policy "trip_access insert admin"
  on public.trip_access for insert to authenticated
  with check (public.is_admin());

drop policy if exists "trip_access delete admin" on public.trip_access;
create policy "trip_access delete admin"
  on public.trip_access for delete to authenticated
  using (public.is_admin());

-- trip_access 不開放 update（改授權 = delete + insert）。

revoke all on public.profiles, public.trips, public.trip_access from anon;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.trips to authenticated;
grant select, insert, delete on public.trip_access to authenticated;

-- ---------- 4. 資料遷移（舊 trip_workspace → 新表） ----------
-- 用 DO block 包起來：全新專案若還沒有 trip_workspace 也不會報錯。
do $$
begin
  if to_regclass('public.trip_workspace') is null then
    raise notice 'trip_workspace 不存在，略過遷移';
    return;
  end if;

  -- 行程：payload->'trips' 陣列逐筆搬入；已存在的不覆蓋（重跑安全）
  execute $sql$
    insert into public.trips (id, payload)
    select elem->>'id', elem
    from public.trip_workspace w,
         jsonb_array_elements(coalesce(w.payload->'trips', '[]'::jsonb)) as elem
    where w.id = 'tokyo-sisters'
      and coalesce(elem->>'id', '') <> ''
    on conflict (id) do nothing
  $sql$;

  -- 個人檔案：payload->'profiles' 的 key 是 auth user uuid
  execute $sql$
    insert into public.profiles (id, name, avatar)
    select key::uuid,
           coalesce(value->>'name', ''),
           coalesce(value->>'avatar', '')
    from public.trip_workspace w,
         jsonb_each(coalesce(w.payload->'profiles', '{}'::jsonb))
    where w.id = 'tokyo-sisters'
      and key ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    on conflict (id) do nothing
  $sql$;
end $$;

-- ---------- 5. 管理員與 profile 回填 ----------
-- 把站長帳號設為管理員（auth 使用者必須已存在，也就是她至少登入過一次）
insert into public.profiles (id, email, name, avatar, is_admin)
select u.id,
       u.email,
       coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', ''),
       '',
       true
from auth.users u
where lower(u.email) = lower('hannahwu0322@gmail.com')
on conflict (id) do update
  set is_admin = true,
      email = excluded.email;

-- 回填既有 profile 的 email / 名字（只補空的，不覆蓋使用者自訂的名字/頭貼）
update public.profiles p
set email = coalesce(p.email, u.email),
    name = case when p.name = ''
                then coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')
                else p.name end
from auth.users u
where u.id = p.id
  and (p.email is null or p.name = '');

-- ============================================================
-- 之後手動調整管理員（在 SQL Editor 執行，範例，不要整段取消註解）：
--   update public.profiles set is_admin = true  where email = 'someone@example.com';
--   update public.profiles set is_admin = false where email = 'someone@example.com';
-- 檢查遷移結果：
--   select id, payload->>'title' from public.trips;
--   select email, name, is_admin from public.profiles;
-- ============================================================
