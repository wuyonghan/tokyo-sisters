// 種子內容與合併邏輯（純函式，無瀏覽器/Supabase 依賴，方便測試）
// 流程：候選店家先放在情報收集箱（links），三人都喜歡後才由使用者按鈕加入行程；
// 每日行程 seed 只保留已定案的 1/19、1/20、1/26，1/21–1/25 留空等加入。
const reel = code => `https://www.instagram.com/reel/${code}/`

export const initial = {
  itinerary: {
    '2027-01-19': [
      { id: 'seed-0119-flight', time: '08:25', title: '星宇航空 JX800 桃園 → 成田', area: '桃園機場 → 成田機場', note: '抵達東京', status: '已定案' },
      { id: 'seed-0119-airbnb', time: '下午', title: 'Airbnb 入住（Room 103）', area: '東京', note: '確切地點待定，拿到地址後再微調每日動線', status: '已定案' },
      { id: 'seed-0119-harrypotter', time: '下午', title: '哈利波特影城 Warner Bros. Studio Tour Tokyo', area: '練馬區', note: '參觀與官方商店，留意入場時段', status: '已定案' }
    ],
    '2027-01-20': [
      { id: 'seed-0120-meet', time: '07:45', title: '新宿西口集合', area: '新宿', note: 'KKday 富士山一日遊集合點', status: '已購買' },
      { id: 'seed-0120-fuji', time: '一日遊', title: '河口湖・富士山一日遊', area: '山梨縣', note: 'KKday 已購買 NT$1,604；河口湖一帶、新倉山淺間公園、御殿場 Outlet。依天氣確認富士山能見度', status: '已購買' }
    ],
    '2027-01-21': [],
    '2027-01-22': [],
    '2027-01-23': [],
    '2027-01-24': [],
    '2027-01-25': [],
    '2027-01-26': [
      { id: 'seed-0126-checkout', time: '上午', title: '整理行李與伴手禮、退房', area: '東京', note: '前往機場', status: '已定案' },
      { id: 'seed-0126-flight', time: '15:40', title: '星宇航空 JX803 成田 → 桃園', area: '成田機場 → 桃園機場', note: '回家', status: '已定案' }
    ]
  },
  links: [
    { id: 'seed-link-DgZmU7oxNkT', title: '東京六間私藏美食（牛舌荒・黑色炸豬排・綾川拉麵等）', url: reel('DgZmU7oxNkT'), category: '餐廳', note: '新宿／原宿／惠比壽／銀座，三人喜歡後可加入行程', by: '盧', area: "新宿・原宿・惠比壽・銀座", address: "牛たん荒：西新宿1-16-4／とんとん：神宮前6-1-6／綾川：恵比寿1-21-18／極GOKU：銀座8-2-14", suggestedDate: '2027-01-24', likes: [] },
    { id: 'seed-link-DZcjLzUTciK', title: '活美登利 SUSHI KATSUMIDORI 迴轉壽司', url: reel('DZcjLzUTciK'), category: '餐廳', note: '影片分店不明；澀谷店、池袋店已歇業，現有目黒／蒲田／石神井公園店', by: '翁', area: "目黒", address: "東京都品川区上大崎3-1-1 アトレ目黒2 1F（目黒店）", suggestedDate: '2027-01-25', likes: [] },
    { id: 'seed-link-DfZbjlkPTlB', title: 'LA PORTA 老夫婦披薩店（亀戸）', url: reel('DfZbjlkPTlB'), category: '餐廳', note: '只收現金，備用日選項', by: '翁', area: "亀戸", address: "東京都江東区亀戸5-17-25", suggestedDate: '2027-01-25', likes: [] },
    { id: 'seed-link-DctPBhihEdX', title: '東京一日吃逛 Vlog（上野・銀座・麻布十番・惠比壽）', url: reel('DctPBhihEdX'), category: '餐廳', note: '寿司幸、博品館、モンタボー、IBREW 等三人喜歡後可加入行程', by: '翁', area: "上野・銀座・麻布十番・惠比壽", address: "寿司幸：上野4-2-11／博品館：銀座8-8-11／モンタボー：麻布十番2-3-3／IBREW：恵比寿南1-8-1", suggestedDate: '2027-01-24', likes: [] },
    { id: 'seed-link-Dbk8qIVBWTT', title: '淺草／鎌倉 15 選美食', url: reel('Dbk8qIVBWTT'), category: '餐廳', note: '只取淺草部分（今半、鴨to葱）', by: '盧', area: "淺草", address: "浅草今半：西浅草3-1-12／鴨to葱：雷門2-17-9", suggestedDate: '2027-01-22', likes: [] },
    { id: 'seed-link-De53HfFznvF', title: '牛舌的檸檬 厚切牛舌定食', url: reel('De53HfFznvF'), category: '餐廳', note: '東京分店：新宿／淺草／有樂町／澀谷／秋葉原', by: '盧', area: "澀谷", address: "東京都渋谷区道玄坂1-5-9（澀谷店；另有新宿／淺草／有樂町／秋葉原分店）", suggestedDate: '2027-01-21', likes: [] },
    { id: 'seed-link-DJMJeh2St4f', title: '西洋菓子 しろたえ 起司蛋糕（赤坂）', url: reel('DJMJeh2St4f'), category: '甜點', note: '東京都港区赤坂4-1-4', by: '翁', area: "赤坂", address: "東京都港区赤坂4-1-4", suggestedDate: '2027-01-24', likes: [] },
    { id: 'seed-link-DeeRwOZSyyg', title: '東京夜晚超商烤布蕾', url: reel('DeeRwOZSyyg'), category: '甜點', note: '超商甜點，路上看到可買', by: '詠涵', area: "東京", address: "超商（無固定地址）", suggestedDate: '2027-01-25', likes: [] },
    { id: 'seed-link-Df94-l8zwKX', title: '東京 3 個免費觀景點', url: reel('Df94-l8zwKX'), category: '景點', note: 'Scramble Square／淺草文化觀光中心／Tower Hall Funabori', by: '翁', area: "澀谷・淺草・船堀", address: "Scramble Square：渋谷2-24-12／淺草文化觀光中心：雷門2-18-9／船堀：船堀4-1-1", suggestedDate: '2027-01-21', likes: [] },
    { id: 'seed-link-DYbI7DUyTAZ', title: '平井運動公園罌粟花海', url: reel('DYbI7DUyTAZ'), category: '景點', note: '季節限定，1 月看不到，不適用本次行程', by: '翁', area: "平井", address: "東京都江戸川区平井5丁目地先", suggestedDate: '2027-01-25', likes: [] },
    { id: 'seed-link-DfKY-sTxd1U', title: '澀谷「壁占」占卜牆 ¥999', url: reel('DfKY-sTxd1U'), category: '景點', note: '渋谷1-12-24 外壁，僅限無現金支付', by: '翁', area: "澀谷", address: "東京都渋谷区渋谷1-12-24 707渋谷ビル1F 外壁", suggestedDate: '2027-01-21', likes: [] },
    { id: 'seed-link-DeHRusSJ5Yq', title: 'THE TOKYO TOILET 17 座設計公廁地圖', url: reel('DeHRusSJ5Yq'), category: '景點', note: '代代木公園、惠比壽一帶，路過可看', by: '翁', area: "惠比壽・代代木", address: "東京多處（代代木公園、惠比壽一帶）", suggestedDate: '2027-01-21', likes: [] },
    { id: 'seed-link-DeCXxI9JhyO', title: '澀谷高樓電扶梯夕陽景', url: reel('DeCXxI9JhyO'), category: '景點', note: '澀谷拍照點', by: '翁', area: "澀谷", address: "澀谷站周邊高樓電扶梯", suggestedDate: '2027-01-21', likes: [] },
    { id: 'seed-link-DeoFi3RJtj3', title: '東京多景點自拍拍攝法', url: reel('DeoFi3RJtj3'), category: '景點', note: '澀谷十字路口等拍攝技巧', by: '翁', area: "澀谷", address: "澀谷十字路口一帶", suggestedDate: '2027-01-21', likes: [] },
    { id: 'seed-link-DfzX7BKyPds', title: '東京旅遊蒙太奇（澀谷・淺草寺・晴空塔）', url: reel('DfzX7BKyPds'), category: '景點', note: '行程氛圍參考', by: '詠涵', area: "澀谷・淺草・押上", address: "浅草寺：浅草2-3-1／晴空塔：押上1-1-2", suggestedDate: '2027-01-22', likes: [] },
    { id: 'seed-link-DfECDpsp3Rx', title: 'sanrio house 渋谷PARCO店', url: reel('DfECDpsp3Rx'), category: '購物', note: '澀谷限定辣妹風 Kitty，PARCO 5F', by: '盧', area: "澀谷", address: "東京都渋谷区宇田川町15-1 渋谷PARCO 5F", suggestedDate: '2027-01-21', likes: [] },
    { id: 'seed-link-DewVo2Lvb0o', title: '銀座三麗鷗商店', url: reel('DewVo2Lvb0o'), category: '購物', note: '現為 Sanrio NISHIGINZA店，西銀座2F', by: '盧', area: "銀座", address: "東京都中央区銀座4-1先 西銀座2F", suggestedDate: '2027-01-24', likes: [] },
    { id: 'seed-link-DQg49rYgU2k', title: '池袋太陽城購物指南', url: reel('DQg49rYgU2k'), category: '購物', note: '寶可夢中心、扭蛋區，備用日選項', by: '翁', area: "池袋", address: "東京都豊島区東池袋3-1-2", suggestedDate: '2027-01-25', likes: [] },
    { id: 'seed-link-DeW1C8dzg2R', title: '発酵SPA Re＋ 赤坂店 酵素浴', url: reel('DeW1C8dzg2R'), category: '體驗', note: '需訂位', by: 'bbbbbb_by', area: "赤坂", address: "東京都港区赤坂7-11-7 赤坂栗原ビルB1F", suggestedDate: '2027-01-24', likes: [] },
    { id: 'seed-link-Dc3Wn3ysNtD', title: 'HEAD SPA Kuu 頭皮 SPA', url: reel('Dc3Wn3ysNtD'), category: '體驗', note: '東京表參道／新宿兩家，建議先預約', by: '翁', area: "表參道・新宿", address: "表参道店：南青山5-11-2／新宿店：新宿3-36-6", suggestedDate: '2027-01-23', likes: [] },
    { id: 'seed-link-De3u__4o_pc', title: '日本編髮預約教學（Hotpepper Beauty）', url: reel('De3u__4o_pc'), category: '體驗', note: '約 ¥3,300，新宿一帶', by: '翁', area: "新宿", address: "新宿一帶（Hotpepper Beauty 預約店家）", suggestedDate: '2027-01-23', likes: [] },
    { id: 'seed-link-DdB3cMHBv78', title: 'Klook 東京地鐵 1／2／3 日券攻略', url: reel('DdB3cMHBv78'), category: '交通', note: '實體票 vs 電子 QR 票、兌換站', by: '翁', area: "東京", address: "東京地鐵各站兌換", suggestedDate: '2027-01-19', likes: [] }
  ],
  expenses: [],
  notes: [
    { id: 'seed-note-fuji-expense', text: '旅費待記帳：KKday 富士山一日遊 NT$1,604（1/20，已購買）。網站記帳以日圓為主，填入前先確認用台幣還是換算日圓、付款人是誰，不要擅自換算。' },
    { id: 'seed-note-katsumidori', text: '活美登利澀谷店、池袋店已結束營業，不要排；現有東京分店：目黒、蒲田、石神井公園。' },
    { id: 'seed-note-reserve', text: '需預約：発酵SPA Re＋ 赤坂店（訂位）、HEAD SPA Kuu、編髮（Hotpepper Beauty）。出發前確認營業時間與預約時段。' },
    { id: 'seed-note-poppy', text: '平井運動公園罌粟花海是季節限定，1 月看不到，已從行程移除，影片留在情報收集箱標記不適用。' },
    { id: 'seed-note-ninomiya', text: 'すし処 二ノ宮東京有 4 家分店（新宿歌舞伎町1-15-3／上野公園1-57／麻布十番1-10-10／恵比寿西1-9-5），影片未註明，排到哪區吃哪家。' },
    { id: 'seed-note-cash', text: 'LA PORTA（亀戸）只收現金；壁占い僅限無現金支付。' },
    { id: 'seed-note-airbnb', text: 'Airbnb 確切地點仍待定（Room 103），拿到地址後再微調 1/21–1/25 動線順序。' },
    { id: 'seed-note-inbox-flow', text: '情報收集箱：每筆情報三個人都按喜歡（3/3）後，「加入行程」按鈕才會啟用；日期可改，加入後在行程頁刪除即可回到可加入狀態。' },
    { id: 'seed-note-candidate', text: '情報收集箱流程：候選店家先放在收集箱，三個人（吳・翁・盧）都按喜歡後，按「加入行程」就會自動排入建議日期；同一餐多家店是二選一，不要全排。' }
  ],
  places: [
    { id: 'seed-place-scramble', name: 'Shibuya Scramble Square', area: '澀谷・原宿・表參道', address: '東京都渋谷区渋谷2-24-12' },
    { id: 'seed-place-kabe', name: '壁占い KABE URANAI', area: '澀谷・原宿・表參道', address: '東京都渋谷区渋谷1-12-24 707渋谷ビル1F 外壁' },
    { id: 'seed-place-sanrio-parco', name: 'sanrio house 渋谷PARCO店', area: '澀谷・原宿・表參道', address: '東京都渋谷区宇田川町15-1 渋谷PARCO 5F' },
    { id: 'seed-place-gyutan-shibuya', name: '牛たんの檸檬 渋谷店', area: '澀谷・原宿・表參道', address: '東京都渋谷区道玄坂1-5-9 ザ・レンガビル4A' },
    { id: 'seed-place-tonton', name: 'さつまやとんとん 原宿', area: '澀谷・原宿・表參道', address: '東京都渋谷区神宮前6-1-6 角田ビル2F' },
    { id: 'seed-place-spa-omotesando', name: 'HEAD SPA Kuu 表参道店', area: '澀谷・原宿・表參道', address: '東京都港区南青山5-11-2 SANWA南青山ビル6F' },
    { id: 'seed-place-medeldeli', name: 'medel deli 恵比寿店', area: '惠比壽', address: '東京都渋谷区恵比寿西1-17-1 プルミエール恵比寿1F' },
    { id: 'seed-place-ayakawa', name: '手打 親鶏中華そば 綾川 本店', area: '惠比壽', address: '東京都渋谷区恵比寿1-21-18 ライツ恵比寿1F' },
    { id: 'seed-place-ibrew', name: 'CRAFT BEER BAR IBREW EBISU', area: '惠比壽', address: '東京都渋谷区恵比寿南1-8-1 STM恵比寿ビルB2F' },
    { id: 'seed-place-culture', name: '浅草文化観光センター', area: '淺草・上野・押上', address: '東京都台東区雷門2-18-9' },
    { id: 'seed-place-sensoji', name: '浅草寺', area: '淺草・上野・押上', address: '東京都台東区浅草2-3-1' },
    { id: 'seed-place-imahan', name: '浅草今半 国際通り本店', area: '淺草・上野・押上', address: '東京都台東区西浅草3-1-12' },
    { id: 'seed-place-gyutan-asakusa', name: '牛たんの檸檬 浅草店', area: '淺草・上野・押上', address: '東京都台東区浅草2-9-13 TACT浅草2F' },
    { id: 'seed-place-kamotonegi', name: 'らーめん鴨to葱 浅草店', area: '淺草・上野・押上', address: '東京都台東区雷門2-17-9 Relink KAMINARIMON 1F' },
    { id: 'seed-place-sushiko', name: '寿司幸（上野）', area: '淺草・上野・押上', address: '東京都台東区上野4-2-11' },
    { id: 'seed-place-skytree', name: '東京スカイツリー', area: '淺草・上野・押上', address: '東京都墨田区押上1-1-2' },
    { id: 'seed-place-goku', name: 'WAGYU SUKIYAKI 極〜GOKU〜 銀座店', area: '銀座・有樂町', address: '東京都中央区銀座8-2-14 銀座竜王ビル1F' },
    { id: 'seed-place-hakuhinkan', name: '博品館TOY PARK銀座本店', area: '銀座・有樂町', address: '東京都中央区銀座8-8-11' },
    { id: 'seed-place-sanrio-ginza', name: 'Sanrio NISHIGINZA店', area: '銀座・有樂町', address: '東京都中央区銀座4-1先 西銀座2F' },
    { id: 'seed-place-gyutan-yurakucho', name: '牛たんの檸檬 有楽町店', area: '銀座・有樂町', address: '東京都千代田区有楽町1-2-7 金田ビル2F' },
    { id: 'seed-place-ara', name: '牛たん荒 新宿西口店', area: '新宿', address: '東京都新宿区西新宿1-16-4 井門西新宿ビルB2F' },
    { id: 'seed-place-gyutan-shinjuku', name: '牛たんの檸檬 新宿総本店', area: '新宿', address: '東京都新宿区西新宿7-16-12 YSビルB1F' },
    { id: 'seed-place-spa-shinjuku', name: 'HEAD SPA Kuu 新宿店', area: '新宿', address: '東京都新宿区新宿3-36-6 大安ビル6F' },
    { id: 'seed-place-montthabor', name: '麻布十番モンタボー 本店', area: '赤坂・麻布十番', address: '東京都港区麻布十番2-3-3' },
    { id: 'seed-place-trespade', name: 'ミラノ ドルチェ トレ・スパーデ 麻布本店', area: '赤坂・麻布十番', address: '東京都港区東麻布2-12-3 島口ビル1F' },
    { id: 'seed-place-shirotae', name: '西洋菓子 しろたえ', area: '赤坂・麻布十番', address: '東京都港区赤坂4-1-4' },
    { id: 'seed-place-replus', name: '発酵SPA Re＋ 赤坂店', area: '赤坂・麻布十番', address: '東京都港区赤坂7-11-7 赤坂栗原ビルB1F' },
    { id: 'seed-place-sunshine', name: 'サンシャインシティ池袋', area: '池袋・亀戸・船堀（備用）', address: '東京都豊島区東池袋3-1-2' },
    { id: 'seed-place-laporta', name: 'LA PORTA（亀戸）', area: '池袋・亀戸・船堀（備用）', address: '東京都江東区亀戸5-17-25' },
    { id: 'seed-place-funabori', name: 'タワーホール船堀', area: '池袋・亀戸・船堀（備用）', address: '東京都江戸川区船堀4-1-1' },
    { id: 'seed-place-katsumidori', name: '回し寿司 活美登利 目黒店', area: '其他備選', address: '東京都品川区上大崎3-1-1 アトレ目黒2 1F' }
  ]
}

// 舊版 seed 曾把候選店家預先塞進 1/21–1/25 行程；未被修改的項目在合併時移除，
// 避免與「收集箱三人喜歡後加入」新流程重複。使用者改過標題的保留。
export const legacyCandidateSeed = {
  "seed-0121-scramble": "Shibuya Scramble Square 12 樓免費觀景",
  "seed-0121-kabe": "壁占い KABE URANAI（¥999 占卜牆）",
  "seed-0121-sanrio": "sanrio house 渋谷PARCO店",
  "seed-0121-gyutan-shibuya": "牛たんの檸檬 渋谷店",
  "seed-0121-medeldeli": "medel deli 恵比寿店",
  "seed-0121-ayakawa": "手打 親鶏中華そば 綾川 本店",
  "seed-0121-ibrew": "CRAFT BEER BAR IBREW EBISU",
  "seed-0122-culture": "浅草文化観光センター 8 樓展望台",
  "seed-0122-sensoji": "浅草寺",
  "seed-0122-imahan": "浅草今半 国際通り本店",
  "seed-0122-gyutan-asakusa": "牛たんの檸檬 浅草店",
  "seed-0122-kamotonegi": "らーめん鴨to葱 浅草店",
  "seed-0122-sushiko": "寿司幸（上野）",
  "seed-0122-skytree": "東京スカイツリー",
  "seed-0123-tonton": "さつまやとんとん 原宿",
  "seed-0123-spa": "HEAD SPA Kuu 表参道店",
  "seed-0123-hair": "日本編髮（Hotpepper Beauty 預約）",
  "seed-0124-goku": "WAGYU SUKIYAKI 極〜GOKU〜 銀座店",
  "seed-0124-hakuhinkan": "博品館TOY PARK銀座本店",
  "seed-0124-sanrio": "Sanrio NISHIGINZA店",
  "seed-0124-gyutan-yurakucho": "牛たんの檸檬 有楽町店",
  "seed-0124-ara": "牛たん荒 新宿西口店",
  "seed-0124-gyutan-shinjuku": "牛たんの檸檬 新宿総本店",
  "seed-0124-spa": "HEAD SPA Kuu 新宿店",
  "seed-0124-montthabor": "麻布十番モンタボー 本店",
  "seed-0124-trespade": "ミラノ ドルチェ トレ・スパーデ 麻布本店",
  "seed-0124-shirotae": "西洋菓子 しろたえ",
  "seed-0124-replus": "発酵SPA Re＋ 赤坂店",
  "seed-0125-station": "東京車站・丸之內散策",
  "seed-0125-lights": "丸之內燈飾・日比谷燈飾",
  "seed-0125-sunshine": "（備用）サンシャインシティ池袋",
  "seed-0125-laporta": "（備用）LA PORTA",
  "seed-0125-funabori": "（備用）タワーホール船堀 免費展望室"
}

const legacySamples = {
  'sample-1': '哈利波特相關景點',
  'sample-2': '河口湖・富士山',
  'sample-3': '東京購物日'
}

export const MEMBERS = ['吳', '翁', '盧']
const asArray = v => (Array.isArray(v) ? v : [])

// ---------- 已刪除 seed 的 tombstone ----------
// 使用者刪掉 seed 項目（備忘/情報/地點/行程/攻略原卡）時把 id 記進
// payload.deletedSeedIds，mergeSeed 不再補回來，刪掉就是刪掉。
export function isSeedId(id) {
  return typeof id === 'string' && id.startsWith('seed-')
}
// 攻略卡 id 是 guide-<原情報 id>，刪攻略卡時要 tombstone 原情報 id，
// 否則原情報會在收集箱復活。
export function seedIdOf(id) {
  if (isSeedId(id)) return id
  if (typeof id === 'string' && id.startsWith('guide-seed-')) return id.slice('guide-'.length)
  return null
}
export function normalizeDeletedSeedIds(ids) {
  const out = []
  for (const id of asArray(ids)) {
    const seedId = seedIdOf(id)
    if (seedId && !out.includes(seedId)) out.push(seedId)
  }
  return out
}
// 回傳加上 tombstone 的 trip（ids 可為單一 id 或陣列；非 seed id 忽略）
export function withDeletedSeedIds(trip, ids) {
  const list = Array.isArray(ids) ? ids : [ids]
  const next = normalizeDeletedSeedIds([...(trip?.deletedSeedIds || []), ...list])
  return { ...trip, deletedSeedIds: next }
}

// 情報卡附加欄位清理（回傳新物件，不改原物件）：
// image 只留 http(s) 或 data:image（自己上傳的圖）、siteName/imageSource 只留字串、
// rating/reviewCount/lat/lng 轉成合法數字（匯入整理結果帶的評分與座標），不合法就移除該欄位。
export function sanitizeLinkFields(link) {
  if (!link || typeof link !== 'object') return link
  const clean = { ...link }
  if (clean.image !== undefined && !/^https?:\/\//i.test(String(clean.image)) && !/^data:image\/(png|jpeg|webp);base64,/i.test(String(clean.image))) delete clean.image
  for (const field of ['siteName', 'imageSource']) {
    if (clean[field] !== undefined && typeof clean[field] !== 'string') delete clean[field]
  }
  if (clean.rating !== undefined) {
    const rating = Number(clean.rating)
    if (Number.isFinite(rating) && rating > 0 && rating <= 5) clean.rating = rating
    else delete clean.rating
  }
  if (clean.reviewCount !== undefined) {
    const count = Number(clean.reviewCount)
    if (Number.isFinite(count) && count >= 0) clean.reviewCount = Math.round(count)
    else delete clean.reviewCount
  }
  for (const [field, max] of [['lat', 90], ['lng', 180]]) {
    if (clean[field] === undefined) continue
    const value = Number(clean[field])
    if (Number.isFinite(value) && Math.abs(value) <= max) clean[field] = value
    else delete clean[field]
  }
  return clean
}

// 把缺少的 seed 項目以 id 補進既有 payload，不刪除使用者資料。
// - 舊範例 sample 與舊版預塞的候選行程（未修改者）移除
// - links 補齊缺欄位（area/address/suggestedDate 等），likes 保留使用者已按的
// - deletedSeedIds 裡的 seed 不補回、若還在 payload 也移除（刪掉不復活）
export function mergeSeed(payload, members = MEMBERS) {
  const base = payload && typeof payload === 'object' ? payload : {}
  const merged = { ...initial, ...base }
  const deletedSeedIds = normalizeDeletedSeedIds(base.deletedSeedIds)
  const deleted = new Set(deletedSeedIds)
  merged.deletedSeedIds = deletedSeedIds

  const itinerary = {}
  const dates = new Set([...Object.keys(initial.itinerary), ...Object.keys(base.itinerary || {})])
  for (const date of dates) {
    const existing = asArray(base.itinerary?.[date]).filter(item => {
      if (!item) return false
      if (deleted.has(item.id)) return false
      if (legacySamples[item.id] && item.title === legacySamples[item.id]) return false
      if (legacyCandidateSeed[item.id] && item.title === legacyCandidateSeed[item.id]) return false
      return true
    })
    const existingIds = new Set(existing.map(item => item?.id))
    const missingSeed = asArray(initial.itinerary[date]).filter(item => !existingIds.has(item.id) && !deleted.has(item.id))
    itinerary[date] = [...missingSeed, ...existing]
  }
  merged.itinerary = itinerary

  const seedLinksById = new Map(initial.links.map(link => [link.id, link]))
  const existingLinks = asArray(base.links).filter(link => !deleted.has(link?.id)).map(link => {
    if (!link || typeof link !== 'object') return link
    const seed = seedLinksById.get(link.id)
    const filled = { ...link }
    if (seed) {
      for (const field of ['title', 'category', 'note', 'by', 'area', 'address', 'suggestedDate', 'image', 'siteName', 'imageSource', 'rating', 'reviewCount', 'lat', 'lng']) {
        if ((filled[field] === undefined || filled[field] === '') && seed[field] !== undefined) filled[field] = seed[field]
      }
    }
    // 評分/座標/圖片來源等附加欄位保留（匯入的卡不在 seed 裡也一樣），只清不合法的值
    const clean = sanitizeLinkFields(filled)
    clean.likes = asArray(link.likes).filter(name => members.includes(name))
    return clean
  })
  const existingLinkIds = new Set(existingLinks.map(item => item?.id))
  merged.links = [...initial.links.filter(item => !existingLinkIds.has(item.id) && !deleted.has(item.id)), ...existingLinks]

  for (const key of ['places', 'notes']) {
    const existing = asArray(base[key]).filter(item => !deleted.has(item?.id))
    const existingIds = new Set(existing.map(item => item?.id))
    merged[key] = [...asArray(initial[key]).filter(item => !existingIds.has(item.id) && !deleted.has(item.id)), ...existing]
  }

  merged.expenses = asArray(base.expenses)
  return merged
}
