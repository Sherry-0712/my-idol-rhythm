// Unit tests: core helpers, judgement/score rules, card growth, team power, backgrounds, storage helpers.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from '../helpers/load.mjs';

const g = loadGame();

describe('core helpers', () => {
  test('player level EXP curve', () => {
    assert.equal(g.expToNext(1), 100);
    assert.equal(g.expToNext(2), 140);
    assert.equal(g.expToNext(10), 460);
  });
  test('stamina regenerates one point per interval and stops at the max', () => {
    const t0 = 1_000_000;
    const p = { ...g.defaultProfile(), stamina: 10, staminaAt: t0 };
    assert.deepEqual({ ...g.liveStamina(p, t0) }, { value: 10, nextIn: g.STAMINA_MS });
    assert.equal(g.liveStamina(p, t0 + g.STAMINA_MS * 3 + 5).value, 13);
    assert.equal(g.liveStamina(p, t0 + g.STAMINA_MS * 999).value, g.STAMINA_MAX);
    assert.equal(g.liveStamina(p, t0 + g.STAMINA_MS * 999).nextIn, 0);
  });
  test('esc escapes HTML', () => {
    assert.equal(g.esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
    assert.equal(g.esc(null), '');
  });
  test('formatting and small utils', () => {
    assert.equal(g.fmtTime(75), '1:15');
    assert.equal(g.fmtTime(5), '0:05');
    assert.match(g.fmtBytes(1536), /1\.5 KB/);
    assert.match(g.fmtBytes(5 * 1024 * 1024), /5(\.0)? MB/);
    assert.equal(g.clamp(5, 0, 3), 3);
    assert.equal(g.clamp(-1, 0, 3), 0);
    assert.equal(g.extOf('Song.MP3'), 'mp3');
    assert.equal(g.extOf('noext'), '');
  });
  test('uid is unique', () => {
    const s = new Set(Array.from({ length: 500 }, () => g.uid()));
    assert.equal(s.size, 500);
  });
});

describe('judgement and score rules', () => {
  test('judge windows: PERFECT ±40ms, GREAT ±80ms, GOOD ±120ms, BAD ±160ms, else MISS', () => {
    assert.equal(g.judgeIndex(0), 0);
    assert.equal(g.judgeIndex(0.040), 0);
    assert.equal(g.judgeIndex(0.041), 1);
    assert.equal(g.judgeIndex(0.080), 1);
    assert.equal(g.judgeIndex(0.12), 2);
    assert.equal(g.judgeIndex(0.16), 3);
    assert.equal(g.judgeIndex(0.161), 4);
  });
  test('windows are strictly increasing and multipliers strictly decreasing', () => {
    for (let i = 1; i < g.WIN.length; i++) assert.ok(g.WIN[i] > g.WIN[i - 1]);
    for (let i = 1; i < g.JMULT.length; i++) assert.ok(g.JMULT[i] < g.JMULT[i - 1]);
    assert.equal(g.JMULT[4], 0);
  });
  test('combo multiplier steps', () => {
    assert.equal(g.comboMult(0), 1);
    assert.equal(g.comboMult(50), 1);
    assert.equal(g.comboMult(51), 1.1);
    assert.equal(g.comboMult(201), 1.2);
    assert.equal(g.comboMult(5000), 1.35);
  });
  test('rank thresholds', () => {
    assert.equal(g.rankOf(1_000_000), 'S');
    assert.equal(g.rankOf(900_000), 'S');
    assert.equal(g.rankOf(899_999), 'A');
    assert.equal(g.rankOf(600_000), 'B');
    assert.equal(g.rankOf(450_000), 'C');
    assert.equal(g.rankOf(0), 'D');
  });
});

describe('card growth (must mirror supabase/schema.sql)', () => {
  const ur = g.CARD_BY_ID.get('hinata_ur');
  test('EXP to next card level = 8 + 2 × level (same as public.exp_to_next)', () => {
    assert.equal(g.cardExpToNext(1), 10);
    assert.equal(g.cardExpToNext(59), 126);
  });
  test('awakening adds 10 levels', () => {
    assert.equal(g.maxLevelOf(ur), 100);
    assert.equal(g.maxLevelOf(ur, { awakened: true }), 110);
    assert.equal(g.maxLevelOf(null), 60);
  });
  test('stats: Lv.1 = base, max level = +50%, awakened = +10%', () => {
    assert.deepEqual({ ...g.cardStats(ur) }, { smile: ur.smile, pure: ur.pure, cool: ur.cool });
    assert.equal(g.cardStats(ur, { level: 100 }).smile, Math.round(ur.smile * 1.5));
    assert.equal(g.cardStats(ur, { level: 1, awakened: true }).smile, Math.round(ur.smile * 1.1));
  });
  test('skill level: +3% chance per level (capped at 90%), +15% effect per level', () => {
    assert.equal(g.skillChance({ chance: 0.3 }, 1), 0.3);
    assert.ok(Math.abs(g.skillChance({ chance: 0.3 }, 8) - 0.51) < 1e-9);
    assert.equal(g.skillChance({ chance: 0.85 }, 8), 0.9);
    assert.equal(g.skillPower(1), 1);
    assert.ok(Math.abs(g.skillPower(8) - 2.05) < 1e-9);
  });
  test('skill text for every official card', () => {
    for (const c of g.CARD_DATA.cards) {
      const t = g.skillEffectText(c.skill, 1);
      if (!c.skill) assert.equal(t, '無技能');
      else assert.match(t, /機率：/, c.id);
    }
  });
});

describe('team power', () => {
  const inv = (id, card, extra = {}) => ({ id, card_def_id: card, level: 1, awakened: false, skill_level: 1, ...extra });
  test('same-attribute cards get +10% and the leader skill boosts its attribute', () => {
    const smileCard = g.CARD_BY_ID.get('hinata_ur'), coolCard = g.CARD_BY_ID.get('sena_ur');
    g.__ctx.Auth.inventory = [inv('a', 'hinata_ur'), inv('b', 'sena_ur')];
    const team = { members: [null, null, null, null, 'a', 'b', null, null, null], leader_slot: 4 };
    const tp = g.teamPower(team, 'smile');
    const lead = 1 + smileCard.leader.percent / 100;
    assert.equal(tp.perCard[4].value, Math.round(smileCard.smile * 1.1 * lead));
    assert.equal(tp.perCard[5].value, Math.round(coolCard.smile * lead));
    assert.equal(tp.perCard.filter(Boolean).length, 2);
    assert.ok(tp.mult > 1);
  });
  test('no team gives zero appeal and ×1', () => {
    const tp = g.teamPower(null, 'cool');
    assert.equal(tp.appeal, 0);
    assert.equal(tp.mult, 1);
  });
});

describe('backgrounds', () => {
  test('LIVE background follows the screen orientation', () => {
    for (const a of ['smile', 'pure', 'cool']) {
      assert.match(g.liveBgUrl(a, true), new RegExp(`bg_live_${a}_wide\\.webp\\?v=`));
      assert.match(g.liveBgUrl(a, false), new RegExp(`bg_live_${a}_tall\\.webp\\?v=`));
    }
  });
  test('unknown attribute falls back to smile', () => {
    assert.match(g.liveBgUrl('weird', true), /bg_live_smile_wide/);
  });
  test('missing orientation falls back to the other one, and none gives empty', () => {
    const only = loadGame({ data: { backgrounds: { bg_live_cool_tall: 'x1' } } });
    assert.equal(only.liveBgUrl('cool', true), 'img/bg/bg_live_cool_tall.webp?v=x1');
    assert.equal(only.liveBgUrl('pure', true), '');
    assert.equal(only.bgUrl('home_keyvisual'), '');
  });
  test('home key visual is registered', () => {
    assert.match(g.bgUrl('home_keyvisual'), /home_keyvisual\.webp\?v=/);
  });
});

describe('storage helpers', () => {
  test('unpackBlob restores the iOS byte fallback and leaves other values alone', async () => {
    const bytes = new TextEncoder().encode('hello').buffer;
    const b = g.unpackBlob({ __ab: bytes, type: 'audio/mpeg' });
    assert.ok(b instanceof Blob);
    assert.equal(b.type, 'audio/mpeg');
    assert.equal(await b.text(), 'hello');
    const plain = { a: 1 };
    assert.equal(g.unpackBlob(plain), plain);
    assert.equal(g.unpackBlob(null), null);
  });
  test('storageErrorText: quota vs other errors', async () => {
    const q = await g.storageErrorText({ name: 'QuotaExceededError' }, '音樂檔');
    assert.match(q, /儲存空間不足/);
    const o = await g.storageErrorText({ name: 'UnknownError', message: 'Blob' }, '音樂檔');
    assert.doesNotMatch(o, /儲存空間不足/);
    assert.match(o, /UnknownError/);
  });
});
