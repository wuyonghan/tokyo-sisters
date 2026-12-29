-- 朋趣即時同步：把 trips 加入 Supabase Realtime publication（可重複執行）
-- 在 Supabase Dashboard → SQL Editor 貼上執行一次即可。
-- RLS 仍生效：成員只會收到自己被開放的行程變更通知。
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'trips'
  ) then
    alter publication supabase_realtime add table public.trips;
  end if;
end $$;
