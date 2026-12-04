// ===== LIVE: 9-key gameplay engine, select screen, results =====

const WIN = [0.040, 0.080, 0.120, 0.160];                  // ± seconds: PERFECT / GREAT / GOOD / BAD
const JNAME = ['PERFECT', 'GREAT', 'GOOD', 'BAD', 'MISS'];
const JCOLOR = ['#ffd75e', '#ff8cc6', '#7fd6ff', '#b9a3ff', '#9a8fb0'];
const JMULT = [1, 0.88, 0.6, 0.25, 0];
const ACC_W = [1, 0.8, 0.5, 0.2, 0];
const LIFE_MAX = 100, LIFE_LOSS = [0, 0, 0, 4, 8];
const EXP_BY_DIFF: Record<Difficulty, number> = { easy: 12, normal: 26, hard: 46, expert: 83 };
const KEY_LAYOUTS = {
  row: { codes: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL'], labels: ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'], name: 'A S D F G H J K L' },
  osu: { codes: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'Space', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'], labels: ['A', 'S', 'D', 'F', '␣', 'J', 'K', 'L', ';'], name: 'A S D F 空白 J K L ;（osu!mania 9K）' },
};
function keyLayout() { return KEY_LAYOUTS[State.settings.keyLayout] || KEY_LAYOUTS.row; }
function keyMap(): Record<string, number> {
  const m: Record<string, number> = {};
  keyLayout().codes.forEach((c, i) => m[c] = i);
  for (let i = 0; i < 9; i++) { m['Digit' + (i + 1)] = i; m['Numpad' + (i + 1)] = i; }
  return m;
}
function comboMult(c: number) { return c <= 50 ? 1 : c <= 100 ? 1.1 : c <= 200 ? 1.15 : c <= 400 ? 1.2 : c <= 600 ? 1.25 : c <= 800 ? 1.3 : 1.35; }
function rankOf(score: number) { return score >= 900000 ? 'S' : score >= 750000 ? 'A' : score >= 600000 ? 'B' : score >= 450000 ? 'C' : 'D'; }
function judgeIndex(absErr: number) { for (let i = 0; i < 4; i++) if (absErr <= WIN[i]) return i; return 4; }

interface PlayRecord {
  id: string; songId: string; songTitle: string; difficulty: Difficulty; origin: ChartOrigin; chartVersion: number;
  score: number; baseScore?: number; rank: string; maxCombo: number; accuracy: number; counts: number[]; total: number;
  fc: boolean; pfc: boolean; failed: boolean; durationMs: number; avgErrMs: number | null; exp: number;
  noteSpeed: number; playedAt: number;
  team?: { name: string; attr: string; bonus: number; skillPts: number; healed: number; rescued: number; skills: { name: string; n: number }[] } | null;
}

const decodedCache = new Map<string, AudioBuffer>();
async function decodeSong(s: Song, onStatus: (t: string) => void): Promise<AudioBuffer> {
  const key = s.id + '|' + s.updatedAt;
  if (decodedCache.has(key)) return decodedCache.get(key)!;
  const blob = await getAudioBlob(s, onStatus);
  onStatus('解碼音訊中…');
  const buf = await getCtx().decodeAudioData(await blob.arrayBuffer());
  decodedCache.clear(); decodedCache.set(key, buf);
  return buf;
}

// ---------------------------------------------------------------------------------------------
interface LiveOpts { chart?: Chart; practice?: boolean; }
function startLive(song: Song, diff: Difficulty, opts: LiveOpts = {}) {
  const got = opts.chart ? { chart: opts.chart } : getChart(song, diff);
  if (!got) { toast('這個難度還沒有譜面', 'err'); return; }
  const chart = got.chart, practice = !!opts.practice;
  // per-song nudge (Song.chartShiftMs): moves every note, for a chart that sits slightly off the beat
  const shift = (song.chartShiftMs || 0) / 1000;
  const notes = shift ? chart.notes.map(n => ({ ...n, time: n.time + shift, endTime: n.endTime + shift })) : chart.notes;
  const N = notes.length;
  if (!N) { toast('這個難度沒有音符，請確認 BPM 與歌曲長度', 'err'); return; }
  Player.stop();
  sheetClose?.();

  const root = document.createElement('div');
  root.className = 'live';
  root.innerHTML = `<canvas aria-label="LIVE 遊戲畫面"></canvas>
    <button class="live-pause" aria-label="暫停">${icon('pause')}</button>
    <div class="live-ov"><div class="live-card"><span class="spin big"></span><p data-msg>準備中…</p></div></div>`;
  document.body.appendChild(root);
  document.body.classList.add('in-live');
  const cv = root.querySelector('canvas') as HTMLCanvasElement;
  const g = cv.getContext('2d')!;
  const ov = root.querySelector('.live-ov') as HTMLElement;
  const msg = (t: string) => { const m = ov.querySelector('[data-msg]'); if (m) m.textContent = t; };
  try { root.requestFullscreen?.({ navigationUI: 'hide' } as any)?.catch(() => { }); } catch { }

  const st = State.settings;
  const approach = 1.8 / st.noteSpeed;
  const ctx = getCtx();
  let gain: GainNode, src: AudioBufferSourceNode | null = null, buffer: AudioBuffer;
  let startCtx = 0;                    // context time at which song time 0 is heard
  let paused = false, ended = false, failed = false, running = false;
  let frozenT = 0, raf = 0;

  // ---- state ----
  const headJ = new Int8Array(N).fill(-1), tailJ = new Int8Array(N).fill(-1);
  const counts = [0, 0, 0, 0, 0];
  const total = notes.reduce((a, n) => a + (n.type === 'hold' ? 2 : 1), 0);
  let maxSum = 0; for (let i = 1; i <= total; i++) maxSum += comboMult(i);
  const base = 1_000_000 / maxSum;
  let combo = 0, maxCombo = 0, score = 0, life = LIFE_MAX, judged = 0, errSum = 0, errN = 0, firstOpen = 0;
  // team & skills (PHASE 7): `score` is the accuracy score (1,000,000 max, decides the rank);
  // `tscore` is the LIVE score shown to the player: accuracy score × team bonus + skill points
  const tctx = liveTeamContext(song);
  const tmult = tctx ? tctx.power.mult : 1;
  let tscore = 0, skillPts = 0, judgeBoostUntil = -1, comboBoostUntil = -1, comboBoostVal = 0, healed = 0, rescued = 0;
  const fireCount = new Map<number, number>();
  const laneHold = new Array(9).fill(-1);
  const lanePress = new Array(9).fill(0);
  const pointerLane = new Map<number, number>();
  const keyDown = new Set<string>();
  const fx: { kind: 'judge' | 'burst'; j: number; lane: number; at: number }[] = [];
  const lastNoteEnd = notes.reduce((a, n) => Math.max(a, n.endTime), 0);
  // team cards on the 9 lane buttons (slot n → lane n, leader in the middle), pre-cut into round icons
  const ATTR_RING: Record<string, string> = { smile: '#ff6fae', pure: '#3fcf8e', cool: '#5b9bff' };
  const laneIcon: (HTMLCanvasElement | null)[] = new Array(9).fill(null), laneSrc: string[] = new Array(9).fill('');
  const laneArt: (HTMLImageElement | null)[] = new Array(9).fill(null);   // uncut picture, for the skill cut-in
  const laneRing: (string | null)[] = new Array(9).fill(null);
  const cutIcon = (im: HTMLImageElement, focusY: number) => {
    const S = 192, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d')!; x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); x.clip();
    const sw = Math.min(im.width, im.height) * 0.66, sx = (im.width - sw) / 2, sy = Math.max(0, Math.min(im.height - sw, im.height * focusY - sw / 2));
    x.drawImage(im, sx, sy, sw, sw, 0, 0, S, S);
    return c;
  };
  const loadLaneIcons = () => tctx && tctx.power.perCard.forEach((c, l) => {
    if (!c || l > 8) return; laneRing[l] = ATTR_RING[c.def.attribute] || '#ffffff';
    // the illustration without the card frame: a custom skin or custom idol uses its rendered face,
    // official art uses the raw picture, program-drawn N cards use the frameless drawing
    const d = c.def, skinned = !!(Skins[d.id] && Skins[d.id].designId) || d.id.startsWith('custom:');
    let u = '', fy = 0.27;
    if (skinned) u = cardFace(d.id);
    else if (d.image) u = CardImgData.get(d.image) || '';
    else { u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cardSvg(d, true)); fy = 0.36; }
    if (!u || u === laneSrc[l]) return; laneSrc[l] = u;
    const im = new Image(); im.onload = () => { if (laneSrc[l] === u) { laneIcon[l] = cutIcon(im, fy); laneArt[l] = im; } }; im.src = u;
  });
  if (tctx) {
    loadLaneIcons();
    ensureCardArt(tctx.power.perCard.filter(Boolean).map(c => c!.def.id), 6000).then(loadLaneIcons);
    // card art and custom skins arrive asynchronously: pick up the final image when it is ready
    const iv = setInterval(loadLaneIcons, 1200); setTimeout(() => clearInterval(iv), 10000);
  }
  let coverImg: HTMLImageElement | null = null;
  coverSrc(song).then(u => { if (u) { const im = new Image(); im.onload = () => coverImg = im; im.src = u; } });
  // stage background by the song's attribute (wide or tall art to match the screen); the cover is the fallback
  const stageAttr = song.attribute || 'smile';
  const stageImg: Record<string, HTMLImageElement | null> = {};
  const stageFor = (wide: boolean): HTMLImageElement | null => {
    if (State.settings.liveBg === 'cover') return null;
    const u = liveBgUrl(stageAttr, wide); if (!u) return null;
    if (!(u in stageImg)) { stageImg[u] = null; const im = new Image(); im.onload = () => stageImg[u] = im; im.src = u; }
    return stageImg[u];
  };
  stageFor(innerWidth >= innerHeight);
  const fine = matchMedia('(pointer:fine)').matches;
  const KEYMAP = keyMap(), KEYLABEL = keyLayout().labels;
  // ---- backend: Web Audio (uploaded file) or official YouTube player ----
  const isYt = song.source === 'youtube';
  let songDur = song.duration;
  let yt: any = null, ytClock: ReturnType<typeof makeYtClock> | null = null, ytBuffering = false, ytResumePending = false, lastT = -99;
  const ytBox = document.createElement('div');
  const ytHandle = document.createElement('div');
  if (isYt) {
    ytBox.className = 'live-yt'; root.appendChild(ytBox);
    ytHandle.className = 'yt-handle';
    ytHandle.innerHTML = `<span class="grip" aria-hidden="true">⠿</span><span>拖曳影片</span><button data-reset aria-label="恢復固定在上方" title="恢復固定在上方">↺</button>`;
    root.appendChild(ytHandle);
  }
  let vidBottom = 0, vidW = 0, vidH = 0;
  // free-floating video position, remembered per device and per orientation (normalized centre)
  const posKey = () => 'mir.ytPos.' + (root.clientHeight > root.clientWidth * 1.1 ? 'p' : 'l');
  const loadPos = (): { x: number; y: number } | null => { try { const v = JSON.parse(localStorage.getItem(posKey()) || 'null'); return v && isFinite(v.x) && isFinite(v.y) ? v : null; } catch { return null; } };
  const savePos = (v: { x: number; y: number } | null) => { try { v ? localStorage.setItem(posKey(), JSON.stringify(v)) : localStorage.removeItem(posKey()); } catch { } };
  // the game (arc, HUD, pause button, menus) lives inside `region`, which never overlaps the video or its handle
  let cutIn: { img: HTMLCanvasElement; at: number; attr: string } | null = null;
  const chips: { el: HTMLElement; until: number; dur: number; born: number }[] = [];
  const chipBox = document.createElement('div'); chipBox.className = 'skill-chips'; root.appendChild(chipBox);
  let region = { x: 0, y: 0, w: 0, h: 0 };
  // where menus, the pause button and skill chips go (the docked phone video sits in the top-right corner)
  let ovRect: { x: number; y: number; w: number; h: number } | null = null, pausePos: { x: number; y: number } | null = null;
  const placeVideo = (vx: number, vy: number) => {
    Object.assign(ytBox.style, { left: vx + 'px', top: vy + 'px', width: vidW + 'px', height: vidH + 'px' });
    const hw = 168, hy = vy >= 46 ? vy - 44 : vy + vidH + 4;
    Object.assign(ytHandle.style, { left: clamp(vx + vidW / 2 - hw / 2, 4, W - hw - 4) + 'px', top: hy + 'px', width: hw + 'px' });
  };
  const obstacle = () => {                       // video + handle + margin, in root coordinates
    const v = ytBox.getBoundingClientRect(), h = ytHandle.getBoundingClientRect(), r = root.getBoundingClientRect(), m = 8;
    return { l: Math.min(v.left, h.left) - r.left - m, t: Math.min(v.top, h.top) - r.top - m, r: Math.max(v.right, h.right) - r.left + m, b: Math.max(v.bottom, h.bottom) - r.top + m };
  };
  const applyRegion = () => {
    if (!isYt) { Object.assign(ov.style, { left: '', top: '', width: '', height: '', right: '', bottom: '' }); return; }
    const o = ovRect || region, pp = pausePos || { x: region.x + region.w - 60, y: region.y + 10 };
    Object.assign(ov.style, { left: o.x + 'px', top: o.y + 'px', width: o.w + 'px', height: o.h + 'px', right: 'auto', bottom: 'auto' });
    Object.assign((root.querySelector('.live-pause') as HTMLElement).style, { left: pp.x + 'px', top: pp.y + 'px', right: 'auto' });
  };

  // ---- clock: the audio output is the master clock ----
  const songTime = (perfMs: number): number => {
    if (!running || paused) return frozenT;
    if (isYt) return ytClock!.now(perfMs) - State.settings.judgeOffset / 1000;
    return ctxHeardAt(ctx, perfMs) - startCtx - State.settings.judgeOffset / 1000;
  };

  // ---- geometry: elliptical arc so the 9 buttons use the whole screen in any aspect ratio ----
  let W = 0, H = 0, cx = 0, cy = 0, R = 0, Ry = 0, br = 0, hudX = 14, hudY = 10, hudW = 320;
  let pts: number[][] = [];
  const lanePos = (l: number, frac: number) => [cx + (pts[l][0] - cx) * frac, cy + (pts[l][1] - cy) * frac];
  /** 9 points at equal arc length along the lower half-ellipse (left → bottom → right) */
  const placeLanes = () => {
    const S = 400, arc: number[] = [0], P: number[][] = [];
    for (let i = 0; i <= S; i++) { const a = Math.PI * (1 - i / S); P.push([cx + Math.cos(a) * R, cy + Math.sin(a) * Ry]); if (i) arc.push(arc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); }
    pts = [];
    for (let l = 0, j = 0; l < 9; l++) { const target = arc[S] * l / 8; while (j < S && arc[j] < target) j++; pts.push(P[j]); }
  };
  /** fit the 9-key arc (plus a HUD band on top) inside a rectangle; returns null when it would be too cramped */
  const arcIn = (rg: { x: number; y: number; w: number; h: number }, ks: number, hudH = 96) => {
    const ax = rg.x, aw = rg.w;
    let b: number, rx: number, ry: number, cyy: number;
    if (rg.h - hudH > aw * 1.1) {                        // tall region (phone portrait)
      const ay = rg.y + hudH, ah = rg.h - hudH;
      b = clamp(aw * 0.092 * ks, 22, 50); rx = aw / 2 - b - 8;
      ry = Math.min(ah - b * 2.7 - 16, rx * 2.0);
      cyy = ay + b * 1.7 + Math.max(0, (ah - ry - b * 2.7 - 16) / 2);
    } else {                                             // wide region (desktop, landscape)
      b = clamp(Math.min(aw, rg.h) * 0.068 * ks, 22, 58);
      cyy = rg.y + Math.max(b + 140, rg.h * 0.24);
      ry = rg.y + rg.h - cyy - b - 22;
      rx = Math.min(aw / 2 - b - 16, ry * 1.45);
    }
    if (rx < b * 2.5 || ry < b * 2.5) return null;
    return { br: b, R: rx, Ry: ry, cx: ax + aw / 2, cy: cyy };
  };
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    W = root.clientWidth; H = root.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ks = State.settings.keySize;
    const portrait = H > W * 1.1;
    region = { x: 0, y: 0, w: W, h: H }; ovRect = null; pausePos = null;
    let fit = null as ReturnType<typeof arcIn>, docked = false;
    if (isYt) {
      // YouTube policy: the player stays ≥ 200×200-equivalent, unobscured, with its own controls
      const free = loadPos();
      if (free) { vidH = 200; vidW = Math.min(356, W); placeVideo(clamp(free.x * W - vidW / 2, 0, W - vidW), clamp(free.y * H - vidH / 2, 0, H - vidH)); }
      else if (portrait) {
        // phone portrait: the player docks in the top-right corner at YouTube's minimum size (200×200),
        // so the 9-key arc keeps the same size and place as for uploaded songs
        docked = true; vidW = vidH = 200; placeVideo(W - vidW - 8, 8);
      }
      else if (H >= 560) { vidH = clamp(H * 0.27, 200, 300); vidW = vidH * 16 / 9; placeVideo((W - vidW) / 2, 6); }
      else {
        // phone landscape: keep the arc exactly as for uploaded songs and tuck a 200×200 player into the
        // corner that needs the smallest sideways nudge of the arc (usually a bottom corner)
        const base = arcIn(region, ks);
        vidW = vidH = 200;
        let best: { vx: number; vy: number; dx: number } | null = null;   // dx: how far the near edge of the arc moves in
        if (base) {
          const hud = { l: 14, t: 10, r: 14 + Math.max(110, Math.min(W * 0.5, 320)), b: 104 }, pz = { l: W - 62, t: 8, r: W - 10, b: 60 };
          const hit = (a: { l: number; t: number; r: number; b: number }, b: { l: number; t: number; r: number; b: number }) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
          for (const [vx, vy, dir] of [[8, H - 208, 1], [W - 208, H - 208, -1], [8, (H - 200) / 2, 1], [W - 208, (H - 200) / 2, -1]] as [number, number, number][]) {
            placeVideo(vx, vy); const ob = obstacle();
            if (hit(ob, hud) || hit(ob, pz)) continue;
            // pull in only the arc's edge next to the video (the far-side keys stay where they were)
            for (let dx = 0; dx <= base.R * 0.7; dx += 4) {
              ({ br, Ry, cy } = base); R = base.R - dx / 2; cx = base.cx + dir * dx / 2; placeLanes();
              if (pts.every(([x, y]) => !hit({ l: x - br - 4, t: y - br - 4, r: x + br + 4, b: y + br + 4 }, ob))) { if (!best || dx < best.dx) best = { vx, vy, dx: dx * dir }; break; }
            }
          }
        }
        if (best && base) { placeVideo(best.vx, best.vy); fit = { ...base, cx: base.cx + best.dx / 2, R: base.R - Math.abs(best.dx) / 2 }; docked = true; const ob = obstacle(); ovRect = best.vx < W / 2 ? { x: ob.r, y: 0, w: W - ob.r, h: H } : { x: 0, y: 0, w: ob.l, h: H }; }
        else { vidW = Math.min(356, W * 0.45); vidH = Math.max(200, vidW * 9 / 16); placeVideo(8, Math.max(0, (H - vidH) / 2)); }   // fallback: video on the left, arc beside it
      }
      const shortLandscape = !portrait && H < 560;
      const o = obstacle();
      if (docked && portrait) {
        const full = arcIn(region, ks);
        if (full) {
          // keep the key size; on short phones move the arc down (and flatten it a little) until it clears the video
          const f = { ...full }, need = o.b + f.br + 6 - f.cy;
          if (need > 0) { f.cy += need; f.Ry = Math.min(f.Ry, H - 12 - f.br - f.cy); }
          if (f.Ry >= f.br * 2.5) fit = f;
        }
        if (!fit) { const below = { x: 0, y: o.b, w: W, h: H - o.b }, fb = arcIn(below, ks, 8); if (fb) { region = below; fit = fb; } }
        ovRect = { x: 0, y: o.b, w: W, h: H - o.b };
        pausePos = { x: 14, y: 8 + 96 };
      }
      const cands = [
        { x: 0, y: o.b, w: W, h: H - o.b },          // below the video
        { x: 0, y: 0, w: W, h: o.t },                // above
        { x: o.r, y: 0, w: W - o.r, h: H },          // right
        { x: 0, y: 0, w: o.l, h: H },                // left
      ].filter(c => c.w > 120 && c.h > 160);
      let best = -1;
      for (const c of (docked ? [] : free || shortLandscape ? cands : cands.slice(0, 1))) {
        const f = arcIn(c, ks);
        if (!f) continue;
        const score = f.br * 1000 + Math.min(f.R, f.Ry) + c.w * c.h / 1e6;
        if (score > best) { best = score; region = c; fit = f; }
      }
      if (!fit && free) { savePos(null); resize(); return; }   // nowhere sensible: snap back to the default top layout
    }
    if (!fit) fit = arcIn(region, ks) || { br: 24, R: W / 2 - 40, Ry: H * 0.4, cx: W / 2, cy: H * 0.3 };
    ({ br, R, Ry, cx, cy } = fit);
    hudX = region.x + 14; hudY = region.y + 10; hudW = Math.max(110, Math.min(region.w * 0.5, 320));
    if (docked && portrait) { hudX = 14; hudY = 10; hudW = clamp(W - vidW - 8 - 14 - 46, 100, 320); }   // HUD in the column left of the video
    placeChips(docked && portrait);
    placeLanes();
    applyRegion();
  };
  const ro = new ResizeObserver(resize); ro.observe(root);
  if (isYt) {
    let drag: { dx: number; dy: number } | null = null;
    ytHandle.querySelector('[data-reset]')!.addEventListener('click', e => { e.stopPropagation(); savePos(null); resize(); });
    ytHandle.addEventListener('pointerdown', e => {
      if ((e.target as HTMLElement).closest('[data-reset]')) return;
      e.preventDefault();
      try { ytHandle.setPointerCapture(e.pointerId); } catch { }
      if (!loadPos()) {                              // first drag: switch to floating mode where the player is now
        const r = ytBox.getBoundingClientRect();
        savePos({ x: (r.left + r.width / 2) / W, y: (r.top + r.height / 2) / H });
        resize();
      }
      const r = ytBox.getBoundingClientRect();
      drag = { dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2) };
      root.classList.add('yt-dragging');
    });
    ytHandle.addEventListener('pointermove', e => {
      if (!drag) return;
      const cxp = clamp(e.clientX - drag.dx, vidW / 2, W - vidW / 2), cyp = clamp(e.clientY - drag.dy, vidH / 2, H - vidH / 2);
      placeVideo(cxp - vidW / 2, cyp - vidH / 2);
    });
    const end = () => {
      if (!drag) return;
      drag = null; root.classList.remove('yt-dragging');
      const r = ytBox.getBoundingClientRect();
      savePos({ x: (r.left + r.width / 2) / W, y: (r.top + r.height / 2) / H });
      resize();                                  // re-arrange the game around the new video position
    };
    ytHandle.addEventListener('pointerup', end); ytHandle.addEventListener('pointercancel', end);
  }
  resize();

  // ---- judgement ----
  const applyJudge = (j: number, lane: number, err: number | null, t: number) => {
    if (j === 1 && t < judgeBoostUntil) { j = 0; rescued++; }          // JUDGEMENT skill: GREAT counts as PERFECT
    counts[j]++; judged++;
    if (j <= 1) { combo++; maxCombo = Math.max(maxCombo, combo); } else combo = 0;
    const pts = base * JMULT[j] * comboMult(Math.max(combo, 1));
    score += pts;
    tscore += pts * tmult * (t < comboBoostUntil ? 1 + comboBoostVal : 1);
    life = Math.max(0, life - LIFE_LOSS[j]);
    if (tctx) for (const s of tctx.skills) if (s.sk.trigger === 'notes' && judged >= s.next) { s.next += s.sk.every; trySkill(s, t); }
    if (err != null && j < 4) { errSum += err; errN++; }
    fx.push({ kind: 'judge', j, lane, at: t });
    if (j < 4) fx.push({ kind: 'burst', j, lane, at: t });
    if (fx.length > 40) fx.splice(0, fx.length - 40);
    if (life <= 0 && !failed) { failed = true; finish(); }
  };
  function trySkill(s: LiveSkill, t: number) {
    if (Math.random() >= skillChance(s.sk, s.sl)) return;
    const p = skillPower(s.sl);
    let line = '';
    if (s.sk.type === 'score_up') { const v = Math.round(s.sk.value * p); tscore += v; skillPts += v; line = `SCORE +${v}`; }
    else if (s.sk.type === 'heal') { const v = Math.round(s.sk.value * p * 10) / 10; const before = life; life = Math.min(LIFE_MAX, life + v); healed += life - before; line = `LIFE +${v}`; }
    else if (s.sk.type === 'judgement') { const d = s.sk.duration * p; judgeBoostUntil = Math.max(judgeBoostUntil, t + d); line = `判定強化 ${d.toFixed(1)}s`; }
    else if (s.sk.type === 'combo') { const d = s.sk.duration * p; comboBoostUntil = Math.max(comboBoostUntil, t + d); comboBoostVal = s.sk.value; line = `分數 +${Math.round(s.sk.value * 100)}% ${d.toFixed(1)}s`; }
    s.fired++; fireCount.set(s.slot, s.fired);
    skillPop(s, line, t, s.sk.type === 'judgement' || s.sk.type === 'combo' ? s.sk.duration * p : 0);
  }
  function skillPop(s: LiveSkill, line: string, t: number, dur: number) {
    if (State.settings.skillArt !== false && laneArt[s.slot]) cutIn = { img: softEdges(laneArt[s.slot]!), at: performance.now(), attr: s.def.attribute };
    // a chip in the corner; never takes a tap (pointer-events: none) and stays until the effect ends
    const el = document.createElement('div'); el.className = 'skill-chip a-' + (s.def.attribute || 'smile');
    const icon = laneIcon[s.slot];
    el.innerHTML = `<i class="face"></i><div><b></b><small></small></div>${dur > 0 ? '<span class="bar"><span></span></span>' : ''}`;
    if (icon) { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d')!.drawImage(icon, 0, 0, 64, 64); el.querySelector('.face')!.appendChild(c); }
    el.querySelector('b')!.textContent = s.sk.name; el.querySelector('small')!.textContent = line;
    chipBox.prepend(el);
    while (chipBox.children.length > 4) chipBox.lastElementChild!.remove();
    chips.push({ el, until: dur > 0 ? t + dur : -1, dur, born: performance.now() });
  }
  function placeChips(docked: boolean) {
    // top strip right of the HUD when there is room (desktop), otherwise a column under the HUD (phones)
    const strip = W - (hudX + hudW) - 90;
    if (!docked && strip >= 240) Object.assign(chipBox.style, { left: (hudX + hudW + 24) + 'px', top: (hudY) + 'px', width: Math.min(strip, 520) + 'px' }), chipBox.classList.add('row');
    else Object.assign(chipBox.style, { left: hudX + 'px', top: (hudY + 92 + (docked ? 56 : 0)) + 'px', width: Math.min(220, W - hudX - 12) + 'px' }), chipBox.classList.remove('row');
  }
  function tickChips(t: number, now: number) {
    for (let i = chips.length - 1; i >= 0; i--) {
      const c = chips[i];
      const left = c.until > 0 ? c.until - t : 2.2 - (now - c.born) / 1000;
      if (c.until > 0) (c.el.querySelector('.bar > span') as HTMLElement).style.width = clamp(left / c.dur, 0, 1) * 100 + '%';
      if (left <= 0 || !c.el.isConnected) { c.el.classList.add('out'); const el = c.el; setTimeout(() => el.remove(), 300); chips.splice(i, 1); }
    }
  }
  // the picture with feathered edges, so the cut-in melts into the stage (cached per picture)
  const softCache = new Map<HTMLImageElement, HTMLCanvasElement>();
  function softEdges(im: HTMLImageElement): HTMLCanvasElement {
    let c = softCache.get(im); if (c) return c;
    c = document.createElement('canvas'); const w = c.width = 480, h = c.height = Math.round(480 * im.height / im.width);
    const x = c.getContext('2d')!; x.drawImage(im, 0, 0, w, h);
    x.globalCompositeOperation = 'destination-in';
    const v = x.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.22, '#000'); v.addColorStop(0.8, '#000'); v.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = v; x.fillRect(0, 0, w, h);
    const hz = x.createLinearGradient(0, 0, w, 0); hz.addColorStop(0, 'rgba(0,0,0,0)'); hz.addColorStop(0.32, '#000'); hz.addColorStop(0.68, '#000'); hz.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = hz; x.fillRect(0, 0, w, h);
    softCache.set(im, c); return c;
  }
  function drawCutIn(now: number) {
    if (!cutIn) return;
    const k = (now - cutIn.at) / 1000, D = 1.8;
    if (k > D) { cutIn = null; return; }
    const a = k < 0.18 ? k / 0.18 : k > D - 0.5 ? (D - k) / 0.5 : 1;
    const im = cutIn.img, h = H * (W > H ? 1.0 : 0.86), w = h * im.width / im.height;
    const x = (W > H ? W * 0.5 : cx) - w / 2 + (1 - Math.min(1, k / 0.35)) * 40, y = H - h + h * 0.06;
    g.save();
    const glow = g.createRadialGradient(x + w / 2, y + h * 0.45, 0, x + w / 2, y + h * 0.45, h * 0.6);
    glow.addColorStop(0, ({ smile: '#ff6fae', pure: '#3fcf8e', cool: '#5b9bff' } as any)[cutIn.attr] + '55'); glow.addColorStop(1, '#00000000');
    g.globalAlpha = a; g.fillStyle = glow; g.fillRect(0, 0, W, H);
    g.globalAlpha = a * 0.55; g.drawImage(im, x, y, w, h);
    g.restore();
  }
  const press = (lane: number, t: number, feedback = true) => {
    let best = -1, bestAbs = 9;
    for (let i = firstOpen; i < N && notes[i].time <= t + WIN[3]; i++) {
      if (notes[i].lane !== lane || headJ[i] !== -1) continue;
      const a = Math.abs(notes[i].time - t);
      if (a <= WIN[3] && a < bestAbs) { best = i; bestAbs = a; break; }   // earliest open note wins
    }
    if (best < 0) return;
    const err = t - notes[best].time, j = judgeIndex(Math.abs(err));
    headJ[best] = j;
    applyJudge(j, lane, err, t);
    if (notes[best].type === 'hold') laneHold[lane] = best;
    if (feedback) {
      if ((State.settings.hitSound || 'tap') === 'tap') playTapSE();
      if (State.settings.vibrate) try { navigator.vibrate?.(12); } catch { }
    }
  };
  const release = (lane: number, t: number) => {
    const i = laneHold[lane];
    if (i < 0) return;
    laneHold[lane] = -1;
    const diffT = t - notes[i].endTime;
    const j = diffT < -WIN[3] ? 4 : judgeIndex(Math.abs(diffT));
    tailJ[i] = j;
    applyJudge(j, lane, null, t);
  };
  const autoplay = !!(window as any).__MIR_AUTO;
  let seekBack: number | null = null;
  let rewardP: Promise<any> | null = null;
  const update = (t: number) => {
    // YouTube: a jump in video time means the user dragged the progress bar → stop before judging anything
    if (isYt) {
      if (lastT > -90 && (t - lastT > 1.2 || t - lastT < -0.6)) {
        const back = lastT; lastT = -99;
        pause('影片播放位置被變更（例如拖動了進度條）。按「繼續」會回到原本的位置。');
        frozenT = back; seekBack = back + State.settings.judgeOffset / 1000;
        return;
      }
      lastT = t;
    }
    // guide ticks: a tick on every note, scheduled on the audio clock so it is mixed exactly with the music
    if (guide && src && !paused) {
      while (guideNext < N && notes[guideNext].time < t + 0.35) {
        const n = notes[guideNext++], when = startCtx + n.time;
        if (when > ctx.currentTime + 0.003) guideNodes.push(playTapSE(when, n.type === 'double' || n.type === 'multi'));
      }
      if (guideNodes.length > 64) guideNodes.splice(0, guideNodes.length - 32);
    }
    if (tctx && !paused) for (const s of tctx.skills) if (s.sk.trigger === 'seconds' && t >= s.next) { s.next += s.sk.every; trySkill(s, t); }
    if (autoplay) for (let i = firstOpen; i < N && notes[i].time <= t; i++) if (headJ[i] === -1) press(notes[i].lane, notes[i].time + ((window as any).__MIR_AUTO_ERR || 0), false);
    for (let i = firstOpen; i < N && notes[i].time < t - WIN[3]; i++) {
      if (headJ[i] === -1) {
        headJ[i] = 4; applyJudge(4, notes[i].lane, null, t);
        if (notes[i].type === 'hold') { tailJ[i] = 4; applyJudge(4, notes[i].lane, null, t); }
      }
    }
    while (firstOpen < N && headJ[firstOpen] !== -1) firstOpen++;
    for (let l = 0; l < 9; l++) {
      const i = laneHold[l];
      if (i >= 0 && t >= notes[i].endTime) { laneHold[l] = -1; tailJ[i] = 0; applyJudge(0, l, null, t); }
    }
    if (!ended && judged >= total && t > lastNoteEnd + 1.2) finish();
    if (!ended && songDur && t > songDur + 0.3) finish();

  };

  // ---- input ----
  const laneAt = (x: number, y: number): number => {
    if (Math.hypot((x - cx) / R, (y - cy) / Ry) < 0.38) return -1;
    let best = -1, bd = Infinity;
    for (let l = 0; l < 9; l++) { const d = Math.hypot(x - pts[l][0], y - pts[l][1]); if (d < bd) { bd = d; best = l; } }
    return bd < Math.max(br * 2.2, Math.hypot(R, Ry) * 0.45) ? best : -1;
  };
  const down = (lane: number, ts: number) => { if (lane < 0 || paused || ended || !running) return; lanePress[lane]++; press(lane, songTime(ts)); };
  const up = (lane: number, ts: number) => {
    if (lane < 0) return;
    lanePress[lane] = Math.max(0, lanePress[lane] - 1);
    if (lanePress[lane] === 0 && !paused && !ended) release(lane, songTime(ts));
  };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault();
    const r = cv.getBoundingClientRect();
    const lane = laneAt(e.clientX - r.left, e.clientY - r.top);
    if (lane < 0) return;
    try { cv.setPointerCapture(e.pointerId); } catch { }
    pointerLane.set(e.pointerId, lane);
    down(lane, e.timeStamp);
  });
  const pup = (e: PointerEvent) => { const l = pointerLane.get(e.pointerId); if (l == null) return; pointerLane.delete(e.pointerId); up(l, e.timeStamp); };
  cv.addEventListener('pointerup', pup); cv.addEventListener('pointercancel', pup);
  cv.addEventListener('contextmenu', e => e.preventDefault());
  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'Escape' && e.type === 'keydown') { if (!ended) (paused ? resumeWithCountdown() : pause()); return; }
    const lane = KEYMAP[e.code];
    if (lane == null) return;
    e.preventDefault();
    if (e.type === 'keydown') { if (e.repeat || keyDown.has(e.code)) return; keyDown.add(e.code); down(lane, e.timeStamp); }
    else { if (!keyDown.delete(e.code)) return; up(lane, e.timeStamp); }
  };
  window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey);
  const onVis = () => { if (document.visibilityState === 'hidden' && running && !paused && !ended) pause(); };
  document.addEventListener('visibilitychange', onVis);
  root.querySelector('.live-pause')!.addEventListener('click', () => { if (!ended) pause(); });

  // ---- audio control ----
  const guide = (State.settings.hitSound === 'guide') && !isYt;
  let guideNext = 0; const guideNodes: OscillatorNode[] = [];
  const stopGuide = () => { guideNodes.forEach(o => { try { o.stop(); } catch { } }); guideNodes.length = 0; };
  const startAudio = (fromSongTime: number) => {
    stopGuide(); guideNext = 0; while (guideNext < N && notes[guideNext].time < fromSongTime) guideNext++;
    gain = ctx.createGain(); gain.gain.value = State.settings.musicVol; gain.connect(ctx.destination);
    src = ctx.createBufferSource(); src.buffer = buffer; src.connect(gain);
    const lead = fromSongTime < 0 ? -fromSongTime : 0;
    const when = ctx.currentTime + 0.08;
    startCtx = when - Math.max(fromSongTime, 0) + lead;
    src.start(when + lead, Math.max(fromSongTime, 0));
  };
  const pause = (why = '') => {
    if (paused || ended) return;
    frozenT = songTime(performance.now());
    paused = true;
    if (isYt) { try { yt.pauseVideo(); } catch { } } else ctx.suspend().catch(() => { });
    showPauseMenu(why);
  };
  const resumeWithCountdown = () => {
    ov.hidden = false;
    let n = 3;
    ov.innerHTML = `<div class="count">${n}</div>`;
    const iv = setInterval(async () => {
      n--;
      if (n > 0) { ov.innerHTML = `<div class="count">${n}</div>`; return; }
      clearInterval(iv); ov.hidden = true;
      if (isYt) { ytResumePending = true; lastT = -99; try { if (seekBack != null) { yt.seekTo(seekBack, true); seekBack = null; } yt.playVideo(); } catch { } return; }  // unpaused on PLAYING
      await ctx.resume().catch(() => { });
      paused = false;
    }, 700);
  };
  const stopAudio = () => {
    stopGuide();
    if (isYt) { try { yt?.pauseVideo(); } catch { } return; }
    try { if (src) { gain.gain.setTargetAtTime(0, ctx.currentTime, 0.15); const s2 = src; setTimeout(() => { try { s2.stop(); } catch { } }, 600); } } catch { }
    src = null;
  };
  const cleanup = () => {
    cancelAnimationFrame(raf); ro.disconnect(); stopAudio();
    if (yt) { try { yt.destroy(); } catch { } yt = null; }
    window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey);
    document.removeEventListener('visibilitychange', onVis);
    if (ctx.state === 'suspended') ctx.resume().catch(() => { });
    try { if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); } catch { }
    document.body.classList.remove('in-live');
    root.remove();
  };
  const restart = () => { cleanup(); startLive(song, diff, opts); };

  function showPauseMenu(why = '') {
    ov.hidden = false;
    ov.innerHTML = `<div class="live-card"><h2>PAUSE</h2><p class="sub"></p>${why ? '<p class="why"></p>' : ''}
      <button class="btn primary big block" data-r>${icon('play')}繼續</button>
      <button class="btn ghost big block" data-re>重新開始</button>
      <button class="btn danger big block" data-q>放棄 LIVE</button></div>`;
    (ov.querySelector('.sub') as HTMLElement).textContent = `${song.title} · ${DIFF_LABEL[diff]}`;
    if (why) (ov.querySelector('.why') as HTMLElement).textContent = why;
    ov.querySelector('[data-r]')!.addEventListener('click', resumeWithCountdown);
    ov.querySelector('[data-re]')!.addEventListener('click', restart);
    ov.querySelector('[data-q]')!.addEventListener('click', () => { cleanup(); go('live'); });
  }

  // ---- finish & results ----
  async function finish() {
    if (ended) return;
    ended = true;
    const t = songTime(performance.now());
    frozenT = t;
    stopAudio();
    const acc = total ? counts.reduce((a, c, i) => a + c * ACC_W[i], 0) / total : 0;
    const fc = !failed && counts[2] + counts[3] + counts[4] === 0 && judged >= total;
    const pfc = fc && counts[0] === total;
    const rec: PlayRecord = {
      id: uid(), songId: song.id, songTitle: song.title, difficulty: diff, origin: chart.origin, chartVersion: chart.chartVersion,
      score: Math.round(tscore), baseScore: Math.round(score), rank: rankOf(score), maxCombo, accuracy: Math.round(acc * 10000) / 100, counts: [...counts], total,
      fc, pfc, failed, durationMs: Math.round(Math.max(0, t) * 1000), avgErrMs: errN >= 10 ? Math.round(errSum / errN * 1000) : null,
      exp: failed ? Math.round(EXP_BY_DIFF[diff] / 2) : EXP_BY_DIFF[diff], noteSpeed: st.noteSpeed, playedAt: Date.now(),
      team: tctx ? { name: tctx.team.name, attr: song.attribute || 'smile', bonus: Math.round((tmult - 1) * 1000) / 10, skillPts, healed: Math.round(healed), rescued,
        skills: tctx.skills.filter(s => s.fired).map(s => ({ name: s.sk.name, n: s.fired })) } : null,
    };
    const prevBest = bestFor(song.id, diff);
    const before = progress();
    if (practice) rec.exp = 0; else await savePlay(rec);     // practice runs leave no record and give no EXP
    rewardP = !practice && !failed && Auth.signedIn ? Auth.finishLive(rec.durationMs, tctx ? tctx.team.id : null).catch(e => ({ granted: false, reason: 'error', message: e.message })) : null;
    const after = progress();
    setTimeout(() => showResult(rec, prevBest, before, after), failed ? 900 : 500);
  }

  function showResult(rec: PlayRecord, prev: PlayRecord | null, before: ReturnType<typeof progress>, after: ReturnType<typeof progress>) {
    const newRec = !practice && !rec.failed && (!prev || rec.score > prev.score);
    const sugg = rec.avgErrMs != null && Math.abs(rec.avgErrMs) >= 12 ? clamp(State.settings.judgeOffset + rec.avgErrMs, -200, 200) : null;
    ov.hidden = false;
    ov.innerHTML = `<div class="live-card result">
      <p class="res-song"></p>
      ${practice ? `<div class="res-banner">試玩結束・不留紀錄</div>` : ''}
      ${rec.failed ? `<div class="res-banner fail">LIVE FAILED</div>` : rec.pfc ? `<div class="res-banner pfc">PERFECT FULL COMBO</div>` : rec.fc ? `<div class="res-banner fc">FULL COMBO</div>` : `<div class="res-banner">LIVE CLEAR</div>`}
      <div class="res-main"><div class="rank r-${rec.rank}">${rec.rank}</div>
        <div><small>SCORE</small><b class="res-score">${rec.score.toLocaleString()}</b>${newRec ? `<em class="newrec">NEW RECORD</em>` : prev ? `<small>最高 ${prev.score.toLocaleString()}</small>` : ''}</div></div>
      <ul class="res-j">${JNAME.map((n, i) => `<li><span style="color:${JCOLOR[i]}">${n}</span><b>${rec.counts[i]}</b></li>`).join('')}</ul>
      <ul class="kv dark">
        ${rec.team ? `<li><span>隊伍</span><b data-tname></b></li>
        <li><span>準確分數</span><b>${(rec.baseScore || 0).toLocaleString()}</b></li>
        <li><span>隊伍加成（${ATTR_ZH[rec.team.attr]}）</span><b>+${rec.team.bonus}%</b></li>
        <li class="wrap"><span>技能發動</span><b class="small">${rec.team.skills.length ? rec.team.skills.map(s => `${esc(s.name)} ×${s.n}`).join('、') : '沒有發動'}${rec.team.skillPts ? `（加分 ${rec.team.skillPts.toLocaleString()}）` : ''}${rec.team.healed ? `（回復 ${rec.team.healed}）` : ''}${rec.team.rescued ? `（判定強化 ${rec.team.rescued} 次）` : ''}</b></li>` : ''}
        <li><span>MAX COMBO</span><b>${rec.maxCombo} / ${rec.total}</b></li>
        <li><span>準確率</span><b>${rec.accuracy.toFixed(2)}%</b></li>
        <li><span>遊玩時間</span><b>${fmtTime(rec.durationMs / 1000)}</b></li>
        <li><span>平均時間差</span><b>${rec.avgErrMs == null ? '—' : (rec.avgErrMs > 0 ? `偏慢 ${rec.avgErrMs}` : rec.avgErrMs < 0 ? `偏快 ${-rec.avgErrMs}` : '±0') + ' ms'}</b></li>
        ${rewardP ? `<li><span>星晶</span><b data-reward>領取中…</b></li>${rec.team ? `<li><span>卡片 EXP</span><b data-cexp>計算中…</b></li>` : ''}` : ''}
        ${practice ? '' : `<li><span>EXP</span><b>+${rec.exp}${after.level > before.level ? ` · LEVEL UP! Lv.${after.level}` : ''}</b></li>`}
      </ul>
      ${sugg != null ? `<div class="sugg"><span>你的點擊平均${rec.avgErrMs! > 0 ? '偏慢' : '偏快'} ${Math.abs(rec.avgErrMs!)} ms，建議判定偏移改為 ${sugg > 0 ? '+' : ''}${sugg} ms</span><button class="btn ghost sm" data-apply>套用</button></div>` : ''}
      <div class="row res-btns"><button class="btn ghost big" data-sel>${icon('back')}選歌</button><button class="btn primary big" data-retry>${icon('live')}再來一次</button></div>
    </div>`;
    (ov.querySelector('.res-song') as HTMLElement).textContent = `${song.title} · ${DIFF_LABEL[diff]}`;
    const tn = ov.querySelector('[data-tname]'); if (tn && rec.team) tn.textContent = rec.team.name;
    ov.querySelector('[data-retry]')!.addEventListener('click', restart);
    ov.querySelector('[data-sel]')!.addEventListener('click', () => { cleanup(); go('live'); });
    ov.querySelector('[data-apply]')?.addEventListener('click', async e => { await saveSettings({ judgeOffset: sugg! }); (e.currentTarget as HTMLElement).replaceWith(document.createTextNode('已套用')); });
    (window as any).__MIR_LAST = rec;
    rewardP?.then(r => { const el = ov.querySelector('[data-reward]'); if (!el) return;
      el.textContent = r && r.granted ? `+${r.amount}（今天還有 ${r.remaining_today} 次）` : r && r.reason === 'daily_cap' ? '今日 LIVE 獎勵已達上限' : r && r.reason === 'too_soon' ? '間隔太短，這次沒有獎勵' : '無法領取（' + ((r && r.message) || '網路錯誤') + '）';
      const ce = ov.querySelector('[data-cexp]');
      if (ce) { const cs: any[] = (r && r.cards) || []; const ups = cs.reduce((a, c) => a + (c.levels_up || 0), 0);
        ce.textContent = cs.length ? `每張 +${r.exp}・羈絆 +1（隊長 +2）${ups ? `・升了 ${ups} 級` : ''}` : r && r.reason === 'too_soon' ? '間隔太短，這次沒有 EXP' : '—'; } });
  }

  // ---- rendering ----
  const noteR = () => br * 0.78;
  function drawNote(x: number, y: number, r: number, n: Note, alpha: number) {
    g.globalAlpha = alpha;
    const style = State.settings.noteStyle;
    const main = n.type === 'hold' ? '#7fd6ff' : (n.type === 'double' || n.type === 'multi') ? '#ffcf4d' : '#ff6fae';
    if (style === 'star') {
      g.beginPath();
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.5 : r * 1.05; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      g.closePath(); g.fillStyle = main; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
    } else if (style === 'simple') {
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = '#ffffffee'; g.fill();
      g.lineWidth = 4; g.strokeStyle = main; g.stroke();
    } else {
      const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, main); gr.addColorStop(1, main);
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = gr; g.fill();
      g.lineWidth = 3; g.strokeStyle = '#ffffffdd'; g.stroke();
      g.beginPath(); g.arc(x, y, r * 0.42, 0, Math.PI * 2); g.fillStyle = '#ffffff99'; g.fill();
    }
    g.globalAlpha = 1;
  }

  function draw(t: number, now: number) {
    // background
    g.fillStyle = '#251a45'; g.fillRect(0, 0, W, H);
    const stage = stageFor(W >= H), bgImg = stage || coverImg;
    if (bgImg) {
      const s = Math.max(W / bgImg.width, H / bgImg.height);
      g.globalAlpha = stage ? 1 : 0.55; g.drawImage(bgImg, (W - bgImg.width * s) / 2, (H - bgImg.height * s) / 2, bgImg.width * s, bgImg.height * s); g.globalAlpha = 1;
    }
    const bgr = g.createLinearGradient(0, 0, 0, H);
    if (stage) { bgr.addColorStop(0, '#2a1b4a66'); bgr.addColorStop(1, '#2a1b4a22'); }   // stage art: light tint only, the dim slider does the rest
    else { bgr.addColorStop(0, '#3a2470cc'); bgr.addColorStop(1, '#ff6fae44'); }
    g.fillStyle = bgr; g.fillRect(0, 0, W, H);
    g.fillStyle = `rgba(20,12,40,${State.settings.bgDim})`; g.fillRect(0, 0, W, H);

    drawCutIn(now); tickChips(t, now);
    // spawn point & guide lines
    g.strokeStyle = '#ffffff1f'; g.lineWidth = 2;
    for (let l = 0; l < 9; l++) { const [x, y] = lanePos(l, 1 - br / Math.min(R, Ry)); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); }
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, br * 1.6); glow.addColorStop(0, '#fff6c9cc'); glow.addColorStop(1, '#fff6c900');
    g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, br * 1.6, 0, Math.PI * 2); g.fill();

    // lane buttons
    for (let l = 0; l < 9; l++) {
      const [x, y] = lanePos(l, 1);
      const on = lanePress[l] > 0 || laneHold[l] >= 0;
      const rr = br * (on ? 1.06 : 1), ic = laneIcon[l];
      if (ic) {
        g.globalAlpha = on ? 1 : 0.9; g.drawImage(ic, x - rr, y - rr, rr * 2, rr * 2); g.globalAlpha = 1;
        if (on) { g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fillStyle = '#ffffff40'; g.fill(); }
        g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2);
        g.lineWidth = on ? 6 : 4; g.strokeStyle = on ? '#ffffff' : laneRing[l] || '#ffffffaa'; g.stroke();
        if (l === 4 && tctx) { g.beginPath(); g.arc(x, y, rr + 4, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = '#ffd75ecc'; g.stroke(); }
      } else {
        g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2);
        g.fillStyle = on ? '#ffffff55' : '#ffffff1c'; g.fill();
        g.lineWidth = on ? 5 : 3.5; g.strokeStyle = on ? '#ffd1e6' : '#ffffffaa'; g.stroke();
        g.beginPath(); g.arc(x, y, br * 0.62, 0, Math.PI * 2); g.lineWidth = 1.5; g.strokeStyle = '#ffffff55'; g.stroke();
      }
      if (fine) {
        g.font = `800 ${Math.round(br * (ic ? 0.3 : 0.42))}px "M PLUS Rounded 1c",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const ky = ic ? y + rr * 0.97 : y + 1;
        if (ic) { g.fillStyle = '#2a1b4acc'; g.beginPath(); g.arc(x, ky, br * 0.22, 0, Math.PI * 2); g.fill(); }
        g.fillStyle = ic ? '#ffffff' : '#ffffffaa'; g.fillText(KEYLABEL[l], x, ky + 1);
      }
    }

    // notes (visible window)
    const nr = noteR();
    const groups = new Map<number, number[][]>();
    let lo = firstOpen; while (lo > 0 && notes[lo - 1].endTime > t - 0.5) lo--;
    for (let i = lo; i < N; i++) {
      const n = notes[i];
      if (n.time - t > approach) break;
      const holding = laneHold[n.lane] === i;
      if (headJ[i] !== -1 && !holding) continue;
      const p = holding ? 1 : 1 - (n.time - t) / approach;
      if (p < 0) continue;
      const sc = 0.35 + 0.65 * Math.min(p, 1);
      const [x, y] = lanePos(n.lane, p);
      if (n.type === 'hold') {
        const pt = clamp(1 - (n.endTime - t) / approach, 0, 1);
        const [tx, ty] = lanePos(n.lane, pt);
        g.strokeStyle = holding ? '#bfe9ffdd' : '#7fd6ff88'; g.lineCap = 'round';
        g.lineWidth = nr * 1.3 * (0.35 + 0.65 * pt) + 4; g.beginPath(); g.moveTo(tx, ty); g.lineTo(x, y); g.stroke();
        g.beginPath(); g.arc(tx, ty, nr * (0.35 + 0.65 * pt) * 0.75, 0, Math.PI * 2); g.fillStyle = '#ffffffcc'; g.fill();
      }
      if (n.type === 'double' || n.type === 'multi') {
        const k = Math.round(n.time * 500);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k)!.push([x, y]);
      }
      drawNote(x, y, nr * sc, n, p > 1 ? Math.max(0, 1 - (p - 1) * 4) : 1);
    }
    g.strokeStyle = '#ffffffcc'; g.lineWidth = 3;
    groups.forEach(pts => { if (pts.length < 2) return; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) g.lineTo(q[0], q[1]); g.stroke(); });

    // effects
    let lastJudge: typeof fx[0] | null = null;
    for (const f of fx) {
      const age = t - f.at;
      if (f.kind === 'burst' && age < 0.35 && age >= 0) {
        const [x, y] = lanePos(f.lane, 1);
        if (State.settings.judgeFx) {
          g.beginPath(); g.arc(x, y, br * (1 + age * 2.2), 0, Math.PI * 2);
          g.strokeStyle = JCOLOR[f.j]; g.globalAlpha = 1 - age / 0.35; g.lineWidth = 6 * (1 - age / 0.35) + 1; g.stroke();
          for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + f.at; g.beginPath(); g.arc(x + Math.cos(a) * br * (1 + age * 3), y + Math.sin(a) * br * (1 + age * 3), 3, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); }
          g.globalAlpha = 1;
        }
      }
      if (f.kind === 'judge') lastJudge = f;
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const midY = cy + Ry * 0.45;
    if (combo >= 2) {
      g.fillStyle = '#ffffff'; g.font = `800 ${Math.round(br * 1.1)}px "M PLUS Rounded 1c",sans-serif`;
      g.fillText(String(combo), cx, midY - br * 0.75);
      g.font = `800 ${Math.round(br * 0.36)}px "M PLUS Rounded 1c",sans-serif`; g.fillStyle = '#ffd1e6'; g.fillText('COMBO', cx, midY - br * 0.05);
    }
    if (lastJudge && t - lastJudge.at < 0.6 && t >= lastJudge.at) {
      const age = t - lastJudge.at, s = age < 0.08 ? 0.8 + age * 2.5 : 1;
      g.font = `800 ${Math.round(br * 0.62 * s)}px "M PLUS Rounded 1c",sans-serif`;
      g.globalAlpha = 1 - Math.max(0, age - 0.35) / 0.25;
      g.lineWidth = 5; g.strokeStyle = '#2a1d4d'; g.strokeText(JNAME[lastJudge.j], cx, midY + br * 0.6);
      g.fillStyle = JCOLOR[lastJudge.j]; g.fillText(JNAME[lastJudge.j], cx, midY + br * 0.6);
      g.globalAlpha = 1;
    }

    // HUD
    const pad = hudX, top = hudY;
    const prog = songDur ? clamp(t / songDur, 0, 1) : 0;
    g.fillStyle = '#ffffff22'; g.fillRect(region.x, region.y, region.w, 4); g.fillStyle = '#ffd1e6'; g.fillRect(region.x, region.y, region.w * prog, 4);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#fff'; g.font = `800 ${W < 500 ? 22 : 28}px "M PLUS Rounded 1c",sans-serif`;
    g.fillText(Math.round(tscore).toLocaleString(), pad, top + 30);
    const gw = hudW, gy = top + 40;
    g.fillStyle = '#ffffff26'; g.fillRect(pad, gy, gw, 8);
    const sg = g.createLinearGradient(pad, 0, pad + gw, 0); sg.addColorStop(0, '#7fd6ff'); sg.addColorStop(0.6, '#c3a6ff'); sg.addColorStop(1, '#ffd75e');
    g.fillStyle = sg; g.fillRect(pad, gy, gw * clamp(score / 1e6, 0, 1), 8);
    for (const [v, lbl] of [[450000, 'C'], [600000, 'B'], [750000, 'A'], [900000, 'S']] as [number, string][]) {
      const x = pad + gw * v / 1e6; g.fillStyle = '#ffffffaa'; g.fillRect(x, gy - 2, 2, 12);
      g.font = '800 11px "M PLUS Rounded 1c",sans-serif'; g.fillText(lbl, x - 3, gy + 24);
    }
    const ly = gy + 32;
    g.fillStyle = '#ffffff26'; g.fillRect(pad, ly, gw * 0.7, 10);
    g.fillStyle = life > 30 ? '#ff8cc6' : '#ff4f6e'; g.fillRect(pad, ly, gw * 0.7 * life / LIFE_MAX, 10);
    g.font = '800 12px "M PLUS Rounded 1c",sans-serif'; g.fillStyle = '#fff'; g.fillText(`LIFE ${Math.round(life)}`, pad + gw * 0.7 + 8, ly + 10);
    if (isYt && ytBuffering && running && !paused) { g.textAlign = 'center'; g.font = `800 ${Math.round(br * 0.45)}px "M PLUS Rounded 1c",sans-serif`; g.fillStyle = '#fff'; g.fillText('影片緩衝中…', cx, cy - br * 1.6); }
    if (t < 0) { g.textAlign = 'center'; g.font = `800 ${Math.round(br * 0.6)}px "M PLUS Rounded 1c",sans-serif`; g.fillStyle = '#fff'; g.fillText('READY', cx, cy - br * 1.6); }
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const t = songTime(now);
    if (running && !paused && !ended) update(t);
    draw(t, now);
  }

  async function bootYouTube() {
    msg('載入 YouTube 播放器…');
    if (!(await YTApi.load())) throw new Error(YTApi.reason());
    if (!root.isConnected) return;
    const start = song.ytStart || 0;
    let started = false;
    const begin = () => { if (started) return; started = true; ov.hidden = true; ytClock!.setPlaying(true, performance.now()); running = true; raf = requestAnimationFrame(frame); };
    await new Promise<void>((res, rej) => {
      yt = createYtPlayer(ytBox, song.ytId!, {
        start,
        onReady: p => {
          ytClock = makeYtClock(p);
          const d = p.getDuration ? p.getDuration() : 0; if (d > 0) songDur = d;
          try { p.setVolume(Math.round(State.settings.musicVol * 100)); p.seekTo(start, true); p.playVideo(); } catch { }
          setTimeout(() => {           // mobile browsers may refuse scripted playback: ask for a tap (a real user gesture)
            if (started || !root.isConnected) return;
            ov.hidden = false;
            ov.innerHTML = `<div class="live-card"><p>瀏覽器需要你親自按一下才能開始播放影片。</p><button class="btn primary big block" data-tapplay>${icon('play')}開始播放</button></div>`;
            ov.querySelector('[data-tapplay]')!.addEventListener('click', () => { try { p.playVideo(); } catch { } });
          }, 2500);
          res();
        },
        onState: st => {
          const now = performance.now();
          if (st === YT_STATE.PLAYING) {
            ytBuffering = false;
            if (!started) { begin(); return; }
            ytClock!.setPlaying(true, now);
            if (ytResumePending) { ytResumePending = false; paused = false; }
            else if (paused && !ended) { try { yt.pauseVideo(); } catch { } }   // resumed from the video controls while our menu is open
          } else if (st === YT_STATE.BUFFERING) { ytBuffering = true; ytClock?.setPlaying(false, now); }
          else if (st === YT_STATE.PAUSED) { ytClock?.setPlaying(false, now); if (started && !paused && !ended && !ytResumePending) pause('影片被暫停了。'); }
          else if (st === YT_STATE.ENDED) { ytClock?.setPlaying(false, now); if (started && !ended) finish(); }
        },
        onError: code => {
          const m = ytErrorText(code);
          if (!started) rej(new Error(m));
          else { if (!ended) { pause(m); } }
        },
      });
    });
  }

  (window as any).__MIR_LIVE = { lanes: () => ({ pts: pts.map(p => [...p]), br, region: { ...region } }), songTime: () => songTime(performance.now()), pause: () => pause(), resume: () => resumeWithCountdown() };
  // ---- boot ----
  (async () => {
    try {
      await ctx.resume();
      if (isYt) { await bootYouTube(); return; }
      buffer = await decodeSong(song, msg);
      songDur = buffer.duration;
      if (!root.isConnected) return;
      ov.hidden = true;
      startAudio(-1.6);                      // 1.6 s lead-in so the first notes can approach
      running = true;
      raf = requestAnimationFrame(frame);
    } catch (e: any) {
      ov.innerHTML = `<div class="live-card"><h2>無法開始 LIVE</h2><p class="sub"></p><button class="btn primary big block" data-back>返回</button></div>`;
      (ov.querySelector('.sub') as HTMLElement).textContent = e.message || String(e);
      ov.querySelector('[data-back]')!.addEventListener('click', () => { cleanup(); go('live'); });
    }
  })();
}

// ---------------------------------------------------------------------------------------------
// LIVE SELECT
function canPlay(s: Song) { return s.source === 'youtube' ? !!s.ytId && !isArtifact() && YTApi.status !== 'blocked' : (s.audioLocal || !!s.audioAsset); }

function pageLive() {
  const songs = State.visibleSongs().sort((a, b) => b.createdAt - a.createdAt);
  if (songs.some(x => x.source === 'youtube') && !isArtifact()) YTApi.load();
  view().innerHTML = `
  <header class="page-h"><div><p class="kicker">${icon('live')} LIVE SELECT</p><h1>選擇歌曲</h1></div>
    <div class="speed"><small>音符速度</small><div class="seg">${[1, 1.5, 2, 2.5, 3].map(x => `<button data-speed="${x}" class="${State.settings.noteSpeed === x ? 'on' : ''}">${x.toFixed(1)}</button>`).join('')}</div></div></header>
  ${songs.length ? `<ul class="songs live-songs">${songs.map(s => {
    const ok = canPlay(s);
    return `<li class="song ${ok ? '' : 'dim'}"><button class="song-m row-sel" data-pick="${esc(s.id)}">${coverBox(s)}
      <span class="sm-t"><b>${esc(s.title)}</b><small>${esc(s.artist || '未填寫歌手')}</small>
      <span class="meta"><i>${fmtTime(s.duration)}</i><i>${s.bpm ? s.bpm + ' BPM' : 'BPM 未設定'}</i>${State.charts.get(s.id + '|normal') && !State.charts.get(s.id + '|normal').deleted ? `<i class="cb ok">${icon('check')}${State.charts.get(s.id + '|normal').origin === 'audio' ? '自動譜面' : '已存譜面'}</i>` : ''}${s.source === 'youtube' ? `<i class="src yt">YOUTUBE</i>` : ''}${!ok ? `<i class="cb warn">${icon('alert')}${s.source === 'youtube' ? '此環境無法播放 YouTube' : '此裝置沒有音訊'}</i>` : ''}</span>
      <span class="dmarks">${DIFFS.map(d => { const b = bestFor(s.id, d); return `<i class="dm d-${d} ${b ? 'has' : ''}" title="${DIFF_LABEL[d]}">${b ? esc(b.rank) : '·'}</i>`; }).join('')}</span></span>
      ${icon('play', 'go')}</button></li>`;
  }).join('')}</ul>`
  : `<div class="empty big">${icon('music')}<p>還沒有可以遊玩的歌曲。先到歌曲庫匯入音樂並設定 BPM。</p><a class="btn primary" href="#music">${icon('upload')}前往歌曲庫</a></div>`}
  <p class="hint">${fineHint()}</p>`;
  const v = view();
  v.querySelectorAll<HTMLElement>('[data-speed]').forEach(b => b.addEventListener('click', () => { saveSettings({ noteSpeed: Number(b.dataset.speed) }); v.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('on', x === b)); }));
  v.querySelectorAll<HTMLElement>('[data-pick]').forEach(b => b.addEventListener('click', () => openLiveSetup(b.dataset.pick!)));
  hydrateCovers(v);
}
function fineHint() { return matchMedia('(pointer:fine)').matches ? `鍵盤：${keyLayout().name.replace(/（.*）/, '')} 對應 9 個按鍵（左到右），數字鍵 1–9 也可以用，Esc 暫停。鍵位可在設定中切換。` : '觸控：點擊或長按畫面上的 9 個圓形按鍵，兩指可同時操作。'; }

function chartOriginText(s: Song, g: { chart: Chart; saved: boolean } | null): string {
  if (!g) return '';
  if (g.chart.origin === 'audio') return `<b>自動分析譜面</b>：依音訊的節拍、Onset（音頭）與段落能量產生。這是演算法推估的結果，並非百分之百準確，若覺得對不準可到「管理譜面」調整或重新生成。`;
  if (g.chart.origin === 'manual') return `<b>人工製作譜面</b>`;
  return `<b>BPM 節拍譜</b>：依 BPM 與 Offset 排列音符，不分析音訊內容。${s.source === 'youtube' ? 'YouTube 歌曲只能使用這種譜面。' : '可到「管理譜面」分析音樂，產生跟著真實節奏的自動譜面。'}`;
}
function openLiveSetup(id: string) {
  const s = State.songs.get(id);
  if (!s) return;
  if (!hasAnyChart(s)) {
    openSheet('需要譜面', `<p class="lead">「${esc(s.title)}」還沒有譜面。${s.source === 'upload' ? '可以讓系統分析音樂，自動產生四種難度的譜面；或手動設定 BPM 使用節拍譜。' : 'YouTube 歌曲需要設定 BPM 才能產生節拍譜。'}</p>
      ${s.source === 'upload' ? `<button class="btn primary block big" data-ana>${icon('star')}分析音樂並產生譜面</button>` : ''}
      <button class="btn ghost block big" data-set style="margin-top:10px">${icon('music')}手動設定 BPM</button>`, (root, close) => {
      root.querySelector('[data-set]')!.addEventListener('click', () => { close(); openSongDetail(id); });
      root.querySelector('[data-ana]')?.addEventListener('click', () => { close(); openChartManager(id, true); });
    });
    return;
  }
  let sel: Difficulty = (localStorageGet('mir.lastDiff') as Difficulty) || 'normal';
  if (!getChart(s, sel)) sel = DIFFS.find(d => getChart(s, d))!;
  const cards = DIFFS.map(d => {
    const g = getChart(s, d);
    const b = bestFor(s.id, d);
    if (!g) return `<button class="dcard d-${d}" data-d="${d}" disabled><b>${DIFF_LABEL[d]}</b><small>沒有譜面</small></button>`;
    return `<button class="dcard d-${d}" data-d="${d}"><b>${DIFF_LABEL[d]}</b><span class="stars">${'★'.repeat(Math.min(g.check.stars, 12))}</span>
      <small>${g.chart.totalNotes} 音符 · 長按 ${g.check.holds} · 雙押 ${g.check.doubles}</small>
      <small class="best">${b ? `${esc(b.rank)} · ${b.score.toLocaleString()}${b.pfc ? ' · PFC' : b.fc ? ' · FC' : ''}` : '尚未遊玩'}</small></button>`;
  }).join('');
  const bpmLine = (() => { const g = getChart(s, sel)!; return `${g.chart.bpm} BPM · ${fmtTime(s.duration)}`; })();
  openSheet('LIVE 準備', `
    <div class="setup-top">${coverBox(s, 'sm')}<div><b class="st-title"></b><small>${bpmLine}</small></div><button class="btn ghost sm" data-mgr style="margin-left:auto">${icon('editor')}管理譜面</button></div>
    <div class="dgrid">${cards}</div>
    <div class="chart-note" data-origin></div>
    <div class="chk" data-chk></div>
    <div class="setup-team" data-team></div>
    <div class="setup-timing"><span>${icon('music')}時間</span>
      <small data-tm></small>
      <span class="tm-step"><button class="btn ghost sm" data-sh="-10" aria-label="譜面提早 10 毫秒">−10</button><b data-shv></b><button class="btn ghost sm" data-sh="10" aria-label="譜面延後 10 毫秒">+10</button></span>
      <button class="btn ghost sm" data-cal>節拍校準</button></div>
    ${s.source === 'youtube' ? `<div class="chart-note">${icon('yt')}<span><b>YouTube 模式</b>：影片會顯示在畫面上方（依 YouTube 規範不可遮擋）。嵌入播放器無法取得音訊波形，因此只能使用 BPM 節拍譜。</span></div>` : ''}
    ${canPlay(s) ? '' : `<div class="err">${s.source === 'youtube' ? esc(YTApi.reason()) : '這台裝置沒有此歌曲的音訊檔，且雲端沒有副本，無法開始。'}</div>`}
    <button class="btn primary block big" data-go ${canPlay(s) ? '' : 'disabled'}>${icon('live')}LIVE START</button>`, (root, close) => {
    (root.querySelector('.st-title') as HTMLElement).textContent = s.title;
    const paint = () => {
      root.querySelectorAll<HTMLElement>('[data-d]').forEach(b => b.classList.toggle('on', b.dataset.d === sel));
      const g = getChart(s, sel)!;
      (root.querySelector('[data-origin]') as HTMLElement).innerHTML = icon(g.chart.origin === 'audio' ? 'music' : 'star') + `<span>${chartOriginText(s, g)}</span>`;
      (root.querySelector('[data-chk]') as HTMLElement).innerHTML = g.check.ok ? `<span class="okc">${icon('check')}譜面檢查通過</span> · 平均 ${g.check.nps.toFixed(1)} 音符/秒`
        : `<span class="bad">${icon('alert')}譜面檢查發現 ${g.check.issues.length} 個問題</span>：${g.check.issues.slice(0, 3).map(esc).join('、')}`;
    };
    root.querySelectorAll<HTMLElement>('[data-d]').forEach(b => b.addEventListener('click', () => { sel = b.dataset.d as Difficulty; localStorageSet('mir.lastDiff', sel); paint(); }));
    root.querySelector('[data-go]')!.addEventListener('click', () => startLive(s, sel));
    const paintTiming = () => {
      const o = State.settings.judgeOffset, sh = s.chartShiftMs || 0;
      (root.querySelector('[data-tm]') as HTMLElement).textContent = `判定偏移 ${o > 0 ? '+' : ''}${o} ms（全部歌曲）・這首歌的譜面偏移：`;
      (root.querySelector('[data-shv]') as HTMLElement).textContent = `${sh > 0 ? '+' : ''}${sh} ms`;
    };
    root.querySelectorAll<HTMLElement>('[data-sh]').forEach(b => b.addEventListener('click', async () => { s.chartShiftMs = clamp((s.chartShiftMs || 0) + +b.dataset.sh!, -300, 300); await saveSong(s); paintTiming(); }));
    root.querySelector('[data-cal]')!.addEventListener('click', () => openCalibration(paintTiming));
    paintTiming();
    const paintTeam = () => {
      const box = root.querySelector<HTMLElement>('[data-team]')!;
      const attr = s.attribute || 'smile';
      const chips = `<div class="st-attr"><span>歌曲屬性</span><div class="seg">${['smile', 'pure', 'cool'].map(a => `<button data-sa="${a}" class="${a === attr ? 'on' : ''}">${ATTR_ZH[a]}</button>`).join('')}</div></div>`;
      if (isArtifact() || !Auth.configured()) { box.innerHTML = ''; return; }
      if (!Auth.signedIn) { box.innerHTML = `<p class="hint">${icon('team')} 登入後可以帶著隊伍上場：隊伍能力會加成分數，技能會在 LIVE 中發動。</p>`; return; }
      if (!teamsLoaded) { box.innerHTML = chips + `<div class="st-team"><span class="spin"></span><small>正在載入隊伍…</small></div>`; return; }
      const t = Teams.active(); const pw = teamPower(t, attr);
      // one button per team: tap to choose which team goes on stage
      const pick = Teams.list.length ? `<div class="st-tpick">${Teams.list.map(x => { const p = teamPower(x, attr);
        return `<button data-tp="${x.id}" class="${t && x.id === t.id ? 'on' : ''}" ${x.members.some(Boolean) ? '' : 'disabled'}><b></b><small>${x.members.some(Boolean) ? `戰力 ${p.appeal.toLocaleString()}` : '空隊伍'}</small></button>`; }).join('')}</div>` : '';
      box.innerHTML = chips + pick + (t && t.members.some(Boolean)
        ? `<div class="st-faces">${t.members.map((id, k) => { const d = id ? defOfInv(invById(id)) : null;
            return `<span class="${k === t.leader_slot ? 'lead' : ''} ${d ? 'a-' + d.attribute : ''}">${d ? `<img src="${cardFace(d.id)}" data-face="${esc(d.id)}" alt="">` : ''}</span>`; }).join('')}</div>
          <div class="st-team"><span>${icon('team')}<b data-tn></b></span><small>${ATTR_ZH[attr]} 戰力 ${pw.appeal.toLocaleString()}・分數 +${Math.round((pw.mult - 1) * 100)}%・技能 ${pw.perCard.filter(c => c && c.def.skill).length} 張</small><button class="btn ghost sm" data-et>編輯隊伍</button></div>`
        : `<div class="st-team"><span>${icon('team')}還沒有隊伍</span><button class="btn ghost sm" data-et>編成隊伍</button></div>`);
      const tn = box.querySelector('[data-tn]'); if (tn && t) tn.textContent = t.name;
      box.querySelectorAll<HTMLElement>('[data-tp]').forEach(b => { b.querySelector('b')!.textContent = Teams.list.find(x => x.id === b.dataset.tp)?.name || '';
        b.addEventListener('click', async () => { await Teams.setActive(b.dataset.tp!); paintTeam(); }); });
      box.querySelectorAll<HTMLElement>('[data-sa]').forEach(b => b.addEventListener('click', async () => { s.attribute = b.dataset.sa as any; await saveSong(s); paintTeam(); }));
      box.querySelector('[data-et]')?.addEventListener('click', () => { close(); go('team'); });
    };
    let teamsLoaded = !Auth.econReady;
    paintTeam();
    if (Auth.econReady) Auth.econReady.then(() => { teamsLoaded = true; if (root.isConnected) paintTeam(); });
    root.querySelector('[data-mgr]')!.addEventListener('click', () => { close(); openChartManager(s.id); });
    paint();
    hydrateCovers(root);
  });
}
function localStorageGet(k: string) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k: string, v: string) { try { localStorage.setItem(k, v); } catch { } }
