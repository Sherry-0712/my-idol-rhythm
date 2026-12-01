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

const chartCache = new Map<string, { chart: Chart; check: ChartCheck }>();
function getChart(s: Song, d: Difficulty) {
  const key = `${s.id}|${d}|${s.bpm}|${s.offsetMs}|${s.duration}|${s.ytStart || 0}`;
  let v = chartCache.get(key);
  if (!v) { const chart = generateBpmChart(s, d); v = { chart, check: checkChart(chart, s.duration) }; chartCache.set(key, v); }
  return v;
}
