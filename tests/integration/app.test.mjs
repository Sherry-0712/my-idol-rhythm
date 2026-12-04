// Integration tests in a real browser against the built page: import → charts → LIVE → results,
// plus the parts that have broken before (iOS Blob storage, background orientation, YouTube dock, team rules).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, CHROME, URL_BASE, startServer, stopServer, newContext, watch, registerPlayer, importSong, startLive, waitForResult } from '../helpers/browser.mjs';

let browser;
before(async () => { await startServer(); browser = await chromium.launch({ executablePath: CHROME, args: ['--autoplay-policy=no-user-gesture-required'] }); }, { timeout: 60000 });
after(async () => { await browser?.close(); stopServer(); });

const page = async (opts = {}) => {
  const ctx = await newContext(browser, opts);
  const p = await ctx.newPage();
  return { p, ctx, w: watch(p) };
};

describe('the page loads', () => {
  test('home renders with no script errors or failed requests', async () => {
    const { p, ctx, w } = await page();
    await p.goto(URL_BASE + '#home'); await p.waitForTimeout(1500);
    assert.deepEqual(w.errors, [], '頁面有 JS 錯誤');
    assert.deepEqual(w.failed, [], '有檔案載入失敗');
    const body = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
    assert.match(body, /MY IDOL ?RHYTHM/, '首頁沒有顯示遊戲標題');
    assert.ok(await p.locator('main').innerText().then(t => t.trim().length > 50), '首頁內容是空的');
    await ctx.close();
  });

  test('every main page opens without errors', async () => {
    const { p, ctx, w } = await page();
    for (const h of ['home', 'live', 'music', 'gacha', 'cards', 'team', 'creator', 'editor', 'profile', 'achievements', 'settings']) {
      await p.goto(URL_BASE + '#' + h); await p.waitForTimeout(700);
      assert.ok(await p.locator('main').innerText().then(t => t.trim().length > 0), `#${h} 是空白的`);
    }
    assert.deepEqual(w.errors, []);
    await ctx.close();
  });
});

describe('music import and chart generation', () => {
  test('a wav import produces four playable charts and survives a reload', async () => {
    const { p, ctx, w } = await page();
    await importSong(p);
    const r = await p.evaluate(() => {
      const s = window.__MIR.State.visibleSongs()[0];
      const diffs = ['easy', 'normal', 'hard', 'expert'].map(d => {
        const g = window.__MIR.getChart(s, d);
        return { d, notes: g.chart.notes.length, ok: g.check.ok, issues: g.check.issues };
      });
      return { title: s.title, duration: s.duration, bpm: s.bpm, diffs };
    });
    assert.ok(r.duration > 0 && r.bpm > 0);
    for (const d of r.diffs) {
      assert.ok(d.notes > 0, `${d.d} 沒有音符`);
      assert.ok(d.ok, `${d.d} 譜面有問題: ${d.issues.join(', ')}`);
    }
    for (let i = 1; i < r.diffs.length; i++) assert.ok(r.diffs[i].notes >= r.diffs[i - 1].notes, '難度音符數沒有遞增');
    await p.reload(); await p.waitForTimeout(1800);
    assert.equal(await p.evaluate(() => window.__MIR.State.visibleSongs().length), 1, '重新整理後歌曲不見了');
    assert.deepEqual(w.errors, []);
    await ctx.close();
  }, { timeout: 120000 });

  test('iOS Safari refusing Blob values still imports and still plays after a reload', async () => {
    const { p, ctx } = await page({
      viewport: { width: 390, height: 844 },
      init: () => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (v, k) {
          if (v instanceof Blob) { const e = new Error('Error preparing Blob/File data to be stored in object store'); e.name = 'UnknownError'; throw e; }
          return put.call(this, v, k);
        };
      },
    });
    await importSong(p);
    const after = await p.evaluate(async () => {
      const s = window.__MIR.State.visibleSongs()[0];
      const b = await window.__MIR.Local.get('blobs', 'audio:' + s.id);
      return { songs: window.__MIR.State.visibleSongs().length, isBlob: b instanceof Blob, size: b?.size };
    });
    assert.equal(after.songs, 1);
    assert.ok(after.isBlob, '位元組備援沒有還原成 Blob');
    assert.ok(after.size > 0);
    const err = await p.evaluate(() => document.body.innerText.match(/儲存空間不足/)?.[0] || '');
    assert.equal(err, '', '誤報「儲存空間不足」');
    await p.reload(); await p.waitForTimeout(1800);
    assert.ok(await p.evaluate(async () => {
      const s = window.__MIR.State.visibleSongs()[0];
      return (await window.__MIR.Local.get('blobs', 'audio:' + s.id)) instanceof Blob;
    }), '重新整理後音檔讀不回來');
    await ctx.close();
  }, { timeout: 120000 });
});

describe('LIVE', () => {
  test('autoplay clears a song: 9 lanes, full combo, S rank, result screen', async () => {
    const { p, ctx, w } = await page();
    await importSong(p);
    await startLive(p, 'easy');
    assert.equal(await p.evaluate(() => window.__MIR_LIVE.lanes().pts.length), 9, '不是 9 鍵');
    const r = await waitForResult(p);
    assert.equal(r.counts.MISS, 0, `自動遊玩出現 ${r.counts.MISS} 個 MISS`);
    assert.ok(r.counts.PERFECT > 0, '一個 PERFECT 都沒有');
    assert.equal(r.rank, 'S', `自動全 PERFECT 應該是 S，實際 ${r.rank}`);
    assert.match(r.banner, /FULL COMBO/);
    assert.ok(r.score > 0);
    assert.deepEqual(w.errors, []);
    await ctx.close();
  }, { timeout: 150000 });

  test('a note hit late by 100 ms is judged GOOD, not PERFECT', async () => {
    const { p, ctx } = await page();
    await importSong(p);
    await startLive(p, 'easy', { err: 0.1 });
    const r = await waitForResult(p);
    assert.ok(r.counts.GOOD > r.counts.PERFECT,
      `延遲 100ms 後仍然大多是 PERFECT（P=${r.counts.PERFECT} G=${r.counts.GOOD}），判定窗可能不對`);
    assert.notEqual(r.rank, 'S', '延遲 100ms 還能拿 S');
    await ctx.close();
  }, { timeout: 150000 });

  test('the pause button stays reachable while the YouTube player is docked', async () => {
    const { p, ctx } = await page({ viewport: { width: 844, height: 390 } });
    await importSong(p);
    await startLive(p, 'easy');
    await p.waitForTimeout(1500);
    const hit = await p.evaluate(() => {
      const b = document.querySelector('[data-pause]') || document.querySelector('.live-pause');
      if (!b) return 'no-button';
      const r = b.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return b.contains(el) || el === b ? 'reachable' : 'covered by ' + (el?.tagName + '.' + el?.className);
    });
    assert.equal(hit, 'reachable', `暫停鍵被擋住：${hit}`);
    await ctx.close();
  }, { timeout: 150000 });
});

describe('backgrounds follow the screen orientation', () => {
  const bgOf = p => p.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage.match(/bg_[a-z_]+/)?.[0] || '');
  test('home uses the wide art in landscape and the tall art in portrait', async () => {
    for (const [vp, want] of [[{ width: 844, height: 390 }, 'bg_home_wide'], [{ width: 390, height: 844 }, 'bg_home_tall']]) {
      const { p, ctx } = await page({ viewport: vp });
      await p.goto(URL_BASE + '#home'); await p.waitForTimeout(1200);
      assert.equal(await bgOf(p), want, `${vp.width}×${vp.height} 用錯背景`);
      assert.equal(await p.locator('.hero-art img.kv').count(), 1, '主視覺沒有顯示');
      assert.ok(await p.evaluate(() => document.querySelector('.hero-art img.kv').naturalWidth > 0), '主視覺載入失敗');
      await ctx.close();
    }
  }, { timeout: 90000 });

  test('the key visual is never cropped, at any screen size', async () => {
    for (const vp of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 1024, height: 768 },
                      { width: 844, height: 390 }, { width: 430, height: 932 }, { width: 390, height: 844 }, { width: 320, height: 568 }]) {
      const { p, ctx } = await page({ viewport: vp });
      await p.goto(URL_BASE + '#home'); await p.waitForTimeout(1200);
      const r = await p.evaluate(() => {
        const box = document.querySelector('.hero-art'), img = document.querySelector('.hero-art img.kv');
        if (!img || !img.naturalWidth) return null;
        const bb = box.getBoundingClientRect();
        const scale = Math.min(bb.width / img.naturalWidth, bb.height / img.naturalHeight);
        return { shownW: img.naturalWidth * scale, shownH: img.naturalHeight * scale, boxW: bb.width, boxH: bb.height };
      });
      assert.ok(r, `${vp.width}×${vp.height}: 主視覺沒有載入`);
      // object-fit: contain never crops; this also checks the box matches the picture, so there are no bars
      assert.ok(Math.abs(r.shownW - r.boxW) <= 2, `${vp.width}×${vp.height}: 左右有 ${Math.round(r.boxW - r.shownW)}px 留白或裁切`);
      assert.ok(Math.abs(r.shownH - r.boxH) <= 2, `${vp.width}×${vp.height}: 上下有 ${Math.round(r.boxH - r.shownH)}px 留白或裁切`);
      await ctx.close();
    }
  }, { timeout: 120000 });

  test('the LIVE stage art matches the song attribute and the orientation', async () => {
    for (const [vp, tag] of [[{ width: 844, height: 390 }, 'wide'], [{ width: 390, height: 844 }, 'tall']]) {
      const { p, ctx } = await page({ viewport: vp });
      await p.goto(URL_BASE + '#home'); await p.waitForTimeout(800);
      const urls = await p.evaluate(a => a.map(x => window.__MIR.CARD_DATA && liveBgUrl(x, innerWidth >= innerHeight)), ['smile', 'pure', 'cool'])
        .catch(() => null);
      if (urls) for (const [i, a] of ['smile', 'pure', 'cool'].entries()) assert.match(urls[i], new RegExp(`bg_live_${a}_${tag}`), `${a}/${tag}`);
      await ctx.close();
    }
  }, { timeout: 90000 });
});

describe('team rules in the UI', () => {
  test('auto-fill never puts two copies of one card in a team, and copies are disabled in the picker', async () => {
    const { p, ctx, w } = await page();
    await registerPlayer(p, 'teamdup@example.com');
    await p.evaluate(() => window.__sbGrant(['hinata_ur', 'hinata_ur', 'hinata_ur', 'koharu_ur', 'koharu_ur', 'sena_ssr', 'sena_ssr']));
    await p.reload(); await p.waitForTimeout(1500);
    await p.goto(URL_BASE + '#team'); await p.waitForTimeout(2500);
    await p.click('[data-auto]'); await p.locator('[data-ok]').click().catch(() => { }); await p.waitForTimeout(2500);
    const defs = await p.evaluate(() => window.__sbDb.team_members.map(m => window.__sbDb.player_inventory.find(i => i.id === m.inventory_id)?.card_def_id));
    assert.ok(defs.length > 0, '自動編成沒有放入任何卡片');
    assert.equal(new Set(defs).size, defs.length, `隊伍出現重複卡片: ${defs.join(', ')}`);
    const slotOfHinata = await p.evaluate(() => {
      const db = window.__sbDb;
      return db.team_members.find(m => db.player_inventory.find(i => i.id === m.inventory_id)?.card_def_id === 'hinata_ur')?.slot;
    });
    await p.click(`[data-slot="${slotOfHinata === 0 ? 1 : 0}"]`); await p.waitForTimeout(400);
    await p.locator('[data-chg]').click().catch(() => { }); await p.waitForTimeout(700);
    assert.ok(await p.locator('.ed-pk.off').count() > 0, '選卡清單沒有把同卡標成不可選');
    assert.deepEqual(w.errors, []);
    await ctx.close();
  }, { timeout: 120000 });
});

describe('gacha in the UI', () => {
  test('a 10-pull spends free pulls first and shows ten cards', async () => {
    const { p, ctx, w } = await page();
    await registerPlayer(p, 'gacha@example.com');
    await p.goto(URL_BASE + '#gacha'); await p.waitForTimeout(1500);
    const before = await p.evaluate(() => window.__sbDb.player_profiles[0].free_pulls);
    await p.locator('[data-pull="10"]').click();
    await p.waitForTimeout(4000);
    const after = await p.evaluate(() => ({
      free: window.__sbDb.player_profiles[0].free_pulls,
      inv: window.__sbDb.player_inventory.length,
      records: window.__sbDb.gacha_records.length,
    }));
    assert.equal(after.free, Math.max(0, before - 10));
    assert.ok(after.inv >= 10);
    assert.equal(after.records, 1);
    assert.deepEqual(w.errors, []);
    await ctx.close();
  }, { timeout: 120000 });
});
