import { hasSupabase, supabase } from './supabase'
import { migrateToV2, normalizeTrip, seedWorkspace } from './trips'
import { diffWorkspace, isEmptyDiff } from './workspace-sync'

export { mergeSeed, initial, MEMBERS } from './seed'
export { migrateToV2, TOKYO_TRIP_ID } from './trips'

// 本機預覽（無 Supabase）沿用舊 key；雲端模式的 cache 依使用者分開，
// 絕不把上一個登入者的行程顯示給下一個人或未登入者。
const LOCAL_KEY = 'tokyo-sisters-v1'
const cacheKey = userId => `tokyo-sisters-cache-${userId}`
const activeKey = userId => `tokyo-sisters-active-${userId || 'local'}`

export function loadLocal() {
  try { return { ...migrateToV2(JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}')), isAdmin: true, legacy: false, access: {} } }
  catch { return { ...migrateToV2({}), isAdmin: true, legacy: false, access: {} } }
}
export function saveLocal(data) {
  const { isAdmin, legacy, access, ...payload } = data
  localStorage.setItem(LOCAL_KEY, JSON.stringify(payload))
}

export function getActivePref(userId) {
  try { return localStorage.getItem(activeKey(userId)) } catch { return null }
}
export function setActivePref(userId, tripId) {
  try { localStorage.setItem(activeKey(userId), tripId) } catch { /* ignore */ }
}

function saveCache(userId, data) {
  try { localStorage.setItem(cacheKey(userId), JSON.stringify(data)) } catch { /* quota */ }
}
function loadCache(userId) {
  try {
    const raw = localStorage.getItem(cacheKey(userId))
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

// 上次成功同步的 workspace 快照，儲存時拿來算 diff
let lastSaved = null
const clone = value => JSON.parse(JSON.stringify(value))

const isMissingTable = error =>
  error && (error.code === '42P01' || error.code === 'PGRST205' || error.code === 'PGRST204'
    || /relation .* does not exist|schema cache|Could not find the table/i.test(error.message || ''))

function assembleWorkspace({ trips, profiles, access, isAdmin, legacy, userId }) {
  // 東京行 seed 合併沿用 migrateToV2；沒有任何行程時不能讓它塞 seed 進來
  // （成員尚未被開放任何行程時要看到空狀態，不是東京行）
  const base = trips.length
    ? migrateToV2({ version: 2, trips, profiles })
    : { version: 2, trips: [], profiles }
  const pref = getActivePref(userId)
  const activeTripId = base.trips.some(t => t.id === pref) ? pref : (base.trips[0]?.id || null)
  return { ...base, profiles, access: access || {}, isAdmin: Boolean(isAdmin), legacy: Boolean(legacy), activeTripId }
}

// 舊模式：permissions.sql 還沒跑時，讀舊的 trip_workspace 整包，
// 網站照常運作；legacy=true 時 UI 隱藏權限管理。
async function loadLegacy(user) {
  const { data, error } = await supabase.from('trip_workspace').select('payload').eq('id', 'tokyo-sisters').maybeSingle()
  if (error) throw error
  const migrated = data?.payload ? migrateToV2(data.payload) : migrateToV2({})
  // legacy 模式還沒有權限概念：登入者視為管理員（跟改版前行為一致）
  const workspace = assembleWorkspace({
    trips: migrated.trips, profiles: migrated.profiles, access: {}, isAdmin: true, legacy: true, userId: user.id
  })
  lastSaved = clone(workspace)
  saveCache(user.id, workspace)
  return workspace
}

async function ensureProfile(user) {
  const { data: existing, error } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle()
  if (error) throw error
  if (existing) {
    if (!existing.email && user.email) {
      // 只補 email，不碰 name/avatar/is_admin
      await supabase.from('profiles').update({ email: user.email }).eq('id', user.id)
      existing.email = user.email
    }
    return existing
  }
  // insert-on-conflict-do-nothing：不會覆蓋既有列、更不會重設 is_admin
  const { error: insertError } = await supabase.from('profiles')
    .insert({ id: user.id, email: user.email || null, name: '', avatar: '' })
  if (insertError && insertError.code !== '23505') throw insertError
  const { data: created, error: refetchError } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle()
  if (refetchError) throw refetchError
  return created
}

// 登入後載入：profiles（全部名單）+ trips（RLS 已依權限過濾）+ trip_access
export async function loadWorkspace(user) {
  if (!hasSupabase || !user) return loadLocal()
  try {
    const me = await ensureProfile(user)
    const [profilesRes, tripsRes, accessRes] = await Promise.all([
      supabase.from('profiles').select('*'),
      supabase.from('trips').select('id, payload'),
      supabase.from('trip_access').select('trip_id, user_id')
    ])
    for (const res of [profilesRes, tripsRes, accessRes]) if (res.error) throw res.error

    const profiles = {}
    for (const row of profilesRes.data || []) {
      profiles[row.id] = { name: row.name || '', nickname: row.nickname || '', avatar: row.avatar || '', email: row.email || '', isAdmin: Boolean(row.is_admin) }
    }
    if (me && !profiles[me.id]) {
      profiles[me.id] = { name: me.name || '', nickname: me.nickname || '', avatar: me.avatar || '', email: me.email || '', isAdmin: Boolean(me.is_admin) }
    }
    // 暱稱欄位尚未在資料庫建立時（supabase/nickname.sql 未執行），
    // 先用本機備份顯示自己的暱稱，不讓設定消失
    if (profiles[user.id] && !profiles[user.id].nickname) {
      try { profiles[user.id].nickname = localStorage.getItem(`pengqu-nickname-${user.id}`) || '' } catch { /* ignore */ }
    }
    const access = {}
    for (const row of accessRes.data || []) {
      ;(access[row.user_id] ||= []).push(row.trip_id)
    }
    let trips = (tripsRes.data || []).map(row => normalizeTrip({ ...row.payload, id: row.id })).filter(Boolean)
    const isAdmin = Boolean(profiles[user.id]?.isAdmin)

    // 管理員第一次進來、trips 還是空的（例如全新專案）：種下東京行並寫入
    if (isAdmin && !trips.length) {
      trips = seedWorkspace().trips
      const { error } = await supabase.from('trips')
        .insert(trips.map(trip => ({ id: trip.id, payload: trip })))
      if (error) throw error
    }

    const workspace = assembleWorkspace({ trips, profiles, access, isAdmin, legacy: false, userId: user.id })
    lastSaved = clone(workspace)
    saveCache(user.id, workspace)
    return workspace
  } catch (error) {
    if (isMissingTable(error)) return loadLegacy(user)
    // 網路等暫時性錯誤：只用「同一個使用者」的 cache 當 fallback
    const cached = loadCache(user.id)
    if (cached) { lastSaved = clone(cached); return cached }
    throw error
  }
}

// 儲存：只把 diff 寫回 Supabase。
// - trips 用 update（不用 upsert），被開放的成員才不會被 insert policy 擋
// - 新增/刪除行程、改授權只有管理員（RLS 也會擋）
export async function saveWorkspace(next, user) {
  if (!hasSupabase || !user) { saveLocal(next); return { localOnly: true } }
  setActivePref(user.id, next.activeTripId)

  if (next.legacy) {
    const { isAdmin, legacy, access, ...payload } = next
    const { error } = await supabase.from('trip_workspace').upsert({
      id: 'tokyo-sisters', payload, updated_at: new Date().toISOString()
    })
    if (error) throw error
    lastSaved = clone(next)
    saveCache(user.id, next)
    return { localOnly: false }
  }

  const diff = diffWorkspace(lastSaved, next, { userId: user.id, isAdmin: next.isAdmin })
  if (!isEmptyDiff(diff)) {
    const now = new Date().toISOString()
    // 順序：先建新行程 → 更新內容 → 授權增減 → 刪行程（cascade 清授權）→ 個人檔案
    if (diff.trips.added.length) {
      const { error } = await supabase.from('trips')
        .insert(diff.trips.added.map(trip => ({ id: trip.id, payload: trip, updated_at: now })))
      if (error) throw error
    }
    for (const trip of diff.trips.changed) {
      const { error } = await supabase.from('trips')
        .update({ payload: trip, updated_at: now }).eq('id', trip.id)
      if (error) throw error
    }
    if (diff.access.added.length) {
      const { error } = await supabase.from('trip_access').insert(diff.access.added)
      if (error) throw error
    }
    for (const row of diff.access.removed) {
      const { error } = await supabase.from('trip_access').delete()
        .eq('trip_id', row.trip_id).eq('user_id', row.user_id)
      if (error) throw error
    }
    if (diff.trips.removedIds.length) {
      const { error } = await supabase.from('trips').delete().in('id', diff.trips.removedIds)
      if (error) throw error
    }
    if (diff.profile) {
      // 先試含 nickname 欄位；資料庫還沒加欄位（nickname.sql 未執行）就退回不含暱稱，
      // 暱稱另存本機備份，網站不 crash、其他欄位照常儲存
      try { localStorage.setItem(`pengqu-nickname-${user.id}`, diff.profile.nickname || '') } catch { /* ignore */ }
      const { error } = await supabase.from('profiles')
        .update({ name: diff.profile.name, nickname: diff.profile.nickname || '', avatar: diff.profile.avatar, updated_at: now })
        .eq('id', user.id)
      if (error) {
        if (!/nickname|column|schema cache/i.test(error.message || '')) throw error
        const { error: retryError } = await supabase.from('profiles')
          .update({ name: diff.profile.name, avatar: diff.profile.avatar, updated_at: now })
          .eq('id', user.id)
        if (retryError) throw retryError
      }
    }
  }
  lastSaved = clone(next)
  saveCache(user.id, next)
  return { localOnly: false }
}

// 舊介面相容（App 已改用 loadWorkspace/saveWorkspace）
export async function loadTrip() { return loadLocal() }
export async function saveTrip(payload) { saveLocal(payload); return { localOnly: true } }
