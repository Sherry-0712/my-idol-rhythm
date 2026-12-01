# MY IDOL RHYTHM — 獨立部署版（Vercel）

原創日系偶像卡牌節奏遊戲。這個資料夾可以直接部署到 Vercel，部署後就能遊玩 **YouTube 歌曲**（Claude Artifact 的沙盒會封鎖 YouTube，所以 YouTube 功能必須用這個版本）。

## 目前狀態（PHASE 3）

| 功能 | Artifact 版 | 獨立部署版（Vercel） |
|---|---|---|
| 上傳音樂、9 鍵 LIVE、結算 | ✅ | ✅ |
| YouTube 歌曲 | ❌ 沙盒封鎖 | ✅ |
| 跨裝置雲端同步 | ✅（claude.ai 帳號） | ⏳ PHASE 8 接上 Supabase 後才有 |

⚠️ **兩個版本的存檔目前是分開的。** 獨立部署版的資料只存在你當下使用的瀏覽器（IndexedDB）。PHASE 8 接上 Supabase 帳號後才會統一。

## 部署方式 A：GitHub + Vercel（建議，之後更新最方便）

1. 到 <https://github.com> 註冊或登入，按右上角 **+ → New repository**，名稱例如 `my-idol-rhythm`，選 **Private**，按 **Create repository**。
2. 在新建好的 repository 頁面按 **uploading an existing file**，把這個資料夾裡的**所有檔案與資料夾**拖進去（`src`、`dist`、`supabase`、`package.json`、`vercel.json`、`tsconfig.json`、`build.mjs`、`README.md`、`.gitignore`），再按 **Commit changes**。
3. 到 <https://vercel.com> 用 GitHub 帳號登入（免費的 Hobby 方案即可）。
4. 按 **Add New… → Project**，在清單中找到 `my-idol-rhythm`，按 **Import**。
5. 設定會自動從 `vercel.json` 讀取（Build Command：`npm run build`，Output Directory：`dist`），**不用改任何設定**，直接按 **Deploy**。
6. 約 1 分鐘後會得到網址（例如 `https://my-idol-rhythm.vercel.app`），用手機和電腦打開即可遊玩。

之後我給你新版本時，只要在 GitHub 上傳覆蓋檔案，Vercel 就會自動重新部署。

## 部署方式 B：Vercel CLI（會用終端機的話）

需要先安裝 Node.js 20 以上，然後在這個資料夾執行：

```bash
npx vercel          # 第一次：登入並建立專案（預覽網址）
npx vercel --prod   # 發佈正式網址
```

## 本機開發

```bash
npm install
npm run build       # 產生 dist/index.html
npm run dev         # 建置後在 http://localhost:5173 開啟
```

## YouTube 使用說明

- 只使用 YouTube 官方 IFrame Player API，**不會下載或擷取任何音訊**，只保存影片 ID、開始時間與譜面設定。
- 依 YouTube 規範，遊玩時影片會顯示在畫面上方，不會被音符或介面遮擋。
- 有些影片禁止嵌入播放（常見於官方 MV、YouTube Music 官方音源）或有年齡、地區限制，遊戲會顯示原因，請換其他上傳版本。
- 嵌入播放器拿不到音訊波形，YouTube 歌曲使用 **BPM 節拍譜**：請設定 BPM（可用 TAP 測速）、開始時間與第一拍的 Offset。
- 拖動影片進度條或從影片控制列暫停，遊戲會自動暫停；按「繼續」會回到原本的位置。

## 專案結構

```
src/            TypeScript 原始碼（core / storage / sync / audio / chart / yt / ui / pages / live / main）
build.mjs       把 TS 與 CSS 打包成單一 dist/index.html
dist/           已建置好的網站（Vercel 會重新建置）
supabase/       PHASE 8 使用的資料庫結構（schema.sql）
vercel.json     Vercel 部署設定
```
