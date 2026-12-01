// ===== YouTube (official IFrame Player API only — never downloads or extracts audio) =====

const YT_STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };

const YTApi = {
  status: 'unknown' as 'unknown' | 'loading' | 'ready' | 'blocked',
  promise: null as Promise<boolean> | null,
  load(): Promise<boolean> {
    if (this.promise) return this.promise;
    this.status = 'loading';
    this.promise = new Promise<boolean>(res => {
      const w = window as any;
      const done = (ok: boolean) => { this.status = ok ? 'ready' : 'blocked'; res(ok); State.emit(); };
      if (w.YT && w.YT.Player) { done(true); return; }
      const prev = w.onYouTubeIframeAPIReady;
      w.onYouTubeIframeAPIReady = () => { try { prev?.(); } catch { } done(true); };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = () => done(false);
      document.head.appendChild(s);
      setTimeout(() => { if (this.status === 'loading') done(!!(w.YT && w.YT.Player)); }, 12000);
    });
    return this.promise;
  },
  /** why YouTube can't be used here, for the UI */
  reason(): string {
    if (isArtifact()) return 'Claude Artifact 的安全沙盒會封鎖 YouTube 播放器。請使用獨立部署版（Vercel）遊玩 YouTube 歌曲；歌曲資料仍可在這裡管理。';
    if (!navigator.onLine) return '目前離線，無法載入 YouTube 播放器。';
    return '無法載入 YouTube 播放器（可能被網路、廣告封鎖器或瀏覽器設定阻擋）。';
  },
};
function isArtifact() { const c = (window as any).claude; return !!(c && typeof c.use === 'function'); }

interface YtRef { id: string; start: number; source: 'watch' | 'short' | 'youtu.be' | 'embed' | 'live' | 'music' | 'id'; note?: string; }

function parseTimeParam(v: string | null): number {
  if (!v) return 0;
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(v);
  return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) : 0;
}

/** Accepts every common YouTube link form; returns a clear Traditional Chinese error otherwise */
function parseYouTube(input: string): YtRef | { error: string } {
  const raw = input.trim();
  if (!raw) return { error: '請貼上 YouTube 影片網址。' };
  if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return { id: raw, start: 0, source: 'id' };
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch { return { error: '這不是有效的網址。' }; }
  const host = u.hostname.replace(/^(www|m)\./, '').toLowerCase();
  const start = parseTimeParam(u.searchParams.get('t') || u.searchParams.get('start'));
  const ok = (id: string | null | undefined, source: YtRef['source'], note?: string): YtRef | { error: string } =>
    id && /^[A-Za-z0-9_-]{11}$/.test(id) ? { id, start, source, note } : { error: '網址裡找不到有效的影片 ID（應為 11 個字元）。' };
  if (host === 'youtu.be') return ok(u.pathname.split('/')[1], 'youtu.be');
  if (host === 'music.youtube.com') {
    if (!u.searchParams.get('v')) return { error: 'YouTube Music 請貼上單首歌曲的網址（含 watch?v=）。' };
    return ok(u.searchParams.get('v'), 'music', 'YouTube Music 歌曲會用一般 YouTube 播放器播放；部分官方音源禁止嵌入，若無法播放請改用該曲的一般 YouTube 影片。');
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const seg = u.pathname.split('/').filter(Boolean);
    if (seg[0] === 'watch') {
      if (!u.searchParams.get('v') && u.searchParams.get('list')) return { error: '這是播放清單網址，請貼上單一影片的網址。' };
      return ok(u.searchParams.get('v'), 'watch');
    }
    if (seg[0] === 'shorts') return ok(seg[1], 'short', 'Shorts 為直式短影片，播放器會以一般嵌入方式播放。');
    if (seg[0] === 'embed' || seg[0] === 'v') return ok(seg[1], 'embed');
    if (seg[0] === 'live') return ok(seg[1], 'live', '直播影片只有在直播結束、有存檔時才能遊玩。');
    if (seg[0] === 'playlist') return { error: '這是播放清單網址，請貼上單一影片的網址。' };
    return { error: '無法辨識這個 YouTube 網址格式。' };
  }
  return { error: '這不是 YouTube 網址。支援 youtube.com、youtu.be、Shorts 與 YouTube Music。' };
}

function ytErrorText(code: number): string {
  switch (code) {
    case 2: return '影片 ID 無效。';
    case 5: return '瀏覽器的 HTML5 播放器發生錯誤，請重新整理後再試。';
    case 100: return '找不到影片：可能已刪除或設為私人。';
    case 101: case 150: case 153: return '影片擁有者禁止在其他網站嵌入播放，或影片有年齡／地區限制。請換一個影片（例如官方 MV 以外的上傳版本）。';
    default: return `YouTube 播放錯誤（代碼 ${code}）。`;
  }
}

/** Creates an official IFrame player inside `host`. Controls stay visible as required by YouTube's policies. */
function createYtPlayer(host: HTMLElement, videoId: string, opts: { start?: number; onReady?: (p: any) => void; onState?: (s: number) => void; onError?: (code: number) => void }): any {
  const el = document.createElement('div');
  host.replaceChildren(el);
  const YT = (window as any).YT;
  return new YT.Player(el, {
    videoId, width: '100%', height: '100%',
    playerVars: { playsinline: 1, rel: 0, start: Math.floor(opts.start || 0), enablejsapi: 1, origin: location.origin },
    events: {
      onReady: (e: any) => opts.onReady?.(e.target),
      onStateChange: (e: any) => opts.onState?.(e.data),
      onError: (e: any) => opts.onError?.(e.data),
    },
  });
}

/** Smooth, drift-corrected song clock on top of player.getCurrentTime() (which updates in coarse steps) */
function makeYtClock(player: any) {
  let anchorT = 0, anchorPerf = 0, playing = false, last = 0;
  return {
    get playing() { return playing; },
    setPlaying(v: boolean, perf: number) {
      const t = player.getCurrentTime ? player.getCurrentTime() : 0;
      anchorT = v ? t : this.now(perf); anchorPerf = perf; playing = v;
    },
    now(perf: number): number {
      if (!playing) return anchorT;
      const est = anchorT + (perf - anchorPerf) / 1000;
      const raw = player.getCurrentTime ? player.getCurrentTime() : est;
      if (raw !== last) {
        last = raw;
        const d = raw - est;
        if (Math.abs(d) > 0.09) { anchorT = raw; anchorPerf = perf; return raw; } // jump / resync
        anchorT += d * 0.08;                                                      // gentle slew
      }
      return anchorT + (perf - anchorPerf) / 1000;
    },
  };
}
