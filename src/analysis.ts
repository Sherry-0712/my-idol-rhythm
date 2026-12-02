// ===== Audio analysis (PHASE 4) =====
// Runs in a Web Worker built from a blob: URL. Everything inside analysisWorkerMain must be self-contained.

const ANALYSIS_VERSION = 1;
type SectionLabel = 'intro' | 'verse' | 'chorus' | 'break' | 'outro';
interface Analysis {
  id: string;                 // songId
  songId: string;
  version: number;
  bpm: number;
  period: number;             // seconds per beat
  phase: number;              // seconds: a beat-grid anchor
  offsetMs: number;           // first downbeat
  confidence: number;         // 0..1 share of tracked beats on the constant-tempo grid
  tempoStrength: number;      // 0..1 autocorrelation peak clarity
  onsets: number[][];         // [ms, strength 0-100, lowBand 0-100]
  energy: number[];           // 0-100 at 20 Hz
  bars: { t: number; e: number; label: SectionLabel }[];
  duration: number;
  analyzedAt: number;
  updatedAt: number;
  deleted?: boolean;
}
const SECTION_LABEL: Record<SectionLabel, string> = { intro: '前奏', verse: '主歌', chorus: '副歌', break: '間奏', outro: '結尾' };

function analysisWorkerMain() {
  const ctx: any = self;
  ctx.onmessage = (e: MessageEvent) => {
    const { full, low, sr } = e.data;
    try { ctx.postMessage({ type: 'done', result: analyze(full, low, sr, (p: number, stage: string) => ctx.postMessage({ type: 'progress', p, stage })) }); }
    catch (err: any) { ctx.postMessage({ type: 'error', message: String((err && err.message) || err) }); }
  };

  function analyze(full: Float32Array, low: Float32Array, sr: number, prog: (p: number, s: string) => void) {
    const N = 1024, H = 220, half = N / 2;
    const frames = Math.max(0, Math.floor((full.length - N) / H) + 1);
    if (frames < 200) throw new Error('音訊太短，無法分析');
    const fr = sr / H;                                     // frames per second (~100)
    const tFrame = (n: number) => (n * H + N / 2) / sr + 0.0115;  // window centre + calibrated detector latency
    // ---------- spectral flux, RMS, low-band energy ----------
    const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    const cosT = new Float32Array(half), sinT = new Float32Array(half);
    for (let i = 0; i < half; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = -Math.sin(2 * Math.PI * i / N); }
    const rev = new Uint32Array(N); for (let i = 0, j = 0; i < N; i++) { rev[i] = j; let bit = N >> 1; while (j & bit) { j ^= bit; bit >>= 1; } j |= bit; }
    const re = new Float32Array(N), im = new Float32Array(N), prev = new Float32Array(half);
    const flux = new Float32Array(frames), rms = new Float32Array(frames), lowE = new Float32Array(frames);
    for (let n = 0; n < frames; n++) {
      const off = n * H;
      let s2 = 0, l2 = 0;
      for (let i = 0; i < N; i++) { const x = full[off + i]; s2 += x * x; const r = rev[i]; re[r] = x * win[i]; im[r] = 0; }
      for (let i = 0; i < N; i += 2) { const y = low[off + i]; l2 += y * y; }
      for (let len = 2; len <= N; len <<= 1) {
        const hl = len >> 1, step = N / len;
        for (let i = 0; i < N; i += len) for (let k = 0; k < hl; k++) {
          const a = i + k, b = a + hl, wr = cosT[k * step], wi = sinT[k * step];
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
      let f = 0;
      for (let k = 1; k < half; k++) { const l = Math.log(1 + 100 * Math.hypot(re[k], im[k])); const d = l - prev[k]; if (d > 0) f += d; prev[k] = l; }
      flux[n] = n ? f : 0; rms[n] = Math.sqrt(s2 / N); lowE[n] = Math.sqrt(l2 / (N / 2));
      if (n % 800 === 0) prog(0.05 + 0.6 * n / frames, 'spectrum');
    }
    const lowFlux = new Float32Array(frames);
    for (let n = 1; n < frames; n++) lowFlux[n] = Math.max(0, Math.log(1 + 50 * lowE[n]) - Math.log(1 + 50 * lowE[n - 1]));

    const pct = (a: ArrayLike<number>, q: number) => { const s = Array.from(a).sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))] || 1e-9; };
    // ---------- onset envelope (high-passed) ----------
    const env = new Float32Array(frames);
    const W = Math.round(fr * 0.5); let acc = 0;
    const cum = new Float64Array(frames + 1); for (let n = 0; n < frames; n++) cum[n + 1] = cum[n] + flux[n];
    for (let n = 0; n < frames; n++) { const a = Math.max(0, n - W), b = Math.min(frames, n + W); env[n] = Math.max(0, flux[n] - (cum[b] - cum[a]) / (b - a)); }
    let mean = 0; for (let n = 0; n < frames; n++) mean += env[n]; mean /= frames;
    let sd = 0; for (let n = 0; n < frames; n++) sd += (env[n] - mean) ** 2; sd = Math.sqrt(sd / frames) || 1;
    const oe = new Float32Array(frames); for (let n = 0; n < frames; n++) oe[n] = (env[n] - mean) / sd;
    prog(0.7, 'tempo');

    // ---------- tempo: autocorrelation with a soft prior around 120 BPM ----------
    const minLag = Math.floor(fr * 60 / 210), maxLag = Math.ceil(fr * 60 / 60);
    const ac = new Float32Array(maxLag * 2 + 2);
    for (let l = minLag; l < ac.length; l++) { let s = 0; for (let n = 0; n + l < frames; n++) s += oe[n] * oe[n + l]; ac[l] = s / (frames - l); }
    let best = -1, bestS = -Infinity; const scores: number[] = [];
    for (let l = minLag; l <= maxLag; l++) {
      const bpm = 60 * fr / l;
      const prior = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
      const s = (ac[l] + 0.5 * (ac[2 * l] || 0)) * prior;
      scores[l] = s; if (s > bestS) { bestS = s; best = l; }
    }
    // parabolic refinement
    let lag = best;
    if (best > minLag && best < maxLag) { const a = scores[best - 1], b = scores[best], c = scores[best + 1]; const d = a - 2 * b + c; if (d < 0) lag = best + 0.5 * (a - c) / d; }
    const sortedS = scores.filter(x => x != null).sort((x, y) => y - x);
    const tempoStrength = Math.max(0, Math.min(1, (bestS - (sortedS[Math.floor(sortedS.length / 2)] || 0)) / (Math.abs(bestS) + 1e-9)));
    prog(0.78, 'beats');

    // ---------- beat tracking: dynamic programming (Ellis 2007) ----------
    const p = lag;
    const local = new Float32Array(frames);
    const gw = Math.max(1, Math.round(p / 32)); const g: number[] = []; for (let k = -2 * gw; k <= 2 * gw; k++) g.push(Math.exp(-0.5 * (k / gw) ** 2));
    for (let n = 0; n < frames; n++) { let s = 0; for (let k = -2 * gw; k <= 2 * gw; k++) { const m = n + k; if (m >= 0 && m < frames) s += Math.max(0, oe[m]) * g[k + 2 * gw]; } local[n] = s; }
    const C = new Float32Array(frames), back = new Int32Array(frames).fill(-1);
    const lo = Math.round(p / 2), hi = Math.round(2 * p), tight = 100;
    for (let t = 0; t < frames; t++) {
      let bv = -Infinity, bi = -1;
      for (let tau = t - hi; tau <= t - lo; tau++) { if (tau < 0) continue; const v = C[tau] - tight * Math.log((t - tau) / p) ** 2; if (v > bv) { bv = v; bi = tau; } }
      C[t] = local[t] + (bi >= 0 ? Math.max(0, bv) : 0); back[t] = bi >= 0 && bv > 0 ? bi : -1;
    }
    let end = frames - 1, ev = -Infinity; for (let t = Math.max(0, frames - Math.round(2 * p)); t < frames; t++) if (C[t] > ev) { ev = C[t]; end = t; }
    const beats: number[] = []; for (let t = end; t >= 0; t = back[t]) { beats.push(tFrame(t)); if (back[t] < 0) break; }
    beats.reverse();
    if (beats.length < 8) throw new Error('找不到穩定的節拍');

    // ---------- constant-tempo fit (robust linear regression on beat index) ----------
    const diffs = beats.slice(1).map((b, i) => b - beats[i]).filter(d => Math.abs(d - p / fr) < 0.25 * p / fr).sort((a, b) => a - b);
    let P = diffs.length ? diffs[Math.floor(diffs.length / 2)] : p / fr;
    let phase = beats[0], keep = beats.map((_, i) => i);
    // beat index by accumulating neighbour gaps (robust against a slightly wrong initial period)
    const kIdx: number[] = [0]; for (let i = 1; i < beats.length; i++) kIdx.push(kIdx[i - 1] + Math.max(1, Math.round((beats[i] - beats[i - 1]) / P)));
    for (let it = 0; it < 4; it++) {
      const ks = keep.map(i => kIdx[i]), ts = keep.map(i => beats[i]);
      const n = ks.length, mk = ks.reduce((a, b) => a + b, 0) / n, mt = ts.reduce((a, b) => a + b, 0) / n;
      let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (ks[i] - mk) * (ts[i] - mt); sxx += (ks[i] - mk) ** 2; }
      if (sxx > 0) P = sxy / sxx;
      phase = mt - P * mk + 0 * beats[0];
      const tol = it < 2 ? 0.08 : 0.05;
      const nk = beats.map((_, i) => i).filter(i => Math.abs(beats[i] - (phase + kIdx[i] * P)) < tol);
      if (nk.length >= 8) keep = nk;
    }
    // half-tempo check: strong hits on the off-beats too → the real tempo is double
    {
      const lowN0 = pct(lowFlux, 0.98), envN0 = pct(env, 0.98);
      const val = (t: number) => { const c = Math.round((t - 0.0115) * sr / H - N / 2 / H); let m = 0, ml = 0; for (let k = c - 2; k <= c + 2; k++) if (k >= 0 && k < frames) { m = Math.max(m, env[k]); ml = Math.max(ml, lowFlux[k]); } return m / envN0 + ml / lowN0; };
      let on = 0, off = 0, c = 0; const dur0 = full.length / sr;
      for (let k = Math.ceil(-phase / P); phase + (k + 1) * P < dur0; k++) { on += val(phase + k * P); off += val(phase + (k + 0.5) * P); c++; }
      if (c > 8 && off >= 0.72 * on && 120 / P <= 200) P = P / 2;
    }
    let bpm = 60 / P;
    const near = (x: number) => Math.abs(x - Math.round(x));
    if (near(bpm) < 0.12) bpm = Math.round(bpm); else if (near(bpm * 2) < 0.12) bpm = Math.round(bpm * 2) / 2;
    P = 60 / bpm;
    // re-anchor phase to the snapped period (median residual)
    const res = beats.map(b => { const k = Math.round((b - phase) / P); return b - (phase + k * P); }).sort((a, b) => a - b);
    phase += res[Math.floor(res.length / 2)];
    const confidence = beats.filter(b => { const k = Math.round((b - phase) / P); return Math.abs(b - (phase + k * P)) < 0.05; }).length / beats.length;
    prog(0.86, 'downbeats');

    // ---------- downbeat: which of 4 beat phases carries the most kick energy ----------
    const lowN = pct(lowFlux, 0.98), fluxN = pct(env, 0.98);
    const at = (arr: Float32Array, t: number, norm: number) => { const c = Math.round((t - 0.0115) * sr / H - N / 2 / H); let m = 0; for (let k = c - 2; k <= c + 2; k++) if (k >= 0 && k < frames) m = Math.max(m, arr[k]); return Math.min(1.5, m / norm); };
    const dur = full.length / sr;
    const k0 = Math.ceil((0 - phase) / P), k1 = Math.floor((dur - phase) / P);
    const phaseScore = [0, 0, 0, 0];
    for (let k = k0; k <= k1; k++) { const t = phase + k * P; const m = ((k % 4) + 4) % 4; phaseScore[m] += at(lowFlux, t, lowN) + 0.35 * at(env, t, fluxN); }
    const dm = phaseScore.indexOf(Math.max(...phaseScore));
    let d0 = phase + dm * P; d0 = ((d0 % (4 * P)) + 4 * P) % (4 * P);

    // ---------- onsets: adaptive-threshold peak picking ----------
    const onsets: number[][] = [];
    const w2 = Math.round(fr * 0.1), w3 = 3;
    for (let n = w3; n < frames - w3; n++) {
      const v = env[n]; if (v <= 0) continue;
      let isMax = true; for (let k = -w3; k <= w3; k++) if (k && env[n + k] > v) { isMax = false; break; }
      if (!isMax) continue;
      const a = Math.max(0, n - w2), b = Math.min(frames, n + w2); let m = 0; for (let k = a; k < b; k++) m += env[k]; m /= (b - a);
      if (v < m * 1.4 + 0.06 * fluxN) continue;
      const last = onsets[onsets.length - 1]; const t = tFrame(n);
      if (last && t * 1000 - last[0] < 45) { if (v / fluxN * 100 > last[1]) onsets.pop(); else continue; }
      let lm = 0; for (let k = n - 2; k <= n + 2; k++) lm = Math.max(lm, lowFlux[k] || 0);
      onsets.push([Math.round(t * 1000), Math.min(100, Math.round(v / fluxN * 100)), Math.min(100, Math.round(lm / lowN * 100))]);
    }
    prog(0.93, 'sections');

    // ---------- energy curve (20 Hz) and sections per bar ----------
    const eStep = Math.max(1, Math.round(fr / 20)), eRaw: number[] = [];
    for (let n = 0; n < frames; n += eStep) { let s = 0, c = 0; for (let k = n; k < Math.min(frames, n + eStep); k++) { s += rms[k]; c++; } eRaw.push(s / c); }
    const eN = pct(eRaw, 0.95);
    const energy = eRaw.map(v => Math.min(100, Math.round(v / eN * 100)));
    const barLen = 4 * P, bars: { t: number; e: number; label: string }[] = [];
    for (let t = d0; t + barLen * 0.5 < dur; t += barLen) {
      const a = Math.floor(t * 20), b = Math.min(energy.length, Math.floor((t + barLen) * 20));
      let s = 0; for (let k = a; k < b; k++) s += energy[k]; bars.push({ t: Math.round(t * 1000) / 1000, e: Math.round(b > a ? s / (b - a) : 0), label: 'verse' });
    }
    if (bars.length) {
      // judge sections per 4-bar phrase (songs change section on phrase boundaries)
      const loud = pct(bars.map(b => b.e), 0.5);
      let f0 = 0; while (f0 < bars.length - 1 && bars[f0].e < loud * 0.12) f0++;     // skip leading silence when aligning phrases
      const sm = bars.map((_, i) => { if (i < f0) return 0; const a = f0 + Math.floor((i - f0) / 4) * 4; let s = 0, c = 0; for (let k = a; k < a + 4; k++) if (bars[k]) { s += bars[k].e; c++; } return s / c; });
      const med = pct(sm, 0.5), hiQ = pct(sm, 0.68);
      for (let i = 0; i < bars.length; i++) bars[i].label = sm[i] >= hiQ && sm[i] > med * 1.08 ? 'chorus' : sm[i] < med * 0.62 ? 'break' : 'verse';
      for (let i = 0; i < bars.length && i < bars.length * 0.3 && bars[i].label !== 'chorus' && sm[i] < med * 0.85; i++) bars[i].label = 'intro';
      for (let i = bars.length - 1; i >= 0 && i > bars.length * 0.7 && bars[i].label !== 'chorus' && sm[i] < med * 0.85; i--) bars[i].label = 'outro';

    }
    prog(1, 'done');
    return { bpm, period: P, phase, offsetMs: Math.round(d0 * 1000), confidence, tempoStrength, onsets, energy, bars, duration: dur };
  }
}

let analysisWorkerUrl = '';
/** Decode → resample to 22.05 kHz mono (+ low band) with OfflineAudioContext → analyse in a worker */
async function analyzeSong(song: Song, onProgress: (p: number, label: string) => void): Promise<Analysis> {
  if (song.source !== 'upload') throw new Error('只有上傳的音樂可以進行音訊分析');
  onProgress(0, '讀取音訊');
  const buf = await decodeSong(song, t => onProgress(0, t));
  return analyzeBuffer(song.id, buf, onProgress);
}
async function analyzeBuffer(songId: string, buf: AudioBuffer, onProgress: (p: number, label: string) => void): Promise<Analysis> {
  const sr = 22050, len = Math.max(1, Math.ceil(buf.duration * sr));
  const render = async (lowpass: boolean) => {
    const oc = new OfflineAudioContext(1, len, sr);
    const src = oc.createBufferSource(); src.buffer = buf;
    if (lowpass) { const f = oc.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; f.Q.value = 0.7; src.connect(f); f.connect(oc.destination); }
    else src.connect(oc.destination);
    src.start();
    return (await oc.startRendering()).getChannelData(0);
  };
  onProgress(0.02, '重新取樣');
  const full = await render(false), low = await render(true);
  if (!analysisWorkerUrl) analysisWorkerUrl = URL.createObjectURL(new Blob(['(' + analysisWorkerMain.toString() + ')()'], { type: 'text/javascript' }));
  const stageText: Record<string, string> = { spectrum: '頻譜與 Onset 分析', tempo: '估計 BPM', beats: '追蹤節拍', downbeats: '尋找小節強拍', sections: '辨識段落', done: '完成' };
  const r: any = await new Promise((res, rej) => {
    const w = new Worker(analysisWorkerUrl);
    const timer = setTimeout(() => { w.terminate(); rej(new Error('分析逾時')); }, 120000);
    w.onmessage = e => {
      const m = e.data;
      if (m.type === 'progress') onProgress(m.p, stageText[m.stage] || m.stage);
      else { clearTimeout(timer); w.terminate(); m.type === 'done' ? res(m.result) : rej(new Error(m.message)); }
    };
    w.onerror = e => { clearTimeout(timer); w.terminate(); rej(new Error(e.message || '分析程式發生錯誤')); };
    w.postMessage({ full, low, sr }, [full.buffer, low.buffer] as any);
  });
  const t = Date.now();
  return { id: songId, songId, version: ANALYSIS_VERSION, ...r, analyzedAt: t, updatedAt: t };
}
function confidenceLabel(a: Analysis) { const c = a.confidence * 0.75 + a.tempoStrength * 0.25; return c >= 0.7 ? '高' : c >= 0.45 ? '中' : '低'; }
