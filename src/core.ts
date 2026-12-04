// ===== MY IDOL RHYTHM — core types & helpers (framework-agnostic, reused in standalone build) =====

type SongSource = 'upload' | 'youtube';
type SyncStatus = 'local' | 'synced' | 'syncing' | 'offline' | 'failed';

interface Song {
  id: string;
  title: string;
  artist: string;
  source: SongSource;
  ytId?: string;          // YouTube only: video id (never the audio)
  ytStart?: number;       // YouTube only: start time in seconds
  mime: string;
  ext: string;
  fileSize: number;
  duration: number;       // seconds
  sampleRate: number;
  channels: number;
  bpm: number | null;
  offsetMs: number;
  favorite: boolean;
  plays: number;
  bestScore: number;
  attribute?: 'smile' | 'pure' | 'cool';
  chartShiftMs?: number;  // per-song nudge of every note (ms, + = later), for charts that sit slightly off the beat   // song attribute: decides which card stat counts in LIVE
  audioLocal: boolean;    // blob cached in IndexedDB on this device
  audioAsset: string | null; // cloud asset id (base64 text container)
  cloudAudio: 'pending' | 'ok' | 'too_large' | 'no_permission' | 'none';
  coverLocal: boolean;
  coverAsset: string | null;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

interface Profile {
  name: string;
  avatarLocal: boolean;
  avatarAsset: string | null;
  metaAt: number;          // name/avatar edit time
  level: number;
  exp: number;
  gems: number;
  gemsAt: number;
  stamina: number;
  staminaAt: number;
  createdAt: number;
}

interface Settings {
  noteSpeed: number;
  judgeOffset: number;
  musicVol: number;
  seVol: number;
  bgDim: number;
  keySize: number;
  noteStyle: 'candy' | 'star' | 'simple';
  judgeFx: boolean;
  skillArt?: boolean;                   // show the idol behind the stage when her skill fires (default on)
  vibrate: boolean;
  keyLayout: 'row' | 'osu';
  activeTeam?: string | null;   // PHASE 7: team used in LIVE
  hitSound?: 'tap' | 'guide' | 'off';
  liveBg?: 'stage' | 'cover';           // LIVE background: stage art for the song's attribute, or the song cover   // tap: sound when you press · guide: a tick on every note, mixed in time with the music
  updatedAt: number;
}

const STAMINA_MAX = 25;
const STAMINA_MS = 6 * 60 * 1000;
const LOCAL_AUDIO_MAX = 80 * 1024 * 1024;
const AUDIO_TYPES: Record<string, string> = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', webm: 'audio/webm' };
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

function defaultProfile(): Profile {
  const t = Date.now();
  return { name: '新人偶像P', avatarLocal: false, avatarAsset: null, metaAt: 0, level: 1, exp: 0, gems: 50, gemsAt: 0, stamina: STAMINA_MAX, staminaAt: t, createdAt: t };
}
function defaultSettings(): Settings {
  return { noteSpeed: 1.5, judgeOffset: 0, musicVol: 0.8, seVol: 0.7, bgDim: 0.4, keySize: 1, noteStyle: 'candy', judgeFx: true, vibrate: true, keyLayout: 'row', updatedAt: 0 };
}
function expToNext(level: number) { return 100 + (level - 1) * 40; }

function liveStamina(p: Profile, now = Date.now()) {
  if (p.stamina >= STAMINA_MAX) return { value: p.stamina, nextIn: 0 };
  const gained = Math.floor((now - p.staminaAt) / STAMINA_MS);
  const value = Math.min(STAMINA_MAX, p.stamina + gained);
  const nextIn = value >= STAMINA_MAX ? 0 : STAMINA_MS - ((now - p.staminaAt) % STAMINA_MS);
  return { value, nextIn };
}

function uid(): string {
  const a = new Uint8Array(10);
  crypto.getRandomValues(a);
  return Array.from(a, b => b.toString(36).padStart(2, '0')).join('').slice(0, 16);
}
function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
function fmtBytes(n: number): string {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
  return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}
function fmtDate(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}
function clamp(v: number, a: number, b: number) { return Math.max(a, Math.min(b, v)); }
function extOf(name: string) { const m = /\.([a-z0-9]+)$/i.exec(name); return m ? m[1].toLowerCase() : ''; }

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => { const s = String(r.result); res(s.slice(s.indexOf(',') + 1)); };
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64.trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return new Blob([out], { type });
}
function readFileWithProgress(file: Blob, onProg: (p: number) => void): Promise<ArrayBuffer> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onprogress = e => { if (e.lengthComputable) onProg(e.loaded / e.total); };
    r.onload = () => { onProg(1); res(r.result as ArrayBuffer); };
    r.onerror = () => rej(r.error || new Error('讀取失敗'));
    r.readAsArrayBuffer(file);
  });
}
/** center-crop an image to a square JPEG */
async function squareImage(file: Blob, size: number): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
  bmp.close?.();
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('圖片轉換失敗')), 'image/jpeg', 0.86));
}
