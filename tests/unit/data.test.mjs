// Unit tests: card/character data, art files, seed.sql agreement, build-time security rules.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from '../helpers/load.mjs';

const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cards.json'), 'utf8'));
const seed = fs.readFileSync(path.join(ROOT, 'supabase/seed.sql'), 'utf8');
const RARITIES = ['N', 'R', 'SR', 'SSR', 'UR'];

describe('characters', () => {
  test('9 idols and 9 classmates, all with unique ids', () => {
    const idols = data.characters.filter(c => c.group === 'idol');
    const mates = data.characters.filter(c => c.group === 'classmate');
    assert.equal(idols.length, 9);
    assert.equal(mates.length, 9);
    assert.equal(new Set(data.characters.map(c => c.id)).size, data.characters.length);
  });
  test('every character has a name, kana, intro, attribute and art', () => {
    for (const c of data.characters) {
      for (const k of ['name', 'kana', 'intro', 'color']) assert.ok(c[k], `${c.id} 缺少 ${k}`);
      assert.ok(['smile', 'pure', 'cool'].includes(c.attribute), c.id);
      assert.ok(c.art && c.art.hairColor && c.art.eye, `${c.id} 缺少 art`);
    }
  });
  test('three attributes are balanced across the idols', () => {
    const n = {};
    for (const c of data.characters.filter(c => c.group === 'idol')) n[c.attribute] = (n[c.attribute] || 0) + 1;
    assert.deepEqual(n, { smile: 3, pure: 3, cool: 3 });
  });
});

describe('cards', () => {
  test('45 cards: 9 of each rarity, unique ids', () => {
    assert.equal(data.cards.length, 45);
    for (const r of RARITIES) assert.equal(data.cards.filter(c => c.rarity === r).length, 9, r);
    assert.equal(new Set(data.cards.map(c => c.id)).size, 45);
  });
  test('every card points at a real character and matches its attribute', () => {
    const byId = new Map(data.characters.map(c => [c.id, c]));
    for (const c of data.cards) {
      const ch = byId.get(c.characterId);
      assert.ok(ch, `${c.id} 角色不存在`);
      assert.equal(c.attribute, ch.attribute, `${c.id} 屬性和角色不一致`);
    }
  });
  test('card titles are non-empty and unique', () => {
    for (const c of data.cards) assert.ok(c.title && c.title.trim(), `${c.id} 沒有卡名`);
    const dup = data.cards.map(c => c.title).filter((t, i, a) => a.indexOf(t) !== i);
    assert.deepEqual(dup, [], '重複卡名: ' + dup.join(', '));
  });
  test('stats rise with rarity and the main stat follows the attribute', () => {
    const avg = r => { const s = data.cards.filter(c => c.rarity === r); return s.reduce((a, c) => a + c.smile + c.pure + c.cool, 0) / s.length; };
    for (let i = 1; i < RARITIES.length; i++) assert.ok(avg(RARITIES[i]) > avg(RARITIES[i - 1]), `${RARITIES[i]} 總值沒有高於 ${RARITIES[i - 1]}`);
    for (const c of data.cards) {
      const main = c[c.attribute], others = ['smile', 'pure', 'cool'].filter(a => a !== c.attribute).map(a => c[a]);
      assert.ok(others.every(v => main > v), `${c.id} 主屬性不是最高`);
    }
  });
  test('skills and leader skills are well formed', () => {
    const types = ['score_up', 'heal', 'judgement', 'combo'];
    for (const c of data.cards) {
      if (c.skill) {
        assert.ok(types.includes(c.skill.type), `${c.id} 技能種類 ${c.skill.type}`);
        assert.ok(c.skill.chance > 0 && c.skill.chance <= 1, `${c.id} 發動機率`);
        assert.ok(c.skill.every > 0, `${c.id} 發動間隔`);
        assert.ok(c.skill.name, `${c.id} 技能沒有名字`);
      }
      if (c.leader) {
        assert.ok(['smile', 'pure', 'cool'].includes(c.leader.attribute), c.id);
        assert.ok(c.leader.percent > 0 && c.leader.percent <= 20, `${c.id} 隊長加成 ${c.leader.percent}%`);
      }
    }
  });
  test('only SR and above carry leader skills; max level rises with rarity', () => {
    for (const c of data.cards) {
      if (c.leader) assert.ok(['UR', 'SSR', 'SR'].includes(c.rarity), `${c.id}（${c.rarity}）不該有隊長技`);
      else assert.ok(['N', 'R'].includes(c.rarity), `${c.id}（${c.rarity}）應該要有隊長技`);
      assert.ok(c.maxLevel >= 30 && c.maxLevel <= 100, `${c.id} maxLevel ${c.maxLevel}`);
    }
    const cap = r => Math.max(...data.cards.filter(c => c.rarity === r).map(c => c.maxLevel));
    assert.deepEqual(RARITIES.map(cap), [40, 60, 80, 90, 100]);
  });
  test('N cards belong to the classmates, the rest to the idols', () => {
    const group = Object.fromEntries(data.characters.map(c => [c.id, c.group]));
    for (const c of data.cards) assert.equal(group[c.characterId], c.rarity === 'N' ? 'classmate' : 'idol', `${c.id}`);
  });
});

describe('art files', () => {
  const list = d => fs.existsSync(path.join(ROOT, d)) ? fs.readdirSync(path.join(ROOT, d)) : [];
  test('all 45 cards have a drawn illustration in data/img and data/full', () => {
    const img = new Set(list('data/img')), full = new Set(list('data/full'));
    for (const c of data.cards) {
      assert.ok(img.has(`${c.id}.webp`), `data/img/${c.id}.webp 不存在`);
      assert.ok(full.has(`${c.id}.webp`), `data/full/${c.id}.webp 不存在`);
    }
  });
  test('card art is 600x800 (grid) and 768 wide (full view)', () => {
    const size = f => {
      const b = fs.readFileSync(path.join(ROOT, f));
      const tag = b.toString('ascii', 12, 16);
      if (tag === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
      if (tag === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      const bits = b.readUInt32LE(21);
      return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
    };
    for (const c of data.cards) {
      assert.deepEqual(size(`data/img/${c.id}.webp`), [600, 800], `${c.id} 卡面尺寸不對`);
      const [w, h] = size(`data/full/${c.id}.webp`);
      assert.equal(w, 768, `${c.id} 大圖寬度不對`);
      assert.ok(h > w, `${c.id} 大圖應該是直式`);
    }
  });
  test('all nine background images are present and registered', () => {
    const want = ['bg_home_wide', 'bg_home_tall', 'home_keyvisual',
      ...['smile', 'pure', 'cool'].flatMap(a => [`bg_live_${a}_wide`, `bg_live_${a}_tall`])];
    for (const n of want) {
      assert.ok(data.backgrounds[n], `cards.json 沒有登記 ${n}`);
      assert.ok(fs.existsSync(path.join(ROOT, 'data/bg', n + '.webp')), `data/bg/${n}.webp 不存在`);
    }
  });
  test('wide backgrounds are landscape and tall ones portrait', () => {
    // webp VP8L/VP8X header: read the canvas size without a decoder
    const size = f => {
      const b = fs.readFileSync(path.join(ROOT, 'data/bg', f));
      const tag = b.toString('ascii', 12, 16);
      if (tag === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
      if (tag === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      const bits = b.readUInt32LE(21);
      return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
    };
    for (const n of Object.keys(data.backgrounds)) {
      const [w, h] = size(n + '.webp');
      if (n.endsWith('_wide') || n === 'home_keyvisual') assert.ok(w > h, `${n} 應該是橫式，實際 ${w}×${h}`);
      if (n.endsWith('_tall')) assert.ok(h > w, `${n} 應該是直式，實際 ${w}×${h}`);
    }
  });
});

describe('seed.sql agrees with cards.json', () => {
  test('every character and card appears with its current name', () => {
    for (const c of data.characters) {
      assert.ok(seed.includes(`'${c.id}','${c.name}'`), `seed 缺少角色 ${c.id}`);
    }
    for (const c of data.cards) {
      assert.ok(seed.includes(`'${c.id}','${c.characterId}','${c.rarity}'`), `seed 缺少卡片 ${c.id}`);
      assert.ok(seed.includes(`,'${c.title}',`), `seed 的 ${c.id} 卡名不是「${c.title}」`);
    }
  });
  test('every insert can be re-run (on conflict do update)', () => {
    const inserts = seed.match(/^insert into/gm) || [];
    const upserts = seed.match(/on conflict/g) || [];
    assert.ok(inserts.length >= 45);
    assert.equal(inserts.length, upserts.length, '有 insert 沒有 on conflict，重跑會失敗');
  });
  test('the old idol N cards are retired, not left behind', () => {
    assert.match(seed, /delete from public\.card_definitions where id in \('hinata_n'/);
  });
  test('gen-data.mjs reproduces the committed seed.sql and cards.json byte for byte', () => {
    const before = { seed, cards: fs.readFileSync(path.join(ROOT, 'data/cards.json'), 'utf8') };
    execFileSync('node', ['gen-data.mjs'], { cwd: ROOT });
    assert.equal(fs.readFileSync(path.join(ROOT, 'supabase/seed.sql'), 'utf8'), before.seed);
    assert.equal(fs.readFileSync(path.join(ROOT, 'data/cards.json'), 'utf8'), before.cards);
  });
});

describe('achievements', () => {
  test('ids are unique and rewards are sane', () => {
    assert.ok(data.achievements.length >= 20);
    assert.equal(new Set(data.achievements.map(a => a.id)).size, data.achievements.length);
    for (const a of data.achievements) {
      assert.ok(a.title && a.desc, a.id);
      assert.ok(a.reward >= 0 && a.reward <= 200, `${a.id} 獎勵 ${a.reward}`);
      assert.ok(a.group && typeof a.sort === 'number', `${a.id} 缺少分類或排序`);
    }
  });
  test('every achievement is in seed.sql', () => {
    for (const a of data.achievements) assert.ok(seed.includes(`'${a.id}'`), `seed 缺少成就 ${a.id}`);
  });
});

describe('build security', () => {
  test('no Supabase key is baked into the shipped page', () => {
    const html = fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8');
    assert.doesNotMatch(html, /sb_secret_/, 'dist/index.html 內含 secret key');
    assert.doesNotMatch(html, /service_role/, 'dist/index.html 內含 service_role');
  });
  test('build.mjs refuses a service_role key', () => {
    const jwt = 'h.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64') + '.s';
    for (const key of ['sb_secret_abc123', jwt]) {
      assert.throws(() => execFileSync('node', ['build.mjs'], {
        cwd: ROOT, stdio: 'pipe', env: { ...process.env, SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: key },
      }), `build.mjs 沒有擋下 ${key.slice(0, 12)}…`);
    }
    execFileSync('node', ['build.mjs'], { cwd: ROOT, stdio: 'pipe' });   // restore the normal build
  });
  test('no card art or background is embedded in the page (they are served as files)', () => {
    const html = fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8');
    assert.doesNotMatch(html, /data:image\/webp;base64/);
  });
});
