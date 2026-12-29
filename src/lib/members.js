// 成員制度（純函式，方便測試）
// 新模型：成員 = 登入後建立個人檔案的人（名字/暱稱/email/頭貼），
// 管理員在「成員權限」同意加入後，成為行程正式成員：
//   - trip.memberIds: [userId...]（存在 trip payload）
//   - trip_access 授權表同步增減（RLS 讀取權）
// 舊的 trip.members（手打名字）與 memberUsers（名字→userId）只保留相容讀取：
// 舊 likes 名字能透過 memberUsers 對應到 userId 的就轉成新制，
// 對應不到的顯示為既有紀錄、不計入全員判斷。

const asArray = v => (Array.isArray(v) ? v : [])
const isObj = v => v && typeof v === 'object' && !Array.isArray(v)

// 顯示名：暱稱優先，其次名字
export function displayName(profile, fallback = '未命名') {
  const nickname = String(profile?.nickname || '').trim()
  if (nickname) return nickname
  const name = String(profile?.name || '').trim()
  return name || fallback
}

export function normalizeMemberIds(memberIds) {
  const out = []
  for (const id of asArray(memberIds)) {
    if (typeof id === 'string' && id && !out.includes(id)) out.push(id)
  }
  return out
}

// 正式成員 = memberIds ∪ 已有 trip_access 的人 ∪ 管理員
// （舊資料只有 access 沒 memberIds 時也算數；管理員永遠是自己行程的成員）
export function effectiveMemberIds(trip, access = {}, profiles = {}) {
  const ids = normalizeMemberIds(trip?.memberIds)
  for (const [userId, tripIds] of Object.entries(isObj(access) ? access : {})) {
    if (asArray(tripIds).includes(trip?.id) && !ids.includes(userId)) ids.push(userId)
  }
  for (const [userId, profile] of Object.entries(isObj(profiles) ? profiles : {})) {
    if (profile?.isAdmin && !ids.includes(userId)) ids.push(userId)
  }
  return ids
}

// 同意加入 / 移除成員（回傳新陣列，不改原陣列）
export function approveMember(memberIds, userId) {
  const ids = normalizeMemberIds(memberIds)
  if (!userId || ids.includes(userId)) return ids
  return [...ids, userId]
}
export function removeMember(memberIds, userId) {
  return normalizeMemberIds(memberIds).filter(id => id !== userId)
}

// ---------- 愛心：一顆，按了切換自己的喜歡，存 userId ----------

// 已按喜歡的 userId 清單：新欄位 likedBy ＋舊 likes 名字經 memberUsers 轉換
export function likedByIds(link, memberUsers = {}) {
  const ids = normalizeMemberIds(link?.likedBy)
  for (const name of asArray(link?.likes)) {
    const userId = isObj(memberUsers) ? memberUsers[name] : null
    if (typeof userId === 'string' && userId && !ids.includes(userId)) ids.push(userId)
  }
  return ids
}

// 舊 likes 裡對應不到帳號的名字（顯示為既有紀錄，不計入全員判斷）
export function legacyLikeNames(link, memberUsers = {}) {
  return asArray(link?.likes).filter(name =>
    typeof name === 'string' && name && !(isObj(memberUsers) && memberUsers[name]))
}

// 切換自己的喜歡；同時清掉自己舊的名字紀錄，避免新舊重複計算
export function toggleLikedBy(link, userId, memberUsers = {}) {
  if (!link || !userId) return link
  const current = likedByIds(link, memberUsers)
  const next = current.includes(userId)
    ? current.filter(id => id !== userId)
    : [...current, userId]
  const myLegacyNames = Object.entries(isObj(memberUsers) ? memberUsers : {})
    .filter(([, id]) => id === userId).map(([name]) => name)
  return {
    ...link,
    likedBy: next,
    likes: asArray(link.likes).filter(name => !myLegacyNames.includes(name))
  }
}

// 全員判斷：正式成員全部都按了才算（成員為空時不算通過）
export function likeProgress(link, memberIds = [], memberUsers = {}) {
  const members = normalizeMemberIds(memberIds)
  const liked = likedByIds(link, memberUsers)
  const count = members.filter(id => liked.includes(id)).length
  return {
    count,
    total: members.length,
    likedIds: liked,
    allLiked: members.length > 0 && count >= members.length
  }
}
export function canAddByMembers(link, memberIds = [], memberUsers = {}) {
  return likeProgress(link, memberIds, memberUsers).allLiked
}

// ---------- 記帳相容：舊支出 payer/split 是名字，新支出存 userId ----------

// 把支出裡的人（userId 或舊名字）正規化成同一把 key：
// 舊名字若能經 memberUsers 對應到帳號，就併到該 userId
export function resolvePersonKey(value, memberUsers = {}) {
  if (typeof value !== 'string' || !value) return ''
  return (isObj(memberUsers) && memberUsers[value]) || value
}

// 結算要顯示的人：正式成員（檔案暱稱/名字）＋舊支出裡出現、對應不到帳號的舊名字
export function expensePeople(expenses = [], memberIds = [], profiles = {}, memberUsers = {}) {
  const people = []
  const seen = new Set()
  const push = (key, label, profileId) => {
    if (!key || seen.has(key)) return
    seen.add(key)
    people.push({ key, label, profileId: profileId || null })
  }
  for (const id of normalizeMemberIds(memberIds)) {
    push(id, displayName(profiles?.[id], '成員'), id)
  }
  for (const expense of asArray(expenses)) {
    for (const value of [expense?.payer, ...asArray(expense?.split)]) {
      const key = resolvePersonKey(value, memberUsers)
      if (!key || seen.has(key)) continue
      // key 是 userId 時用檔案顯示名；是舊名字就直接顯示名字
      push(key, profiles?.[key] ? displayName(profiles[key], '成員') : key, profiles?.[key] ? key : null)
    }
  }
  return people
}
