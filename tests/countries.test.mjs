import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  COUNTRIES, countryOf, normalizeCountryCode, formatMoney,
  phrasesFor, defaultRateForCurrency, isChineseLanguage,
} from '../src/lib/countries.js'
import { expenseCurrency, expenseTWD, formatExpense, flightWarning, normalizeRate } from '../src/lib/features.js'
import { createTrip, normalizeTrip } from '../src/lib/trips.js'

test('國家表：17 國齊全，欄位完整', () => {
  assert.equal(COUNTRIES.length, 17)
  for (const c of COUNTRIES) {
    assert.ok(c.code && c.name && c.flag && c.currency && c.currencySymbol && c.language, c.code)
    assert.ok(c.defaultExchangeRate > 0, c.code)
  }
  assert.equal(countryOf('KR').currency, 'KRW')
  assert.equal(countryOf('KR').language, 'ko')
  assert.equal(countryOf('TH').currencySymbol, '฿')
  assert.equal(countryOf('FR').currency, 'EUR')
  assert.equal(countryOf('XX').code, 'JP') // 未知 → 日本
  assert.equal(normalizeCountryCode(undefined), 'JP')
  assert.equal(normalizeCountryCode('kr'), 'KR')
})

test('新增行程選國家：幣別匯率跟著走，舊行程預設日本', () => {
  const kr = createTrip({ title: '首爾', country: 'KR', startDate: '2027-03-01', endDate: '2027-03-03' })
  assert.equal(kr.country, 'KR')
  assert.equal(kr.exchangeRate, 0.023)
  const old = normalizeTrip({ id: 'x', title: '東京之旅', startDate: '2027-01-19', endDate: '2027-01-26', exchangeRate: 0.21 })
  assert.equal(old.country, 'JP')
  assert.equal(old.exchangeRate, 0.21)
  const us = normalizeTrip({ id: 'y', title: '紐約', country: 'US', startDate: '2027-05-01', endDate: '2027-05-05' })
  assert.equal(us.exchangeRate, 32) // 美金匯率 >10 也合法
})

test('記帳幣別：當地貨幣＋台幣，舊 JPY 資料相容', () => {
  assert.equal(expenseCurrency({ amount: 1000 }), 'JPY') // 舊支出無欄位（東京行）
  assert.equal(expenseCurrency({ amount: 1000 }, 'KRW'), 'KRW')
  assert.equal(expenseCurrency({ amount: 1000, currency: 'JPY' }, 'KRW'), 'JPY') // 改國家不轉換舊帳
  assert.equal(expenseTWD({ amount: 10000, currency: 'KRW' }, 0.023, 'KRW'), 230)
  assert.equal(expenseTWD({ amount: 500, currency: 'TWD' }, 0.023, 'KRW'), 500)
  // 改國家前的舊日圓帳：用近似匯率結算，不遺失
  assert.equal(expenseTWD({ amount: 1000, currency: 'JPY' }, 0.023, 'KRW'), 210)
  assert.equal(formatExpense({ amount: 15000, currency: 'KRW' }, 0.023, 'KRW'), '₩15,000')
  assert.equal(formatMoney(12.5, 'EUR'), '€12.50')
  assert.equal(formatMoney(100000, 'VND'), '₫100,000')
  assert.equal(normalizeRate(32, 32), 32)
  assert.equal(normalizeRate(0.00125, 0.00125), 0.00125)
  assert.equal(defaultRateForCurrency('THB'), 0.92)
})

test('給店員看語言：常用句依語言，中文地區不翻譯', () => {
  assert.match(phrasesFor('ja')[0], /ここへ/)
  assert.match(phrasesFor('ko')[0], /여기/)
  assert.match(phrasesFor('th')[0], /ที่นี่/)
  assert.match(phrasesFor('en')[0], /go here/)
  assert.equal(phrasesFor('xx'), phrasesFor('en')) // fallback 英文
  assert.equal(isChineseLanguage(countryOf('TW').language), true)
  assert.equal(isChineseLanguage(countryOf('HK').language), true)
  assert.equal(isChineseLanguage(countryOf('CN').language), false) // 簡中常用句
  assert.match(phrasesFor('zh-CN')[0], /这里/)
})

test('行李提醒依國家：日本檢疫文案只在 JP', () => {
  assert.match(flightWarning('牛肉乾', 'JP').text, /入境日本檢疫/)
  assert.match(flightWarning('牛肉乾', 'KR').text, /入境檢疫注意/)
  assert.doesNotMatch(flightWarning('牛肉乾', 'KR').text, /日本/)
  assert.match(flightWarning('電子菸', 'TH').text, /當地規定/)
  assert.match(flightWarning('行動電源', 'US').text, /隨身/)
})
