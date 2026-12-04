// ===== Pages =====

const HUES = [['#ff8cc6', '#b9a3ff'], ['#8fd3ff', '#b9a3ff'], ['#ffd75e', '#ff8cc6'], ['#9ee7c9', '#8fd3ff'], ['#c5a8ff', '#ff9fd2']];
function hueFor(id: string) { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; }
function coverBox(s: Song, cls = '') {
  const [a, b] = hueFor(s.id);
  return `<span class="cover ${cls}" data-cover="${esc(s.id)}" style="--a:${a};--b:${b}">${icon(s.source === 'youtube' ? 'yt' : 'music')}</span>`;
}
async function hydrateCovers(root: ParentNode) {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-cover]'))) {
    const s = State.songs.get(el.dataset.cover!);
    if (!s) continue;
    const src = await coverSrc(s);
    if (src) { const img = new Image(); img.alt = ''; img.src = src; img.onerror = () => img.remove(); el.appendChild(img); el.classList.add('has-img'); }
  }
}

const view = () => document.getElementById('view')!;

function renderRoute(soft = false) {
  const r = currentRoute();
  if (r !== 'editor' && ED.d) { saveNow(); ED.d = null; ED.sel = null; }
  if (r !== 'editor') detachEditor();
  renderNavActive();
  document.body.dataset.page = r;
  const v = view();
  if (!soft) { v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter'); }
  const y = window.scrollY;
  if (r === 'home') pageHome();
  else if (r === 'music') pageMusic();
  else if (r === 'live') pageLive();
  else if (r === 'login') pageLogin();
  else if (r === 'gacha') pageGacha();
  else if (r === 'cards') pageCards();
  else if (r === 'profile') pageProfile();
  else if (r === 'prefs') pagePrefs();
  else if (r === 'editor') pageEditor();
  else if (r === 'team') pageTeam();
  else if (r === 'creator') pageCreator();
  else if (r === 'achievements') pageAchievements();
  else pageSoon(r);
  window.scrollTo(0, soft ? y : 0);
}

// ---------------- HOME ----------------
const STAGE_SVG = `<svg class="stage" viewBox="0 0 520 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="偶像舞台插圖">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7d6bd6"/><stop offset=".6" stop-color="#c58ee8"/><stop offset="1" stop-color="#ffb8da"/></linearGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe3f1"/><stop offset="1" stop-color="#ffc2e0"/></linearGradient>
    <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6c9"/><stop offset="1" stop-color="#fff6c9" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="520" height="300" fill="url(#sky)"/>
  <g fill="#fff" opacity=".85"><circle cx="40" cy="40" r="1.6"/><circle cx="120" cy="22" r="1.2"/><circle cx="210" cy="50" r="1.4"/><circle cx="330" cy="30" r="1.8"/><circle cx="430" cy="58" r="1.2"/><circle cx="490" cy="24" r="1.5"/><circle cx="80" cy="96" r="1"/><circle cx="460" cy="110" r="1.3"/></g>
  <g class="beams"><path d="M110 0 L60 250 L190 250 Z" fill="url(#beam)" opacity=".5"/><path d="M260 0 L195 250 L325 250 Z" fill="url(#beam)" opacity=".7"/><path d="M410 0 L330 250 L460 250 Z" fill="url(#beam)" opacity=".5"/></g>
  <path d="M0 0h70c-8 70-6 160 10 250H0z" fill="#ff7fb8"/><path d="M0 0h52c-6 70-4 160 8 250H0z" fill="#ff9fcb"/>
  <path d="M520 0h-70c8 70 6 160-10 250h80z" fill="#ff7fb8"/><path d="M520 0h-52c6 70 4 160-8 250h60z" fill="#ff9fcb"/>
  <path d="M0 0h520v26c-40 14-80 14-130 0-45 14-85 14-130 0-45 14-85 14-130 0-45 14-85 14-130 0z" fill="#ff6fae"/>
  <g fill="#ffd75e"><circle cx="65" cy="30" r="4"/><circle cx="195" cy="30" r="4"/><circle cx="325" cy="30" r="4"/><circle cx="455" cy="30" r="4"/></g>
  <ellipse cx="260" cy="250" rx="250" ry="34" fill="url(#floor)"/><ellipse cx="260" cy="246" rx="150" ry="16" fill="#fff" opacity=".6"/>
  <circle cx="260" cy="150" r="90" fill="url(#glow)"/>
  <g class="mic"><rect x="256" y="150" width="8" height="92" rx="4" fill="#7d6bd6"/><ellipse cx="260" cy="244" rx="26" ry="6" fill="#7d6bd6"/>
    <path d="M260 92l11 22 24 3.5-17.5 17 4 24L260 147l-21.5 11.5 4-24L225 117.5l24-3.5z" fill="#ffd75e" stroke="#fff" stroke-width="4" stroke-linejoin="round"/></g>
  <g class="notes" fill="#fff"><g class="n1"><circle cx="150" cy="150" r="7"/><rect x="155" y="118" width="3.5" height="33" rx="1.5"/><path d="M158 118c8 3 12 8 10 16-3-6-6-8-10-8z"/></g>
    <g class="n2"><circle cx="372" cy="128" r="6"/><circle cx="394" cy="122" r="6"/><rect x="376" y="98" width="3" height="31"/><rect x="398" y="92" width="3" height="31"/><path d="M376 98l25-6v6l-25 6z"/></g>
    <path class="n3" d="M112 92c0-5 7-7 9-1 2-6 9-4 9 1 0 6-9 11-9 11s-9-5-9-11z" fill="#ffd1e6"/><path class="n4" d="M400 180c0-5 7-7 9-1 2-6 9-4 9 1 0 6-9 11-9 11s-9-5-9-11z" fill="#ffd1e6"/></g>
</svg>`;

function pageHome() {
  const songs = State.visibleSongs();
  const total = songs.reduce((a, s) => a + s.duration, 0);
  const plays = playStats().plays;
  const recent = [...songs].sort((a, b) => b.createdAt - a.createdAt).slice(0, 4);
  const phases = [
    [1, '基礎架構・音樂匯入・本機/雲端存檔', 'done'], [2, '9 鍵音遊核心・判定・結算', 'done'], [3, 'YouTube 歌曲（獨立部署版）', 'done'],
    [4, '自動音訊分析與四難度譜面', 'done'], [5, '角色・抽卡・卡片收藏', 'done'], [6, '卡片編輯器', 'done'], [7, '自創角色・隊伍・技能・養成', 'done'], [8, 'Supabase 帳號與雲端（帳號、資料庫、同步已提前完成）', 'done'], [9, '成就・成績紀錄・效能・完善', 'done'], [10, '隊伍編成規則・LIVE 隊伍頭像・背景圖系統', 'done'],
  ];
  view().innerHTML = `
  <section class="hero">
    <div class="hero-art${bgUrl('home_keyvisual') ? ' kv-art' : ''}">${bgUrl('home_keyvisual') ? `<img class="kv" src="${bgUrl('home_keyvisual')}" alt="MY IDOL RHYTHM 主視覺">` : STAGE_SVG}</div>
    <div class="hero-c">
      <p class="kicker">${icon('star')} 今日的舞台</p>
      <h1>${songs.length ? '舞台準備完成' : '先匯入第一首歌吧'}</h1>
      <p>${songs.length ? `收錄 ${songs.length} 首歌曲，共 ${fmtTime(total)}。選一首歌，站上 9 鍵舞台吧。` : '上傳 MP3／WAV／OGG／WebM，歌曲會保存在這台裝置，並同步到你的個人雲端存檔。'}</p>
      <div class="row">
        ${songs.length ? `<a class="btn primary big" href="#live">${icon('live')}LIVE START</a><a class="btn ghost big" href="#music">${icon('music')}歌曲庫</a>`
          : `<a class="btn primary big" href="#music">${icon('upload')}匯入音樂</a><a class="btn ghost big" href="#profile">${icon('profile')}玩家資料</a>`}
      </div>
    </div>
  </section>
  <section class="stats3">
    <div class="stat"><span class="st-i pink">${icon('music')}</span><b>${songs.length}</b><small>收錄歌曲</small></div>
    <div class="stat"><span class="st-i sky">${icon('live')}</span><b>${plays}</b><small>遊玩次數</small></div>
    <div class="stat"><span class="st-i lav">${icon('trophy')}</span><b>Lv.${progress().level}</b><small>製作人等級</small></div>
  </section>
  <div class="grid2">
    <section class="panel">
      <header class="panel-h"><h2>最近匯入</h2><a href="#music" class="link">全部</a></header>
      ${recent.length ? `<ul class="mini-list">${recent.map(s => `<li><button class="row-btn" data-open="${esc(s.id)}">${coverBox(s, 'sm')}<span><b>${esc(s.title)}</b><small>${fmtTime(s.duration)}${s.bpm ? ` · ${s.bpm} BPM` : ''}</small></span>${icon('play', 'go')}</button></li>`).join('')}</ul>`
      : `<div class="empty">${icon('music')}<p>還沒有歌曲</p><a class="btn primary" href="#music">${icon('upload')}匯入音樂</a></div>`}
    </section>
    <section class="panel news">
      <header class="panel-h"><h2>開發公告</h2><span class="tag">ROADMAP</span></header>
      <ol class="phases">${phases.map(([n, t, s]) => `<li class="${s}"><span class="ph">P${n}</span><span>${t}</span>${s === 'done' ? `<em>已開放</em>` : s === 'next' ? `<em class="nx">下一步</em>` : ''}</li>`).join('')}</ol>
    </section>
  </div>`;
  view().querySelectorAll<HTMLElement>('[data-open]').forEach(b => b.addEventListener('click', () => { const s = State.songs.get(b.dataset.open!); if (!s) return; if (s.source === 'youtube') openSongDetail(s.id); else Player.play(s); }));
  hydrateCovers(view());
}

// ---------------- MUSIC ----------------
const musicUI = { filter: 'all' as 'all' | 'upload' | 'youtube', q: '', fav: false, sort: 'new' as 'new' | 'title' | 'plays' };

function pageMusic() {
  view().innerHTML = `
  <header class="page-h"><div><p class="kicker">${icon('music')} MUSIC LIBRARY</p><h1>歌曲管理</h1></div>
    <div class="row"><button class="btn ghost" data-yt>${icon('yt')}<span>YouTube</span></button><button class="btn primary" data-up>${icon('upload')}<span>匯入音樂</span></button></div></header>
  <div class="toolbar">
    <div class="seg" role="tablist">
      ${(['all', 'upload', 'youtube'] as const).map(f => `<button role="tab" data-f="${f}" class="${musicUI.filter === f ? 'on' : ''}">${f === 'all' ? 'ALL' : f === 'upload' ? 'UPLOADED' : 'YOUTUBE'}</button>`).join('')}
    </div>
    <label class="search">${icon('search')}<input type="search" placeholder="搜尋歌曲或歌手" value="${esc(musicUI.q)}" aria-label="搜尋歌曲"></label>
    <button class="chip ${musicUI.fav ? 'on' : ''}" data-fav aria-pressed="${musicUI.fav}">${icon('heart')}收藏</button>
    <select class="sel" data-sort aria-label="排序">
      <option value="new" ${musicUI.sort === 'new' ? 'selected' : ''}>最新匯入</option>
      <option value="title" ${musicUI.sort === 'title' ? 'selected' : ''}>歌名</option>
      <option value="plays" ${musicUI.sort === 'plays' ? 'selected' : ''}>遊玩次數</option></select>
  </div>
  <div id="songlist"></div>`;
  const v = view();
  v.querySelector('[data-up]')!.addEventListener('click', openUpload);
  v.querySelector('[data-yt]')!.addEventListener('click', openYtImport);
  v.querySelectorAll<HTMLElement>('[data-f]').forEach(b => b.addEventListener('click', () => { musicUI.filter = b.dataset.f as any; pageMusic(); }));
  const q = v.querySelector('input[type=search]') as HTMLInputElement;
  q.addEventListener('input', () => { musicUI.q = q.value; renderSongList(); });
  v.querySelector('[data-fav]')!.addEventListener('click', () => { musicUI.fav = !musicUI.fav; pageMusic(); });
  const sel = v.querySelector('[data-sort]') as HTMLSelectElement;
  sel.addEventListener('change', () => { musicUI.sort = sel.value as any; renderSongList(); });
  renderSongList();
}

function renderSongList() {
  const box = document.getElementById('songlist');
  if (!box) return;
  const ytNotice = musicUI.filter === 'youtube' && isArtifact()
    ? `<div class="notice">${icon('yt')}<div><b>在獨立部署版遊玩 YouTube 歌曲</b><p>${esc(YTApi.reason())}</p></div></div>` : '';
  const q = musicUI.q.trim().toLowerCase();
  let list = State.visibleSongs().filter(s => (musicUI.filter === 'all' || s.source === musicUI.filter) && (!musicUI.fav || s.favorite)
    && (!q || s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q)));
  list.sort((a, b) => musicUI.sort === 'title' ? a.title.localeCompare(b.title, 'zh-Hant') : musicUI.sort === 'plays' ? songPlays(b.id) - songPlays(a.id) : b.createdAt - a.createdAt);
  if (!list.length && musicUI.filter === 'youtube') {
    box.innerHTML = ytNotice + `<div class="empty big">${icon('yt')}<p>還沒有 YouTube 歌曲。貼上影片網址即可加入歌單（只保存影片 ID 與譜面設定，不下載音訊）。</p><button class="btn primary" data-yt2>${icon('yt')}加入 YouTube 歌曲</button></div>`;
    box.querySelector('[data-yt2]')!.addEventListener('click', openYtImport);
    return;
  }
  if (!list.length) {
    const none = !State.visibleSongs().length;
    box.innerHTML = `<div class="empty big">${icon('music')}<p>${none ? '歌曲庫是空的，匯入一首自己有權使用的音樂開始吧。' : '沒有符合條件的歌曲'}</p>${none ? `<button class="btn primary" data-up2>${icon('upload')}匯入音樂</button>` : ''}</div>`;
    box.querySelector('[data-up2]')?.addEventListener('click', openUpload);
    return;
  }
  box.innerHTML = ytNotice + `<ul class="songs">${list.map(s => {
    const playing = Player.songId === s.id && !Player.el.paused;
    return `<li class="song ${playing ? 'playing' : ''}">
      <button class="song-play" data-play="${esc(s.id)}" aria-label="試聽 ${esc(s.title)}">${coverBox(s)}<span class="pp">${icon(playing ? 'pause' : 'play')}</span></button>
      <button class="song-m" data-edit="${esc(s.id)}"><b>${esc(s.title)}</b><small>${esc(s.artist || '未填寫歌手')}</small>
        <span class="meta"><i>${fmtTime(s.duration)}</i><i>${s.bpm ? s.bpm + ' BPM' : 'BPM 未設定'}</i><i class="src ${s.source === 'youtube' ? 'yt' : ''}">${s.source === 'upload' ? 'UPLOADED' : 'YOUTUBE'}</i>${cloudBadge(s)}</span></button>
      <button class="icon-btn fav ${s.favorite ? 'on' : ''}" data-fav="${esc(s.id)}" aria-label="收藏" aria-pressed="${s.favorite}">${icon('heart')}</button>
    </li>`;
  }).join('')}</ul>`;
  box.querySelectorAll<HTMLElement>('[data-play]').forEach(b => b.addEventListener('click', () => {
    const s = State.songs.get(b.dataset.play!)!;
    if (s.source === 'youtube') { openSongDetail(s.id); return; }
    if (Player.songId === s.id) Player.toggle(); else Player.play(s);
  }));
  box.querySelectorAll<HTMLElement>('[data-edit]').forEach(b => b.addEventListener('click', () => openSongDetail(b.dataset.edit!)));
  box.querySelectorAll<HTMLElement>('[data-fav]').forEach(b => b.addEventListener('click', async () => {
    const s = State.songs.get(b.dataset.fav!)!; s.favorite = !s.favorite; await saveSong(s); renderSongList();
  }));
  hydrateCovers(box);
}
function cloudBadge(s: Song): string {
  if (s.source === 'youtube') return `<i class="cb ${Cloud.ready ? 'ok' : 'local'}">${icon(Cloud.ready ? 'cloud' : 'device')}${Cloud.ready ? '雲端' : '本機'}</i>`;
  if (!Cloud.ready) return `<i class="cb local">${icon('device')}本機</i>`;
  if (s.audioAsset) return `<i class="cb ok">${icon('cloud')}雲端</i>`;
  if (s.cloudAudio === 'too_large') return `<i class="cb warn">${icon('device')}僅本機・檔案過大</i>`;
  if (s.cloudAudio === 'no_permission') return `<i class="cb warn">${icon('device')}僅本機</i>`;
  if (!s.audioLocal) return `<i class="cb warn">${icon('alert')}缺少音訊</i>`;
  return `<i class="cb">${icon('cloud')}上傳中</i>`;
}

// ---- upload sheet ----
function openUpload() {
  const body = `
    <label class="drop" tabindex="0">
      <input type="file" accept=".mp3,.wav,.ogg,.oga,.webm,audio/mpeg,audio/wav,audio/ogg,audio/webm" hidden>
      ${icon('upload')}<b>選擇或拖放音樂檔</b><small>MP3・WAV・OGG・WebM，本機上限 ${fmtBytes(LOCAL_AUDIO_MAX)}</small>
    </label>
    <div class="finfo" hidden></div>
    <div class="form" hidden>
      <label class="fld"><span>歌曲名稱</span><input data-title maxlength="80"></label>
      <label class="fld"><span>歌手／作者（選填）</span><input data-artist maxlength="60"></label>
      <label class="check"><input type="checkbox" data-rights><span>我確認擁有這首音樂的使用權（自己創作、已購買授權，或授權允許此用途）。</span></label>
      <div class="stages" hidden></div>
      <div class="err" hidden></div>
      <button class="btn primary block big" data-go disabled>${icon('upload')}開始匯入</button>
    </div>`;
  openSheet('匯入音樂', body, (root, close) => {
    const input = root.querySelector('input[type=file]') as HTMLInputElement;
    const drop = root.querySelector('.drop') as HTMLElement;
    const finfo = root.querySelector('.finfo') as HTMLElement;
    const form = root.querySelector('.form') as HTMLElement;
    const title = root.querySelector('[data-title]') as HTMLInputElement;
    const artist = root.querySelector('[data-artist]') as HTMLInputElement;
    const rights = root.querySelector('[data-rights]') as HTMLInputElement;
    const goBtn = root.querySelector('[data-go]') as HTMLButtonElement;
    const stages = root.querySelector('.stages') as HTMLElement;
    const err = root.querySelector('.err') as HTMLElement;
    let file: File | null = null;
    const update = () => { goBtn.disabled = !file || !rights.checked; };

    const pick = async (f: File | undefined) => {
      if (!f) return;
      file = f;
      err.hidden = true;
      const ext = extOf(f.name);
      const mime = AUDIO_TYPES[ext] || f.type || '未知';
      const can = Player.el.canPlayType(mime);
      const est = await (navigator.storage as any)?.estimate?.().catch(() => null);
      const free = est && est.quota ? est.quota - est.usage : null;
      const cloudLine = !Cloud.ready ? '未啟用（僅保存在本機）'
        : !Cloud.canUpload ? '你在此 Artifact 沒有上傳檔案的權限，音訊只保存在本機'
        : f.size > Cloud.maxAudio ? `超過雲端單檔上限 ${fmtBytes(Cloud.maxAudio)}，音訊只保存在本機（歌曲資訊仍會同步）`
        : Cloud.be!.kind === 'claude' ? `約 ${fmtBytes(Math.ceil(f.size * 4 / 3))}（以文字容器保存）` : `${fmtBytes(f.size)}（私人雲端空間）`;
      finfo.hidden = false;
      finfo.innerHTML = `<div class="file-row">${icon('music')}<b></b></div>
        <ul class="kv"><li><span>檔案大小</span><b>${fmtBytes(f.size)}</b></li>
        <li><span>格式</span><b>${esc(ext.toUpperCase() || '?')} · ${esc(mime)}</b></li>
        <li><span>瀏覽器支援</span><b class="${can ? 'okc' : 'bad'}">${can === 'probably' ? '支援' : can === 'maybe' ? '可能支援（匯入時會實際解碼確認）' : '此瀏覽器可能無法播放'}</b></li>
        <li><span>本機佔用</span><b>${fmtBytes(f.size)}${free != null ? `（可用約 ${fmtBytes(free)}）` : ''}</b></li>
        <li><span>雲端佔用</span><b>${esc(cloudLine)}</b></li></ul>`;
      (finfo.querySelector('.file-row b') as HTMLElement).textContent = f.name;
      form.hidden = false;
      title.value = f.name.replace(/\.[^.]+$/, '').slice(0, 80);
      update();
    };
    input.addEventListener('change', () => pick(input.files?.[0]));
    drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); pick(e.dataTransfer?.files?.[0]); });
    rights.addEventListener('change', update);

    goBtn.addEventListener('click', async () => {
      if (!file) return;
      goBtn.disabled = true; err.hidden = true; stages.hidden = false;
      const steps: Record<string, string> = { read: '讀取檔案', decode: '解碼並驗證音訊', save: '保存到本機', analyze: '分析節拍與段落', chart: '產生四種難度譜面', cloud: '上傳到個人雲端' };
      const drawStage = (cur: string, p?: number) => {
        const order = Object.keys(steps).filter(k => k !== 'cloud' || Cloud.ready);
        const ci = order.indexOf(cur);
        stages.innerHTML = order.map((k, i) => `<div class="stg ${i < ci ? 'done' : i === ci ? 'cur' : ''}">
          <span class="dot">${i < ci ? icon('check') : ''}</span><span>${steps[k]}</span>
          ${i === ci ? (p != null ? `<span class="pbar"><span style="width:${Math.round(p * 100)}%"></span></span>` : `<span class="pbar ind"><span></span></span>`) : ''}</div>`).join('');
      };
      try {
        const song = await importSong(file, title.value, artist.value, drawStage);
        let anaNote = '';
        try {
          drawStage('analyze', 0);
          await autoAnalyzeAndChart(song, (p, label) => drawStage(p >= 1 ? 'chart' : 'analyze', p >= 1 ? undefined : p));
        } catch (ae: any) { anaNote = '自動分析失敗：' + (ae.message || ae) + '。可稍後在「分析與譜面」重試，或手動設定 BPM。'; }
        if (anaNote) toast(anaNote, 'err');
        if (Cloud.ready && song.cloudAudio === 'pending') {
          drawStage('cloud');
          stages.insertAdjacentHTML('beforeend', '<p class="hint">雲端平台不回報位元組進度，完成後會自動標示「雲端」。可以先關閉此視窗。</p>');
        }
        toast(`已匯入「${song.title}」`, 'ok');
        if (!Cloud.ready || song.cloudAudio !== 'pending') close();
        else setTimeout(close, 1400);
        if (currentRoute() === 'music') renderSongList(); else go('music');
      } catch (e: any) {
        err.hidden = false; err.textContent = '匯入失敗：' + (e.message || e);
        stages.hidden = true; goBtn.disabled = false;
      }
    });
  });
}

// ---- song detail / edit sheet ----
function openSongDetail(id: string) {
  const s = State.songs.get(id);
  if (!s) return;
  const tap = makeTapTempo();
  const isYtSong = s.source === 'youtube';
  let ytp: any = null;
  const body = `
    ${isYtSong ? `<div class="yt-frame" data-ytf><div class="yt-ph">${icon('yt')}<span>${isArtifact() ? esc(YTApi.reason()) : '載入 YouTube 播放器…'}</span></div></div>` : ''}
    <div class="detail">
      <div class="det-cover">${coverBox(s, 'lg')}
        <label class="btn ghost sm">${icon('image')}更換封面<input type="file" accept="image/png,image/jpeg,image/webp" hidden data-cover-in></label></div>
      <div class="det-f">
        <label class="fld"><span>歌曲名稱</span><input data-k="title" maxlength="80"></label>
        <label class="fld"><span>歌手／作者</span><input data-k="artist" maxlength="60"></label>
        <div class="two">
          <label class="fld"><span>BPM</span><input data-k="bpm" type="number" min="40" max="300" step="0.1" inputmode="decimal" placeholder="未設定"></label>
          <label class="fld"><span>Offset（毫秒）</span><input data-k="offsetMs" type="number" min="-1000" max="${isYtSong ? 600000 : 1000}" step="1" inputmode="numeric"></label>
        </div>
        ${isYtSong ? `<label class="fld"><span>開始時間（秒）</span><span class="inl"><input data-k="ytStart" type="number" min="0" step="0.1" inputmode="decimal"><button class="btn ghost sm" data-now>使用目前位置</button></span></label>
        <button class="btn ghost sm" data-beat>把目前位置設為第一拍（Offset）</button>` : ''}
        <button class="tapbtn" data-tap><b>TAP</b><small>跟著音樂節拍點擊，自動計算 BPM</small></button>
      </div>
    </div>
    <ul class="kv">
      <li><span>長度</span><b>${fmtTime(s.duration)}</b></li>
      ${isYtSong ? `<li><span>來源</span><b>YouTube · <a class="link" href="https://www.youtube.com/watch?v=${esc(s.ytId)}" target="_blank" rel="noopener">${esc(s.ytId)}</a></b></li>
      <li><span>匯入日期</span><b>${fmtDate(s.createdAt)}</b></li>
      <li><span>儲存內容</span><b>只保存影片 ID 與設定，不保存音訊</b></li>` : `
      <li><span>格式</span><b>${esc(s.ext.toUpperCase())} · ${s.sampleRate ? (s.sampleRate / 1000).toFixed(1) + ' kHz' : ''} · ${s.channels === 1 ? '單聲道' : '立體聲'}</b></li>
      <li><span>檔案大小</span><b>${fmtBytes(s.fileSize)}</b></li>
      <li><span>來源</span><b>本機上傳</b></li>
      <li><span>匯入日期</span><b>${fmtDate(s.createdAt)}</b></li>
      <li><span>儲存位置</span><b>${s.audioLocal ? '此裝置' : ''}${s.audioLocal && s.audioAsset ? ' + ' : ''}${s.audioAsset ? '個人雲端' : ''}${!s.audioLocal && !s.audioAsset ? '無音訊副本' : ''}</b></li>`}
      <li><span>遊玩次數</span><b>${songPlays(s.id)} 次</b></li>
      <li><span>最高分</span><b>${DIFFS.map(d => { const b = bestFor(s.id, d); return b ? `${DIFF_LABEL[d]} ${b.score.toLocaleString()}` : ''; }).filter(Boolean).join('・') || '—'}</b></li>
      <li><span>譜面</span><b>${(() => { const g = getChart(s, 'normal'); return !g ? '尚無（可分析音樂或設定 BPM）' : g.saved ? (g.chart.origin === 'audio' ? '自動分析譜面（已保存）' : '已保存譜面') : 'BPM 節拍譜'; })()}</b></li>
    </ul>
    <div class="row wrap">
      <button class="btn primary" data-pv>${icon('play')}試聽</button>
      <button class="btn ghost" data-cm>${icon('editor')}分析與譜面</button>
      <button class="btn ghost ${s.favorite ? 'on' : ''}" data-fv>${icon('heart')}${s.favorite ? '已收藏' : '收藏'}</button>
      <span class="grow"></span>
      <button class="btn danger" data-del>${icon('trash')}刪除</button>
    </div>
    <div class="row end save-row"><span class="hint" data-st></span><button class="btn primary" data-save>${icon('check')}儲存變更</button></div>`;
  openSheet('歌曲資訊', body, (root, close) => {
    const val = (k: string) => (root.querySelector(`[data-k="${k}"]`) as HTMLInputElement);
    val('title').value = s.title; val('artist').value = s.artist;
    val('bpm').value = s.bpm ? String(s.bpm) : ''; val('offsetMs').value = String(s.offsetMs);
    const st = root.querySelector('[data-st]') as HTMLElement;
    if (isYtSong) {
      val('ytStart').value = String(s.ytStart || 0);
      if (!isArtifact()) YTApi.load().then(ok => {
        const f = root.querySelector('[data-ytf]') as HTMLElement;
        if (!ok || !f.isConnected) { if (f.isConnected) (f.querySelector('span') as HTMLElement).textContent = YTApi.reason(); return; }
        ytp = createYtPlayer(f, s.ytId!, { start: s.ytStart || 0, onError: c => { st.textContent = ytErrorText(c); } });
      });
      const cur = () => { try { return ytp ? ytp.getCurrentTime() : null; } catch { return null; } };
      root.querySelector('[data-now]')!.addEventListener('click', () => { const t = cur(); if (t == null) { st.textContent = '請先播放影片'; return; } val('ytStart').value = t.toFixed(1); });
      root.querySelector('[data-beat]')!.addEventListener('click', () => { const t = cur(); if (t == null) { st.textContent = '請先播放影片'; return; } val('offsetMs').value = String(Math.round(t * 1000)); st.textContent = '已把目前位置設為第一拍，可再微調'; });
    }
    root.querySelector('[data-tap]')!.addEventListener('click', () => {
      if (!isYtSong && (Player.songId !== s.id || Player.el.paused)) st.textContent = '提示：先按「試聽」播放音樂再點 TAP 更準確';
      const b = tap.tap();
      const t = root.querySelector('[data-tap] b') as HTMLElement;
      if (b) { val('bpm').value = String(b); t.textContent = b + ' BPM'; } else t.textContent = `TAP ${tap.count()}/4`;
    });
    root.querySelector('[data-cm]')!.addEventListener('click', () => { close(); openChartManager(s.id); });
    root.querySelector('[data-pv]')!.addEventListener('click', () => { if (!isYtSong) { Player.play(s); return; } try { ytp ? ytp.playVideo() : st.textContent = YTApi.reason(); } catch { } });
    root.querySelector('[data-fv]')!.addEventListener('click', async e => {
      s.favorite = !s.favorite; await saveSong(s);
      const b = e.currentTarget as HTMLElement; b.classList.toggle('on', s.favorite); b.innerHTML = icon('heart') + (s.favorite ? '已收藏' : '收藏');
      renderSongList();
    });
    root.querySelector('[data-cover-in]')!.addEventListener('change', async e => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      if (!IMAGE_TYPES.includes(f.type)) { toast('封面只支援 PNG、JPG、WebP', 'err'); return; }
      if (f.size > 15 * 1024 * 1024) { toast('圖片太大（上限 15 MB）', 'err'); return; }
      try {
        const jpg = await squareImage(f, 512);
        await Local.put('blobs', jpg, 'cover:' + s.id);
        dropBlobUrl('cover:' + s.id);
        if (s.coverAsset && Cloud.canUpload) { try { await Cloud.be!.remove(s.coverAsset); } catch { } }
        s.coverLocal = true; s.coverAsset = null;
        await saveSong(s);
        const box = root.querySelector('.det-cover .cover') as HTMLElement;
        box.querySelector('img')?.remove(); await hydrateCovers(root);
        renderSongList(); toast('封面已更新', 'ok');
      } catch (er: any) { toast('封面處理失敗：' + (er.message || er), 'err'); }
    });
    root.querySelector('[data-save]')!.addEventListener('click', async () => {
      const bpmRaw = val('bpm').value.trim();
      const bpm = bpmRaw ? Number(bpmRaw) : null;
      if (bpm != null && (!isFinite(bpm) || bpm < 40 || bpm > 300)) { st.textContent = 'BPM 需介於 40–300'; return; }
      const off = Math.round(Number(val('offsetMs').value || 0));
      const maxOff = isYtSong ? 600000 : 1000;
      if (!isFinite(off) || off < -1000 || off > maxOff) { st.textContent = `Offset 需介於 -1000～${maxOff} 毫秒`; return; }
      if (isYtSong) {
        const ys = Number(val('ytStart').value || 0);
        if (!isFinite(ys) || ys < 0 || ys > s.duration - 10) { st.textContent = '開始時間不合理（需距離影片結尾 10 秒以上）'; return; }
        s.ytStart = Math.round(ys * 10) / 10;
      }
      const t = val('title').value.trim();
      if (!t) { st.textContent = '歌曲名稱不能空白'; return; }
      Object.assign(s, { title: t, artist: val('artist').value.trim(), bpm: bpm == null ? null : Math.round(bpm * 10) / 10, offsetMs: off });
      await saveSong(s); renderSongList(); toast('已儲存歌曲資訊', 'ok'); close();
    });
    root.querySelector('[data-del]')!.addEventListener('click', async () => {
      const ok = await confirmDialog('刪除歌曲？', `「${s.title}」的音樂檔、封面與紀錄會從這台裝置${Cloud.ready ? '與個人雲端' : ''}永久刪除。`, '永久刪除');
      if (!ok) return;
      await deleteSong(s.id); close(); renderSongList(); toast('已刪除歌曲', 'ok');
    });
    hydrateCovers(root);
  });
}

// ---------------- PROFILE ----------------
async function pageProfile() {
  const p = State.profile;
  const songs = State.visibleSongs();
  const pr = progress(), ps = playStats();
  view().innerHTML = `
  <header class="page-h"><div><p class="kicker">${icon('profile')} PROFILE</p><h1>玩家資料</h1></div></header>
  <section class="panel prof">
    <div class="prof-top">
      <label class="avatar xl edit" title="更換頭像"><span class="av-in">${icon('profile')}</span><span class="av-cam">${icon('image')}</span>
        <input type="file" accept="image/png,image/jpeg,image/webp" hidden data-av></label>
      <div class="prof-m">
        <label class="fld"><span>玩家名稱</span><span class="inl"><input data-name maxlength="16"><button class="btn primary sm" data-sn>儲存</button></span></label>
        <div class="lvbig"><b>Lv.${pr.level}</b><span class="bar"><span style="width:${clamp(pr.exp / pr.need * 100, 0, 100)}%"></span></span><small>EXP ${pr.exp} / ${pr.need}</small></div>
      </div>
    </div>
    <div class="stats-grid">
      ${[['遊玩次數', ps.plays], ['總分數', ps.scoreSum.toLocaleString()], ['Full Combo', ps.fc], ['Perfect FC', ps.pfc], ['已遊玩歌曲', ps.songsPlayed], ['收錄歌曲', songs.length], ['收藏卡片', Auth.inventory.length], ['自創角色', Customs.list.length]]
      .map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}
    </div>
  </section>
  ${profileExtrasHtml()}
  <section class="panel">
    <header class="panel-h"><h2>帳號與存檔</h2></header>
    ${Auth.configured() ? (Auth.pending ? authWaitHtml() : Auth.signedIn ? `<ul class="kv">
      <li><span>帳號</span><b class="acct-email"></b></li>
      <li><span>電子郵件驗證</span><b>${Auth.user.email_confirmed_at ? '已驗證' : '未驗證'}</b></li>
      <li><span>星晶</span><b>${Auth.profile ? Auth.profile.gems : '—'}</b></li>
      <li><span>免費招募</span><b>${Auth.profile ? Auth.profile.free_pulls : '—'} 次</b></li>
      <li><span>持有卡片</span><b>${Auth.inventory.length} 張</b></li>
      <li><span>同步狀態</span><b>${SYNC_LABEL[State.sync]}</b></li>
    </ul>
    <div class="row"><button class="btn ghost" data-pw>變更密碼</button><button class="btn danger" data-logout>登出</button></div>
    <p class="hint">登出時會清除這台裝置上的遊戲資料（雲端帳號的資料不受影響），適合在共用裝置上使用。</p>`
    : `<p class="lead">目前以訪客身分遊玩，資料只保存在這台裝置。登入後可以跨裝置同步、抽卡收集偶像，訪客資料會自動合併到帳號。</p>
    <div class="row"><a class="btn primary" href="#login">${icon('profile')}登入／註冊</a></div>${Auth.status === 'error' ? `<div class="err">${esc(Auth.error)}</div>` : ''}`)
    : `<ul class="kv">
      <li><span>帳號</span><b>${State.account ? 'claude.ai 帳號（已登入）' : '訪客（僅本機存檔）'}</b></li>
      <li><span>玩家 ID</span><b class="mono">${esc(State.account ? State.account.id.slice(0, 12) : 'LOCAL')}</b></li>
      <li><span>同步狀態</span><b>${SYNC_LABEL[State.sync]}</b></li>
      <li><span>建立日期</span><b>${fmtDate(p.createdAt)}</b></li>
    </ul>
    <p class="hint">${isArtifact() ? 'Artifact 版使用 claude.ai 登入身分做為帳號；抽卡與卡片收藏請在獨立部署版（Vercel）登入使用。' : '帳號系統尚未設定（需要在 Vercel 設定 Supabase，見 README）。'}</p>`}
  </section>`;
  bindProfileExtras(view());
  const ae = view().querySelector('.acct-email'); if (ae) ae.textContent = Auth.user.email || '';
  view().querySelector('[data-pw]')?.addEventListener('click', openNewPasswordSheet);
  view().querySelector('[data-logout]')?.addEventListener('click', async () => {
    const pending = Sync.outbox.length;
    if (!await confirmDialog('登出？', (pending ? `還有 ${pending} 筆資料尚未同步到雲端，登出後會遺失。` : '') + '登出會清除這台裝置上的遊戲資料，雲端帳號的資料會保留。', '登出')) return;
    await Auth.signOut();
  });
  const v = view();
  (v.querySelector('[data-name]') as HTMLInputElement).value = p.name;
  const av = await avatarSrc();
  if (av) { const img = new Image(); img.alt = ''; img.src = av; img.onerror = () => img.replaceWith(document.createRange().createContextualFragment(icon('profile'))); v.querySelector('.av-in')!.replaceChildren(img); }
  v.querySelector('[data-sn]')!.addEventListener('click', async () => {
    const n = (v.querySelector('[data-name]') as HTMLInputElement).value.trim();
    if (!n) { toast('名稱不能空白', 'err'); return; }
    await saveProfile({ name: n.slice(0, 16) }); toast('已更新玩家名稱', 'ok');
  });
  v.querySelector('[data-av]')!.addEventListener('change', async e => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (!IMAGE_TYPES.includes(f.type)) { toast('頭像只支援 PNG、JPG、WebP', 'err'); return; }
    try {
      const jpg = await squareImage(f, 256);
      await Local.put('blobs', jpg, 'avatar'); dropBlobUrl('avatar');
      if (p.avatarAsset && Cloud.canUpload) { try { await Cloud.be!.remove(p.avatarAsset); } catch { } }
      await saveProfile({ avatarLocal: true, avatarAsset: null });
      toast('頭像已更新', 'ok'); pageProfile();
    } catch (er: any) { toast('頭像處理失敗：' + (er.message || er), 'err'); }
  });
}

// ---------------- SETTINGS ----------------
async function pagePrefs() {
  const s = State.settings;
  const rng = (k: keyof Settings, label: string, min: number, max: number, step: number, fmt: (v: number) => string) =>
    `<label class="rng"><span>${label}</span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"><output>${fmt(s[k] as number)}</output></label>`;
  view().innerHTML = `
  <header class="page-h"><div><p class="kicker">${icon('gear')} SETTINGS</p><h1>設定</h1></div></header>
  <div class="grid2">
  <section class="panel">
    <header class="panel-h"><h2>LIVE 設定</h2></header>
    <div class="fld"><span>音符速度</span><div class="seg wide">${[1, 1.5, 2, 2.5, 3].map(x => `<button data-speed="${x}" class="${s.noteSpeed === x ? 'on' : ''}">${x.toFixed(1)}x</button>`).join('')}</div></div>
    ${rng('judgeOffset', '判定偏移', -200, 200, 1, v => (v > 0 ? '+' : '') + v + ' ms')}
    <div class="row cal-row"><button class="btn ghost sm" data-cal>${icon('music')}節拍校準（自動測量判定偏移）</button></div>
    <div class="fld"><span>打擊音效</span><div class="seg wide">${[['tap', '按下時'], ['guide', '跟著譜面'], ['off', '關閉']].map(([k, l]) => `<button data-hs="${k}" class="${(s.hitSound || 'tap') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <small class="hint">「按下時」：點擊的瞬間發聲，會受裝置音訊延遲影響（藍牙耳機特別明顯）。「跟著譜面」：每個音符準時發出節拍聲，和音樂完全同步，可用來確認譜面有沒有對到拍子（YouTube 歌曲不支援）。</small></div>
    <div class="fld"><span>LIVE 背景</span><div class="seg wide">${[['stage', '舞台背景'], ['cover', '歌曲封面']].map(([k, l]) => `<button data-lbg="${k}" class="${(s.liveBg || 'stage') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <small class="hint">舞台背景會依歌曲屬性（Smile／Pure／Cool）切換；還沒有舞台圖時會自動使用歌曲封面。</small></div>
    ${rng('bgDim', '背景亮度', 0, 1, 0.05, v => Math.round((1 - v) * 100) + '%')}
    ${rng('keySize', '按鍵大小', 0.8, 1.3, 0.05, v => Math.round(v * 100) + '%')}
    <div class="fld"><span>音符樣式</span><div class="seg wide">${[['candy', '糖果'], ['star', '星星'], ['simple', '簡約']].map(([k, l]) => `<button data-style="${k}" class="${s.noteStyle === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="fld"><span>鍵盤配置</span><div class="seg wide">${[['row', 'A S D F G H J K L'], ['osu', 'ASDF 空白 JKL;']].map(([k, l]) => `<button data-kl="${k}" class="${s.keyLayout === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <label class="sw"><span>判定特效</span><input type="checkbox" data-b="judgeFx" ${s.judgeFx ? 'checked' : ''}><i></i></label>
    <label class="sw"><span>技能演出（角色立繪）</span><input type="checkbox" data-b="skillArt" ${s.skillArt !== false ? 'checked' : ''}><i></i></label>
    <label class="sw"><span>觸控震動${'vibrate' in navigator ? '' : '（此裝置不支援）'}</span><input type="checkbox" data-b="vibrate" ${s.vibrate ? 'checked' : ''} ${'vibrate' in navigator ? '' : 'disabled'}><i></i></label>
  </section>
  <section class="panel">
    <header class="panel-h"><h2>音量</h2></header>
    ${rng('musicVol', '音樂音量', 0, 1, 0.05, v => Math.round(v * 100) + '%')}
    ${rng('seVol', '音效音量', 0, 1, 0.05, v => Math.round(v * 100) + '%')}
    <button class="btn ghost" data-se>${icon('play')}測試音效</button>
    <header class="panel-h top"><h2>儲存空間</h2></header>
    <ul class="kv" data-storage><li><span>本機</span><b>計算中…</b></li></ul>
    <button class="btn danger" data-clear>${icon('trash')}清除本機快取</button>
    <p class="hint">${Cloud.ready ? '清除後會從個人雲端重新下載資料；只存在本機（例如超過雲端上限）的音樂檔會遺失。' : '雲端未啟用：清除後所有歌曲與資料都會遺失。'}</p>
  </section></div>`;
  const v = view();
  let tmr: any;
  const queue = (patch: Partial<Settings>) => { Object.assign(State.settings, patch); clearTimeout(tmr); tmr = setTimeout(() => saveSettings(patch), 350); };
  v.querySelectorAll<HTMLInputElement>('input[type=range]').forEach(r => r.addEventListener('input', () => {
    const k = r.dataset.k as keyof Settings; const n = Number(r.value);
    const o = r.nextElementSibling as HTMLOutputElement;
    o.textContent = k === 'judgeOffset' ? (n > 0 ? '+' : '') + n + ' ms' : k === 'bgDim' ? Math.round((1 - n) * 100) + '%' : Math.round(n * 100) + '%';
    queue({ [k]: n } as any);
    if (k === 'musicVol') Player.applyVolume();
  }));
  v.querySelectorAll<HTMLElement>('[data-speed]').forEach(b => b.addEventListener('click', () => { saveSettings({ noteSpeed: Number(b.dataset.speed) }); v.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('on', x === b)); }));
  v.querySelectorAll<HTMLElement>('[data-style]').forEach(b => b.addEventListener('click', () => { saveSettings({ noteStyle: b.dataset.style as any }); v.querySelectorAll('[data-style]').forEach(x => x.classList.toggle('on', x === b)); }));
  v.querySelectorAll<HTMLElement>('[data-hs]').forEach(b => b.addEventListener('click', () => { saveSettings({ hitSound: b.dataset.hs as any }); v.querySelectorAll('[data-hs]').forEach(x => x.classList.toggle('on', x === b)); }));
  v.querySelectorAll<HTMLElement>('[data-lbg]').forEach(b => b.addEventListener('click', () => { saveSettings({ liveBg: b.dataset.lbg as any }); v.querySelectorAll('[data-lbg]').forEach(x => x.classList.toggle('on', x === b)); }));
  v.querySelector('[data-cal]')?.addEventListener('click', () => openCalibration(() => { if (currentRoute() === 'prefs') renderRoute(true); }));
  v.querySelectorAll<HTMLElement>('[data-kl]').forEach(b => b.addEventListener('click', () => { saveSettings({ keyLayout: b.dataset.kl as any }); v.querySelectorAll('[data-kl]').forEach(x => x.classList.toggle('on', x === b)); }));
  v.querySelectorAll<HTMLInputElement>('[data-b]').forEach(c => c.addEventListener('change', () => {
    saveSettings({ [c.dataset.b!]: c.checked } as any);
    if (c.dataset.b === 'vibrate' && c.checked) try { navigator.vibrate?.(30); } catch { }
  }));
  v.querySelector('[data-se]')!.addEventListener('click', () => playTapSE());
  v.querySelector('[data-clear]')!.addEventListener('click', async () => {
    if (!await confirmDialog('清除本機快取？', Cloud.ready ? '本機資料會被刪除，之後從雲端重新同步。只存在本機的音樂檔會永久遺失。' : '所有歌曲、設定與玩家資料都會永久刪除。', '清除')) return;
    Player.stop(); await Local.clearAll(); blobUrls.forEach(u => URL.revokeObjectURL(u)); blobUrls.clear();
    State.profile = defaultProfile(); State.settings = defaultSettings(); State.songs.clear(); Sync.outbox = [];
    await Sync.full(); State.emit(); toast('已清除本機快取', 'ok'); renderRoute();
  });
  const st = v.querySelector('[data-storage]') as HTMLElement;
  const est = await (navigator.storage as any)?.estimate?.().catch(() => null);
  let html = `<li><span>本機已用</span><b>${est ? fmtBytes(est.usage) + ' / ' + fmtBytes(est.quota) : '瀏覽器未提供'}</b></li>`;
  if (Cloud.canUpload) {
    try { const u = await Cloud.be!.usage(); html += `<li><span>雲端檔案</span><b>${u ? esc(u) : Cloud.be!.kind === 'supabase' ? 'Supabase 私人空間（單檔上限 50 MB）' : '—'}</b></li>`; }
    catch { html += `<li><span>雲端檔案</span><b>無法讀取</b></li>`; }
  } else html += `<li><span>雲端檔案</span><b>${Cloud.ready ? '沒有上傳權限' : '未啟用'}</b></li>`;
  if (st.isConnected) st.innerHTML = html;
}

/** synthesized tap sound effect (no external sample files) */
/** the context time that is being heard right now (or at event time `perfMs`), i.e. after the device's output latency */
function ctxHeardAt(c: AudioContext, perfMs: number): number {
  const ts = (c as any).getOutputTimestamp ? (c as any).getOutputTimestamp() : null;
  if (ts && ts.performanceTime > 0 && ts.contextTime > 0) return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
  return c.currentTime - ((c as any).outputLatency || c.baseLatency || 0) - (performance.now() - perfMs) / 1000;
}
function playTapSE(at?: number, accent = false): OscillatorNode {
  const c = getCtx(); if (c.state === 'suspended') c.resume();
  const t = at ?? c.currentTime, o = c.createOscillator(), g = c.createGain();
  if (accent) o.detune.value = 700;
  o.type = 'triangle'; o.frequency.setValueAtTime(1320, t); o.frequency.exponentialRampToValueAtTime(660, t + 0.12);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * State.settings.seVol + 0.0001, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.18);
  return o;
}

// ---------------- timing calibration: tap along with clicks, measure how late you hear & tap ----------------
function openCalibration(onDone?: () => void) {
  const BPM = 100, beat = 60 / BPM, LEAD = 4, COUNT = 16;
  let c: AudioContext, start = 0, raf = 0, running = false;
  let nodes: OscillatorNode[] = [];
  const errs: number[] = [];
  const close = openSheet('節拍校準', `
    <p class="lead">會播放 ${LEAD + COUNT} 下節拍聲（前 ${LEAD} 下是預備）。請<b>跟著聽到的聲音</b>點下方的大按鈕（或按鍵盤任一鍵），不要看圓圈。</p>
    <p class="hint">請戴上平常玩的耳機或使用平常的喇叭。藍牙耳機的延遲通常比較大，換裝置後建議重新校準。</p>
    <div class="cal-pad" tabindex="0" role="button" aria-label="跟著節拍點擊"><span class="cal-dot"></span><b data-cal-msg>按「開始」後跟著節拍點這裡</b></div>
    <div class="cal-res" data-res></div>
    <div class="row"><button class="btn primary big" data-start>${icon('play')}開始</button></div>`, (root) => {
    const pad = root.querySelector<HTMLElement>('.cal-pad')!, dot = root.querySelector<HTMLElement>('.cal-dot')!, msg = root.querySelector<HTMLElement>('[data-cal-msg]')!;
    const res = root.querySelector<HTMLElement>('[data-res]')!, btn = root.querySelector<HTMLButtonElement>('[data-start]')!;
    const tap = (ts: number) => {
      if (!running) return;
      const h = ctxHeardAt(c, ts), k = Math.round((h - start) / beat);
      if (k < LEAD || k >= LEAD + COUNT) return;
      const e = h - (start + k * beat);
      if (Math.abs(e) > beat * 0.4) return;
      errs.push(e * 1000);
      msg.textContent = `已記錄 ${errs.length} 下`;
      pad.classList.remove('hit'); void pad.offsetWidth; pad.classList.add('hit');
    };
    pad.addEventListener('pointerdown', e => { e.preventDefault(); tap(e.timeStamp); });
    const key = (e: KeyboardEvent) => { if (e.repeat || !running) return; e.preventDefault(); tap(e.timeStamp); };
    document.addEventListener('keydown', key);
    const finish = () => {
      running = false; cancelAnimationFrame(raf); document.removeEventListener('keydown', key);
      btn.disabled = false; btn.innerHTML = icon('play') + '再測一次';
      if (errs.length < 6) { res.innerHTML = `<p class="err">只記錄到 ${errs.length} 下，請再試一次並跟著每一拍點擊。</p>`; return; }
      const sorted = [...errs].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
      const spread = sorted[Math.floor(sorted.length * 0.8)] - sorted[Math.floor(sorted.length * 0.2)];
      const sugg = clamp(Math.round(med), -200, 200);
      res.innerHTML = `<ul class="kv"><li><span>平均時間差</span><b>${sugg > 0 ? '偏慢 ' + sugg : sugg < 0 ? '偏快 ' + -sugg : '±0'} ms</b></li>
        <li><span>穩定度</span><b>${spread < 25 ? '很穩定' : spread < 50 ? '普通' : '不太穩定，建議再測一次'}（±${Math.round(spread / 2)} ms）</b></li>
        <li><span>目前判定偏移</span><b>${State.settings.judgeOffset > 0 ? '+' : ''}${State.settings.judgeOffset} ms</b></li></ul>
        <button class="btn primary block" data-apply>${icon('check')}套用：判定偏移 ${sugg > 0 ? '+' : ''}${sugg} ms</button>`;
      res.querySelector('[data-apply]')!.addEventListener('click', async () => { await saveSettings({ judgeOffset: sugg }); toast(`判定偏移已設為 ${sugg > 0 ? '+' : ''}${sugg} ms`, 'ok'); close(); onDone?.(); });
    };
    const anim = () => {
      const h = ctxHeardAt(c, performance.now()), ph = (h - start) / beat;
      const f = ph < 0 ? 0 : 1 - (ph - Math.floor(ph));
      dot.style.transform = `scale(${0.6 + 0.6 * Math.pow(f, 3)})`; dot.style.opacity = String(0.35 + 0.65 * Math.pow(f, 3));
      if (ph > LEAD + COUNT + 0.5) { finish(); return; }
      raf = requestAnimationFrame(anim);
    };
    btn.addEventListener('click', async () => {
      c = getCtx(); if (c.state === 'suspended') await c.resume();
      nodes.forEach(n => { try { n.stop(); } catch { } }); errs.length = 0; res.innerHTML = '';
      start = c.currentTime + 0.6;
      nodes = Array.from({ length: LEAD + COUNT }, (_, i) => playTapSE(start + i * beat, i % 4 === 0));
      running = true; btn.disabled = true; msg.textContent = '預備…（第 5 下開始點）'; pad.focus();
      raf = requestAnimationFrame(anim);
    });
  });
}

// ---------------- coming-soon pages (honest status, no fake controls) ----------------
const SOON: Record<string, { title: string; what: string[] }> = {
  team: { title: '隊伍編輯', what: ['最多 9 張卡片、多組隊伍', '隊長技能與屬性加成', '技能實際影響 LIVE 分數與生命'] },
  editor: { title: '卡片編輯器', what: ['圖層、文字、裝飾與稀有度模板', 'Undo／Redo', 'PNG 高解析度匯出'] },
  achievements: { title: '成就', what: ['第一次完成歌曲、Full Combo', '上傳第一首歌、抽到第一張 UR', '收藏與創作成就'] },
};
function pageSoon(key: string) {
  const r = ROUTES.find(x => x.key === key)!;
  const d = SOON[key];
  view().innerHTML = `
  <header class="page-h"><div><p class="kicker">${icon(r.icon)} ${r.label}</p><h1>${d.title}</h1></div></header>
  <section class="soon">
    <div class="soon-badge">${icon(r.icon)}<b>PHASE ${r.phase}</b><small>開發中</small></div>
    <div><p class="lead">此功能尚未實作。依開發順序，會在 PHASE ${r.phase} 完成並接上真正的遊戲資料。</p>
    <ul class="ticks">${d.what.map(w => `<li>${icon('star')}${w}</li>`).join('')}</ul>
    ${key === 'live' ? `<a class="btn primary" href="#music">${icon('music')}先到歌曲庫準備歌曲</a>` : ''}</div>
  </section>`;
}

// ---- YouTube import (official IFrame Player only) ----
function openYtImport() {
  const body = `
    <label class="fld"><span>YouTube 影片網址</span><span class="inl"><input data-url inputmode="url" placeholder="https://youtu.be/… 或 youtube.com/watch?v=…"><button class="btn primary sm" data-read>讀取</button></span></label>
    <p class="hint">支援 youtube.com/watch、youtu.be、Shorts、YouTube Music（單曲網址）。只會保存影片 ID 與譜面設定，不會下載或擷取音訊。</p>
    <div class="err" hidden></div><div class="warnbox" hidden></div>
    <div class="ytstep" hidden>
      <div class="yt-frame" data-ytf></div>
      <div class="form">
        <label class="fld"><span>遊戲內歌曲名稱</span><input data-title maxlength="80"></label>
        <label class="fld"><span>歌手／作者（選填）</span><input data-artist maxlength="60"></label>
        <div class="two">
          <label class="fld"><span>BPM</span><input data-bpm type="number" min="40" max="300" step="0.1" inputmode="decimal" placeholder="必填才能遊玩"></label>
          <label class="fld"><span>開始時間（秒）</span><input data-start type="number" min="0" step="0.1" inputmode="decimal" value="0"></label>
        </div>
        <div class="two">
          <label class="fld"><span>Offset：第一拍（毫秒）</span><input data-off type="number" step="1" inputmode="numeric" value="0"></label>
          <button class="btn ghost" data-beat style="align-self:end">目前位置＝第一拍</button>
        </div>
        <button class="tapbtn" data-tap><b>TAP</b><small>播放影片並跟著節拍點擊，自動計算 BPM</small></button>
        <div class="chart-note">${icon('alert')}<span>YouTube 嵌入播放器無法提供音訊波形，因此<b>不會</b>進行 FFT／Beat 分析；譜面依你設定的 BPM、開始時間與 Offset 產生，可之後再微調。</span></div>
        <ul class="kv"><li><span>影片 ID</span><b class="mono" data-vid></b></li><li><span>影片長度</span><b data-dur>—</b></li></ul>
        <button class="btn primary block big" data-save disabled>${icon('plus')}加入歌單</button>
      </div>
    </div>`;
  openSheet('加入 YouTube 歌曲', body, (root, close) => {
    const $ = (q: string) => root.querySelector(q) as HTMLInputElement;
    const err = root.querySelector('.err') as HTMLElement, warn = root.querySelector('.warnbox') as HTMLElement;
    const step = root.querySelector('.ytstep') as HTMLElement, frame = root.querySelector('[data-ytf]') as HTMLElement;
    const saveBtn = root.querySelector('[data-save]') as HTMLButtonElement;
    const tap = makeTapTempo();
    let player: any = null, ref: YtRef | null = null, duration = 0;
    const fail = (m: string) => { err.hidden = false; err.textContent = m; };
    const read = async () => {
      err.hidden = true; warn.hidden = true; saveBtn.disabled = true; duration = 0;
      const r = parseYouTube($('[data-url]').value);
      if ('error' in r) { fail(r.error); step.hidden = true; return; }
      ref = r;
      const dup = State.visibleSongs().find(x => x.source === 'youtube' && x.ytId === r.id);
      if (dup) { fail(`這個影片已經在歌單中：「${dup.title}」。`); step.hidden = true; return; }
      if (r.note) { warn.hidden = false; warn.textContent = r.note; }
      if (isArtifact()) { fail(YTApi.reason()); return; }
      if (!navigator.onLine) { fail('目前離線，無法讀取 YouTube 影片。'); return; }
      step.hidden = false;
      $('[data-vid]').textContent = r.id;
      $('[data-start]').value = String(r.start || 0);
      frame.innerHTML = `<div class="yt-ph"><span class="spin dark"></span><span>載入 YouTube 播放器…</span></div>`;
      if (!(await YTApi.load())) { fail(YTApi.reason()); step.hidden = true; return; }
      player = createYtPlayer(frame, r.id, {
        start: r.start,
        onReady: p => {
          duration = p.getDuration ? p.getDuration() : 0;
          const vd = p.getVideoData ? p.getVideoData() : null;
          if (vd && vd.title && !$('[data-title]').value) $('[data-title]').value = String(vd.title).slice(0, 80);
          if (vd && vd.author && !$('[data-artist]').value) $('[data-artist]').value = String(vd.author).slice(0, 60);
          $('[data-dur]').textContent = duration ? fmtTime(duration) : '讀取中…（播放一下即可取得）';
          saveBtn.disabled = false;
        },
        onState: st => { if (!duration && player && player.getDuration) { duration = player.getDuration(); if (duration) $('[data-dur]').textContent = fmtTime(duration); } },
        onError: code => { fail(ytErrorText(code)); saveBtn.disabled = true; },
      });
    };
    root.querySelector('[data-read]')!.addEventListener('click', read);
    $('[data-url]').addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') read(); });
    const cur = () => { try { return player ? player.getCurrentTime() : null; } catch { return null; } };
    root.querySelector('[data-beat]')!.addEventListener('click', () => { const t = cur(); if (t != null) $('[data-off]').value = String(Math.round(t * 1000)); });
    root.querySelector('[data-tap]')!.addEventListener('click', () => {
      const b = tap.tap(); const lbl = root.querySelector('[data-tap] b') as HTMLElement;
      if (b) { $('[data-bpm]').value = String(b); lbl.textContent = b + ' BPM'; } else lbl.textContent = `TAP ${tap.count()}/4`;
    });
    saveBtn.addEventListener('click', async () => {
      if (!ref) return;
      if (!duration && player?.getDuration) duration = player.getDuration();
      if (!duration || duration < 15) { fail('無法取得影片長度（直播或過短的影片無法遊玩）。請先按播放一下再試。'); return; }
      const bpmRaw = $('[data-bpm]').value.trim(), bpm = bpmRaw ? Number(bpmRaw) : null;
      if (bpm != null && (!isFinite(bpm) || bpm < 40 || bpm > 300)) { fail('BPM 需介於 40–300'); return; }
      const start = Number($('[data-start]').value || 0);
      if (!isFinite(start) || start < 0 || start > duration - 10) { fail('開始時間不合理（需距離影片結尾 10 秒以上）'); return; }
      const off = Math.round(Number($('[data-off]').value || 0));
      const title = $('[data-title]').value.trim();
      if (!title) { fail('請輸入遊戲內歌曲名稱'); return; }
      const t = Date.now();
      const song: Song = {
        id: uid(), title, artist: $('[data-artist]').value.trim(), source: 'youtube', ytId: ref.id, ytStart: Math.round(start * 10) / 10,
        mime: '', ext: '', fileSize: 0, duration, sampleRate: 0, channels: 0, bpm: bpm == null ? null : Math.round(bpm * 10) / 10, offsetMs: off,
        favorite: false, plays: 0, bestScore: 0, audioLocal: false, audioAsset: null, cloudAudio: 'none', coverLocal: false, coverAsset: null, createdAt: t, updatedAt: t,
      };
      await saveSong(song);
      try { player?.stopVideo(); } catch { }
      toast(`已加入「${song.title}」`, 'ok'); close();
      musicUI.filter = 'youtube';
      if (currentRoute() === 'music') pageMusic(); else go('music');
    });
    setTimeout(() => $('[data-url]').focus(), 60);
  });
}
