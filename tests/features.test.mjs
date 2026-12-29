// node --test tests/features.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeRate, expenseCurrency, toTWD, expenseTWD, parseCoordinates,
  normalizePacking, packingProgress, timeToMinutes, initialNextIndex, countdownLabel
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
