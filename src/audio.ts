// ===== Audio: playback, import pipeline, tap-tempo =====

let audioCtx: AudioContext | null = null;
function getCtx(): AudioContext {
  if (!audioCtx) audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  return audioCtx;
}

/** Returns the audio blob, downloading it from the cloud copy if this device has none */
async function getAudioBlob(s: Song, onStatus?: (t: string) => void): Promise<Blob> {
  const local = await Local.get<Blob>('blobs', 'audio:' + s.id);
  if (local) return local;
  if (!s.audioAsset) throw new Error('這台裝置沒有此歌曲的音訊檔，且雲端沒有副本（檔案過大或未上傳）。');
  onStatus?.('從雲端下載音樂中…');
  if (!Cloud.ready) throw new Error('需要先登入才能下載雲端上的音樂檔。');
  const blob = await Cloud.be!.fetchAudio(s.audioAsset, s.mime);
  await Local.put('blobs', blob, 'audio:' + s.id);
  s.audioLocal = true;
  await saveSong(s, false);
  return blob;
}

const Player = {
  el: new Audio(),
  songId: null as string | null,
  url: '',
  loading: false,
  listeners: new Set<() => void>(),
  init() {
    this.el.preload = 'auto';
    for (const ev of ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'error']) this.el.addEventListener(ev, () => this.emit());
    this.applyVolume();
  },
  emit() { this.listeners.forEach(f => f()); },
  applyVolume() { this.el.volume = clamp(State.settings.musicVol, 0, 1); },
  async play(s: Song) {
    if (this.songId === s.id && this.url) { await this.resume(); return; }
    this.stop();
    this.songId = s.id; this.loading = true; this.emit();
    try {
      const blob = await getAudioBlob(s, t => toast(t));
      if (this.songId !== s.id) return;
      this.url = URL.createObjectURL(blob);
      this.el.src = this.url;
      this.applyVolume();
      await this.el.play();
    } catch (e: any) {
      this.songId = null;
      toast(e && e.name === 'NotAllowedError' ? '瀏覽器阻擋自動播放，請再按一次播放' : (e.message || '播放失敗'), 'err');
    } finally { this.loading = false; this.emit(); }
  },
  async resume() { try { await this.el.play(); } catch (e: any) { toast('播放失敗：' + (e.message || e), 'err'); } },
  toggle() { if (this.el.paused) this.resume(); else this.el.pause(); },
  seek(t: number) { if (isFinite(this.el.duration)) this.el.currentTime = clamp(t, 0, this.el.duration); },
  stop() {
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = ''; this.songId = null; this.emit();
  },
};

interface ImportResult { song: Song; blob: Blob; }

/** Validates, decodes (proves the browser can really play it) and measures an audio file */
async function inspectAudio(file: File, onStage: (stage: string, p?: number) => void): Promise<{ duration: number; sampleRate: number; channels: number; mime: string; ext: string; decoded: AudioBuffer }> {
  const ext = extOf(file.name);
  const mime = (file.type && file.type.startsWith('audio/')) ? file.type : (AUDIO_TYPES[ext] || file.type);
  if (!AUDIO_TYPES[ext] && !/^audio\/(mpeg|mp3|wav|x-wav|wave|ogg|webm)$/.test(file.type)) throw new Error('不支援的格式：請使用 MP3、WAV、OGG 或 WebM。');
  if (file.size > LOCAL_AUDIO_MAX) throw new Error(`檔案太大（${fmtBytes(file.size)}），本機上限為 ${fmtBytes(LOCAL_AUDIO_MAX)}。`);
  if (file.size === 0) throw new Error('檔案是空的。');
  onStage('read', 0);
  const buf = await readFileWithProgress(file, p => onStage('read', p));
  onStage('decode');
  let decoded: AudioBuffer;
  try { decoded = await getCtx().decodeAudioData(buf.slice(0)); }
  catch { throw new Error('瀏覽器無法解碼這個音訊檔（檔案可能損毀，或此瀏覽器不支援該編碼）。'); }
  if (decoded.duration < 5) throw new Error('音樂長度少於 5 秒，無法作為遊戲歌曲。');
  return { duration: decoded.duration, sampleRate: decoded.sampleRate, channels: decoded.numberOfChannels, mime, ext, decoded };
}

async function importSong(file: File, title: string, artist: string, onStage: (stage: string, p?: number) => void): Promise<Song> {
  const info = await inspectAudio(file, onStage);
  onStage('save');
  const id = uid();
  const t = Date.now();
  const blob = new Blob([file], { type: info.mime });
  try { await Local.put('blobs', blob, 'audio:' + id); }
  catch (e: any) { console.warn('save audio failed', e); throw new Error(await storageErrorText(e, '音樂檔')); }
  const song: Song = {
    id, title: title.trim() || file.name.replace(/\.[^.]+$/, ''), artist: artist.trim(), source: 'upload',
    mime: info.mime, ext: info.ext, fileSize: file.size, duration: info.duration, sampleRate: info.sampleRate, channels: info.channels,
    bpm: null, offsetMs: 0, favorite: false, plays: 0, bestScore: 0,
    audioLocal: true, audioAsset: null,
    cloudAudio: !Cloud.ready ? 'none' : (file.size > Cloud.maxAudio ? 'too_large' : (Cloud.canUpload ? 'pending' : 'no_permission')),
    coverLocal: false, coverAsset: null, createdAt: t, updatedAt: t,
  };
  await saveSong(song);
  decodedCache.clear(); decodedCache.set(song.id + '|' + song.updatedAt, info.decoded);   // reused by analysis and LIVE
  return song;
}

/** Tap tempo: median of recent intervals, resets after a 2 s pause */
function makeTapTempo() {
  let taps: number[] = [];
  return {
    tap(): number | null {
      const now = performance.now();
      if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
      taps.push(now);
      if (taps.length > 12) taps.shift();
      if (taps.length < 4) return null;
      const iv = taps.slice(1).map((x, i) => x - taps[i]).sort((a, b) => a - b);
      const med = iv[Math.floor(iv.length / 2)];
      return Math.round(60000 / med * 10) / 10;
    },
    count() { return taps.length; },
    reset() { taps = []; },
  };
}
