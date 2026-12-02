// ===== Accounts & trusted economy (standalone edition, Supabase) =====
// The public anon key is safe in the browser; every economy change goes through SECURITY DEFINER functions.
declare const MIR_CONFIG: any;
const CONFIG: { supabaseUrl?: string; supabaseAnonKey?: string } = typeof MIR_CONFIG !== 'undefined' ? MIR_CONFIG : {};
const SUPABASE_CDN = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js',
  'https://unpkg.com/@supabase/supabase-js@2.45.4/dist/umd/supabase.js',
];
const AUTH_ERR: Record<string, string> = {
  'Invalid login credentials': '電子郵件或密碼錯誤',
  'Email not confirmed': '這個帳號還沒完成電子郵件驗證，請先到信箱點擊驗證連結',
  'User already registered': '這個電子郵件已經註冊過了，請直接登入',
  'Password should be at least 6 characters': '密碼至少需要 6 個字元',
  'insufficient gems': '星晶不足',
  'not authenticated': '請先登入',
  'card pool empty: run seed.sql': '卡池是空的：請在 Supabase 執行 seed.sql',
  'Email rate limit exceeded': '寄信次數太多，請稍後再試（Supabase 免費寄信每小時有上限）',
  'For security purposes, you can only request this once every 60 seconds': '為了安全，每 60 秒只能寄送一次',
};
function authErr(e: any): string {
  const m = (e && (e.message || e.error_description)) || String(e);
  for (const k of Object.keys(AUTH_ERR)) if (m.includes(k)) return AUTH_ERR[k];
  return m;
}

const Auth = {
  sb: null as any,
  user: null as any,
  status: 'off' as 'off' | 'loading' | 'guest' | 'signed_in' | 'error',
  error: '',
  profile: null as any,          // server-side player_profiles row (gems, free pulls…)
  inventory: [] as any[],
  econReady: null as Promise<void> | null,   // resolves once cards and teams are loaded after sign-in        // owned cards
  configured(): boolean { return !isArtifact() && !!(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey); },
  get signedIn(): boolean { return this.status === 'signed_in'; },
  /** session restore still in progress (page just loaded) — don't show the guest UI yet */
  get pending(): boolean { return this.configured() && (this.status === 'off' || this.status === 'loading'); },

  async loadLib(): Promise<any> {
    const w = window as any;
    if (w.supabase && w.supabase.createClient) return w.supabase;
    for (const src of SUPABASE_CDN) {
      const ok = await new Promise<boolean>(res => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = () => res(true); s.onerror = () => res(false); document.head.appendChild(s); });
      if (ok && w.supabase && w.supabase.createClient) return w.supabase;
    }
    throw new Error('無法載入帳號系統，請檢查網路連線');
  },

  async init() {
    if (!this.configured()) { this.status = 'off'; return; }
    this.status = 'loading'; State.emit();
    await this.loadCache();
    try {
      const lib = await this.loadLib();
      this.sb = lib.createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } });
      this.urlMessages();
      // Supabase advises not to await its own calls inside this callback
      this.sb.auth.onAuthStateChange((event: string, session: any) => { setTimeout(() => this.onChange(event, session), 0); });
      const { data } = await this.sb.auth.getSession();
      if (data && data.session) await this.becomeSignedIn(data.session.user);
      else { this.status = 'guest'; State.emit(); }
    } catch (e: any) { this.status = 'error'; this.error = authErr(e); State.emit(); }
  },

  /** messages Supabase puts in the URL after an email link (expired link etc.) */
  urlMessages() {
    const h = new URLSearchParams(location.hash.replace(/^#/, ''));
    if (h.get('error_description')) { toast(decodeURIComponent(h.get('error_description')!.replace(/\+/g, ' ')).includes('expired') ? '驗證連結已過期，請重新寄送' : '連結無效：' + h.get('error_description'), 'err'); history.replaceState(null, '', location.pathname + location.search); }
  },
  cleanTokenHash() { if (/access_token|refresh_token|type=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search + '#home'); },

  async onChange(event: string, session: any) {
    if (event === 'PASSWORD_RECOVERY') {
      this.cleanTokenHash();
      if (session) await this.becomeSignedIn(session.user, true);
      if (currentRoute() !== 'profile') go('profile');
      setTimeout(openNewPasswordSheet, 200);              // after the route change, which closes open sheets
      return;
    }
    if (event === 'SIGNED_IN' && session && (!this.user || this.user.id !== session.user.id)) await this.becomeSignedIn(session.user);
    else if (event === 'USER_UPDATED' && session) { this.user = session.user; State.emit(); }
    else if (event === 'SIGNED_OUT') { this.user = null; this.profile = null; this.inventory = []; Cloud.be = null; this.status = 'guest'; Sync.setStatus('local'); State.emit(); }
  },

  async becomeSignedIn(user: any, recovery = false) {
    const first = !this.user;
    let econDone: () => void = () => { };
    this.econReady = new Promise<void>(r => econDone = r);       // pages that need cards wait for this
    this.user = user; this.status = 'signed_in';
    this.cleanTokenHash();
    Cloud.be = supabaseBackend(this.sb, user.id);
    State.account = { id: user.id, name: user.email || '' };
    State.emit();
    try { await this.refreshEconomy(); } catch (e) { console.warn(e); }
    try { await Teams.load(); } catch (e) { console.warn('teams', e); }
    try { await Ach.loadServer(); } catch (e) { console.warn('achievements', e); }
    econDone();
    State.emit();
    Sync.full();
    if (first) this.claimDaily();
    if (currentRoute() === 'login' && !recovery) go('home');
  },

  async refreshEconomy() {
    if (!this.sb || !this.user) return;
    try { await Customs.load(); } catch (e) { console.warn('custom idols', e); }
    const p = await this.sb.from('player_profiles').select('*').eq('player_id', this.user.id).maybeSingle();
    if (p.error) throw p.error;
    this.profile = p.data;
    const inv: any[] = [];
    for (let from = 0; ; from += 1000) {
      const r = await this.sb.from('player_inventory').select('*').eq('player_id', this.user.id).order('obtained_at', { ascending: false }).range(from, from + 999);
      if (r.error) throw r.error;
      inv.push(...(r.data || []));
      if (!r.data || r.data.length < 1000) break;
    }
    for (const it of inv) if (it.custom_character_id) it.card_def_id = 'custom:' + it.custom_character_id;   // local view only
    this.inventory = inv;
    await Local.put('kv', { uid: this.user.id, profile: this.profile, inventory: inv, at: Date.now() }, 'econ');
    State.emit();
  },
  async loadCache() {          // offline: show the last known collection
    const c = await Local.get<any>('kv', 'econ');
    if (c) { this.profile = c.profile; this.inventory = c.inventory || []; }
    await Customs.loadCache(); await Teams.loadCache();
  },

  async signUp(email: string, password: string): Promise<{ confirm: boolean }> {
    const r = await this.sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
    if (r.error) throw new Error(authErr(r.error));
    if (r.data && r.data.user && Array.isArray(r.data.user.identities) && r.data.user.identities.length === 0) throw new Error(AUTH_ERR['User already registered']);
    return { confirm: !r.data.session };
  },
  async signIn(email: string, password: string) {
    const r = await this.sb.auth.signInWithPassword({ email, password });
    if (r.error) throw new Error(authErr(r.error));
  },
  async resendConfirm(email: string) {
    const r = await this.sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: location.origin + location.pathname } });
    if (r.error) throw new Error(authErr(r.error));
  },
  async resetPassword(email: string) {
    const r = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (r.error) throw new Error(authErr(r.error));
  },
  async updatePassword(password: string) {
    const r = await this.sb.auth.updateUser({ password });
    if (r.error) throw new Error(authErr(r.error));
  },
  async signOut() {
    await this.sb.auth.signOut();
    Player.stop();
    await Local.clearAll();                    // shared devices: the account's data stays in the cloud only
    location.hash = '#home';
    location.reload();
  },

  async pull(count: number): Promise<any> {
    const r = await this.sb.rpc('gacha_pull', { p_count: count });
    if (r.error) throw new Error(authErr(r.error));
    if (this.profile) { this.profile.gems = r.data.gems; this.profile.free_pulls = r.data.free_pulls; }
    try { await this.refreshEconomy(); } catch { }
    State.emit();
    return r.data;
  },
  async claimDaily() {
    try {
      const r = await this.sb.rpc('claim_daily_bonus');
      if (r.error) throw r.error;
      if (r.data && r.data.granted) { if (this.profile) this.profile.gems = r.data.gems; toast(`每日登入獎勵：星晶 +${r.data.amount}`, 'ok'); State.emit(); }
    } catch (e) { console.warn('daily bonus', e); }
  },
  async claimLive(durationMs: number): Promise<any> {
    const r = await this.sb.rpc('claim_live_reward', { p_duration_ms: Math.round(durationMs) });
    if (r.error) throw new Error(authErr(r.error));
    if (this.profile && r.data) this.profile.gems = r.data.gems;
    State.emit();
    return r.data;
  },
  /** LIVE finished: 星晶 + EXP / bond for the team's cards, decided by the server */
  async finishLive(durationMs: number, teamId: string | null): Promise<any> {
    const r = await this.sb.rpc('finish_live', { p_duration_ms: Math.round(durationMs), p_team: teamId });
    if (r.error) throw new Error(authErr(r.error));
    if (this.profile && r.data) this.profile.gems = r.data.gems;
    try { await this.refreshEconomy(); } catch { }
    State.emit();
    return r.data;
  },
  async upgradeCard(kind: 'awaken' | 'skill', target: string, material: string): Promise<any> {
    const r = await this.sb.rpc('card_upgrade', { p_kind: kind, p_target: target, p_material: material });
    if (r.error) throw new Error(authErr(r.error));
    await this.refreshEconomy(); await Teams.load(); State.emit();
    return r.data;
  },
  async setFavorite(id: string, fav: boolean) {
    const r = await this.sb.from('player_inventory').update({ favorite: fav }).eq('id', id);
    if (r.error) throw new Error(authErr(r.error));
    const it = this.inventory.find(x => x.id === id); if (it) it.favorite = fav;
    await Local.put('kv', { uid: this.user.id, profile: this.profile, inventory: this.inventory, at: Date.now() }, 'econ');
  },
  async history(): Promise<any[]> {
    const r = await this.sb.from('gacha_records').select('*').eq('player_id', this.user.id).order('created_at', { ascending: false }).limit(50);
    if (r.error) throw new Error(authErr(r.error));
    return r.data || [];
  },
  syncDisplayName(name: string, avatar: string | null) {
    if (!this.sb || !this.user || !this.profile) return;
    if (this.profile.display_name === name && this.profile.avatar_path === avatar) return;
    this.profile.display_name = name; this.profile.avatar_path = avatar;
    this.sb.from('player_profiles').update({ display_name: name.slice(0, 16), avatar_path: avatar }).eq('player_id', this.user.id).then(() => { }, () => { });
  },
};

// ---------------- LOGIN / REGISTER / RESET page ----------------
let loginMode: 'login' | 'register' | 'reset' = 'login';
function pageLogin() {
  if (!Auth.configured()) {
    view().innerHTML = `<header class="page-h"><div><p class="kicker">${icon('profile')} ACCOUNT</p><h1>帳號</h1></div></header>
      <div class="notice">${icon('alert')}<div><b>${isArtifact() ? 'Artifact 版使用 claude.ai 帳號' : '帳號系統尚未設定'}</b><p>${isArtifact() ? '這個版本會自動用你的 claude.ai 登入身分保存雲端存檔，不需要另外註冊。抽卡與卡片收藏需要在獨立部署版（Vercel）登入後使用。' : '網站管理者需要在 Vercel 設定 SUPABASE_URL 與 SUPABASE_ANON_KEY 後重新部署（見 README）。'}</p></div></div>`;
    return;
  }
  if (Auth.signedIn) { go('profile'); return; }
  if (Auth.pending) { view().innerHTML = authWaitHtml(); return; }
  const tab = (k: string, l: string) => `<button data-mode="${k}" class="${loginMode === k ? 'on' : ''}">${l}</button>`;
  view().innerHTML = `
  <section class="auth-card">
    <div class="auth-hero">${isArtifact() ? '' : authArt()}<span class="logo-star">${icon('star')}</span><h1>MY IDOL RHYTHM</h1><p>登入後可以抽卡收集偶像，並在手機、平板、電腦間同步存檔。</p></div>
    <div class="seg wide">${tab('login', '登入')}${tab('register', '註冊')}${tab('reset', '忘記密碼')}</div>
    <form class="form" data-form novalidate>
      <label class="fld"><span>電子郵件</span><input type="email" name="email" autocomplete="email" inputmode="email" required></label>
      ${loginMode !== 'reset' ? `<label class="fld"><span>密碼</span><input type="password" name="password" autocomplete="${loginMode === 'register' ? 'new-password' : 'current-password'}" minlength="6" required></label>` : ''}
      ${loginMode === 'register' ? `<label class="fld"><span>再輸入一次密碼</span><input type="password" name="password2" autocomplete="new-password" minlength="6" required></label>
        <p class="hint">註冊後會寄出驗證信，點擊信中的連結即完成註冊。新玩家可獲得 <b>50 星晶</b>、<b>9 次免費招募</b> 與 9 位同學的 N 卡。</p>` : ''}
      ${loginMode === 'reset' ? `<p class="hint">輸入註冊的電子郵件，我們會寄送重設密碼的連結。</p>` : ''}
      <div class="err" hidden></div><div class="okbox" hidden></div>
      <button class="btn primary block big" type="submit">${loginMode === 'login' ? '登入' : loginMode === 'register' ? '註冊' : '寄送重設連結'}</button>
    </form>
    ${Auth.status === 'error' ? `<div class="err">${esc(Auth.error)}</div>` : ''}
    <p class="hint center">不登入也可以遊玩音樂與 LIVE，資料會保存在這台裝置；之後登入時會自動合併到帳號。</p>
  </section>`;
  const v = view();
  v.querySelectorAll<HTMLElement>('[data-mode]').forEach(b => b.addEventListener('click', () => { loginMode = b.dataset.mode as any; pageLogin(); }));
  const form = v.querySelector('[data-form]') as HTMLFormElement;
  const err = v.querySelector('.err') as HTMLElement, okb = v.querySelector('.okbox') as HTMLElement;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    err.hidden = true; okb.hidden = true;
    const fd = new FormData(form), email = String(fd.get('email') || '').trim(), pw = String(fd.get('password') || '');
    if (!/^\S+@\S+\.\S+$/.test(email)) { err.hidden = false; err.textContent = '請輸入有效的電子郵件'; return; }
    if (loginMode !== 'reset' && pw.length < 6) { err.hidden = false; err.textContent = '密碼至少需要 6 個字元'; return; }
    if (loginMode === 'register' && pw !== String(fd.get('password2') || '')) { err.hidden = false; err.textContent = '兩次輸入的密碼不一樣'; return; }
    if (!Auth.sb) { err.hidden = false; err.textContent = Auth.error || '帳號系統還在載入，請稍候再試'; return; }
    const btn = form.querySelector('button[type=submit]') as HTMLButtonElement; btn.disabled = true;
    try {
      if (loginMode === 'login') { await Auth.signIn(email, pw); toast('登入成功', 'ok'); }
      else if (loginMode === 'register') {
        const r = await Auth.signUp(email, pw);
        okb.hidden = false;
        okb.innerHTML = r.confirm ? `驗證信已寄到 <b></b>。請到信箱點擊連結完成註冊（也看看垃圾郵件匣）。<button class="btn ghost sm" type="button" data-resend>重新寄送</button>` : '註冊完成，已自動登入。';
        const b = okb.querySelector('b'); if (b) b.textContent = email;
        okb.querySelector('[data-resend]')?.addEventListener('click', async () => { try { await Auth.resendConfirm(email); toast('已重新寄送驗證信', 'ok'); } catch (er: any) { toast(er.message, 'err'); } });
      } else { await Auth.resetPassword(email); okb.hidden = false; okb.textContent = '如果這個電子郵件已註冊，重設密碼的連結已寄出，請到信箱查看。'; }
    } catch (er: any) { err.hidden = false; err.textContent = er.message || String(er); }
    finally { btn.disabled = false; }
  });
}

function openNewPasswordSheet() {
  openSheet('設定新密碼', `<form class="form" data-np novalidate>
      <label class="fld"><span>新密碼</span><input type="password" name="p1" autocomplete="new-password" minlength="6" required></label>
      <label class="fld"><span>再輸入一次</span><input type="password" name="p2" autocomplete="new-password" minlength="6" required></label>
      <div class="err" hidden></div><button class="btn primary block big" type="submit">更新密碼</button></form>`, (root, close) => {
    const f = root.querySelector('[data-np]') as HTMLFormElement, err = root.querySelector('.err') as HTMLElement;
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const fd = new FormData(f), p1 = String(fd.get('p1') || ''), p2 = String(fd.get('p2') || '');
      if (p1.length < 6) { err.hidden = false; err.textContent = '密碼至少需要 6 個字元'; return; }
      if (p1 !== p2) { err.hidden = false; err.textContent = '兩次輸入的密碼不一樣'; return; }
      try { await Auth.updatePassword(p1); toast('密碼已更新', 'ok'); close(); } catch (er: any) { err.hidden = false; err.textContent = er.message; }
    });
  });
}

/** login page art: a random UR illustration on every visit */
const AUTH_ART_SKIP = new Set<string>();              // cards to leave out of the login art
function authArt(): string {
  const urs = CARD_DATA.cards.filter(c => c.rarity === 'UR' && c.full && !AUTH_ART_SKIP.has(c.id));
  if (!urs.length) return '';
  const c = urs[Math.floor(Math.random() * urs.length)];
  const ch = CHAR_BY_ID.get(c.characterId);
  return `<figure class="auth-art"><img src="${esc(c.full)}" alt="${esc(ch ? ch.name : '')}" onerror="this.parentNode.remove()"><figcaption>${esc(ch ? ch.name : '')}・${esc(c.title)}</figcaption></figure>`;
}
