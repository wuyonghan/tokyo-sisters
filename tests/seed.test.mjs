// node --test tests/seed.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initial, mergeSeed, isSeedId, seedIdOf, withDeletedSeedIds, normalizeDeletedSeedIds } from '../src/lib/seed.js'
import { moveGuidesToNotes } from '../src/lib/inbox.js'
import { migrateToV2, normalizeTrip, TOKYO_TRIP_ID } from '../src/lib/trips.js'

test('刪 seed 備忘後 mergeSeed 不復活（收藏備忘刪不掉的根因）', () => {
  const payload = mergeSeed({})
  const target = payload.notes.find(n => n.id === 'seed-note-airbnb')
  assert.ok(target)
  const afterDelete = withDeletedSeedIds(
    { ...payload, notes: payload.notes.filter(n => n.id !== target.id) },
    target.id
  )
  const reloaded = mergeSeed(afterDelete)
  assert.equal(reloaded.notes.some(n => n.id === 'seed-note-airbnb'), false)
  assert.ok(reloaded.deletedSeedIds.includes('seed-note-airbnb'))
  // 其他 seed 備忘還在
  assert.ok(reloaded.notes.some(n => n.id === 'seed-note-cash'))
})

test('刪 seed 情報/地點/行程項目都不復活', () => {
  const payload = mergeSeed({})
  const linkId = payload.links[0].id
  const placeId = payload.places[0].id
  const itemId = payload.itinerary['2027-01-19'][0].id
  const after = withDeletedSeedIds({
    ...payload,
    links: payload.links.filter(x => x.id !== linkId),
    places: payload.places.filter(x => x.id !== placeId),
    itinerary: { ...payload.itinerary, '2027-01-19': payload.itinerary['2027-01-19'].filter(x => x.id !== itemId) }
  }, [linkId, placeId, itemId])
  const reloaded = mergeSeed(after)
  assert.equal(reloaded.links.some(x => x.id === linkId), false)
  assert.equal(reloaded.places.some(x => x.id === placeId), false)
  assert.equal(reloaded.itinerary['2027-01-19'].some(x => x.id === itemId), false)
})

test('攻略移到備忘後原 seed 情報不復活；刪攻略卡也不復活', () => {
  const payload = mergeSeed({})
  const moved = moveGuidesToNotes(payload, ['seed-link-DdB3cMHBv78'])
  assert.equal(moved.links.some(x => x.id === 'seed-link-DdB3cMHBv78'), false)
  assert.ok(moved.notes.some(n => n.id === 'guide-seed-link-DdB3cMHBv78'))
  const reloaded = mergeSeed(moved)
  assert.equal(reloaded.links.some(x => x.id === 'seed-link-DdB3cMHBv78'), false)
  assert.ok(reloaded.notes.some(n => n.id === 'guide-seed-link-DdB3cMHBv78'))
  // 刪攻略卡
  const guide = reloaded.notes.find(n => n.id === 'guide-seed-link-DdB3cMHBv78')
  const afterDelete = withDeletedSeedIds(
    { ...reloaded, notes: reloaded.notes.filter(n => n.id !== guide.id) },
    [guide.id, guide.sourceLinkId]
  )
  const reloaded2 = mergeSeed(afterDelete)
  assert.equal(reloaded2.notes.some(n => n.id === guide.id), false)
  assert.equal(reloaded2.links.some(x => x.id === 'seed-link-DdB3cMHBv78'), false)
})

test('tombstone 工具：非 seed id 忽略、guide 前綴還原、去重', () => {
  assert.equal(isSeedId('seed-note-x'), true)
  assert.equal(isSeedId('guide-seed-link-x'), false)
  assert.equal(seedIdOf('guide-seed-link-x'), 'seed-link-x')
  assert.equal(seedIdOf('user-item-1'), null)
  assert.deepEqual(normalizeDeletedSeedIds(['seed-a', 'seed-a', 'guide-seed-b', 'nope', 123, null]), ['seed-a', 'seed-b'])
  const trip = withDeletedSeedIds({ deletedSeedIds: ['seed-a'] }, ['seed-b', 'random-id'])
  assert.deepEqual(trip.deletedSeedIds, ['seed-a', 'seed-b'])
})

test('migrateToV2：東京 trip 的 deletedSeedIds 被保留且不補回', () => {
  const workspace = migrateToV2({
    version: 2,
    activeTripId: TOKYO_TRIP_ID,
    trips: [{
      id: TOKYO_TRIP_ID, title: 'Tokyo Sisters', startDate: '2027-01-19', endDate: '2027-01-26',
      members: ['吳', '翁', '盧'], itinerary: {}, links: [], places: [], expenses: [],
      notes: [], deletedSeedIds: ['seed-note-airbnb', 'seed-link-DdB3cMHBv78']
    }],
    profiles: {}
  })
  const trip = workspace.trips[0]
  assert.equal(trip.notes.some(n => n.id === 'seed-note-airbnb'), false)
  assert.equal(trip.links.some(x => x.id === 'seed-link-DdB3cMHBv78'), false)
  assert.ok(trip.deletedSeedIds.includes('seed-note-airbnb'))
  // normalizeTrip 保留 tombstone 與手動上傳的 data:image 景點圖
  const normalized = normalizeTrip({
    ...trip,
    links: [{ id: 'x', title: '店', image: 'data:image/jpeg;base64,abc' }]
  })
  assert.deepEqual(normalized.deletedSeedIds, trip.deletedSeedIds)
  assert.equal(normalized.links[0].image, 'data:image/jpeg;base64,abc')
})

test('沒刪過的 seed 照常補齊（新使用者看得到完整種子）', () => {
  const merged = mergeSeed({})
  assert.equal(merged.links.length, initial.links.length)
  assert.equal(merged.notes.length, initial.notes.length)
  assert.equal(merged.places.length, initial.places.length)
  assert.deepEqual(merged.deletedSeedIds, [])
})
