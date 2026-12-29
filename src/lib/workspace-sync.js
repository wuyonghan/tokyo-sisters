// Workspace 差異計算（純函式，方便測試）
// workspace = { trips: [trip...], profiles: { [userId]: {name, avatar, ...} },
//               access: { [userId]: [tripId...] } }
// 儲存時只把有變動的部分寫回 Supabase：
//   - trips 新增 → insert、內容變了 → update、消失 → delete
//   - access 授權增減 → trip_access insert/delete（只有管理員能改）
//   - 自己的 profile 變了 → update profiles（永遠不碰 is_admin）

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function diffTrips(prevTrips = [], nextTrips = []) {
  const prevById = new Map(prevTrips.map(t => [t.id, t]))
  const nextById = new Map(nextTrips.map(t => [t.id, t]))
  return {
    added: nextTrips.filter(t => !prevById.has(t.id)),
    changed: nextTrips.filter(t => prevById.has(t.id) && !sameJson(prevById.get(t.id), t)),
    removedIds: prevTrips.filter(t => !nextById.has(t.id)).map(t => t.id)
  }
}

// access: { userId: [tripId...] } → [{trip_id, user_id}...] 增減清單
export function diffAccess(prevAccess = {}, nextAccess = {}) {
  const pairs = access => {
    const set = new Set()
    for (const [userId, tripIds] of Object.entries(access || {})) {
      for (const tripId of tripIds || []) set.add(`${tripId}\u0000${userId}`)
    }
    return set
  }
  const prev = pairs(prevAccess)
  const next = pairs(nextAccess)
  const toRow = key => {
    const [trip_id, user_id] = key.split('\u0000')
    return { trip_id, user_id }
  }
  return {
    added: [...next].filter(k => !prev.has(k)).map(toRow),
    removed: [...prev].filter(k => !next.has(k)).map(toRow)
  }
}

// 自己的 profile 是否需要寫回（只看 name/avatar；email/isAdmin 不由前端改）
export function ownProfileChanged(prevProfiles = {}, nextProfiles = {}, userId) {
  if (!userId) return null
  const prev = prevProfiles[userId] || {}
  const next = nextProfiles[userId]
  if (!next) return null
  if ((prev.name || '') === (next.name || '') && (prev.nickname || '') === (next.nickname || '')
    && (prev.avatar || '') === (next.avatar || '')) return null
  return { name: next.name || '', nickname: next.nickname || '', avatar: next.avatar || '' }
}

export function diffWorkspace(prev, next, { userId, isAdmin } = {}) {
  const base = prev || { trips: [], profiles: {}, access: {} }
  return {
    trips: diffTrips(base.trips, next.trips),
    // 非管理員的 access 變更一律忽略（RLS 也會擋，前端先不送）
    access: isAdmin ? diffAccess(base.access, next.access) : { added: [], removed: [] },
    profile: ownProfileChanged(base.profiles, next.profiles, userId)
  }
}

export function isEmptyDiff(diff) {
  return !diff.trips.added.length && !diff.trips.changed.length && !diff.trips.removedIds.length
    && !diff.access.added.length && !diff.access.removed.length && !diff.profile
}
