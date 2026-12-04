// Builds tests/manual/checklist.html — the hand-testing checklist the player fills in on a real device.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// id 一旦發布就不要改：回報檔用它對應項目
const GROUPS = [
  ['start', '啟動與帳號', [
    ['start-load', '開啟網址，首頁正常顯示，沒有空白或錯誤訊息'],
    ['start-kv', '首頁主視覺（9 位偶像合照）有顯示，沒有破圖'],
    ['start-bg', '首頁背景（練舞室）有顯示'],
    ['start-register', '可以註冊新帳號，收到驗證信後能登入'],
    ['start-login', '登出後可以用同一組帳密重新登入'],
    ['start-reload', '重新整理後仍保持登入，星晶與卡片沒有歸零'],
    ['start-nav', '左側（手機為底部）每個頁籤都點得開，沒有卡住'],
  ]],
  ['music', '音樂匯入', [
    ['music-import', '可以匯入一首 MP3，匯入後出現在歌曲清單'],
    ['music-iphone', 'iPhone Safari 匯入不再出現「儲存空間不足」'],
    ['music-cover', '可以設定歌曲封面，封面正確顯示'],
    ['music-bpm', 'BPM 自動偵測結果接近實際值（誤差可接受）'],
    ['music-chart', '四個難度都產生了譜面，星級由 EASY 到 EXPERT 遞增'],
    ['music-reload', '重新整理後歌曲和譜面都還在，可以直接開始遊玩'],
    ['music-delete', '刪除歌曲後清單正確更新，沒有殘留'],
    ['music-yt', 'YouTube 歌曲可以新增並正常播放'],
  ]],
  ['live', 'LIVE 遊玩', [
    ['live-start', '選歌→選難度→開始，倒數後音樂與音符同時開始'],
    ['live-sync', 'PERFECT 判定與音樂節拍吻合，不會整體偏快或偏慢'],
    ['live-9key', '9 個圓形按鍵都能正常點擊，兩指同時點也有反應'],
    ['live-hold', '長按音符能正確判定，提早放開會斷'],
    ['live-judge', '判定文字（PERFECT/GREAT/GOOD/BAD/MISS）顯示正常'],
    ['live-combo', 'COMBO 數正確累加，MISS 後歸零'],
    ['live-life', '生命值會隨 MISS 減少，歸零時正確結束'],
    ['live-pause', '暫停鍵隨時點得到，暫停後可以繼續或退出'],
    ['live-result', '結算畫面分數、評價、各判定數量都正確'],
    ['live-reward', '結算後星晶有增加，卡片經驗值有成長'],
    ['live-keyboard', '電腦版鍵盤（A S D F G H J K L）操作正常'],
  ]],
  ['liveart', 'LIVE 畫面與演出', [
    ['liveart-bg-attr', '歌曲屬性不同，舞台背景會跟著換（Smile 愛心／Pure 花園／Cool 夜空）'],
    ['liveart-bg-rotate', '手機打橫用橫式背景，直立用直式背景，切換時不會變形'],
    ['liveart-cover', '設定改成「歌曲封面」後，背景換成封面'],
    ['liveart-icons', '9 個按鍵顯示隊伍卡片的頭像，不是空圓圈'],
    ['liveart-ring', '按鍵外框顏色對應卡片屬性（粉／綠／藍）'],
    ['liveart-skill', '技能發動時角色立繪出現，疊在背景上'],
    ['liveart-chip', '技能提示出現在角落，持續到效果結束'],
    ['liveart-chip-tap', '技能提示不會擋住點擊，底下的按鍵仍然按得到'],
    ['liveart-skillart-off', '設定關掉「技能演出」後，立繪不再出現'],
  ]],
  ['yt', 'YouTube 懸浮視窗', [
    ['yt-dock', '手機直立時，YouTube 小視窗固定在右上角'],
    ['yt-dock-land', '手機打橫時，小視窗在角落，沒有蓋住按鍵'],
    ['yt-arc', '打橫時按鍵的弧形位置和沒有 YouTube 時差不多'],
    ['yt-pause', 'YouTube 播放時，暫停鍵仍然點得到'],
    ['yt-tap', '9 個按鍵都點得到，沒有被小視窗吃掉觸控'],
    ['yt-sync', 'YouTube 歌曲的音符與影片聲音同步'],
  ]],
  ['gacha', '抽卡', [
    ['gacha-single', '單抽扣 25 星晶，抽到的卡進入收藏'],
    ['gacha-ten', '十連扣 250 星晶，保底至少一張 SR 以上'],
    ['gacha-free', '免費抽卡次數優先被使用，不扣星晶'],
    ['gacha-anim', '抽卡演出正常，稀有度特效正確'],
    ['gacha-dup', '抽到重複卡會保留，可以用來覺醒或技能升級'],
    ['gacha-poor', '星晶不足時無法抽卡，有清楚提示'],
    ['gacha-history', '抽卡紀錄查得到，機率表看得到'],
  ]],
  ['cards', '卡片與養成', [
    ['cards-list', '卡片收藏顯示全部已擁有卡片，篩選排序正常'],
    ['cards-art', '每張卡的插圖與卡名正確，沒有張冠李戴'],
    ['cards-name', '6 張新 R 卡的卡名正確（地圖上的下一站／紫傘下的放學路等）'],
    ['cards-detail', '點卡片能看詳細資料、技能說明、大圖'],
    ['cards-level', '卡片經驗值累積後會升級，數值跟著提升'],
    ['cards-awaken', '用重複卡覺醒後，等級上限 +10、數值提升'],
    ['cards-skill', '再用重複卡可以提升技能等級，最高 Lv.8'],
    ['cards-fav', '可以把卡片加入我的最愛，最愛的卡不能當素材'],
  ]],
  ['team', '隊伍編成', [
    ['team-edit', '可以把卡片放進 9 個位置，可以更換與移除'],
    ['team-dup', '同一張卡不能放進同一隊兩次，重複的會標示不可選'],
    ['team-auto', '自動編成不會放入重複卡片'],
    ['team-leader', '可以設定隊長，隊長技能加成有反映在戰力'],
    ['team-power', '切換歌曲屬性時，戰力數字跟著變動'],
    ['team-multi', '可以建立多組隊伍並切換，最多 5 組'],
    ['team-live', 'LIVE 開始前的面板顯示目前隊伍'],
  ]],
  ['creator', '自創角色與卡片編輯器', [
    ['creator-make', '可以建立自創角色，外觀選項都有作用'],
    ['creator-card', '自創角色的卡片能放進隊伍'],
    ['editor-open', '卡片編輯器開得起來，可以調整卡面'],
    ['editor-save', '編輯後能儲存，重新整理後設定還在'],
  ]],
  ['profile', '成就與紀錄', [
    ['ach-list', '成就清單顯示進度，已達成的可以領取'],
    ['ach-reward', '領取成就後星晶增加，不能重複領取'],
    ['profile-stats', '玩家資料頁的遊玩次數、等級等數字正確'],
    ['profile-records', '成績紀錄查得到過去的遊玩結果'],
    ['profile-avatar', '可以更換頭像與名稱，重新整理後保留'],
  ]],
  ['settings', '設定', [
    ['set-calib', '延遲校正跑得完，校正後判定有改善'],
    ['set-hitsound', '打擊音效三種模式（按下時／跟著譜面／關閉）都有差別'],
    ['set-offset', '單曲譜面偏移調整後，該曲判定跟著改變'],
    ['set-keylayout', '鍵盤配置切換後，電腦版按鍵對應正確'],
    ['set-judgefx', '判定特效開關有作用'],
    ['set-vibrate', '觸控震動開關有作用（支援的裝置）'],
    ['set-persist', '所有設定重新整理後都保留'],
  ]],
  ['device', '裝置與版面', [
    ['dev-phone-land', '手機打橫：版面完整，沒有被切掉或重疊'],
    ['dev-phone-port', '手機直立：版面完整，底部頁籤不擋內容'],
    ['dev-rotate', '遊玩中轉向不會當掉或錯位'],
    ['dev-desktop', '電腦版版面正常'],
    ['dev-tablet', '平板版面正常（有的話）'],
    ['dev-perf', '遊玩時不卡頓、不掉幀'],
    ['dev-sleep', '切到其他 App 再回來，遊戲沒有崩潰'],
  ]],
  ['sync', '雲端同步', [
    ['sync-cloud', '換一台裝置登入，卡片與星晶一致'],
    ['sync-offline', '離線時仍能遊玩本機歌曲'],
    ['sync-conflict', '兩台裝置輪流操作後資料沒有錯亂'],
  ]],
];

const total = GROUPS.reduce((n, g) => n + g[2].length, 0);
const built = new Date().toISOString().slice(0, 10);
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const pageJs = fs.readFileSync(path.join(ROOT, 'tests/manual/checklist.page.js'), 'utf8')
  .replace('TOTAL_PLACEHOLDER', String(total))
  .replace('GROUPS_PLACEHOLDER', JSON.stringify(Object.fromEntries(GROUPS.map(g => [g[0], g[1]]))));

const html = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>MY IDOL RHYTHM — 人工測試清單</title>
<style>
:root{
  --pink:#ff6fae; --pink-soft:#ffe3f0; --purple:#8f7bea; --ink:#2c2740; --muted:#7b7490;
  --bg:#fdf7fb; --card:#fff; --line:#efe6f3; --ok:#2faa72; --ok-soft:#e4f6ed;
  --ng:#e4466b; --ng-soft:#ffe8ee; --skip:#9a93ad; --skip-soft:#f0edf5;
  --shadow:0 2px 10px rgba(130,110,170,.09);
}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;
  color:var(--ink);background:var(--bg);padding-bottom:88px}
header{background:linear-gradient(135deg,#ff8fc0,#8f7bea);color:#fff;padding:20px 16px 16px;
  padding-top:max(20px,env(safe-area-inset-top))}
header h1{margin:0 0 2px;font-size:19px;letter-spacing:.3px}
header p{margin:0;font-size:13px;opacity:.9}
.wrap{max-width:860px;margin:0 auto;padding:0 14px}
.env{background:var(--card);border-radius:14px;padding:14px;margin:14px 0;box-shadow:var(--shadow)}
.env h2{margin:0 0 10px;font-size:14px;color:var(--muted);font-weight:700}
.env-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:9px}
.env label{display:block;font-size:12px;color:var(--muted);margin-bottom:3px}
input[type=text],textarea{width:100%;font:inherit;font-size:14px;padding:9px 11px;border:1.5px solid var(--line);
  border-radius:9px;background:#fff;color:var(--ink)}
input:focus,textarea:focus{outline:none;border-color:var(--pink)}
textarea{resize:vertical;min-height:62px}
.bar{position:sticky;top:0;z-index:20;background:rgba(253,247,251,.96);backdrop-filter:blur(8px);
  padding:10px 0 9px;border-bottom:1px solid var(--line)}
.bar-in{max-width:860px;margin:0 auto;padding:0 14px;display:flex;align-items:center;gap:10px}
.track{flex:1;height:9px;background:var(--line);border-radius:99px;overflow:hidden;display:flex}
.track i{height:100%;display:block;transition:width .25s}
.track .i-ok{background:var(--ok)} .track .i-ng{background:var(--ng)}
.count{font-size:12.5px;color:var(--muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.filters{display:flex;gap:6px;overflow-x:auto;padding:9px 0 2px;-webkit-overflow-scrolling:touch}
.filters button{flex:none;font:inherit;font-size:12.5px;padding:5px 12px;border-radius:99px;border:1.5px solid var(--line);
  background:#fff;color:var(--muted);cursor:pointer}
.filters button.on{background:var(--pink);border-color:var(--pink);color:#fff;font-weight:600}
section{background:var(--card);border-radius:14px;margin:12px 0;box-shadow:var(--shadow);overflow:hidden}
section>h2{margin:0;padding:13px 15px;font-size:15px;display:flex;align-items:center;gap:9px;cursor:pointer;
  background:var(--pink-soft)}
section>h2 .n{margin-left:auto;font-size:12px;color:var(--muted);font-weight:500;font-variant-numeric:tabular-nums}
section>h2 .caret{font-size:11px;color:var(--muted);transition:transform .2s}
section.closed>h2 .caret{transform:rotate(-90deg)}
section.closed .items{display:none}
.item{padding:12px 15px;border-top:1px solid var(--line)}
.item-top{display:flex;gap:11px;align-items:flex-start}
.item p{margin:0;flex:1;font-size:14.5px}
.item .id{display:block;font-size:11px;color:var(--skip);margin-top:2px;font-family:ui-monospace,monospace}
.seg{display:flex;gap:4px;flex:none}
.seg button{font:inherit;font-size:13px;font-weight:600;width:38px;height:34px;border-radius:9px;cursor:pointer;
  border:1.5px solid var(--line);background:#fff;color:var(--skip);transition:.12s}
.seg button[data-v=ok].on{background:var(--ok);border-color:var(--ok);color:#fff}
.seg button[data-v=ng].on{background:var(--ng);border-color:var(--ng);color:#fff}
.seg button[data-v=na].on{background:var(--skip);border-color:var(--skip);color:#fff}
.item.ok{background:var(--ok-soft)} .item.ng{background:var(--ng-soft)} .item.na{background:var(--skip-soft)}
.note{margin-top:10px;display:none}
.item.ng .note{display:block}
.note textarea{border-color:#f3b9c8;background:#fff}
.hide{display:none!important}
footer{position:fixed;left:0;right:0;bottom:0;background:rgba(255,255,255,.97);backdrop-filter:blur(8px);
  border-top:1px solid var(--line);padding:10px 14px;padding-bottom:max(10px,env(safe-area-inset-bottom));z-index:30}
.foot-in{max-width:860px;margin:0 auto;display:flex;gap:8px}
.btn{flex:1;font:inherit;font-size:14.5px;font-weight:700;padding:12px 10px;border-radius:11px;border:none;cursor:pointer}
.btn-main{background:var(--pink);color:#fff}
.btn-sub{background:#fff;border:1.5px solid var(--line);color:var(--muted);flex:0 0 auto;padding:12px 15px}
.out{position:fixed;inset:0;background:rgba(40,32,60,.55);z-index:50;display:none;align-items:flex-end;justify-content:center}
.out.on{display:flex}
.out-box{background:var(--card);width:100%;max-width:860px;border-radius:18px 18px 0 0;padding:18px 16px;
  padding-bottom:max(18px,env(safe-area-inset-bottom));max-height:88vh;display:flex;flex-direction:column;gap:9px}
.out-box h3{margin:0;font-size:16px}
.out-hint{margin:0;font-size:12.5px;color:var(--muted)}
#outText{flex:1;min-height:200px;font:12.5px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre;overflow:auto}
.out-btns{display:flex;gap:8px}
.out-btns .btn{flex:1;text-align:center;text-decoration:none;display:flex;align-items:center;justify-content:center}
.out-btns .btn-sub{flex:0 0 auto;padding:12px 14px}
@media(min-width:700px){.out{align-items:center}.out-box{border-radius:18px;margin:20px}}
.toast{position:fixed;left:50%;transform:translateX(-50%);bottom:88px;background:var(--ink);color:#fff;
  padding:10px 18px;border-radius:99px;font-size:13.5px;opacity:0;pointer-events:none;transition:.25s;z-index:40}
.toast.on{opacity:1}
.hint{font-size:12.5px;color:var(--muted);margin:10px 2px 0;line-height:1.6}
@media (prefers-color-scheme:dark){
  :root{--bg:#171424;--card:#211d33;--ink:#f0ecfa;--muted:#a79fc0;--line:#332c4a;--pink-soft:#3a2740;
    --ok-soft:#1d3a2c;--ng-soft:#3d2030;--skip-soft:#272239;--shadow:0 2px 10px rgba(0,0,0,.25)}
  input[type=text],textarea{background:#1a1728;color:var(--ink)}
  .seg button{background:#1a1728}
  .bar{background:rgba(23,20,36,.96)} footer{background:rgba(33,29,51,.97)}
  .btn-sub{background:#1a1728}
}
</style>
</head>
<body>
<header>
  <div class="wrap">
    <h1>MY IDOL RHYTHM — 人工測試清單</h1>
    <p>共 ${total} 項・v${pkg.version}・${built}</p>
  </div>
</header>

<div class="bar">
  <div class="bar-in">
    <div class="track"><i class="i-ok" id="barOk" style="width:0"></i><i class="i-ng" id="barNg" style="width:0"></i></div>
    <span class="count" id="count">0 / ${total}</span>
  </div>
  <div class="wrap"><div class="filters">
    <button data-f="all" class="on">全部</button>
    <button data-f="todo">未測</button>
    <button data-f="ng">有問題</button>
    <button data-f="ok">通過</button>
  </div></div>
</div>

<div class="wrap">
  <div class="env">
    <h2>測試環境</h2>
    <div class="env-grid">
      <div><label>裝置</label><input type="text" id="envDevice" placeholder="例：iPhone 15 Pro"></div>
      <div><label>系統</label><input type="text" id="envOs" placeholder="例：iOS 18.2"></div>
      <div><label>瀏覽器</label><input type="text" id="envBrowser" placeholder="例：Safari"></div>
      <div><label>網址／版本</label><input type="text" id="envUrl" placeholder="例：phase10k"></div>
    </div>
  </div>

${GROUPS.map(([gid, title, items]) => `  <section data-g="${gid}">
    <h2><span class="caret">▾</span>${title}<span class="n" data-gn="${gid}">0/${items.length}</span></h2>
    <div class="items">
${items.map(([id, text]) => `      <div class="item" data-id="${id}">
        <div class="item-top">
          <p>${text}<span class="id">${id}</span></p>
          <div class="seg">
            <button data-v="ok" title="通過">○</button>
            <button data-v="ng" title="有問題">✕</button>
            <button data-v="na" title="不適用／沒測">—</button>
          </div>
        </div>
        <div class="note"><textarea placeholder="發生什麼事？怎麼重現？（截圖請另外傳）"></textarea></div>
      </div>`).join('\n')}
    </div>
  </section>`).join('\n')}

  <div class="env">
    <h2>其他問題與想法</h2>
    <textarea id="freeNotes" placeholder="清單沒列到的問題、想加的功能、任何覺得怪的地方" style="min-height:110px"></textarea>
  </div>
  <p class="hint">勾選會自動存在這台裝置的瀏覽器裡，關掉再打開不會不見。<br>
  測完按「匯出回報」會整理成一份報告，複製後貼給 Claude（或下載 .md 傳回去）就能直接修。</p>
</div>

<footer><div class="foot-in">
  <button class="btn btn-main" id="export">匯出回報</button>
  <button class="btn btn-sub" id="copy">快速複製</button>
  <button class="btn btn-sub" id="reset">清除</button>
</div></footer>
<div class="out" id="out">
  <div class="out-box">
    <h3>測試回報</h3>
    <p class="out-hint">按「複製」後貼給 Claude，就能直接對應到要修的地方。</p>
    <textarea id="outText" readonly spellcheck="false"></textarea>
    <div class="out-btns">
      <button class="btn btn-main" id="outCopy">複製</button>
      <a class="btn btn-sub" id="outDl" download>下載 .md</a>
      <button class="btn btn-sub" id="outClose">關閉</button>
    </div>
  </div>
</div>
<div class="toast" id="toast"></div>

<script>
${pageJs}
</script>
</body>
</html>`;

fs.mkdirSync(path.join(ROOT, 'tests/manual'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'tests/manual/checklist.html'), html);
console.log('wrote tests/manual/checklist.html —', GROUPS.length, 'groups,', total, 'items,', (html.length / 1024).toFixed(0), 'KB');
