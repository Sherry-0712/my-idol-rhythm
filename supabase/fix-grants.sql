-- MY IDOL RHYTHM — 權限修正（2026-12）
-- 2026-05-30 之後建立的 Supabase 專案，不再自動開放資料表給前端存取，
-- 所以會出現「permission denied (42501)」。在 SQL Editor 執行本檔一次即可。
-- 可重複執行；RLS 規則不變，玩家仍然只能讀寫自己的資料。

grant usage on schema public to anon, authenticated;
grant select on public.characters, public.card_definitions, public.achievements to anon, authenticated;
grant select on public.player_profiles, public.player_inventory, public.gacha_records,
                public.player_currency_transactions, public.player_achievements to authenticated;
grant select, insert, update, delete on public.player_docs, public.card_designs, public.card_customizations,
                public.custom_characters, public.player_teams, public.team_members to authenticated;
grant update (display_name, avatar_path) on public.player_profiles to authenticated;
grant update (favorite) on public.player_inventory to authenticated;

-- 補發：在資料庫設定好之前就註冊的帳號，補上新手禮（50 星晶、9 次免費招募、9 張 N 卡）
insert into public.player_profiles(player_id, gems, free_pulls)
  select u.id, 50, 9 from auth.users u
  where not exists (select 1 from public.player_profiles p where p.player_id = u.id);

insert into public.player_currency_transactions(player_id, delta, balance_after, reason)
  select u.id, 50, 50, 'starter' from auth.users u
  where not exists (select 1 from public.player_currency_transactions t where t.player_id = u.id and t.reason = 'starter');

insert into public.player_inventory(player_id, card_def_id, obtained_via)
  select u.id, d.id, 'starter' from auth.users u cross join public.card_definitions d
  where d.rarity = 'N'
    and not exists (select 1 from public.player_inventory i where i.player_id = u.id and i.obtained_via = 'starter');

-- 檢查結果：應該看到你的帳號 gems=50、free_pulls=9、cards=9
select u.email, p.gems, p.free_pulls, (select count(*) from public.player_inventory i where i.player_id = u.id) as cards
from auth.users u left join public.player_profiles p on p.player_id = u.id;
