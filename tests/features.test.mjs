// node --test tests/features.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeRate, expenseCurrency, toTWD, expenseTWD, parseCoordinates,
  normalizePacking, packingProgress, normalizePackingByUser, personalPacking,
  withPersonalPacking, packingListProgress, togglePackingItem, DEFAULT_PERSONAL_PACKING, timeToMinutes, initialNextIndex, countdownLabel,
  haversineKm, formatKm, legEstimate, transitDirectionsUrl, nearestNeighborOrder, moveItem,
  normalizeLodging, lodgingPlace, dayStops, suggestLodgingName
} from '../src/lib/features.js'

test('匯率：預設與不合法值', () => {
  assert.equal(normalizeRate(undefined), 0.21)
  assert.equal(normalizeRate(0), 0.21)
  assert.equal(normalizeRate('abc'), 0.21)
  assert.equal(normalizeRate(0.2), 0.2)
})

test('雙幣別換算：舊支出視為 JPY', () => {
  assert.equal(expenseCurrency({ amount: 1000 }), 'JPY')
  assert.equal(expenseCurrency({ amount: 1000, currency: 'TWD' }), 'TWD')
  assert.equal(toTWD(10000, 'JPY', 0.21), 2100)
  assert.equal(toTWD(1604, 'TWD', 0.21), 1604)
  assert.equal(expenseTWD({ amount: 10000 }, 0.2), 2000)
  assert.equal(expenseTWD({ amount: 1604, currency: 'TWD' }, 0.2), 1604)
})

test('座標解析：純座標與 Google Maps 連結', () => {
  assert.deepEqual(parseCoordinates('35.6812, 139.7671'), { lat: 35.6812, lng: 139.7671 })
  assert.deepEqual(parseCoordinates('https://www.google.com/maps/place/X/@35.6812,139.7671,17z'), { lat: 35.6812, lng: 139.7671 })
  assert.deepEqual(parseCoordinates('https://maps.google.com/?q=35.6812,139.7671'), { lat: 35.6812, lng: 139.7671 })
  assert.deepEqual(parseCoordinates('https://www.google.com/maps/place/X/data=!3d35.6812!4d139.7671'), { lat: 35.6812, lng: 139.7671 })
  assert.equal(parseCoordinates('東京車站'), null)
  assert.equal(parseCoordinates('999,999'), null)
  assert.equal(parseCoordinates(''), null)
})

test('行李清單：舊資料給預設、空陣列不復活', () => {
  assert.ok(normalizePacking(undefined).length > 10)
  assert.deepEqual(normalizePacking([]), [])
  const p = normalizePacking([{ label: '護照', done: true }, { label: '  ' }, null])
  assert.equal(p.length, 1)
  assert.equal(p[0].category, '其他')
  assert.deepEqual(packingProgress([{ label: 'a', done: true }, { label: 'b', done: false }]), { done: 1, total: 2, percent: 50 })
})

test('下一站判斷', () => {
  const items = [{ time: '08:25' }, { time: '下午' }, { time: '晚上' }]
  assert.equal(timeToMinutes('08:25'), 505)
  assert.equal(initialNextIndex(items, '2027-01-20', '2027-01-19', 600), 0)
  assert.equal(initialNextIndex(items, '2027-01-18', '2027-01-19', 600), 3)
  assert.equal(initialNextIndex(items, '2027-01-19', '2027-01-19', 600), 1) // 10:00，下一站下午
  assert.equal(initialNextIndex(items, '2027-01-19', '2027-01-19', 1300), 3)
  assert.equal(initialNextIndex([], '2027-01-19', '2027-01-19', 600), 0)
})

test('倒數標籤', () => {
  const trip = { startDate: '2027-01-19', endDate: '2027-01-26' }
  assert.equal(countdownLabel(trip, '2026-12-30'), '還有 20 天出發')
  assert.equal(countdownLabel(trip, '2027-01-18'), '明天出發 ♡')
  assert.equal(countdownLabel(trip, '2027-01-20'), '旅行第 2 天 ♡')
  assert.equal(countdownLabel(trip, '2027-02-01'), '這趟旅行結束了 ♡')
})

test('距離與交通估算', () => {
  const tokyoSt = { lat: 35.6812, lng: 139.7671 }
  const shibuya = { lat: 35.6595, lng: 139.7005 }
  const km = haversineKm(tokyoSt, shibuya)
  assert.ok(km > 6 && km < 7, `東京車站到澀谷直線約 6.5km，得到 ${km}`)
  assert.equal(haversineKm(tokyoSt, tokyoSt), 0)
  assert.equal(haversineKm(null, shibuya), null)
  assert.equal(formatKm(0.35), '350 m')
  assert.equal(formatKm(6.54), '6.5 km')
  const leg = legEstimate(tokyoSt, shibuya)
  assert.ok(leg.walkMin > leg.transitMin, '遠距離搭車應比步行快')
  assert.ok(leg.transitMin >= 20 && leg.transitMin <= 35)
  const near = legEstimate(tokyoSt, { lat: 35.6830, lng: 139.7671 }) // 約 200m
  assert.ok(near.walkMin >= 1 && near.walkMin <= 5)
  assert.equal(legEstimate(null, shibuya), null)
})

test('查電車路線連結', () => {
  const url = transitDirectionsUrl({ lat: 35.6812, lng: 139.7671 }, { title: '澀谷', address: '東京都渋谷区' })
  assert.ok(url.includes('travelmode=transit'))
  assert.ok(url.includes(encodeURIComponent('35.6812,139.7671')))
  assert.ok(url.includes(encodeURIComponent('澀谷 東京都渋谷区')))
})

test('順路排序：最近鄰、無座標放最後、不改原陣列', () => {
  const items = [
    { id: 'a', lat: 35.6812, lng: 139.7671 },   // 東京車站（起點）
    { id: 'far', lat: 35.6595, lng: 139.7005 }, // 澀谷（遠）
    { id: 'near', lat: 35.6840, lng: 139.7671 },// 附近
    { id: 'none1', title: '沒座標1' },
    { id: 'mid', lat: 35.6900, lng: 139.7600 },
    { id: 'none2', title: '沒座標2' },
  ]
  const ordered = nearestNeighborOrder(items)
  assert.deepEqual(ordered.map(x => x.id), ['a', 'near', 'mid', 'far', 'none1', 'none2'])
  assert.deepEqual(items.map(x => x.id), ['a', 'far', 'near', 'none1', 'mid', 'none2'])
  assert.deepEqual(nearestNeighborOrder([]), [])
  assert.deepEqual(nearestNeighborOrder([{ id: 'x' }]).map(x => x.id), ['x'])
})

test('moveItem 搬移', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a'])
  assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b'])
  assert.deepEqual(moveItem(['a', 'b'], 0, 0), ['a', 'b'])
  assert.deepEqual(moveItem(['a', 'b'], 0, 9), ['a', 'b'])
})

test('住宿：normalize 與衍生地點', () => {
  assert.equal(normalizeLodging(undefined), null)
  assert.equal(normalizeLodging({}), null)
  assert.equal(normalizeLodging({ name: '  ', address: '' }), null)
  assert.deepEqual(normalizeLodging({ name: ' Airbnb（Room 103） ' }), { name: 'Airbnb（Room 103）', address: '', note: '' })
  const withCoord = normalizeLodging({ name: '住宿', address: '東京都', lat: '35.68', lng: 139.76, note: '密碼' })
  assert.deepEqual(withCoord, { name: '住宿', address: '東京都', note: '密碼', lat: 35.68, lng: 139.76 })
  assert.equal(normalizeLodging({ name: 'x', lat: 999, lng: 0 }).lat, undefined) // 不合法座標丟棄
  assert.equal(lodgingPlace(null), null)
  const place = lodgingPlace({ address: '東京都某處' })
  assert.equal(place.title, '住宿')
  assert.equal(place.isLodging, true)
})

test('住宿：每天衍生出發/回住宿，不進 items', () => {
  const items = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }]
  const stops = dayStops(items, { name: 'Airbnb', address: '東京都' })
  assert.deepEqual(stops.map(x => x.kind), ['lodging-start', 'item', 'item', 'lodging-end'])
  assert.equal(stops[0].place.title, 'Airbnb')
  assert.equal(stops[3].place.title, 'Airbnb')
  assert.deepEqual(dayStops(items, null).map(x => x.kind), ['item', 'item'])
  assert.deepEqual(dayStops([], { name: 'Airbnb' }).map(x => x.kind), ['lodging-start', 'lodging-end'])
  assert.equal(items.length, 2)
})

test('住宿：預設名稱建議只帶名稱', () => {
  const trip = { notes: [{ text: 'Airbnb 確切地點仍待定（Room 103）' }], itinerary: {} }
  assert.equal(suggestLodgingName(trip), 'Airbnb（Room 103）')
  assert.equal(suggestLodgingName({ notes: [], itinerary: { '2027-01-19': [{ title: 'Airbnb 入住' }] } }), 'Airbnb')
  assert.equal(suggestLodgingName({ notes: [{ text: '飯店待訂' }], itinerary: {} }), '')
  assert.equal(suggestLodgingName(null), '')
})

test('順路排序：從住宿座標出發', () => {
  const home = { lat: 35.6812, lng: 139.7671 } // 起點（住宿）
  const items = [
    { id: 'far', lat: 35.6595, lng: 139.7005 },
    { id: 'near', lat: 35.6840, lng: 139.7671 },
    { id: 'none', title: '沒座標' },
    { id: 'mid', lat: 35.6900, lng: 139.7600 },
  ]
  assert.deepEqual(nearestNeighborOrder(items, home).map(x => x.id), ['near', 'mid', 'far', 'none'])
  // 不合法起點退回原本行為（固定第一個有座標的站）
  assert.deepEqual(nearestNeighborOrder(items, { lat: 999, lng: 0 }).map(x => x.id), ['far', 'mid', 'near', 'none'])
})

import { computeSettlements, expenseTotals } from '../src/lib/features.js'
import test2 from 'node:test'
import assert2 from 'node:assert/strict'
test2('computeSettlements 誰欠誰＋四捨五入尾差歸零', () => {
  const t = computeSettlements([
    { name: 'A', paid: 1000, share: 333.33 },
    { name: 'B', paid: 0, share: 333.33 },
    { name: 'C', paid: 0, share: 333.34 },
  ])
  assert2.equal(t.reduce((s, x) => s + x.amount, 0), 666)
  assert2.ok(t.every(x => x.to === 'A' && Number.isInteger(x.amount)))
  assert2.deepEqual(computeSettlements([{ name: 'A', paid: 100, share: 100 }]), [])
})
test2('expenseTotals 已付與分攤', () => {
  const people = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }]
  const totals = expenseTotals(
    [{ amount: 1000, currency: 'JPY', payer: 'a', split: ['a', 'b'] }],
    people, 0.21, v => v)
  assert2.equal(totals[0].paid, 210)
  assert2.equal(totals[0].share, 105)
  assert2.equal(totals[1].share, 105)
})

import { linkLabel, splitTextLinks, canShowBigText } from '../src/lib/features.js'
test2('linkLabel 依網域給精簡標籤', () => {
  assert2.equal(linkLabel('https://www.instagram.com/reel/abc/'), 'IG 影片 ↗')
  assert2.equal(linkLabel('https://maps.app.goo.gl/xyz'), '地圖 ↗')
  assert2.equal(linkLabel('https://example.com/a'), '連結 ↗')
  const parts = splitTextLinks('看這個 https://www.instagram.com/reel/abc/ 很讚')
  assert2.equal(parts.length, 3)
  assert2.equal(parts[1].label, 'IG 影片 ↗')
})
test2('canShowBigText 只給實體店家', () => {
  assert2.equal(canShowBigText({ category: '餐廳', title: '拉麵' }), true)
  assert2.equal(canShowBigText({ category: '交通', title: '地鐵券' }), false)
  assert2.equal(canShowBigText({ title: '星宇航空 JX800 桃園 → 成田', area: '機場' }), false)
  assert2.equal(canShowBigText({ title: '從住宿出發', isLodging: true }), false)
  assert2.equal(canShowBigText({ title: '淺草寺', address: '浅草2-3-1' }), true)
})

import { timeOrderWarning } from '../src/lib/features.js'
test2('timeOrderWarning 時間倒退提醒', () => {
  assert2.ok(timeOrderWarning([{ title: '午餐', time: '12:00' }], '10:00').includes('午餐'))
  assert2.equal(timeOrderWarning([{ title: '午餐', time: '12:00' }], '13:00'), '')
  assert2.equal(timeOrderWarning([{ title: '午餐', time: '中午' }], '10:00'), '')
})

test('行李個人/共用：舊 packing 歸共用，個人第一次種子範本', () => {
  const trip = { packing: [{ id: 'a', label: '轉接頭', category: '電子用品', done: true }] }
  assert.deepEqual(normalizePacking(trip.packing).map(x => x.label), ['轉接頭'])
  const mine = personalPacking(trip, 'user-1')
  assert.equal(mine.length, DEFAULT_PERSONAL_PACKING.length)
  assert.ok(mine.some(x => x.label === '護照'))
})

test('行李個人/共用：互不影響、別人看不到我的、刪光不復活', () => {
  let trip = { packing: [{ id: 's1', label: '共用雨傘', done: false }], packingByUser: {} }
  trip = withPersonalPacking(trip, 'user-1', [{ id: 'm1', label: '我的藥', done: true }])
  trip = withPersonalPacking(trip, 'user-2', [{ id: 'm2', label: '她的鞋', done: false }])
  assert.deepEqual(personalPacking(trip, 'user-1').map(x => x.label), ['我的藥'])
  assert.deepEqual(personalPacking(trip, 'user-2').map(x => x.label), ['她的鞋'])
  assert.deepEqual(normalizePacking(trip.packing).map(x => x.label), ['共用雨傘'])
  // 刪光個人清單 → 存空陣列，不再種子範本
  trip = withPersonalPacking(trip, 'user-1', [])
  assert.deepEqual(personalPacking(trip, 'user-1'), [])
  assert.deepEqual(personalPacking(trip, 'user-2').map(x => x.label), ['她的鞋'])
  assert.deepEqual(normalizePackingByUser(null), {})
  assert.deepEqual(normalizePackingByUser({ u: 'bad', v: [{ label: 'x' }] }).u, undefined)
})

test('行李勾選記錄 doneBy、取消清掉；個人進度獨立', () => {
  const list = [{ id: 'a', label: 'a', done: false }, { id: 'b', label: 'b', done: false }]
  const checked = togglePackingItem(list, 'a', 'user-1')
  assert.equal(checked[0].doneBy, 'user-1')
  assert.deepEqual(packingListProgress(checked), { done: 1, total: 2, percent: 50 })
  const unchecked = togglePackingItem(checked, 'a', 'user-2')
  assert.equal(unchecked[0].done, false)
  assert.equal('doneBy' in unchecked[0], false)
  // normalize 保留 doneBy、未勾選不留
  assert.equal(normalizePacking([{ label: 'x', done: true, doneBy: 'u1' }])[0].doneBy, 'u1')
  assert.equal('doneBy' in normalizePacking([{ label: 'x', done: false, doneBy: 'u1' }])[0], false)
})

import { setPackingAssignee, packingItemDone, flightWarning } from '../src/lib/features.js'

test('共用行李指定負責人：單人只有本人勾算完成、換人重置、舊資料 assignee null', () => {
  const members = ['u1', 'u2', 'u3']
  let list = normalizePacking([{ id: 'a', label: '轉接頭' }, { id: 'b', label: '雨傘', done: true, doneBy: 'u2' }])
  assert.equal(list[0].assignee, null)
  list = setPackingAssignee(list, 'b', 'u1')
  assert.equal(list[1].assignee, 'u1')
  assert.equal(list[1].done, false) // 換人重置舊勾選
  assert.equal('doneBy' in list[1], false)
  // 別人勾不動、本人勾才完成
  assert.equal(togglePackingItem(list, 'b', 'u2', members)[1].done, false)
  const checked = togglePackingItem(list, 'b', 'u1', members)
  assert.equal(packingItemDone(checked[1], members), true)
  assert.deepEqual(packingListProgress(checked, members), { done: 1, total: 2, percent: 50 })
  // 改回未指定
  assert.equal(setPackingAssignee(checked, 'b', null)[1].assignee, null)
})

test('共用行李大家都要帶：各自勾、全員勾完才算進度', () => {
  const members = ['u1', 'u2', 'u3']
  let list = setPackingAssignee(normalizePacking([{ id: 'a', label: '護照' }]), 'a', 'all')
  list = togglePackingItem(list, 'a', 'u1', members)
  assert.deepEqual(list[0].doneByList, ['u1'])
  assert.equal(packingItemDone(list[0], members), false)
  assert.deepEqual(packingListProgress(list, members), { done: 0, total: 1, percent: 0 })
  list = togglePackingItem(list, 'a', 'u2', members)
  list = togglePackingItem(list, 'a', 'u3', members)
  assert.equal(packingItemDone(list[0], members), true)
  assert.equal(list[0].done, true)
  // 有人取消 → 又變未完成
  list = togglePackingItem(list, 'a', 'u2', members)
  assert.equal(packingItemDone(list[0], members), false)
  assert.deepEqual(list[0].doneByList, ['u1', 'u3'])
  // normalize 相容 doneByList
  assert.deepEqual(normalizePacking(list)[0].doneByList, ['u1', 'u3'])
})

test('飛機限制提醒：關鍵字命中與不誤報', () => {
  assert.match(flightWarning('行動電源').text, /隨身/)
  assert.match(flightWarning('行動電源（隨身攜帶）').text, /100Wh/)
  assert.match(flightWarning('藍牙耳機充電盒').text, /隨身/)
  assert.match(flightWarning('化妝水 200ml').text, /100ml/)
  assert.match(flightWarning('保養品與防曬').text, /100ml/)
  assert.match(flightWarning('剪刀').text, /託運/)
  assert.match(flightWarning('水果刀').text, /託運/) // 不是檢疫
  assert.match(flightWarning('打火機').text, /限 1 個/)
  assert.match(flightWarning('定型液').text, /易燃/)
  assert.match(flightWarning('梅酒').text, /託運/)
  assert.match(flightWarning('牛肉乾').text, /檢疫/)
  assert.match(flightWarning('電子菸').text, /隨身/)
  assert.match(flightWarning('暖暖包').text, /確認/)
  assert.equal(flightWarning('護照'), null)
  assert.equal(flightWarning('耳機'), null)
  assert.equal(flightWarning('酒杯'), null)
  assert.equal(flightWarning(''), null)
})
