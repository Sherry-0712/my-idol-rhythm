// ===== PHASE 7: card growth, teams, skills in LIVE, custom idols =====
// Economy and growth (EXP, level, awakening, skill level, bond) are written only by the server (SQL functions).
// The client keeps the rules that turn those numbers into stats, and plays the skills during LIVE.

// ---------------- growth rules (mirror supabase/phase7.sql) ----------------
const cardExpToNext = (lv: number) => 8 + 2 * lv;
function maxLevelOf(def: any, inv?: any): number { return ((def && def.maxLevel) || 60) + (inv && inv.awakened ? 10 : 0); }
/** stats grow 50% from Lv.1 to the normal max level; awakening adds 10% */
function cardStats(def: any, inv?: any): { smile: number; pure: number; cool: number } {
  const lv = inv ? inv.level : 1;
  const f = (1 + 0.5 * (lv - 1) / Math.max(1, def.maxLevel - 1)) * (inv && inv.awakened ? 1.1 : 1);
  return { smile: Math.round(def.smile * f), pure: Math.round(def.pure * f), cool: Math.round(def.cool * f) };
}
/** skill level (1–8) raises the activation chance by 3 points and the effect by 15% per level */
function skillChance(sk: any, sl: number) { return Math.min(0.9, sk.chance + 0.03 * (sl - 1)); }
function skillPower(sl: number) { return 1 + 0.15 * (sl - 1); }
function skillEffectText(sk: any, sl: number): string {
  if (!sk) return '無技能';
  const p = skillPower(sl), trig = sk.trigger === 'notes' ? `每 ${sk.every} 個音符` : `每 ${sk.every} 秒`;
  const eff = sk.type === 'score_up' ? `分數 +${Math.round(sk.value * p)}`
    : sk.type === 'heal' ? `回復生命值 ${Math.round(sk.value * p * 10) / 10}`
      : sk.type === 'judgement' ? `${Math.round(sk.duration * p * 10) / 10} 秒內 GREAT 也算 PERFECT`
        : `${Math.round(sk.duration * p * 10) / 10} 秒內分數 +${Math.round(sk.value * 100)}%`;
  return `${trig}有 ${Math.round(skillChance(sk, sl) * 100)}% 機率：${eff}`;
}
const invById = (id: string | null) => id ? Auth.inventory.find(i => i.id === id) || null : null;
const defOfInv = (inv: any) => inv ? CARD_BY_ID.get(inv.card_def_id) || null : null;

// ---------------- custom idols (player-made, kept apart from the official roster) ----------------
const CUSTOM_SKILL: Record<string, any> = {
  smile: { type: 'score_up', name: '笑容加分', trigger: 'notes', every: 22, chance: 0.30, value: 220, duration: 0 },
  pure: { type: 'heal', name: '治癒微風', trigger: 'notes', every: 22, chance: 0.30, value: 3, duration: 0 },
  cool: { type: 'judgement', name: '專注', trigger: 'notes', every: 22, chance: 0.30, value: 0, duration: 2 },
};
/** a custom idol's card always has R-tier stats and a basic skill: the player picks only looks and attribute */
function customDefFor(c: any): any {
  const a = c.attribute || 'smile', total = 2400;
  const st: any = { smile: 0.2, pure: 0.2, cool: 0.2 }; st[a] = 0.6;
  return { id: 'custom:' + c.id, characterId: 'cc:' + c.id, rarity: 'R', attribute: a, title: '原創偶像',
    smile: Math.round(total * st.smile), pure: Math.round(total * st.pure), cool: Math.round(total * st.cool),
    maxLevel: 60, gachaWeight: 0, skill: { ...CUSTOM_SKILL[a] }, leader: null, custom: true, art: { tier: 1, wink: false, open: true } };
}
const Customs = {
  list: [] as any[],
  register() {
    CARD_DATA.characters = CARD_DATA.characters.filter(c => c.group !== 'custom');
    for (const k of [...CARD_BY_ID.keys()]) if (k.startsWith('custom:')) CARD_BY_ID.delete(k);
    for (const k of [...CHAR_BY_ID.keys()]) if (k.startsWith('cc:')) CHAR_BY_ID.delete(k);
    for (const c of this.list) {
      const color = /^#[0-9a-f]{6}$/i.test(c.theme_color || '') ? c.theme_color : '#ff8fc4';
      const ch = { id: 'cc:' + c.id, name: c.name, kana: '自創角色', attribute: c.attribute, color, intro: c.intro || '', group: 'custom', custom: c,
        art: { hair: 'long', hairColor: color, eye: shade(color, -0.35), skin: '#ffeade', acc: 'star', accColor: '#ffd75e' } };
      CHAR_BY_ID.set(ch.id, ch); CARD_DATA.characters.push(ch);
      CARD_BY_ID.set('custom:' + c.id, customDefFor(c));
    }
  },
  async load() {
    if (!Auth.sb || !Auth.user) return;
    const r = await Auth.sb.from('custom_characters').select('*').eq('player_id', Auth.user.id).order('created_at');
    if (r.error) throw r.error;
    this.list = r.data || []; this.register();
    await Local.put('kv', this.list, 'customs');
  },
  async loadCache() { const l = await Local.get<any[]>('kv', 'customs'); if (l) { this.list = l; this.register(); } },
};
async function assetBlob(path: string, cacheKey: string): Promise<Blob | null> {
  let b = await Local.get<Blob>('blobs', cacheKey);
  if (!b && Cloud.ready) {
    try { const r = await fetch(await Cloud.be!.url(path)); if (r.ok) { b = await r.blob(); await Local.put('blobs', b, cacheKey); } } catch (e) { console.warn(e); }
  }
  return b || null;
}
const pathKey = (p: string) => 'cc:' + p.split('/').pop();
/** picture for an image layer that uses a card's art (official art, or a custom idol's own picture) */
async function cardArtSrc(defId: string): Promise<string> {
  const def = CARD_BY_ID.get(defId);
  const c = def && def.custom ? CHAR_BY_ID.get(def.characterId)?.custom : null;
  if (c && c.image_path) { const b = await assetBlob(c.image_path, pathKey(c.image_path)); if (b) return URL.createObjectURL(b); }
  if (def && def.image) await ensureCardArt([defId], 8000);
  return cardArtUrl(defId);
}
function customDesign(c: any): Design {
  const color = /^#[0-9a-f]{6}$/i.test(c.theme_color || '') ? c.theme_color : '#ff8fc4';
  const [ac] = (ATTR_COLOR as any)[c.attribute] || ATTR_COLOR.smile;
  const images: Record<string, DesignImage> = {}; const layers: DLayer[] = [];
  layers.push(L({ type: 'fill', name: '背景', fill: { mode: 'linear', c1: shade(color, 0.7), c2: shade(color, 0.35), angle: 0 } }));
  if (c.background_path) { const id = pathKey(c.background_path); images[id] = { asset: c.background_path, w: 600, h: 800, mime: 'image/webp' }; layers.push(L({ type: 'image', name: '背景圖', src: { kind: 'upload', id }, fit: 'cover' })); }
  if (c.image_path) { const id = pathKey(c.image_path); images[id] = { asset: c.image_path, w: 600, h: 800, mime: 'image/webp' }; layers.push(L({ type: 'image', name: '角色圖', src: { kind: 'upload', id }, fit: 'cover' })); }
  layers.push(L({ type: 'deco', name: '名牌底板', shape: 'panel', color: '#fffaf5', x: 300, y: 708, w: 568, h: 128, opacity: 0.92 }));
  layers.push(L({ type: 'text', name: '卡片名稱', bind: 'title', text: '', font: 'round', size: 26, weight: 700, color: shade(ac, -0.35), align: 'left', x: 300, y: 682, w: 520, h: 40 }));
  layers.push(L({ type: 'text', name: '角色名稱', bind: 'name', text: '', font: 'round', size: 38, weight: 800, color: '#3f2f5c', align: 'left', x: 300, y: 730, w: 520, h: 52 }));
  layers.push(L({ type: 'frame', name: '框架', frame: { style: 'R', c1: color, c2: shade(color, 0.6), width: 19 } }));
  layers.push(L({ type: 'deco', name: '屬性徽章', shape: 'attr', attr: c.attribute, color: ac, x: 80, y: 80, w: 84, h: 84 }));
  layers.push(L({ type: 'text', name: '稀有度', bind: 'rarity', text: 'R', font: 'round', size: 60, weight: 900, color: shade(color, -0.4), stroke: { color: '#ffffff', width: 6 }, align: 'right', x: 470, y: 92, w: 200, h: 76 }));
  return { id: 'cc-' + c.id, name: c.name, template: 'R', baseDef: 'custom:' + c.id, layers, images, createdAt: 0, updatedAt: 0 };
}
const CustomFace = new Map<string, string>(); const CustomBusy = new Set<string>();
function customCardFace(defId: string): string {
  const def = CARD_BY_ID.get(defId);
  if (!def) return '';
  const c = CHAR_BY_ID.get(def.characterId)?.custom;
  const placeholder = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cardSvg(def));
  if (!c || (!c.image_path && !c.background_path) || !Cloud.ready) return placeholder;
  const key = defId + '@' + (c.updated_at || '');
  const hit = CustomFace.get(key); if (hit) return hit;
  if (!CustomBusy.has(key)) {
    CustomBusy.add(key);
    renderDesignBlob(customDesign(c), 1, defId).then(b => {
      const u = URL.createObjectURL(b); CustomFace.set(key, u);
      document.querySelectorAll<HTMLImageElement>(`img[data-face="${defId}"],img[data-card="${defId}"]`).forEach(i => { if (!Skins[defId] || !Skins[defId].designId || i.dataset.card) i.src = u; });
    }).catch(e => console.warn('custom card', e)).finally(() => CustomBusy.delete(key));
  }
  return placeholder;
}

// ---------------- teams ----------------
interface Team { id: string; name: string; slot_no: number; leader_slot: number; members: (string | null)[] }
const Teams = {
  list: [] as Team[],
  loaded: false,
  async load() {
    if (!Auth.sb || !Auth.user) return;
    const [t, m] = await Promise.all([
      Auth.sb.from('player_teams').select('*').eq('player_id', Auth.user.id).order('slot_no'),
      Auth.sb.from('team_members').select('*').eq('player_id', Auth.user.id),
    ]);
    if (t.error) throw t.error; if (m.error) throw m.error;
    this.list = (t.data || []).map((r: any) => ({ id: r.id, name: r.name, slot_no: r.slot_no, leader_slot: r.leader_slot ?? 4, members: new Array(9).fill(null) }));
    for (const r of m.data || []) { const tm = this.list.find(x => x.id === r.team_id); if (tm && r.slot >= 0 && r.slot < 9) tm.members[r.slot] = r.inventory_id; }
    this.loaded = true;
    await Local.put('kv', this.list, 'teams');
  },
  async loadCache() { const l = await Local.get<Team[]>('kv', 'teams'); if (l) { this.list = l; this.loaded = true; } },
  active(): Team | null { return this.list.find(t => t.id === State.settings.activeTeam) || this.list[0] || null; },
  async setActive(id: string) { await saveSettings({ activeTeam: id }); },
  check(r: any) { if (r.error) throw new Error(authErr(r.error)); return r.data; },
  async create(): Promise<Team> {
    const used = new Set(this.list.map(t => t.slot_no)); let n = 1; while (used.has(n)) n++;
    if (n > 5) throw new Error('最多 5 組隊伍');
    const row = this.check(await Auth.sb.from('player_teams').insert({ player_id: Auth.user.id, name: `TEAM ${n}`, slot_no: n, leader_slot: 4 }).select().single());
    await this.load();
    return this.list.find(t => t.id === row.id)!;
  },
  async rename(t: Team, name: string) { this.check(await Auth.sb.from('player_teams').update({ name }).eq('id', t.id)); t.name = name; await Local.put('kv', this.list, 'teams'); },
  async remove(t: Team) { this.check(await Auth.sb.from('player_teams').delete().eq('id', t.id)); await this.load(); },
  async setLeader(t: Team, slot: number) { this.check(await Auth.sb.from('player_teams').update({ leader_slot: slot }).eq('id', t.id)); t.leader_slot = slot; await Local.put('kv', this.list, 'teams'); },
  /** put a card in a slot; if it already sits in another slot of this team, the two swap */
  async setMember(t: Team, slot: number, invId: string | null) {
    const prev = t.members[slot], other = invId ? t.members.indexOf(invId) : -1;
    const del = (s: number) => Auth.sb.from('team_members').delete().eq('team_id', t.id).eq('slot', s);
    this.check(await del(slot)); if (other >= 0 && other !== slot) this.check(await del(other));
    const ins = (s: number, id: string) => Auth.sb.from('team_members').insert({ team_id: t.id, slot: s, inventory_id: id, player_id: Auth.user.id });
    if (invId) this.check(await ins(slot, invId));
    if (other >= 0 && other !== slot && prev) this.check(await ins(other, prev));
    await this.load();
  },
  /** strongest 9 cards for an attribute, leader = the best leader skill for it */
  async autoFill(t: Team, attr: string) {
    const ranked = [...Auth.inventory].map(inv => ({ inv, def: defOfInv(inv) })).filter(x => x.def)
      .map(x => ({ ...x, v: cardStats(x.def, x.inv)[attr] * (x.def.attribute === attr ? 1.1 : 1) })).sort((a, b) => b.v - a.v);
    const pick: any[] = [];
    const seen = new Set<string>();                         // one copy of each card per team
    for (const x of ranked) { if (pick.length >= 9) break; if (seen.has(x.def.id)) continue; seen.add(x.def.id); pick.push(x); }
    const lead = [...pick].sort((a, b) => ((b.def.leader && b.def.leader.attribute === attr ? b.def.leader.percent : 0) - (a.def.leader && a.def.leader.attribute === attr ? a.def.leader.percent : 0)) || b.v - a.v)[0];
    const order = [4, 3, 5, 2, 6, 1, 7, 0, 8];               // strongest in the middle, like a real formation
    const rest = pick.filter(x => x !== lead);
    const slots: (string | null)[] = new Array(9).fill(null);
    if (lead) slots[4] = lead.inv.id;
    rest.forEach((x, i) => slots[order[i + 1]] = x.inv.id);
    this.check(await Auth.sb.from('team_members').delete().eq('team_id', t.id));
    for (let s = 0; s < 9; s++) if (slots[s]) this.check(await Auth.sb.from('team_members').insert({ team_id: t.id, slot: s, inventory_id: slots[s], player_id: Auth.user.id }));
    if (t.leader_slot !== 4) await this.setLeader(t, 4);
    await this.load();
  },
};
interface TeamPower { attr: string; appeal: number; mult: number; perCard: (null | { inv: any; def: any; value: number })[]; leader: any; totals: { smile: number; pure: number; cool: number } }
/** team appeal for a song attribute: same-attribute cards +10%, the leader skill boosts its attribute */
function teamPower(t: Team | null, attr: string): TeamPower {
  const out: TeamPower = { attr, appeal: 0, mult: 1, perCard: [], leader: null, totals: { smile: 0, pure: 0, cool: 0 } };
  if (!t) return out;
  const leadInv = invById(t.members[t.leader_slot]); const leadDef = defOfInv(leadInv);
  out.leader = leadDef && leadDef.leader ? leadDef.leader : null;
  for (let s = 0; s < 9; s++) {
    const inv = invById(t.members[s]), def = defOfInv(inv);
    if (!inv || !def) { out.perCard.push(null); continue; }
    const st = cardStats(def, inv);
    out.totals.smile += st.smile; out.totals.pure += st.pure; out.totals.cool += st.cool;
    let v = st[attr] * (def.attribute === attr ? 1.1 : 1);
    if (out.leader && out.leader.attribute === attr) v *= 1 + out.leader.percent / 100;
    out.perCard.push({ inv, def, value: Math.round(v) }); out.appeal += v;
  }
  out.appeal = Math.round(out.appeal);
  out.mult = 1 + out.appeal / 40000;
  return out;
}
const ATTR_ZH: Record<string, string> = { smile: 'Smile', pure: 'Pure', cool: 'Cool' };

// ---------------- LIVE: skills ----------------
interface LiveSkill { slot: number; inv: any; def: any; sk: any; sl: number; next: number; fired: number }
interface LiveTeamCtx { team: Team; power: TeamPower; skills: LiveSkill[] }
function liveTeamContext(song: Song): LiveTeamCtx | null {
  if (!Auth.signedIn) return null;
  const t = Teams.active(); if (!t || !t.members.some(Boolean)) return null;
  const power = teamPower(t, song.attribute || 'smile');
  const skills: LiveSkill[] = [];
  power.perCard.forEach((c, slot) => { if (c && c.def.skill) skills.push({ slot, inv: c.inv, def: c.def, sk: c.def.skill, sl: c.inv.skill_level || 1, next: c.def.skill.every, fired: 0 }); });
  return { team: t, power, skills };
}

// ---------------- page: TEAM ----------------
let teamUI = { sel: '' as string, attr: 'smile' };
let teamInit: Promise<void> | null = null;
function teamNotice(): string | null {
  if (isArtifact()) return '隊伍需要卡片收藏，卡片收藏只在獨立部署版（Vercel）提供。';
  if (!Auth.configured()) return '隊伍需要帳號系統（請依 README 設定 Supabase）。';
  if (Auth.pending) return '';
  if (!Auth.signedIn) return 'login';
  return null;
}
async function pageTeam() {
  const head = `<header class="page-h"><div><p class="kicker">${icon('team')} TEAM</p><h1>隊伍編輯</h1></div></header>`;
  const n = teamNotice();
  if (n === '') { view().innerHTML = head + authWaitHtml(); return; }
  if (n === 'login') { view().innerHTML = head + `<div class="notice">${icon('team')}<div><b>登入後就能編成隊伍</b><p>最多 9 張卡片、5 組隊伍。隊伍的能力與技能會真正影響 LIVE 的分數、生命與判定。</p></div><a class="btn primary" href="#login">登入</a></div>`; return; }
  if (n) { view().innerHTML = head + `<div class="notice">${icon('alert')}<div><b>無法使用隊伍</b><p>${n}</p></div></div>`; return; }
  if (Auth.econReady) await Auth.econReady;
  if (currentRoute() !== 'team') return;
  if (!Teams.loaded || !Teams.list.length) {
    view().innerHTML = head + `<section class="panel"><p class="hint">${Teams.loaded ? '建立第一組隊伍中…' : '讀取隊伍中…'}</p></section>`;
    teamInit = teamInit || (async () => {
      if (!Teams.loaded) await Teams.load();
      if (!Teams.list.length) { const t = await Teams.create(); await Teams.autoFill(t, 'smile'); await Teams.setActive(t.id); }
    })().finally(() => { teamInit = null; });
    try { await teamInit; } catch (e: any) { toast(e.message, 'err'); }
  }
  renderTeam();
}
function renderTeam() {
  if (currentRoute() !== 'team') return;
  const t = Teams.list.find(x => x.id === teamUI.sel) || Teams.active() || Teams.list[0];
  if (!t) { view().innerHTML = `<p class="hint">沒有隊伍。</p>`; return; }
  teamUI.sel = t.id;
  const active = Teams.active();
  const pw = teamPower(t, teamUI.attr);
  const leadInv = invById(t.members[t.leader_slot]); const leadDef = defOfInv(leadInv);
  view().innerHTML = `
  <header class="page-h"><div><p class="kicker">${icon('team')} TEAM</p><h1>隊伍編輯</h1></div></header>
  <div class="tm-tabs">${Teams.list.map(x => `<button class="${x.id === t.id ? 'on' : ''}" data-tsel="${x.id}">${esc(x.name)}${active && x.id === active.id ? '<em>使用中</em>' : ''}</button>`).join('')}${Teams.list.length < 5 ? `<button data-tnew>${icon('plus')}新增</button>` : ''}</div>
  <section class="panel tm-panel">
    <div class="tm-head"><input class="tm-name" maxlength="20" aria-label="隊伍名稱">
      ${active && active.id === t.id ? `<span class="tag ok">${icon('check')}LIVE 使用中</span>` : `<button class="btn primary sm" data-tuse>${icon('live')}設為 LIVE 使用</button>`}</div>
    <div class="tm-grid">${t.members.map((id, s) => { const inv = invById(id), def = defOfInv(inv); return `<button class="tm-slot ${s === t.leader_slot ? 'lead' : ''} ${def ? 'a-' + def.attribute : ''}" data-slot="${s}">
      ${def ? `<img src="${cardFace(def.id)}" data-face="${esc(def.id)}" alt=""><span class="tm-lv">Lv.${inv.level}</span>` : `<span class="tm-empty">${icon('plus')}</span>`}
      ${s === t.leader_slot ? `<span class="tm-crown">隊長</span>` : ''}</button>`; }).join('')}</div>
    <div class="row wrap"><button class="btn ghost sm" data-auto>${icon('star')}自動編成（${ATTR_ZH[teamUI.attr]}）</button><button class="btn ghost sm danger" data-tdel ${Teams.list.length <= 1 ? 'disabled' : ''}>${icon('trash')}刪除隊伍</button></div>
  </section>
  <section class="panel">
    <header class="panel-h"><h2>總能力</h2><div class="seg">${['smile', 'pure', 'cool'].map(a => `<button data-attr="${a}" class="${teamUI.attr === a ? 'on' : ''}">${ATTR_ZH[a]}</button>`).join('')}</div></header>
    <ul class="kv">
      <li><span>Smile／Pure／Cool</span><b>${pw.totals.smile.toLocaleString()}／${pw.totals.pure.toLocaleString()}／${pw.totals.cool.toLocaleString()}</b></li>
      <li><span>${ATTR_ZH[teamUI.attr]} 歌曲戰力</span><b>${pw.appeal.toLocaleString()}</b></li>
      <li><span>LIVE 分數加成</span><b>+${Math.round((pw.mult - 1) * 100)}%</b></li>
      <li><span>隊長技能</span><b>${leadDef ? esc(leaderText(leadDef.leader)) + (leadDef.leader && leadDef.leader.attribute !== teamUI.attr ? '（對這個屬性無效）' : '') : '未設定'}</b></li>
    </ul>
    <p class="hint">屬性加成：與歌曲同屬性的卡片 +10%；隊長技能提升隊伍中所有卡片的該屬性。戰力每 400 點，LIVE 分數 +1%。歌曲的屬性可在 LIVE 準備畫面選擇。</p>
  </section>
  <section class="panel"><header class="panel-h"><h2>技能</h2></header>
    <ul class="tm-skills">${t.members.map((id, s) => { const inv = invById(id), def = defOfInv(inv); if (!def) return ''; return `<li><img src="${cardFace(def.id)}" data-face="${esc(def.id)}" alt=""><div><b></b><small>${def.skill ? `${esc(def.skill.name)} Lv.${inv.skill_level}・${esc(skillEffectText(def.skill, inv.skill_level))}` : '無技能'}</small></div></li>`; }).join('')}</ul>
  </section>`;
  const root = view();
  const nm = root.querySelector<HTMLInputElement>('.tm-name')!; nm.value = t.name;
  nm.addEventListener('change', async () => { const v = nm.value.trim().slice(0, 20); if (!v) { nm.value = t.name; return; } try { await Teams.rename(t, v); renderTeam(); } catch (e: any) { toast(e.message, 'err'); } });
  root.querySelectorAll<HTMLElement>('[data-tsel]').forEach(b => b.addEventListener('click', () => { teamUI.sel = b.dataset.tsel!; renderTeam(); }));
  root.querySelector('[data-tnew]')?.addEventListener('click', async () => { try { const n = await Teams.create(); teamUI.sel = n.id; renderTeam(); } catch (e: any) { toast(e.message, 'err'); } });
  root.querySelector('[data-tuse]')?.addEventListener('click', async () => { await Teams.setActive(t.id); toast(`LIVE 會使用「${t.name}」`, 'ok'); renderTeam(); });
  root.querySelector('[data-tdel]')?.addEventListener('click', async () => {
    if (!(await confirmDialog('刪除隊伍', `「${t.name}」會被刪除，卡片本身不受影響。`, '刪除'))) return;
    try { await Teams.remove(t); teamUI.sel = ''; renderTeam(); } catch (e: any) { toast(e.message, 'err'); }
  });
  root.querySelector('[data-auto]')!.addEventListener('click', async () => {
    if (t.members.some(Boolean) && !(await confirmDialog('自動編成', `會依 ${ATTR_ZH[teamUI.attr]} 屬性重新挑選最強的 9 張卡片，取代目前的成員。`, '自動編成', false))) return;
    try { await Teams.autoFill(t, teamUI.attr); toast('已自動編成', 'ok'); renderTeam(); } catch (e: any) { toast(e.message, 'err'); }
  });
  root.querySelectorAll<HTMLElement>('[data-attr]').forEach(b => b.addEventListener('click', () => { teamUI.attr = b.dataset.attr!; renderTeam(); }));
  root.querySelectorAll<HTMLElement>('[data-slot]').forEach(b => b.addEventListener('click', () => openSlot(t, +b.dataset.slot!)));
  root.querySelectorAll('.tm-skills li').forEach((li, i) => { const ids = t.members.filter(Boolean); const def = defOfInv(invById(ids[i] as string)); const b = li.querySelector('b'); if (b && def) b.textContent = `${CHAR_BY_ID.get(def.characterId)?.name || ''}・${def.title}`; });
}
function openSlot(t: Team, slot: number) {
  const cur = invById(t.members[slot]);
  if (!cur) { pickCard(t, slot); return; }
  const def = defOfInv(cur)!;
  openSheet(`${slot + 1} 號位`, `<div class="tm-cur"><img src="${cardFace(def.id)}" data-face="${esc(def.id)}" alt=""><div><b></b><p class="hint">Lv.${cur.level}／${maxLevelOf(def, cur)}${cur.awakened ? '・已覺醒' : ''}</p></div></div>
    <div class="ed-menu"><button class="btn primary block" data-chg>${icon('cards')}更換卡片</button>
    ${slot !== t.leader_slot ? `<button class="btn ghost block" data-lead>${icon('star')}設為隊長</button>` : ''}
    <button class="btn ghost block danger" data-out>移出隊伍</button></div>`, (root, close) => {
    root.querySelector('b')!.textContent = `${CHAR_BY_ID.get(def.characterId)?.name || ''}・${def.title}`;
    root.querySelector('[data-chg]')!.addEventListener('click', () => { close(); pickCard(t, slot); });
    root.querySelector('[data-lead]')?.addEventListener('click', async () => { close(); try { await Teams.setLeader(t, slot); renderTeam(); } catch (e: any) { toast(e.message, 'err'); } });
    root.querySelector('[data-out]')!.addEventListener('click', async () => { close(); try { await Teams.setMember(t, slot, null); renderTeam(); } catch (e: any) { toast(e.message, 'err'); } });
  });
}
function pickCard(t: Team, slot: number) {
  let attr = teamUI.attr;
  const draw = (root: HTMLElement) => {
    const list = Auth.inventory.map(inv => ({ inv, def: defOfInv(inv) })).filter(x => x.def)
      .map(x => ({ ...x, v: Math.round(cardStats(x.def, x.inv)[attr] * (x.def.attribute === attr ? 1.1 : 1)) })).sort((a, b) => b.v - a.v);
    // another copy of the same card already in a different slot → cannot be added
    const sameAt = (x: any) => t.members.findIndex((id, s) => s !== slot && id && id !== x.inv.id && defOfInv(invById(id))?.id === x.def.id);
    root.querySelector('[data-plist]')!.innerHTML = list.map(x => { const at = t.members.indexOf(x.inv.id), same = at < 0 ? sameAt(x) : -1;
      return `<button class="ed-pk ${at >= 0 ? 'tg' : ''} ${same >= 0 ? 'off' : ''}" data-inv="${x.inv.id}" ${same >= 0 ? 'disabled' : ''}><img src="${cardFace(x.def.id)}" data-face="${esc(x.def.id)}" alt="" loading="lazy"><small>${ATTR_ZH[attr]} ${x.v.toLocaleString()}・Lv.${x.inv.level}</small>${at >= 0 ? `<em class="o">${at + 1} 號位</em>` : same >= 0 ? `<em class="o">同卡在 ${same + 1} 號位</em>` : ''}</button>`; }).join('') || '<p class="hint">還沒有卡片。</p>';
    root.querySelectorAll<HTMLElement>('[data-inv]:not([disabled])').forEach(b => b.addEventListener('click', async () => {
      sheetClose?.(); try { await Teams.setMember(t, slot, b.dataset.inv!); renderTeam(); } catch (e: any) { toast(e.message, 'err'); }
    }));
  };
  openSheet(`選擇 ${slot + 1} 號位的卡片`, `<div class="seg wide">${['smile', 'pure', 'cool'].map(a => `<button data-pa="${a}" class="${a === attr ? 'on' : ''}">依 ${ATTR_ZH[a]} 排序</button>`).join('')}</div>
    <p class="hint">數字是該屬性能力（同屬性 +10%）。已在隊伍中的卡片會與這個位置交換；同一張卡片的複本不能同時編入。</p><div class="ed-pick" data-plist></div>`, root => {
    root.querySelectorAll<HTMLElement>('[data-pa]').forEach(b => b.addEventListener('click', () => { attr = b.dataset.pa!; root.querySelectorAll('[data-pa]').forEach(x => x.classList.toggle('on', x === b)); draw(root); }));
    draw(root);
  }, true);
}

// ---------------- card detail: growth ----------------
function growthHtml(inv: any, def: any): string {
  if (!inv) return '';
  const cap = maxLevelOf(def, inv), need = cardExpToNext(inv.level);
  const copies = Auth.inventory.filter(i => i.card_def_id === inv.card_def_id && i.id !== inv.id);
  const mats = copies.filter(i => !i.favorite);
  const charBond = Auth.inventory.filter(i => defOfInv(i)?.characterId === def.characterId).reduce((a, i) => a + (i.bond || 0), 0);
  return `<div class="gr">
    <div class="gr-lv"><b>Lv.${inv.level}</b><span>/ ${cap}</span>${inv.awakened ? '<em>已覺醒</em>' : ''}</div>
    <div class="gr-bar"><span style="width:${inv.level >= cap ? 100 : Math.round(inv.exp / need * 100)}%"></span></div>
    <small class="hint">${inv.level >= cap ? '已達等級上限' + (inv.awakened ? '' : '（覺醒後上限 +10）') : `EXP ${inv.exp} / ${need}・編入隊伍完成 LIVE 可獲得 EXP`}</small>
    <ul class="kv"><li><span>羈絆</span><b>${inv.bond || 0}（角色合計 ${charBond}）</b></li>
      <li><span>技能等級</span><b>${def.skill ? `Lv.${inv.skill_level} / 8` : '—'}</b></li>
      ${def.skill ? `<li class="wrap"><span></span><b class="small">${esc(skillEffectText(def.skill, inv.skill_level))}</b></li>` : ''}</ul>
    ${def.custom ? '<p class="hint">自創角色的卡片能力由遊戲規則決定（R 級），可以升級，但無法覺醒或提升技能。</p>' : `<div class="row wrap">
      <button class="btn ghost sm" data-up="awaken" ${!inv.awakened && mats.length ? '' : 'disabled'}>${icon('star')}覺醒</button>
      <button class="btn ghost sm" data-up="skill" ${def.skill && inv.skill_level < 8 && mats.length ? '' : 'disabled'}>${icon('bolt')}技能升級</button></div>
    <p class="hint">${copies.length ? `持有另外 ${copies.length} 張相同卡片${mats.length < copies.length ? '（收藏中的不會被使用）' : ''}。` : '重複抽到同一張卡時，'}第一張重複可用來覺醒（等級上限 +10、能力 +10%），之後可以提升技能等級；用掉的卡片會消失，羈絆會保留。</p>`}
  </div>`;
}
function bindGrowth(root: HTMLElement, inv: any, def: any, reopen: () => void) {
  root.querySelectorAll<HTMLElement>('[data-up]').forEach(b => b.addEventListener('click', async () => {
    const kind = b.dataset.up as 'awaken' | 'skill';
    const mats = Auth.inventory.filter(i => i.card_def_id === inv.card_def_id && i.id !== inv.id && !i.favorite).sort((a, c) => a.level - c.level || a.bond - c.bond);
    const mat = mats[0]; if (!mat) return;
    const inTeam = Teams.list.filter(t => t.members.includes(mat.id)).map(t => t.name);
    if (!(await confirmDialog(kind === 'awaken' ? '覺醒' : '技能升級', `會使用 1 張相同的卡片（Lv.${mat.level}${inTeam.length ? `，目前在「${inTeam.join('、')}」中` : ''}），用掉的卡片會消失。`, kind === 'awaken' ? '覺醒' : '升級', false))) return;
    b.setAttribute('disabled', '');
    try { await Auth.upgradeCard(kind, inv.id, mat.id); toast(kind === 'awaken' ? '覺醒完成！' : '技能等級提升！', 'ok'); reopen(); }
    catch (e: any) { toast(e.message, 'err'); b.removeAttribute('disabled'); }
  }));
}

// ---------------- page: CREATOR (custom idols) ----------------
async function pageCreator() {
  const head = `<header class="page-h"><div><p class="kicker">${icon('profile')} CHARACTER CREATOR</p><h1>自創角色</h1></div>${Auth.signedIn && Customs.list.length < 12 ? `<button class="btn primary" data-cnew>${icon('plus')}新增角色</button>` : ''}</header>`;
  const n = teamNotice();
  if (n === '') { view().innerHTML = head + authWaitHtml(); return; }
  if (n === 'login') { view().innerHTML = head + `<div class="notice">${icon('profile')}<div><b>登入後就能創造自己的偶像</b><p>設定名字、介紹、屬性、代表色與圖片，自創角色會變成一張可以編進隊伍的卡片。</p></div><a class="btn primary" href="#login">登入</a></div>`; return; }
  if (n) { view().innerHTML = head + `<div class="notice">${icon('alert')}<div><b>無法使用自創角色</b><p>${n.replace('隊伍', '自創角色')}</p></div></div>`; return; }
  const L2 = Customs.list;
  view().innerHTML = head + `<p class="hint">自創角色與遊戲內建角色分開保存。每位自創角色會得到一張 R 級卡片，能力由遊戲規則決定，不能自訂數值。最多 12 位（目前 ${L2.length} 位）。</p>
    ${L2.length ? `<div class="cc-grid">${L2.map(c => `<button class="cc-item" data-cc="${c.id}"><img data-card="custom:${c.id}" src="${cardImg('custom:' + c.id)}" alt=""><b></b><small>${ATTR_ZH[c.attribute]}</small></button>`).join('')}</div>`
      : `<section class="panel empty-ed">${icon('profile')}<h2>還沒有自創角色</h2><button class="btn primary" data-cnew>${icon('plus')}建立第一位</button></section>`}`;
  L2.forEach(c => { const el = view().querySelector(`[data-cc="${c.id}"]`)!; el.querySelector('b')!.textContent = c.name; el.addEventListener('click', () => openCreator(c)); });
  view().querySelectorAll('[data-cnew]').forEach(b => b.addEventListener('click', () => openCreator(null)));
}
function openCreator(c: any | null) {
  const files: Record<string, Blob | null> = { avatar: null, image: null, background: null };
  const clear: Record<string, boolean> = { avatar: false, image: false, background: false };
  const imgField = (k: string, label: string, hint: string) => `<div class="cc-img"><span class="cc-prev" data-prev="${k}"></span><div><b>${label}</b><small class="hint">${hint}</small>
    <div class="row"><label class="btn ghost sm">${icon('upload')}選擇圖片<input type="file" accept="image/png,image/jpeg,image/webp" hidden data-file="${k}"></label><button class="btn ghost sm" data-clr="${k}">移除</button></div></div></div>`;
  openSheet(c ? '編輯自創角色' : '新增自創角色', `
    <label class="fld"><span>角色名稱（1–24 字）</span><input data-f="name" maxlength="24"></label>
    <label class="fld"><span>角色介紹（500 字以內）</span><textarea data-f="intro" maxlength="500" rows="3"></textarea></label>
    <div class="fld"><span>屬性</span><div class="seg wide">${['smile', 'pure', 'cool'].map(a => `<button data-ca="${a}">${ATTR_ZH[a]}</button>`).join('')}</div></div>
    <label class="fld"><span>代表色</span><input type="color" data-f="color" class="cc-color"></label>
    ${imgField('avatar', '角色頭像', '正方形，會裁成 256×256')}
    ${imgField('image', '角色圖片', '卡面用，建議直式 3:4')}
    ${imgField('background', '角色背景', '卡面背景，建議直式 3:4')}
    <p class="hint">卡片能力固定為 R 級，技能依屬性決定：Smile 加分、Pure 回復、Cool 判定。儲存後可到卡片編輯器設計專屬卡面。</p>
    <div class="err" data-err hidden></div>
    <button class="btn primary block big" data-save>${icon('check')}${c ? '儲存' : '建立角色'}</button>
    ${c ? `<div class="row wrap" style="margin-top:10px"><button class="btn ghost" data-design>${icon('editor')}設計卡面</button><button class="btn ghost danger" data-del>${icon('trash')}刪除角色</button></div>` : ''}`, (root, close) => {
    const f = (k: string) => root.querySelector<any>(`[data-f="${k}"]`);
    f('name').value = c ? c.name : ''; f('intro').value = c ? c.intro || '' : ''; f('color').value = c && c.theme_color ? c.theme_color : '#ff8fc4';
    let attr = c ? c.attribute : 'smile';
    const paintAttr = () => root.querySelectorAll<HTMLElement>('[data-ca]').forEach(b => b.classList.toggle('on', b.dataset.ca === attr));
    root.querySelectorAll<HTMLElement>('[data-ca]').forEach(b => b.addEventListener('click', () => { attr = b.dataset.ca!; paintAttr(); })); paintAttr();
    const path = (k: string) => c ? c[k === 'avatar' ? 'avatar_path' : k === 'image' ? 'image_path' : 'background_path'] : null;
    const showPrev = async (k: string) => {
      const el = root.querySelector<HTMLElement>(`[data-prev="${k}"]`)!;
      const blob = files[k] || (!clear[k] && path(k) ? await assetBlob(path(k), pathKey(path(k))) : null);
      el.innerHTML = blob ? `<img src="${URL.createObjectURL(blob)}" alt="">` : icon('image');
    };
    ['avatar', 'image', 'background'].forEach(k => {
      showPrev(k);
      root.querySelector<HTMLInputElement>(`[data-file="${k}"]`)!.addEventListener('change', async e => {
        const file = (e.target as HTMLInputElement).files?.[0]; if (!file) return;
        if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { toast('請選擇 PNG／JPG／WebP 圖片', 'err'); return; }
        if (file.size > 20 * 1024 * 1024) { toast('圖片超過 20 MB', 'err'); return; }
        try { files[k] = k === 'avatar' ? await squareImage(file, 256) : (await shrinkImage(file, 1400)).blob; clear[k] = false; showPrev(k); }
        catch (er: any) { toast('無法讀取圖片：' + er.message, 'err'); }
      });
      root.querySelector(`[data-clr="${k}"]`)!.addEventListener('click', () => { files[k] = null; clear[k] = true; showPrev(k); });
    });
    const errEl = root.querySelector<HTMLElement>('[data-err]')!;
    root.querySelector('[data-save]')!.addEventListener('click', async e => {
      const btn = e.currentTarget as HTMLButtonElement;
      const name = f('name').value.trim(), intro = f('intro').value.trim(), color = f('color').value;
      if (!name) { errEl.hidden = false; errEl.textContent = '請輸入角色名稱'; return; }
      btn.disabled = true; errEl.hidden = true;
      try {
        const row: any = { name, intro: intro || null, attribute: attr, theme_color: color };
        const old: string[] = [];
        for (const k of ['avatar', 'image', 'background']) {
          const col = k === 'avatar' ? 'avatar_path' : k === 'image' ? 'image_path' : 'background_path';
          if (files[k]) { row[col] = await Cloud.be!.upload(files[k]!, 'design', files[k]!.type || 'image/jpeg'); await Local.put('blobs', files[k], pathKey(row[col])); if (path(k)) old.push(path(k)); }
          else if (clear[k]) { row[col] = null; if (path(k)) old.push(path(k)); }
        }
        if (c) { const r = await Auth.sb.from('custom_characters').update(row).eq('id', c.id); if (r.error) throw new Error(authErr(r.error)); }
        else { const r = await Auth.sb.from('custom_characters').insert({ ...row, player_id: Auth.user.id }).select().single(); if (r.error) throw new Error(authErr(r.error)); }
        for (const p of old) { try { await Cloud.be!.remove(p); } catch { } }
        await Auth.refreshEconomy(); State.emit();
        close(); toast(c ? '已儲存' : `已建立「${name}」，並獲得她的卡片`, 'ok'); if (currentRoute() === 'creator') pageCreator();
      } catch (er: any) { btn.disabled = false; errEl.hidden = false; errEl.textContent = '儲存失敗：' + (er.message || er); }
    });
    root.querySelector('[data-design]')?.addEventListener('click', () => { close(); startFromCard('custom:' + c.id); });
    root.querySelector('[data-del]')?.addEventListener('click', async () => {
      if (!(await confirmDialog('刪除自創角色', `「${c.name}」和她的卡片會被刪除，也會從所有隊伍中移除。這個動作無法復原。`, '刪除'))) return;
      const r = await Auth.sb.from('custom_characters').delete().eq('id', c.id);
      if (r.error) { toast(authErr(r.error), 'err'); return; }
      for (const p of [c.avatar_path, c.image_path, c.background_path]) if (p) { try { await Cloud.be!.remove(p); } catch { } }
      await Auth.refreshEconomy(); await Teams.load(); State.emit();
      close(); toast('已刪除', 'ok'); pageCreator();
    });
  }, true);
}
