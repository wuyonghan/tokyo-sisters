// 情報收集箱流程（純函式，方便測試）
// 情報先放在收集箱當候選；該行程的全部成員都按喜歡後，
// 按「加入行程」自動排入每日行程。
// 成員與日期皆可傳入（多行程通用）；未傳時預設東京行三人與 2027/1/19–1/26。
import { MEMBERS, withDeletedSeedIds } from './seed.js'
import { canAddByMembers } from './members.js'

export { MEMBERS }

export const TRIP_DATES = [
  '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22',
  '2027-01-23', '2027-01-24', '2027-01-25', '2027-01-26'
]

// 依區域推建議日期（東京行專用對照；其他行程不套用）
export function suggestedDateForArea(area = '') {
  const text = String(area)
  if (/澀谷|渋谷|惠比壽|恵比寿/.test(text)) return '2027-01-21'
  if (/淺草|浅草|上野|押上/.test(text)) return '2027-01-22'
  if (/原宿|表參道|表参道/.test(text)) return '2027-01-23'
  if (/銀座|新宿|麻布|赤坂/.test(text)) return '2027-01-24'
  if (/東京車站|東京駅|丸之內|丸の内|日比谷|池袋/.test(text)) return '2027-01-25'
  return '2027-01-25'
}

// trip: { id, dates } 或直接傳 dates 陣列。東京 trip 才套用 suggestedDate/區域對照，
// 其他行程預設第一天（使用者可在卡片上改日期）。
export function defaultDateForLink(link, trip) {
  const dates = Array.isArray(trip) ? trip : (trip?.dates || TRIP_DATES)
  const isTokyo = !trip || Array.isArray(trip) || trip.id === 'tokyo-sisters-2027'
  if (isTokyo) {
    if (link?.suggestedDate && dates.includes(link.suggestedDate)) return link.suggestedDate
    const byArea = suggestedDateForArea(link?.area)
    if (dates.includes(byArea)) return byArea
  } else if (link?.suggestedDate && dates.includes(link.suggestedDate)) {
    return link.suggestedDate
  }
  return dates[0]
}

const TIME_BY_CATEGORY = {
  '餐廳': '中午',
  '甜點': '下午',
  '景點': '上午',
  '購物': '上午',
  '體驗': '上午',
  '交通': '上午',
  '其他': '下午'
}
export function defaultTimeForCategory(category) {
  return TIME_BY_CATEGORY[category] || '下午'
}

export function likeCount(link, members = MEMBERS) {
  const likes = Array.isArray(link?.likes) ? link.likes : []
  return members.filter(name => likes.includes(name)).length
}

// 全部成員都喜歡才可加入（成員數依行程而定）
export function canAddToItinerary(link, members = MEMBERS) {
  return members.length > 0 && likeCount(link, members) >= members.length
}

export function toggleLike(link, member) {
  const likes = Array.isArray(link?.likes) ? link.likes : []
  const next = likes.includes(member)
    ? likes.filter(name => name !== member)
    : [...likes, member]
  return { ...link, likes: next }
}

// 已加入哪一天（以 itinerary 中是否存在 sourceLinkId 判斷；
// 使用者在行程頁刪掉該 item 後，這裡自動回傳 null，收集箱恢復可加入）
export function findAddedDate(itinerary, linkId) {
  for (const [date, items] of Object.entries(itinerary || {})) {
    if (Array.isArray(items) && items.some(item => item?.sourceLinkId === linkId)) return date
  }
  return null
}

// 把情報加入某個 trip 的行程。未全員喜歡或已加入時回傳原 trip（不重複加入）。
// options: { date, time, id, members, dates, tripId }
export function addLinkToItinerary(trip, link, { date, time, id, members = MEMBERS, memberIds, dates, tripId } = {}) {
  // 新制傳 memberIds：正式成員全按喜歡才可加入；沒傳才走舊的名字制（相容舊呼叫）
  const ready = memberIds ? canAddByMembers(link, memberIds, trip?.memberUsers || {}) : canAddToItinerary(link, members)
  if (!link || !ready) return trip
  if (findAddedDate(trip?.itinerary, link.id)) return trip
  const validDates = Array.isArray(dates) && dates.length ? dates : TRIP_DATES
  const targetDate = validDates.includes(date)
    ? date
    : defaultDateForLink(link, { id: tripId, dates: validDates })
  const item = {
    id: id || `from-link-${link.id}`,
    time: time || defaultTimeForCategory(link.category),
    title: link.title || link.url,
    area: link.area || '',
    address: link.address || '',
    note: link.note || '',
    link: link.url,
    status: '候選',
    sourceLinkId: link.id,
    ...(link.category ? { category: link.category } : {}),
    ...(link.image ? { image: link.image } : {}),
    ...(Number.isFinite(Number(link.lat)) && Number.isFinite(Number(link.lng)) ? { lat: Number(link.lat), lng: Number(link.lng) } : {})
  }
  return {
    ...trip,
    itinerary: {
      ...(trip.itinerary || {}),
      [targetDate]: [...((trip.itinerary || {})[targetDate] || []), item]
    }
  }
}

// ---------- 身分對應：誰是誰（喜歡只能本人按） ----------
// memberUsers = { 成員名字: 登入者 userId }，存在 trip payload。
// 綁定方式：登入 profile 名字能對上成員名字就自動綁定，
// 對不上時由本人到情報收集箱認領；管理員的「成員權限」只作備用調整。

// 只保留該行程成員、值為非空字串的對應；同一位使用者只能對應一位成員（先出現的為準）
export function normalizeMemberUsers(memberUsers, members = MEMBERS) {
  const out = {}
  if (!memberUsers || typeof memberUsers !== 'object' || Array.isArray(memberUsers)) return out
  const used = new Set()
  for (const member of members) {
    const userId = memberUsers[member]
    if (typeof userId === 'string' && userId && !used.has(userId)) {
      out[member] = userId
      used.add(userId)
    }
  }
  return out
}

// 只有本人（登入者 userId 等於該成員被設定的 userId）可以按該成員的喜歡
export function canLike(memberUsers, member, userId) {
  if (!userId || !memberUsers || typeof memberUsers !== 'object') return false
  return memberUsers[member] === userId
}

// 目前登入者是這個行程的哪位成員（沒被設定回傳 null）
export function memberForUser(memberUsers, members = MEMBERS, userId) {
  if (!userId) return null
  const normalized = normalizeMemberUsers(memberUsers, members)
  return members.find(member => normalized[member] === userId) || null
}

// 指定某位成員是哪位登入者；userId 為空 = 解除設定。
// 同一位使用者原本對應其他成員時，自動解除舊對應（一人只能是一個身分）。
export function assignMemberUser(memberUsers, member, userId) {
  const next = { ...(memberUsers && typeof memberUsers === 'object' && !Array.isArray(memberUsers) ? memberUsers : {}) }
  if (!userId) {
    delete next[member]
    return next
  }
  for (const name of Object.keys(next)) {
    if (name !== member && next[name] === userId) delete next[name]
  }
  next[member] = userId
  return next
}

// 自動辨認：profile 名字與未綁定成員名字相同、或包含成員名字時回傳該成員。
// 不做拼音猜測；多個候選無法分辨（同長度）時回傳 null，交給本人認領，避免誤綁。
export function autoMatchMember(profileName, members = MEMBERS, memberUsers = {}) {
  const name = typeof profileName === 'string' ? profileName.trim() : ''
  if (!name) return null
  const bound = normalizeMemberUsers(memberUsers, members)
  const candidates = members.filter(member => member && !bound[member] && name.includes(member))
  if (!candidates.length) return null
  const exact = candidates.find(member => member === name)
  if (exact) return exact
  const longest = Math.max(...candidates.map(member => member.length))
  const best = candidates.filter(member => member.length === longest)
  return best.length === 1 ? best[0] : null
}

// 本人認領：把 userId 綁到成員。已被別人綁定、或自己已綁其他身分時回傳 null（不可搶、不可重複綁）。
export function claimMember(memberUsers, member, userId) {
  if (!member || !userId) return null
  const current = memberUsers && typeof memberUsers === 'object' && !Array.isArray(memberUsers) ? memberUsers : {}
  if (current[member]) return null
  if (Object.values(current).includes(userId)) return null
  return { ...current, [member]: userId }
}

// ---------- 攻略型情報：直接統整進收藏備忘，不用投票 ----------
// 判定：分類「攻略」/「交通」直接算攻略；
// 強關鍵字出現在標題或備註也算；「地圖」「指南」只看標題，避免備註隨口提到就誤判餐廳/景點。
const GUIDE_STRONG_KEYWORDS = ['攻略', '教學', '兌換', '拍攝法', '氛圍參考', '蒙太奇']
const GUIDE_TITLE_KEYWORDS = ['地圖', '指南']

export function isGuideLink(link) {
  if (!link) return false
  if (link.category === '攻略' || link.category === '交通') return true
  const title = String(link.title || '')
  const text = `${title} ${link.note || ''}`
  if (GUIDE_STRONG_KEYWORDS.some(k => text.includes(k))) return true
  if (GUIDE_TITLE_KEYWORDS.some(k => title.includes(k))) return true
  return false
}

// 情報 -> 收藏備忘攻略卡（保留標題/連結/圖片/備註/分享者）
export function guideNoteFromLink(link, id, created) {
  return {
    id: id || `guide-${link.id}`,
    title: link.title || link.url || '攻略',
    url: link.url || '',
    ...(link.image ? { image: link.image } : {}),
    ...(link.imageSource ? { imageSource: link.imageSource } : {}),
    category: '攻略',
    note: link.note || '',
    by: link.by || '',
    created: created || link.created || new Date().toISOString(),
    sourceLinkId: link.id
  }
}

// 超商備忘（匯入整理結果的必買清單）：category「超商」+ tag 是超商名
export function isConvenienceNote(note) {
  return Boolean(note) && note.category === '超商'
}

export function isGuideNote(note) {
  return Boolean(note) && !isConvenienceNote(note) && (note.category === '攻略' || Boolean(note.url))
}

// 把指定情報（預設全部攻略型）移到收藏備忘：notes 新增攻略卡、links 移除。
// 已在備忘裡（同 sourceLinkId 或同 url+title）不重複新增，但仍從收集箱移除。
export function moveGuidesToNotes(trip, ids, nowIso) {
  const links = Array.isArray(trip?.links) ? trip.links : []
  const notes = Array.isArray(trip?.notes) ? trip.notes : []
  const wanted = ids ? new Set(ids) : null
  const moving = links.filter(x => (wanted ? wanted.has(x.id) : isGuideLink(x)))
  if (!moving.length) return trip
  const existing = new Set(notes.map(n => n.sourceLinkId || `${n.url || ''}|${n.title || ''}`))
  const created = nowIso || new Date().toISOString()
  const newNotes = moving
    .filter(x => !existing.has(x.id) && !existing.has(`${x.url || ''}|${x.title || ''}`))
    .map(x => guideNoteFromLink(x, `guide-${x.id}`, created))
  const movingIds = new Set(moving.map(x => x.id))
  // 原情報若是 seed，記 tombstone，避免下次載入 mergeSeed 把它補回收集箱
  return withDeletedSeedIds({
    ...trip,
    links: links.filter(x => !movingIds.has(x.id)),
    notes: [...newNotes, ...notes]
  }, [...movingIds])
}
