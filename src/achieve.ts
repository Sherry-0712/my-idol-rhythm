// ===== PHASE 9: achievements & play records =====
// Achievements without a reward are checked on this device (from plays, songs, designs) and synced as a doc.
// Achievements that pay 星晶 are checked again by the server (claim_achievement) from data the player cannot write.

interface AchDef { id: string; group: string; title: string; desc: string; reward: number; goal: number; sort: number }
const ACH: AchDef[] = ((CARD_DATA as any).achievements || []).slice().sort((a: AchDef, b: AchDef) => a.sort - b.sort);
const ACH_GROUP: Record<string, string> = { play: '遊玩', music: '歌曲', live: '帳號 LIVE', cards: '收藏與養成', create: '創作' };

const Ach = {
  local: {} as Record<string, number>,          // device-checked unlocks: id → time
  claimed: new Map<string, number>(),           // server-checked achievements already paid: id → time
  server: {} as Record<string, number>,         // server progress numbers (read-only)
  notified: new Set<string>(),
  ready: false,
  async loadLocal() { this.local = (await Local.get<Record<string, number>>('kv', 'achievements')) || {}; this.ready = true; },
  async loadServer() {
    if (!Auth.signedIn || !Auth.sb) return;
    const [pr, cl] = await Promise.all([Auth.sb.rpc('my_achievement_progress'), Auth.sb.from('player_achievements').select('*').eq('player_id', Auth.user.id)]);
    if (!pr.error && pr.data) this.server = pr.data;
    if (!cl.error) { this.claimed = new Map((cl.data || []).map((r: any) => [r.achievement_id, Date.parse(r.unlocked_at) || Date.now()])); }
  },
  /** current progress towards an achievement (device data, or the server's numbers when known) */
  progress(a: AchDef): number {
    const plays = [...State.plays.values()];
    const inv = Auth.signedIn ? Auth.inventory : [];
    switch (a.id) {
      case 'first_clear': return plays.filter(r => !r.failed).length;
      case 'first_fc': return plays.filter(r => r.fc).length;
      case 'first_pfc': return plays.filter(r => r.pfc).length;
      case 'rank_s': return plays.filter(r => !r.failed && r.rank === 'S').length;
      case 'expert_clear': return plays.filter(r => !r.failed && r.difficulty === 'expert').length;
      case 'plays_10': case 'plays_50': case 'plays_200': return plays.length;
      case 'songs_5': return new Set(plays.map(r => r.songId)).size;
      case 'score_10m': return plays.reduce((s, r) => s + (r.score || 0), 0);
      case 'first_upload': return [...State.songs.values()].filter(s => s.source === 'upload').length;
      case 'first_youtube': return [...State.songs.values()].filter(s => s.source === 'youtube').length;
      case 'songs_10': return State.visibleSongs().length;
      case 'first_design': return liveDesigns().length;
      case 'first_skin': return Object.values(Skins).filter(s => s.designId).length;
    }
    return Math.max(this.server[a.id] || 0, this.estimate(a.id, inv));
  },
  /** device-side estimate for server-checked achievements (the server re-checks before paying) */
  estimate(id: string, inv: any[]): number {
    switch (id) {
      case 'first_ur': return inv.filter(i => CARD_BY_ID.get(i.card_def_id)?.rarity === 'UR' && !i.custom_character_id).length;
      case 'cards_10': case 'cards_30': return inv.length;
      case 'catalog_18': return new Set(inv.filter(i => !i.custom_character_id).map(i => i.card_def_id)).size;
      case 'first_awaken': return inv.filter(i => i.awakened).length;
      case 'first_skill_up': return inv.filter(i => i.skill_level > 1).length;
      case 'card_lv_max': return inv.filter(i => { const d = CARD_BY_ID.get(i.card_def_id); return d && i.level >= maxLevelOf(d, i); }).length;
      case 'full_team': return Math.max(0, ...Teams.list.map(t => t.members.filter(Boolean).length));
      case 'first_custom': return Customs.list.length;
    }
    return 0;
  },
  state(a: AchDef): 'done' | 'claim' | 'todo' {
    if (a.reward > 0) return this.claimed.has(a.id) ? 'done' : this.progress(a) >= a.goal ? 'claim' : 'todo';
    return this.local[a.id] ? 'done' : 'todo';
  },
  /** unlock device-checked achievements whose condition is met; tell the player once about rewards to claim */
  async check() {
    if (!this.ready) return;
    let changed = false; const fresh: AchDef[] = [];
    for (const a of ACH) {
      if (a.reward > 0) {
        if (Auth.signedIn && !this.claimed.has(a.id) && this.progress(a) >= a.goal && !this.notified.has(a.id)) { this.notified.add(a.id); fresh.push(a); }
        continue;
      }
      if (!this.local[a.id] && this.progress(a) >= a.goal) { this.local = { ...this.local, [a.id]: Date.now() }; changed = true; fresh.push(a); }
    }
    if (changed) { await Local.put('kv', this.local, 'achievements'); await Sync.enqueue('achievements'); }
    if (fresh.length) {
      const a = fresh[0];
      toast(fresh.length > 1 ? `達成 ${fresh.length} 個成就！` : a.reward > 0 ? `成就「${a.title}」達成，可以領取 ${a.reward} 星晶` : `成就解鎖：${a.title}`, 'ok');
    }
  },
  async claim(a: AchDef) {
    const r = await Auth.sb.rpc('claim_achievement', { p_id: a.id });
    if (r.error) throw new Error(authErr(r.error));
    if (r.data && r.data.granted) { this.claimed.set(a.id, Date.now()); if (Auth.profile) Auth.profile.gems = r.data.gems; State.emit(); return r.data; }
    if (r.data && r.data.reason === 'not_met') { await this.loadServer(); throw new Error(`還沒達成（${r.data.progress} / ${r.data.goal}）`); }
    if (r.data && r.data.reason === 'already') { this.claimed.set(a.id, Date.now()); return r.data; }
    throw new Error('無法領取');
  },
};
async function mergeAchievements(r: any) {
  const remote: Record<string, number> = (r && r.map) || {};
  let changed = false, push = false; const m = { ...Ach.local };
  for (const [k, t] of Object.entries(remote)) if (!m[k] || t < m[k]) { m[k] = t; changed = true; }
  for (const k of Object.keys(m)) if (!remote[k]) push = true;
  if (changed) { Ach.local = m; await Local.put('kv', m, 'achievements'); }
  if (push) await Sync.enqueue('achievements');
}
let achTimer: any = 0;
function scheduleAchCheck() {
  clearTimeout(achTimer);
  achTimer = setTimeout(() => { if (document.body.classList.contains('in-live')) scheduleAchCheck(); else Ach.check(); }, 900);   // never pop up during a LIVE
}

// ---------------- page: ACHIEVEMENTS ----------------
async function pageAchievements() {
  if (Auth.econReady) await Auth.econReady;
  if (Auth.signedIn) { try { await Ach.loadServer(); } catch (e) { console.warn(e); } }
  if (currentRoute() !== 'achievements') return;
  renderAchievements();
}
function renderAchievements() {
  const done = ACH.filter(a => Ach.state(a) === 'done').length, claim = ACH.filter(a => Ach.state(a) === 'claim');
  const groups = [...new Set(ACH.map(a => a.group))];
  view().innerHTML = `
  <header class="page-h"><div><p class="kicker">${icon('trophy')} ACHIEVEMENTS</p><h1>成就</h1></div></header>
  <section class="panel ach-sum">
    <div><b>${done}</b><span>/ ${ACH.length} 已達成</span></div>
    <span class="bar"><span style="width:${Math.round(done / Math.max(1, ACH.length) * 100)}%"></span></span>
    ${claim.length ? `<button class="btn primary sm" data-all>${icon('gem')}全部領取（${claim.reduce((s, a) => s + a.reward, 0)} 星晶）</button>` : ''}
  </section>
  <p class="hint">有星晶獎勵的成就由伺服器確認條件後才發放${Auth.signedIn ? '' : '，需要登入'}；其他成就記錄在你的存檔，會跨裝置同步。</p>
  ${groups.map(g => `<section class="panel"><header class="panel-h"><h2>${ACH_GROUP[g] || g}</h2></header><ul class="ach-list">${ACH.filter(a => a.group === g).map(a => {
    const st = Ach.state(a), cur = Math.min(a.goal, Ach.progress(a)), when = a.reward > 0 ? Ach.claimed.get(a.id) : Ach.local[a.id];
    return `<li class="ach ${st}"><span class="ach-ic">${icon(st === 'done' ? 'check' : 'trophy')}</span>
      <div class="ach-m"><b>${esc(a.title)}</b><small>${esc(a.desc)}</small>
        ${st === 'done' ? `<small class="ach-when">${when ? fmtDate(when) + ' 達成' : '已達成'}</small>` : a.goal > 1 ? `<span class="bar"><span style="width:${Math.round(cur / a.goal * 100)}%"></span></span><small>${cur.toLocaleString()} / ${a.goal.toLocaleString()}</small>` : ''}</div>
      <div class="ach-r">${a.reward ? `<span class="ach-gem">${icon('gem')}${a.reward}</span>` : ''}
        ${st === 'claim' ? `<button class="btn primary sm" data-claim="${a.id}">領取</button>` : st === 'done' && a.reward ? '<small>已領取</small>' : a.reward && !Auth.signedIn ? '<small>需登入</small>' : ''}</div></li>`;
  }).join('')}</ul></section>`).join('')}`;
  const root = view();
  root.querySelectorAll<HTMLElement>('[data-claim]').forEach(b => b.addEventListener('click', async () => {
    const a = ACH.find(x => x.id === b.dataset.claim)!; b.setAttribute('disabled', '');
    try { const r = await Ach.claim(a); toast(`獲得 ${r.amount || a.reward} 星晶`, 'ok'); renderAchievements(); }
    catch (e: any) { toast(e.message, 'err'); b.removeAttribute('disabled'); }
  }));
  root.querySelector('[data-all]')?.addEventListener('click', async e => {
    (e.currentTarget as HTMLElement).setAttribute('disabled', ''); let sum = 0;
    for (const a of ACH.filter(x => Ach.state(x) === 'claim')) { try { const r = await Ach.claim(a); sum += r.amount || 0; } catch (er: any) { toast(`${a.title}：${er.message}`, 'err'); } }
    if (sum) toast(`獲得 ${sum} 星晶`, 'ok');
    renderAchievements();
  });
}

// ---------------- profile: achievements summary & play records ----------------
let recordsAll = false;
function profileExtrasHtml(): string {
  const done = ACH.filter(a => Ach.state(a) === 'done').length, claim = ACH.filter(a => Ach.state(a) === 'claim').length;
  const recent = [...State.plays.values()].sort((a, b) => b.playedAt - a.playedAt);
  const shown = recent.slice(0, recordsAll ? 100 : 10);
  return `
  <section class="panel">
    <header class="panel-h"><h2>成就</h2><a class="btn ghost sm" href="#achievements">${icon('trophy')}查看全部</a></header>
    <div class="ach-sum"><div><b>${done}</b><span>/ ${ACH.length} 已達成</span></div><span class="bar"><span style="width:${Math.round(done / Math.max(1, ACH.length) * 100)}%"></span></span>${claim ? `<span class="tag">${claim} 個可領取</span>` : ''}</div>
    <div class="ach-chips">${ACH.filter(a => Ach.state(a) === 'done').slice(-6).map(a => `<span class="chip">${icon('trophy')}${esc(a.title)}</span>`).join('') || '<p class="hint">完成歌曲、收集卡片、創作卡面都能達成成就。</p>'}</div>
  </section>
  <section class="panel">
    <header class="panel-h"><h2>成績紀錄</h2><small class="hint">共 ${recent.length} 筆</small></header>
    ${shown.length ? `<ul class="rec-list">${shown.map(r => `<li><span class="rk r-${esc(r.rank)}">${r.failed ? 'F' : esc(r.rank)}</span>
      <div><b data-rt="${esc(r.id)}"></b><small>${DIFF_LABEL[r.difficulty as Difficulty] || r.difficulty}・${fmtDate(r.playedAt)}${r.team ? '・' + ATTR_ZH[r.team.attr] + ' 隊伍 +' + r.team.bonus + '%' : ''}</small></div>
      <div class="rec-s"><b>${(r.score || 0).toLocaleString()}</b><small>${r.pfc ? 'PERFECT FC' : r.fc ? 'FULL COMBO' : r.failed ? 'FAILED' : r.accuracy.toFixed(1) + '%'}</small></div></li>`).join('')}</ul>
      ${recent.length > 10 ? `<button class="btn ghost sm" data-more-rec>${recordsAll ? '收起' : '顯示更多（最多 100 筆）'}</button>` : ''}` : '<p class="hint">還沒有遊玩紀錄。</p>'}
  </section>`;
}
function bindProfileExtras(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('[data-rt]').forEach(el => { const r = State.plays.get(el.dataset.rt!); el.textContent = r ? (State.songs.get(r.songId)?.title || r.songTitle || '已刪除的歌曲') : ''; });
  root.querySelector('[data-more-rec]')?.addEventListener('click', () => { recordsAll = !recordsAll; renderRoute(true); });
}
