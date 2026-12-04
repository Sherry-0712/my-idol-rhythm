# MY IDOL RHYTHM — 獨立部署版（Vercel + Supabase）

原創日系偶像卡牌節奏遊戲。這個資料夾可以直接部署到 Vercel；接上 Supabase 後即有**帳號、跨裝置同步、抽卡與卡片收藏**。

## 目前狀態（PHASE 10）

| 功能 | Artifact 版 | 獨立部署版（Vercel） |
|---|---|---|
| 上傳音樂、自動分析譜面、9 鍵 LIVE | ✅ | ✅ |
| YouTube 歌曲 | ❌ 沙盒封鎖 | ✅ |
| 帳號（Email 註冊／驗證／重設密碼） | claude.ai 身分 | ✅ Supabase |
| 跨裝置雲端同步 | ✅ | ✅（登入後） |
| 抽卡、卡片收藏、星晶獎勵 | ❌ 需要後端 | ✅（登入後） |
| 卡片編輯器（設計、匯出 PNG） | ✅ | ✅（套用到卡片需登入） |
| 隊伍、卡片養成、自創角色、技能連動 | ❌ 需要後端 | ✅（登入後） |
| 背景圖（LIVE 依歌曲屬性、主畫面、主視覺） | ✅ | ✅ |
| 成就、成績紀錄 | ✅（無星晶獎勵的成就） | ✅（星晶獎勵由伺服器確認） |

兩個版本的存檔是分開的。

---

## 第一次設定 Supabase（約 10 分鐘，只需做一次）

1. 到 <https://supabase.com> 註冊並按 **New project**（免費方案即可）。地區建議選 **Northeast Asia (Tokyo)** 或 **Southeast Asia (Singapore)**，資料庫密碼自己保存好。
2. 專案建立後，左側選 **SQL Editor** → **New query**：
   - 打開本資料夾的 `supabase/schema.sql`，**全部複製貼上**，按 **Run**。
   - 再開一個 New query，貼上 `supabase/seed.sql`（偶像與卡片資料），按 **Run**。
   - 再執行 `supabase/phase7.sql`（隊伍、養成、自創角色）與 `supabase/phase9.sql`（成就）；兩者都已包含在 schema.sql 末尾，跑過完整 schema.sql 就不用再跑。
   - 再執行 `supabase/phase10.sql`（同一張卡不能重複編入隊伍）；已包含在 schema.sql 末尾，跑過完整 schema.sql 就不用再跑。
   - （已在舊版 schema 註冊過帳號、或出現「沒有權限」時）再執行 `supabase/fix-grants.sql`：補上資料表權限並補發新手禮。若抽卡出現 `gen_random_bytes does not exist`，執行 `supabase/fix-random.sql`。
   - 兩個檔案都可以重複執行，不會產生重複資料。
3. 左側選 **Authentication** → **URL Configuration**：
   - **Site URL** 填你的 Vercel 網址，例如 `https://my-idol-rhythm.vercel.app`
   - **Redirect URLs** 按 Add URL，加入同一個網址
   （驗證信與重設密碼信的連結會帶玩家回到這個網址）
4. 左側選 **Project Settings** → **API Keys**（或 **API**），記下兩個值：
   - **Project URL**（像 `https://abcdefgh.supabase.co`）
   - **anon public** 金鑰（在 Legacy API keys 分頁，以 `eyJ` 開頭）；如果只有新版金鑰，使用 **publishable** 金鑰（`sb_publishable_` 開頭）
   - ⚠️ **絕對不要**使用 `service_role` 或 `secret` 金鑰。這兩把金鑰能繞過所有安全規則；建置程式偵測到會直接停止。

## 把金鑰設定到 Vercel

1. Vercel 專案 → **Settings** → **Environment Variables**，新增兩個變數（Production、Preview 都勾選）：
   - `SUPABASE_URL` ＝ 上面的 Project URL
   - `SUPABASE_ANON_KEY` ＝ 上面的 anon public（或 publishable）金鑰
2. 到 **Deployments**，在最新一次部署右側的「⋯」選 **Redeploy**（或上傳新檔案到 GitHub 觸發重新部署）。環境變數要重新部署才會生效。
3. 打開網站 → PROFILE 或 GACHA → 註冊帳號 → 到信箱點驗證連結 → 回到遊戲就會自動登入。

> anon / publishable 金鑰本來就設計成放在網頁裡，安全性由資料庫的 RLS 與伺服器函式保證：網頁無法直接修改星晶、免費招募次數或卡片，抽卡結果由伺服器以加密亂數產生。

### 注意
- Supabase 免費方案內建的寄信服務**每小時只能寄少量信件**（測試足夠）。正式給很多人玩時，請在 Authentication → SMTP Settings 設定自己的寄信服務。
- 免費方案的專案一段時間沒有人使用會被暫停，回到 Supabase 後台按 Restore 即可恢復。

## 遊戲經濟規則（由伺服器執行）

| 項目 | 規則 |
|---|---|
| 新玩家 | 50 星晶、9 次免費招募、9 位同學各 1 張 N 卡 |
| 每日登入 | +25 星晶（台灣時間每天一次） |
| 完成 LIVE | +5 星晶（每日最多 20 次）；使用中隊伍的每張卡 +EXP（20＋歌曲秒數÷3，最多 120）、羈絆 +1（隊長 +2）；兩次需間隔至少 30 秒（依歌曲長度） |
| 卡片升級 | 升到下一級需要 8＋2×等級 EXP；能力從 Lv.1 到原本上限成長 50% |
| 覺醒／技能升級 | 消耗 1 張相同卡片；覺醒：等級上限 +10、能力 +10%；技能等級最高 8（每級機率 +3%、效果 +15%） |
| 自創角色 | 最多 12 位；每位得到 1 張 R 級卡（能力由規則決定） |
| 成就 | 27 個；有星晶獎勵的 12 個由伺服器重新檢查條件才發放（claim_achievement） |
| 隊伍 | 最多 5 組、每組 9 張；同一張卡片的複本只能編入 1 張（伺服器檢查）；同屬性卡 +10%，隊長技能加成該屬性；戰力每 400 點 LIVE 分數 +1% |
| 單抽／十連 | 25／250 星晶；免費招募券優先使用 |
| 機率 | R 80%、SR 15%、SSR 4%、UR 1%；十連保底 SR 以上 |

---

## 部署方式（更新檔案）

把這個資料夾**裡面的**所有檔案上傳覆蓋到 GitHub repository（Add file → Upload files → Commit changes），Vercel 會自動重新部署。

## 本機開發

```bash
npm install
SUPABASE_URL=... SUPABASE_ANON_KEY=... npm run build   # 不設定時為訪客／本機模式
npm run dev
```

## 專案結構

```
src/            TypeScript 原始碼（core / cardart / storage / sync / audio / chart / analysis / yt / ui / pages / live / chartui / auth / gacha / main）
data/           偶像與卡片資料（cards.json）與卡面插圖（img/<卡片ID>.webp）
gen-data.mjs    由同一份資料產生 data/cards.json 與 supabase/seed.sql
build.mjs       打包成單一 dist/index.html（讀取 SUPABASE_URL / SUPABASE_ANON_KEY）
supabase/       schema.sql（資料表、RLS、抽卡與獎勵函式、Storage）與 seed.sql（卡片資料）
vercel.json     Vercel 部署設定
```

## 背景圖

把背景圖存成 webp 放進 `data/bg/`，執行 `node gen-data.mjs` 再 `node build.mjs` 就會生效；沒有放的檔案會自動用原本的畫面。

| 檔名 | 用途 | 比例 |
|---|---|---|
| `bg_live_smile_wide` / `bg_live_smile_tall` | Smile 歌曲的 LIVE 背景（電腦／手機） | 16:9 / 9:16 |
| `bg_live_pure_wide` / `bg_live_pure_tall` | Pure 歌曲的 LIVE 背景 | 16:9 / 9:16 |
| `bg_live_cool_wide` / `bg_live_cool_tall` | Cool 歌曲的 LIVE 背景 | 16:9 / 9:16 |
| `bg_home_wide` / `bg_home_tall` | 主畫面與選單頁背景（會加一層淡白色，讓文字好讀） | 16:9 / 9:16 |
| `home_keyvisual（主視覺，首頁依圖片原比例顯示，不會被裁切）` | 首頁上方大圖 | 16:9 |

只有其中一種比例時，兩種螢幕都會用那一張。玩家可以在「設定 → LIVE 背景」改回用歌曲封面，「背景亮度」兩種都適用。
