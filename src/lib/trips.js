// 多行程資料模型 v2（純函式，方便測試）
// payload = { version: 2, activeTripId, trips: [trip, ...] }
// trip = { id, title, subtitle, destination, startDate, endDate, members,
//          itinerary, links, places, expenses, notes, dayThemes, flightInfo? }
// 舊 v1 payload（{ itinerary, links, places, expenses, notes }）自動遷移為
// 第一個 trip（東京行），不遺失使用者資料；seed 合併只套用到東京 trip。
import { mergeSeed, MEMBERS, normalizeDeletedSeedIds, sanitizeLinkFields } from './seed.js'
import { normalizeImportedBatches } from './import-batch.js'
import { normalizeLodging, normalizePackingByUser, normalizePackingCategoryList, normalizePackingCategoriesByUser } from './features.js'
import { normalizeMemberUsers } from './inbox.js'
import { normalizeMemberIds } from './members.js'
import { countryOf, normalizeCountryCode } from './countries.js'

export const TOKYO_TRIP_ID = 'tokyo-sisters-2027'
export const MAX_TRIP_DAYS = 60

export const tokyoDayThemes = {
  '2027-01-19': { theme: '抵達東京・哈利波特影城', status: '已定案' },
  '2027-01-20': { theme: '河口湖・富士山一日遊', status: '已購買' },
  '2027-01-21': { theme: '澀谷購物日', status: '候選' },
  '2027-01-22': { theme: '淺草＋下町散策', status: '候選' },
  '2027-01-23': { theme: '原宿／表參道', status: '候選' },
  '2027-01-24': { theme: '銀座・新宿・麻布台', status: '候選' },
  '2027-01-25': { theme: '東京車站・丸之內・日比谷', status: '候選' },
  '2027-01-26': { theme: '回家', status: '已定案' }
}

export const tokyoFlightInfo = {
  outbound: { label: 'JAN 19 · TAIWAN → TOKYO', code: 'JX800', detail: '08:25 出發' },
  inbound: { label: 'JAN 26 · TOKYO → TAIWAN', code: 'JX803', detail: '15:40 出發' }
}

const asArray = v => (Array.isArray(v) ? v : [])
const isObj = v => v && typeof v === 'object' && !Array.isArray(v)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function isValidDate(value) {
  if (!DATE_RE.test(String(value || ''))) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

// 含頭尾的日期陣列；無效或結束早於開始時回傳 []（或單日）
export function dateRange(startDate, endDate) {
  if (!isValidDate(startDate)) return []
  const end = isValidDate(endDate) && endDate >= startDate ? endDate : startDate
  const dates = []
  const cursor = new Date(`${startDate}T00:00:00Z`)
  const last = new Date(`${end}T00:00:00Z`)
  while (cursor <= last && dates.length < MAX_TRIP_DAYS) {
    dates.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return dates
}

export function tripDates(trip) {
  return dateRange(trip?.startDate, trip?.endDate)
}

// 成員輸入：陣列或以逗號/頓號/換行/空白分隔的字串；去重、去空白
export function parseMembers(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(/[,，、\n\r]+/)
  const members = []
  for (const name of raw) {
    const trimmed = String(name || '').trim()
    if (trimmed && !members.includes(trimmed)) members.push(trimmed)
  }
  return members
}

export function createTrip({ title, subtitle = '', destination = '', country, startDate, endDate, members, creatorId, memberIds } = {}, id) {
  const start = isValidDate(startDate) ? startDate : new Date().toISOString().slice(0, 10)
  const end = isValidDate(endDate) && endDate >= start ? endDate : start
  const parsedMembers = parseMembers(members)
  const itinerary = {}
  for (const date of dateRange(start, end)) itinerary[date] = []
  return {
    id: id || `trip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: String(title || '').trim() || '未命名行程',
    subtitle: String(subtitle || '').trim(),
    destination: String(destination || '').trim(),
    // 國家決定記帳幣別與給店員看語言；舊行程沒有欄位 → 日本（東京行不變）
    country: normalizeCountryCode(country),
    startDate: start,
    endDate: end,
    // 成員不再手打名字：建立者自動成為正式成員，朋友登入後由管理員同意加入。
    // members 只保留舊資料相容（舊行程的「吳/翁/盧」），新行程為空陣列。
    members: parsedMembers,
    memberIds: normalizeMemberIds(memberIds?.length ? memberIds : (creatorId ? [creatorId] : [])),
    itinerary,
    links: [],
    places: [],
    expenses: [],
    notes: [],
    dayThemes: {},
    coverImage: '',
    packing: null,
    packingByUser: {},
    packingCategories: null,
    packingCategoriesByUser: {},
    exchangeRate: countryOf(country).defaultExchangeRate,
    lodging: null,
    memberUsers: {},
    deletedSeedIds: [],
    importedBatches: []
  }
}

export function normalizeTrip(trip) {
  if (!isObj(trip)) return null
  const base = createTrip({
    title: trip.title,
    subtitle: trip.subtitle,
    destination: trip.destination,
    country: trip.country,
    startDate: trip.startDate,
    endDate: trip.endDate,
    members: trip.members
  }, trip.id || undefined)
  return {
    ...base,
    ...trip,
    title: base.title,
    subtitle: base.subtitle,
    destination: base.destination,
    country: base.country,
    startDate: base.startDate,
    endDate: base.endDate,
    members: base.members,
    itinerary: isObj(trip.itinerary) ? trip.itinerary : base.itinerary,
    // 情報可帶自動抓取的 image/siteName，匯入整理結果還帶 rating/reviewCount/
    // lat/lng/imageSource；舊資料沒有這些欄位也相容，不合法的值直接移除該欄位
    // （data URL 圖片保留，卡片退回連結圖示只發生在圖片值不合法時）
    links: asArray(trip.links).map(link => (isObj(link) ? sanitizeLinkFields(link) : link)),
    places: asArray(trip.places),
    expenses: asArray(trip.expenses),
    notes: asArray(trip.notes),
    dayThemes: isObj(trip.dayThemes) ? trip.dayThemes : {},
    // 質感升級新欄位（向後相容：舊資料沒有就給預設值）
    coverImage: (typeof trip.coverImage === 'string' && trip.coverImage.length <= 900000 &&
      (/^data:image\/(png|jpeg|webp);base64,/i.test(trip.coverImage) || /^https?:\/\//i.test(trip.coverImage)))
      ? trip.coverImage : '',
    // 共用行李（舊資料的 packing 全部歸共用）；個人行李依 userId 分開存
    packing: Array.isArray(trip.packing) ? trip.packing : null,
    packingByUser: normalizePackingByUser(trip.packingByUser),
    // 行李分類清單（大標題）：null＝舊資料，從項目分類推導；陣列＝使用者定版，不復活
    packingCategories: normalizePackingCategoryList(trip.packingCategories),
    packingCategoriesByUser: normalizePackingCategoriesByUser(trip.packingCategoriesByUser),
    exchangeRate: (Number.isFinite(Number(trip.exchangeRate)) && Number(trip.exchangeRate) > 0 && Number(trip.exchangeRate) < 1000)
      ? Number(trip.exchangeRate) : countryOf(base.country).defaultExchangeRate,
    // 住宿設定（舊資料沒有 → null，每天顯示時才衍生出發/回住宿）
    lodging: normalizeLodging(trip.lodging),
    // 身分對應 { 成員名字: userId }（舊資料沒有 → {}，喜歡按鈕先全部鎖定，
    // 等管理員在「成員權限」設定誰是誰後，每個人只能按自己的喜歡）
    memberUsers: normalizeMemberUsers(trip.memberUsers, base.members),
    // 正式成員 userId 清單（舊資料沒有 → []，顯示時以 access＋管理員補齊）
    memberIds: normalizeMemberIds(trip.memberIds),
    // 已刪除 seed 項目的 tombstone（刪掉不復活）
    deletedSeedIds: normalizeDeletedSeedIds(trip.deletedSeedIds),
    // 已匯入的整理結果批次（防重複匯入同一批）
    importedBatches: normalizeImportedBatches(trip.importedBatches)
  }
}

export function tokyoTripFromContent(content) {
  return normalizeTrip({
    id: TOKYO_TRIP_ID,
    title: 'Tokyo Sisters',
    subtitle: 'OUR LITTLE WINTER TRIP',
    destination: '東京',
    startDate: '2027-01-19',
    endDate: '2027-01-26',
    members: [...MEMBERS],
    dayThemes: tokyoDayThemes,
    flightInfo: tokyoFlightInfo,
    ...content
  })
}

export function seedWorkspace() {
  const trip = tokyoTripFromContent(mergeSeed({}))
  return { version: 2, activeTripId: trip.id, trips: [trip], profiles: {} }
}

// 登入者個人檔案 { [userId]: { name, avatar } }
// avatar 可以是 emoji、https 圖片網址，或上傳照片縮小後的 data:image
export function normalizeProfiles(profiles) {
  if (!isObj(profiles)) return {}
  const out = {}
  for (const [id, profile] of Object.entries(profiles)) {
    if (!isObj(profile)) continue
    const name = String(profile.name || '').trim().slice(0, 30)
    const nickname = String(profile.nickname || '').trim().slice(0, 20)
    const avatar = String(profile.avatar || '')
    const okAvatar = avatar && avatar.length <= 200000 &&
      (/^https?:\/\//i.test(avatar) || /^data:image\/(png|jpeg|webp);base64,/i.test(avatar) || avatar.length <= 8)
    if (name || nickname || okAvatar) out[id] = { name, nickname, avatar: okAvatar ? avatar : '' }
  }
  return out
}

// 任意舊 payload → v2 workspace
export function migrateToV2(payload) {
  const base = isObj(payload) ? payload : {}

  if (base.version === 2 && Array.isArray(base.trips)) {
    const trips = base.trips.map(normalizeTrip).filter(Boolean)
    if (!trips.length) return seedWorkspace()
    // seed 合併只套用到東京 trip（若使用者已刪除東京行，不會被復活）
    const mergedTrips = trips.map(trip => {
      if (trip.id !== TOKYO_TRIP_ID) return trip
      const content = mergeSeed(
        { itinerary: trip.itinerary, links: trip.links, places: trip.places, expenses: trip.expenses, notes: trip.notes, deletedSeedIds: trip.deletedSeedIds },
        trip.members
      )
      return normalizeTrip({
        ...trip,
        ...content,
        dayThemes: Object.keys(trip.dayThemes || {}).length ? trip.dayThemes : tokyoDayThemes,
        flightInfo: trip.flightInfo || tokyoFlightInfo
      })
    })
    const activeTripId = mergedTrips.some(t => t.id === base.activeTripId)
      ? base.activeTripId
      : mergedTrips[0].id
    return { version: 2, activeTripId, trips: mergedTrips, profiles: normalizeProfiles(base.profiles) }
  }

  // v1（或空 payload）：整包視為東京行內容，seed 合併後成為第一個 trip
  const trip = tokyoTripFromContent(mergeSeed(base))
  return { version: 2, activeTripId: trip.id, trips: [trip], profiles: normalizeProfiles(base.profiles) }
}

export function activeTrip(workspace) {
  const trips = asArray(workspace?.trips)
  return trips.find(t => t.id === workspace?.activeTripId) || trips[0] || null
}

export function setActiveTrip(workspace, tripId) {
  if (!asArray(workspace?.trips).some(t => t.id === tripId)) return workspace
  return { ...workspace, activeTripId: tripId }
}

export function addTrip(workspace, trip) {
  const normalized = normalizeTrip(trip)
  if (!normalized) return workspace
  return { ...workspace, version: 2, activeTripId: normalized.id, trips: [...asArray(workspace?.trips), normalized] }
}

export function updateTrip(workspace, tripId, nextTrip) {
  return {
    ...workspace,
    trips: asArray(workspace?.trips).map(t => (t.id === tripId ? normalizeTrip({ ...nextTrip, id: tripId }) : t))
  }
}

// 至少保留一個行程；刪除目前行程時切換到第一個剩餘行程
export function deleteTrip(workspace, tripId) {
  const trips = asArray(workspace?.trips)
  if (trips.length <= 1 || !trips.some(t => t.id === tripId)) return workspace
  const remaining = trips.filter(t => t.id !== tripId)
  return {
    ...workspace,
    trips: remaining,
    activeTripId: workspace.activeTripId === tripId ? remaining[0].id : workspace.activeTripId
  }
}
