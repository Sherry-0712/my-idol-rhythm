// ===== PHASE 5: GACHA + CARDS =====

const RARITY_GLOW: Record<string, string> = { R: '#cfe0ff', SR: '#ffd75e', SSR: '#ff8fc4', UR: 'conic-gradient(from 0deg,#ff8fc4,#ffd75e,#7fd6ff,#b9a3ff,#ff8fc4)' };
const rarityRank = (r: string) => RARITIES.indexOf(r);
const defOf = (id: string) => CARD_BY_ID.get(id);

function gemPill(): string {
  return Auth.signedIn && Auth.profile ? String(Auth.profile.gems) : '—';
}

// ---------------- GACHA ----------------
function pageGacha() {
  const banner = `<div class="g-banner">
      <div class="g-cards">${['ringo_ur', 'hinata_ur', 'koharu_ur'].map((id, i) => `<img src="${cardImg(id)}" alt="" class="gc gc${i}">`).join('')}</div>
      <div class="g-title"><p class="kicker">${icon('star')} 常駐招募</p><h1>STAR SPLASH 招募</h1><p>夏日限定插圖的 UR 偶像登場！十連招募保證至少一張 SR 以上。</p></div>
    </div>`;
  const ratesBtn = `<button class="btn ghost" data-rates>${icon('alert')}機率說明</button>`;
  if (!Auth.configured()) {
    view().innerHTML = banner + `<div class="notice">${icon('gacha')}<div><b>抽卡需要登入帳號</b><p>${isArtifact() ? '為了防止竄改，抽卡結果與星晶由後端伺服器決定，Claude Artifact 版無法連線到後端。請在獨立部署版（Vercel）登入後招募。' : '帳號系統尚未設定，請依 README 在 Vercel 設定 Supabase。'}</p></div></div><div class="row">${ratesBtn}<a class="btn ghost" href="#cards">${icon('cards')}卡片圖鑑</a></div>`;
    bindGachaCommon(); return;
  }
  if (Auth.pending) { view().innerHTML = banner + authWaitHtml(); bindGachaCommon(); return; }
  if (!Auth.signedIn) {
    view().innerHTML = banner + `<section class="panel g-cta"><h2>登入就送 9 次免費招募</h2><p class="hint">新玩家還有 50 星晶與 9 位同學的 N 卡。抽卡結果由伺服器產生並保存在你的帳號。</p>
      <div class="row"><a class="btn primary big" href="#login">${icon('profile')}登入／註冊</a>${ratesBtn}</div></section>`;
    bindGachaCommon(); return;
  }
  const p = Auth.profile || { gems: 0, free_pulls: 0 };
  const C = CARD_DATA.costs;
  view().innerHTML = banner + `
    <section class="panel g-panel">
      <div class="g-wallet"><span class="pill gem">${icon('gem')}<b>${p.gems}</b></span><span class="pill free">${icon('gacha')}<b>免費招募 ${p.free_pulls}</b></span></div>
      <div class="g-btns">
        ${p.free_pulls > 0 ? `<button class="gbtn free" data-pull="${Math.min(10, p.free_pulls)}"><b>免費招募 ×${Math.min(10, p.free_pulls)}</b><small>使用免費招募券</small></button>` : ''}
        <button class="gbtn" data-pull="1" ${p.free_pulls > 0 || p.gems >= C.single ? '' : 'disabled'}><b>單抽</b><small>${p.free_pulls > 0 ? '免費招募券 ×1' : `星晶 ${C.single}`}</small></button>
        <button class="gbtn ten" data-pull="10" ${(p.free_pulls >= 10 || p.gems >= (p.free_pulls > 0 ? (10 - p.free_pulls) * C.single : C.ten)) ? '' : 'disabled'}><b>十連招募</b><small>${p.free_pulls > 0 ? `券 ×${Math.min(10, p.free_pulls)}${p.free_pulls < 10 ? ` ＋ 星晶 ${(10 - p.free_pulls) * C.single}` : ''}` : `星晶 ${C.ten}`} · SR 以上保底</small></button>
      </div>
      ${p.gems < C.single && p.free_pulls === 0 ? `<p class="hint">星晶不足。每日登入可得 25 星晶，每次完成 LIVE 可得 5 星晶（每日上限 20 次）。</p>` : ''}
      <div class="row">${ratesBtn}<button class="btn ghost" data-hist>${icon('trophy')}招募紀錄</button><a class="btn ghost" href="#cards">${icon('cards')}我的卡片</a></div>
    </section>`;
  bindGachaCommon();
  view().querySelectorAll<HTMLButtonElement>('[data-pull]').forEach(b => b.addEventListener('click', () => doPull(Number(b.dataset.pull))));
  view().querySelector('[data-hist]')?.addEventListener('click', openGachaHistory);
}
function bindGachaCommon() { view().querySelector('[data-rates]')?.addEventListener('click', openRates); }

function openRates() {
  const pool = (r: string) => CARD_DATA.cards.filter(c => c.rarity === r && c.gachaWeight > 0);
  const rows = ['UR', 'SSR', 'SR', 'R'].map(r => `<tr><td><b class="rb r-${r}">${r}</b></td><td class="num">${(CARD_DATA.rates[r] * 100).toFixed(0)}%</td><td class="num">${pool(r).length}</td><td class="num">${(CARD_DATA.rates[r] / pool(r).length * 100).toFixed(3)}%</td></tr>`).join('');
  openSheet('招募機率', `<table class="rates"><thead><tr><th>稀有度</th><th class="num">出現率</th><th class="num">卡片數</th><th class="num">每張機率</th></tr></thead><tbody>${rows}</tbody></table>
    <ul class="ticks">
      <li>${icon('star')}十連招募的第 10 張如果前 9 張都是 R，會升級為 SR（保證至少一張 SR 以上）。</li>
      <li>${icon('star')}同稀有度內每張卡片機率相同；N 卡（9 位同學）不在卡池中，新玩家每位各贈送一張。</li>
      <li>${icon('star')}結果由伺服器以加密等級亂數產生並直接寫入帳號，網頁無法改變結果。</li>
      <li>${icon('star')}免費招募券會優先使用；單抽 25 星晶，十連 250 星晶。只使用遊戲內虛擬貨幣，不涉及真實金錢。</li>
      <li>${icon('star')}重複取得的卡片會保留在收藏中，之後可用於技能升級。</li>
    </ul>`);
}

async function openGachaHistory() {
  openSheet('招募紀錄', `<div data-h><span class="spin dark"></span></div>`, async root => {
    const box = root.querySelector('[data-h]') as HTMLElement;
    try {
      const list = await Auth.history();
      box.innerHTML = list.length ? `<ul class="hist">${list.map(h => `<li><div><b>${h.pull_count} 連</b><small>${new Date(h.created_at).toLocaleString('zh-TW', { hour12: false })}</small><small>${h.cost ? `星晶 ${h.cost}` : ''}${h.free_used ? `${h.cost ? ' ＋ ' : ''}免費券 ${h.free_used}` : ''}</small></div>
        <span class="hrow">${(h.results || []).map((r: any) => `<img src="${cardImg(r.card_def_id)}" alt="${esc(r.rarity)}" title="${esc(defOf(r.card_def_id)?.title || '')}">`).join('')}</span></li>`).join('')}</ul>` : '<p class="hint">還沒有招募紀錄。</p>';
    } catch (e: any) { box.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  });
}

let pulling = false;
async function doPull(count: number) {
  if (pulling) return;
  pulling = true;
  const ov = document.createElement('div');
  ov.className = 'g-ov';
  ov.innerHTML = `<div class="g-stage"><div class="g-wait"><span class="spin big"></span><p>連線招募中…</p></div></div>`;
  document.body.appendChild(ov);
  try {
    const res = await Auth.pull(count);
    await ensureCardArt(res.results.map((r: any) => r.card_def_id));
    showPullResults(ov, res.results, count);
  } catch (e: any) {
    ov.innerHTML = `<div class="g-stage"><div class="live-card"><h2>招募失敗</h2><p class="sub"></p><button class="btn primary big block" data-x>關閉</button></div></div>`;
    (ov.querySelector('.sub') as HTMLElement).textContent = e.message || String(e);
    ov.querySelector('[data-x]')!.addEventListener('click', () => ov.remove());
  } finally { pulling = false; }
}

function showPullResults(ov: HTMLElement, results: any[], count: number) {
  const best = results.reduce((m, r) => Math.max(m, rarityRank(r.rarity)), 0), bestR = RARITIES[best];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  ov.innerHTML = `<div class="g-stage">
    <div class="g-orbs r-${bestR}">${results.map((_, i) => `<span style="--i:${i}"></span>`).join('')}</div>
    <p class="g-tap">點擊畫面開啟</p>
    <button class="btn ghost g-skip" data-skip>SKIP</button>
  </div>`;
  const stage = ov.querySelector('.g-stage') as HTMLElement;
  let revealed = false;
  const reveal = () => {
    if (revealed) return; revealed = true;
    stage.innerHTML = `<div class="g-grid ${results.length === 1 ? 'one' : ''}">${results.map((r, i) => `
      <div class="g-card r-${r.rarity}" style="--d:${i}"><div class="g-inner"><div class="g-back">${icon('star')}</div>
        <div class="g-front"><img src="${cardImg(r.card_def_id)}" alt="">${r.duplicate ? '<em class="dup">重複</em>' : '<em class="new">NEW</em>'}</div></div></div>`).join('')}</div>
      <div class="g-sum" hidden><p>${results.filter(r => !r.duplicate).length} 張新卡片${results.some(r => rarityRank(r.rarity) >= 3) ? '・恭喜抽到高稀有度偶像！' : ''}</p>
        <div class="row"><button class="btn ghost big" data-close>關閉</button><button class="btn ghost big" data-cards>${icon('cards')}查看卡片</button><button class="btn primary big" data-again>${icon('gacha')}再招募</button></div></div>
      <button class="btn ghost g-skip" data-skipflip>SKIP</button>`;
    const cards = Array.from(stage.querySelectorAll<HTMLElement>('.g-card'));
    let k = 0, timer: any;
    const flipNext = () => {
      if (k >= cards.length) { (stage.querySelector('.g-sum') as HTMLElement).hidden = false; stage.querySelector('[data-skipflip]')?.remove(); return; }
      const c = cards[k++]; c.classList.add('flip');
      const r = results[k - 1].rarity;
      if (rarityRank(r) >= 3) { c.classList.add('shine'); try { navigator.vibrate?.(40); } catch { } }
      timer = setTimeout(flipNext, reduce ? 60 : rarityRank(r) >= 3 ? 650 : results.length === 1 ? 300 : 210);
    };
    timer = setTimeout(flipNext, reduce ? 50 : 380);
    stage.querySelector('[data-skipflip]')!.addEventListener('click', e => { e.stopPropagation(); clearTimeout(timer); cards.forEach(c => c.classList.add('flip', 'instant')); k = cards.length; flipNext(); });
    stage.querySelector('[data-close]')!.addEventListener('click', () => { ov.remove(); if (currentRoute() === 'gacha') pageGacha(); });
    stage.querySelector('[data-cards]')!.addEventListener('click', () => { ov.remove(); cardsUI.tab = 'mine'; go('cards'); });
    stage.querySelector('[data-again]')!.addEventListener('click', () => { ov.remove(); pageGacha(); const p = Auth.profile; const c = p && p.free_pulls > 0 ? Math.min(count, p.free_pulls) || 1 : count; doPull(c); });
  };
  stage.addEventListener('click', reveal);
  stage.querySelector('[data-skip]')!.addEventListener('click', e => { e.stopPropagation(); reveal(); });
  setTimeout(reveal, reduce ? 200 : 1700);
}

// ---------------- CARDS ----------------
const cardsUI = { tab: 'mine' as 'mine' | 'catalog', rarity: 'ALL', attr: 'ALL', chara: 'ALL', sort: 'new', fav: false };
function pageCards() {
  const mineAvail = Auth.signedIn;
  if (Auth.pending && cardsUI.tab === 'mine') { view().innerHTML = `<header class="page-h"><div><p class="kicker">${icon('cards')} CARDS</p><h1>卡片收藏</h1></div></header>` + authWaitHtml(); return; }
  if (!mineAvail && cardsUI.tab === 'mine') cardsUI.tab = 'catalog';
  const ownedDefs = new Set(Auth.inventory.map(i => i.card_def_id));
  const seg = (k: string, opts: string[], cur: string) => `<div class="seg">${opts.map(o => `<button data-${k}="${o}" class="${cur === o ? 'on' : ''}">${o === 'ALL' ? '全部' : ATTR_LABEL[o] || o}</button>`).join('')}</div>`;
  view().innerHTML = `
  <header class="page-h"><div><p class="kicker">${icon('cards')} CARDS</p><h1>卡片收藏</h1></div>
    <div class="seg"><button data-tab="mine" class="${cardsUI.tab === 'mine' ? 'on' : ''}" ${mineAvail ? '' : 'disabled'}>我的卡片 ${mineAvail ? Auth.inventory.length : ''}</button><button data-tab="catalog" class="${cardsUI.tab === 'catalog' ? 'on' : ''}">圖鑑 ${ownedDefs.size}/${CARD_DATA.cards.length}</button></div></header>
  ${!mineAvail ? `<div class="notice">${icon('profile')}<div><b>${Auth.configured() ? '登入後即可收集卡片' : '卡片收藏需要帳號'}</b><p>${Auth.configured() ? '新玩家會獲得 9 位同學的 N 卡與 9 次免費招募。' : '抽卡與卡片收藏需要在獨立部署版（Vercel）登入。下方可以先瀏覽全部偶像與卡片。'}</p></div>${Auth.configured() ? `<a class="btn primary" href="#login">登入</a>` : ''}</div>` : ''}
  <div class="toolbar">
    ${seg('rar', ['ALL', ...RARITIES], cardsUI.rarity)}
    ${seg('attr', ['ALL', 'smile', 'pure', 'cool'], cardsUI.attr)}
    <select class="sel" data-chara aria-label="角色"><option value="ALL">所有角色</option>${[['idol', '偶像'], ['classmate', '同學'], ['custom', '自創角色']].map(([g, gl]) => { const cs = CARD_DATA.characters.filter(c => (c.group || 'idol') === g); return cs.length ? `<optgroup label="${gl}">${cs.map(c => `<option value="${esc(c.id)}" ${cardsUI.chara === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>` : ''; }).join('')}</select>
    ${cardsUI.tab === 'mine' ? `<select class="sel" data-sort aria-label="排序"><option value="new" ${cardsUI.sort === 'new' ? 'selected' : ''}>取得時間</option><option value="rarity" ${cardsUI.sort === 'rarity' ? 'selected' : ''}>稀有度</option><option value="chara" ${cardsUI.sort === 'chara' ? 'selected' : ''}>偶像</option></select>
    <button class="chip ${cardsUI.fav ? 'on' : ''}" data-fav aria-pressed="${cardsUI.fav}">${icon('heart')}收藏</button>` : ''}
  </div>
  <div class="card-grid" data-grid></div>`;
  const v = view();
  v.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.addEventListener('click', () => { cardsUI.tab = b.dataset.tab as any; pageCards(); }));
  v.querySelectorAll<HTMLElement>('[data-rar]').forEach(b => b.addEventListener('click', () => { cardsUI.rarity = b.dataset.rar!; pageCards(); }));
  v.querySelectorAll<HTMLElement>('[data-attr]').forEach(b => b.addEventListener('click', () => { cardsUI.attr = b.dataset.attr!; pageCards(); }));
  (v.querySelector('[data-chara]') as HTMLSelectElement).addEventListener('change', e => { cardsUI.chara = (e.target as HTMLSelectElement).value; pageCards(); });
  v.querySelector('[data-sort]')?.addEventListener('change', e => { cardsUI.sort = (e.target as HTMLSelectElement).value; pageCards(); });
  v.querySelector('[data-fav]')?.addEventListener('click', () => { cardsUI.fav = !cardsUI.fav; pageCards(); });
  const match = (d: any) => d && (cardsUI.rarity === 'ALL' || d.rarity === cardsUI.rarity) && (cardsUI.attr === 'ALL' || d.attribute === cardsUI.attr) && (cardsUI.chara === 'ALL' || d.characterId === cardsUI.chara);
  const grid = v.querySelector('[data-grid]') as HTMLElement;
  if (cardsUI.tab === 'mine') {
    let items = Auth.inventory.filter(i => match(defOf(i.card_def_id)) && (!cardsUI.fav || i.favorite));
    const charIdx = (id: string) => CARD_DATA.characters.findIndex(c => c.id === defOf(id)?.characterId);
    items = items.sort((a, b) => cardsUI.sort === 'rarity' ? rarityRank(defOf(b.card_def_id).rarity) - rarityRank(defOf(a.card_def_id).rarity) || charIdx(a.card_def_id) - charIdx(b.card_def_id)
      : cardsUI.sort === 'chara' ? charIdx(a.card_def_id) - charIdx(b.card_def_id) || rarityRank(defOf(b.card_def_id).rarity) - rarityRank(defOf(a.card_def_id).rarity)
      : String(b.obtained_at).localeCompare(String(a.obtained_at)));
    grid.innerHTML = items.length ? items.map(i => `<button class="ci" data-inv="${esc(i.id)}"><img src="${cardFace(i.card_def_id)}" data-face="${esc(i.card_def_id)}" alt="${esc(defOf(i.card_def_id)?.title || '')}" loading="lazy"><span class="ci-lv">Lv.${i.level}</span>${i.favorite ? `<span class="ci-fav">${icon('heart')}</span>` : ''}</button>`).join('')
      : `<div class="empty big">${icon('cards')}<p>沒有符合條件的卡片</p><a class="btn primary" href="#gacha">${icon('gacha')}前往招募</a></div>`;
    grid.querySelectorAll<HTMLElement>('[data-inv]').forEach(b => b.addEventListener('click', () => openCardDetail(b.dataset.inv!, null)));
  } else {
    const defs = CARD_DATA.cards.filter(match);
    grid.innerHTML = defs.map(d => { const own = ownedDefs.has(d.id); return `<button class="ci ${own ? '' : 'locked'}" data-def="${d.id}"><img src="${cardImg(d.id)}" alt="${esc(d.title)}" loading="lazy">${own ? '' : `<span class="ci-lock">${icon('alert')}未取得</span>`}</button>`; }).join('');
    grid.querySelectorAll<HTMLElement>('[data-def]').forEach(b => b.addEventListener('click', () => openCardDetail(null, b.dataset.def!)));
  }
}

function openCardDetail(invId: string | null, defId: string | null) {
  const inv = invId ? Auth.inventory.find(i => i.id === invId) : null;
  const d = defOf(inv ? inv.card_def_id : defId!);
  if (!d) return;
  const ch = CHAR_BY_ID.get(d.characterId);
  const copies = Auth.inventory.filter(i => i.card_def_id === d.id).length;
  const st = inv ? cardStats(d, inv) : { smile: d.smile, pure: d.pure, cool: d.cool };
  const max = Math.max(st.smile, st.pure, st.cool);
  const bar = (k: string, v: number) => `<li><span class="sa a-${k}">${ATTR_LABEL[k]}</span><span class="sbar"><span style="width:${v / max * 100}%"></span></span><b>${v}</b></li>`;
  openSheet(`${d.rarity}・${d.title}`, `
    <div class="cd">
      <img class="cd-img" src="${copies ? cardFace(d.id) : cardImg(d.id)}" ${copies ? `data-face="${d.id}"` : ''} alt="">
      <div class="cd-info">
        <div class="row"><b class="rb r-${d.rarity}">${d.rarity}</b><span class="sa a-${d.attribute}">${ATTR_LABEL[d.attribute]}</span>${copies > 1 ? `<span class="tag">持有 ${copies} 張</span>` : ''}</div>
        <h3 class="cd-name"></h3><p class="hint cd-kana"></p><p class="cd-intro"></p>
        <ul class="stats">${bar('smile', st.smile)}${bar('pure', st.pure)}${bar('cool', st.cool)}</ul>
        ${inv ? growthHtml(inv, d) : ''}
        <ul class="kv">
          ${inv ? '' : `<li><span>等級上限</span><b>${d.maxLevel}（覺醒後 ${d.maxLevel + 10}）</b></li>`}
          <li><span>技能</span><b>${d.skill ? esc(d.skill.name) : '無'}</b></li>
          ${d.skill && !inv ? `<li class="wrap"><span></span><b class="small">${esc(skillText(d.skill))}</b></li>` : ''}
          <li><span>隊長技能</span><b>${esc(leaderText(d.leader))}</b></li>
          ${inv ? `<li><span>取得時間</span><b>${new Date(inv.obtained_at).toLocaleString('zh-TW', { hour12: false })}</b></li><li><span>取得方式</span><b>${inv.obtained_via === 'starter' ? '新玩家贈送' : inv.obtained_via === 'custom' ? '自創角色' : '招募'}</b></li>` : `<li><span>狀態</span><b>${copies ? '已取得' : '尚未取得'}</b></li>`}
        </ul>
        <div class="row">${inv ? `<button class="btn ghost ${inv.favorite ? 'on' : ''}" data-fv>${icon('heart')}${inv.favorite ? '已收藏' : '加入收藏'}</button>` : ''}${d.full && copies && !isArtifact() ? `<button class="btn ghost" data-full>${icon('cards')}完整插圖</button>` : ''}${copies ? `<button class="btn ghost" data-skin>${icon('editor')}編輯卡面</button>` : ''}${copies && Skins[d.id] && Skins[d.id].designId ? `<button class="btn ghost" data-unskin>恢復預設卡面</button>` : ''}</div>
        <p class="hint">按「編輯卡面」可以自由設計這張卡的外觀，不影響能力與技能。</p>
      </div>
    </div>`, (root) => {
    (root.querySelector('.cd-name') as HTMLElement).textContent = ch ? ch.name : '';
    if (inv) bindGrowth(root, inv, d, () => { sheetClose?.(); setTimeout(() => { const again = Auth.inventory.find(i => i.id === inv.id); openCardDetail(again ? again.id : null, d.id); if (currentRoute() === 'cards') pageCards(); }, 50); });
    (root.querySelector('.cd-kana') as HTMLElement).textContent = ch ? ch.kana : '';
    (root.querySelector('.cd-intro') as HTMLElement).textContent = ch ? ch.intro : '';
    root.querySelector('[data-full]')?.addEventListener('click', () => openFullArt(d.full, d.title));
    root.querySelector('[data-skin]')?.addEventListener('click', () => {
      const cur = Skins[d.id] && Skins[d.id].designId ? Designs.get(Skins[d.id].designId!) : null;
      sheetClose?.();
      if (cur && !cur.deleted) openDesign(cur.id); else startFromCard(d.id);
    });
    root.querySelector('[data-unskin]')?.addEventListener('click', async () => {
      if (!(await confirmDialog('恢復預設卡面', '這張卡片會換回原本的官方卡面，你的設計仍保留在卡片編輯器裡。', '恢復預設', false))) return;
      await setSkin(d.id, null); sheetClose?.(); toast('已恢復預設卡面', 'ok'); if (currentRoute() === 'cards') pageCards();
    });
    root.querySelector('[data-fv]')?.addEventListener('click', async e => {
      const b = e.currentTarget as HTMLElement;
      try { await Auth.setFavorite(inv.id, !inv.favorite); b.classList.toggle('on', inv.favorite); b.innerHTML = icon('heart') + (inv.favorite ? '已收藏' : '加入收藏'); if (currentRoute() === 'cards') pageCards(); }
      catch (er: any) { toast(er.message, 'err'); }
    });
  }, true);
}

/** full-size illustration viewer (tap anywhere to close) */
function openFullArt(src: string, title: string) {
  const w = document.createElement('div'); w.className = 'full-art'; w.setAttribute('role', 'dialog');
  w.innerHTML = `<div class="fa-load"><span class="spin"></span></div><img alt=""><button class="fa-x" aria-label="關閉">✕</button>`;
  const img = w.querySelector('img') as HTMLImageElement; img.alt = title;
  img.onload = () => w.classList.add('ok'); img.onerror = () => { toast('插圖載入失敗', 'err'); close(); };
  img.src = src;
  const close = () => { w.remove(); document.removeEventListener('keydown', key); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  w.addEventListener('click', close); document.addEventListener('keydown', key);
  document.body.appendChild(w);
}
