# Tokyo Sisters — 可新增多個行程的旅行網站

React + Vite 旅行規劃網站。第一個行程是 Tokyo Sisters 東京行
（2027/01/19–2027/01/26，吳・翁・盧），之後可自由新增不同日期、
不同目的地、不同成員的新行程（例如京都賞楓、跟家人出遊），
每個行程的每日行程、情報收集箱、地圖、記帳、備忘彼此獨立。

## 已完成（Completed）

- 粉色響應式儀表板與導覽（維持原設計語言）
- 多行程（資料模型 v2）：側邊欄可切換行程、新增行程（標題／副標題／目的地／開始與結束日期／成員名字，逗號或換行分隔）、編輯目前行程基本資料、刪除行程（需確認，至少保留一個，東京行也可刪）。新行程的每日頁籤依日期自動產生；收集箱投票門檻＝該行程全部成員、記帳分攤依該行程成員動態產生；富士山天氣頁只在東京行顯示
- 每日行程 2027/01/19–01/26：1/19、1/20、1/26 已定案／已購買並預載；1/21–1/25 只顯示當日主題、行程留空，等情報收集箱三人喜歡後加入（見下方流程）；每日顯示主題與狀態標籤
- 情報收集箱（候選池）：預載 22 支東京 IG 影片（標題、分類、區域、地址、建議日期、備註、分享者），支援分類篩選 chips，也可手動新增（網址、分類、標題、區域、備註）
- 情報收集箱「貼上連結自動抓取」：貼上網址後按「自動抓取」，後端 `api/link-preview.js`（Vercel Serverless Function）讀取公開網頁的 Open Graph／Twitter Card／標題／說明／縮圖，自動帶入尚未手動填寫的標題與備註（不覆蓋手填內容），縮圖會存在情報上並顯示在卡片；抓不到時顯示原因並保留手動填寫。詳見下方「連結自動抓取」
- 三人喜歡後加入行程：每筆情報有吳・翁・盧三個喜歡按鈕（可 toggle，顯示 x/3 人喜歡）；三人都喜歡後「加入行程」按鈕才啟用，按下自動排入每日行程（日期預設依情報的 suggestedDate 或區域對照：澀谷/惠比壽→1/21、淺草/上野/押上→1/22、原宿/表參道→1/23、銀座/新宿/麻布/赤坂→1/24、東京車站/丸之內/日比谷/池袋→1/25，其他→1/25，卡片上可改日期；時間依分類預設：餐廳中午、甜點下午、景點/購物/體驗/交通上午、其他下午，卡片上可改）。加入的行程帶 sourceLinkId 防重複，卡片顯示「已加入 1/X 行程」；在行程頁刪掉該項目後，收集箱自動恢復可加入
- 景點地圖：31 個地點依區域分組顯示地址，每筆附 Google Maps 搜尋連結（保留原粉色 placeholder 圖）
- 旅費記帳：日圓支出、分攤計算，以及最終結算建議（greedy 結算、金額取整到日圓，顯示誰付給誰多少）
- 收藏備忘：預載預約提醒、歇業警告、季節限定警告、富士山費用待記帳等 8 則
- 河口湖天氣查詢（Open-Meteo，僅近期預報）
- 選配 Supabase Auth（Google OAuth）與雲端儲存；無 Supabase 時用 localStorage
- Seed 合併：見下方「Seed 合併行為」

## 1. Run locally

Install Node.js 20+ (recommended), then:

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually http://localhost:5173).

## 2. Connect Supabase

1. In the project root, copy `.env.example` to `.env.local`.
2. Fill in:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY` (or Supabase publishable key)
3. Restart the dev server.

Do not place a `service_role` key in a Vite environment variable. Anything prefixed with `VITE_` is exposed to the browser.

### Google OAuth

In Supabase Authentication → Providers → Google, enable Google and enter the OAuth Client ID and Client Secret from Google Cloud.

In Supabase Authentication → URL Configuration:
- Add the local redirect URL: `http://localhost:5173/`
- Add your deployed site URL, e.g. `https://YOUR-SITE.vercel.app/`
- Add the deployed URL to Google Cloud's authorized redirect URI as shown by Supabase (usually `https://YOUR_PROJECT.supabase.co/auth/v1/callback`).

## 3. Database

The app stores one JSON workspace payload (data model v2) in `public.trip_workspace`:
`{ version: 2, activeTripId, trips: [...] }`, where each trip carries its own
title/destination/dates/members/itinerary/links/places/expenses/notes.
No schema change is needed for multiple trips. Note that everyone who can log in
shares **all** trips in the workspace; per-trip membership/permissions would
require a schema + RLS redesign (one row per trip, member allowlists).

舊版 v1 payload（`{ itinerary, links, places, expenses, notes }`，不論在
localStorage 或 Supabase）載入時會自動遷移成 v2 的第一個行程
（Tokyo Sisters 東京行，id `tokyo-sisters-2027`），使用者資料不遺失；
seed 合併只套用到東京行，使用者刪掉東京行後不會被復活。
下次儲存即把 v2 寫回同一列。

`supabase/schema_additive.sql` creates that table if it does not exist. It includes basic authenticated-user RLS policies for a shared trip. **This is a starter policy, not a strict three-person allowlist.** Before inviting others, replace broad authenticated access with policies that allow only the three travellers' Supabase Auth user IDs.

Important: the previous project may already contain tables/schema. Do not run this SQL blindly against an existing database. Compare it with the current schema first. This script only manages `trip_workspace`, but it replaces policies with the same names on that table.

## 4. 部署到 Vercel（Deploy）

1. 本機先驗證：`npm install && npm run build` 必須成功。
2. 把此資料夾 push 到 GitHub repository（不要 commit `.env.local`）。
3. 在 Vercel Import 該 repository（Framework 選 Vite，Build Command `npm run build`，Output `dist`）。
4. 在 Vercel Project Settings → Environment Variables 設定 `VITE_SUPABASE_URL` 與 `VITE_SUPABASE_ANON_KEY`（不要放 service_role key）。
5. Deploy 後，把正式網址加到 Supabase Auth → URL Configuration 的 Redirect URLs。
6. 若是更新既有部署：push 到原 repo 的部署分支，Vercel 會自動重新部署；既有使用者資料會透過 seed 合併補上新內容，不需清資料。

## 5. Seed 合併行為（重要）

`src/lib/seed.js` 的 `mergeSeed()`（`storage.js` 轉出）會在載入 localStorage 或
Supabase payload 時，以 `id` 為準把缺少的 seed 項目補進
`itinerary`／`links`／`places`／`notes`，不刪除使用者既有資料
（`expenses` 完全保留使用者資料，不塞 seed）。
- 情報（links）：既有項目補齊缺欄位（title／category／note／by／area／address／suggestedDate／image／siteName；舊資料沒有 image／siteName 也相容，不合法的 image 值會被移除），
  `likes` 保留使用者已按的喜歡，只濾掉非三人名單的值。
- 舊 starter 的 `sample-1/2/3` 範例、以及舊版 seed 預先塞進 1/21–1/25 的候選行程項目，
  若未被修改（標題相同）會被移除，避免與「收集箱三人喜歡後加入」流程重複；
  使用者改過標題或自己新增的行程一律保留。

已知取捨：使用者若手動刪掉某個 seed 情報／地點／備忘，下次載入會被補回來。
若要永久刪除，請同時從 `seed.js` 的 seed 移除該項目後重新部署。
（行程項目不同：seed 只含已定案日，刪掉加入的候選行程不會被補回。）

## 連結自動抓取（情報收集箱）

使用方式：在情報收集箱貼上網址 → 按「自動抓取」→ 成功時標題、備註
（來自頁面說明）與縮圖會自動帶入（只填你還沒手動填的欄位，不會覆蓋
手填內容）→ 選分類、按「收進情報箱」。縮圖會顯示在情報卡片上。

- 部署後自動可用：`api/link-preview.js` 是 Vercel Serverless Function，
  跟著網站一起部署後就有 `POST /api/link-preview`，**不需要新增任何
  環境變數或金鑰**。部署步驟與之前完全相同，只是記得把 `api/` 資料夾
  一起上傳到 GitHub（它在專案根目錄，和 `src/` 同層）。
- 本機 `npm run dev`（Vite）沒有 `/api`，按自動抓取會提示「部署到
  Vercel 後可用」，表單其他功能照常，可先手動填寫。若想在本機測
  抓取功能，可用 Vercel CLI 的 `vercel dev`（選配，非必要）。
- Instagram／Threads 可能抓不到：這支功能只讀公開網頁的 Open Graph／
  Twitter Card metadata，不帶登入 cookie、不繞過登入或反爬蟲。IG／
  Threads 經常只回登入頁或直接擋下非瀏覽器請求，這時會顯示抓不到的
  原因，標題和備註手動填就好，連結本身一樣收得進情報箱。**不保證
  每條 IG／Threads 連結都抓得到**；一般公開網頁（部落格、店家官網、
  新聞、YouTube 等）成功率較高。
- 安全限制（SSRF 防護）：只允許 http/https 與標準 port（80/443）、
  不允許 URL 內含帳密；拒絕 localhost、`.local`/`.internal`、雲端
  metadata 主機名與單一標籤內網名稱；IP 字面值與 DNS 解析結果逐一
  檢查私網／保留範圍，任一筆落在私網就拒絕；redirect 最多 5 跳且
  每跳重新驗證；有逾時（約 9 秒）、回應大小上限（1 MB）、content-type
  只接受 HTML；不帶 cookie／授權、不執行 JavaScript。已知殘餘風險：
  DNS 檢查與實際連線是兩次解析，理論上有 DNS rebinding 的時間差；
  對個人旅行網站已足夠，若未來開放給陌生人大量使用，建議再加
  速率限制與登入驗證。

## 6. 剩餘限制（Current limitations）

- Supabase RLS 目前是 starter 的 authenticated 政策，**不是成員 allowlist**：任何能登入的人都能讀寫全部行程。若要每行程獨立權限（不同行程不同人可見），需改 schema（一行程一列）與 RLS 政策。
- 雲端同步是單一 JSON workspace row，沒有即時同步（realtime）與衝突處理；多人同時編輯可能互相覆寫。
- 編輯行程改日期不會刪除範圍外的既有行程項目（只是頁籤不顯示）；改成員後，舊情報的 likes 與舊支出的付款/分攤若含已移除成員，統計只計目前成員。
- Google 登入需正確設定 Supabase 與 Google Cloud。
- 天氣用 Open-Meteo 河口湖座標，只涵蓋近期天數；2027/01 的逐日預報要出發前 7～10 天再看，且不等於富士山能見度。
- 情報收集箱的自動抓取只讀公開網頁的 metadata（標題／說明／縮圖），不讀貼文全文；Instagram／Threads 可能因登入牆或反爬蟲擋下而抓不到，屬平台限制，屆時手動填標題與備註即可（詳見下方「連結自動抓取」）。
- 景點地圖是區域清單＋Google Maps 連結，不是站內互動地圖。
- 富士山 KKday NT$1,604 尚未入帳：記帳以日圓為主，請先確認幣別與付款人再手動記入，避免換算錯誤。
- 候選店家在情報收集箱，加入行程後狀態為「候選」；營業時間、預約與地址請出發前再確認。

## 7. Handoff note

Before continuing development, compare this starter with the original Tokyo Sisters project and preserve any existing Supabase tables/data. Never commit `.env.local`, OAuth secrets, or Supabase service-role keys.
