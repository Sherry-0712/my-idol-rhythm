// ===== PHASE 4 UI: MUSIC ANALYSIS + CHART MANAGEMENT =====

const SECTION_COLOR: Record<string, string> = { intro: '#c9bdfb', verse: '#9fdcff', chorus: '#ff9fcb', break: '#ffe08a', outro: '#d8d0e6' };

/** Analyse, apply the detected tempo when the song has none, generate and save all four charts (used right after upload) */
async function autoAnalyzeAndChart(song: Song, onProgress: (p: number, label: string) => void, density = 1) {
  const a = await analyzeSong(song, (p, l) => onProgress(Math.min(0.99, p), l));
  await saveAnalysis(a);
  if (!song.bpm) { song.bpm = a.bpm; song.offsetMs = a.offsetMs; await saveSong(song); }
  for (const d of DIFFS) await saveChartRecord(chartToRecord(generateAudioChart(song, a, d, density), density));
  onProgress(1, '完成');
  return a;
}

function drawAnalysis(cv: HTMLCanvasElement, a: Analysis, song: Song) {
  const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const dur = a.duration || song.duration, x = (t: number) => t / dur * W;
  const barLen = 4 * a.period, top = 4, eh = H - 30;
  for (const b of a.bars) { g.fillStyle = SECTION_COLOR[b.label] + '99'; g.fillRect(x(b.t), top, Math.max(1, x(b.t + barLen) - x(b.t)), eh); }
  g.beginPath(); a.energy.forEach((v, i) => { const px = x(i / 20), py = top + eh - v / 100 * (eh - 6); i ? g.lineTo(px, py) : g.moveTo(px, py); });
  g.strokeStyle = '#3f2f5c'; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = '#ff4f9c';
  for (const o of a.onsets) { const h = 3 + o[1] / 100 * 16; g.fillRect(x(o[0] / 1000), H - h - 2, 1, h); }
  g.fillStyle = '#7a6a96'; g.font = '11px "M PLUS Rounded 1c",sans-serif'; g.textAlign = 'right'; g.fillText(fmtTime(dur), W - 4, top + 12);
}

function openChartManager(songId: string, autoAnalyze = false) {
  const s = State.songs.get(songId);
  if (!s) return;
  let drafts: Partial<Record<Difficulty, Chart>> = {};
  let density = 1;
  let busy = '';
  const ana = () => { const a = State.analyses.get(s.id); return a && !a.deleted ? a as Analysis : null; };
  let mode: ChartOrigin = ana() ? 'audio' : 'bpm';
  openSheet('分析與譜面', `
    <div class="setup-top">${coverBox(s, 'sm')}<div><b class="st-title"></b><small>${fmtTime(s.duration)} · ${s.source === 'youtube' ? 'YouTube' : '上傳音樂'}</small></div></div>
    <section class="cm-sec"><h3>${icon('music')}音訊分析</h3><div data-ana></div></section>
    <section class="cm-sec"><h3>${icon('editor')}譜面</h3><div data-charts></div></section>
    <p class="hint">自動生成的譜面是演算法依音訊推估的結果，品質不等同人工製作的譜面，節奏變化大、沒有明顯鼓點的歌曲可能對不準。</p>`, (root, close) => {
    (root.querySelector('.st-title') as HTMLElement).textContent = s.title;
    hydrateCovers(root);
    const anaBox = root.querySelector('[data-ana]') as HTMLElement, chBox = root.querySelector('[data-charts]') as HTMLElement;
    let ro: ResizeObserver | null = null;

    const paintAna = () => {
      ro?.disconnect(); ro = null;
      const a = ana();
      if (s.source === 'youtube') {
        anaBox.innerHTML = `<div class="chart-note">${icon('yt')}<span>YouTube 嵌入播放器無法提供音訊波形，因此<b>無法</b>進行 FFT／Beat／Onset 分析。YouTube 歌曲請使用 BPM 節拍譜。</span></div>`; return;
      }
      if (busy) { anaBox.innerHTML = `<div class="ana-busy"><span class="spin dark"></span><span data-stage>${esc(busy)}</span><span class="pbar"><span data-p style="width:0%"></span></span></div>`; return; }
      if (!a) {
        anaBox.innerHTML = `<p class="lead">尚未分析。分析會偵測 BPM、節拍、強拍、Onset（音頭）與段落起伏，約需數秒。</p><button class="btn primary" data-run>${icon('star')}分析音樂</button>`;
        anaBox.querySelector('[data-run]')!.addEventListener('click', run); return;
      }
      const differs = !s.bpm || Math.abs(s.bpm - a.bpm) > 0.05 || Math.abs(s.offsetMs - a.offsetMs) > 5;
      const counts: Record<string, number> = {}; a.bars.forEach(b => counts[b.label] = (counts[b.label] || 0) + 1);
      anaBox.innerHTML = `
        <div class="fig ana-fig"><canvas></canvas></div>
        <div class="legend">${(['intro', 'verse', 'chorus', 'break', 'outro'] as SectionLabel[]).filter(k => counts[k]).map(k => `<span><i style="background:${SECTION_COLOR[k]}"></i>${SECTION_LABEL[k]} ${counts[k]} 小節</span>`).join('')}<span><i class="on"></i>Onset</span></div>
        <ul class="kv">
          <li><span>偵測 BPM</span><b>${a.bpm} <em class="conf c-${confidenceLabel(a)}">可信度 ${confidenceLabel(a)}</em></b></li>
          <li><span>第一個小節強拍</span><b>${(a.offsetMs / 1000).toFixed(3)} 秒</b></li>
          <li><span>偵測到的音頭（Onset）</span><b>${a.onsets.length} 個</b></li>
          <li><span>分析時間</span><b>${fmtDate(a.analyzedAt)}</b></li>
        </ul>
        ${confidenceLabel(a) === '低' ? `<div class="warnbox">節拍追蹤可信度偏低：這首歌可能有速度變化或沒有明顯的節奏，自動譜面可能對不準，建議手動確認 BPM／Offset。</div>` : ''}
        <div class="row wrap">
          ${differs ? `<button class="btn ghost sm" data-apply>${icon('check')}把 BPM／Offset 套用到歌曲設定</button>` : `<span class="okc small">${icon('check')}歌曲設定與分析結果一致</span>`}
          <span class="grow"></span><button class="btn ghost sm" data-run>重新分析</button>
        </div>`;
      const cv = anaBox.querySelector('canvas') as HTMLCanvasElement;
      ro = new ResizeObserver(() => drawAnalysis(cv, a, s)); ro.observe(cv);
      anaBox.querySelector('[data-run]')!.addEventListener('click', run);
      anaBox.querySelector('[data-apply]')?.addEventListener('click', async () => { s.bpm = a.bpm; s.offsetMs = a.offsetMs; await saveSong(s); toast('已套用 BPM 與 Offset', 'ok'); paintAna(); paintCharts(); });
    };

    const genDrafts = () => {
      const a = ana();
      drafts = {};
      for (const d of DIFFS) {
        if (mode === 'audio' && a) drafts[d] = generateAudioChart(s, a, d, density);
        else if (mode === 'bpm' && s.bpm) { const c = generateBpmChart(s, d); drafts[d] = c; }
      }
    };

    const paintCharts = () => {
      const a = ana(), hasDraft = Object.keys(drafts).length > 0;
      const card = (d: Difficulty) => {
        const draft = drafts[d], g = getChart(s, d), rec = State.charts.get(`${s.id}|${d}`);
        const shown = draft || g?.chart;
        const chk = shown ? checkChart(shown, s.duration) : null;
        const badge = draft ? '<em class="bd draft">未保存草稿</em>' : g?.saved ? `<em class="bd ok">已保存・${g.chart.origin === 'audio' ? '自動分析' : g.chart.origin === 'manual' ? '人工' : 'BPM 節拍'}</em>` : g ? '<em class="bd">暫用 BPM 節拍譜</em>' : '<em class="bd none">沒有譜面</em>';
        return `<div class="ccard d-${d}"><div class="cc-h"><b>${DIFF_LABEL[d]}</b>${badge}</div>
          ${shown && chk ? `<span class="stars">${'★'.repeat(Math.min(chk.stars, 12))}</span>
          <small>${shown.totalNotes} 音符 · ${chk.nps.toFixed(1)}/秒 · 長按 ${chk.holds} · 雙押 ${chk.doubles}</small>
          <small class="${chk.ok ? 'okc' : 'bad'}">${chk.ok ? '檢查通過' : `檢查：${esc(chk.issues[0])}`}</small>` : '<small>—</small>'}
          <div class="row"><button class="btn ghost sm" data-try="${d}" ${shown && canPlay(s) ? '' : 'disabled'}>${icon('play')}試玩</button>
          ${rec && !rec.deleted ? `<button class="btn danger sm" data-del="${d}">${icon('trash')}刪除</button>` : ''}</div></div>`;
      };
      chBox.innerHTML = `
        <div class="fld"><span>生成方式</span><div class="seg wide">
          <button data-mode="audio" class="${mode === 'audio' ? 'on' : ''}" ${a ? '' : 'disabled'}>自動分析</button>
          <button data-mode="bpm" class="${mode === 'bpm' ? 'on' : ''}" ${s.bpm ? '' : 'disabled'}>BPM 節拍</button></div>
          ${!a && s.source === 'upload' ? '<small class="hint">先分析音樂才能使用自動分析譜面。</small>' : ''}${!s.bpm ? '<small class="hint">設定 BPM 後才能使用節拍譜。</small>' : ''}</div>
        <label class="rng"><span>音符密度</span><input type="range" min="0.6" max="1.4" step="0.05" value="${density}" data-den ${mode === 'audio' ? '' : 'disabled'}><output>${Math.round(density * 100)}%</output></label>
        <div class="row wrap"><button class="btn primary" data-gen ${(mode === 'audio' ? a : s.bpm) ? '' : 'disabled'}>${icon('star')}${hasDraft ? '重新生成' : '生成四種難度'}</button>
          ${hasDraft ? `<button class="btn primary" data-saveall>${icon('check')}保存全部</button><button class="btn ghost" data-discard>捨棄草稿</button>` : ''}</div>
        <div class="cgrid">${DIFFS.map(card).join('')}</div>`;
      chBox.querySelectorAll<HTMLElement>('[data-mode]').forEach(b => b.addEventListener('click', () => { mode = b.dataset.mode as ChartOrigin; drafts = {}; paintCharts(); }));
      const den = chBox.querySelector('[data-den]') as HTMLInputElement;
      den.addEventListener('input', () => { density = Number(den.value); (den.nextElementSibling as HTMLElement).textContent = Math.round(density * 100) + '%'; });
      den.addEventListener('change', () => { if (Object.keys(drafts).length) { genDrafts(); paintCharts(); } });
      chBox.querySelector('[data-gen]')?.addEventListener('click', () => { genDrafts(); paintCharts(); toast('已生成草稿，試玩滿意後按「保存全部」', 'info'); });
      chBox.querySelector('[data-saveall]')?.addEventListener('click', async () => {
        for (const d of DIFFS) { const c = drafts[d]; if (c) await saveChartRecord(chartToRecord(c, mode === 'audio' ? density : 1)); }
        drafts = {}; paintCharts(); toast('已保存四種難度譜面', 'ok');
      });
      chBox.querySelector('[data-discard]')?.addEventListener('click', () => { drafts = {}; paintCharts(); });
      chBox.querySelectorAll<HTMLElement>('[data-try]').forEach(b => b.addEventListener('click', () => {
        const d = b.dataset.try as Difficulty, c = drafts[d] || getChart(s, d)?.chart;
        if (c) startLive(s, d, { chart: c, practice: true });
      }));
      chBox.querySelectorAll<HTMLElement>('[data-del]').forEach(b => b.addEventListener('click', async () => {
        const d = b.dataset.del as Difficulty;
        if (!await confirmDialog(`刪除 ${DIFF_LABEL[d]} 譜面？`, s.bpm ? '刪除後這個難度會改用 BPM 節拍譜。' : '刪除後這個難度將沒有譜面，直到重新生成。', '刪除')) return;
        await deleteChartRecord(`${s.id}|${d}`); paintCharts();
      }));
    };

    async function run() {
      busy = '準備音訊…'; paintAna();
      const hadSaved = DIFFS.some(d => State.charts.get(`${s.id}|${d}`) && !State.charts.get(`${s.id}|${d}`).deleted);
      try {
        const a = await analyzeSong(s, (p, label) => {
          const st = anaBox.querySelector('[data-stage]'), pb = anaBox.querySelector('[data-p]') as HTMLElement;
          if (st) st.textContent = label; if (pb) pb.style.width = Math.round(p * 100) + '%';
        });
        await saveAnalysis(a);
        if (!s.bpm) { s.bpm = a.bpm; s.offsetMs = a.offsetMs; await saveSong(s); }
        busy = ''; mode = 'audio'; genDrafts();
        if (!hadSaved) {                                   // first time: save straight away so the song is playable
          for (const d of DIFFS) { const c = drafts[d]; if (c) await saveChartRecord(chartToRecord(c, density)); }
          drafts = {}; toast('分析完成，已產生並保存四種難度譜面', 'ok');
        } else toast('分析完成，已產生新的草稿；按「保存全部」才會取代目前的譜面', 'info');
      } catch (e: any) { busy = ''; toast('分析失敗：' + (e.message || e), 'err'); }
      if (root.isConnected) { paintAna(); paintCharts(); }
    }
    paintAna(); paintCharts();
    if (autoAnalyze && !ana() && s.source === 'upload') run();
  }, true);
}
