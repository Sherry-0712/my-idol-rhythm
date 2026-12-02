// ===== UI shell: icons, toasts, sheets, navigation, status bar, mini player =====

const ICON: Record<string, string> = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  live: '<circle cx="12" cy="12" r="9"/><path d="M10 8.3l6 3.7-6 3.7z" fill="currentColor"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  gacha: '<rect x="3" y="9" width="18" height="12" rx="2"/><path d="M12 9v12M3 13.5h18M12 9C10 5 6.5 4.5 6.5 6.8S12 9 12 9s5.5-.2 5.5-2.2S14 5 12 9"/>',
  cards: '<rect x="3" y="6" width="12" height="16" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v13"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 20c.6-4 3.4-6 6.5-6s5.9 2 6.5 6M15.5 14.3c3 0 5.3 1.6 6 5.2"/>',
  editor: '<path d="M4 20l4.5-1L20 7.5 16.5 4 5 15.5z"/><path d="M14 6.5l3.5 3.5"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 21h8M9 17h6"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  more: '<circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  play: '<path d="M7 4.5l13 7.5-13 7.5z" fill="currentColor"/>',
  pause: '<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor"/>',
  heart: '<path d="M12 20s-7.5-4.6-9-9.3C2 7.3 4.3 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.8 1.1-1.7 2.7-2.8 4.7-2.8 3 0 5.3 2.8 4.3 6.2-1.5 4.7-9 9.3-9 9.3z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  cloud: '<path d="M7 18h10.5a4 4 0 0 0 .6-8A6 6 0 0 0 6.6 9.5 4.3 4.3 0 0 0 7 18z"/>',
  gem: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M9 3l3 18M15 3l-3 18"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="currentColor"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  yt: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.3l5 2.7-5 2.7z" fill="currentColor"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  device: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
};
function icon(name: string, cls = ''): string {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[name] || ''}</svg>`;
}

const ROUTES: { key: string; label: string; zh: string; icon: string; phase: number }[] = [
  { key: 'home', label: 'HOME', zh: '主畫面', icon: 'home', phase: 1 },
  { key: 'live', label: 'LIVE', zh: '音樂遊戲', icon: 'live', phase: 1 },
  { key: 'music', label: 'MUSIC', zh: '歌曲管理', icon: 'music', phase: 1 },
  { key: 'gacha', label: 'GACHA', zh: '角色抽卡', icon: 'gacha', phase: 1 },
  { key: 'cards', label: 'CARDS', zh: '卡片收藏', icon: 'cards', phase: 1 },
  { key: 'team', label: 'TEAM', zh: '隊伍編輯', icon: 'team', phase: 1 },
  { key: 'creator', label: 'CREATOR', zh: '自創角色', icon: 'profile', phase: 1 },
  { key: 'editor', label: 'CARD EDITOR', zh: '卡片編輯器', icon: 'editor', phase: 1 },
  { key: 'profile', label: 'PROFILE', zh: '玩家資料', icon: 'profile', phase: 1 },
  { key: 'achievements', label: 'ACHIEVEMENTS', zh: '成就', icon: 'trophy', phase: 1 },
  { key: 'prefs', label: 'SETTINGS', zh: '設定', icon: 'gear', phase: 1 },
];
const TABBAR = ['home', 'live', 'music', 'cards'];

function currentRoute(): string {
  const h = location.hash.replace('#', '');
  return ROUTES.some(r => r.key === h) || h === 'login' ? h : 'home';
}
function go(key: string) {
  if (location.hash.replace('#', '') === key) renderRoute(); else location.hash = key;
}

// ---- toasts ----
function authWaitHtml(): string { return `<section class="panel auth-wait"><span class="spin"></span><p>正在確認登入狀態…</p></section>`; }
function toast(msg: string, kind: 'ok' | 'err' | 'info' = 'info') {
  const root = document.getElementById('toasts')!;
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = icon(kind === 'err' ? 'alert' : kind === 'ok' ? 'check' : 'star');
  const span = document.createElement('span'); span.textContent = msg; el.appendChild(span);
  root.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3200);
  setTimeout(() => el.remove(), 3700);
}

// ---- sheets / dialogs ----
let sheetClose: (() => void) | null = null;
function openSheet(title: string, body: string, mount?: (root: HTMLElement, close: () => void) => void, wide = false): () => void {
  sheetClose?.();
  const root = document.getElementById('sheets')!;
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="scrim"></div><section class="sheet ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header class="sheet-h"><h2>${esc(title)}</h2><button class="icon-btn" data-x aria-label="關閉">${icon('close')}</button></header>
    <div class="sheet-b">${body}</div></section>`;
  root.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('in'));
  const close = () => {
    if (!wrap.isConnected) return;
    wrap.classList.remove('in');
    setTimeout(() => wrap.remove(), 220);
    document.removeEventListener('keydown', onKey);
    if (sheetClose === close) sheetClose = null;
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  wrap.querySelector('.scrim')!.addEventListener('click', close);
  wrap.querySelector('[data-x]')!.addEventListener('click', close);
  sheetClose = close;
  mount?.(wrap.querySelector('.sheet-b') as HTMLElement, close);
  return close;
}
function confirmDialog(title: string, msg: string, okLabel: string, danger = true): Promise<boolean> {
  return new Promise(res => {
    const root = document.getElementById('sheets')!;
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap dialog in';
    wrap.innerHTML = `<div class="scrim"></div><section class="dlg" role="alertdialog" aria-modal="true">
      <h3></h3><p></p><div class="row end"><button class="btn ghost" data-no>取消</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok></button></div></section>`;
    wrap.querySelector('h3')!.textContent = title;
    wrap.querySelector('p')!.textContent = msg;
    wrap.querySelector('[data-ok]')!.textContent = okLabel;
    root.appendChild(wrap);
    const done = (v: boolean) => { wrap.remove(); res(v); };
    wrap.querySelector('[data-no]')!.addEventListener('click', () => done(false));
    wrap.querySelector('.scrim')!.addEventListener('click', () => done(false));
    wrap.querySelector('[data-ok]')!.addEventListener('click', () => done(true));
    (wrap.querySelector('[data-ok]') as HTMLElement).focus();
  });
}

// ---- shell ----
function renderShell() {
  const side = ROUTES.map(r => `<a class="nav-i" href="#${r.key}" data-route="${r.key}">${icon(r.icon)}<span><b>${r.label}</b><small>${r.zh}</small></span>${r.phase > 1 ? `<em>P${r.phase}</em>` : ''}</a>`).join('');
  const tabs = TABBAR.map(k => { const r = ROUTES.find(x => x.key === k)!; return `<a class="tab" href="#${k}" data-route="${k}">${icon(r.icon)}<span>${r.label}</span></a>`; }).join('')
    + `<button class="tab" data-more>${icon('more')}<span>MORE</span></button>`;
  document.getElementById('side')!.innerHTML = `<div class="logo"><span class="logo-star">${icon('star')}</span><span>MY IDOL<br>RHYTHM</span></div><nav>${side}</nav>`;
  document.getElementById('tabbar')!.innerHTML = tabs;
  document.querySelector('[data-more]')!.addEventListener('click', openMore);
}
function openMore() {
  const items = ROUTES.filter(r => !TABBAR.includes(r.key)).map(r =>
    `<a class="more-i" href="#${r.key}">${icon(r.icon)}<b>${r.label}</b><small>${r.zh}</small>${r.phase > 1 ? `<em>PHASE ${r.phase}</em>` : ''}</a>`).join('');
  openSheet('更多功能', `<div class="more-grid">${items}</div>`, (root, close) => root.querySelectorAll('a').forEach(a => a.addEventListener('click', close)));
}

const SYNC_LABEL: Record<SyncStatus, string> = { local: 'LOCAL ONLY', synced: 'SYNCED', syncing: 'SYNCING', offline: 'OFFLINE', failed: 'SYNC FAILED' };

async function renderTopbar() {
  const p = State.profile;
  const pr = progress();
  const st = liveStamina(p);
  const av = await avatarSrc();
  const el = document.getElementById('topbar')!;
  el.innerHTML = `
    <a class="me" href="#profile" aria-label="玩家資料">
      <span class="avatar sm">${av ? `<img alt="" src="${esc(av)}">` : icon('profile')}</span>
      <span class="me-t"><b class="nm"></b>
        <span class="lv"><i>Lv.${pr.level}</i><span class="bar"><span style="width:${clamp(pr.exp / pr.need * 100, 0, 100)}%"></span></span><small>${pr.exp}/${pr.need}</small></span></span>
    </a>
    <div class="pills">
      <a class="pill gem" href="#gacha" title="${Auth.signedIn ? '星晶（遊戲貨幣）' : '登入後領取星晶與免費招募'}">${icon('gem')}<b>${gemPill()}</b></a>
      <span class="pill lp" title="體力：每 6 分鐘回復 1 點">${icon('bolt')}<b>${st.value}/${STAMINA_MAX}</b><small data-lp>${st.nextIn ? fmtTime(st.nextIn / 1000) : 'MAX'}</small></span>
      <button class="sync s-${State.sync}" data-sync title="${esc(State.syncError || '')}">${icon(State.sync === 'offline' ? 'alert' : 'cloud')}<b>${SYNC_LABEL[State.sync]}</b></button>
    </div>`;
  (el.querySelector('.nm') as HTMLElement).textContent = p.name;
  const img = el.querySelector('.avatar img') as HTMLImageElement | null;
  if (img) img.onerror = () => { img.parentElement!.innerHTML = icon('profile'); };
  el.querySelector('[data-sync]')!.addEventListener('click', openSyncInfo);
}
function openSyncInfo() {
  const s = State.sync;
  const lines: Record<SyncStatus, string> = {
    local: isArtifact() || location.hostname.endsWith('claude.ai') ? '雲端未啟用：目前只保存在這個瀏覽器（IndexedDB）。在 claude.ai 登入狀態下開啟此 Artifact 即會自動啟用個人雲端存檔。'
      : Auth.configured() ? '目前以訪客身分遊玩，資料只保存在這個瀏覽器。登入帳號後會自動上傳並在其他裝置同步。' : '帳號系統尚未設定，資料只保存在這個瀏覽器。',
    synced: '所有資料已保存到你的個人雲端存檔，可在其他登入同一 claude.ai 帳號的裝置讀取。',
    syncing: '正在與雲端同步…',
    offline: '目前離線。變更已保存在本機，網路恢復後會自動上傳。',
    failed: '同步失敗：' + (State.syncError || '未知錯誤') + '。變更仍保存在本機，系統會自動重試。',
  };
  openSheet('雲端同步狀態', `<p class="lead">${esc(lines[s])}</p>
    <ul class="kv"><li><span>待同步項目</span><b>${Sync.outbox.length}</b></li>
    <li><span>帳號</span><b>${Auth.signedIn ? '已登入（Supabase）' : State.account ? 'claude.ai 帳號（已登入）' : '訪客（僅本機）'}</b></li>
    <li><span>本機儲存</span><b>${Local.persistent ? 'IndexedDB' : '暫存記憶體（瀏覽器封鎖 IndexedDB，關閉後會遺失）'}</b></li></ul>
    ${Cloud.ready ? `<button class="btn primary block" data-now>${icon('cloud')}立即同步</button>` : Auth.configured() && !Auth.signedIn ? `<a class="btn primary block" href="#login" data-now>${icon('profile')}登入以同步</a>` : ''}`,
    (root, close) => root.querySelector('[data-now]')?.addEventListener('click', () => { Sync.full(); close(); }));
}

function renderNavActive() {
  const r = currentRoute();
  document.querySelectorAll('[data-route]').forEach(a => a.classList.toggle('on', (a as HTMLElement).dataset.route === r));
  const moreOn = !TABBAR.includes(r);
  document.querySelector('[data-more]')?.classList.toggle('on', moreOn);
}

// ---- mini player ----
function renderMini() {
  const el = document.getElementById('mini')!;
  const s = Player.songId ? State.songs.get(Player.songId) : null;
  if (!s) { el.hidden = true; document.body.classList.remove('has-mini'); return; }
  el.hidden = false; document.body.classList.add('has-mini');
  const a = Player.el;
  const dur = isFinite(a.duration) ? a.duration : s.duration;
  if (!el.dataset.built || el.dataset.song !== s.id) {
    el.dataset.built = '1'; el.dataset.song = s.id;
    el.innerHTML = `<button class="icon-btn pp" aria-label="播放/暫停"></button>
      <div class="mini-m"><b class="t"></b><input type="range" min="0" step="0.1" aria-label="播放進度"><small class="tm"></small></div>
      <button class="icon-btn" data-stop aria-label="關閉播放器">${icon('close')}</button>`;
    el.querySelector('.pp')!.addEventListener('click', () => Player.toggle());
    el.querySelector('[data-stop]')!.addEventListener('click', () => Player.stop());
    const rg = el.querySelector('input') as HTMLInputElement;
    rg.addEventListener('input', () => Player.seek(+rg.value));
  }
  (el.querySelector('.t') as HTMLElement).textContent = s.title;
  el.querySelector('.pp')!.innerHTML = Player.loading ? '<span class="spin"></span>' : icon(a.paused ? 'play' : 'pause');
  const rg = el.querySelector('input') as HTMLInputElement;
  rg.max = String(dur || 0);
  if (document.activeElement !== rg) rg.value = String(a.currentTime || 0);
  (el.querySelector('.tm') as HTMLElement).textContent = `${fmtTime(a.currentTime)} / ${fmtTime(dur)}`;
}
