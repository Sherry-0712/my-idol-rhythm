-- =====================================================================
-- MY IDOL RHYTHM — Supabase schema v2 (PHASE 5)
-- Run this file first, then seed.sql, in the Supabase SQL Editor.
-- Never put the service_role key in the website.
--
-- Data placement
--   * Economy (星晶, free pulls, owned cards, gacha history, currency ledger): relational tables,
--     written ONLY by SECURITY DEFINER functions below. The website can read them but cannot change them.
--   * Player-created content that the game syncs across devices (songs, charts, analyses, play records,
--     settings, profile name/avatar): documents in public.player_docs, one row per document, isolated by RLS.
--     Keys: song-<id>, chart-<songId>-<difficulty>, ana-<songId>, play-<id>, settings, profile.
--   * Files (music, covers, avatars): private Storage buckets, path <user id>/...
-- =====================================================================

create extension if not exists pgcrypto;

do $$ begin create type public.rarity as enum ('N','R','SR','SSR','UR'); exception when duplicate_object then null; end $$;
do $$ begin create type public.attribute as enum ('smile','pure','cool'); exception when duplicate_object then null; end $$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- cryptographically secure random number in [0, 1)
-- gen_random_uuid() is built into Postgres and uses the same strong random source as pgcrypto;
-- the first 6 bytes of a v4 UUID are fully random (48 bits).
create or replace function public.secure_random() returns double precision language sql volatile set search_path = public as $$
  select (('x' || encode(substring(uuid_send(gen_random_uuid()) from 1 for 6), 'hex'))::bit(48)::bigint)::double precision / 281474976710656.0
$$;

-- ---------- player profile (economy fields are server-written only) ----------
create table if not exists public.player_profiles (
  player_id            uuid primary key references auth.users(id) on delete cascade,
  display_name         text not null default '新人偶像P' check (char_length(display_name) between 1 and 16),
  avatar_path          text,
  gems                 int  not null default 0 check (gems >= 0),
  free_pulls           int  not null default 0 check (free_pulls >= 0),
  daily_bonus_day      date,
  live_reward_day      date,
  live_rewards_today   int  not null default 0,
  last_live_reward_at  timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ---------- built-in characters & card definitions (read-only catalog) ----------
create table if not exists public.characters (
  id text primary key, name text not null, kana text, intro text,
  attribute public.attribute not null, color text, art jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.card_definitions (
  id text primary key,
  character_id text not null references public.characters(id),
  rarity public.rarity not null, attribute public.attribute not null, title text not null,
  base_smile int not null, base_pure int not null, base_cool int not null, max_level int not null,
  skill_type text, skill_name text, skill_params jsonb, leader_params jsonb,
  art jsonb not null default '{}'::jsonb,
  gacha_weight int not null default 0,          -- 0 = not in the gacha pool
  created_at timestamptz not null default now()
);

-- ---------- owned cards (definition and ownership kept separate) ----------
create table if not exists public.player_inventory (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  card_def_id text not null references public.card_definitions(id),
  level int not null default 1, exp int not null default 0,
  skill_level int not null default 1 check (skill_level between 1 and 8),
  awakened boolean not null default false, bond int not null default 0,
  favorite boolean not null default false,
  obtained_via text not null default 'gacha',   -- gacha | starter
  obtained_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists player_inventory_player on public.player_inventory(player_id);

-- ---------- economy ledger ----------
create table if not exists public.gacha_records (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  pull_count int not null check (pull_count between 1 and 10),
  cost int not null, free_used int not null default 0,
  results jsonb not null, rates_snapshot jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists gacha_records_player on public.gacha_records(player_id, created_at desc);
create table if not exists public.player_currency_transactions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  delta int not null, balance_after int not null check (balance_after >= 0),
  reason text not null,                         -- starter | gacha | daily_bonus | live_reward
  ref_id uuid, created_at timestamptz not null default now()
);

-- ---------- synced documents (client-owned content) ----------
create table if not exists public.player_docs (
  player_id uuid not null references auth.users(id) on delete cascade,
  doc_key text not null check (doc_key ~ '^[A-Za-z0-9_.:@+~-]{1,200}$'),
  data jsonb not null check (octet_length(data::text) < 400000),
  updated_at timestamptz not null default now(),
  primary key (player_id, doc_key)
);

-- ---------- tables for later phases (card editor, custom idols, teams, achievements) ----------
create table if not exists public.card_designs (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  name text not null default '未命名設計', template public.rarity not null default 'N',
  layers jsonb not null default '[]'::jsonb, layers_awakened jsonb, preview_path text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.card_customizations (
  inventory_id uuid primary key references public.player_inventory(id) on delete cascade,
  player_id uuid not null references auth.users(id) on delete cascade,
  design_id uuid references public.card_designs(id) on delete set null,
  awakened_design_id uuid references public.card_designs(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table if not exists public.custom_characters (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 24), intro text check (char_length(intro) <= 500),
  attribute public.attribute not null, theme_color text, avatar_path text, image_path text, background_path text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.player_teams (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'TEAM 1', slot_no int not null default 1, leader_slot int check (leader_slot between 0 and 8),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (player_id, slot_no)
);
create table if not exists public.team_members (
  team_id uuid not null references public.player_teams(id) on delete cascade,
  slot int not null check (slot between 0 and 8),
  inventory_id uuid not null references public.player_inventory(id) on delete cascade,
  player_id uuid not null references auth.users(id) on delete cascade,
  primary key (team_id, slot), unique (team_id, inventory_id)
);
create table if not exists public.achievements (id text primary key, title text not null, description text not null, reward_gems int not null default 0, sort int not null default 0);
create table if not exists public.player_achievements (
  player_id uuid not null references auth.users(id) on delete cascade,
  achievement_id text not null references public.achievements(id),
  unlocked_at timestamptz not null default now(), primary key (player_id, achievement_id)
);

do $$ declare t text; begin
  foreach t in array array['player_profiles','player_inventory','player_docs','card_designs','card_customizations','custom_characters','player_teams'] loop
    execute format('drop trigger if exists trg_touch_%1$s on public.%1$s', t);
    execute format('create trigger trg_touch_%1$s before update on public.%1$s for each row execute function public.touch_updated_at()', t);
  end loop; end $$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
do $$ declare t text; begin
  foreach t in array array['player_profiles','characters','card_definitions','player_inventory','gacha_records','player_currency_transactions',
                           'player_docs','card_designs','card_customizations','custom_characters','player_teams','team_members','achievements','player_achievements'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop; end $$;

drop policy if exists "catalog read" on public.characters;        create policy "catalog read" on public.characters for select using (true);
drop policy if exists "catalog read" on public.card_definitions;  create policy "catalog read" on public.card_definitions for select using (true);
drop policy if exists "catalog read" on public.achievements;      create policy "catalog read" on public.achievements for select using (true);

do $$ declare t text; begin
  -- owner can create/read/update/delete their own creative data
  foreach t in array array['player_docs','card_designs','card_customizations','custom_characters','player_teams','team_members'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (player_id = auth.uid()) with check (player_id = auth.uid())', t);
  end loop;
  -- owner can only read economy data
  foreach t in array array['player_profiles','player_inventory','gacha_records','player_currency_transactions','player_achievements'] loop
    execute format('drop policy if exists "own read" on public.%I', t);
    execute format('create policy "own read" on public.%I for select to authenticated using (player_id = auth.uid())', t);
  end loop;
end $$;

-- Explicit table grants. Supabase projects created after 2026-05-30 no longer grant
-- anon/authenticated access to new public tables automatically, so every table the
-- client reads or writes is granted here (RLS above still limits rows).
grant usage on schema public to anon, authenticated;
grant select on public.characters, public.card_definitions, public.achievements to anon, authenticated;
grant select on public.player_profiles, public.player_inventory, public.gacha_records,
                public.player_currency_transactions, public.player_achievements to authenticated;
grant select, insert, update, delete on public.player_docs, public.card_designs, public.card_customizations,
                public.custom_characters, public.player_teams, public.team_members to authenticated;

-- cosmetic profile fields and the card favourite flag are the only client-writable economy columns
drop policy if exists "own cosmetic update" on public.player_profiles;
create policy "own cosmetic update" on public.player_profiles for update to authenticated using (player_id = auth.uid()) with check (player_id = auth.uid());
revoke insert, update, delete on public.player_profiles from anon, authenticated;
grant update (display_name, avatar_path) on public.player_profiles to authenticated;
drop policy if exists "own favorite" on public.player_inventory;
create policy "own favorite" on public.player_inventory for update to authenticated using (player_id = auth.uid()) with check (player_id = auth.uid());
revoke insert, update, delete on public.player_inventory from anon, authenticated;
grant update (favorite) on public.player_inventory to authenticated;
revoke insert, update, delete on public.gacha_records, public.player_currency_transactions, public.characters, public.card_definitions, public.achievements, public.player_achievements from anon, authenticated;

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
drop trigger if exists trg_check_team_member on public.team_members;
create trigger trg_check_team_member before insert or update on public.team_members for each row execute function public.check_team_member();

-- =====================================================================
-- New player: 50 星晶, 9 free gacha pulls, one N card of every idol
-- =====================================================================
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.player_profiles(player_id, gems, free_pulls) values (new.id, 50, 9) on conflict do nothing;
  insert into public.player_currency_transactions(player_id, delta, balance_after, reason) values (new.id, 50, 50, 'starter');
  insert into public.player_inventory(player_id, card_def_id, obtained_via)
    select new.id, d.id, 'starter' from public.card_definitions d where d.rarity = 'N';
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- =====================================================================
-- Trusted gacha. Free pulls are used first; 10 paid pulls cost 250 (else 25 each).
-- A 10-pull guarantees at least one SR or better. Random numbers come from gen_random_uuid (strong random).
-- =====================================================================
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

-- once per day (Taiwan time): +25 星晶
create or replace function public.claim_daily_bonus() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); d date := (now() at time zone 'Asia/Taipei')::date; bal int;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  update public.player_profiles set gems = gems + 25, daily_bonus_day = d
    where player_id = uid and (daily_bonus_day is null or daily_bonus_day < d) returning gems into bal;
  if bal is null then
    return jsonb_build_object('granted', false, 'gems', (select gems from public.player_profiles where player_id = uid));
  end if;
  insert into public.player_currency_transactions(player_id, delta, balance_after, reason) values (uid, 25, bal, 'daily_bonus');
  return jsonb_build_object('granted', true, 'amount', 25, 'gems', bal);
end $$;

-- +5 星晶 per cleared LIVE, at most 20 per day, and not faster than the song could really be played
create or replace function public.claim_live_reward(p_duration_ms int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); d date := (now() at time zone 'Asia/Taipei')::date; p record; today int; bal int;
  wait interval := make_interval(secs => greatest(30, least(600, coalesce(p_duration_ms, 0) / 1000.0 * 0.8)));
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into p from public.player_profiles where player_id = uid for update;
  if not found then raise exception 'profile missing'; end if;
  today := case when p.live_reward_day = d then p.live_rewards_today else 0 end;
  if today >= 20 then return jsonb_build_object('granted', false, 'reason', 'daily_cap', 'gems', p.gems); end if;
  if p.last_live_reward_at is not null and now() - p.last_live_reward_at < wait then
    return jsonb_build_object('granted', false, 'reason', 'too_soon', 'gems', p.gems);
  end if;
  update public.player_profiles set gems = gems + 5, live_reward_day = d, live_rewards_today = today + 1, last_live_reward_at = now()
    where player_id = uid returning gems into bal;
  insert into public.player_currency_transactions(player_id, delta, balance_after, reason) values (uid, 5, bal, 'live_reward');
  return jsonb_build_object('granted', true, 'amount', 5, 'gems', bal, 'remaining_today', 19 - today);
end $$;

revoke all on function public.gacha_pull(int), public.claim_daily_bonus(), public.claim_live_reward(int), public.secure_random(), public.handle_new_user() from public, anon;
grant execute on function public.gacha_pull(int), public.claim_daily_bonus(), public.claim_live_reward(int) to authenticated;

-- =====================================================================
-- Storage: private buckets, every user only reaches <their id>/...
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('player-avatars','player-avatars',false, 2*1024*1024,  array['image/png','image/jpeg','image/webp']),
  ('music-files',   'music-files',   false, 50*1024*1024, array['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/wave','audio/ogg','audio/webm']),
  ('music-covers',  'music-covers',  false, 5*1024*1024,  array['image/png','image/jpeg','image/webp']),
  ('card-images',   'card-images',   false, 10*1024*1024, array['image/png','image/jpeg','image/webp']),
  ('card-designs',  'card-designs',  false, 10*1024*1024, array['image/png','image/jpeg','image/webp','application/json'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "mir own files select" on storage.objects;
drop policy if exists "mir own files insert" on storage.objects;
drop policy if exists "mir own files update" on storage.objects;
drop policy if exists "mir own files delete" on storage.objects;
create policy "mir own files select" on storage.objects for select to authenticated
  using (bucket_id in ('player-avatars','music-files','music-covers','card-images','card-designs') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "mir own files insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('player-avatars','music-files','music-covers','card-images','card-designs') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "mir own files update" on storage.objects for update to authenticated
  using (bucket_id in ('player-avatars','music-files','music-covers','card-images','card-designs') and (storage.foldername(name))[1] = auth.uid()::text)
  with check ((storage.foldername(name))[1] = auth.uid()::text);
create policy "mir own files delete" on storage.objects for delete to authenticated
  using (bucket_id in ('player-avatars','music-files','music-covers','card-images','card-designs') and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== PHASE 7 (also in phase7.sql) =====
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

-- ===== PHASE 9 (also in phase9.sql) =====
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

-- ===== PHASE 10 (also in phase10.sql) =====
-- remove copies of the same card already sitting together in one team (keeps the lowest slot)
delete from public.team_members m using public.team_members k, public.player_inventory a, public.player_inventory b
 where m.team_id = k.team_id and k.slot < m.slot and a.id = m.inventory_id and b.id = k.inventory_id
   and coalesce(a.card_def_id, 'cc:' || a.custom_character_id::text) = coalesce(b.card_def_id, 'cc:' || b.custom_character_id::text);
