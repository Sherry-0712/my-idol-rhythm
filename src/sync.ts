// ===== Cloud backends =====
// Artifact edition: claude.ai identity + db + assets.  Standalone (Vercel) edition: Supabase (after login).
// Both expose the same surface, so the sync engine below works unchanged.

type AssetPurpose = 'audio' | 'cover' | 'avatar' | 'design';
interface CloudBackend {
  kind: 'claude' | 'supabase';
  uid: string;
  canUpload: boolean;
  maxAudio: number;
  list(): Promise<{ id: string; data: any }[]>;
  setDoc(key: string, data: any): Promise<void>;
  upload(blob: Blob, purpose: AssetPurpose, mime: string): Promise<string>;
  remove(id: string): Promise<void>;
  url(id: string): Promise<string>;
  fetchAudio(id: string, mime: string): Promise<Blob>;
  usage(): Promise<string | null>;
}

function claudeBackend(db: any, assets: any, uid: string): CloudBackend {
  const col = () => db.collection('data/users/' + uid);
  return {
    kind: 'claude', uid, canUpload: !!assets, maxAudio: 15 * 1024 * 1024,      // base64 grows ~4/3 → stays under the 20 MiB asset cap
    async list() { const snap = await col().get(); return snap.docs.map((d: any) => ({ id: d.id, data: d.data() })); },
    async setDoc(key, data) { await col().doc(key).set(data); },
    async upload(blob, purpose, mime) {
      if (purpose === 'audio') { const text = await blobToBase64(blob); return (await assets.upload(new Blob([text], { type: 'text/plain' }), { type: 'text/plain' })).id; }
      return (await assets.upload(blob, { type: mime })).id;
    },
    async remove(id) { await assets.delete(id); },
    async url(id) { return '/_blob/' + id; },
    async fetchAudio(id, mime) {
      const res = await fetch('/_blob/' + id);
      if (!res.ok) throw new Error('雲端音訊下載失敗（HTTP ' + res.status + '）');
      return base64ToBlob(await res.text(), mime);
    },
    async usage() { const r = await assets.list(); return `${r.usage.files} 個 · ${fmtBytes(r.usage.bytes)} / ${fmtBytes(r.usage.maxBytes)}`; },
  };
}

function supabaseBackend(sb: any, uid: string): CloudBackend {
  const BUCKET: Record<AssetPurpose, string> = { audio: 'music-files', cover: 'music-covers', avatar: 'player-avatars', design: 'card-images' };
  const split = (id: string) => { const i = id.indexOf('/'); return { bucket: id.slice(0, i), path: id.slice(i + 1) }; };
  const urls = new Map<string, { u: string; exp: number }>();
  const ok = (r: any) => { if (r.error) throw r.error; return r.data; };
  return {
    kind: 'supabase', uid, canUpload: true, maxAudio: 50 * 1024 * 1024,
    async list() {
      const out: { id: string; data: any }[] = [];
      for (let from = 0; ; from += 1000) {                          // PostgREST returns at most 1000 rows per request
        const rows = ok(await sb.from('player_docs').select('doc_key,data').order('doc_key').range(from, from + 999)) || [];
        rows.forEach((r: any) => out.push({ id: r.doc_key, data: r.data }));
        if (rows.length < 1000) break;
      }
      return out;
    },
    async setDoc(key, data) { ok(await sb.from('player_docs').upsert({ player_id: uid, doc_key: key, data }, { onConflict: 'player_id,doc_key' })); },
    async upload(blob, purpose, mime) {
      const ext = (mime.split('/')[1] || 'bin').replace('mpeg', 'mp3').replace('x-wav', 'wav');
      const path = `${uid}/${purpose}-${(globalThis as any).uid ? '' : ''}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}`;
      ok(await sb.storage.from(BUCKET[purpose]).upload(path, blob, { contentType: mime, upsert: false }));
      return `${BUCKET[purpose]}/${path}`;
    },
    async remove(id) { const { bucket, path } = split(id); ok(await sb.storage.from(bucket).remove([path])); },
    async url(id) {
      const c = urls.get(id); if (c && c.exp > Date.now()) return c.u;
      const { bucket, path } = split(id);
      const d = ok(await sb.storage.from(bucket).createSignedUrl(path, 3600));
      urls.set(id, { u: d.signedUrl, exp: Date.now() + 3500 * 1000 });
      return d.signedUrl;
    },
    async fetchAudio(id, mime) { const { bucket, path } = split(id); const b: Blob = ok(await sb.storage.from(bucket).download(path)); return b.type === mime ? b : new Blob([b], { type: mime }); },
    async usage() { return null; },
  };
}

const Cloud = {
  be: null as CloudBackend | null,
  get ready() { return !!this.be; },
  get uid() { return this.be ? this.be.uid : null; },
  get canUpload() { return !!this.be && this.be.canUpload; },
  get maxAudio() { return this.be ? this.be.maxAudio : 15 * 1024 * 1024; },
  async initClaude(): Promise<boolean> {
    const c = (window as any).claude;
    if (!c || typeof c.use !== 'function') return false;
    try {
      const [db, user, assets] = await Promise.all([c.use('db'), c.use('user'), c.use('assets')]);
      if (!db || !user) return false;
      const id = await user.id();
      if (!id) return false;
      this.be = claudeBackend(db, assets, id);
      try { const me = await user.me(); State.account = { id, name: (me && me.name) || '' }; }
      catch { State.account = { id, name: '' }; }
      return true;
    } catch (e) { console.warn('cloud init', e); return false; }
  },
  list() { return this.be!.list(); },
  setDoc(key: string, data: any) { return this.be!.setDoc(key, data); },
};

function errText(e: any): string {
  const code = e && e.code;
  const map: Record<string, string> = {
    quota_exceeded: '雲端資料空間已滿', quota_or_state: '雲端檔案空間已滿或目前無法上傳', too_large: '檔案超過雲端單檔上限',
    unsupported_type: '雲端不接受此檔案格式', rate_limited: '操作太頻繁，稍後會自動重試', resource_exhausted: '操作太頻繁，稍後會自動重試',
    unavailable: '雲端暫時無法連線', 'Failed to fetch': '網路連線失敗', '42501': '沒有權限（請重新登入）', PGRST301: '登入已過期，請重新登入', store_unavailable: '雲端暫時無法連線', revoked: '雲端存取權已被撤銷', upstream_auth: '登入狀態失效，請重新整理',
    not_granted: '此檢視沒有雲端權限', invalid_argument: '資料格式錯誤或沒有寫入權限',
  };
  return map[code] || (e && e.message) || String(e);
}

// ===== Sync engine: outbox + per-record merge (not whole-state last-writer-wins) =====
const Sync = {
  outbox: [] as string[],
  busy: false,
  async loadOutbox() { this.outbox = (await Local.get<string[]>('kv', 'outbox')) || []; },
  async saveOutbox() { await Local.put('kv', this.outbox, 'outbox'); },
  async enqueue(key: string) {
    if (!this.outbox.includes(key)) { this.outbox.push(key); await this.saveOutbox(); }
    this.flushSoon();
  },
  timer: 0 as any,
  flushSoon() { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 600); },
  setStatus(s: SyncStatus, err = '') { State.sync = s; State.syncError = err; State.emit(); },

  async start() {
    await this.loadOutbox();
    window.addEventListener('online', () => this.full());
    window.addEventListener('offline', () => this.setStatus('offline'));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.full(); });
    setInterval(() => { if (this.outbox.length) this.flush(); }, 60000);
    if (isArtifact()) { if (!(await Cloud.initClaude())) { this.setStatus('local'); return; } await this.full(); }
    else { this.setStatus('local'); await Auth.init(); }           // Supabase cloud starts after login
  },

  async full() {
    if (!Cloud.ready) { this.setStatus('local'); return; }
    if (!navigator.onLine) { this.setStatus('offline'); return; }
    this.setStatus('syncing');
    try { await this.pull(); }
    catch (e) { this.setStatus('failed', errText(e)); return; }
    await this.flush();
  },

  async pull() {
    const docs = await Cloud.list();
    const seen = new Set<string>(), seenPlays = new Set<string>(), seenCharts = new Set<string>();
    for (const { id, data } of docs) {
      if (!data) continue;
      if (id === 'profile') await mergeProfile(data);
      else if (id === 'settings') await mergeSettings(data);
      else if (id.startsWith('song-')) { seen.add(id.slice(5)); await mergeSong(id.slice(5), data); }
      else if (id.startsWith('chart-')) { const [, sid, d] = id.split('-'); await mergeChartDoc(`${sid}|${d}`, data, 'chart'); seenCharts.add(`${sid}|${d}`); }
      else if (id.startsWith('ana-')) { await mergeChartDoc(id.slice(4), data, 'analysis'); seenCharts.add('ana|' + id.slice(4)); }
      else if (id.startsWith('design-')) { seen.add('design|' + id.slice(7)); await mergeDesign(id.slice(7), data); }
      else if (id === 'skins') await mergeSkins(data);
      else if (id === 'achievements') await mergeAchievements(data);
      else if (id.startsWith('play-')) { seenPlays.add(id.slice(5)); if (!State.plays.has(id.slice(5))) { State.plays.set(id.slice(5), data); await Local.put('plays', data); } }
    }
    for (const s of State.songs.values()) if (!seen.has(s.id)) await this.enqueue('song:' + s.id);
    for (const id of State.plays.keys()) if (!seenPlays.has(id)) await this.enqueue('play:' + id);
    for (const id of State.charts.keys()) if (!seenCharts.has(id)) await this.enqueue('chart:' + id);
    for (const id of State.analyses.keys()) if (!seenCharts.has('ana|' + id)) await this.enqueue('ana:' + id);
    for (const id of Designs.keys()) if (!seen.has('design|' + id)) await this.enqueue('design:' + id);
    if (!docs.some(d => d.id === 'skins') && Object.keys(Skins).length) await this.enqueue('skins');
    if (!docs.some(d => d.id === 'achievements') && Object.keys(Ach.local).length) await this.enqueue('achievements');
    if (!docs.some(d => d.id === 'profile')) await this.enqueue('profile');
    if (!docs.some(d => d.id === 'settings')) await this.enqueue('settings');
    State.emit();
  },

  async flush() {
    if (!Cloud.ready || this.busy) return;
    if (!navigator.onLine) { this.setStatus('offline'); return; }
    if (!this.outbox.length) { this.setStatus('synced'); return; }
    this.busy = true;
    this.setStatus('syncing');
    let failed = '';
    for (const key of [...this.outbox]) {
      try {
        await pushOne(key);
        this.outbox = this.outbox.filter(k => k !== key);
        await this.saveOutbox();
      } catch (e) { failed = errText(e); console.warn('sync', key, e); }
    }
    this.busy = false;
    this.setStatus(failed ? 'failed' : (this.outbox.length ? 'syncing' : 'synced'), failed);
    if (!failed && this.outbox.length) this.flushSoon();
  },
};

function cleanSong(s: Song) {
  const { audioLocal, coverLocal, ...rest } = s;
  return rest;
}

async function pushOne(key: string) {
  if (key === 'profile') {
    const p = State.profile;
    if (p.avatarLocal && !p.avatarAsset && Cloud.canUpload) {
      const b = await Local.get<Blob>('blobs', 'avatar');
      if (b) { p.avatarAsset = await Cloud.be!.upload(b, 'avatar', 'image/jpeg'); await Local.put('kv', p, 'profile'); }
    }
    const { avatarLocal, ...rest } = p;
    await Cloud.setDoc('profile', rest);
    if (Cloud.be!.kind === 'supabase') Auth.syncDisplayName(p.name, p.avatarAsset);
    return;
  }
  if (key.startsWith('chart:')) {
    const r = State.charts.get(key.slice(6));
    if (r) { const { key: _k, kind: _kd, ...rest } = r; await Cloud.setDoc(`chart-${r.songId}-${r.difficulty}`, rest); }
    return;
  }
  if (key.startsWith('ana:')) {
    const r = State.analyses.get(key.slice(4));
    if (r) { const { key: _k, kind: _kd, ...rest } = r; await Cloud.setDoc('ana-' + r.songId, rest); }
    return;
  }
  if (key.startsWith('design:')) { await pushDesign(key.slice(7)); return; }
  if (key === 'skins') { await Cloud.setDoc('skins', { map: Skins }); return; }
  if (key === 'achievements') { await Cloud.setDoc('achievements', { map: Ach.local }); return; }
  if (key.startsWith('play:')) {
    const r = State.plays.get(key.slice(5));
    if (r) await Cloud.setDoc('play-' + r.id, r);
    return;
  }
  if (key === 'settings') { await Cloud.setDoc('settings', { ...State.settings }); return; }
  if (key.startsWith('song:')) {
    const id = key.slice(5);
    const s = State.songs.get(id);
    if (!s) return;
    if (s.deleted) {
      await Cloud.setDoc('song-' + id, { id, deleted: true, updatedAt: s.updatedAt });
      return;
    }
    if (s.audioLocal && !s.audioAsset && s.cloudAudio !== 'too_large' && s.source === 'upload') {
      if (!Cloud.canUpload) s.cloudAudio = 'no_permission';
      else if (s.fileSize > Cloud.maxAudio) s.cloudAudio = 'too_large';
      else {
        const b = await Local.get<Blob>('blobs', 'audio:' + id);
        if (b) { s.audioAsset = await Cloud.be!.upload(b, 'audio', s.mime || b.type || 'audio/mpeg'); s.cloudAudio = 'ok'; }
      }
      await Local.put('songs', s);
    }
    if (s.coverLocal && !s.coverAsset && Cloud.canUpload) {
      const b = await Local.get<Blob>('blobs', 'cover:' + id);
      if (b) { s.coverAsset = await Cloud.be!.upload(b, 'cover', 'image/jpeg'); await Local.put('songs', s); }
    }
    await Cloud.setDoc('song-' + id, cleanSong(s));
    State.emit();
  }
}

async function mergeProfile(r: any) {
  const l = State.profile;
  const m: Profile = { ...l };
  let changedLocal = false, needPush = false;
  if ((r.metaAt || 0) > l.metaAt) {
    m.name = r.name; m.metaAt = r.metaAt;
    if (r.avatarAsset !== l.avatarAsset) { m.avatarAsset = r.avatarAsset || null; m.avatarLocal = false; dropBlobUrl('avatar'); }
    changedLocal = true;
  } else if (l.metaAt > (r.metaAt || 0)) needPush = true;
  // progression is monotonic: keep the furthest progress from any device
  if (r.level > l.level || (r.level === l.level && r.exp > l.exp)) { m.level = r.level; m.exp = r.exp; changedLocal = true; }
  else if (r.level !== l.level || r.exp !== l.exp) needPush = true;
  if ((r.gemsAt || 0) > l.gemsAt) { m.gems = r.gems; m.gemsAt = r.gemsAt; changedLocal = true; }
  else if (l.gemsAt > (r.gemsAt || 0)) needPush = true;
  if ((r.staminaAt || 0) > l.staminaAt) { m.stamina = r.stamina; m.staminaAt = r.staminaAt; changedLocal = true; }
  else if (l.staminaAt > (r.staminaAt || 0)) needPush = true;
  m.createdAt = Math.min(l.createdAt, r.createdAt || l.createdAt);
  if (changedLocal) { State.profile = m; await Local.put('kv', m, 'profile'); }
  if (needPush) await Sync.enqueue('profile');
}
async function mergeSettings(r: any) {
  if ((r.updatedAt || 0) > State.settings.updatedAt) {
    State.settings = { ...defaultSettings(), ...r };
    await Local.put('kv', State.settings, 'settings');
    Player.applyVolume();
  } else if (State.settings.updatedAt > (r.updatedAt || 0)) await Sync.enqueue('settings');
}
async function mergeSong(id: string, r: any) {
  const l = State.songs.get(id);
  if (!l) {
    if (r.deleted) return;
    const s: Song = { ...r, id, audioLocal: false, coverLocal: false };
    State.songs.set(id, s); await Local.put('songs', s); return;
  }
  if ((r.updatedAt || 0) > l.updatedAt) {
    if (r.deleted) { await purgeSongLocal(id); return; }
    const s: Song = { ...l, ...r, id, audioLocal: l.audioLocal, coverLocal: l.coverLocal && r.coverAsset === l.coverAsset };
    if (!s.coverLocal) dropBlobUrl('cover:' + id);
    State.songs.set(id, s); await Local.put('songs', s);
  } else if (l.updatedAt > (r.updatedAt || 0)) await Sync.enqueue('song:' + id);
}

// ===== Mutations used by the UI =====
async function saveProfile(patch: Partial<Profile>, kind: 'meta' | 'gems' | 'stamina' | 'progress' = 'meta') {
  const t = Date.now();
  State.profile = { ...State.profile, ...patch };
  if (kind === 'meta') State.profile.metaAt = t;
  if (kind === 'gems') State.profile.gemsAt = t;
  await Local.put('kv', State.profile, 'profile');
  State.emit();
  await Sync.enqueue('profile');
}
async function saveSettings(patch: Partial<Settings>) {
  State.settings = { ...State.settings, ...patch, updatedAt: Date.now() };
  await Local.put('kv', State.settings, 'settings');
  Player.applyVolume();
  await Sync.enqueue('settings');
}
async function saveSong(s: Song, bump = true) {
  if (bump) s.updatedAt = Date.now();
  State.songs.set(s.id, s);
  await Local.put('songs', s);
  State.emit();
  if (bump) await Sync.enqueue('song:' + s.id);
}
async function purgeSongLocal(id: string) {
  await Local.del('blobs', 'audio:' + id);
  await Local.del('blobs', 'cover:' + id);
  dropBlobUrl('cover:' + id);
  State.songs.delete(id);
  await Local.del('songs', id);
}
async function deleteSong(id: string) {
  const s = State.songs.get(id);
  if (!s) return;
  if (Player.songId === id) Player.stop();
  if (Cloud.canUpload) {
    for (const a of [s.audioAsset, s.coverAsset]) if (a) { try { await Cloud.be!.remove(a); } catch (e) { console.warn(e); } }
  }
  await Local.del('blobs', 'audio:' + id);
  await Local.del('blobs', 'cover:' + id);
  dropBlobUrl('cover:' + id);
  const tomb: Song = { ...s, deleted: true, audioLocal: false, coverLocal: false, audioAsset: null, coverAsset: null, updatedAt: Date.now() };
  for (const d of ['easy', 'normal', 'hard', 'expert']) if (State.charts.get(`${id}|${d}`)) await deleteChartRecord(`${id}|${d}`);
  if (State.analyses.get(id)) await saveAnalysis({ ...State.analyses.get(id), deleted: true, onsets: [], energy: [], bars: [], updatedAt: Date.now() });
  if (Cloud.ready) { State.songs.set(id, tomb); await Local.put('songs', tomb); await Sync.enqueue('song:' + id); }
  else { State.songs.delete(id); await Local.del('songs', id); }
  State.emit();
}

async function savePlay(rec: any) {
  State.plays.set(rec.id, rec);
  await Local.put('plays', rec);
  State.emit();
  await Sync.enqueue('play:' + rec.id);
}

// ---- charts & analyses (per-record last-writer-wins, tombstones on delete) ----
async function mergeChartDoc(id: string, r: any, kind: 'chart' | 'analysis') {
  const map = kind === 'chart' ? State.charts : State.analyses;
  const l = map.get(id);
  if (!l || (r.updatedAt || 0) > l.updatedAt) { const v = { ...r, id, key: (kind === 'chart' ? 'c|' : 'a|') + id, kind }; map.set(id, v); await Local.put('charts', v); }
  else if (l.updatedAt > (r.updatedAt || 0)) await Sync.enqueue((kind === 'chart' ? 'chart:' : 'ana:') + id);
}
async function saveChartRecord(rec: any) {
  const v = { ...rec, key: 'c|' + rec.id, kind: 'chart' };
  State.charts.set(rec.id, v); await Local.put('charts', v); State.emit();
  await Sync.enqueue('chart:' + rec.id);
}
async function deleteChartRecord(id: string) {
  const r = State.charts.get(id); if (!r) return;
  await saveChartRecord({ ...r, deleted: true, notes: [], totalNotes: 0, updatedAt: Date.now() });
}
async function saveAnalysis(a: any) {
  const v = { ...a, key: 'a|' + a.songId, kind: 'analysis' };
  State.analyses.set(a.songId, v); await Local.put('charts', v); State.emit();
  await Sync.enqueue('ana:' + a.songId);
}
