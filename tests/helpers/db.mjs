// Spins up a throwaway Postgres database with the real schema + seed, so the SQL functions
// (gacha, team rules, upgrades, achievements, grants) can be tested as the server will run them.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './load.mjs';

const SETUP = `
do $$ begin
 if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid);
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name,'/') $$;
alter table storage.objects enable row level security;
revoke all on schema public from public; grant usage on schema public to anon, authenticated;
`;

/** the sandbox stops Postgres between shells: start it if it is not listening */
export function ensurePostgres() {
  try { execFileSync('psql', ['-d', 'postgres', '-tAc', 'select 1'], { stdio: 'ignore' }); return true; } catch { }
  for (const cmd of [['pg_ctlcluster', ['16', 'main', 'start']], ['service', ['postgresql', 'start']]]) {
    try { execFileSync(cmd[0], cmd[1], { stdio: 'ignore' }); } catch { }
    try { execFileSync('sleep', ['2']); execFileSync('psql', ['-d', 'postgres', '-tAc', 'select 1'], { stdio: 'ignore' }); return true; } catch { }
  }
  return false;
}

export function psql(db, sql, opts = {}) {
  return execFileSync('psql', ['-d', db, '-v', 'ON_ERROR_STOP=1', '-X', '-q', ...(opts.tuples ? ['-tA'] : []), '-c', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}
export function psqlFile(db, file) {
  return execFileSync('psql', ['-d', db, '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-f', path.join(ROOT, file)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}
/** runs sql as a signed-in player (auth.uid() = uid) with the `authenticated` role */
export function asPlayer(db, uid, sql, opts = {}) {
  const body = `set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);\n${sql}`;
  return psql(db, body, opts);
}
export function one(db, sql) { return psql(db, sql, { tuples: true }).trim(); }
export function onePlayer(db, uid, sql) { return asPlayer(db, uid, sql, { tuples: true }).trim().split('\n').pop(); }

/** creates the database, loads schema.sql + seed.sql, returns its name */
export function freshDb(name) {
  ensurePostgres();
  try { execFileSync('dropdb', ['--if-exists', name], { stdio: 'ignore' }); } catch { }
  execFileSync('createdb', [name]);
  psql(name, SETUP);
  psqlFile(name, 'supabase/schema.sql');
  psqlFile(name, 'supabase/seed.sql');
  return name;
}
export function newPlayer(db, email) {
  return one(db, `insert into auth.users(email) values ('${email}') returning id`);
}
export function dropDb(name) { try { execFileSync('dropdb', ['--if-exists', name], { stdio: 'ignore' }); } catch { } }
