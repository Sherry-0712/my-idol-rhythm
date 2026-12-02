-- MY IDOL RHYTHM — 抽卡亂數修正（2026-12）
-- Supabase 把 pgcrypto 裝在 extensions schema，抽卡函式找不到 gen_random_bytes。
-- 改用 Postgres 內建的 gen_random_uuid()（同樣是強亂數）。可重複執行。
create or replace function public.secure_random() returns double precision language sql volatile set search_path = public as $$
  select (('x' || encode(substring(uuid_send(gen_random_uuid()) from 1 for 6), 'hex'))::bit(48)::bigint)::double precision / 281474976710656.0
$$;
revoke all on function public.secure_random() from public, anon;

-- 檢查：應該顯示 0～1 之間的小數
select public.secure_random() as test_random;
