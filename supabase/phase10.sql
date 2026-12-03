-- PHASE 10: one copy of a card per team.
-- Run after phase9.sql. Safe to run more than once.
-- (If you ran an earlier phase10.sql that turned duplicate pulls into 星晶, this also restores the normal gacha_pull.)

create or replace function public.check_team_member() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.player_inventory i where i.id = new.inventory_id and i.player_id = new.player_id)
     or not exists (select 1 from public.player_teams t where t.id = new.team_id and t.player_id = new.player_id) then
    raise exception 'team member must belong to player';
  end if;
  -- the same card (another copy of it) may appear only once per team
  if exists (select 1 from public.team_members m
               join public.player_inventory a on a.id = m.inventory_id
               join public.player_inventory b on b.id = new.inventory_id
              where m.team_id = new.team_id and m.slot <> new.slot and m.inventory_id <> new.inventory_id
                and coalesce(a.card_def_id, 'cc:' || a.custom_character_id::text) = coalesce(b.card_def_id, 'cc:' || b.custom_character_id::text)) then
    raise exception 'same_card_in_team: 同一張卡片不能重複編入隊伍';
  end if;
  return new;
end $$;

-- remove copies of the same card already sitting together in one team (keeps the lowest slot)
delete from public.team_members m using public.team_members k, public.player_inventory a, public.player_inventory b
 where m.team_id = k.team_id and k.slot < m.slot and a.id = m.inventory_id and b.id = k.inventory_id
   and coalesce(a.card_def_id, 'cc:' || a.custom_character_id::text) = coalesce(b.card_def_id, 'cc:' || b.custom_character_id::text);

create or replace function public.gacha_pull(p_count int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); prof record; used int; paid int; cost int; res jsonb := '[]'::jsonb;
  i int; r double precision; rar public.rarity; def record; inv_id uuid; dup boolean; have_sr boolean := false;
  rec_id uuid := gen_random_uuid();
  rates jsonb := '{"R":0.80,"SR":0.15,"SSR":0.04,"UR":0.01,"ten_pull_guarantee":"SR"}';
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_count is null or p_count < 1 or p_count > 10 then raise exception 'invalid count'; end if;
  select * into prof from public.player_profiles where player_id = uid for update;
  if not found then raise exception 'profile missing'; end if;
  used := least(prof.free_pulls, p_count); paid := p_count - used;
  cost := case when paid = 10 then 250 else paid * 25 end;
  if prof.gems < cost then raise exception 'insufficient gems'; end if;
  for i in 1..p_count loop
    r := public.secure_random();
    rar := case when r < 0.01 then 'UR' when r < 0.05 then 'SSR' when r < 0.20 then 'SR' else 'R' end;
    if p_count = 10 and i = 10 and not have_sr and rar = 'R' then rar := 'SR'; end if;
    if rar <> 'R' then have_sr := true; end if;
    select * into def from public.card_definitions
      where rarity = rar and gacha_weight > 0
      order by -ln(1.0 - public.secure_random()) / gacha_weight limit 1;
    if not found then raise exception 'card pool empty: run seed.sql'; end if;
    dup := exists (select 1 from public.player_inventory where player_id = uid and card_def_id = def.id);
    insert into public.player_inventory(player_id, card_def_id, obtained_via) values (uid, def.id, 'gacha') returning id into inv_id;
    res := res || jsonb_build_array(jsonb_build_object('card_def_id', def.id, 'rarity', rar, 'inventory_id', inv_id, 'duplicate', dup));
  end loop;
  update public.player_profiles set gems = gems - cost, free_pulls = free_pulls - used where player_id = uid;
  insert into public.gacha_records(id, player_id, pull_count, cost, free_used, results, rates_snapshot) values (rec_id, uid, p_count, cost, used, res, rates);
  if cost > 0 then
    insert into public.player_currency_transactions(player_id, delta, balance_after, reason, ref_id) values (uid, -cost, prof.gems - cost, 'gacha', rec_id);
  end if;
  return jsonb_build_object('record_id', rec_id, 'results', res, 'gems', prof.gems - cost, 'free_pulls', prof.free_pulls - used, 'cost', cost, 'free_used', used);
end $$;
