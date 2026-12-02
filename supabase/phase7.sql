-- MY IDOL RHYTHM — PHASE 7: card growth, teams, custom idols (safe to re-run)
-- Run once in the SQL Editor after schema.sql (it is also included at the end of schema.sql).

-- ---------- owned cards can also be a player's custom idol card ----------
alter table public.player_inventory alter column card_def_id drop not null;
alter table public.player_inventory add column if not exists custom_character_id uuid references public.custom_characters(id) on delete cascade;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'inventory_one_kind') then
    alter table public.player_inventory add constraint inventory_one_kind check ((card_def_id is null) <> (custom_character_id is null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'custom_color_hex') then
    alter table public.custom_characters add constraint custom_color_hex check (theme_color is null or theme_color ~ '^#[0-9a-fA-F]{6}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'team_slot_range') then
    alter table public.player_teams add constraint team_slot_range check (slot_no between 1 and 5);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'team_name_len') then
    alter table public.player_teams add constraint team_name_len check (char_length(name) between 1 and 20);
  end if;
end $$;
create unique index if not exists inventory_custom_unique on public.player_inventory(custom_character_id) where custom_character_id is not null;

-- ---------- custom idols: at most 12, image paths must stay in the player's own folder ----------
create or replace function public.check_custom_character() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.custom_characters where player_id = new.player_id) >= 12 then
    raise exception 'custom_limit: 最多 12 位自創角色';
  end if;
  if (new.avatar_path is not null and new.avatar_path not like 'card-images/' || new.player_id::text || '/%')
     or (new.image_path is not null and new.image_path not like 'card-images/' || new.player_id::text || '/%')
     or (new.background_path is not null and new.background_path not like 'card-images/' || new.player_id::text || '/%') then
    raise exception 'invalid image path';
  end if;
  return new;
end $$;
drop trigger if exists trg_check_custom_character on public.custom_characters;
create trigger trg_check_custom_character before insert or update on public.custom_characters for each row execute function public.check_custom_character();

-- every custom idol gets exactly one card; its stats come from the game's rules, never from the player
create or replace function public.handle_custom_character() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.player_inventory(player_id, custom_character_id, obtained_via) values (new.player_id, new.id, 'custom')
    on conflict do nothing;
  return new;
end $$;
drop trigger if exists trg_custom_character_card on public.custom_characters;
create trigger trg_custom_character_card after insert on public.custom_characters for each row execute function public.handle_custom_character();

-- ---------- teams: at most 5 ----------
create or replace function public.check_team_limit() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.player_teams where player_id = new.player_id) >= 5 then raise exception 'team_limit: 最多 5 組隊伍'; end if;
  return new;
end $$;
drop trigger if exists trg_check_team_limit on public.player_teams;
create trigger trg_check_team_limit before insert on public.player_teams for each row execute function public.check_team_limit();

-- ---------- growth rules ----------
create or replace function public.exp_to_next(p_level int) returns int language sql immutable as $$ select 8 + 2 * p_level $$;
create or replace function public.card_max_level(p_def text, p_awakened boolean) returns int language sql stable set search_path = public as $$
  select coalesce((select max_level from public.card_definitions where id = p_def), 60) + case when p_awakened then 10 else 0 end
$$;

-- LIVE finished: 星晶 (as before) + EXP and bond for the cards of the team that played.
-- Anti-cheat: the same minimum interval as before; the daily cap only limits 星晶.
create or replace function public.finish_live(p_duration_ms int, p_team uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); d date := (now() at time zone 'Asia/Taipei')::date; p record; today int; bal int;
  dur int := greatest(0, least(900000, coalesce(p_duration_ms, 0)));
  wait interval := make_interval(secs => greatest(30, least(600, dur / 1000.0 * 0.8)));
  gain int := 20 + least(100, dur / 3000); gem boolean; t record; m record; inv record; lv int; ex int; cap int; up int;
  cards jsonb := '[]'::jsonb;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into p from public.player_profiles where player_id = uid for update;
  if not found then raise exception 'profile missing'; end if;
  if p.last_live_reward_at is not null and now() - p.last_live_reward_at < wait then
    return jsonb_build_object('granted', false, 'reason', 'too_soon', 'gems', p.gems, 'cards', cards);
  end if;
  today := case when p.live_reward_day = d then p.live_rewards_today else 0 end;
  gem := today < 20;
  update public.player_profiles set gems = gems + case when gem then 5 else 0 end, live_reward_day = d,
      live_rewards_today = today + case when gem then 1 else 0 end, last_live_reward_at = now()
    where player_id = uid returning gems into bal;
  if gem then insert into public.player_currency_transactions(player_id, delta, balance_after, reason) values (uid, 5, bal, 'live_reward'); end if;
  select * into t from public.player_teams where id = p_team and player_id = uid;
  if found then
    for m in select * from public.team_members where team_id = t.id order by slot loop
      select * into inv from public.player_inventory where id = m.inventory_id and player_id = uid for update;
      if not found then continue; end if;
      cap := public.card_max_level(inv.card_def_id, inv.awakened);
      lv := inv.level; ex := inv.exp + gain; up := 0;
      while lv < cap and ex >= public.exp_to_next(lv) loop ex := ex - public.exp_to_next(lv); lv := lv + 1; up := up + 1; end loop;
      if lv >= cap then ex := 0; end if;
      update public.player_inventory set level = lv, exp = ex, bond = bond + case when m.slot = t.leader_slot then 2 else 1 end
        where id = inv.id;
      cards := cards || jsonb_build_object('inventory_id', inv.id, 'level', lv, 'exp', ex, 'levels_up', up, 'max', lv >= cap,
        'bond', inv.bond + case when m.slot = t.leader_slot then 2 else 1 end);
    end loop;
  end if;
  return jsonb_build_object('granted', gem, 'amount', case when gem then 5 else 0 end, 'gems', bal,
    'remaining_today', greatest(0, 19 - today), 'reason', case when gem then null else 'daily_cap' end, 'exp', gain, 'cards', cards);
end $$;

-- duplicates: the first extra copy awakens a card (+10 max level, +10% stats), later copies raise its skill level (max 8)
create or replace function public.card_upgrade(p_kind text, p_target uuid, p_material uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); tg record; mt record; sk text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_target = p_material then raise exception 'material must be another copy'; end if;
  select * into tg from public.player_inventory where id = p_target and player_id = uid for update;
  if not found then raise exception 'card not found'; end if;
  select * into mt from public.player_inventory where id = p_material and player_id = uid for update;
  if not found then raise exception 'card not found'; end if;
  if tg.card_def_id is null or tg.card_def_id <> mt.card_def_id then raise exception 'material must be the same card'; end if;
  if mt.favorite then raise exception 'material is a favorite'; end if;
  if p_kind = 'awaken' then
    if tg.awakened then raise exception 'already awakened'; end if;
    update public.player_inventory set awakened = true where id = tg.id;
  elsif p_kind = 'skill' then
    select skill_type into sk from public.card_definitions where id = tg.card_def_id;
    if sk is null then raise exception 'card has no skill'; end if;
    if tg.skill_level >= 8 then raise exception 'skill level is max'; end if;
    update public.player_inventory set skill_level = skill_level + 1 where id = tg.id;
  else raise exception 'unknown upgrade';
  end if;
  update public.player_inventory set bond = bond + mt.bond where id = tg.id;     -- bond is kept, not lost
  delete from public.player_inventory where id = mt.id;
  return (select to_jsonb(i) from public.player_inventory i where id = tg.id);
end $$;

revoke all on function public.finish_live(int, uuid), public.card_upgrade(text, uuid, uuid), public.handle_custom_character() from public, anon;
grant execute on function public.finish_live(int, uuid), public.card_upgrade(text, uuid, uuid) to authenticated;
grant select, insert, update, delete on public.custom_characters, public.player_teams, public.team_members to authenticated;
