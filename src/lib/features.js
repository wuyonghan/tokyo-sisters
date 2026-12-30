// 質感升級新增的純函式（匯率、座標、行李清單、旅途模式），方便測試。
// 全部向後相容：舊資料沒有新欄位時給預設值，不 crash。
import { countryOf, defaultRateForCurrency, formatMoney } from './countries.js'

export const DEFAULT_EXCHANGE_RATE = 0.21 // 1 JPY = 0.21 TWD

// rate = 1 單位當地貨幣約多少台幣（越南盾 0.00125、美金 32 都合法）
export function normalizeRate(rate, fallback = DEFAULT_EXCHANGE_RATE) {
  const n = Number(rate)
  const fb = Number(fallback)
  return Number.isFinite(n) && n > 0 && n < 1000 ? n
    : (Number.isFinite(fb) && fb > 0 ? fb : DEFAULT_EXCHANGE_RATE)
}

// 支出的幣別：存了什麼就是什麼（改國家不轉換舊帳）；舊支出沒欄位 → 當地貨幣（東京行=日圓）
export function expenseCurrency(expense, localCurrency = 'JPY') {
  const cur = String(expense?.currency || '').trim().toUpperCase()
  return /^[A-Z]{3}$/.test(cur) ? cur : localCurrency
}

// 換算成台幣（結算基準）：台幣不換；當地貨幣用行程匯率；
// 其他外幣（改國家前的舊帳）用該幣別近似匯率，不遺失金額。
export function toTWD(amount, currency, rate = DEFAULT_EXCHANGE_RATE, localCurrency = 'JPY') {
  const n = Number(amount) || 0
  const cur = String(currency || localCurrency).toUpperCase()
  if (cur === 'TWD') return n
  if (cur === localCurrency) return n * normalizeRate(rate, defaultRateForCurrency(cur) ?? DEFAULT_EXCHANGE_RATE)
  const approx = defaultRateForCurrency(cur)
  return approx ? n * approx : n
}

export function expenseTWD(expense, rate, localCurrency = 'JPY') {
  return toTWD(expense?.amount, expenseCurrency(expense, localCurrency), rate, localCurrency)
}

export const formatJPY = n => formatMoney(n, 'JPY')
export const formatTWD = n => formatMoney(n, 'TWD')
export { formatMoney }
export function formatExpense(expense, rate, localCurrency = 'JPY') {
  return formatMoney(expense?.amount, expenseCurrency(expense, localCurrency))
}

// ---------- 座標 ----------
export function isValidCoord(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 && !(lat === 0 && lng === 0)
}

export function itemCoord(item) {
  const lat = Number(item?.lat), lng = Number(item?.lng)
  return isValidCoord(lat, lng) ? { lat, lng } : null
}

// 解析使用者貼上的座標或 Google Maps 連結：
// "35.68, 139.76"、.../@35.68,139.76,17z、?q=35.68,139.76、!3d35.68!4d139.76
export function parseCoordinates(input) {
  const text = String(input || '').trim()
  if (!text) return null
  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|center)=(-?\d+(?:\.\d+)?)(?:%2C|,)(-?\d+(?:\.\d+)?)/i,
    /^(-?\d+(?:\.\d+)?)\s*[,，\s]\s*(-?\d+(?:\.\d+)?)$/
  ]
  for (const re of patterns) {
    const m = text.match(re)
    if (m) {
      const lat = Number(m[1]), lng = Number(m[2])
      if (isValidCoord(lat, lng)) return { lat, lng }
    }
  }
  return null
}

export function mapsSearchUrl(place) {
  const coord = itemCoord(place)
  const query = coord ? `${coord.lat},${coord.lng}`
    : `${place?.name || place?.title || ''} ${place?.address || place?.area || ''}`.trim()
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

export function mapsDirectionsUrl(place) {
  const coord = itemCoord(place)
  const dest = coord ? `${coord.lat},${coord.lng}`
    : `${place?.name || place?.title || ''} ${place?.address || place?.area || ''}`.trim()
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`
}

// ---------- 行李清單 ----------
export const PACKING_CATEGORIES = ['證件與金錢', '電子用品', '藥品與盥洗', '衣物', '其他']
export const DEFAULT_PACKING = [
  ['護照', '證件與金錢'], ['錢包與信用卡', '證件與金錢'], ['外幣現金', '證件與金錢'],
  ['機票／訂房確認信', '證件與金錢'], ['旅遊保險資料', '證件與金錢'],
  ['手機充電線', '電子用品'], ['充電器／轉接頭', '電子用品'], ['行動電源（隨身攜帶）', '電子用品'],
  ['耳機', '電子用品'], ['相機', '電子用品'],
  ['常備藥品', '藥品與盥洗'], ['牙刷牙膏', '藥品與盥洗'], ['保養品與防曬', '藥品與盥洗'],
  ['隱形眼鏡／眼鏡', '藥品與盥洗'], ['衛生用品', '藥品與盥洗'],
  ['換洗衣物', '衣物'], ['睡衣', '衣物'], ['外套', '衣物'], ['好走的鞋', '衣物'], ['購物袋／行李秤', '其他'],
  ['雨傘', '其他'], ['水壺', '其他'], ['零食', '其他']
].map(([label, category], i) => ({ id: `pack-default-${i}`, label, category, done: false }))

// 個人行李範本（精簡常見個人用品，第一次開啟才種子）
export const DEFAULT_PERSONAL_PACKING = [
  ['護照', '證件與金錢'], ['錢包', '證件與金錢'],
  ['手機充電線', '電子用品'], ['行動電源（隨身攜帶）', '電子用品'], ['耳機', '電子用品'],
  ['常備藥品', '藥品與盥洗'], ['盥洗用品', '藥品與盥洗'], ['保養品', '藥品與盥洗'],
  ['換洗衣物', '衣物'], ['睡衣', '衣物']
].map(([label, category], i) => ({ id: `pack-mine-${i}`, label, category, done: false }))

export const PACKING_UNCATEGORIZED = '未分類'
const cleanCategory = v => String(v || '').trim().slice(0, 30)

// assignee：userId（指定某人帶）| 'all'（大家都要帶）| null（未指定，舊資料預設）
// doneByList：勾過的人（'all' 時各自勾）；doneBy 保留給舊版相容（= 清單第一人）
// category：自由文字（使用者可改名/新增分類）；舊資料沒分類 → 「其他」
function normalizePackingItems(packing) {
  return packing
    .filter(x => x && typeof x === 'object' && String(x.label || '').trim())
    .map((x, i) => {
      const assignee = typeof x.assignee === 'string' && x.assignee.trim() ? x.assignee.trim() : null
      const doneByList = [...new Set([
        ...(Array.isArray(x.doneByList) ? x.doneByList : []),
        ...(x.done && x.doneBy ? [x.doneBy] : [])
      ].filter(v => typeof v === 'string' && v))]
      return {
        id: String(x.id || `pack-${i}`),
        label: String(x.label).trim(),
        category: cleanCategory(x.category) || '其他',
        done: Boolean(x.done),
        assignee,
        ...(doneByList.length ? { doneByList, doneBy: doneByList[0] } : {})
      }
    })
}

// 共用 packing 為 null/undefined（舊資料）→ 預設清單；陣列（包含空陣列）→ 照用
export function normalizePacking(packing) {
  if (!Array.isArray(packing)) return DEFAULT_PACKING.map(x => ({ ...x }))
  return normalizePackingItems(packing)
}

// 個人行李 { [userId]: items }；舊資料沒有 → {}
// 注意：key 不存在＝還沒種子範本；key 存在且為 []＝使用者刪光，不復活
export function normalizePackingByUser(packingByUser) {
  if (!packingByUser || typeof packingByUser !== 'object' || Array.isArray(packingByUser)) return {}
  const out = {}
  for (const [userId, items] of Object.entries(packingByUser)) {
    if (userId && Array.isArray(items)) out[userId] = normalizePackingItems(items)
  }
  return out
}

// 某人的個人清單：還沒種子過 → 範本；種子過（包含刪光）→ 照存的
export function personalPacking(trip, userId) {
  const byUser = normalizePackingByUser(trip?.packingByUser)
  if (!userId || !Object.prototype.hasOwnProperty.call(byUser, userId)) {
    return DEFAULT_PERSONAL_PACKING.map(x => ({ ...x }))
  }
  return byUser[userId]
}

// 回傳套用個人清單後的新 trip（不動共用 packing、不動其他人的清單）
// categories 有給才一併存個人分類清單（空陣列也照存，刪掉的分類不復活）
export function withPersonalPacking(trip, userId, next, categories) {
  const out = {
    ...trip,
    packingByUser: { ...normalizePackingByUser(trip?.packingByUser), [userId]: normalizePackingItems(next || []) }
  }
  if (categories !== undefined) {
    out.packingCategoriesByUser = {
      ...normalizePackingCategoriesByUser(trip?.packingCategoriesByUser),
      [userId]: normalizePackingCategoryList(categories)
    }
  }
  return out
}

// ---------- 行李分類（大標題可改名/新增/刪除） ----------
// 分類清單獨立存（共用 packingCategories、個人 packingCategoriesByUser），
// 這樣空分類留得住、改名/刪掉的分類不會被預設值補回來。
// stored 不是陣列（舊資料）→ 從項目現有分類推導：預設分類照原順序、
// 自訂分類照出現順序。stored 是陣列 → 以它為準，項目用到但清單沒有的補在後面。
export function normalizePackingCategoryList(categories) {
  if (!Array.isArray(categories)) return null
  return [...new Set(categories.map(cleanCategory).filter(Boolean))]
}

export function normalizePackingCategoriesByUser(byUser) {
  if (!byUser || typeof byUser !== 'object' || Array.isArray(byUser)) return {}
  const out = {}
  for (const [userId, cats] of Object.entries(byUser)) {
    const list = normalizePackingCategoryList(cats)
    if (userId && list) out[userId] = list
  }
  return out
}

export function packingCategoriesOf(list, stored) {
  const items = Array.isArray(list) ? list : []
  const itemCats = [...new Set(items.map(x => cleanCategory(x?.category) || '其他'))]
  const explicit = normalizePackingCategoryList(stored)
  if (!explicit) {
    const known = PACKING_CATEGORIES.filter(c => itemCats.includes(c))
    return [...known, ...itemCats.filter(c => !known.includes(c))]
  }
  return [...explicit, ...itemCats.filter(c => !explicit.includes(c))]
}

// 改分類名：清單與項目一起改；改成已存在的分類名＝合併（不留重複標題）
export function renamePackingCategory(list, categories, oldName, newName) {
  const from = cleanCategory(oldName), to = cleanCategory(newName)
  const cats = packingCategoriesOf(list, categories)
  if (!from || !to || from === to) return { list: list || [], categories: cats }
  return {
    list: (list || []).map(x => (cleanCategory(x.category) === from ? { ...x, category: to } : x)),
    categories: [...new Set(cats.map(c => (c === from ? to : c)))]
  }
}

export function addPackingCategory(categories, name) {
  const cats = normalizePackingCategoryList(categories) || []
  const clean = cleanCategory(name)
  return clean && !cats.includes(clean) ? [...cats, clean] : cats
}

// 刪分類：裡面的項目移到「未分類」（刪「未分類」本身則移到「其他」），項目不遺失
export function deletePackingCategory(list, categories, name) {
  const target = cleanCategory(name)
  const cats = packingCategoriesOf(list, categories)
  if (!target || !cats.includes(target)) return { list: list || [], categories: cats }
  const fallback = target === PACKING_UNCATEGORIZED ? '其他' : PACKING_UNCATEGORIZED
  const nextList = (list || []).map(x => (cleanCategory(x.category) === target ? { ...x, category: fallback } : x))
  const moved = nextList.some(x => x.category === fallback)
  const nextCats = cats.filter(c => c !== target)
  if (moved && !nextCats.includes(fallback)) nextCats.push(fallback)
  return { list: nextList, categories: nextCats }
}

// 編輯項目文字/分類（空白文字不套用，避免把項目改沒了）
export function updatePackingItem(list, itemId, patch = {}) {
  return (list || []).map(x => {
    if (x.id !== itemId) return x
    const label = String(patch.label ?? x.label).trim()
    const category = cleanCategory(patch.category ?? x.category) || '其他'
    return { ...x, label: label || x.label, category }
  })
}

// 勾過的人（新 doneByList ＋舊 doneBy 相容）
export function packingDoneBy(item) {
  return [...new Set([
    ...(Array.isArray(item?.doneByList) ? item.doneByList : []),
    ...(item?.done && item?.doneBy ? [item.doneBy] : [])
  ].filter(v => typeof v === 'string' && v))]
}

// 完成判斷：'all' 要全員都勾；指定單人要本人勾；未指定任一人勾（既有行為）
export function packingItemDone(item, memberIds = []) {
  const members = (Array.isArray(memberIds) ? memberIds : []).filter(Boolean)
  const by = packingDoneBy(item)
  if (item?.assignee === 'all') {
    return members.length ? members.every(id => by.includes(id)) : Boolean(item.done)
  }
  if (item?.assignee) return by.includes(item.assignee) || (item.done && !by.length)
  return Boolean(item?.done)
}

export function packingListProgress(list, memberIds = []) {
  const items = Array.isArray(list) ? list : []
  const done = items.filter(x => packingItemDone(x, memberIds)).length
  return { done, total: items.length, percent: items.length ? Math.round((done / items.length) * 100) : 0 }
}

export function packingProgress(packing, memberIds = []) {
  return packingListProgress(normalizePacking(packing), memberIds)
}

// 勾選切換：
// - 'all'：切換自己在 doneByList，全員勾完 done 才 true
// - 指定單人：只有本人能勾（別人按了不變，避免假完成）
// - 未指定：任一人勾算完成，記錄 doneBy，取消清掉
export function togglePackingItem(list, itemId, userId, memberIds = []) {
  return (list || []).map(x => {
    if (x.id !== itemId) return x
    const by = packingDoneBy(x)
    if (x.assignee === 'all') {
      if (!userId) return x
      const next = by.includes(userId) ? by.filter(id => id !== userId) : [...by, userId]
      const members = (Array.isArray(memberIds) ? memberIds : []).filter(Boolean)
      const done = members.length ? members.every(id => next.includes(id)) : next.length > 0
      const { doneBy, doneByList, ...rest } = x
      return { ...rest, done, ...(next.length ? { doneByList: next, doneBy: next[0] } : {}) }
    }
    if (x.assignee && userId && x.assignee !== userId) return x
    if (x.done) { const { doneBy, doneByList, ...rest } = x; return { ...rest, done: false } }
    const who = x.assignee || userId
    return { ...x, done: true, ...(who ? { doneByList: [who], doneBy: who } : {}) }
  })
}

// 指定負責人（userId | 'all' | null）；換人就重置勾選，避免舊勾選算新負責人完成
export function setPackingAssignee(list, itemId, assignee) {
  const next = typeof assignee === 'string' && assignee.trim() ? assignee.trim() : null
  return (list || []).map(x => {
    if (x.id !== itemId) return x
    const { doneBy, doneByList, ...rest } = x
    return { ...rest, assignee: next, done: false }
  })
}

// ---------- 飛機／入境限制提醒（關鍵字比對，精簡一句，不硬擋） ----------
const FLIGHT_WARNING_RULES = [
  { re: /行動電源|充電寶|鋰電池|power\s?bank/i, text: '只能隨身、不能託運；每人最多 2 個、100Wh 以下' },
  { re: /電子菸|電子煙|加熱菸|加熱煙|iqos|vape/i, text: '只能隨身、不能託運，注意當地規定', jpText: '只能隨身、不能託運，注意日本規定' },
  { re: /藍牙耳機|耳機充電盒|充電盒|airpods/i, text: '充電盒隨身攜帶，不要託運' },
  { re: /肉乾|香腸|臘肉|火腿|肉鬆|肉類|牛肉|豬肉|雞肉|鴨肉|水果|蘋果|香蕉|橘子|柳橙|種子|植物|盆栽|土壤/, not: /刀/, text: '入境檢疫注意：肉類水果多半禁止／限制，別帶', jpText: '入境日本檢疫禁止／限制，別帶' },
  { re: /剪刀|美工刀|水果刀|菜刀|刀具|刀片|瑞士刀|指甲剪|開瓶器/, text: '尖銳物不能隨身，放託運' },
  { re: /打火機|火柴/, text: '隨身限 1 個、不能託運（依航空公司）' },
  { re: /髮膠|定型液|定型噴霧|殺蟲劑|噴霧罐|瓦斯罐|卡式瓦斯/, text: '易燃噴霧不能隨身，託運也限量' },
  { re: /酒精|啤酒|紅酒|白酒|清酒|威士忌|燒酒|梅酒|高粱|伏特加|^酒$|酒類/, not: /酒杯/, text: '放託運，注意濃度與數量限制' },
  { re: /暖暖包|自熱|加熱包|暖手寶/, text: '自熱／暖暖包可能被拒，出發前確認' },
  { re: /液體|化妝水|乳液|香水|防曬|洗髮精|沐浴乳|卸妝|精華液|噴霧|髮油|指甲油|漱口水|藥水|乳霜|面霜/, text: '隨身每瓶 100ml 以下裝透明夾鏈袋，大的託運' },
]
export function flightWarning(label, countryCode = 'JP') {
  const s = String(label || '').trim()
  if (!s) return null
  for (const rule of FLIGHT_WARNING_RULES) {
    if (rule.re.test(s) && !(rule.not && rule.not.test(s))) {
      return { text: countryOf(countryCode).code === 'JP' && rule.jpText ? rule.jpText : rule.text }
    }
  }
  return null
}

// ---------- 旅途模式／倒數 ----------
const TIME_WORDS = { '清晨': 360, '上午': 600, '中午': 720, '下午': 900, '傍晚': 1080, '晚上': 1140, '全天': 540, '一日遊': 480 }
export function timeToMinutes(time) {
  const text = String(time || '').trim()
  const m = text.match(/(\d{1,2}):(\d{2})/)
  if (m) return Number(m[1]) * 60 + Number(m[2])
  for (const [word, mins] of Object.entries(TIME_WORDS)) if (text.includes(word)) return mins
  return null
}

// 旅途模式一開始要顯示第幾站：
// 過去的日期 → 全部完成（回傳 items.length）；未來的日期 → 第 0 站；
// 今天 → 第一個時間還沒到的項目（沒時間的項目不跳過，維持順序）
export function initialNextIndex(items, date, today, nowMinutes) {
  const list = Array.isArray(items) ? items : []
  if (!list.length) return 0
  if (date < today) return list.length
  if (date > today) return 0
  const idx = list.findIndex(item => {
    const mins = timeToMinutes(item?.time)
    return mins === null || mins >= nowMinutes
  })
  return idx === -1 ? list.length : idx
}

export function daysUntil(startDate, today) {
  const a = Date.parse(`${startDate}T00:00:00Z`), b = Date.parse(`${today}T00:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) return null
  return Math.round((a - b) / 86400000)
}

export function countdownLabel(trip, today) {
  if (!trip?.startDate || !trip?.endDate) return ''
  if (today < trip.startDate) {
    const d = daysUntil(trip.startDate, today)
    return d === 1 ? '明天出發 ♡' : `還有 ${d} 天出發`
  }
  if (today <= trip.endDate) {
    const day = daysUntil(today, trip.startDate) + 1
    return `旅行第 ${day} 天 ♡`
  }
  return '這趟旅行結束了 ♡'
}

// ---------- 地圖連動：距離、交通估算、順路排序 ----------
// 兩點直線距離（公里），haversine
export function haversineKm(a, b) {
  if (!a || !b) return null
  const R = 6371
  const rad = d => d * Math.PI / 180
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function formatKm(km) {
  if (!Number.isFinite(km)) return ''
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`
}

// 相鄰兩站交通估算（直線距離 × 繞路係數，僅供參考、UI 標示「約」）：
// 步行 4.8 km/h；大眾運輸以平均 25 km/h ＋ 進出站/等車 8 分鐘估
export function legEstimate(a, b) {
  const km = haversineKm(a, b)
  if (km === null) return null
  const walkMin = Math.max(1, Math.round(km * 1.25 / 4.8 * 60))
  const transitMin = Math.max(3, Math.round(km * 1.3 / 25 * 60) + 8)
  return { km, walkMin, transitMin }
}

const placeQuery = place => {
  const coord = itemCoord(place)
  return coord ? `${coord.lat},${coord.lng}`
    : `${place?.name || place?.title || ''} ${place?.address || place?.area || ''}`.trim()
}

// Google Maps 大眾運輸路線（查電車怎麼搭）
export function transitDirectionsUrl(from, to) {
  return 'https://www.google.com/maps/dir/?api=1'
    + `&origin=${encodeURIComponent(placeQuery(from))}`
    + `&destination=${encodeURIComponent(placeQuery(to))}`
    + '&travelmode=transit'
}

// 順路排序：最近鄰依序排。給 startCoord（例如住宿座標）時從該點出發排全部站；
// 沒給時以第一個有座標的站為起點（通常就是第一站）並固定它在最前。
// 沒有座標的項目保持原相對順序、移到最後。回傳新陣列，不改原陣列。
export function nearestNeighborOrder(items, startCoord) {
  const list = Array.isArray(items) ? items : []
  const located = list.filter(x => itemCoord(x))
  const unlocated = list.filter(x => !itemCoord(x))
  if (located.length < 2) return [...list]
  const remaining = [...located]
  const ordered = []
  let from = isValidCoord(Number(startCoord?.lat), Number(startCoord?.lng))
    ? { lat: Number(startCoord.lat), lng: Number(startCoord.lng) } : null
  if (!from) {
    ordered.push(remaining.shift())
    from = itemCoord(ordered[0])
  }
  while (remaining.length) {
    let bestIdx = 0, bestKm = Infinity
    remaining.forEach((x, i) => {
      const km = haversineKm(from, itemCoord(x))
      if (km < bestKm) { bestKm = km; bestIdx = i }
    })
    const next = remaining.splice(bestIdx, 1)[0]
    ordered.push(next)
    from = itemCoord(next)
  }
  return [...ordered, ...unlocated]
}

// 陣列搬移（拖拉/上移下移排序用），回傳新陣列
export function moveItem(list, fromIdx, toIdx) {
  const arr = [...(Array.isArray(list) ? list : [])]
  if (fromIdx < 0 || fromIdx >= arr.length || toIdx < 0 || toIdx >= arr.length || fromIdx === toIdx) return arr
  const [moved] = arr.splice(fromIdx, 1)
  arr.splice(toIdx, 0, moved)
  return arr
}

// ---------- 住宿（行程層級設定，每天自動衍生出發/回住宿，不寫進 items） ----------
// trip.lodging = { name, address, lat, lng, note }；舊資料沒有此欄位 → null
export function normalizeLodging(lodging) {
  if (!lodging || typeof lodging !== 'object' || Array.isArray(lodging)) return null
  const name = String(lodging.name || '').trim().slice(0, 80)
  const address = String(lodging.address || '').trim().slice(0, 200)
  const note = String(lodging.note || '').trim().slice(0, 200)
  const coord = itemCoord(lodging)
  if (!name && !address && !coord) return null
  return { name, address, note, ...(coord ? { lat: coord.lat, lng: coord.lng } : {}) }
}

// 住宿轉成可共用導航/給店員看/地圖 pin 的地點物件；未設定回 null
export const LODGING_ID = '__lodging__'
export function lodgingPlace(lodging) {
  const l = normalizeLodging(lodging)
  if (!l) return null
  return {
    id: LODGING_ID, title: l.name || '住宿', name: l.name || '住宿',
    address: l.address, note: l.note,
    ...(itemCoord(l) ? { lat: l.lat, lng: l.lng } : {}),
    isLodging: true
  }
}

// 一天的衍生動線：住宿出發 → 各站 → 回住宿（住宿不進 items，純顯示衍生）
// 回傳 [{ kind: 'lodging-start'|'item'|'lodging-end', place, item? }]
export function dayStops(items, lodging) {
  const list = Array.isArray(items) ? items : []
  const home = lodgingPlace(lodging)
  const stops = list.map(item => ({ kind: 'item', item, place: item }))
  if (!home) return stops
  return [
    { kind: 'lodging-start', place: home },
    ...stops,
    { kind: 'lodging-end', place: home }
  ]
}

// 從既有備忘/行程項目猜住宿預設名稱（只帶名稱、不假造地址）：
// 找到「Airbnb ... Room 103」→「Airbnb（Room 103）」；只有 Airbnb →「Airbnb」；都沒有 → ''
export function suggestLodgingName(trip) {
  const texts = []
  for (const note of Array.isArray(trip?.notes) ? trip.notes : []) texts.push(note?.text || '')
  for (const day of Object.values(trip?.itinerary || {})) {
    for (const item of Array.isArray(day) ? day : []) texts.push(item?.title || '', item?.note || '')
  }
  const joined = texts.join(' ')
  const room = joined.match(/room\s*([0-9]+[a-z]?)/i)
  if (/airbnb/i.test(joined)) return room ? `Airbnb（Room ${room[1]}）` : 'Airbnb'
  return ''
}

// 結算轉帳：輸入每人 {name, paid, share}（台幣），輸出 [{from,to,amount}]
// 金額四捨五入到台幣元；四捨五入尾差併入餘額最大的人，確保總和為零。
export function computeSettlements(totals) {
  const balances = (totals || []).map(x => ({ name: x.name, balance: Math.round((x.paid || 0) - (x.share || 0)) }))
  const residual = balances.reduce((s, x) => s + x.balance, 0)
  if (residual !== 0 && balances.length) {
    const target = balances.reduce((a, b) => Math.abs(b.balance) > Math.abs(a.balance) ? b : a)
    target.balance -= residual
  }
  const debtors = balances.filter(x => x.balance < 0).map(x => ({ ...x, amount: -x.balance })).sort((a, b) => b.amount - a.amount)
  const creditors = balances.filter(x => x.balance > 0).map(x => ({ ...x, amount: x.balance })).sort((a, b) => b.amount - a.amount)
  const transfers = []
  let i = 0, j = 0
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amount, creditors[j].amount)
    if (pay > 0) transfers.push({ from: debtors[i].name, to: creditors[j].name, amount: pay })
    debtors[i].amount -= pay; creditors[j].amount -= pay
    if (debtors[i].amount === 0) i++
    if (creditors[j].amount === 0) j++
  }
  return transfers
}

// 每人已付/應分攤（台幣）：resolveKey 把付款人/分攤值對應到 people 的 key
export function expenseTotals(expenses, people, rate, resolveKey, localCurrency = 'JPY') {
  const list = expenses || []
  return (people || []).map(person => ({
    key: person.key, name: person.label, profileId: person.profileId,
    paid: list.filter(x => resolveKey(x.payer) === person.key).reduce((s, x) => s + expenseTWD(x, rate, localCurrency), 0),
    share: list.reduce((s, x) => {
      const keys = [...new Set((x.split || []).map(resolveKey).filter(Boolean))]
      return s + (keys.includes(person.key) ? expenseTWD(x, rate, localCurrency) / keys.length : 0)
    }, 0)
  }))
}

// 卡片文字裡的長網址 → 精簡標籤（依網域判斷）
export function linkLabel(url) {
  let host = ''
  try { host = new URL(url).hostname.replace(/^www\./, '') } catch { return '連結 ↗' }
  if (host.includes('instagram.com')) return 'IG 影片 ↗'
  if (host.includes('threads.')) return 'Threads ↗'
  if (host.includes('youtube.com') || host.includes('youtu.be')) return 'YouTube ↗'
  if (host.includes('google.') && /maps/.test(url)) return '地圖 ↗'
  if (host.includes('maps.app.goo.gl') || host.includes('goo.gl')) return '地圖 ↗'
  if (host.includes('tabelog.com')) return 'Tabelog ↗'
  if (host.includes('kkday.com')) return 'KKday ↗'
  if (host.includes('klook.com')) return 'Klook ↗'
  return '連結 ↗'
}

// 把文字切成 [{text} | {url,label}]，供 UI 把網址換成精簡標籤
export function splitTextLinks(text) {
  const parts = []
  const re = /https?:\/\/[^\s）)】」』]+/g
  let last = 0, m
  const s = String(text || '')
  while ((m = re.exec(s))) {
    if (m.index > last) parts.push({ text: s.slice(last, m.index) })
    parts.push({ url: m[0], label: linkLabel(m[0]) })
    last = m.index + m[0].length
  }
  if (last < s.length) parts.push({ text: s.slice(last) })
  return parts
}

// 「給店員看」只給實體店家地點：餐廳/甜點/購物/景點/體驗顯示；
// 交通航班、集合、住宿出發/返回隱藏。無分類的行程項目看標題判斷。
const BIG_TEXT_CATEGORIES = ['餐廳', '甜點', '購物', '景點', '體驗']
export function canShowBigText(place) {
  if (!place || place.isLodging) return false
  if (place.category) return BIG_TEXT_CATEGORIES.includes(place.category)
  const title = `${place.title || place.name || ''}`
  if (/航空|航班|flight|集合|入住|退房|出發|回住宿|回飯店|機場|車站集合/i.test(title)) return false
  if (/\b[A-Z]{2}\d{3,4}\b/.test(title)) return false
  return Boolean(place.address || place.area)
}

// 新增行程時間順序檢查：新項目時間比當天最後一個有時間的項目早 → 回提醒文字
export function timeOrderWarning(items, newTime) {
  const toMin = t => {
    const m = String(t || '').match(/^(\d{1,2}):(\d{2})$/)
    return m ? Number(m[1]) * 60 + Number(m[2]) : null
  }
  const next = toMin(newTime)
  if (next === null) return ''
  const timed = (items || []).filter(it => toMin(it.time) !== null)
  const last = timed[timed.length - 1]
  if (last && next < toMin(last.time)) return `時間 ${newTime} 比前一站「${last.title}」（${last.time}）早，確定要加入嗎？`
  return ''
}
