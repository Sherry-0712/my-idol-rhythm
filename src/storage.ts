// ===== Local storage: IndexedDB (with in-memory fallback when the browser blocks it) =====

type StoreName = 'kv' | 'songs' | 'blobs' | 'plays' | 'charts';

const Local = (() => {
  let dbp: Promise<IDBDatabase> | null = null;
  let memory: Record<StoreName, Map<string, any>> | null = null;

  function open(): Promise<IDBDatabase> {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        try {
          const r = indexedDB.open('my-idol-rhythm', 3);
          r.onupgradeneeded = () => {
            const d = r.result;
            if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
            if (!d.objectStoreNames.contains('songs')) d.createObjectStore('songs', { keyPath: 'id' });
            if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs');
            if (!d.objectStoreNames.contains('plays')) d.createObjectStore('plays', { keyPath: 'id' });
            if (!d.objectStoreNames.contains('charts')) d.createObjectStore('charts', { keyPath: 'key' });
          };
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
          r.onblocked = () => rej(new Error('blocked'));
        } catch (e) { rej(e); }
      });
    }
    return dbp;
  }

  async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    if (memory) throw new Error('mem');
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const rq = fn(t.objectStore(store));
      t.oncomplete = () => res(rq.result);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('儲存空間不足或交易中止'));
    });
  }

  function mem(): Record<StoreName, Map<string, any>> {
    if (!memory) memory = { kv: new Map(), songs: new Map(), blobs: new Map(), plays: new Map(), charts: new Map() };
    return memory;
  }

  return {
    persistent: true,
    async init() {
      try { await open(); }
      catch { this.persistent = false; mem(); }
      try { await (navigator.storage as any)?.persist?.(); } catch { }
    },
    async get<T = any>(s: StoreName, k: string): Promise<T | undefined> {
      if (memory) return memory[s].get(k);
      return run(s, 'readonly', o => o.get(k));
    },
    async put(s: StoreName, v: any, k?: string): Promise<void> {
      if (memory) { memory[s].set(k ?? v.key ?? v.id, v); return; }
      await run(s, 'readwrite', o => (s === 'songs' || s === 'plays' || s === 'charts') ? o.put(v) : o.put(v, k));
    },
    async del(s: StoreName, k: string): Promise<void> {
      if (memory) { memory[s].delete(k); return; }
      await run(s, 'readwrite', o => o.delete(k));
    },
    async all<T = any>(s: StoreName): Promise<T[]> {
      if (memory) return [...memory[s].values()];
      return run(s, 'readonly', o => o.getAll());
    },
    async clearAll(): Promise<void> {
      if (memory) { memory = null; mem(); return; }
      for (const s of ['kv', 'songs', 'blobs', 'plays', 'charts'] as StoreName[]) await run(s, 'readwrite', o => o.clear());
    },
  };
})();

// ===== App state (single source of truth for the UI) =====
const State = {
  profile: defaultProfile(),
  settings: defaultSettings(),
  songs: new Map<string, Song>(),
  plays: new Map<string, any>(),
  charts: new Map<string, any>(),       // `${songId}|${difficulty}` → ChartRecord
  analyses: new Map<string, any>(),     // songId → Analysis
  sync: 'local' as SyncStatus,
  syncError: '',
  account: null as null | { id: string; name: string },
  listeners: new Set<() => void>(),
  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { this.listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } }); },
  visibleSongs(): Song[] { return [...this.songs.values()].filter(s => !s.deleted); },
};

const blobUrls = new Map<string, string>();
async function blobUrl(key: string): Promise<string | null> {
  if (blobUrls.has(key)) return blobUrls.get(key)!;
  const b = await Local.get<Blob>('blobs', key);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  blobUrls.set(key, u);
  return u;
}
function dropBlobUrl(key: string) {
  const u = blobUrls.get(key);
  if (u) { URL.revokeObjectURL(u); blobUrls.delete(key); }
}
/** Image source for a song cover, local cache first, cloud asset second */
async function coverSrc(s: Song): Promise<string | null> {
  if (s.coverLocal) { const u = await blobUrl('cover:' + s.id); if (u) return u; }
  if (s.coverAsset && Cloud.ready) { try { return await Cloud.be!.url(s.coverAsset); } catch { } }
  if (s.source === 'youtube' && s.ytId && !isArtifact()) return `https://i.ytimg.com/vi/${s.ytId}/hqdefault.jpg`;
  return null;
}
async function avatarSrc(): Promise<string | null> {
  const p = State.profile;
  if (p.avatarLocal) { const u = await blobUrl('avatar'); if (u) return u; }
  if (p.avatarAsset && Cloud.ready) { try { return await Cloud.be!.url(p.avatarAsset); } catch { } }
  return null;
}

async function loadLocalState() {
  const p = await Local.get<Profile>('kv', 'profile');
  if (p) State.profile = { ...defaultProfile(), ...p };
  const s = await Local.get<Settings>('kv', 'settings');
  if (s) State.settings = { ...defaultSettings(), ...s };
  const songs = await Local.all<Song>('songs');
  State.songs = new Map(songs.map(x => [x.id, x]));
  const plays = await Local.all('plays');
  State.plays = new Map(plays.map(x => [x.id, x]));
  for (const r of await Local.all('charts')) {
    if (r.kind === 'design') continue;
    if (r.kind === 'analysis') State.analyses.set(r.id, r); else State.charts.set(r.id, r);
  }
}

// ---- derived progression (from append-only play records → no cross-device counter conflicts) ----
function progress() {
  let total = 0; State.plays.forEach(r => total += r.exp || 0);
  let level = 1, exp = total;
  while (exp >= expToNext(level)) { exp -= expToNext(level); level++; }
  return { level, exp, need: expToNext(level), total };
}
function bestFor(songId: string, diff: string): any | null {
  let b: any = null;
  State.plays.forEach(r => { if (r.songId === songId && r.difficulty === diff && !r.failed && (!b || r.score > b.score)) b = r; });
  return b;
}
function playStats() {
  const songs = new Set<string>(); let plays = 0, fc = 0, pfc = 0, scoreSum = 0;
  State.plays.forEach(r => { plays++; songs.add(r.songId); if (r.fc) fc++; if (r.pfc) pfc++; scoreSum += r.score; });
  return { plays, songsPlayed: songs.size, fc, pfc, scoreSum };
}
function songPlays(songId: string) { let n = 0; State.plays.forEach(r => { if (r.songId === songId) n++; }); return n; }
