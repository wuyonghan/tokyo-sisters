# Tokyo Sisters ♡

東京 2027/01/19–01/26 三人共編旅行網站 starter project。

## 已建立的前端

- 粉色日系旅行手帳風格、手機版響應式介面
- 首頁、每日行程、旅遊情報收集箱、區域清單、旅費記帳、備忘
- Google OAuth 登入流程（需要 Supabase 設定）
- 共享資料表讀寫程式（需要 Supabase schema 與三人會員資料）
- 匯率可調整、日幣支出記錄
- 目前已知行程：JX800/JX803、哈利波特影城、KKday 富士山團、澀谷購物日等

## 重要限制

這個專案目前是可部署的 MVP 起始程式，不是已上線網站。Google 登入、三人同步及持久化資料必須在 Supabase 設定完成後才會啟用。AI 自動解析連結、重複景點合併、Google Maps 路線仍是下一階段功能，不能在未接上 AI/API 前宣稱已經自動運作。

## 需要的服務

1. 建立 Supabase 專案。
2. 在 Supabase Authentication > Providers 啟用 Google。
3. 設定 Google Cloud OAuth Client，將 Supabase callback URL 加入 redirect URI。
4. 在 Supabase SQL Editor 執行 `supabase/schema.sql`。
5. 在 `trip_members` 表新增三位登入者的 UUID，分別指定 member_name 為 吳、翁、盧。
6. 在 Supabase Authentication URL Configuration 設定正式網站 URL 及 localhost 開發 URL。
7. 將 `.env.example` 複製為 `.env.local`，填入 Supabase Project URL 與 anon/public key。
8. 安裝並啟動：

```bash
npm install
npm run dev
```

## 部署到 Vercel

1. 將此資料夾推送到 GitHub repository。
2. 在 Vercel 匯入該 repository。
3. 設定環境變數：
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_TRIP_ID` = `tokyo-sisters-2027`
4. Build command: `npm run build`
5. Output directory: `dist`
6. 部署後，把 Vercel 網址加入 Supabase Auth redirect URLs。

## Google 登入設定注意事項

Google OAuth 需要 Google Cloud 專案、OAuth consent screen、OAuth Client ID/Secret，並將 Supabase 提供的 callback URL 加入 Google Authorized redirect URIs。Client Secret 只填在 Supabase Dashboard，不放進前端 `.env`。

## 三人會員設定

需先讓三位使用者各自用 Google 登入一次，再從 Supabase Auth Users 找到三人的 UUID，執行：

```sql
insert into public.trip_members(trip_id,user_id,member_name) values
('tokyo-sisters-2027','吳的AUTH-USER-UUID','吳'),
('tokyo-sisters-2027','翁的AUTH-USER-UUID','翁'),
('tokyo-sisters-2027','盧的AUTH-USER-UUID','盧');
```

請把示例 UUID 替換為真實 UUID。不要把 service_role key 放進前端。

## 下一階段建議

- 加入 itinerary 表格及拖曳排序、即時更新
- Edge Function + AI API：解析 URL/貼文文字，輸出景點名稱、地址、區域、摘要、標籤
- duplicate_key 正規化與重複地點合併 UI
- Google Maps Places / Directions 連結與逐日路線
- 支出分攤對象、代墊與結算
- 住宿精確地址、KKday voucher 詳細時間補齊
