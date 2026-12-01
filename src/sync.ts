// ===== Cloud adapter (Artifact edition: claude.ai user + db + assets) =====
// The standalone edition swaps this object for a Supabase adapter with the same surface.

const Cloud = {
  db: null as any,
  assets: null as any,
  user: null as any,
  uid: null as string | null,
  ready: false,
  async init(): Promise<boolean> {
    const c = (window as any).claude;
    if (!c || typeof c.use !== 'function') return false;
    try {
      const [db, user, assets] = await Promise.all([c.use('db'), c.use('user'), c.use('assets')]);
      if (!db || !user) return false;
      const id = await user.id();
      if (!id) return false;
      this.db = db; this.user = user; this.assets = assets; this.uid = id; this.ready = true;
      try { const me = await user.me(); State.account = { id, name: (me && me.name) || '' }; }
      catch { State.account = { id, name: '' }; }
      return true;
    } catch (e) { console.warn('cloud init', e); return false; }
  },
  doc(key: string) { return this.db.collection('data/users/' + this.uid).doc(key); },
  async list(): Promise<{ id: string; data: any }[]> {
    const snap = await this.db.collection('data/users/' + this.uid).get();
    return snap.docs.map((d: any) => ({ id: d.id, data: d.data() }));
  },
};

function errText(e: any): string {
  const code = e && e.code;
  const map: Record<string, string> = {
    quota_exceeded: '雲端資料空間已滿', quota_or_state: '雲端檔案空間已滿或目前無法上傳', too_large: '檔案超過雲端單檔上限',
    unsupported_type: '雲端不接受此檔案格式', rate_limited: '操作太頻繁，稍後會自動重試', resource_exhausted: '操作太頻繁，稍後會自動重試',
    unavailable: '雲端暫時無法連線', store_unavailable: '雲端暫時無法連線', revoked: '雲端存取權已被撤銷', upstream_auth: '登入狀態失效，請重新整理',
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
    const ok = await Cloud.init();
    if (!ok) { this.setStatus('local'); return; }
    window.addEventListener('online', () => this.full());
    window.addEventListener('offline', () => this.setStatus('offline'));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.full(); });
    setInterval(() => { if (this.outbox.length) this.flush(); }, 60000);
    await this.full();
  },

  async full() {
    if (!Cloud.ready) return;
    if (!navigator.onLine) { this.setStatus('offline'); return; }
    this.setStatus('syncing');
    try { await this.pull(); }
    catch (e) { this.setStatus('failed', errText(e)); return; }
    await this.flush();
  },

  async pull() {
    const docs = await Cloud.list();
    const seen = new Set<string>(), seenPlays = new Set<string>();
    for (const { id, data } of docs) {
      if (!data) continue;
      if (id === 'profile') await mergeProfile(data);
      else if (id === 'settings') await mergeSettings(data);
      else if (id.startsWith('song-')) { seen.add(id.slice(5)); await mergeSong(id.slice(5), data); }
      else if (id.startsWith('play-')) { seenPlays.add(id.slice(5)); if (!State.plays.has(id.slice(5))) { State.plays.set(id.slice(5), data); await Local.put('plays', data); } }
    }
    for (const s of State.songs.values()) if (!seen.has(s.id)) await this.enqueue('song:' + s.id);
    for (const id of State.plays.keys()) if (!seenPlays.has(id)) await this.enqueue('play:' + id);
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
    if (p.avatarLocal && !p.avatarAsset && Cloud.assets) {
      const b = await Local.get<Blob>('blobs', 'avatar');
      if (b) { const r = await Cloud.assets.upload(b, { type: 'image/jpeg' }); p.avatarAsset = r.id; await Local.put('kv', p, 'profile'); }
    }
    const { avatarLocal, ...rest } = p;
    await Cloud.doc('profile').set(rest);
    return;
  }
  if (key.startsWith('play:')) {
    const r = State.plays.get(key.slice(5));
    if (r) await Cloud.doc('play-' + r.id).set(r);
    return;
  }
  if (key === 'settings') { await Cloud.doc('settings').set({ ...State.settings }); return; }
  if (key.startsWith('song:')) {
    const id = key.slice(5);
    const s = State.songs.get(id);
    if (!s) return;
    if (s.deleted) {
      await Cloud.doc('song-' + id).set({ id, deleted: true, updatedAt: s.updatedAt });
      return;
    }
    if (s.audioLocal && !s.audioAsset && s.cloudAudio !== 'too_large' && s.source === 'upload') {
      if (!Cloud.assets) s.cloudAudio = 'no_permission';
      else if (s.fileSize > CLOUD_AUDIO_MAX) s.cloudAudio = 'too_large';
      else {
        const b = await Local.get<Blob>('blobs', 'audio:' + id);
        if (b) {
          const text = await blobToBase64(b);
          const r = await Cloud.assets.upload(new Blob([text], { type: 'text/plain' }), { type: 'text/plain' });
          s.audioAsset = r.id; s.cloudAudio = 'ok';
        }
      }
      await Local.put('songs', s);
    }
    if (s.coverLocal && !s.coverAsset && Cloud.assets) {
      const b = await Local.get<Blob>('blobs', 'cover:' + id);
      if (b) { const r = await Cloud.assets.upload(b, { type: 'image/jpeg' }); s.coverAsset = r.id; await Local.put('songs', s); }
    }
    await Cloud.doc('song-' + id).set(cleanSong(s));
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
  if (Cloud.ready && Cloud.assets) {
    for (const a of [s.audioAsset, s.coverAsset]) if (a) { try { await Cloud.assets.delete(a); } catch (e) { console.warn(e); } }
  }
  await Local.del('blobs', 'audio:' + id);
  await Local.del('blobs', 'cover:' + id);
  dropBlobUrl('cover:' + id);
  const tomb: Song = { ...s, deleted: true, audioLocal: false, coverLocal: false, audioAsset: null, coverAsset: null, updatedAt: Date.now() };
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
