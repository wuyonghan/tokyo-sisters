-- 成員檔案暱稱欄位（在 Supabase SQL Editor 執行一次即可，可重複執行）
-- 未執行前前端會自動退回：暱稱先存使用者裝置本機，網站不 crash，
-- 但其他人看不到暱稱；執行後暱稱才會同步給所有人。
alter table public.profiles add column if not exists nickname text not null default '';
