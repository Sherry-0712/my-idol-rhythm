-- MY IDOL RHYTHM — PHASE 9: achievements (safe to re-run; also included at the end of schema.sql)
-- Achievements that pay 星晶 are checked here, on the server, from data the player cannot write.

alter table public.player_profiles add column if not exists lives_total int not null default 0;

-- finish_live now also counts the LIVEs the server accepted (used by the LIVE achievements)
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
      live_rewards_today = today + case when gem then 1 else 0 end, last_live_reward_at = now(), lives_total = lives_total + 1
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

-- how far a player is towards a server-checked achievement
create or replace function public.achievement_progress(p_uid uuid, p_id text) returns int
language sql stable security definer set search_path = public as $$
  select case p_id
    when 'lives_10' then (select lives_total from public.player_profiles where player_id = p_uid)
    when 'lives_100' then (select lives_total from public.player_profiles where player_id = p_uid)
    when 'daily_7' then (select count(*)::int from public.player_currency_transactions where player_id = p_uid and reason = 'daily_bonus')
    when 'first_ur' then (select count(*)::int from public.player_inventory i join public.card_definitions c on c.id = i.card_def_id where i.player_id = p_uid and c.rarity = 'UR')
    when 'cards_10' then (select count(*)::int from public.player_inventory where player_id = p_uid)
    when 'cards_30' then (select count(*)::int from public.player_inventory where player_id = p_uid)
    when 'catalog_18' then (select count(distinct card_def_id)::int from public.player_inventory where player_id = p_uid and card_def_id is not null)
    when 'first_awaken' then (select count(*)::int from public.player_inventory where player_id = p_uid and awakened)
    when 'first_skill_up' then (select count(*)::int from public.player_inventory where player_id = p_uid and skill_level > 1)
    when 'card_lv_max' then (select count(*)::int from public.player_inventory i where i.player_id = p_uid and i.level >= public.card_max_level(i.card_def_id, i.awakened))
    when 'full_team' then (select coalesce(max(n), 0)::int from (select count(*) as n from public.team_members where player_id = p_uid group by team_id) x)
    when 'first_custom' then (select count(*)::int from public.custom_characters where player_id = p_uid)
    else 0 end
$$;

create or replace function public.claim_achievement(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); a record; goal int; cur int; bal int;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into a from public.achievements where id = p_id;
  if not found then raise exception 'unknown achievement'; end if;
  if a.reward_gems <= 0 then raise exception 'this achievement has no reward to claim'; end if;
  if exists (select 1 from public.player_achievements where player_id = uid and achievement_id = p_id) then
    return jsonb_build_object('granted', false, 'reason', 'already', 'gems', (select gems from public.player_profiles where player_id = uid));
  end if;
  goal := case p_id when 'lives_10' then 10 when 'lives_100' then 100 when 'daily_7' then 7 when 'cards_10' then 10
    when 'cards_30' then 30 when 'catalog_18' then 18 when 'full_team' then 9 else 1 end;
  cur := coalesce(public.achievement_progress(uid, p_id), 0);
  if cur < goal then return jsonb_build_object('granted', false, 'reason', 'not_met', 'progress', cur, 'goal', goal); end if;
  insert into public.player_achievements(player_id, achievement_id) values (uid, p_id);
  update public.player_profiles set gems = gems + a.reward_gems where player_id = uid returning gems into bal;
  insert into public.player_currency_transactions(player_id, delta, balance_after, reason) values (uid, a.reward_gems, bal, 'achievement');
  return jsonb_build_object('granted', true, 'amount', a.reward_gems, 'gems', bal);
end $$;

-- the client may read its own progress numbers (for the progress bars) but never write them
create or replace function public.my_achievement_progress() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); out jsonb := '{}'::jsonb; r record;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  for r in select id from public.achievements where reward_gems > 0 loop
    out := out || jsonb_build_object(r.id, public.achievement_progress(uid, r.id));
  end loop;
  return out;
end $$;

revoke all on function public.achievement_progress(uuid, text) from public, anon, authenticated;
revoke all on function public.claim_achievement(text), public.my_achievement_progress() from public, anon;
grant execute on function public.claim_achievement(text), public.my_achievement_progress() to authenticated;
