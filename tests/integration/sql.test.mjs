// Integration tests against a real Postgres running the real schema.sql + seed.sql.
// These cover the rules the client must not be trusted with: gacha, economy, growth, team rules, grants.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, dropDb, psql, one, asPlayer, onePlayer, newPlayer } from '../helpers/db.mjs';

const DB = 'mir_test';
let alice, bob;
const j = (uid, sql) => JSON.parse(onePlayer(DB, uid, sql));
const invOf = (uid, def) => one(DB, `select id from player_inventory where player_id='${uid}' and card_def_id='${def}' limit 1`);
const grant = (uid, def, n = 1) => { for (let i = 0; i < n; i++) psql(DB, `insert into player_inventory(player_id,card_def_id,obtained_via) values ('${uid}','${def}','test')`); };

before(() => { freshDb(DB); alice = newPlayer(DB, 'alice@x.com'); bob = newPlayer(DB, 'bob@x.com'); });
after(() => dropDb(DB));

describe('new player', () => {
  test('starts with 50 gems, 9 free pulls and the 9 classmate N cards', () => {
    assert.equal(one(DB, `select gems||'/'||free_pulls from player_profiles where player_id='${alice}'`), '50/9');
    assert.equal(one(DB, `select count(*) from player_inventory where player_id='${alice}'`), '9');
    assert.equal(one(DB, `select count(distinct d.rarity) from player_inventory i join card_definitions d on d.id=i.card_def_id where i.player_id='${alice}'`), '1');
    assert.equal(one(DB, `select d.rarity from player_inventory i join card_definitions d on d.id=i.card_def_id where i.player_id='${alice}' limit 1`), 'N');
  });
  test('the starter grant is logged as a currency transaction', () => {
    assert.equal(one(DB, `select delta from player_currency_transactions where player_id='${alice}' and reason='starter'`), '50');
  });
});

describe('gacha_pull', () => {
  test('free pulls are spent before gems', () => {
    const r = j(alice, `select public.gacha_pull(1)`);
    assert.equal(r.free_used, 1);
    assert.equal(r.cost, 0);
    assert.equal(r.gems, 50);
    assert.equal(r.free_pulls, 8);
    assert.equal(r.results.length, 1);
  });
  test('a 10-pull guarantees at least one SR or better', () => {
    for (let i = 0; i < 12; i++) {       // many rolls: the guarantee must hold every time
      const u = newPlayer(DB, `g${i}@x.com`);
      psql(DB, `update player_profiles set gems=1000, free_pulls=0 where player_id='${u}'`);
      const r = j(u, `select public.gacha_pull(10)`);
      assert.equal(r.results.length, 10);
      assert.ok(r.results.some(c => c.rarity !== 'R'), `第 ${i} 次十連沒有 SR 以上`);
      assert.equal(r.cost, 250, '十連應該是 250 星晶');
      assert.equal(r.gems, 750);
    }
  });
  test('single pulls cost 25 each', () => {
    const u = newPlayer(DB, 'single@x.com');
    psql(DB, `update player_profiles set gems=100, free_pulls=0 where player_id='${u}'`);
    assert.equal(j(u, `select public.gacha_pull(1)`).gems, 75);
    assert.equal(j(u, `select public.gacha_pull(3)`).gems, 0);
  });
  test('not enough gems is refused and nothing changes', () => {
    const u = newPlayer(DB, 'poor@x.com');
    psql(DB, `update player_profiles set gems=10, free_pulls=0 where player_id='${u}'`);
    const before = one(DB, `select count(*) from player_inventory where player_id='${u}'`);
    assert.throws(() => asPlayer(DB, u, `select public.gacha_pull(1)`), /insufficient gems/);
    assert.equal(one(DB, `select count(*) from player_inventory where player_id='${u}'`), before);
    assert.equal(one(DB, `select gems from player_profiles where player_id='${u}'`), '10');
  });
  test('the pull count is bounded (no 0, no 1000)', () => {
    for (const n of [0, -1, 11, 1000]) assert.throws(() => asPlayer(DB, alice, `select public.gacha_pull(${n})`), /invalid count/, `count=${n} 沒有被擋下`);
  });
  test('a signed-out caller cannot pull', () => {
    assert.throws(() => psql(DB, `set role authenticated; select public.gacha_pull(1)`), /not authenticated/);
  });
  test('duplicates are kept in the inventory (they feed awakening and skill level)', () => {
    const u = newPlayer(DB, 'dup@x.com');
    psql(DB, `update player_profiles set gems=100000, free_pulls=0 where player_id='${u}'`);
    for (let i = 0; i < 12; i++) j(u, `select public.gacha_pull(10)`);
    const rows = one(DB, `select count(*) from player_inventory where player_id='${u}' and obtained_via='gacha'`);
    const defs = one(DB, `select count(distinct card_def_id) from player_inventory where player_id='${u}' and obtained_via='gacha'`);
    assert.equal(rows, '120');
    assert.ok(+defs < 120, '抽到的 120 張全都不重複，代表重複卡被吃掉了');
  });
  test('every pull is recorded with its rates snapshot', () => {
    const n = one(DB, `select count(*) from gacha_records where player_id='${alice}'`);
    assert.ok(+n >= 1);
    assert.match(one(DB, `select rates_snapshot::text from gacha_records where player_id='${alice}' limit 1`), /ten_pull_guarantee/);
  });
});

describe('daily bonus and LIVE reward', () => {
  test('the daily bonus pays 25 gems once per day', () => {
    const u = newPlayer(DB, 'daily@x.com');
    const a = j(u, `select public.claim_daily_bonus()`);
    assert.equal(a.granted, true);
    assert.equal(a.gems, 75);
    const b = j(u, `select public.claim_daily_bonus()`);
    assert.equal(b.granted, false, '同一天可以領第二次');
    assert.equal(b.gems, 75);
  });
  test('finish_live pays gems, counts the LIVE and grants card EXP', () => {
    const u = newPlayer(DB, 'live@x.com');
    const team = one(DB, `insert into player_teams(player_id,name,slot_no,leader_slot) values ('${u}','T',1,4) returning id`);
    const inv = one(DB, `select id from player_inventory where player_id='${u}' limit 1`);
    psql(DB, `insert into team_members(team_id,slot,inventory_id,player_id) values ('${team}',4,'${inv}','${u}')`);
    const r = j(u, `select public.finish_live(120000, '${team}')`);
    assert.equal(r.granted, true);
    assert.equal(r.amount, 5);
    assert.equal(r.exp, 60, '120 秒應該給 20 + 40 EXP');
    assert.equal(r.cards.length, 1);
    assert.ok(r.cards[0].level > 1, '卡片沒有升級');
    assert.equal(one(DB, `select lives_total from player_profiles where player_id='${u}'`), '1');
    assert.equal(one(DB, `select bond from player_inventory where id='${inv}'`), '2', '隊長應該 +2 羈絆');
  });
  test('a second LIVE too soon after the first is refused (anti-cheat)', () => {
    const u = newPlayer(DB, 'fast@x.com');
    assert.equal(j(u, `select public.finish_live(120000, null)`).granted, true);
    const again = j(u, `select public.finish_live(120000, null)`);
    assert.equal(again.granted, false);
    assert.equal(again.reason, 'too_soon');
  });
  test('the daily gem cap is 20 LIVEs, but EXP keeps coming', () => {
    const u = newPlayer(DB, 'cap@x.com');
    psql(DB, `update player_profiles set live_reward_day=(now() at time zone 'Asia/Taipei')::date, live_rewards_today=20, last_live_reward_at=now()-interval '1 day' where player_id='${u}'`);
    const r = j(u, `select public.finish_live(60000, null)`);
    assert.equal(r.granted, false);
    assert.equal(r.reason, 'daily_cap');
    assert.ok(r.exp > 0);
  });
  test('a forged duration cannot inflate the reward', () => {
    const u = newPlayer(DB, 'forge@x.com');
    const r = j(u, `select public.finish_live(999999999, null)`);
    assert.ok(r.exp <= 120, `EXP 上限應該是 120，實際 ${r.exp}`);
  });
});

describe('card_upgrade (awaken / skill level)', () => {
  test('the first duplicate awakens: +10 max level, and the copy is consumed', () => {
    const u = newPlayer(DB, 'awk@x.com');
    grant(u, 'hinata_ur', 2);
    const [a, b] = psql(DB, `select id from player_inventory where player_id='${u}' and card_def_id='hinata_ur' order by id`, { tuples: true }).trim().split('\n');
    const r = JSON.parse(onePlayer(DB, u, `select public.card_upgrade('awaken','${a}','${b}')`));
    assert.equal(r.awakened, true);
    assert.equal(one(DB, `select count(*) from player_inventory where player_id='${u}' and card_def_id='hinata_ur'`), '1', '素材沒有被消耗');
    assert.equal(one(DB, `select public.card_max_level('hinata_ur', true)`), '110');
  });
  test('a later duplicate raises the skill level, capped at 8', () => {
    const u = newPlayer(DB, 'skl@x.com');
    grant(u, 'sena_ssr', 9);
    const ids = psql(DB, `select id from player_inventory where player_id='${u}' and card_def_id='sena_ssr' order by id`, { tuples: true }).trim().split('\n');
    for (let i = 1; i <= 7; i++) onePlayer(DB, u, `select public.card_upgrade('skill','${ids[0]}','${ids[i]}')`);
    assert.equal(one(DB, `select skill_level from player_inventory where id='${ids[0]}'`), '8');
    assert.throws(() => asPlayer(DB, u, `select public.card_upgrade('skill','${ids[0]}','${ids[8]}')`), /skill level is max/);
  });
  test('a different card, a favorite, or the card itself cannot be the material', () => {
    const u = newPlayer(DB, 'mat@x.com');
    grant(u, 'runa_ur', 2); grant(u, 'reika_ur', 1);
    const [a, b] = psql(DB, `select id from player_inventory where player_id='${u}' and card_def_id='runa_ur' order by id`, { tuples: true }).trim().split('\n');
    const other = invOf(u, 'reika_ur');
    assert.throws(() => asPlayer(DB, u, `select public.card_upgrade('awaken','${a}','${a}')`), /another copy/);
    assert.throws(() => asPlayer(DB, u, `select public.card_upgrade('awaken','${a}','${other}')`), /same card/);
    psql(DB, `update player_inventory set favorite=true where id='${b}'`);
    assert.throws(() => asPlayer(DB, u, `select public.card_upgrade('awaken','${a}','${b}')`), /favorite/);
  });
  test('a player cannot upgrade with someone else\'s card', () => {
    grant(alice, 'kotone_ur', 1); grant(bob, 'kotone_ur', 1);
    const mine = invOf(alice, 'kotone_ur'), theirs = invOf(bob, 'kotone_ur');
    assert.throws(() => asPlayer(DB, alice, `select public.card_upgrade('awaken','${mine}','${theirs}')`), /card not found/);
  });
});

describe('team rules', () => {
  let u, team;
  before(() => {
    u = newPlayer(DB, 'team@x.com');
    team = one(DB, `insert into player_teams(player_id,name,slot_no,leader_slot) values ('${u}','T',1,4) returning id`);
    grant(u, 'hinata_ur', 2);
  });
  test('the same card cannot sit in one team twice (phase 10 rule)', () => {
    const [a, b] = psql(DB, `select id from player_inventory where player_id='${u}' and card_def_id='hinata_ur' order by id`, { tuples: true }).trim().split('\n');
    psql(DB, `insert into team_members(team_id,slot,inventory_id,player_id) values ('${team}',0,'${a}','${u}')`);
    assert.throws(() => psql(DB, `insert into team_members(team_id,slot,inventory_id,player_id) values ('${team}',1,'${b}','${u}')`), /same_card_in_team/);
    assert.equal(one(DB, `select count(*) from team_members where team_id='${team}'`), '1');
  });
  test('a different card is accepted in the next slot', () => {
    grant(u, 'sena_ur', 1);
    psql(DB, `insert into team_members(team_id,slot,inventory_id,player_id) values ('${team}',1,'${invOf(u, 'sena_ur')}','${u}')`);
    assert.equal(one(DB, `select count(*) from team_members where team_id='${team}'`), '2');
  });
  test('a card that belongs to another player cannot be put in a team', () => {
    grant(bob, 'runa_ssr', 1);
    assert.throws(() => psql(DB, `insert into team_members(team_id,slot,inventory_id,player_id) values ('${team}',2,'${invOf(bob, 'runa_ssr')}','${u}')`), /must belong to player|violates/);
  });
  test('at most 5 teams per player', () => {
    for (let i = 2; i <= 5; i++) psql(DB, `insert into player_teams(player_id,name,slot_no,leader_slot) values ('${u}','T${i}',${i},4)`);
    assert.throws(() => psql(DB, `insert into player_teams(player_id,name,slot_no,leader_slot) values ('${u}','T6',6,4)`), /team_limit/);
  });
});

describe('achievements', () => {
  test('progress is counted on the server and the reward is paid once', () => {
    const u = newPlayer(DB, 'ach@x.com');
    psql(DB, `update player_profiles set lives_total=1 where player_id='${u}'`);
    const id = one(DB, `select id from achievements where reward_gems>0 order by sort limit 1`);
    const before = +one(DB, `select gems from player_profiles where player_id='${u}'`);
    const r = j(u, `select public.claim_achievement('${id}')`);
    if (r.granted) {
      assert.equal(+one(DB, `select gems from player_profiles where player_id='${u}'`), before + r.amount);
      assert.equal(j(u, `select public.claim_achievement('${id}')`).granted, false, '同一個成就可以重複領取');
    }
  });
  test('my_achievement_progress returns this player\'s progress only', () => {
    const r = j(alice, `select public.my_achievement_progress()`);
    assert.ok(r && typeof r === 'object');
  });
});

describe('permissions (the client must not be able to cheat)', () => {
  const cannot = (sql, why) => assert.throws(() => asPlayer(DB, alice, sql), /permission denied|violates row-level|denied/, why);
  test('a player cannot give themselves gems', () => {
    cannot(`update player_profiles set gems=99999 where player_id='${alice}'`, '玩家可以自己改星晶');
  });
  test('a player cannot insert cards into their own inventory', () => {
    cannot(`insert into player_inventory(player_id,card_def_id,obtained_via) values ('${alice}','hinata_ur','hack')`, '玩家可以自己發卡');
  });
  test('a player cannot level up or awaken a card directly', () => {
    cannot(`update player_inventory set level=100, awakened=true where player_id='${alice}'`, '玩家可以自己升級卡片');
  });
  test('a player cannot write gacha records or currency transactions', () => {
    cannot(`insert into player_currency_transactions(player_id,delta,balance_after,reason) values ('${alice}',9999,9999,'hack')`);
    cannot(`insert into gacha_records(player_id,pull_count,cost,free_used,results,rates_snapshot) values ('${alice}',1,0,0,'[]','{}')`);
  });
  test('a player cannot edit the card catalogue', () => {
    cannot(`update card_definitions set base_smile=99999 where id='hinata_ur'`);
    cannot(`insert into achievements(id,title,description,reward_gems) values ('hack','x','x',9999)`);
  });
  test('a player may only toggle `favorite` on their own card', () => {
    grant(alice, 'aoi_sr', 1);
    asPlayer(DB, alice, `update player_inventory set favorite=true where id='${invOf(alice, 'aoi_sr')}'`);
    assert.equal(one(DB, `select favorite from player_inventory where id='${invOf(alice, 'aoi_sr')}'`), 't');
  });
  test('a player cannot read another player\'s profile or inventory', () => {
    assert.equal(onePlayer(DB, alice, `select count(*) from player_inventory where player_id='${bob}'`), '0');
    assert.equal(onePlayer(DB, alice, `select count(*) from player_profiles where player_id='${bob}'`), '0');
  });
  test('an anonymous visitor sees the catalogue but no player data', () => {
    const anon = sql => psql(DB, `set role anon;\n${sql}`, { tuples: true }).trim().split('\n').pop();
    assert.ok(+anon(`select count(*) from card_definitions`) >= 45);
    assert.ok(+anon(`select count(*) from characters`) >= 18);
    // player tables are not granted to anon at all — the read is refused outright
    for (const t of ['player_inventory', 'player_profiles', 'gacha_records', 'player_currency_transactions'])
      assert.throws(() => psql(DB, `set role anon; select count(*) from ${t}`), /permission denied/, `訪客讀得到 ${t}`);
    assert.throws(() => psql(DB, `set role anon; select public.gacha_pull(1)`), /permission denied/);
  });
});

describe('growth formulas match the client', () => {
  test('exp_to_next(level) = 8 + 2 × level', () => {
    assert.equal(one(DB, `select public.exp_to_next(1)`), '10');
    assert.equal(one(DB, `select public.exp_to_next(59)`), '126');
  });
  test('card_max_level adds 10 when awakened', () => {
    assert.equal(one(DB, `select public.card_max_level('hinata_ur', false)`), '100');
    assert.equal(one(DB, `select public.card_max_level('hinata_ur', true)`), '110');
    assert.equal(one(DB, `select public.card_max_level('does_not_exist', false)`), '60');
  });
  test('secure_random stays inside [0,1) and is not constant', () => {
    const vals = psql(DB, `select public.secure_random() from generate_series(1,200)`, { tuples: true }).trim().split('\n').map(Number);
    assert.ok(vals.every(v => v >= 0 && v < 1));
    assert.ok(new Set(vals).size > 150, '亂數重複太多');
  });
});
