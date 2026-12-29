import { hasSupabase, supabase } from './supabase'
import { migrateToV2 } from './trips'

export { mergeSeed, initial, MEMBERS } from './seed'
export { migrateToV2, TOKYO_TRIP_ID } from './trips'

// 沿用同一個 localStorage key：裡面可能是舊 v1 payload 或新 v2 workspace，
// migrateToV2 兩者都能讀，舊資料不會遺失。
const KEY = 'tokyo-sisters-v1'

export function loadLocal() {
  try { return migrateToV2(JSON.parse(localStorage.getItem(KEY) || '{}')) }
  catch { return migrateToV2({}) }
}
export function saveLocal(data) { localStorage.setItem(KEY, JSON.stringify(data)) }

// Supabase 仍是單一 trip_workspace JSON row，payload 升級為 v2（多行程）。
// 舊 v1 payload 讀入時自動遷移，下次儲存即寫回 v2，不需改 schema。
export async function loadTrip() {
  if (!hasSupabase) return loadLocal()
  const { data, error } = await supabase.from('trip_workspace').select('payload').eq('id', 'tokyo-sisters').maybeSingle()
  if (error) throw error
  return data?.payload ? migrateToV2(data.payload) : loadLocal()
}
export async function saveTrip(payload) {
  saveLocal(payload)
  if (!hasSupabase) return { localOnly: true }
  const { error } = await supabase.from('trip_workspace').upsert({
    id: 'tokyo-sisters', payload, updated_at: new Date().toISOString()
  })
  if (error) throw error
  return { localOnly: false }
}
