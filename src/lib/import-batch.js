// 匯入整理結果（純函式，方便測試）
// 研究整理產出的 JSON 貼進收集箱：新增情報卡（可取代原卡）、
// 新增收藏備忘（攻略／超商），同一批 importId 只能匯入一次。
//
// 格式：
// { "importId": "2026-12-30-xxx",
//   "cards": [{ "id": "imp-...", "title": "...", "url": "...", "category": "餐廳",
//               "note": "...", "by": "盧", "area": "澀谷", "address": "...",
//               "lat": 35.0, "lng": 139.0, "rating": 4.5, "reviewCount": 1234,
//               "image": "https://...", "imageSource": "Google Places",
//               "suggestedDate": "2027-01-21", "replaceIds": ["seed-link-XXXX"] }],
//   "notes": [{ "id": "imp-...", "title": "Lawson 必買", "category": "超商",
//               "tag": "Lawson", "text": "• 商品...", "url": "" }] }
import { withDeletedSeedIds, sanitizeLinkFields } from './seed.js'

const isObj = v => v && typeof v === 'object' && !Array.isArray(v)
const asArray = v => (Array.isArray(v) ? v : [])
const str = v => (typeof v === 'string' ? v.trim() : '')
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// 已匯入批次清單正規化：只留非空字串、去重
export function normalizeImportedBatches(ids) {
  const out = []
  for (const id of asArray(ids)) {
    const clean = str(id)
    if (clean && !out.includes(clean)) out.push(clean)
  }
  return out
}

// 評分顯示文字：有 rating 才顯示；reviewCount 有值才附評論數
export function formatRating(link) {
  const rating = Number(link?.rating)
  if (!Number.isFinite(rating) || rating <= 0) return ''
  const label = `★ ${rating.toFixed(1)}`
  const count = Number(link?.reviewCount)
  return Number.isFinite(count) && count > 0
    ? `${label}（${Math.round(count).toLocaleString('en-US')} 則評論）`
    : label
}

// 驗證批次結構；回傳錯誤訊息字串，沒問題回傳 ''
function validateBatch(batch) {
  if (!isObj(batch)) return 'JSON 最外層要是物件，格式像 {"importId":"...","cards":[...],"notes":[...]}。'
  if (!str(batch.importId)) return '缺少 importId：每批整理結果要有一個批次編號（例如 "2026-12-30-tokyo"），用來避免重複匯入。'
  if (batch.cards !== undefined && !Array.isArray(batch.cards)) return 'cards 要是陣列（情報卡清單），沒有情報卡時可以省略或給 []。'
  if (batch.notes !== undefined && !Array.isArray(batch.notes)) return 'notes 要是陣列（備忘清單），沒有備忘時可以省略或給 []。'
  const cards = asArray(batch.cards)
  const notes = asArray(batch.notes)
  if (!cards.length && !notes.length) return '這批沒有可匯入的內容：cards 和 notes 至少要有一個項目。'
  for (const [i, card] of cards.entries()) {
    if (!isObj(card)) return `第 ${i + 1} 張情報卡不是物件，請檢查 cards 內容。`
    if (!str(card.id)) return `第 ${i + 1} 張情報卡缺少 id（例如 "imp-..."）。`
    if (!str(card.title)) return `情報卡「${card.id}」缺少 title（標題）。`
    if (card.replaceIds !== undefined && !Array.isArray(card.replaceIds)) return `情報卡「${card.title}」的 replaceIds 要是陣列（要取代的原卡 id 清單）。`
  }
  for (const [i, note] of notes.entries()) {
    if (!isObj(note)) return `第 ${i + 1} 則備忘不是物件，請檢查 notes 內容。`
    if (!str(note.id)) return `第 ${i + 1} 則備忘缺少 id（例如 "imp-..."）。`
    if (!str(note.title) && !str(note.text)) return `備忘「${note.id}」至少要有 title 或 text。`
  }
  return ''
}

// 貼上的文字 -> 批次物件；格式錯誤回傳 { ok:false, error }，不丟例外
export function parseImportBatch(text) {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw) return { ok: false, error: '還沒有貼上內容：把整理結果的 JSON 整段貼進來再按解析。' }
  let batch
  try {
    batch = JSON.parse(raw)
  } catch (e) {
    return { ok: false, error: `JSON 格式錯誤，解析失敗（${e.message}）。請確認整段複製完整、括號和逗號沒有漏掉。` }
  }
  const error = validateBatch(batch)
  if (error) return { ok: false, error }
  return { ok: true, batch: { importId: str(batch.importId), cards: asArray(batch.cards), notes: asArray(batch.notes) } }
}

// 匯入前預覽：實際會新增/取代/跳過多少（id 已存在就跳過、不覆蓋）
export function previewImport(trip, batch) {
  const links = asArray(trip?.links)
  const notes = asArray(trip?.notes)
  const replaceIds = [...new Set(asArray(batch?.cards).flatMap(c => asArray(c?.replaceIds).map(str).filter(Boolean)))]
  const replaced = links.filter(x => replaceIds.includes(x?.id))
  const remainingIds = new Set(links.filter(x => !replaceIds.includes(x?.id)).map(x => x?.id))
  const addCards = []
  const skippedCards = []
  for (const card of asArray(batch?.cards)) {
    if (remainingIds.has(card.id) || addCards.some(c => c.id === card.id)) skippedCards.push(card)
    else addCards.push(card)
  }
  const existingNoteIds = new Set(notes.map(n => n?.id))
  const addNotes = []
  const skippedNotes = []
  for (const note of asArray(batch?.notes)) {
    if (existingNoteIds.has(note.id) || addNotes.some(n => n.id === note.id)) skippedNotes.push(note)
    else addNotes.push(note)
  }
  return {
    importId: str(batch?.importId),
    alreadyImported: normalizeImportedBatches(trip?.importedBatches).includes(str(batch?.importId)),
    addCards,
    skippedCards,
    replaced,
    replaceIds,
    addNotes,
    skippedNotes
  }
}

function toLinkCard(card, created) {
  const link = {
    id: str(card.id),
    title: str(card.title),
    url: str(card.url),
    category: str(card.category) || '其他',
    note: typeof card.note === 'string' ? card.note : '',
    by: str(card.by),
    area: str(card.area),
    address: str(card.address),
    likedBy: [],
    likes: [],
    created
  }
  if (DATE_RE.test(str(card.suggestedDate))) link.suggestedDate = str(card.suggestedDate)
  for (const field of ['image', 'imageSource', 'rating', 'reviewCount', 'lat', 'lng']) {
    if (card[field] !== undefined) link[field] = card[field]
  }
  // image/rating/lat/lng 等欄位型別與範圍清理（不合法就移除該欄位，不擋整張卡）
  return sanitizeLinkFields(link)
}

function toNoteCard(note, created) {
  const out = {
    id: str(note.id),
    title: str(note.title),
    url: str(note.url),
    category: str(note.category) || '攻略',
    tag: str(note.tag),
    text: typeof note.text === 'string' ? note.text : '',
    created
  }
  if (typeof note.note === 'string' && note.note) out.note = note.note
  if (str(note.by)) out.by = str(note.by)
  if (note.image !== undefined) out.image = note.image
  if (note.imageSource !== undefined) out.imageSource = note.imageSource
  return sanitizeLinkFields(out)
}

// 套用匯入：回傳 { ok:true, trip, summary } 或 { ok:false, error, alreadyImported? }
// - replaceIds 指到的原卡移除；seed 卡加 tombstone 防復活
// - 新卡/新備忘 id 已存在就跳過；新卡愛心從空開始重新投票
// - importId 記進 trip.importedBatches，重複匯入直接擋下
export function applyImportBatch(trip, batch, nowIso) {
  const error = validateBatch(batch)
  if (error) return { ok: false, error }
  const importId = str(batch.importId)
  const importedBatches = normalizeImportedBatches(trip?.importedBatches)
  if (importedBatches.includes(importId)) {
    return { ok: false, alreadyImported: true, error: `這批整理結果（${importId}）已經匯入過了，不會重複匯入。如果內容有更新，請換一個新的 importId 再匯入。` }
  }
  const preview = previewImport(trip, batch)
  const created = nowIso || new Date().toISOString()
  const replaceSet = new Set(preview.replaceIds)
  const next = withDeletedSeedIds({
    ...trip,
    links: [
      ...preview.addCards.map(card => toLinkCard(card, created)),
      ...asArray(trip?.links).filter(x => !replaceSet.has(x?.id))
    ],
    notes: [
      ...preview.addNotes.map(note => toNoteCard(note, created)),
      ...asArray(trip?.notes)
    ],
    importedBatches: [...importedBatches, importId]
  }, preview.replaceIds)
  return {
    ok: true,
    trip: next,
    summary: {
      importId,
      addedCards: preview.addCards.length,
      replacedCards: preview.replaced.length,
      addedNotes: preview.addNotes.length,
      skippedCards: preview.skippedCards.length,
      skippedNotes: preview.skippedNotes.length
    }
  }
}
