import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseImportBatch, previewImport, applyImportBatch, formatRating, normalizeImportedBatches } from '../src/lib/import-batch.js'
import { mergeSeed } from '../src/lib/seed.js'
import { normalizeTrip, migrateToV2, TOKYO_TRIP_ID } from '../src/lib/trips.js'
import { isGuideNote, isConvenienceNote } from '../src/lib/inbox.js'

const batch = {
  importId: '2026-12-30-tokyo',
  cards: [
    {
      id: 'imp-gyutan', title: '牛舌的檸檬 澀谷店', url: 'https://www.instagram.com/reel/De53HfFznvF/',
      category: '餐廳', note: '厚切牛舌', by: '盧', area: '澀谷', address: '東京都渋谷区道玄坂1-5-9',
      lat: 35.658, lng: 139.701, rating: 4.5, reviewCount: 1234,
      image: 'https://example.com/a.jpg', imageSource: 'Google Places',
      suggestedDate: '2027-01-21', replaceIds: ['seed-link-De53HfFznvF', 'user-card-1']
    },
    { id: 'imp-new', title: '新景點', url: 'https://example.com', category: '景點', by: '翁' }
  ],
  notes: [
    { id: 'imp-lawson', title: 'Lawson 必買', category: '超商', tag: 'Lawson', text: '• 烤布蕾\n• 炸雞君', url: '' },
    { id: 'imp-guide', title: '地鐵券攻略', category: '攻略', tag: '', text: '兌換方式...', url: 'https://example.com/guide' }
  ]
}

const trip = () => ({
  id: TOKYO_TRIP_ID,
  links: [
    { id: 'seed-link-De53HfFznvF', title: '舊牛舌卡', likes: ['吳'] },
    { id: 'user-card-1', title: '使用者自己加的卡', likes: [] },
    { id: 'seed-link-keep', title: '保留的卡', likes: [] }
  ],
  notes: [{ id: 'seed-note-keep', text: '舊備忘' }],
  deletedSeedIds: [],
  importedBatches: []
})

test('parseImportBatch：合法 JSON 解析成功，cards/notes 可省略', () => {
  const ok = parseImportBatch(JSON.stringify(batch))
  assert.equal(ok.ok, true)
  assert.equal(ok.batch.importId, '2026-12-30-tokyo')
  assert.equal(ok.batch.cards.length, 2)
  const onlyNotes = parseImportBatch('{"importId":"x","notes":[{"id":"n1","title":"備忘"}]}')
  assert.equal(onlyNotes.ok, true)
  assert.deepEqual(onlyNotes.batch.cards, [])
})

test('parseImportBatch：格式錯誤給清楚訊息、不丟例外', () => {
  for (const [input, pattern] of [
    ['', /還沒有貼上/],
    ['not json {', /JSON 格式錯誤/],
    ['[1,2]', /最外層要是物件/],
    ['{"cards":[]}', /缺少 importId/],
    ['{"importId":"x","cards":{}}', /cards 要是陣列/],
    ['{"importId":"x","cards":[],"notes":[]}', /沒有可匯入/],
    ['{"importId":"x","cards":[{"title":"沒 id"}]}', /缺少 id/],
    ['{"importId":"x","cards":[{"id":"a"}]}', /缺少 title/],
    ['{"importId":"x","cards":[{"id":"a","title":"t","replaceIds":"seed-1"}]}', /replaceIds 要是陣列/],
    ['{"importId":"x","notes":[{"id":"n1"}]}', /title 或 text/]
  ]) {
    const result = parseImportBatch(input)
    assert.equal(result.ok, false, input)
    assert.match(result.error, pattern, input)
  }
})

test('previewImport：新增/取代/跳過數量正確', () => {
  const t = trip()
  t.links.push({ id: 'imp-new', title: '已存在的同 id 卡' })
  t.notes.push({ id: 'imp-lawson', title: '已存在' })
  const preview = previewImport(t, batch)
  assert.equal(preview.alreadyImported, false)
  assert.deepEqual(preview.addCards.map(c => c.id), ['imp-gyutan'])
  assert.deepEqual(preview.skippedCards.map(c => c.id), ['imp-new'])
  assert.deepEqual(preview.replaced.map(c => c.id), ['seed-link-De53HfFznvF', 'user-card-1'])
  assert.deepEqual(preview.addNotes.map(n => n.id), ['imp-guide'])
  assert.deepEqual(preview.skippedNotes.map(n => n.id), ['imp-lawson'])
})

test('applyImportBatch：取代原卡、seed tombstone、新卡愛心清空、備忘加入', () => {
  const result = applyImportBatch(trip(), batch, '2026-12-30T00:00:00.000Z')
  assert.equal(result.ok, true)
  assert.deepEqual(result.summary, {
    importId: '2026-12-30-tokyo', addedCards: 2, replacedCards: 2,
    addedNotes: 2, skippedCards: 0, skippedNotes: 0
  })
  const next = result.trip
  const ids = next.links.map(x => x.id)
  assert.ok(!ids.includes('seed-link-De53HfFznvF'), '被取代的 seed 卡移除')
  assert.ok(!ids.includes('user-card-1'), '被取代的使用者卡移除')
  assert.ok(ids.includes('seed-link-keep'), '沒被指到的卡保留')
  assert.deepEqual(next.deletedSeedIds, ['seed-link-De53HfFznvF'], '只有 seed 卡進 tombstone')
  const card = next.links.find(x => x.id === 'imp-gyutan')
  assert.deepEqual(card.likedBy, [])
  assert.deepEqual(card.likes, [])
  assert.equal(card.rating, 4.5)
  assert.equal(card.reviewCount, 1234)
  assert.equal(card.lat, 35.658)
  assert.equal(card.imageSource, 'Google Places')
  assert.equal(card.suggestedDate, '2027-01-21')
  assert.ok(!('replaceIds' in card), 'replaceIds 不存進卡片')
  const lawson = next.notes.find(n => n.id === 'imp-lawson')
  assert.equal(lawson.category, '超商')
  assert.equal(lawson.tag, 'Lawson')
  assert.match(lawson.text, /烤布蕾\n• 炸雞君/)
  assert.deepEqual(next.importedBatches, ['2026-12-30-tokyo'])
})

test('applyImportBatch：被取代的 seed 卡經 mergeSeed 不復活', () => {
  const { trip: next } = applyImportBatch(trip(), batch)
  const merged = mergeSeed({ links: next.links, notes: next.notes, deletedSeedIds: next.deletedSeedIds })
  assert.ok(!merged.links.some(x => x.id === 'seed-link-De53HfFznvF'))
  assert.ok(merged.links.some(x => x.id === 'imp-gyutan'))
})

test('applyImportBatch：同一 importId 重複匯入擋下、原 trip 不變', () => {
  const first = applyImportBatch(trip(), batch)
  const second = applyImportBatch(first.trip, batch)
  assert.equal(second.ok, false)
  assert.equal(second.alreadyImported, true)
  assert.match(second.error, /已經匯入過/)
  assert.equal(previewImport(first.trip, batch).alreadyImported, true)
  // 換 importId 但同卡 id：卡片跳過不重複
  const again = applyImportBatch(first.trip, { ...batch, importId: '2026-12-31-fix' })
  assert.equal(again.ok, true)
  assert.equal(again.summary.addedCards, 0)
  assert.equal(again.summary.skippedCards, 2)
  assert.equal(again.trip.links.filter(x => x.id === 'imp-gyutan').length, 1)
})

test('applyImportBatch：不合法的評分/座標/圖片欄位移除、卡片照常匯入', () => {
  const dirty = {
    importId: 'dirty',
    cards: [{ id: 'imp-x', title: 'X', rating: '很高', reviewCount: -3, lat: 999, lng: '139.7', image: 'javascript:alert(1)', imageSource: 42 }]
  }
  const { trip: next } = applyImportBatch(trip(), dirty)
  const card = next.links.find(x => x.id === 'imp-x')
  assert.ok(!('rating' in card) && !('reviewCount' in card) && !('lat' in card) && !('image' in card) && !('imageSource' in card))
  assert.equal(card.lng, 139.7)
})

test('normalizeTrip / migrateToV2：rating 等欄位與 importedBatches 不被清掉', () => {
  const { trip: imported } = applyImportBatch(trip(), batch)
  const normalized = normalizeTrip({
    ...imported, title: 'Tokyo Sisters', startDate: '2027-01-19', endDate: '2027-01-26',
    links: [...imported.links, { id: 'up', title: '上傳圖卡', image: 'data:image/jpeg;base64,AAAA', imageSource: '自己上傳' }]
  })
  const card = normalized.links.find(x => x.id === 'imp-gyutan')
  assert.equal(card.rating, 4.5)
  assert.equal(card.reviewCount, 1234)
  assert.equal(card.lat, 35.658)
  assert.equal(card.lng, 139.701)
  assert.equal(card.imageSource, 'Google Places')
  assert.equal(normalized.links.find(x => x.id === 'up').image, 'data:image/jpeg;base64,AAAA', 'data URL 圖片保留')
  assert.deepEqual(normalized.importedBatches, ['2026-12-30-tokyo'])

  const workspace = migrateToV2({ version: 2, activeTripId: TOKYO_TRIP_ID, trips: [normalized] })
  const tokyo = workspace.trips[0]
  assert.equal(tokyo.links.find(x => x.id === 'imp-gyutan').rating, 4.5)
  assert.deepEqual(tokyo.importedBatches, ['2026-12-30-tokyo'])
  assert.ok(!tokyo.links.some(x => x.id === 'seed-link-De53HfFznvF'), 'seed 合併後被取代卡不復活')
})

test('formatRating 與備忘分類', () => {
  assert.equal(formatRating({ rating: 4.5, reviewCount: 1234 }), '★ 4.5（1,234 則評論）')
  assert.equal(formatRating({ rating: 4 }), '★ 4.0')
  assert.equal(formatRating({}), '')
  assert.equal(formatRating({ rating: 'x' }), '')
  assert.equal(isConvenienceNote({ category: '超商', url: 'https://x' }), true)
  assert.equal(isGuideNote({ category: '超商', url: 'https://x' }), false, '超商卡不算攻略')
  assert.equal(isGuideNote({ category: '攻略', url: '' }), true)
  assert.deepEqual(normalizeImportedBatches(['a', 'a', '', 3, 'b']), ['a', 'b'])
})
