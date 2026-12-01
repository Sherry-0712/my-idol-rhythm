-- =====================================================================
-- MY IDOL RHYTHM — Supabase schema (standalone edition, PHASE 8)
-- Run in Supabase SQL editor. Never ship the service_role key to the client.
-- Principles:
--   * Built-in definitions (card_definitions, achievements) are read-only to players.
--   * Player-owned rows carry player_id = auth.uid() and are isolated by RLS.
--   * Economy (currency, gacha, inventory grants) is written ONLY by
--     SECURITY DEFINER functions / Edge Functions — clients cannot insert/update it.
--   * Song metadata, audio files (Storage) and charts are separate.
--   * Card definitions and card appearance customizations are separate.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- helpers ----------
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); new.row_version := coalesce(old.row_version, 0) + 1; return new; end $$;

create type rarity as enum ('N','R','SR','SSR','UR');
create type attribute as enum ('smile','pure','cool');
create type skill_type as enum ('score_up','heal','judgement','combo','special');
create type song_source as enum ('upload','youtube');
create type difficulty as enum ('easy','normal','hard','expert');
create type chart_origin as enum ('auto_audio','auto_bpm','manual');

-- users = auth.users (managed by Supabase Auth: sign-up, login, email verification, password reset)

-- ---------- player_profiles ----------
create table public.player_profiles (
  player_id   uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '新人偶像P' check (char_length(display_name) between 1 and 16),
  avatar_path text,                                   -- storage: player-avatars/{uid}/...
  level       int  not null default 1 check (level >= 1),
  exp         int  not null default 0 check (exp >= 0),
  gems        int  not null default 50 check (gems >= 0),     -- server-written only
  stamina     int  not null default 25 check (stamina between 0 and 999),
  stamina_at  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  row_version bigint not null default 0
);

-- ---------- built-in characters & card definitions (read-only for players) ----------
create table public.characters (
  id text primary key, name text not null, intro text, attribute attribute not null,
  avatar_path text, theme_color text, created_at timestamptz not null default now()
);
create table public.card_definitions (
  id text primary key,
  character_id text not null references public.characters(id),
  rarity rarity not null, attribute attribute not null,
  base_smile int not null, base_pure int not null, base_cool int not null,
  max_level int not null,
  skill_type skill_type not null,
  skill_params jsonb not null,          -- {trigger:'notes',every:20,chance:0.36,value:300,duration_ms:0}
  image_path text, image_awakened_path text,
  gacha_weight int not null default 0,  -- 0 = not in gacha pool
  created_at timestamptz not null default now()
);

-- ---------- custom (player-created) characters: kept apart from built-ins ----------
create table public.custom_characters (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 24),
  intro text check (char_length(intro) <= 500),
  attribute attribute not null,
  theme_color text, avatar_path text, image_path text, background_path text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  row_version bigint not null default 0, deleted_at timestamptz
);

-- ---------- player inventory (owned cards; stats derived by game rules, not client) ----------
create table public.player_inventory (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  card_def_id text references public.card_definitions(id),
  custom_character_id uuid references public.custom_characters(id) on delete cascade,
  rarity rarity not null,
  level int not null default 1, exp int not null default 0,
  skill_level int not null default 1 check (skill_level between 1 and 8),
  awakened boolean not null default false,
  bond int not null default 0,
  favorite boolean not null default false,
  obtained_via text not null default 'gacha',          -- gacha | starter | custom
  obtained_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), row_version bigint not null default 0,
  check ((card_def_id is not null) <> (custom_character_id is not null))
);
create index on public.player_inventory(player_id);

-- ---------- appearance: customizations & editor designs (never affect stats) ----------
create table public.card_designs (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  name text not null default '未命名設計',
  template rarity not null default 'N',
  layers jsonb not null,                 -- [{id,type:'image'|'text'|'shape',assetPath,x,y,w,h,rot,opacity,locked,hidden,...}]
  layers_awakened jsonb,
  preview_path text,                     -- storage: card-designs/{uid}/...
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  row_version bigint not null default 0, deleted_at timestamptz
);
create table public.card_customizations (
  inventory_id uuid primary key references public.player_inventory(id) on delete cascade,
  player_id uuid not null references auth.users(id) on delete cascade,
  design_id uuid references public.card_designs(id) on delete set null,
  awakened_design_id uuid references public.card_designs(id) on delete set null,
  updated_at timestamptz not null default now(), row_version bigint not null default 0
);

-- ---------- teams ----------
create table public.player_teams (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'TEAM 1', slot_no int not null default 1,
  leader_slot int check (leader_slot between 0 and 8),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  row_version bigint not null default 0,
  unique (player_id, slot_no)
);
create table public.team_members (
  team_id uuid not null references public.player_teams(id) on delete cascade,
  slot int not null check (slot between 0 and 8),
  inventory_id uuid not null references public.player_inventory(id) on delete cascade,
  player_id uuid not null references auth.users(id) on delete cascade,
  primary key (team_id, slot), unique (team_id, inventory_id)
);

-- ---------- songs / audio / charts (separated) ----------
create table public.songs (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  artist text,
  source song_source not null,
  audio_path text,                 -- storage music-files/{uid}/{id}.ext ; NULL for youtube
  cover_path text,                 -- storage music-covers/{uid}/...
  youtube_video_id text check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  youtube_start_sec numeric default 0,
  mime text, file_size bigint, duration_sec numeric,
  bpm numeric check (bpm between 40 and 300), offset_ms int not null default 0,
  favorite boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  row_version bigint not null default 0, deleted_at timestamptz,
  check ((source = 'youtube') = (youtube_video_id is not null)),
  check (source <> 'youtube' or audio_path is null)   -- never store YouTube audio
);
create index on public.songs(player_id);
create table public.song_charts (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs(id) on delete cascade,
  player_id uuid not null references auth.users(id) on delete cascade,
  difficulty difficulty not null,
  origin chart_origin not null,
  chart_version int not null default 1,
  bpm numeric not null, offset_ms int not null default 0,
  density numeric not null default 1,
  total_notes int not null,
  notes jsonb not null,            -- [{noteId,time,lane(0-8),type,duration,endTime}]
  validation jsonb,                -- results of overlap/density/out-of-range checks
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  row_version bigint not null default 0,
  unique (song_id, difficulty)
);
create table public.play_records (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  song_id uuid not null references public.songs(id) on delete cascade,
  chart_id uuid references public.song_charts(id) on delete set null,
  difficulty difficulty not null, team_id uuid references public.player_teams(id) on delete set null,
  score int not null, rank text not null, max_combo int not null, accuracy numeric not null,
  perfect int not null, great int not null, good int not null, bad int not null, miss int not null,
  full_combo boolean not null, perfect_full_combo boolean not null,
  duration_ms int not null, client_play_id uuid not null,      -- idempotency key from client
  played_at timestamptz not null default now(),
  unique (player_id, client_play_id)
);
create index on public.play_records(player_id, song_id);

-- ---------- achievements ----------
create table public.achievements (
  id text primary key, title text not null, description text not null,
  reward_gems int not null default 0, sort int not null default 0
);
create table public.player_achievements (
  player_id uuid not null references auth.users(id) on delete cascade,
  achievement_id text not null references public.achievements(id),
  unlocked_at timestamptz not null default now(),
  primary key (player_id, achievement_id)
);

-- ---------- settings & sync ----------
create table public.player_settings (
  player_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(), row_version bigint not null default 0
);
create table public.sync_metadata (
  player_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  last_pull_at timestamptz, last_push_at timestamptz,
  client_version text,
  primary key (player_id, device_id)
);

-- ---------- economy ledger (server-written only) ----------
create table public.gacha_records (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  pull_count int not null check (pull_count in (1,10)),
  cost int not null,
  results jsonb not null,              -- [{card_def_id, rarity, inventory_id, duplicate}]
  rates_snapshot jsonb not null,
  created_at timestamptz not null default now()
);
create table public.player_currency_transactions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  delta int not null, balance_after int not null check (balance_after >= 0),
  reason text not null,                -- gacha | achievement | live_reward | starter
  ref_id uuid,
  created_at timestamptz not null default now()
);

-- ---------- updated_at triggers ----------
do $$ declare t text; begin
  foreach t in array array['player_profiles','custom_characters','player_inventory','card_designs','card_customizations',
                           'player_teams','songs','song_charts','player_settings'] loop
    execute format('create trigger trg_touch_%1$s before update on public.%1$s for each row execute function public.touch_updated_at()', t);
  end loop; end $$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.player_profiles enable row level security;
alter table public.characters enable row level security;
alter table public.card_definitions enable row level security;
alter table public.custom_characters enable row level security;
alter table public.player_inventory enable row level security;
alter table public.card_designs enable row level security;
alter table public.card_customizations enable row level security;
alter table public.player_teams enable row level security;
alter table public.team_members enable row level security;
alter table public.songs enable row level security;
alter table public.song_charts enable row level security;
alter table public.play_records enable row level security;
alter table public.achievements enable row level security;
alter table public.player_achievements enable row level security;
alter table public.player_settings enable row level security;
alter table public.sync_metadata enable row level security;
alter table public.gacha_records enable row level security;
alter table public.player_currency_transactions enable row level security;

-- public read-only catalogs
create policy "read catalog" on public.characters for select to authenticated using (true);
create policy "read catalog" on public.card_definitions for select to authenticated using (true);
create policy "read catalog" on public.achievements for select to authenticated using (true);

-- owner full CRUD on creative / config data
do $$ declare t text; begin
  foreach t in array array['custom_characters','card_designs','card_customizations','player_teams','team_members',
                           'songs','song_charts','player_settings','sync_metadata'] loop
    execute format('create policy "own rows" on public.%I for all to authenticated using (player_id = auth.uid()) with check (player_id = auth.uid())', t);
  end loop; end $$;

-- read-only for owner; writes only through server functions
do $$ declare t text; begin
  foreach t in array array['player_inventory','player_achievements','gacha_records','player_currency_transactions','play_records'] loop
    execute format('create policy "own read" on public.%I for select to authenticated using (player_id = auth.uid())', t);
  end loop; end $$;

-- profile: owner may read; may update only cosmetic columns
create policy "own read" on public.player_profiles for select to authenticated using (player_id = auth.uid());
create policy "own cosmetic update" on public.player_profiles for update to authenticated
  using (player_id = auth.uid()) with check (player_id = auth.uid());
revoke update on public.player_profiles from authenticated;
grant update (display_name, avatar_path) on public.player_profiles to authenticated;
-- inventory: player may toggle favorite only
create policy "own favorite" on public.player_inventory for update to authenticated
  using (player_id = auth.uid()) with check (player_id = auth.uid());
revoke update on public.player_inventory from authenticated;
grant update (favorite) on public.player_inventory to authenticated;

-- team_members must reference the player's own cards
create or replace function public.check_team_member() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.player_inventory i where i.id = new.inventory_id and i.player_id = new.player_id)
     or not exists (select 1 from public.player_teams t where t.id = new.team_id and t.player_id = new.player_id) then
    raise exception 'team member must belong to player';
  end if; return new;
end $$;
create trigger trg_check_team_member before insert or update on public.team_members for each row execute function public.check_team_member();

-- new user bootstrap
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.player_profiles(player_id) values (new.id);
  insert into public.player_settings(player_id) values (new.id);
  insert into public.player_currency_transactions(player_id, delta, balance_after, reason) values (new.id, 50, 50, 'starter');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- =====================================================================
-- Trusted gacha: random draw + currency debit + inventory grant in ONE transaction
-- =====================================================================
create or replace function public.gacha_pull(p_count int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); cost int; bal int; res jsonb := '[]'::jsonb; i int;
  r numeric; rar rarity; def record; inv_id uuid; dup boolean; rec_id uuid := gen_random_uuid();
  rates jsonb := '{"N":0,"R":0.80,"SR":0.15,"SSR":0.04,"UR":0.01}';
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_count not in (1,10) then raise exception 'invalid count'; end if;
  cost := case when p_count = 10 then 250 else 25 end;
  select gems into bal from player_profiles where player_id = uid for update;
  if bal < cost then raise exception 'insufficient gems'; end if;
  for i in 1..p_count loop
    r := (('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) / 4294967296.0;   -- CSPRNG
    rar := case when r < 0.01 then 'UR' when r < 0.05 then 'SSR' when r < 0.20 then 'SR' else 'R' end;
    if p_count = 10 and i = 10 and not exists (select 1 from jsonb_array_elements(res) e where e->>'rarity' in ('SR','SSR','UR'))
       and rar = 'R' then rar := 'SR'; end if;                                             -- 10-pull SR guarantee
    select * into def from card_definitions where rarity = rar and gacha_weight > 0
      order by -ln((('x' || encode(gen_random_bytes(4),'hex'))::bit(32)::bigint + 1) / 4294967297.0) / gacha_weight limit 1;
    dup := exists (select 1 from player_inventory where player_id = uid and card_def_id = def.id);
    insert into player_inventory(player_id, card_def_id, rarity) values (uid, def.id, rar) returning id into inv_id;
    res := res || jsonb_build_object('card_def_id', def.id, 'rarity', rar, 'inventory_id', inv_id, 'duplicate', dup);
  end loop;
  update player_profiles set gems = gems - cost where player_id = uid;
  insert into gacha_records(id, player_id, pull_count, cost, results, rates_snapshot) values (rec_id, uid, p_count, cost, res, rates);
  insert into player_currency_transactions(player_id, delta, balance_after, reason, ref_id) values (uid, -cost, bal - cost, 'gacha', rec_id);
  return jsonb_build_object('record_id', rec_id, 'results', res, 'gems', bal - cost);
end $$;
revoke all on function public.gacha_pull(int) from public;
grant execute on function public.gacha_pull(int) to authenticated;

-- =====================================================================
-- Storage buckets (private) + per-user folder policies
-- Path convention: {bucket}/{auth.uid()}/{file}
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('player-avatars','player-avatars',false, 2*1024*1024,  array['image/png','image/jpeg','image/webp']),
  ('card-images',   'card-images',   false, 10*1024*1024, array['image/png','image/jpeg','image/webp']),
  ('card-designs',  'card-designs',  false, 10*1024*1024, array['image/png','image/jpeg','image/webp','application/json']),
  ('music-files',   'music-files',   false, 50*1024*1024, array['audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/webm']),
  ('music-covers',  'music-covers',  false, 5*1024*1024,  array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy "own files select" on storage.objects for select to authenticated
  using (bucket_id in ('player-avatars','card-images','card-designs','music-files','music-covers') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('player-avatars','card-images','card-designs','music-files','music-covers') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files update" on storage.objects for update to authenticated
  using ((storage.foldername(name))[1] = auth.uid()::text) with check ((storage.foldername(name))[1] = auth.uid()::text);
create policy "own files delete" on storage.objects for delete to authenticated
  using ((storage.foldername(name))[1] = auth.uid()::text);
