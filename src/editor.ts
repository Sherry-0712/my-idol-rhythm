// ===== PHASE 6: Card editor =====
// A design is a stack of layers drawn on a 600×800 card. Designs are stored locally (IndexedDB) and synced as
// `design-<id>` docs; uploaded pictures are stored as blobs and uploaded once as cloud assets.
// Applying a design to an owned card only changes how the card looks ("skin"), never its stats or skill.

const CW = 600, CH = 800, CR = 34;

type LayerType = 'fill' | 'image' | 'deco' | 'text' | 'frame';
interface DLayer {
  id: string; type: LayerType; name: string; visible: boolean; locked: boolean;
  x: number; y: number; w: number; h: number; rot: number; opacity: number;
  fill?: { mode: 'solid' | 'linear' | 'radial'; c1: string; c2: string; angle: number };
  src?: { kind: 'upload'; id: string } | { kind: 'card'; defId: string };
  crop?: { l: number; t: number; r: number; b: number }; flipX?: boolean; fit?: 'cover';
  shape?: string; color?: string; color2?: string; attr?: string;
  text?: string; bind?: '' | 'name' | 'title' | 'rarity'; font?: string; size?: number; weight?: number;
  stroke?: { color: string; width: number }; shadow?: { color: string; blur: number }; align?: 'left' | 'center' | 'right'; spacing?: number;
  frame?: { style: string; c1: string; c2: string; width: number };
}
interface DesignImage { asset: string | null; w: number; h: number; mime: string; name?: string }
interface Design {
  id: string; name: string; template: string; baseDef: string | null; target?: string | null;
  layers: DLayer[]; images: Record<string, DesignImage>; createdAt: number; updatedAt: number; deleted?: boolean;
}

const FONTS: Record<string, { label: string; css: string }> = {
  round: { label: '圓體', css: "'M PLUS Rounded 1c','Hiragino Maru Gothic ProN','PingFang TC','Microsoft JhengHei',sans-serif" },
  sans: { label: '黑體', css: "'Noto Sans TC','PingFang TC','Microsoft JhengHei',sans-serif" },
  serif: { label: '明體', css: "'Noto Serif TC','Songti TC','PMingLiU','MingLiU',serif" },
  hand: { label: '楷體', css: "'Kaiti TC','BiauKai','DFKai-SB','KaiTi',cursive" },
};

// decoration shapes, drawn from SVG paths in a 100×100 box
const DECO: Record<string, { label: string; path?: string; c1: string; c2?: string }> = {
  star: { label: '星星', path: 'M50 4L62 37 97 38 69 59 79 94 50 73 21 94 31 59 3 38 38 37Z', c1: '#ffd75e' },
  heart: { label: '愛心', path: 'M50 92C18 70 2 52 2 30 2 14 15 4 29 4 39 4 46 10 50 18 54 10 61 4 71 4 85 4 98 14 98 30 98 52 82 70 50 92Z', c1: '#ff7fb2' },
  bow: { label: '蝴蝶結', path: 'M50 50C38 30 10 14 4 26 0 36 6 62 12 72 22 80 40 64 50 50ZM50 50C62 30 90 14 96 26 100 36 94 62 88 72 78 80 60 64 50 50ZM42 50C42 42 58 42 58 50 58 58 42 58 42 50ZM46 56L34 96 44 92 50 98 52 62ZM54 56L66 96 56 92 50 98 48 62Z', c1: '#ff8fb8' },
  flower: { label: '花朵', c1: '#ffb3cf', c2: '#ffe27a' },
  sparkle: { label: '閃光', path: 'M50 0C54 34 66 46 100 50 66 54 54 66 50 100 46 66 34 54 0 50 34 46 46 34 50 0Z', c1: '#fff6b0' },
  note: { label: '音符', path: 'M38 72A16 13 0 1 1 38 71.9ZM50 74V8L86 18V36L58 28V74Z', c1: '#8f7bea' },
  ribbon: { label: '緞帶', path: 'M10 30H90V70H10ZM10 38L0 50 10 62ZM90 38L100 50 90 62ZM0 34H12V82L6 74 0 82ZM100 34H88V82L94 74 100 82Z', c1: '#ff6fae' },
  glow: { label: '光效', c1: '#fff7c9' },
  rays: { label: '光芒', c1: '#ffffff' },
  bubble: { label: '泡泡', c1: '#bfe7ff' },
  lace: { label: '裝飾框', c1: '#ffffff' },
  panel: { label: '名牌底板', c1: '#fffaf5' },
  circle: { label: '圓形', c1: '#ffd1e6' },
  attr: { label: '屬性徽章', c1: '#ff6fae' },
};
const ATTR_PATH: Record<string, string> = {
  smile: 'M0 8C-10 0-12-6-8-10C-5-13-1-12 0-8C1-12 5-13 8-10C12-6 10 0 0 8Z',
  pure: 'M0-11C6-4 9 1 9 5A9 9 0 0 1-9 5C-9 1-6-4 0-11Z',
  cool: 'M0-11L3-3.5 11-3.5 4.6 1.4 7 9.5 0 4.6 -7 9.5 -4.6 1.4 -11-3.5 -3-3.5Z',
};
const BG_PRESETS: [string, string, string][] = [   // mode, c1, c2
  ['linear', '#ffe0ef', '#cfe8ff'], ['linear', '#fff1b8', '#ffc2dc'], ['linear', '#d6f5e6', '#cfe8ff'], ['linear', '#e3d9ff', '#ffd1e3'],
  ['radial', '#ffffff', '#ffb3d1'], ['radial', '#fff7d6', '#9fd8ff'], ['linear', '#2c2350', '#8f7bea'], ['linear', '#ff9fc6', '#ffe08a'],
  ['solid', '#ffffff', '#ffffff'], ['solid', '#ffe6f1', '#ffe6f1'], ['solid', '#e6f4ff', '#e6f4ff'], ['solid', '#3b3355', '#3b3355'],
];
const FRAME_STYLE_LABEL: Record<string, string> = { N: 'N 基礎', R: 'R 可愛', SR: 'SR 華麗', SSR: 'SSR 特效', UR: 'UR 豪華' };

// ---------------- data: designs & skins ----------------
const Designs = new Map<string, Design>();
let Skins: Record<string, { designId: string | null; at: number }> = {};

function liveDesigns(): Design[] { return [...Designs.values()].filter(d => !d.deleted).sort((a, b) => b.updatedAt - a.updatedAt); }

async function loadDesignsLocal() {
  for (const r of await Local.all('charts')) if (r.kind === 'design') { const { key: _k, kind: _kd, ...d } = r; Designs.set(d.id, d); }
  Skins = (await Local.get('kv', 'skins')) || {};
}
async function storeDesignLocal(d: Design) { await Local.put('charts', { ...d, key: 'd|' + d.id, kind: 'design' }); }
async function saveDesign(d: Design) {
  d.updatedAt = Date.now();
  Designs.set(d.id, d);
  await storeDesignLocal(d);
  faceDirty(d.id);
  await Sync.enqueue('design:' + d.id);
}
async function deleteDesign(id: string) {
  const d = Designs.get(id); if (!d) return;
  const others = liveDesigns().filter(x => x.id !== id);
  for (const [imgId, im] of Object.entries(d.images)) {
    const shared = others.some(o => o.images[imgId]);
    if (shared) continue;
    await Local.del('blobs', 'dimg:' + imgId);
    if (im.asset && Cloud.canUpload) { try { await Cloud.be!.remove(im.asset); } catch (e) { console.warn(e); } }
  }
  const tomb: Design = { ...d, layers: [], images: {}, deleted: true, updatedAt: Date.now() };
  Designs.set(id, tomb); await storeDesignLocal(tomb);
  for (const [defId, s] of Object.entries(Skins)) if (s.designId === id) await setSkin(defId, null, false);
  await Sync.enqueue('design:' + id); await Sync.enqueue('skins');
  State.emit();
}
async function setSkin(defId: string, designId: string | null, push = true) {
  Skins = { ...Skins, [defId]: { designId, at: Date.now() } };
  await Local.put('kv', Skins, 'skins');
  document.querySelectorAll<HTMLImageElement>(`img[data-face="${defId}"]`).forEach(i => i.src = cardFace(defId));
  if (push) await Sync.enqueue('skins');
  State.emit();
}
async function mergeDesign(id: string, r: any) {
  const l = Designs.get(id);
  if (!l || (r.updatedAt || 0) > l.updatedAt) { const d = { ...r, id } as Design; Designs.set(id, d); await storeDesignLocal(d); faceDirty(id); }
  else if (l.updatedAt > (r.updatedAt || 0)) await Sync.enqueue('design:' + id);
}
async function mergeSkins(r: any) {
  const remote = (r && r.map) || {};
  let changed = false, push = false;
  const m = { ...Skins };
  for (const [k, v] of Object.entries<any>(remote)) { if (!m[k] || v.at > m[k].at) { m[k] = v; changed = true; } else if (m[k].at > v.at) push = true; }
  for (const k of Object.keys(m)) if (!remote[k]) push = true;
  if (changed) { Skins = m; await Local.put('kv', Skins, 'skins'); }
  if (push) await Sync.enqueue('skins');
}
async function pushDesign(id: string) {
  const d = Designs.get(id); if (!d) return;
  let touched = false;
  for (const [imgId, im] of Object.entries(d.images)) {
    if (im.asset || !Cloud.canUpload) continue;
    const b = await Local.get<Blob>('blobs', 'dimg:' + imgId);
    if (b) { im.asset = await Cloud.be!.upload(b, 'design', im.mime || b.type || 'image/png'); touched = true; }
  }
  if (touched) await storeDesignLocal(d);
  await Cloud.setDoc('design-' + id, d);
}

// ---------------- image loading ----------------
const EdImg = new Map<string, HTMLImageElement>();
const srcKey = (s: any) => s ? (s.kind === 'upload' ? 'u:' + s.id : 'c:' + s.defId) : '';
function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => rej(new Error('圖片載入失敗')); i.src = url; });
}
function cardArtUrl(defId: string): string {
  const def = CARD_BY_ID.get(defId); if (!def) return '';
  if (def.image && CardImgData.has(def.image)) return CardImgData.get(def.image)!;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cardSvg(def, true));
}
async function uploadBlob(d: Design, id: string): Promise<Blob | null> {
  let b = await Local.get<Blob>('blobs', 'dimg:' + id);
  const im = d.images[id];
  if (!b && im && im.asset && Cloud.ready) {
    try { const r = await fetch(await Cloud.be!.url(im.asset)); if (r.ok) { b = await r.blob(); await Local.put('blobs', b, 'dimg:' + id); } } catch (e) { console.warn(e); }
  }
  return b || null;
}
async function ensureImages(d: Design): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const l of d.layers) {
    if (l.type !== 'image' || !l.src) continue;
    const k = srcKey(l.src); if (EdImg.has(k)) continue;
    const src = l.src;
    jobs.push((async () => {
      try {
        if (src.kind === 'card') EdImg.set(k, await loadImg(await cardArtSrc(src.defId)));
        else { const b = await uploadBlob(d, src.id); if (b) EdImg.set(k, await loadImg(URL.createObjectURL(b))); }
      } catch (e) { console.warn(e); }
    })());
  }
  await Promise.all(jobs);
  const fams = new Set(d.layers.filter(l => l.type === 'text').map(l => `${l.weight || 700} 40px ${(FONTS[l.font || 'round'] || FONTS.round).css}`));
  try { await Promise.all([...fams].map(f => (document as any).fonts.load(f))); } catch { }
}

// ---------------- drawing ----------------
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const pathCache = new Map<string, Path2D>();
function P(d: string): Path2D { let p = pathCache.get(d); if (!p) { p = new Path2D(d); pathCache.set(d, p); } return p; }
function bindText(l: DLayer, def: any): string {
  if (!l.bind || !def) return l.text || '';
  if (l.bind === 'rarity') return def.rarity;
  if (l.bind === 'title') return def.title;
  const ch = CHAR_BY_ID.get(def.characterId); return ch ? ch.name : (l.text || '');
}
function textMetrics(ctx: CanvasRenderingContext2D, l: DLayer, def: any) {
  const size = l.size || 40;
  ctx.font = `${l.weight || 700} ${size}px ${(FONTS[l.font || 'round'] || FONTS.round).css}`;
  const lines = bindText(l, def).split('\n');
  const lh = size * 1.25;
  return { lines, lh, size, width: Math.max(1, ...lines.map(t => ctx.measureText(t).width + (l.spacing || 0) * Math.max(0, [...t].length - 1))), height: lh * lines.length };
}
function drawText(ctx: CanvasRenderingContext2D, l: DLayer, def: any) {
  const m = textMetrics(ctx, l, def);
  ctx.textBaseline = 'middle';
  const align = l.align || 'center';
  ctx.textAlign = 'left';
  (ctx as any).letterSpacing = (l.spacing || 0) + 'px';
  m.lines.forEach((t, i) => {
    const tw = ctx.measureText(t).width;
    const x = align === 'left' ? -l.w / 2 : align === 'right' ? l.w / 2 - tw : -tw / 2;
    const y = -m.height / 2 + m.lh * (i + 0.5);
    if (l.stroke && l.stroke.width > 0) { ctx.lineJoin = 'round'; ctx.lineWidth = l.stroke.width * 2; ctx.strokeStyle = l.stroke.color; ctx.strokeText(t, x, y); }
    if (l.shadow && l.shadow.blur > 0) { ctx.shadowColor = l.shadow.color; ctx.shadowBlur = l.shadow.blur; ctx.shadowOffsetY = l.shadow.blur / 4; }
    ctx.fillStyle = l.color || '#3f2f5c'; ctx.fillText(t, x, y);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  });
  (ctx as any).letterSpacing = '0px';
}
function fillStyleFor(ctx: CanvasRenderingContext2D, f: NonNullable<DLayer['fill']>, w: number, h: number): string | CanvasGradient {
  if (f.mode === 'solid') return f.c1;
  if (f.mode === 'radial') { const g = ctx.createRadialGradient(0, -h * 0.1, 0, 0, 0, Math.hypot(w, h) / 2); g.addColorStop(0, f.c1); g.addColorStop(1, f.c2); return g; }
  const a = (f.angle || 0) * Math.PI / 180, r = Math.abs(w / 2 * Math.sin(a)) + Math.abs(h / 2 * Math.cos(a));
  const g = ctx.createLinearGradient(-Math.sin(a) * r, -Math.cos(a) * r, Math.sin(a) * r, Math.cos(a) * r);
  g.addColorStop(0, f.c1); g.addColorStop(1, f.c2); return g;
}
function drawDeco(ctx: CanvasRenderingContext2D, l: DLayer) {
  const w = l.w, h = l.h, c1 = l.color || '#ff7fb2', c2 = l.color2 || '#ffe27a', k = l.shape || 'star';
  const D = DECO[k];
  if (k === 'flower') {
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 - Math.PI / 2; ctx.beginPath(); ctx.ellipse(Math.cos(a) * w * 0.24, Math.sin(a) * h * 0.24, w * 0.2, h * 0.2, 0, 0, Math.PI * 2); ctx.fillStyle = c1; ctx.fill(); }
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.14, h * 0.14, 0, 0, Math.PI * 2); ctx.fillStyle = c2; ctx.fill(); return;
  }
  if (k === 'glow') { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, c1); g.addColorStop(1, c1 + '00'); ctx.save(); ctx.scale(w / 2, h / 2); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return; }
  if (k === 'rays') {
    ctx.save(); ctx.scale(w / 2, h / 2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, c1); g.addColorStop(1, c1 + '00'); ctx.fillStyle = g;
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 1, a - 0.08, a + 0.08); ctx.closePath(); ctx.fill(); }
    ctx.restore(); return;
  }
  if (k === 'bubble') {
    ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fillStyle = c1 + '55'; ctx.fill(); ctx.lineWidth = Math.max(2, w * 0.04); ctx.strokeStyle = c1; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-w * 0.18, -h * 0.18, w * 0.1, h * 0.06, -0.7, 0, Math.PI * 2); ctx.fillStyle = '#ffffffcc'; ctx.fill(); return;
  }
  if (k === 'lace') {
    const n = Math.max(8, Math.round((w + h) / 28)); ctx.fillStyle = c1;
    const per = 2 * (w + h), step = per / n;
    for (let i = 0; i < n; i++) {
      let t = i * step, x: number, y: number;
      if (t < w) { x = -w / 2 + t; y = -h / 2; } else if ((t -= w) < h) { x = w / 2; y = -h / 2 + t; } else if ((t -= h) < w) { x = w / 2 - t; y = h / 2; } else { t -= w; x = -w / 2; y = h / 2 - t; }
      ctx.beginPath(); ctx.arc(x, y, step * 0.42, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineWidth = Math.max(2, step * 0.18); ctx.strokeStyle = c1; ctx.strokeRect(-w / 2, -h / 2, w, h); return;
  }
  if (k === 'panel') { roundRect(ctx, -w / 2, -h / 2, w, h, Math.min(w, h) * 0.16); ctx.fillStyle = c1; ctx.fill(); if (l.color2) { ctx.lineWidth = 4; ctx.strokeStyle = l.color2; ctx.stroke(); } return; }
  if (k === 'circle') { ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fillStyle = c1; ctx.fill(); return; }
  if (k === 'attr') {
    ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fillStyle = c1; ctx.fill(); ctx.lineWidth = w * 0.07; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.save(); ctx.scale(w / 30, h / 30); ctx.fillStyle = '#fff'; ctx.fill(P(ATTR_PATH[l.attr || 'smile'] || ATTR_PATH.smile)); ctx.restore(); return;
  }
  if (D && D.path) { ctx.save(); ctx.translate(-w / 2, -h / 2); ctx.scale(w / 100, h / 100); ctx.fillStyle = c1; ctx.fill(P(D.path), 'evenodd'); ctx.restore(); }
}
function drawFrame(ctx: CanvasRenderingContext2D, f: NonNullable<DLayer['frame']>) {
  const fw = f.width || 18, st = f.style || 'N';
  let paint: string | CanvasGradient = f.c1;
  if (st !== 'N') {
    const g = ctx.createLinearGradient(0, 0, CW, CH);
    if (st === 'UR') ['#ff6fae', '#ffd75e', '#7fe3a8', '#7fd6ff', '#b58cff', '#ff6fae'].forEach((c, i, a) => g.addColorStop(i / (a.length - 1), i % 2 ? f.c2 : (i === 0 || i === a.length - 1 ? f.c1 : c)));
    else { g.addColorStop(0, f.c1); g.addColorStop(0.5, f.c2); g.addColorStop(1, f.c1); }
    paint = g;
  }
  ctx.lineWidth = fw; ctx.strokeStyle = paint; roundRect(ctx, fw / 2, fw / 2, CW - fw, CH - fw, CR - fw / 4); ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = '#ffffffd9'; roundRect(ctx, fw + 5, fw + 5, CW - 2 * fw - 10, CH - 2 * fw - 10, Math.max(6, CR - fw)); ctx.stroke();
  const corners: [number, number][] = [[fw + 4, fw + 4], [CW - fw - 4, fw + 4], [fw + 4, CH - fw - 4], [CW - fw - 4, CH - fw - 4]];
  const shape = (k: string, x: number, y: number, s: number, c: string) => { ctx.save(); ctx.translate(x - s / 2, y - s / 2); ctx.scale(s / 100, s / 100); ctx.fillStyle = c; ctx.fill(P(DECO[k].path!)); ctx.restore(); };
  if (st === 'R') corners.forEach(([x, y]) => shape('heart', x, y, fw * 1.9, f.c2 === '#ffffff' ? '#ff8fb8' : f.c2));
  if (st === 'SR') corners.forEach(([x, y]) => { ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillStyle = f.c2; ctx.fillRect(-fw * 0.7, -fw * 0.7, fw * 1.4, fw * 1.4); ctx.strokeStyle = f.c1; ctx.lineWidth = 3; ctx.strokeRect(-fw * 0.7, -fw * 0.7, fw * 1.4, fw * 1.4); ctx.restore(); });
  if (st === 'SSR' || st === 'UR') {
    const pts: [number, number][] = [...corners, [CW / 2, fw / 2], [CW / 2, CH - fw / 2], [fw / 2, CH / 2], [CW - fw / 2, CH / 2]];
    pts.forEach(([x, y], i) => shape('sparkle', x, y, fw * (i < 4 ? 3.2 : 2.2), '#ffffff'));
  }
  if (st === 'UR') corners.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, fw * 0.55, 0, Math.PI * 2); ctx.fillStyle = f.c2; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke(); });
}
/** draw a design in card units (0..600 × 0..800); caller sets the transform */
function drawDesign(ctx: CanvasRenderingContext2D, d: Design, def: any) {
  ctx.save();
  roundRect(ctx, 0, 0, CW, CH, CR); ctx.clip();
  for (const l of d.layers) {
    if (!l.visible) continue;
    ctx.save();
    ctx.globalAlpha = clamp(l.opacity ?? 1, 0, 1);
    if (l.type === 'frame' && l.frame) { drawFrame(ctx, l.frame); ctx.restore(); continue; }
    ctx.translate(l.x, l.y); ctx.rotate((l.rot || 0) * Math.PI / 180);
    if (l.type === 'fill' && l.fill) { ctx.fillStyle = fillStyleFor(ctx, l.fill, l.w, l.h); ctx.fillRect(-l.w / 2, -l.h / 2, l.w, l.h); }
    else if (l.type === 'image') {
      const img = EdImg.get(srcKey(l.src));
      if (img) {
        const c = l.crop || { l: 0, t: 0, r: 0, b: 0 }, nw = img.naturalWidth, nh = img.naturalHeight;
        let sx = nw * c.l, sy = nh * c.t, sw = Math.max(1, nw * (1 - c.l - c.r)), sh = Math.max(1, nh * (1 - c.t - c.b));
        if (l.fit === 'cover') { const ar = l.w / l.h; if (sw / sh > ar) { const nsw = sh * ar; sx += (sw - nsw) / 2; sw = nsw; } else { const nsh = sw / ar; sy += (sh - nsh) / 2; sh = nsh; } }
        if (l.flipX) ctx.scale(-1, 1);
        ctx.drawImage(img, sx, sy, sw, sh, -l.w / 2, -l.h / 2, l.w, l.h);
      } else { ctx.fillStyle = '#e9e3f3'; ctx.fillRect(-l.w / 2, -l.h / 2, l.w, l.h); ctx.fillStyle = '#9a8fb3'; ctx.font = '600 22px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('圖片載入中…', 0, 8); }
    }
    else if (l.type === 'deco') drawDeco(ctx, l);
    else if (l.type === 'text') drawText(ctx, l, def);
    ctx.restore();
  }
  ctx.restore();
}
function designDef(d: Design, override?: string | null): any { return CARD_BY_ID.get(override || d.target || d.baseDef || '') || null; }
async function renderDesignBlob(d: Design, scale = 1, defId?: string | null): Promise<Blob> {
  await ensureImages(d);
  const c = document.createElement('canvas'); c.width = CW * scale; c.height = CH * scale;
  const ctx = c.getContext('2d')!; ctx.scale(scale, scale);
  drawDesign(ctx, d, designDef(d, defId));
  return await new Promise<Blob>((res, rej) => { try { c.toBlob(b => b ? res(b) : rej(new Error('匯出失敗')), 'image/png'); } catch (e) { rej(new Error('瀏覽器不允許匯出這張圖（安全限制）')); } });
}

// ---------------- card faces (skins) used by the collection ----------------
const FaceCache = new Map<string, string>();   // `${defId}@${designId}@${updatedAt}` → blob URL
const FaceBusy = new Set<string>();
function faceDirty(designId: string) {
  for (const [defId, s] of Object.entries(Skins)) if (s.designId === designId) setTimeout(() => document.querySelectorAll<HTMLImageElement>(`img[data-face="${defId}"]`).forEach(i => i.src = cardFace(defId)), 0);
}
function cardFace(defId: string): string {
  const s = Skins[defId];
  const d = s && s.designId ? Designs.get(s.designId) : null;
  if (!d || d.deleted) return cardImg(defId);
  const k = `${defId}@${d.id}@${d.updatedAt}`;
  const u = FaceCache.get(k); if (u) return u;
  if (!FaceBusy.has(k)) {
    FaceBusy.add(k);
    renderDesignBlob(d, 1, defId).then(b => {
      const url = URL.createObjectURL(b); FaceCache.set(k, url);
      document.querySelectorAll<HTMLImageElement>(`img[data-face="${defId}"]`).forEach(i => i.src = url);
    }).catch(e => console.warn('skin', e)).finally(() => FaceBusy.delete(k));
  }
  return cardImg(defId);
}
function ownsCard(defId: string): boolean { return Auth.signedIn && Auth.inventory.some(i => i.card_def_id === defId); }
function ownedDefIds(): string[] { return [...new Set(Auth.inventory.map(i => i.card_def_id as string))].sort((a, b) => RARITIES.indexOf(CARD_BY_ID.get(b)?.rarity) - RARITIES.indexOf(CARD_BY_ID.get(a)?.rarity) || a.localeCompare(b)); }

// ---------------- templates ----------------
function L(p: Partial<DLayer> & { type: LayerType; name: string }): DLayer {
  return { id: uid(), visible: true, locked: false, x: CW / 2, y: CH / 2, w: CW, h: CH, rot: 0, opacity: 1, ...p } as DLayer;
}
function newDesign(template: string, baseDef: string | null): Design {
  const def = baseDef ? CARD_BY_ID.get(baseDef) : null;
  const attr = def ? def.attribute : 'smile';
  const [ac, al] = (ATTR_COLOR as any)[attr] || ATTR_COLOR.smile;
  const [f1, f2, f3] = (FRAME as any)[template] || FRAME.N;
  const layers: DLayer[] = [];
  layers.push(L({ type: 'fill', name: '背景', fill: { mode: template === 'UR' || template === 'SSR' ? 'radial' : 'linear', c1: shade(al, 0.3), c2: shade(ac, 0.55), angle: 0 } }));
  if (template === 'SSR' || template === 'UR') layers.push(L({ type: 'deco', name: '光芒', shape: 'rays', color: '#ffffff', x: 300, y: 300, w: 760, h: 760, opacity: 0.55 }));
  if (def) layers.push(L({ type: 'image', name: '角色圖', src: { kind: 'card', defId: def.id }, x: 300, y: 400, w: 600, h: 800, crop: { l: 0, t: 0, r: 0, b: 0 } }));
  if (template === 'R') [[80, 180, 44], [530, 250, 36], [96, 560, 30]].forEach(([x, y, s], i) => layers.push(L({ type: 'deco', name: '愛心 ' + (i + 1), shape: 'heart', color: '#ff9fc6', x, y, w: s, h: s, rot: i % 2 ? 14 : -12, opacity: 0.9 })));
  if (template === 'SSR' || template === 'UR') [[90, 150, 54], [520, 200, 40], [500, 520, 30], [110, 470, 34]].forEach(([x, y, s], i) => layers.push(L({ type: 'deco', name: '閃光 ' + (i + 1), shape: 'sparkle', color: '#fff6b0', x, y, w: s, h: s })));
  if (template === 'UR') layers.push(L({ type: 'deco', name: '星星', shape: 'star', color: '#ffd75e', x: 300, y: 92, w: 58, h: 58 }));
  layers.push(L({ type: 'deco', name: '名牌底板', shape: 'panel', color: '#fffaf5', x: 300, y: 708, w: 568, h: 128, opacity: 0.92 }));
  layers.push(L({ type: 'text', name: '卡片名稱', bind: 'title', text: def ? def.title : '卡片名稱', font: 'round', size: 26, weight: 700, color: shade(ac, -0.35), align: 'left', x: 300, y: 682, w: 520, h: 40 }));
  layers.push(L({ type: 'text', name: '角色名稱', bind: 'name', text: def ? (CHAR_BY_ID.get(def.characterId)?.name || '') : '角色名稱', font: 'round', size: 38, weight: 800, color: '#3f2f5c', align: 'left', x: 300, y: 730, w: 520, h: 52 }));
  layers.push(L({ type: 'frame', name: '框架', frame: { style: template, c1: f1, c2: f2, width: template === 'UR' ? 22 : template === 'N' ? 16 : 19 } }));
  layers.push(L({ type: 'deco', name: '屬性徽章', shape: 'attr', attr, color: ac, x: 80, y: 80, w: 84, h: 84 }));
  layers.push(L({ type: 'text', name: '稀有度', bind: 'rarity', text: template, font: 'round', size: 60, weight: 900, color: f3, stroke: { color: '#ffffff', width: 6 }, align: 'right', x: 470, y: 92, w: 200, h: 76 }));
  return { id: uid(), name: def ? `${def.title}・自訂卡面` : `新設計（${template}）`, template, baseDef: def ? def.id : null, target: def && ownsCard(def.id) ? def.id : null, layers, images: {}, createdAt: Date.now(), updatedAt: Date.now() };
}
function layerBox(l: DLayer): { w: number; h: number } {
  if (l.type === 'text') { const ctx = ED.mctx || (ED.mctx = document.createElement('canvas').getContext('2d')!); const m = textMetrics(ctx, l, ED.d ? designDef(ED.d) : null); return { w: Math.max(l.w, 10), h: m.height }; }
  return { w: l.w, h: l.h };
}

// ---------------- editor state ----------------
const ED = {
  d: null as Design | null, sel: null as string | null,
  hist: [] as string[], hi: -1,
  tab: 'add' as 'add' | 'layers' | 'props',
  cv: null as HTMLCanvasElement | null, ctx: null as CanvasRenderingContext2D | null, k: 1,
  mctx: null as CanvasRenderingContext2D | null,
  saveTimer: 0 as any, commitTimer: 0 as any, saving: false, guide: { x: false, y: false },
  ro: null as ResizeObserver | null, keyH: null as any,
};
const curLayer = (): DLayer | null => ED.d && ED.sel ? ED.d.layers.find(l => l.id === ED.sel) || null : null;
function snap(): string { return JSON.stringify({ layers: ED.d!.layers, images: ED.d!.images, target: ED.d!.target || null }); }
function histReset() { ED.hist = [snap()]; ED.hi = 0; }
function commit() {
  clearTimeout(ED.commitTimer);
  const s = snap();
  if (ED.hist[ED.hi] === s) return;
  ED.hist = ED.hist.slice(0, ED.hi + 1); ED.hist.push(s); if (ED.hist.length > 120) ED.hist.shift();
  ED.hi = ED.hist.length - 1;
  scheduleSave(); updateTop();
}
function commitSoon() { clearTimeout(ED.commitTimer); ED.commitTimer = setTimeout(commit, 450); }
function restore(s: string) {
  const o = JSON.parse(s); ED.d!.layers = o.layers; ED.d!.images = o.images; ED.d!.target = o.target;
  if (ED.sel && !ED.d!.layers.some(l => l.id === ED.sel)) ED.sel = null;
  ensureImages(ED.d!).then(draw); draw(); renderPanels(); scheduleSave(); updateTop();
}
function undo() { commit(); if (ED.hi > 0) { ED.hi--; restore(ED.hist[ED.hi]); } }
function redo() { if (ED.hi < ED.hist.length - 1) { ED.hi++; restore(ED.hist[ED.hi]); } }
function scheduleSave() { clearTimeout(ED.saveTimer); setStatus('未儲存'); ED.saveTimer = setTimeout(saveNow, 1200); }
async function saveNow() {
  clearTimeout(ED.saveTimer); if (!ED.d) return;
  commit(); clearTimeout(ED.saveTimer);
  setStatus('儲存中…');
  try { await saveDesign(ED.d); setStatus(Cloud.ready ? '已儲存・同步中' : '已儲存在本機'); }
  catch (e: any) { setStatus('儲存失敗'); toast('儲存失敗：' + (e.message || e), 'err'); }
}
function setStatus(t: string) { const el = document.querySelector('.ed-status'); if (el) el.textContent = t; }
function updateTop() {
  const u = document.querySelector<HTMLButtonElement>('[data-undo]'), r = document.querySelector<HTMLButtonElement>('[data-redo]');
  if (u) u.disabled = ED.hi <= 0 && ED.hist[ED.hi] === snap(); if (r) r.disabled = ED.hi >= ED.hist.length - 1;
}

// ---------------- page ----------------
function pageEditor() {
  if (ED.d && Designs.get(ED.d.id) && !Designs.get(ED.d.id)!.deleted) { workspace(); return; }
  ED.d = null; detachEditor();
  const list = liveDesigns();
  const used = (id: string) => Object.entries(Skins).filter(([, s]) => s.designId === id).map(([k]) => k);
  view().innerHTML = `
  <header class="page-h"><div><p class="kicker">${icon('editor')} CARD EDITOR</p><h1>卡片編輯器</h1></div>
    <button class="btn primary" data-new>${icon('plus')}新設計</button></header>
  <p class="hint">自由設計卡面：圖片、圖層、背景、框架、文字與裝飾。卡面只改變外觀，不會影響卡片的能力與技能。${Auth.signedIn ? '' : Auth.configured() ? '登入並持有卡片後，可以把設計套用到自己的卡片上。' : ''}</p>
  ${list.length ? `<div class="ed-gal">${list.map(d => `<button class="ed-gi" data-open="${d.id}"><img data-thumb="${d.id}" alt=""><b></b><small>${fmtDate(d.updatedAt)}${used(d.id).length ? `・已套用 ${used(d.id).length} 張` : ''}</small></button>`).join('')}</div>`
    : `<section class="panel empty-ed">${icon('editor')}<h2>還沒有設計</h2><p class="hint">從稀有度模板開始，或在卡片詳情按「編輯卡面」直接改自己的卡。</p><button class="btn primary" data-new>${icon('plus')}建立第一個設計</button></section>`}`;
  list.forEach(d => {
    const btn = view().querySelector(`[data-open="${d.id}"]`)!;
    btn.querySelector('b')!.textContent = d.name;
    btn.addEventListener('click', () => openDesign(d.id));
    renderDesignBlob(d, 0.5).then(b => { const im = view().querySelector<HTMLImageElement>(`[data-thumb="${d.id}"]`); if (im) im.src = URL.createObjectURL(b); }).catch(() => { });
  });
  view().querySelectorAll('[data-new]').forEach(b => b.addEventListener('click', () => openNewDesign(null)));
}
function openDesign(id: string) {
  const d = Designs.get(id); if (!d) return;
  ED.d = JSON.parse(JSON.stringify(d)); ED.sel = null; histReset();
  if (currentRoute() === 'editor') renderRoute(); else go('editor');
}
function startFromCard(defId: string) {
  const def = CARD_BY_ID.get(defId); if (!def) return;
  const d = newDesign(def.rarity, defId); d.target = ownsCard(defId) ? defId : null;
  Designs.set(d.id, d); ED.d = JSON.parse(JSON.stringify(d)); ED.sel = null; histReset();
  saveDesign(d);
  if (currentRoute() === 'editor') renderRoute(); else go('editor');
}
function openNewDesign(preset: string | null) {
  let tpl = 'SR', base: string | null = preset;
  const avail = Auth.signedIn ? ownedDefIds() : CARD_DATA.cards.filter(c => c.rarity === 'N').map(c => c.id);
  openSheet('新設計', `
    <h3 class="sub">稀有度模板</h3>
    <div class="seg wrap" data-tpls>${RARITIES.map(r => `<button data-tpl="${r}" class="${r === tpl ? 'on' : ''}">${FRAME_STYLE_LABEL[r]}</button>`).join('')}</div>
    <h3 class="sub">角色圖（可之後更換）</h3>
    <p class="hint">${Auth.signedIn ? '可以使用你持有的卡片原圖。' : '登入後可以使用抽到的卡片原圖；目前可使用 N 卡的角色圖。'}也可以不選，之後上傳自己的圖片。</p>
    <div class="ed-pick"><button class="ed-pk ${base ? '' : 'on'}" data-base=""><span class="ed-none">${icon('image')}空白</span><small>不使用角色圖</small></button>${avail.map(id => `<button class="ed-pk ${base === id ? 'on' : ''}" data-base="${id}"><img src="${cardImg(id)}" alt="" loading="lazy"><small></small></button>`).join('')}</div>
    <button class="btn primary block" data-go>${icon('plus')}開始設計</button>`, (root, close) => {
    root.querySelectorAll<HTMLElement>('[data-base]').forEach(b => { const id = b.dataset.base!; const s = b.querySelector('small'); if (id && s) s.textContent = CARD_BY_ID.get(id)?.title || ''; });
    root.querySelectorAll<HTMLElement>('[data-tpl]').forEach(b => b.addEventListener('click', () => { tpl = b.dataset.tpl!; root.querySelectorAll('[data-tpl]').forEach(x => x.classList.toggle('on', x === b)); }));
    root.querySelectorAll<HTMLElement>('[data-base]').forEach(b => b.addEventListener('click', () => { base = b.dataset.base || null; root.querySelectorAll('[data-base]').forEach(x => x.classList.toggle('on', x === b)); }));
    root.querySelector('[data-go]')!.addEventListener('click', () => {
      const d = newDesign(tpl, base); Designs.set(d.id, d); saveDesign(d);
      ED.d = JSON.parse(JSON.stringify(d)); ED.sel = null; histReset(); close();
      if (currentRoute() === 'editor') renderRoute(); else go('editor');
    });
  }, true);
}
function detachEditor() {
  if (ED.ro) { ED.ro.disconnect(); ED.ro = null; }
  if (ED.keyH) { document.removeEventListener('keydown', ED.keyH); ED.keyH = null; }
  document.body.classList.remove('in-editor');
}
function closeEditor() { if (ED.d) saveNow(); ED.d = null; ED.sel = null; detachEditor(); renderRoute(); }

const EI: Record<string, string> = {
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  save: '<path d="M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>', text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  shapes: '<circle cx="8" cy="8" r="4.5"/><rect x="12" y="12" width="8" height="8" rx="1"/>', sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  wand: '<path d="M4 20L15 9M14 4v3M19 9h-3M17.5 5.5l-2 2M11 6l1 1"/>',
};
const ei = (k: string) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EI[k]}</svg>`;

function workspace() {
  const d = ED.d!;
  document.body.classList.add('in-editor');
  if (!ED.hist.length) histReset();
  view().innerHTML = `
  <div class="ed" data-tab="${ED.tab}">
    <div class="ed-top">
      <button class="btn ghost sm" data-back aria-label="返回設計列表">${icon('back')}</button>
      <input class="ed-name" maxlength="40" aria-label="設計名稱">
      <span class="ed-status">已儲存</span>
      <span class="ed-tools">
        <button class="ib" data-undo title="復原（Ctrl+Z）" aria-label="復原">${ei('undo')}</button>
        <button class="ib" data-redo title="重做（Ctrl+Y）" aria-label="重做">${ei('redo')}</button>
        <button class="btn ghost sm" data-save title="儲存（Ctrl+S）">${ei('save')}<span>儲存</span></button>
        <button class="btn ghost sm" data-export>${ei('download')}<span>匯出</span></button>
        <button class="btn primary sm" data-apply>${icon('cards')}<span>套用</span></button>
        <button class="ib" data-more aria-label="更多">${icon('more')}</button>
      </span>
    </div>
    <div class="ed-stage"><div class="ed-cvbox"><canvas class="ed-cv" aria-label="卡片預覽，可拖曳調整圖層"></canvas></div><p class="ed-tip">點選圖層後拖曳移動・拉角落縮放・拉上方圓點旋轉${matchMedia('(pointer:coarse)').matches ? '・雙指縮放旋轉' : '・方向鍵微調'}</p></div>
    <nav class="ed-tabs">${[['add', 'shapes', '新增'], ['layers', 'layers', '圖層'], ['props', 'sliders', '屬性']].map(([k, ic, t]) => `<button data-t="${k}" class="${ED.tab === k ? 'on' : ''}">${ei(ic)}${t}</button>`).join('')}</nav>
    <aside class="ed-left"><div class="ed-ltabs seg"><button data-t="add" class="${ED.tab !== 'layers' ? 'on' : ''}">素材</button><button data-t="layers" class="${ED.tab === 'layers' ? 'on' : ''}">圖層</button></div><div class="ed-p" data-p="add"></div><div class="ed-p" data-p="layers"></div></aside>
    <aside class="ed-right"><div class="ed-p" data-p="props"></div></aside>
  </div>`;
  const root = view().querySelector('.ed') as HTMLElement;
  const name = root.querySelector<HTMLInputElement>('.ed-name')!; name.value = d.name;
  name.addEventListener('input', () => { d.name = name.value.trim() || '未命名設計'; scheduleSave(); });
  root.querySelector('[data-back]')!.addEventListener('click', closeEditor);
  root.querySelector('[data-undo]')!.addEventListener('click', undo);
  root.querySelector('[data-redo]')!.addEventListener('click', redo);
  root.querySelector('[data-save]')!.addEventListener('click', () => { saveNow(); toast('已儲存', 'ok'); });
  root.querySelector('[data-export]')!.addEventListener('click', openExport);
  root.querySelector('[data-apply]')!.addEventListener('click', openApply);
  root.querySelector('[data-more]')!.addEventListener('click', openDesignMenu);
  root.querySelectorAll<HTMLElement>('[data-t]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.t as any)));
  ED.cv = root.querySelector('canvas'); ED.ctx = ED.cv!.getContext('2d');
  bindCanvas(ED.cv!);
  ED.ro = new ResizeObserver(fitCanvas); ED.ro.observe(root.querySelector('.ed-stage')!);
  if (ED.keyH) document.removeEventListener('keydown', ED.keyH);
  ED.keyH = onKey; document.addEventListener('keydown', ED.keyH);
  fitCanvas(); renderPanels(); updateTop();
  ensureImages(d).then(draw);
}
function setTab(t: 'add' | 'layers' | 'props') {
  ED.tab = t; const root = document.querySelector('.ed') as HTMLElement; if (!root) return;
  root.dataset.tab = t;
  root.querySelectorAll('.ed-tabs [data-t]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.t === t));
  if (t !== 'props') root.querySelectorAll('.ed-ltabs [data-t]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.t === t));
}
function fitCanvas() {
  const cv = ED.cv; if (!cv) return;
  const box = cv.parentElement as HTMLElement, stage = box.parentElement as HTMLElement;
  const availW = stage.clientWidth - 8, availH = Math.max(260, stage.clientHeight - 40);
  const w = Math.max(200, Math.floor(Math.min(availW, availH * 0.75)));
  box.style.width = w + 'px'; box.style.height = Math.round(w / 0.75) + 'px';
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(w * dpr); cv.height = Math.round(w / 0.75 * dpr);
  ED.k = cv.width / CW; draw();
}
function draw() {
  const ctx = ED.ctx, d = ED.d; if (!ctx || !d) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ED.cv!.width, ED.cv!.height);
  ctx.setTransform(ED.k, 0, 0, ED.k, 0, 0);
  drawDesign(ctx, d, designDef(d));
  const l = curLayer();
  const px = CW / (ED.cv!.clientWidth || CW);        // card units per CSS px
  if (ED.guide.x || ED.guide.y) {
    ctx.save(); ctx.strokeStyle = '#ff4f9c'; ctx.lineWidth = px; ctx.setLineDash([6 * px, 5 * px]);
    if (ED.guide.x) { ctx.beginPath(); ctx.moveTo(CW / 2, 0); ctx.lineTo(CW / 2, CH); ctx.stroke(); }
    if (ED.guide.y) { ctx.beginPath(); ctx.moveTo(0, CH / 2); ctx.lineTo(CW, CH / 2); ctx.stroke(); }
    ctx.restore();
  }
  if (l && l.visible && l.type !== 'frame') {
    const b = layerBox(l);
    ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.rot * Math.PI / 180);
    ctx.strokeStyle = l.locked ? '#9a8fb3' : '#8b5cf6'; ctx.lineWidth = 2 * px; ctx.setLineDash(l.locked ? [5 * px, 4 * px] : []);
    ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.setLineDash([]);
    if (!l.locked) {
      const hs = 7 * px;
      ctx.fillStyle = '#fff'; ctx.lineWidth = 2 * px;
      for (const [hx, hy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.beginPath(); ctx.rect(hx * b.w / 2 - hs, hy * b.h / 2 - hs, hs * 2, hs * 2); ctx.fill(); ctx.stroke(); }
      const ry = -b.h / 2 - 30 * px;
      ctx.beginPath(); ctx.moveTo(0, -b.h / 2); ctx.lineTo(0, ry); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, ry, 8 * px, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------- canvas interaction ----------------
function toCard(cv: HTMLCanvasElement, e: { clientX: number; clientY: number }) {
  const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * CW / r.width, y: (e.clientY - r.top) * CH / r.height };
}
function local(l: DLayer, p: { x: number; y: number }) {
  const a = -l.rot * Math.PI / 180, dx = p.x - l.x, dy = p.y - l.y;
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
}
function hitLayer(p: { x: number; y: number }): DLayer | null {
  const ls = ED.d!.layers;
  for (let i = ls.length - 1; i >= 0; i--) {
    const l = ls[i]; if (!l.visible || l.type === 'frame' || l.type === 'fill') continue;
    const b = layerBox(l), q = local(l, p);
    if (Math.abs(q.x) <= b.w / 2 && Math.abs(q.y) <= b.h / 2) return l;
  }
  return null;
}
function bindCanvas(cv: HTMLCanvasElement) {
  const pts = new Map<number, { x: number; y: number }>();
  let mode: '' | 'move' | 'scale' | 'rotate' | 'pinch' = '';
  let start: any = null;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    const p = toCard(cv, e); pts.set(e.pointerId, p);
    const l = curLayer();
    if (pts.size === 2 && l && !l.locked) {
      const [a, b] = [...pts.values()];
      mode = 'pinch'; start = { dist: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x), w: l.w, h: l.h, size: l.size, rot: l.rot };
      return;
    }
    if (pts.size > 1) return;
    const px = CW / cv.clientWidth;
    if (l && !l.locked && l.visible && l.type !== 'frame') {
      const b = layerBox(l), q = local(l, p), hs = 16 * px;
      if (Math.abs(q.x) < hs && Math.abs(q.y - (-b.h / 2 - 30 * px)) < hs) { mode = 'rotate'; start = { rot: l.rot }; return; }
      for (const [hx, hy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) if (Math.abs(q.x - hx * b.w / 2) < hs && Math.abs(q.y - hy * b.h / 2) < hs) {
        mode = 'scale'; start = { d0: Math.hypot(p.x - l.x, p.y - l.y) || 1, w: l.w, h: l.h, size: l.size, stroke: l.stroke ? l.stroke.width : 0 }; return;
      }
    }
    const hit = hitLayer(p);
    if (hit) {
      if (ED.sel !== hit.id) { ED.sel = hit.id; renderPanels(); if (ED.tab === 'add') setTab('props'); }
      if (!hit.locked) { mode = 'move'; start = { p, x: hit.x, y: hit.y }; }
    } else if (ED.sel) { ED.sel = null; renderPanels(); }
    draw();
  });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    const p = toCard(cv, e); pts.set(e.pointerId, p);
    const l = curLayer(); if (!l || !mode) return;
    if (mode === 'pinch' && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const f = clamp(Math.hypot(a.x - b.x, a.y - b.y) / start.dist, 0.05, 20);
      l.w = Math.max(8, start.w * f); l.h = Math.max(8, start.h * f); if (l.type === 'text') l.size = clamp(Math.round(start.size * f), 6, 400);
      l.rot = norm(start.rot + (Math.atan2(b.y - a.y, b.x - a.x) - start.ang) * 180 / Math.PI);
    } else if (mode === 'move') {
      let x = start.x + p.x - start.p.x, y = start.y + p.y - start.p.y;
      const tol = 6;
      ED.guide.x = Math.abs(x - CW / 2) < tol; ED.guide.y = Math.abs(y - CH / 2) < tol;
      if (ED.guide.x) x = CW / 2; if (ED.guide.y) y = CH / 2;
      l.x = Math.round(x); l.y = Math.round(y);
    } else if (mode === 'scale') {
      const f = clamp(Math.hypot(p.x - l.x, p.y - l.y) / start.d0, 0.05, 20);
      l.w = Math.max(8, Math.round(start.w * f)); l.h = Math.max(8, Math.round(start.h * f));
      if (l.type === 'text') { l.size = clamp(Math.round(start.size * f), 6, 400); if (l.stroke) l.stroke.width = Math.round(start.stroke * f * 10) / 10; }
    } else if (mode === 'rotate') {
      let a = Math.atan2(p.y - l.y, p.x - l.x) * 180 / Math.PI + 90;
      a = norm(a); if (!e.shiftKey) for (const s of [-180, -90, 0, 90, 180]) if (Math.abs(a - s) < 4) a = s;
      if (e.shiftKey) a = Math.round(a / 15) * 15;
      l.rot = Math.round(a);
    }
    draw(); liveProps();
  });
  const end = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (mode && pts.size === 0) { mode = ''; ED.guide = { x: false, y: false }; draw(); commit(); renderProps(); }
    else if (mode === 'pinch' && pts.size === 1) { mode = ''; commit(); renderProps(); }
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
}
function norm(a: number) { while (a > 180) a -= 360; while (a <= -180) a += 360; return a; }
function onKey(e: KeyboardEvent) {
  if (!ED.d || currentRoute() !== 'editor' || document.querySelector('.sheet-wrap')) return;
  const t = e.target as HTMLElement; const typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName);
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(); toast('已儲存', 'ok'); return; }
  if (typing) return;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  const l = curLayer(); if (!l) return;
  if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); dupLayer(); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); delLayer(); return; }
  if (e.key === 'Escape') { ED.sel = null; draw(); renderPanels(); return; }
  const step = e.shiftKey ? 10 : 1;
  const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (mv[e.key] && !l.locked) { e.preventDefault(); l.x += mv[e.key][0]; l.y += mv[e.key][1]; draw(); liveProps(); commitSoon(); }
}

// ---------------- layer operations ----------------
function addLayer(l: DLayer, above = true) {
  const ls = ED.d!.layers;
  // big pictures (backgrounds / character art) go just above the existing artwork, under name plate, text and frame
  let lastArt = -1; ls.forEach((x, i) => { if (x.type === 'fill' || x.type === 'image' || (x.type === 'deco' && (x.shape === 'rays' || x.shape === 'glow'))) lastArt = i; });
  const idx = above ? ls.length : lastArt + 1;
  ls.splice(idx, 0, l); ED.sel = l.id;
  commit(); draw(); renderPanels(); setTab('props');
}
function dupLayer() {
  const l = curLayer(); if (!l) return;
  const c: DLayer = { ...JSON.parse(JSON.stringify(l)), id: uid(), name: l.name + ' 複製', x: l.x + 20, y: l.y + 20, locked: false };
  const ls = ED.d!.layers; ls.splice(ls.indexOf(l) + 1, 0, c); ED.sel = c.id; commit(); draw(); renderPanels();
}
function delLayer() {
  const l = curLayer(); if (!l) return;
  ED.d!.layers = ED.d!.layers.filter(x => x !== l); ED.sel = null; commit(); draw(); renderPanels();
}
function moveLayer(dir: 'up' | 'down' | 'top' | 'bottom') {
  const l = curLayer(); if (!l) return; const ls = ED.d!.layers; const i = ls.indexOf(l);
  ls.splice(i, 1);
  const j = dir === 'up' ? Math.min(ls.length, i + 1) : dir === 'down' ? Math.max(0, i - 1) : dir === 'top' ? ls.length : 0;
  ls.splice(j, 0, l); commit(); draw(); renderPanels();
}
const SHAPE_SIZE: Record<string, [number, number]> = { ribbon: [360, 120], panel: [520, 120], glow: [420, 420], rays: [700, 700], lace: [520, 700], attr: [84, 84] };
function addDeco(k: string) {
  const [w, h] = SHAPE_SIZE[k] || [120, 120];
  const D = DECO[k];
  const ac = ED.d && designDef(ED.d) ? (ATTR_COLOR as any)[designDef(ED.d).attribute][0] : D.c1;
  addLayer(L({ type: 'deco', name: D.label, shape: k, color: k === 'attr' ? ac : D.c1, color2: D.c2, attr: k === 'attr' && ED.d && designDef(ED.d) ? designDef(ED.d).attribute : 'smile', x: 300, y: k === 'ribbon' ? 620 : 400, w, h, opacity: k === 'rays' ? 0.6 : 1 }), k !== 'glow' && k !== 'rays' && k !== 'lace');
  if (k === 'glow' || k === 'rays') moveBehindArt();
}
function moveBehindArt() {
  const l = curLayer(); if (!l) return; const ls = ED.d!.layers;
  const art = ls.findIndex(x => x.type === 'image'); if (art < 0) return;
  ls.splice(ls.indexOf(l), 1); ls.splice(ls.findIndex(x => x.type === 'image'), 0, l); commit(); draw(); renderPanels();
}
function addText(kind: 'name' | 'title' | 'rarity' | 'custom' | 'label') {
  const def = ED.d ? designDef(ED.d) : null;
  if (kind === 'label') {
    addLayer(L({ type: 'deco', name: '標籤底', shape: 'ribbon', color: '#ff6fae', x: 300, y: 560, w: 300, h: 100 }));
    addLayer(L({ type: 'text', name: '裝飾標籤', text: 'NEW!', font: 'round', size: 34, weight: 900, color: '#ffffff', align: 'center', x: 300, y: 558, w: 220, h: 44 }));
    return;
  }
  const names = { name: '角色名稱', title: '卡片名稱', rarity: '稀有度', custom: '自訂文字' };
  const bind = kind === 'custom' ? '' : kind;
  const l = L({ type: 'text', name: names[kind], bind: bind as any, text: kind === 'custom' ? '輸入文字' : '', font: 'round', size: kind === 'rarity' ? 60 : 40, weight: 800, color: kind === 'rarity' ? '#c2407c' : '#3f2f5c', stroke: { color: '#ffffff', width: kind === 'custom' ? 0 : 5 }, align: 'center', x: 300, y: 400, w: 420, h: 60 });
  if (!def && bind) { l.bind = ''; l.text = names[kind]; }
  addLayer(l);
}
function setFrame(style: string) {
  const ls = ED.d!.layers; const [f1, f2] = (FRAME as any)[style];
  let f = ls.find(l => l.type === 'frame');
  if (f) { f.frame = { ...f.frame!, style, c1: f1, c2: f2 }; f.visible = true; ED.sel = f.id; commit(); draw(); renderPanels(); }
  else addLayer(L({ type: 'frame', name: '框架', frame: { style, c1: f1, c2: f2, width: 19 } }));
  ED.d!.template = style;
}
function setBackground(mode: string, c1: string, c2: string) {
  const ls = ED.d!.layers; let f = ls.find(l => l.type === 'fill');
  if (f) { f.fill = { mode: mode as any, c1, c2, angle: f.fill?.angle || 0 }; f.visible = true; ED.sel = f.id; commit(); draw(); renderPanels(); }
  else { const l = L({ type: 'fill', name: '背景', fill: { mode: mode as any, c1, c2, angle: 0 } }); ls.unshift(l); ED.sel = l.id; commit(); draw(); renderPanels(); }
}
async function addCardArt(defId: string, replace = false) {
  const src = { kind: 'card' as const, defId };
  const l = curLayer();
  if (replace && l && l.type === 'image') { l.src = src; l.crop = { l: 0, t: 0, r: 0, b: 0 }; l.h = l.w * 4 / 3; await ensureImages(ED.d!); commit(); draw(); renderPanels(); return; }
  const nl = L({ type: 'image', name: '角色圖', src, x: 300, y: 400, w: 600, h: 800, crop: { l: 0, t: 0, r: 0, b: 0 } });
  const ls = ED.d!.layers; const fill = ls.filter(x => x.type === 'fill').length;
  ls.splice(Math.max(fill, ls.findIndex(x => x.type === 'deco' && x.shape === 'panel') >= 0 ? ls.findIndex(x => x.type === 'deco' && x.shape === 'panel') : fill), 0, nl);
  ED.sel = nl.id; await ensureImages(ED.d!); commit(); draw(); renderPanels(); setTab('props');
}
async function importImages(files: FileList | File[], replace = false) {
  const d = ED.d!;
  for (const f of Array.from(files)) {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { toast(`「${f.name}」不是 PNG／JPG／WebP 圖片`, 'err'); continue; }
    if (f.size > 20 * 1024 * 1024) { toast(`「${f.name}」超過 20 MB`, 'err'); continue; }
    if (Object.keys(d.images).length >= 16) { toast('每個設計最多 16 張圖片，請先刪除不用的圖片', 'err'); break; }
    try {
      const { blob, w, h, mime } = await shrinkImage(f, 1800);
      const id = uid();
      await Local.put('blobs', blob, 'dimg:' + id);
      d.images[id] = { asset: null, w, h, mime, name: f.name.slice(0, 60) };
      EdImg.set('u:' + id, await loadImg(URL.createObjectURL(blob)));
      const cur = curLayer();
      if (replace && cur && cur.type === 'image') { cur.src = { kind: 'upload', id }; cur.crop = { l: 0, t: 0, r: 0, b: 0 }; cur.h = Math.round(cur.w * h / w); commit(); draw(); renderPanels(); replace = false; continue; }
      const cover = Math.max(CW / w, CH / h), fitw = Math.round(w * Math.min(cover, 1.6)), fith = Math.round(h * Math.min(cover, 1.6));
      const s = Math.min(1, 520 / Math.max(fitw, fith) * 1.15);
      const big = w >= 500 && h >= 600;
      addLayer(L({ type: 'image', name: f.name.replace(/\.[a-z]+$/i, '').slice(0, 24) || '圖片', src: { kind: 'upload', id }, x: 300, y: 400, w: big ? fitw : Math.round(w * s), h: big ? fith : Math.round(h * s), crop: { l: 0, t: 0, r: 0, b: 0 } }), !big);
    } catch (e: any) { toast(`無法讀取「${f.name}」：${e.message || e}`, 'err'); }
  }
}
async function shrinkImage(f: Blob, max: number): Promise<{ blob: Blob; w: number; h: number; mime: string }> {
  const url = URL.createObjectURL(f);
  try {
    const img = await loadImg(url);
    let w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) throw new Error('圖片尺寸無效');
    const s = Math.min(1, max / Math.max(w, h));
    if (s === 1 && f.size < 3 * 1024 * 1024) return { blob: f, w, h, mime: f.type };
    w = Math.round(w * s); h = Math.round(h * s);
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(img, 0, 0, w, h);
    let b = await new Promise<Blob | null>(r => c.toBlob(r, 'image/webp', 0.9));
    if (!b || b.type !== 'image/webp') b = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png'));
    if (!b) throw new Error('壓縮失敗');
    return { blob: b, w, h, mime: b.type };
  } finally { URL.revokeObjectURL(url); }
}

// ---------------- panels ----------------
function renderPanels() { renderAdd(); renderLayers(); renderProps(); updateTop(); }
function panel(k: string) { return document.querySelector<HTMLElement>(`.ed-p[data-p="${k}"]`); }
function renderAdd() {
  const el = panel('add'); if (!el || !ED.d) return;
  const d = ED.d, def = designDef(d);
  const imgs = Object.entries(d.images);
  el.innerHTML = `
    <section class="ed-sec"><h4>${icon('image')}圖片</h4>
      <label class="btn ghost block ed-up">${icon('upload')}上傳圖片<input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden data-upload></label><p class="hint ed-fmt">PNG／JPG／WebP，每張 20 MB 以內</p>
      <div class="ed-row">${d.baseDef || def ? `<button class="btn ghost sm" data-art>加入角色原圖</button>` : ''}<button class="btn ghost sm" data-otherart>選擇卡片原圖</button></div>
      ${imgs.length ? `<p class="hint">圖片管理（點一下加入畫面）</p><div class="ed-imgs">${imgs.map(([id]) => `<span class="ed-im"><button data-useimg="${id}" aria-label="加入圖片"><img data-imgid="${id}" alt=""></button><button class="x" data-delimg="${id}" aria-label="刪除圖片">✕</button></span>`).join('')}</div>` : ''}
    </section>
    <section class="ed-sec"><h4>${ei('wand')}背景</h4><div class="ed-sw">${BG_PRESETS.map(([m, a, b], i) => `<button data-bg="${i}" title="${m === 'solid' ? '純色' : m === 'radial' ? '放射漸層' : '線性漸層'}" style="background:${m === 'solid' ? a : m === 'radial' ? `radial-gradient(${a},${b})` : `linear-gradient(${a},${b})`}"></button>`).join('')}</div></section>
    <section class="ed-sec"><h4>${ei('shapes')}裝飾</h4><div class="ed-decos">${Object.entries(DECO).map(([k, v]) => `<button data-deco="${k}"><canvas width="88" height="88" data-dprev="${k}"></canvas><small>${v.label}</small></button>`).join('')}</div></section>
    <section class="ed-sec"><h4>${ei('text')}文字</h4><div class="ed-row wrap">
      <button class="btn ghost sm" data-text="name">角色名稱</button><button class="btn ghost sm" data-text="title">卡片名稱</button><button class="btn ghost sm" data-text="rarity">稀有度</button><button class="btn ghost sm" data-text="custom">自訂文字</button><button class="btn ghost sm" data-text="label">裝飾標籤</button></div></section>
    <section class="ed-sec"><h4>${icon('cards')}框架模板</h4><div class="ed-row wrap">${RARITIES.map(r => `<button class="btn ghost sm" data-frame="${r}">${FRAME_STYLE_LABEL[r]}</button>`).join('')}</div></section>`;
  const up = el.querySelector<HTMLInputElement>('[data-upload]')!;
  up.addEventListener('change', () => { if (up.files && up.files.length) importImages(up.files); up.value = ''; });
  el.querySelector('[data-art]')?.addEventListener('click', () => addCardArt((def || CARD_BY_ID.get(d.baseDef!)).id));
  el.querySelector('[data-otherart]')!.addEventListener('click', () => pickCardArt(false));
  imgs.forEach(async ([id]) => { const b = await uploadBlob(d, id); const im = el.querySelector<HTMLImageElement>(`[data-imgid="${id}"]`); if (b && im) im.src = URL.createObjectURL(b); });
  el.querySelectorAll<HTMLElement>('[data-useimg]').forEach(b => b.addEventListener('click', async () => {
    const id = b.dataset.useimg!, im = d.images[id];
    await ensureImages({ ...d, layers: [L({ type: 'image', name: '', src: { kind: 'upload', id } })] } as Design);
    const s = Math.min(1, 420 / Math.max(im.w, im.h));
    addLayer(L({ type: 'image', name: (im.name || '圖片').replace(/\.[a-z]+$/i, '').slice(0, 24), src: { kind: 'upload', id }, w: Math.round(im.w * s), h: Math.round(im.h * s), crop: { l: 0, t: 0, r: 0, b: 0 } }));
  }));
  el.querySelectorAll<HTMLElement>('[data-delimg]').forEach(b => b.addEventListener('click', async () => {
    const id = b.dataset.delimg!;
    const usedBy = d.layers.filter(l => l.type === 'image' && l.src && l.src.kind === 'upload' && l.src.id === id).length;
    if (usedBy && !(await confirmDialog('刪除圖片', `有 ${usedBy} 個圖層正在使用這張圖片，刪除後這些圖層也會一起移除。`, '刪除'))) return;
    d.layers = d.layers.filter(l => !(l.type === 'image' && l.src && l.src.kind === 'upload' && l.src.id === id));
    delete d.images[id]; if (ED.sel && !d.layers.some(l => l.id === ED.sel)) ED.sel = null;
    commit(); draw(); renderPanels();
  }));
  el.querySelectorAll<HTMLElement>('[data-bg]').forEach(b => b.addEventListener('click', () => { const [m, a, c] = BG_PRESETS[+b.dataset.bg!]; setBackground(m, a, c); }));
  el.querySelectorAll<HTMLElement>('[data-deco]').forEach(b => b.addEventListener('click', () => addDeco(b.dataset.deco!)));
  el.querySelectorAll<HTMLCanvasElement>('[data-dprev]').forEach(c => {
    const k = c.dataset.dprev!, x = c.getContext('2d')!; x.translate(44, 44);
    const dl = L({ type: 'deco', name: '', shape: k, color: k === 'lace' || k === 'rays' || k === 'panel' ? '#c9b8e8' : DECO[k].c1, color2: DECO[k].c2, w: k === 'ribbon' || k === 'panel' ? 76 : 64, h: k === 'ribbon' || k === 'panel' ? 30 : 64, attr: 'smile' });
    if (k === 'glow') dl.color = '#ffd75e';
    drawDeco(x, dl);
  });
  el.querySelectorAll<HTMLElement>('[data-text]').forEach(b => b.addEventListener('click', () => addText(b.dataset.text as any)));
  el.querySelectorAll<HTMLElement>('[data-frame]').forEach(b => b.addEventListener('click', () => setFrame(b.dataset.frame!)));
}
function pickCardArt(replace: boolean) {
  const avail = Auth.signedIn ? ownedDefIds() : CARD_DATA.cards.filter(c => c.rarity === 'N').map(c => c.id);
  openSheet(replace ? '更換為卡片原圖' : '選擇卡片原圖', `<p class="hint">${Auth.signedIn ? '可以使用你持有的卡片原圖。' : '登入後可以使用抽到的卡片原圖。'}</p>
    <div class="ed-pick">${avail.map(id => `<button class="ed-pk" data-pick="${id}"><img src="${cardImg(id)}" alt="" loading="lazy"><small></small></button>`).join('')}</div>`, (root, close) => {
    root.querySelectorAll<HTMLElement>('[data-pick]').forEach(b => {
      b.querySelector('small')!.textContent = CARD_BY_ID.get(b.dataset.pick!)?.title || '';
      b.addEventListener('click', () => { close(); addCardArt(b.dataset.pick!, replace); });
    });
  }, true);
}
const TYPE_ICON: Record<string, string> = { fill: 'wand', image: 'image', deco: 'shapes', text: 'text', frame: 'layers' };
function renderLayers() {
  const el = panel('layers'); if (!el || !ED.d) return;
  const ls = [...ED.d.layers].reverse();
  el.innerHTML = `<ol class="ed-layers">${ls.map(l => `<li class="${l.id === ED.sel ? 'on' : ''} ${l.visible ? '' : 'hid'}" data-lid="${l.id}">
      <button class="ed-ln" data-sel>${TYPE_ICON[l.type] === 'image' ? icon('image') : ei(TYPE_ICON[l.type])}<span></span></button>
      <button class="ib" data-vis aria-label="${l.visible ? '隱藏' : '顯示'}" title="${l.visible ? '隱藏' : '顯示'}">${ei(l.visible ? 'eye' : 'eyeoff')}</button>
      <button class="ib ${l.locked ? 'on' : ''}" data-lock aria-label="${l.locked ? '解除鎖定' : '鎖定'}" title="${l.locked ? '解除鎖定' : '鎖定'}">${ei(l.locked ? 'lock' : 'unlock')}</button></li>`).join('')}</ol>
    <div class="ed-row wrap"><button class="btn ghost sm" data-op="up" ${ED.sel ? '' : 'disabled'}>${ei('up')}上移</button><button class="btn ghost sm" data-op="down" ${ED.sel ? '' : 'disabled'}>${ei('down')}下移</button>
      <button class="btn ghost sm" data-op="dup" ${ED.sel ? '' : 'disabled'}>${ei('copy')}複製</button><button class="btn ghost sm danger" data-op="del" ${ED.sel ? '' : 'disabled'}>${icon('trash')}刪除</button></div>
    <p class="hint">清單最上面的圖層顯示在最前面。鎖定的圖層不能在畫面上被拖動。</p>`;
  el.querySelectorAll<HTMLElement>('[data-lid]').forEach(li => {
    const l = ED.d!.layers.find(x => x.id === li.dataset.lid)!;
    li.querySelector('span')!.textContent = l.name;
    li.querySelector('[data-sel]')!.addEventListener('click', () => { ED.sel = l.id; draw(); renderPanels(); });
    li.querySelector('[data-sel]')!.addEventListener('dblclick', () => setTab('props'));
    li.querySelector('[data-vis]')!.addEventListener('click', () => { l.visible = !l.visible; commit(); draw(); renderLayers(); });
    li.querySelector('[data-lock]')!.addEventListener('click', () => { l.locked = !l.locked; commit(); draw(); renderLayers(); renderProps(); });
  });
  el.querySelectorAll<HTMLElement>('[data-op]').forEach(b => b.addEventListener('click', () => {
    const op = b.dataset.op!; if (op === 'dup') dupLayer(); else if (op === 'del') delLayer(); else moveLayer(op as any);
  }));
}
const num = (k: string, label: string, v: number, min: number, max: number, step = 1) => `<label class="ed-f"><span>${label}</span><input type="number" data-k="${k}" value="${Math.round(v * 100) / 100}" min="${min}" max="${max}" step="${step}"></label>`;
const rng = (k: string, label: string, v: number, min: number, max: number, step = 1, unit = '') => `<label class="ed-f wide"><span>${label}</span><input type="range" data-k="${k}" value="${v}" min="${min}" max="${max}" step="${step}"><output>${Math.round(v * 100) / 100}${unit}</output></label>`;
const col = (k: string, label: string, v: string) => `<label class="ed-f"><span>${label}</span><input type="color" data-k="${k}" value="${/^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff'}"></label>`;
const sel = (k: string, label: string, v: string, opts: [string, string][]) => `<label class="ed-f"><span>${label}</span><select data-k="${k}">${opts.map(([a, b]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${b}</option>`).join('')}</select></label>`;
function renderProps() {
  const el = panel('props'); if (!el || !ED.d) return;
  const l = curLayer();
  if (!l) { el.innerHTML = `<div class="ed-empty">${ei('sliders')}<p>在畫面上點選圖層，或從「圖層」清單選擇，就可以調整位置、大小、顏色、透明度與旋轉。</p></div>`; return; }
  const geo = l.type === 'frame' ? '' : `<div class="ed-grid">${num('x', 'X', l.x, -600, 1200)}${num('y', 'Y', l.y, -800, 1600)}${l.type === 'text' ? num('w', '寬度', l.w, 10, 2000) : num('w', '寬', l.w, 8, 3000) + num('h', '高', l.h, 8, 3000)}</div>${rng('rot', '旋轉', l.rot, -180, 180, 1, '°')}`;
  let spec = '';
  if (l.type === 'fill') spec = `${sel('fill.mode', '樣式', l.fill!.mode, [['solid', '純色'], ['linear', '線性漸層'], ['radial', '放射漸層']])}<div class="ed-grid">${col('fill.c1', '顏色 1', l.fill!.c1)}${l.fill!.mode !== 'solid' ? col('fill.c2', '顏色 2', l.fill!.c2) : ''}</div>${l.fill!.mode === 'linear' ? rng('fill.angle', '漸層角度', l.fill!.angle, -180, 180, 1, '°') : ''}`;
  if (l.type === 'image') {
    const c = l.crop || { l: 0, t: 0, r: 0, b: 0 };
    spec = `<div class="ed-row wrap"><label class="btn ghost sm">${icon('upload')}替換圖片<input type="file" accept="image/png,image/jpeg,image/webp" hidden data-replace></label><button class="btn ghost sm" data-replcard>換成卡片原圖</button><button class="btn ghost sm" data-fitcard>填滿卡片</button><button class="btn ghost sm" data-flip>左右翻轉</button></div>
      <h5>裁切</h5>${rng('crop.l', '左', Math.round(c.l * 100), 0, 90, 1, '%')}${rng('crop.r', '右', Math.round(c.r * 100), 0, 90, 1, '%')}${rng('crop.t', '上', Math.round(c.t * 100), 0, 90, 1, '%')}${rng('crop.b', '下', Math.round(c.b * 100), 0, 90, 1, '%')}
      ${(c.l || c.t || c.r || c.b) ? '<button class="btn ghost sm" data-nocrop>清除裁切</button>' : ''}`;
  }
  if (l.type === 'deco') spec = `${sel('shape', '形狀', l.shape!, Object.entries(DECO).map(([k, v]) => [k, v.label]))}<div class="ed-grid">${col('color', '顏色', l.color || '#ffffff')}${l.shape === 'flower' || l.shape === 'panel' ? col('color2', l.shape === 'panel' ? '外框色' : '花心', l.color2 || '#ffe27a') : ''}</div>${l.shape === 'attr' ? sel('attr', '屬性', l.attr || 'smile', [['smile', 'Smile'], ['pure', 'Pure'], ['cool', 'Cool']]) : ''}`;
  if (l.type === 'text') spec = `<label class="ed-f wide"><span>文字內容</span><textarea data-k="text" rows="2" maxlength="120"></textarea></label>
      ${sel('bind', '自動帶入', l.bind || '', [['', '不帶入（自訂）'], ['name', '角色名稱'], ['title', '卡片名稱'], ['rarity', '稀有度']])}
      <div class="ed-grid">${sel('font', '字型', l.font || 'round', Object.entries(FONTS).map(([k, v]) => [k, v.label]))}${sel('weight', '粗細', String(l.weight || 700), [['400', '一般'], ['700', '粗'], ['900', '特粗']])}${num('size', '字級', l.size || 40, 6, 400)}${sel('align', '對齊', l.align || 'center', [['left', '靠左'], ['center', '置中'], ['right', '靠右']])}${col('color', '文字色', l.color || '#3f2f5c')}${num('spacing', '字距', l.spacing || 0, -10, 60)}</div>
      <h5>描邊</h5><div class="ed-grid">${col('stroke.color', '描邊色', l.stroke?.color || '#ffffff')}${num('stroke.width', '描邊粗細', l.stroke?.width || 0, 0, 40, 0.5)}</div>
      <h5>陰影</h5><div class="ed-grid">${col('shadow.color', '陰影色', l.shadow?.color || '#000000')}${num('shadow.blur', '模糊', l.shadow?.blur || 0, 0, 60)}</div>`;
  if (l.type === 'frame') spec = `${sel('frame.style', '框架樣式', l.frame!.style, RARITIES.map(r => [r, FRAME_STYLE_LABEL[r]]))}<div class="ed-grid">${col('frame.c1', '主色', l.frame!.c1)}${col('frame.c2', '輔色', l.frame!.c2)}</div>${rng('frame.width', '框線粗細', l.frame!.width, 4, 48, 1, 'px')}`;
  el.innerHTML = `<div class="ed-ph"><input class="ed-lname" maxlength="30" aria-label="圖層名稱"><button class="ib ${l.locked ? 'on' : ''}" data-plock title="${l.locked ? '解除鎖定' : '鎖定'}">${ei(l.locked ? 'lock' : 'unlock')}</button><button class="ib" data-pvis title="${l.visible ? '隱藏' : '顯示'}">${ei(l.visible ? 'eye' : 'eyeoff')}</button></div>
    ${l.locked ? '<p class="hint">這個圖層已鎖定，解除鎖定後才能修改。</p>' : `${spec}${geo}${rng('opacity', '透明度', Math.round((l.opacity ?? 1) * 100), 0, 100, 1, '%')}
    <div class="ed-row wrap"><button class="btn ghost sm" data-op="top">置頂</button><button class="btn ghost sm" data-op="bottom">置底</button><button class="btn ghost sm" data-op="dup">${ei('copy')}複製</button><button class="btn ghost sm danger" data-op="del">${icon('trash')}刪除</button></div>`}`;
  const ln = el.querySelector<HTMLInputElement>('.ed-lname')!; ln.value = l.name;
  ln.addEventListener('input', () => { l.name = ln.value || '圖層'; commitSoon(); renderLayers(); });
  el.querySelector('[data-plock]')!.addEventListener('click', () => { l.locked = !l.locked; commit(); draw(); renderPanels(); });
  el.querySelector('[data-pvis]')!.addEventListener('click', () => { l.visible = !l.visible; commit(); draw(); renderPanels(); });
  if (l.locked) return;
  const ta = el.querySelector<HTMLTextAreaElement>('textarea[data-k="text"]');
  if (ta) ta.value = bindText(l, designDef(ED.d));
  el.querySelectorAll<HTMLInputElement>('[data-k]').forEach(inp => {
    const ev = inp.type === 'range' || inp.tagName === 'TEXTAREA' || inp.type === 'number' ? 'input' : 'change';
    inp.addEventListener(ev, () => {
      const k = inp.dataset.k!; let v: any = inp.value;
      if (inp.type === 'number' || inp.type === 'range') { v = parseFloat(v); if (!isFinite(v)) return; }
      setProp(l, k, v, inp);
      const o = inp.nextElementSibling; if (o && o.tagName === 'OUTPUT') o.textContent = inp.value + (k === 'rot' || k.endsWith('angle') ? '°' : k === 'opacity' || k.startsWith('crop') ? '%' : k === 'frame.width' ? 'px' : '');
      draw(); commitSoon();
      if (k === 'bind' || k === 'fill.mode' || k === 'shape' || k === 'frame.style') { if (k === 'bind' && ta) ta.value = bindText(l, designDef(ED.d!)); renderProps(); renderLayers(); }
    });
    if (inp.type === 'color') inp.addEventListener('input', () => { setProp(l, inp.dataset.k!, inp.value, inp); draw(); commitSoon(); });
  });
  el.querySelector<HTMLInputElement>('[data-replace]')?.addEventListener('change', e => { const f = (e.target as HTMLInputElement).files; if (f && f.length) importImages([f[0]], true); });
  el.querySelector('[data-replcard]')?.addEventListener('click', () => pickCardArt(true));
  el.querySelector('[data-fitcard]')?.addEventListener('click', () => {
    const img = EdImg.get(srcKey(l.src)); const c = l.crop || { l: 0, t: 0, r: 0, b: 0 };
    const ar = img ? (img.naturalWidth * (1 - c.l - c.r)) / (img.naturalHeight * (1 - c.t - c.b)) : 0.75;
    if (ar > CW / CH) { l.h = CH; l.w = Math.round(CH * ar); } else { l.w = CW; l.h = Math.round(CW / ar); }
    l.x = CW / 2; l.y = CH / 2; l.rot = 0; commit(); draw(); renderProps();
  });
  el.querySelector('[data-flip]')?.addEventListener('click', () => { l.flipX = !l.flipX; commit(); draw(); });
  el.querySelector('[data-nocrop]')?.addEventListener('click', () => { const img = EdImg.get(srcKey(l.src)); l.crop = { l: 0, t: 0, r: 0, b: 0 }; if (img) l.h = Math.round(l.w * img.naturalHeight / img.naturalWidth); commit(); draw(); renderProps(); });
  el.querySelectorAll<HTMLElement>('[data-op]').forEach(b => b.addEventListener('click', () => { const op = b.dataset.op!; if (op === 'dup') dupLayer(); else if (op === 'del') delLayer(); else moveLayer(op as any); }));
}
function setProp(l: DLayer, k: string, v: any, inp: HTMLElement) {
  if (k === 'opacity') { l.opacity = clamp(v / 100, 0, 1); return; }
  if (k === 'text') { l.text = String(v); l.bind = ''; const s = inp.closest('.ed-p')?.querySelector<HTMLSelectElement>('select[data-k="bind"]'); if (s) s.value = ''; return; }
  if (k === 'weight' || k === 'size' || k === 'spacing') { (l as any)[k] = +v; return; }
  if (k.startsWith('crop.')) {
    const img = EdImg.get(srcKey(l.src));
    const c = { ...(l.crop || { l: 0, t: 0, r: 0, b: 0 }) }; (c as any)[k.slice(5)] = clamp(v / 100, 0, 0.9);
    if (c.l + c.r > 0.95 || c.t + c.b > 0.95) return;
    const oldAr = l.w / l.h; l.crop = c;
    if (img) { const ar = (img.naturalWidth * (1 - c.l - c.r)) / (img.naturalHeight * (1 - c.t - c.b)); if (Math.abs(ar - oldAr) > 1e-3) l.h = Math.round(l.w / ar); }
    return;
  }
  if (k.includes('.')) {
    const [a, b] = k.split('.');
    const base = (l as any)[a] || (a === 'stroke' ? { color: '#ffffff', width: 0 } : a === 'shadow' ? { color: '#000000', blur: 0 } : {});
    (l as any)[a] = { ...base, [b]: (b === 'width' || b === 'blur' || b === 'angle') ? +v : v };
    return;
  }
  (l as any)[k] = v;
}
/** refresh geometry fields while dragging without rebuilding the panel */
function liveProps() {
  const l = curLayer(); const el = panel('props'); if (!l || !el) return;
  for (const k of ['x', 'y', 'w', 'h', 'rot', 'size']) {
    const inp = el.querySelector<HTMLInputElement>(`[data-k="${k}"]`); if (!inp || document.activeElement === inp) continue;
    const v = (l as any)[k]; inp.value = String(Math.round(v * 100) / 100);
    const o = inp.nextElementSibling; if (o && o.tagName === 'OUTPUT') o.textContent = Math.round(v) + '°';
  }
}

// ---------------- menus: export, apply, more ----------------
function openExport() {
  openSheet('匯出 PNG', `<p class="hint">匯出目前的卡面（透明圓角）。卡片外觀不會影響能力與技能。</p>
    <div class="ed-exp"><button class="btn ghost block" data-x="2">${ei('download')}標準 PNG<small>1200 × 1600</small></button>
    <button class="btn primary block" data-x="4">${ei('download')}高解析度 PNG<small>2400 × 3200</small></button></div>`, (root, close) => {
    root.querySelectorAll<HTMLElement>('[data-x]').forEach(b => b.addEventListener('click', async () => {
      const k = +b.dataset.x!; b.setAttribute('disabled', '');
      try {
        commit();
        const blob = await renderDesignBlob(ED.d!, k);
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = (ED.d!.name || 'card').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60) + (k > 2 ? '_HD' : '') + '.png';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
        toast(`已匯出 ${CW * k}×${CH * k} PNG`, 'ok'); close();
      } catch (e: any) { toast(e.message || '匯出失敗', 'err'); b.removeAttribute('disabled'); }
    }));
  });
}
function openApply() {
  const d = ED.d!;
  if (!Auth.signedIn) {
    openSheet('套用到卡片', `<div class="notice">${icon('alert')}<div><b>需要登入並持有卡片</b><p>${isArtifact() ? '卡片收藏只在獨立部署版（Vercel）提供，這裡可以設計與匯出 PNG。' : '登入後抽到的卡片，就可以換上你設計的卡面。設計本身已保存，可以先匯出 PNG。'}</p></div></div>${!isArtifact() && Auth.configured() ? `<a class="btn primary block" href="#login">${icon('profile')}登入／註冊</a>` : ''}`, (root, close) => root.querySelector('a')?.addEventListener('click', () => { saveNow(); close(); }));
    return;
  }
  const owned = ownedDefIds();
  openSheet('套用到卡片', `<p class="hint">選擇要換上這個卡面的卡片。只改變外觀，能力與技能不變。綁定「自動帶入」的文字會顯示該卡片自己的名稱與稀有度。</p>
    <div class="ed-pick">${owned.map(id => { const s = Skins[id]; const on = s && s.designId === d.id; return `<button class="ed-pk ${on ? 'on' : ''} ${d.target === id ? 'tg' : ''}" data-ap="${id}"><img src="${cardFace(id)}" data-face="${id}" alt="" loading="lazy"><small></small>${on ? '<em>使用中</em>' : s && s.designId ? '<em class="o">其他卡面</em>' : ''}</button>`; }).join('')}</div>`, (root, close) => {
    root.querySelectorAll<HTMLElement>('[data-ap]').forEach(b => {
      const id = b.dataset.ap!; b.querySelector('small')!.textContent = CARD_BY_ID.get(id)?.title || '';
      b.addEventListener('click', async () => {
        const s = Skins[id];
        if (s && s.designId === d.id) { if (await confirmDialog('恢復預設卡面', '這張卡片會換回原本的官方卡面。', '恢復預設', false)) { await setSkin(id, null); toast('已恢復預設卡面', 'ok'); close(); } return; }
        await saveNow(); d.target = id; await setSkin(id, d.id); toast('已套用到「' + (CARD_BY_ID.get(id)?.title || '') + '」', 'ok'); close();
      });
    });
  }, true);
}
function openDesignMenu() {
  const d = ED.d!;
  openSheet('設計選項', `<div class="ed-menu">
    <button class="btn ghost block" data-m="dup">${ei('copy')}複製這個設計</button>
    ${d.baseDef ? `<button class="btn ghost block" data-m="reset">${ei('wand')}恢復預設（重新套用 ${esc(d.template)} 模板與角色原圖）</button>` : ''}
    <button class="btn ghost block danger" data-m="del">${icon('trash')}刪除設計</button></div>`, (root, close) => {
    root.querySelector('[data-m="dup"]')!.addEventListener('click', async () => {
      await saveNow();
      const c: Design = { ...JSON.parse(JSON.stringify(d)), id: uid(), name: d.name + '（複製）', target: null, createdAt: Date.now() };
      Designs.set(c.id, c); await saveDesign(c); close(); openDesign(c.id); toast('已複製設計', 'ok');
    });
    root.querySelector('[data-m="reset"]')?.addEventListener('click', async () => {
      if (!(await confirmDialog('恢復預設', '目前的圖層會被模板取代（上傳的圖片仍保留在圖片管理裡，可以用「復原」找回）。', '恢復預設'))) return;
      const n = newDesign(d.template, d.baseDef); d.layers = n.layers; ED.sel = null; await ensureImages(d); commit(); draw(); renderPanels(); close();
    });
    root.querySelector('[data-m="del"]')!.addEventListener('click', async () => {
      const used = Object.values(Skins).filter(s => s.designId === d.id).length;
      if (!(await confirmDialog('刪除設計', `「${d.name}」會被刪除${used ? `，使用中的 ${used} 張卡片會換回預設卡面` : ''}。這個動作無法復原。`, '刪除'))) return;
      clearTimeout(ED.saveTimer); await deleteDesign(d.id); ED.d = null; close(); detachEditor(); renderRoute(); toast('已刪除設計', 'ok');
    });
  });
}
