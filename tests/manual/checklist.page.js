const TOTAL = TOTAL_PLACEHOLDER;
const KEY = 'mir-manual-test-v1';
const GROUP_TITLE = GROUPS_PLACEHOLDER;
const $ = s => document.querySelector(s);
// When this page is published as a Claude artifact, a plain download link does nothing; the host
// provides a save() instead. Opened as a local .html file it is the other way round. Support both.
let hostSave = null;
if (window.claude && typeof window.claude.use === 'function') {
  window.claude.use('downloads').then(d => { hostSave = d || null; }).catch(() => { hostSave = null; });
}
const items = [...document.querySelectorAll('.item')];
let state = {};

function load() {
  try { state = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { state = {}; }
  for (const k of ['envDevice','envOs','envBrowser','envUrl','freeNotes']) if (state[k]) $('#'+k).value = state[k];
  for (const it of items) {
    const s = state[it.dataset.id];
    if (!s) continue;
    setVerdict(it, s.v, true);
    if (s.note) it.querySelector('textarea').value = s.note;
  }
  render();
}
function save() {
  state.envDevice = $('#envDevice').value; state.envOs = $('#envOs').value;
  state.envBrowser = $('#envBrowser').value; state.envUrl = $('#envUrl').value;
  state.freeNotes = $('#freeNotes').value;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
}
function setVerdict(it, v, quiet) {
  it.classList.remove('ok','ng','na');
  if (v) it.classList.add(v);
  it.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  const id = it.dataset.id;
  state[id] = v ? { v, note: (state[id] && state[id].note) || '' } : undefined;
  if (!v) delete state[id];
  if (!quiet) { save(); render(); }
}
function render() {
  let ok = 0, ng = 0, done = 0;
  const perGroup = {};
  for (const it of items) {
    const g = it.closest('section').dataset.g;
    perGroup[g] = perGroup[g] || { done: 0, n: 0 };
    perGroup[g].n++;
    const v = state[it.dataset.id] && state[it.dataset.id].v;
    if (v) { done++; perGroup[g].done++; }
    if (v === 'ok') ok++;
    if (v === 'ng') ng++;
  }
  $('#barOk').style.width = (ok / TOTAL * 100) + '%';
  $('#barNg').style.width = (ng / TOTAL * 100) + '%';
  $('#count').textContent = done + ' / ' + TOTAL + (ng ? '（' + ng + ' 個問題）' : '');
  for (const [g, c] of Object.entries(perGroup)) {
    const el = document.querySelector('[data-gn="' + g + '"]');
    if (el) el.textContent = c.done + '/' + c.n;
  }
  applyFilter();
}
let filter = 'all';
function applyFilter() {
  for (const it of items) {
    const v = (state[it.dataset.id] || {}).v;
    const show = filter === 'all' || (filter === 'todo' && !v) || (filter === 'ng' && v === 'ng') || (filter === 'ok' && v === 'ok');
    it.classList.toggle('hide', !show);
  }
  for (const s of document.querySelectorAll('section')) {
    s.classList.toggle('hide', ![...s.querySelectorAll('.item')].some(i => !i.classList.contains('hide')));
  }
}
function report() {
  const L = [];
  const stamp = new Date().toLocaleString('zh-TW', { hour12: false });
  L.push('# MY IDOL RHYTHM 測試回報', '');
  L.push('測試時間：' + stamp);
  const env = [['裝置', 'envDevice'], ['系統', 'envOs'], ['瀏覽器', 'envBrowser'], ['版本', 'envUrl']]
    .map(([k, id]) => $('#' + id).value.trim() ? k + '：' + $('#' + id).value.trim() : null).filter(Boolean);
  if (env.length) L.push(...env);
  let ok = 0, ng = [], na = [], todo = [];
  for (const it of items) {
    const id = it.dataset.id, s = state[id] || {};
    const text = it.querySelector('p').childNodes[0].textContent.trim();
    const group = GROUP_TITLE[it.closest('section').dataset.g];
    if (s.v === 'ok') ok++;
    else if (s.v === 'ng') ng.push({ id, text, group, note: (it.querySelector('textarea').value || '').trim() });
    else if (s.v === 'na') na.push({ id, text, group });
    else todo.push({ id, text, group });
  }
  L.push('', '結果：通過 ' + ok + '、有問題 ' + ng.length + '、不適用 ' + na.length + '、未測 ' + todo.length + '（共 ' + TOTAL + '）');
  L.push('');
  if (ng.length) {
    L.push('## 有問題（' + ng.length + '）', '');
    let g = '';
    for (const x of ng) {
      if (x.group !== g) { g = x.group; L.push('### ' + g); }
      L.push('- **' + x.text + '**  `' + x.id + '`');
      L.push('  - ' + (x.note || '（沒有補充說明）'));
    }
    L.push('');
  } else {
    L.push('## 有問題', '', '（沒有）', '');
  }
  const free = $('#freeNotes').value.trim();
  if (free) L.push('## 其他問題與想法', '', free, '');
  if (na.length) { L.push('## 不適用（' + na.length + '）', '', ...na.map(x => '- ' + x.text + '  `' + x.id + '`'), ''); }
  if (todo.length) { L.push('## 未測（' + todo.length + '）', '', ...todo.map(x => '- ' + x.text + '  `' + x.id + '`'), ''); }
  L.push('## 通過（' + ok + '）', '');
  for (const it of items) if ((state[it.dataset.id] || {}).v === 'ok') L.push('- ' + it.querySelector('p').childNodes[0].textContent.trim() + '  `' + it.dataset.id + '`');
  return L.join('\n');
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 1900);
}
document.addEventListener('click', e => {
  const b = e.target.closest('.seg button');
  if (b) {
    const it = b.closest('.item'), cur = (state[it.dataset.id] || {}).v;
    setVerdict(it, cur === b.dataset.v ? null : b.dataset.v);
    return;
  }
  const h = e.target.closest('section > h2');
  if (h) h.parentElement.classList.toggle('closed');
  const f = e.target.closest('.filters button');
  if (f) {
    filter = f.dataset.f;
    document.querySelectorAll('.filters button').forEach(x => x.classList.toggle('on', x === f));
    applyFilter();
  }
});
document.addEventListener('input', e => {
  if (e.target.matches('.note textarea')) {
    const it = e.target.closest('.item'), id = it.dataset.id;
    state[id] = state[id] || { v: 'ng' };
    state[id].note = e.target.value;
    save();
  } else if (e.target.matches('.env input, .env textarea')) save();
});
$('#export').addEventListener('click', () => {
  const text = report();
  $('#outText').value = text;
  $('#out').classList.add('on');
  $('#outText').focus();
  // a download only works when the page is opened as a local file; in a hosted viewer it is ignored,
  // so the panel above is the reliable way out
  const a = $('#outDl');
  try {
    if (a._url) URL.revokeObjectURL(a._url);
    a._url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    a.href = a._url;
    a.download = 'mir-test-' + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/(\d{8})(\d{4})/, '$1-$2') + '.md';
  } catch {}
});
$('#outDl').addEventListener('click', async e => {
  if (!hostSave) return;                       // local file: let the browser follow the blob link
  e.preventDefault();
  try {
    await hostSave.save({ filename: $('#outDl').download, data: $('#outText').value });
    toast('已下載');
  } catch { toast('下載被取消，可以改用複製'); }
});
$('#outClose').addEventListener('click', () => $('#out').classList.remove('on'));
$('#out').addEventListener('click', e => { if (e.target.id === 'out') $('#out').classList.remove('on'); });
$('#outCopy').addEventListener('click', async () => {
  const ta = $('#outText');
  try { await navigator.clipboard.writeText(ta.value); toast('已複製，貼給 Claude 就行'); }
  catch { ta.select(); try { document.execCommand('copy'); toast('已複製'); } catch { toast('請長按選取後複製'); } }
});
$('#copy').addEventListener('click', async () => {
  const text = report();
  try { await navigator.clipboard.writeText(text); toast('已複製，貼給 Claude 就行'); }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('已複製'); } catch { toast('複製失敗，請用匯出'); }
    ta.remove();
  }
});
$('#reset').addEventListener('click', () => {
  if (!confirm('清除所有勾選和筆記？')) return;
  state = {}; try { localStorage.removeItem(KEY); } catch {}
  for (const it of items) { setVerdict(it, null, true); it.querySelector('textarea').value = ''; }
  for (const id of ['envDevice','envOs','envBrowser','envUrl','freeNotes']) $('#' + id).value = '';
  render(); toast('已清除');
});
load();