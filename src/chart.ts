// ===== Charts: data format, BPM beat-chart generator, validator =====
// PHASE 2 ships the BPM beat chart (also used by YouTube mode in PHASE 3).
// PHASE 4 adds audio-analysis charts with the same format.

type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';
type NoteType = 'tap' | 'hold' | 'double' | 'multi' | 'special';
type ChartOrigin = 'bpm' | 'audio' | 'manual';

interface Note {
  noteId: number;
  time: number;      // seconds on the song timeline
  lane: number;      // 0 (left) … 8 (right)
  type: NoteType;
  duration: number;  // seconds, 0 for non-hold
  endTime: number;   // time + duration
  difficulty: Difficulty;
}
interface Chart {
  songId: string;
  difficulty: Difficulty;
  bpm: number;
  offset: number;    // ms
  totalNotes: number;
  chartVersion: number;
  origin: ChartOrigin;
  notes: Note[];
}
interface ChartCheck { ok: boolean; issues: string[]; nps: number; stars: number; holds: number; doubles: number; }

const DIFFS: Difficulty[] = ['easy', 'normal', 'hard', 'expert'];
const DIFF_LABEL: Record<Difficulty, string> = { easy: 'EASY', normal: 'NORMAL', hard: 'HARD', expert: 'EXPERT' };
const BPM_CHART_VERSION = 1;

const DIFF_PARAMS: Record<Difficulty, { p: [number, number, number, number]; eighth: number; dbl: number; hold: number; holdBeats: number[]; minGap: number }> = {
  //            beat positions in bar: 1     2     3     4
  easy:   { p: [1.0, 0.15, 0.8, 0.15], eighth: 0,    dbl: 0,    hold: 0.07, holdBeats: [2],    minGap: 0.42 },
  normal: { p: [1.0, 0.6, 1.0, 0.6],   eighth: 0,    dbl: 0.14, hold: 0.09, holdBeats: [1, 2], minGap: 0.28 },
  hard:   { p: [1.0, 0.92, 1.0, 0.92], eighth: 0.32, dbl: 0.22, hold: 0.11, holdBeats: [1, 2], minGap: 0.17 },
  expert: { p: [1.0, 1.0, 1.0, 1.0],   eighth: 0.66, dbl: 0.3,  hold: 0.13, holdBeats: [1, 2], minGap: 0.11 },
};

function hashStr(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry32(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** Deterministic: the same song + BPM + offset + difficulty always gives the same chart */
function generateBpmChart(s: Song, diff: Difficulty): Chart {
  const bpm = s.bpm!, beat = 60 / bpm, off = s.offsetMs / 1000;
  const P = DIFF_PARAMS[diff];
  const rng = mulberry32(hashStr(`${s.id}|${diff}|${bpm}|${s.offsetMs}|${BPM_CHART_VERSION}`));
  const startT = Math.max(2.0, (s.ytStart || 0) + 2), endT = s.duration - 1.5;
  let k0 = Math.ceil((startT - off) / beat); k0 = Math.ceil(k0 / 4) * 4;
  const kEnd = Math.floor((endT - off) / beat);
  const busy = new Array(9).fill(-1);       // lane occupied until (hold tails)
  const lastHit = new Array(9).fill(-99);
  let holdEnd = -1, holdSide = -1;          // an active hold occupies one hand
  let side = rng() < 0.5 ? 0 : 1;           // 0 = left hand lanes 0-4, 1 = right hand 4-8
  let lastT = -99, lastLane = 4;
  const raw: { t: number; lane: number; dur: number }[] = [];
  const free = (l: number, t: number) => busy[l] < t - 0.05 && t - lastHit[l] >= Math.max(P.minGap * 1.6, 0.2);
  const pickSideLane = (sd: number, t: number): number => {
    const lanes = sd === 0 ? [0, 1, 2, 3] : [5, 6, 7, 8];
    if (t - lastT > beat * 1.5 && rng() < 0.18) lanes.push(4);
    const cand = lanes.filter(l => free(l, t) && l !== lastLane);
    if (!cand.length) return -1;
    cand.sort((a, b) => Math.abs(a - lastLane) - Math.abs(b - lastLane));   // prefer near moves (stairs)
    return cand[Math.floor(Math.pow(rng(), 1.6) * cand.length)];
  };

  const totalBars = Math.max(1, Math.floor((kEnd - k0) / 4));
  for (let k = k0; k <= kEnd; k++) {
    const bar = Math.floor((k - k0) / 4), pos = (k - k0) % 4;
    const edge = bar < 2 || bar >= totalBars - 2;                     // intro / outro: lighter
    const phrase = Math.floor(bar / 4);
    const hype = !edge && (phrase % 4 === 2 || phrase % 4 === 3);     // pseudo-chorus without analysis
    const subs = [0, 0.5];
    for (const sub of subs) {
      const t = off + (k + sub) * beat;
      if (t < startT || t > endT) continue;
      let pr = sub === 0 ? P.p[pos] : P.eighth;
      if (sub === 0 && pos === 0) pr = 1;
      else pr *= edge ? 0.45 : hype ? 1.2 : 1;
      if (sub === 0.5 && edge) pr *= 0.3;
      if (rng() >= pr) continue;
      if (t - lastT < P.minGap - 1e-6) continue;
      const holdActive = holdEnd > t + 0.01;
      // double (symmetric pair) on strong beats, never during a hold
      const holdNear = holdEnd > t - 0.06;   // a hold ending right now still occupies a hand
      if (!holdNear && sub === 0 && (pos === 0 || pos === 2) && rng() < P.dbl * (hype ? 1.4 : 1) && !edge) {
        const l = Math.floor(rng() * 4), r = 8 - l;
        if (free(l, t) && free(r, t)) {
          raw.push({ t, lane: l, dur: 0 }, { t, lane: r, dur: 0 });
          lastHit[l] = lastHit[r] = t; lastT = t; lastLane = rng() < 0.5 ? l : r; continue;
        }
      }
      // pick hand: alternate when fast, keep the free hand during holds
      if (holdActive) side = 1 - holdSide;
      else if (t - lastT < beat * 0.99 || rng() < 0.55) side = 1 - side;
      const lane = pickSideLane(side, t);
      if (lane < 0) continue;
      let dur = 0;
      if (!holdActive && sub === 0 && !edge && rng() < P.hold) {
        dur = P.holdBeats[Math.floor(rng() * P.holdBeats.length)] * beat;
        if (t + dur > endT) dur = 0;
      }
      raw.push({ t, lane, dur });
      lastHit[lane] = t; lastT = t; lastLane = lane;
      if (dur) { busy[lane] = t + dur; holdEnd = t + dur; holdSide = lane < 4 ? 0 : lane > 4 ? 1 : side; }
    }
  }
  raw.sort((a, b) => a.t - b.t || a.lane - b.lane);
  const notes: Note[] = raw.map((n, i) => ({ noteId: i + 1, time: +n.t.toFixed(4), lane: n.lane, type: n.dur ? 'hold' : 'tap', duration: +n.dur.toFixed(4), endTime: +(n.t + n.dur).toFixed(4), difficulty: diff }));
  markSimultaneous(notes);
  return { songId: s.id, difficulty: diff, bpm, offset: s.offsetMs, totalNotes: notes.length, chartVersion: BPM_CHART_VERSION, origin: 'bpm', notes };
}

function markSimultaneous(notes: Note[]) {
  for (let i = 0; i < notes.length;) {
    let j = i; while (j + 1 < notes.length && Math.abs(notes[j + 1].time - notes[i].time) < 0.002) j++;
    const n = j - i + 1;
    if (n >= 2) for (let k = i; k <= j; k++) if (notes[k].type !== 'hold') notes[k].type = n === 2 ? 'double' : 'multi';
    i = j + 1;
  }
}

/** Playability checks (spec 8.6) */
function checkChart(c: Chart, duration: number): ChartCheck {
  const issues: string[] = [];
  const ns = c.notes;
  let holds = 0, doubles = 0;
  const laneEnd = new Array(9).fill(-1);
  for (let i = 0; i < ns.length; i++) {
    const n = ns[i];
    if (n.lane < 0 || n.lane > 8) issues.push(`#${n.noteId} 軌道超出範圍`);
    if (n.time < 0 || n.endTime > duration) issues.push(`#${n.noteId} 超出歌曲時間`);
    if (n.type === 'hold') { holds++; if (n.duration < 0.2 || n.duration > 8) issues.push(`#${n.noteId} 長按時間不合理`); }
    if (n.type === 'double') doubles++;
    if (n.time < laneEnd[n.lane] + 0.05) issues.push(`#${n.noteId} 與同軌音符重疊`);
    laneEnd[n.lane] = Math.max(laneEnd[n.lane], n.endTime);
    let simul = 0; for (const m of ns) if (m.time <= n.time + 0.002 && m.endTime >= n.time - 0.002 && m !== n) simul++;
    if (simul >= 2) issues.push(`#${n.noteId} 同時需要 3 隻手指以上`);
  }
  const span = ns.length ? Math.max(1, ns[ns.length - 1].time - ns[0].time) : 1;
  const nps = ns.length / span;
  let peak = 0;
  for (let i = 0, j = 0; i < ns.length; i++) { while (ns[i].time - ns[j].time > 2) j++; peak = Math.max(peak, (i - j + 1) / 2); }
  if (peak > 14) issues.push(`局部密度過高（${peak.toFixed(1)} 音符/秒）`);
  const stars = clamp(Math.round(nps * 1.9 + peak * 0.25), 1, 12);
  return { ok: issues.length === 0, issues: [...new Set(issues)].slice(0, 20), nps, stars, holds, doubles };
}

// ---------------------------------------------------------------------------------------------
// PHASE 4: audio-driven charts
const AUDIO_CHART_VERSION = 1;
const AUDIO_PARAMS: Record<Difficulty, { nps: number; subs: number[]; minGap: number; cap: number; dbl: number; hold: number; holdMinBeats: number }> = {
  easy:   { nps: 0.95, subs: [0],                minGap: 0.36, cap: 4,  dbl: 0,    hold: 0.30, holdMinBeats: 2 },
  normal: { nps: 1.75, subs: [0, 0.5],           minGap: 0.22, cap: 8,  dbl: 0.32, hold: 0.32, holdMinBeats: 1.5 },
  hard:   { nps: 2.9,  subs: [0, 0.5],           minGap: 0.15, cap: 8,  dbl: 0.42, hold: 0.36, holdMinBeats: 1 },
  expert: { nps: 4.3,  subs: [0, 0.25, 0.5, 0.75], minGap: 0.1, cap: 16, dbl: 0.5,  hold: 0.4,  holdMinBeats: 1 },
};
const SECTION_FACTOR: Record<string, number> = { intro: 0.55, verse: 0.9, chorus: 1.3, break: 0.5, outro: 0.55 };

/** Notes follow real onsets: candidates on the beat grid are scored by the nearest detected onset, then each bar keeps
 *  a quota set by difficulty × section energy (chorus denser, intro/outro lighter). */
function generateAudioChart(s: Song, a: Analysis, diff: Difficulty, density = 1): Chart {
  const P = a.period, A = AUDIO_PARAMS[diff];
  const rng = mulberry32(hashStr(`${s.id}|${diff}|${density}|audio|${AUDIO_CHART_VERSION}|${a.analyzedAt}`));
  const on = a.onsets;                                  // sorted [ms, strength, low]
  const onsetNear = (t: number, w: number) => {        // strongest onset within ±w seconds
    let lo = 0, hi = on.length; const ms = (t - w) * 1000; while (lo < hi) { const m = (lo + hi) >> 1; if (on[m][0] < ms) lo = m + 1; else hi = m; }
    let best: number[] | null = null; for (let i = lo; i < on.length && on[i][0] <= (t + w) * 1000; i++) if (!best || on[i][1] > best[1]) best = on[i];
    return best;
  };
  const energyAt = (t: number) => a.energy[Math.min(a.energy.length - 1, Math.max(0, Math.round(t * 20)))] || 0;
  const startT = 1.5, endT = s.duration - 1.2;
  const events: { t: number; dbl: boolean; dur: number; strong: number }[] = [];
  const bars = a.bars.length ? a.bars : [{ t: a.offsetMs / 1000, e: 50, label: 'verse' as SectionLabel }];
  const barLen = 4 * P;
  // bars before the first detected bar (pickup) use the first bar's label
  const allBars = [...bars];
  for (let t = bars[0].t - barLen; t > -barLen; t -= barLen) allBars.unshift({ t, e: bars[0].e, label: 'intro' });
  for (const bar of allBars) {
    const cands: { t: number; score: number; strong: number; low: number }[] = [];
    for (let beat = 0; beat < 4; beat++) for (const sub of A.subs) {
      const t = bar.t + (beat + sub) * P;
      if (t < startT || t > endT) continue;
      const o = onsetNear(t, Math.max(0.035, P * 0.1 * (sub ? 0.6 : 1)));
      const metric = sub === 0 ? (beat === 0 ? 1.25 : beat === 2 ? 1.1 : 1) : sub === 0.5 ? 0.72 : 0.55;
      const strength = o ? o[1] / 100 : 0;
      const score = (sub === 0 ? 0.06 : 0) + strength * metric;
      if (score > 0.1) cands.push({ t, score, strong: strength, low: o ? o[2] / 100 : 0 });
    }
    const quota = Math.min(A.cap, Math.round(A.nps * density * barLen * (SECTION_FACTOR[bar.label] || 1)));
    cands.sort((x, y) => y.score - x.score);
    const picked: typeof cands = [];
    for (const c of cands) {
      if (picked.length >= quota) break;
      if (picked.some(p => Math.abs(p.t - c.t) < A.minGap - 1e-6)) continue;
      if (events.length && c.t - events[events.length - 1].t < A.minGap - 1e-6) continue;
      picked.push(c);
    }
    picked.sort((x, y) => x.t - y.t);
    for (const c of picked) events.push({ t: +c.t.toFixed(4), dbl: false, dur: 0, strong: c.strong + c.low * 0.5 + (bar.label === 'chorus' ? 0.2 : 0) });
  }
  // doubles on the strongest downbeats/backbeats in energetic parts
  if (A.dbl > 0) {
    const sorted = events.map(e => e.strong).sort((x, y) => y - x);
    const cut = sorted[Math.floor(sorted.length * 0.3)] || 1;
    for (const e of events) { const beatPos = Math.round((e.t - a.offsetMs / 1000) / P); if (Math.abs((e.t - a.offsetMs / 1000) / P - beatPos) < 0.05 && beatPos % 2 === 0 && e.strong >= cut && rng() < A.dbl) e.dbl = true; }
  }
  // holds where the sound sustains until the next note
  for (let i = 0; i < events.length - 1; i++) {
    const e = events[i], gap = events[i + 1].t - e.t;
    if (e.dbl || gap < A.holdMinBeats * P + 0.05) continue;
    const e0 = energyAt(e.t + 0.05);
    let sustained = true; for (let t = e.t + 0.1; t < e.t + gap - P * 0.5; t += 0.1) if (energyAt(t) < e0 * 0.55 || energyAt(t) < 12) { sustained = false; break; }
    if (sustained && rng() < A.hold) e.dur = Math.max(1, Math.floor((gap - P * 0.5) / (P * 0.5))) * P * 0.5;
  }
  const notes = assignLanes(events, P, rng, A.minGap, diff);
  markSimultaneous(notes);
  return { songId: s.id, difficulty: diff, bpm: a.bpm, offset: a.offsetMs, totalNotes: notes.length, chartVersion: AUDIO_CHART_VERSION, origin: 'audio', notes };
}

/** Hand-aware lane placement shared by generated charts: alternate hands when fast, step to nearby lanes,
 *  symmetric doubles, the free hand only while a hold is active, no same-lane jacks that are too fast. */
function assignLanes(events: { t: number; dbl: boolean; dur: number }[], P: number, rng: () => number, minGap: number, diff: Difficulty): Note[] {
  const busy = new Array(9).fill(-1), lastHit = new Array(9).fill(-99);
  let holdEnd = -1, holdSide = -1, side = rng() < 0.5 ? 0 : 1, lastT = -99, lastLane = 4;
  const raw: { t: number; lane: number; dur: number }[] = [];
  const free = (l: number, t: number) => busy[l] < t - 0.05 && t - lastHit[l] >= Math.max(minGap * 1.6, 0.2);
  const pick = (sd: number, t: number): number => {
    const lanes = sd === 0 ? [0, 1, 2, 3] : [5, 6, 7, 8];
    if (t - lastT > P * 1.5 && rng() < 0.2) lanes.push(4);
    const cand = lanes.filter(l => free(l, t) && l !== lastLane);
    if (!cand.length) return -1;
    cand.sort((a, b) => Math.abs(a - lastLane) - Math.abs(b - lastLane));
    return cand[Math.floor(Math.pow(rng(), 1.6) * cand.length)];
  };
  for (const e of events) {
    const t = e.t;
    const holdNear = holdEnd > t - 0.06, holdActive = holdEnd > t + 0.01;
    if (e.dbl && !holdNear) {
      const order = [0, 1, 2, 3].sort(() => rng() - 0.5);
      const l = order.find(x => free(x, t) && free(8 - x, t));
      if (l != null) { raw.push({ t, lane: l, dur: 0 }, { t, lane: 8 - l, dur: 0 }); lastHit[l] = lastHit[8 - l] = t; lastT = t; lastLane = rng() < 0.5 ? l : 8 - l; continue; }
    }
    if (holdActive) side = 1 - holdSide;
    else if (t - lastT < P * 0.99 || rng() < 0.55) side = 1 - side;
    let lane = pick(side, t);
    if (lane < 0 && !holdActive) { side = 1 - side; lane = pick(side, t); }
    if (lane < 0) continue;
    const dur = holdActive ? 0 : e.dur;
    raw.push({ t, lane, dur });
    lastHit[lane] = t; lastT = t; lastLane = lane;
    if (dur) { busy[lane] = t + dur; holdEnd = t + dur; holdSide = lane < 4 ? 0 : lane > 4 ? 1 : side; }
  }
  raw.sort((a, b) => a.t - b.t || a.lane - b.lane);
  return raw.map((n, i) => ({ noteId: i + 1, time: +n.t.toFixed(4), lane: n.lane, type: n.dur ? 'hold' : 'tap', duration: +n.dur.toFixed(4), endTime: +(n.t + n.dur).toFixed(4), difficulty: diff }));
}

// ---- saved charts (compact storage: [ms, lane, type, durMs]) ----
interface ChartRecord {
  id: string; songId: string; difficulty: Difficulty; origin: ChartOrigin; chartVersion: number;
  bpm: number; offset: number; density: number; totalNotes: number; notes: number[][];
  updatedAt: number; deleted?: boolean;
}
const TYPE_CODE: NoteType[] = ['tap', 'hold', 'double', 'multi', 'special'];
function chartToRecord(c: Chart, density: number): ChartRecord {
  return {
    id: `${c.songId}|${c.difficulty}`, songId: c.songId, difficulty: c.difficulty, origin: c.origin, chartVersion: c.chartVersion,
    bpm: c.bpm, offset: c.offset, density, totalNotes: c.notes.length,
    notes: c.notes.map(n => [Math.round(n.time * 1000), n.lane, TYPE_CODE.indexOf(n.type), Math.round(n.duration * 1000)]),
    updatedAt: Date.now(),
  };
}
function recordToChart(r: ChartRecord): Chart {
  const notes: Note[] = r.notes.map((a, i) => ({ noteId: i + 1, time: a[0] / 1000, lane: a[1], type: TYPE_CODE[a[2]] || 'tap', duration: a[3] / 1000, endTime: (a[0] + a[3]) / 1000, difficulty: r.difficulty }));
  return { songId: r.songId, difficulty: r.difficulty, bpm: r.bpm, offset: r.offset, totalNotes: notes.length, chartVersion: r.chartVersion, origin: r.origin, notes };
}

const chartCache = new Map<string, { chart: Chart; check: ChartCheck }>();
/** The chart LIVE uses: a saved chart if there is one, otherwise the BPM beat chart (needs a BPM), otherwise null */
function getChart(s: Song, d: Difficulty): { chart: Chart; check: ChartCheck; saved: boolean } | null {
  const rec = State.charts.get(`${s.id}|${d}`);
  if (rec && !rec.deleted) {
    const key = `rec|${rec.id}|${rec.updatedAt}`;
    let v = chartCache.get(key);
    if (!v) { const chart = recordToChart(rec); v = { chart, check: checkChart(chart, s.duration) }; chartCache.set(key, v); }
    return { ...v, saved: true };
  }
  if (!s.bpm) return null;
  const key = `${s.id}|${d}|${s.bpm}|${s.offsetMs}|${s.duration}|${s.ytStart || 0}`;
  let v = chartCache.get(key);
  if (!v) { const chart = generateBpmChart(s, d); v = { chart, check: checkChart(chart, s.duration) }; chartCache.set(key, v); }
  return { ...v, saved: false };
}
function hasAnyChart(s: Song) { return DIFFS.some(d => !!getChart(s, d)); }
