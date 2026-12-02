// ===== Boot =====
(async function boot() {
  renderShell();
  await Local.init();
  await loadLocalState();
  await loadDesignsLocal();
  Player.init();
  renderTopbar();
  renderRoute();
  if (!Local.persistent) toast('瀏覽器封鎖了 IndexedDB，本次資料只會暫存在記憶體中', 'err');

  window.addEventListener('hashchange', () => { sheetClose?.(); renderRoute(); });

  let lastSig = '';
  State.on(() => {
    renderTopbar();
    const sig = State.visibleSongs().map(s => s.id + s.updatedAt + (s.audioAsset || '') + (s.audioLocal ? 1 : 0)).join('|') + '#' + State.plays.size + '#' + State.profile.metaAt + '#' + Auth.status + '#' + (Auth.user ? Auth.user.id : '') + '#' + (Auth.profile ? Auth.profile.gems + '/' + Auth.profile.free_pulls : '-') + '#' + Auth.inventory.length;
    if (sig !== lastSig) {
      lastSig = sig;
      const r = currentRoute();
      const busy = !!document.querySelector('.sheet-wrap') || document.body.classList.contains('in-live') || (document.activeElement && /INPUT|SELECT/.test(document.activeElement.tagName));
      if (r === 'music') renderSongList();
      else if (!busy && (r === 'home' || r === 'live' || r === 'profile' || r === 'gacha' || r === 'cards' || r === 'login')) renderRoute(true);
    }
  });

  let lastPlay = '';
  Player.listeners.add(() => {
    renderMini();
    const k = (Player.songId || '') + Player.el.paused;
    if (k !== lastPlay) { lastPlay = k; if (currentRoute() === 'music') renderSongList(); }
  });

  // stamina countdown: updates text only, never writes storage
  setInterval(() => {
    const el = document.querySelector('[data-lp]');
    if (!el) return;
    const st = liveStamina(State.profile);
    el.textContent = st.nextIn ? fmtTime(st.nextIn / 1000) : 'MAX';
    const b = el.previousElementSibling as HTMLElement;
    if (b && b.textContent !== `${st.value}/${STAMINA_MAX}`) b.textContent = `${st.value}/${STAMINA_MAX}`;
  }, 1000);

  // keyboard: space toggles preview when not typing
  document.addEventListener('keydown', e => {
    const t = e.target as HTMLElement;
    if (e.code === 'Space' && Player.songId && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(t.tagName)) { e.preventDefault(); Player.toggle(); }
  });

  (window as any).__MIR = { State, getChart, checkChart, generateBpmChart, progress, analyzeBuffer, generateAudioChart, chartToRecord, saveChartRecord, CARD_DATA };
  await Sync.start();
  State.emit();
})();
