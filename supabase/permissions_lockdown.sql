-- Tokyo Sisters 舊資料表鎖定（permissions_lockdown.sql）
-- ============================================================
-- ⚠️ 最後才執行：等 permissions.sql 跑完、新版前端部署完成，
--    並確認登入 / 行程 / 成員權限都正常之後，再執行本檔。
--
-- 執行後舊的 trip_workspace 只有管理員能讀寫：
--   - 其他登入者再也讀不到整包舊資料（權限控管才算真正生效）。
--   - 新版前端的 legacy fallback 對一般成員會失效（這是預期的；
--     管理員仍可讀，方便日後查舊資料）。
--   - 舊版前端對一般成員會直接壞掉，所以務必先部署新版。
--
-- 本檔可重複執行。trip_workspace 不刪除，保留作備份；
-- 確認新系統穩定一段時間後，可自行在 SQL Editor drop 掉。
-- ============================================================

alter table public.trip_workspace enable row level security;

-- 移除 schema_additive.sql 建立的寬鬆 policy（所有登入者可讀寫）
drop policy if exists "Authenticated users can read Tokyo Sisters workspace" on public.trip_workspace;
drop policy if exists "Authenticated users can insert Tokyo Sisters workspace" on public.trip_workspace;
drop policy if exists "Authenticated users can update Tokyo Sisters workspace" on public.trip_workspace;

-- 管理員專屬 policy（is_admin() 由 permissions.sql 建立）
drop policy if exists "trip_workspace admin only select" on public.trip_workspace;
create policy "trip_workspace admin only select"
  on public.trip_workspace for select to authenticated
  using (public.is_admin());

drop policy if exists "trip_workspace admin only insert" on public.trip_workspace;
create policy "trip_workspace admin only insert"
  on public.trip_workspace for insert to authenticated
  with check (public.is_admin());

drop policy if exists "trip_workspace admin only update" on public.trip_workspace;
create policy "trip_workspace admin only update"
  on public.trip_workspace for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "trip_workspace admin only delete" on public.trip_workspace;
create policy "trip_workspace admin only delete"
  on public.trip_workspace for delete to authenticated
  using (public.is_admin());

revoke all on public.trip_workspace from anon;
grant select, insert, update, delete on public.trip_workspace to authenticated;
