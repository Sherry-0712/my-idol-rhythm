// Unit tests: BPM chart generator, chart validator, saved-chart format.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadGame, song } from '../helpers/load.mjs';

const g = loadGame();
const DIFFS = ['easy', 'normal', 'hard', 'expert'];

describe('generateBpmChart', () => {
  const songs = [song(), song({ id: 'fast', bpm: 180, duration: 150, offsetMs: 120 }), song({ id: 'slow', bpm: 72, duration: 90, offsetMs: -40 })];

  test('is deterministic for the same song and difficulty', () => {
    for (const d of DIFFS) assert.deepEqual(g.generateBpmChart(songs[0], d), g.generateBpmChart(songs[0], d));
  });

  test('every generated chart passes the playability check', () => {
    for (const s of songs) for (const d of DIFFS) {
      const c = g.generateBpmChart(s, d), chk = g.checkChart(c, s.duration);
      assert.ok(chk.ok, `${s.id}/${d}: ${chk.issues.join(', ')}`);
      assert.equal(c.totalNotes, c.notes.length);
    }
  });

  test('notes are sorted, inside the song, in lanes 0–8, and hold ends match', () => {
    for (const d of DIFFS) {
      const s = songs[1], c = g.generateBpmChart(s, d);
      for (let i = 0; i < c.notes.length; i++) {
        const n = c.notes[i];
        if (i) assert.ok(n.time >= c.notes[i - 1].time);
        assert.ok(n.lane >= 0 && n.lane <= 8 && Number.isInteger(n.lane));
        assert.ok(n.time >= 2 && n.endTime <= s.duration);
        assert.ok(Math.abs(n.endTime - (n.time + n.duration)) < 2e-4); // each field is rounded to 4 decimals separately
        if (n.type !== 'hold') assert.equal(n.duration, 0);
      }
    }
  });

  test('notes land on the beat grid (offset respected)', () => {
    const s = songs[1], beat = 60 / s.bpm, half = beat / 2;
    for (const n of g.generateBpmChart(s, 'expert').notes) {
      const k = (n.time - s.offsetMs / 1000) / half;
      assert.ok(Math.abs(k - Math.round(k)) < 1e-3, `note at ${n.time} is off-grid`);
    }
  });

  test('harder difficulties have more notes', () => {
    const counts = DIFFS.map(d => g.generateBpmChart(songs[0], d).notes.length);
    for (let i = 1; i < counts.length; i++) assert.ok(counts[i] > counts[i - 1], counts.join(' < '));
  });

  test('easy has no double notes; expert has some', () => {
    assert.equal(g.generateBpmChart(songs[0], 'easy').notes.filter(n => n.type === 'double').length, 0);
    assert.ok(g.generateBpmChart(songs[0], 'expert').notes.some(n => n.type === 'double'));
  });

  test('a different song id gives a different chart', () => {
    const a = g.generateBpmChart(song({ id: 'a' }), 'hard').notes.map(n => n.lane).join('');
    const b = g.generateBpmChart(song({ id: 'b' }), 'hard').notes.map(n => n.lane).join('');
    assert.notEqual(a, b);
  });
});

describe('checkChart', () => {
  const note = (id, time, lane, extra = {}) => ({ noteId: id, time, lane, type: 'tap', duration: 0, endTime: time, difficulty: 'easy', ...extra });
  const chart = notes => ({ songId: 's', difficulty: 'easy', bpm: 120, offset: 0, totalNotes: notes.length, chartVersion: 1, origin: 'manual', notes });

  test('finds lane out of range, past the end, overlap and 3-finger chords', () => {
    const c = chart([
      note(1, 1, 9),
      note(2, 2, 0, { type: 'hold', duration: 1, endTime: 3 }),
      note(3, 2.5, 0),
      note(4, 5, 1), note(5, 5, 2), note(6, 5, 3),
      note(7, 200, 4),
    ]);
    const r = g.checkChart(c, 100);
    assert.equal(r.ok, false);
    const all = r.issues.join('\n');
    assert.match(all, /#1 軌道超出範圍/);
    assert.match(all, /#3 與同軌音符重疊/);
    assert.match(all, /同時需要 3 隻手指以上/);
    assert.match(all, /#7 超出歌曲時間/);
  });

  test('rejects too short holds', () => {
    const r = g.checkChart(chart([note(1, 1, 0, { type: 'hold', duration: 0.1, endTime: 1.1 })]), 10);
    assert.match(r.issues.join(), /長按時間不合理/);
  });

  test('clean chart is ok and gets a star rating between 1 and 12', () => {
    const r = g.checkChart(chart([note(1, 1, 0), note(2, 2, 4), note(3, 3, 8)]), 10);
    assert.ok(r.ok);
    assert.ok(r.stars >= 1 && r.stars <= 12);
  });
});

describe('markSimultaneous', () => {
  test('two notes at once become double, three become multi, holds stay holds', () => {
    const n = (t, lane, type = 'tap') => ({ time: t, lane, type });
    const two = [n(1, 0), n(1, 8)]; g.markSimultaneous(two);
    assert.deepEqual(two.map(x => x.type), ['double', 'double']);
    const three = [n(2, 0), n(2, 4, 'hold'), n(2, 8)]; g.markSimultaneous(three);
    assert.deepEqual(three.map(x => x.type), ['multi', 'hold', 'multi']);
  });
});

describe('saved chart format', () => {
  test('chartToRecord → recordToChart keeps every note (ms precision)', () => {
    const c = g.generateBpmChart(song(), 'expert');
    const back = g.recordToChart(g.chartToRecord(c, 1));
    assert.equal(back.notes.length, c.notes.length);
    c.notes.forEach((n, i) => {
      const m = back.notes[i];
      assert.equal(m.lane, n.lane);
      assert.equal(m.type, n.type);
      assert.ok(Math.abs(m.time - n.time) <= 0.00051); // the saved format stores whole milliseconds
      assert.ok(Math.abs(m.duration - n.duration) <= 0.00051); // the saved format stores whole milliseconds
    });
    assert.equal(back.notes[0].noteId, 1);
  });

  test('getChart prefers a saved chart, else the BPM chart, else null', () => {
    const s = song({ id: 'gc' });
    g.State.charts = new Map();
    assert.equal(g.getChart(s, 'easy').saved, false);
    assert.equal(g.getChart({ ...s, bpm: 0 }, 'easy'), null);
    const rec = g.chartToRecord(g.generateBpmChart(s, 'hard'), 1);
    rec.id = 'gc|easy'; rec.difficulty = 'easy';
    g.State.charts.set('gc|easy', rec);
    const got = g.getChart(s, 'easy');
    assert.equal(got.saved, true);
    assert.equal(got.chart.notes.length, rec.notes.length);
  });
});
