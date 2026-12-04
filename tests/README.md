# 測試

```bash
npm run build          # 先建置（測試會用到 dist/）
npm test               # 全部跑一次
```

| 指令 | 內容 | 需要 |
|---|---|---|
| `npm run test:unit` | 單元測試：判定、計分、養成、譜面、資料、建置安全 | Node |
| `npm run test:sql` | 整合測試：真的 Postgres 跑 schema.sql + seed.sql | PostgreSQL |
| `npm run test:app` | 整合測試：真的瀏覽器跑建置後的頁面 | Chrome + Playwright |
| `npm run test:checklist` | 產生人工測試清單網頁 | Node |

## 單元測試（tests/unit）

不開瀏覽器，把 `build/js/*.js` 載進 Node VM 直接呼叫函式。

- `rules.test.mjs` — 體力回復、判定窗（PERFECT ±40ms…）、combo 倍率、評價門檻、
  卡片數值成長、技能等級、隊伍戰力、背景方向切換、iOS Blob 備援
- `chart.test.mjs` — BPM 譜面產生（同一首歌每次結果相同、音符落在拍點上、
  難度越高音符越多）、譜面檢查（軌道越界、同軌重疊、三指同按）、存檔格式往返
- `data.test.mjs` — 45 張卡與 18 位角色的資料、插圖與背景檔案是否齊全、
  橫式圖真的是橫的、`seed.sql` 與 `cards.json` 是否一致、
  `build.mjs` 會不會擋下 service_role 金鑰

## SQL 整合測試（tests/integration/sql.test.mjs）

每次建立一個新的本機資料庫，載入真正的 `schema.sql` 和 `seed.sql`，
用 `set role authenticated` 模擬玩家身分呼叫 RPC。重點在**玩家不能作弊**：

- 抽卡：免費次數優先、十連 250 星晶且保底 SR、星晶不足會失敗、次數有上下限
- 經濟：每日獎勵一天一次、LIVE 獎勵有冷卻與每日上限、偽造時長不能灌經驗
- 養成：重複卡覺醒 +10 等、技能最高 Lv.8、不能拿別人的卡或最愛卡當素材
- 隊伍：同一張卡不能進同一隊兩次、最多 5 隊、不能放別人的卡
- 權限：玩家不能自己改星晶、發卡、升等、寫抽卡紀錄、改卡片目錄；訪客讀不到玩家資料

## 瀏覽器整合測試（tests/integration/app.test.mjs）

用 Playwright 開真的 Chrome 跑 `dist/index.html`（測試時會用假的 Supabase 設定重新建置，
跑完自動還原）。Supabase 由 `test/sbmock.js` 取代。

- 每個頁面都開得起來、沒有 JS 錯誤、沒有檔案載入失敗
- 匯入 wav → 產生四難度譜面 → 重新整理後還在
- 模擬 iOS Safari 拒絕存 Blob，匯入仍然成功且重開還能播
- 自動遊玩：9 鍵、全連、零 MISS、S 評價
- 故意晚 100 毫秒打：判定正確掉到 GOOD（確認判定窗沒有壞）
- 手機橫放時 YouTube 小視窗不擋暫停鍵
- 背景依螢幕方向切換橫式／直式
- 自動編成不會放入重複卡、十連優先用免費次數

## 人工測試清單（tests/manual）

`npm run test:checklist` 會產生 `tests/manual/checklist.html`。
用手機打開，邊玩邊勾，有問題的項目可以寫說明。按「匯出回報」會下載一個 .md 檔，
把那個檔案傳回來就能直接對應到要修的地方。進度存在瀏覽器裡，關掉不會不見。
