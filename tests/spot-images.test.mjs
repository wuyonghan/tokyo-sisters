// node --test tests/spot-images.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanSpotTitle, japanesePart, searchQueriesFor, isUsableImageTitle,
  pickCommonsImage, pickWikipediaImage, needsSpotImage, applyImageResult
} from '../src/lib/spot-images.js'
import { parseMultiPlace, detectMultiPlace, rowsToText, textToRows, splitLink } from '../src/lib/split-places.js'

test('cleanSpotTitle：去掉括號備註、價格與後綴', () => {
  assert.equal(cleanSpotTitle('LA PORTA 老夫婦披薩店（亀戸）'), 'LA PORTA 老夫婦披薩店')
  assert.equal(cleanSpotTitle('澀谷「壁占」占卜牆 ¥999'), '澀谷「壁占」占卜牆')
  assert.equal(cleanSpotTitle('Klook 東京地鐵 1／2／3 日券攻略'), 'Klook 東京地鐵 1／2／3 日券')
  assert.equal(cleanSpotTitle(''), '')
})

test('japanesePart / searchQueriesFor：抽日文店名並組關鍵字', () => {
  assert.equal(japanesePart('西洋菓子 しろたえ 起司蛋糕（赤坂）'), 'しろたえ')
  const queries = searchQueriesFor({ title: '牛舌的檸檬 厚切牛舌定食', area: '澀谷' })
  assert.equal(queries[0], '牛舌的檸檬 厚切牛舌定食')
  assert.ok(queries.includes('澀谷 牛舌的檸檬 厚切牛舌定食'))
  assert.ok(queries.length <= 3)
})

test('isUsableImageTitle：避開地圖/logo/圖表，只要照片檔', () => {
  assert.equal(isUsableImageTitle('File:Shibuya Crossing 2024.jpg'), true)
  assert.equal(isUsableImageTitle('File:Tokyo map.svg'), false)
  assert.equal(isUsableImageTitle('File:Sanrio logo.png'), false)
  assert.equal(isUsableImageTitle('File:Station diagram.jpg'), false)
  assert.equal(isUsableImageTitle('File:Photo.tiff'), false)
})

test('pickCommonsImage：依排序挑第一張合適照片並標來源', () => {
  const data = { query: { pages: {
    1: { title: 'File:Shibuya map.jpg', index: 1, imageinfo: [{ thumburl: 'https://x/map.jpg' }] },
    2: { title: 'File:Shibuya scramble.jpg', index: 2, imageinfo: [{ thumburl: 'https://x/photo.jpg', url: 'https://x/big.jpg' }] }
  } } }
  assert.deepEqual(pickCommonsImage(data), { image: 'https://x/photo.jpg', imageSource: 'Wikimedia Commons' })
  assert.equal(pickCommonsImage({}), null)
})

test('pickWikipediaImage：挑主圖縮圖', () => {
  const data = { query: { pages: { 9: { title: '浅草寺', index: 1, thumbnail: { source: 'https://x/senso.jpg' } } } } }
  assert.deepEqual(pickWikipediaImage(data, 'ja'), { image: 'https://x/senso.jpg', imageSource: 'Wikipedia（日文）' })
  assert.equal(pickWikipediaImage({ query: { pages: {} } }), null)
})

test('needsSpotImage / applyImageResult：缺圖才抓、失敗記 tried', () => {
  assert.equal(needsSpotImage({ id: 'a' }), true)
  assert.equal(needsSpotImage({ id: 'a', image: 'x.jpg' }), false)
  assert.equal(needsSpotImage({ id: 'a', imageTried: true }), false)
  const ok = applyImageResult({ id: 'a' }, { image: 'p.jpg', imageSource: 'Wikimedia Commons' })
  assert.equal(ok.image, 'p.jpg'); assert.equal(ok.imageTried, true)
  const fail = applyImageResult({ id: 'a' }, null)
  assert.equal(fail.image, undefined); assert.equal(fail.imageTried, true)
})

test('parseMultiPlace：合輯地址拆出每間店', () => {
  const rows = parseMultiPlace('牛たん荒：西新宿1-16-4／とんとん：神宮前6-1-6／綾川：恵比寿1-21-18／極GOKU：銀座8-2-14')
  assert.equal(rows.length, 4)
  assert.deepEqual(rows[0], { name: '牛たん荒', address: '西新宿1-16-4' })
  assert.deepEqual(rows[3], { name: '極GOKU', address: '銀座8-2-14' })
  // 半形冒號與斜線
  assert.equal(parseMultiPlace('A店: 東京1-1 / B店: 大阪2-2').length, 2)
  // 單間、分店寫法不含冒號 → 不是合輯
  assert.deepEqual(parseMultiPlace('東京都渋谷区道玄坂1-5-9'), [])
  assert.deepEqual(parseMultiPlace('表参道店：南青山5-11-2'), [])
  assert.deepEqual(parseMultiPlace(''), [])
})

test('detectMultiPlace：address 優先，沒有再看 note', () => {
  assert.equal(detectMultiPlace({ address: '今半：西浅草3-1-12／鴨to葱：雷門2-17-9' }).length, 2)
  assert.equal(detectMultiPlace({ address: '東京', note: '浅草寺：浅草2-3-1／晴空塔：押上1-1-2' }).length, 2)
  assert.deepEqual(detectMultiPlace({ address: '東京' }), [])
})

test('rowsToText / textToRows：編輯器來回轉換', () => {
  const rows = [{ name: '今半', address: '西浅草3-1-12' }, { name: '鴨to葱', address: '雷門2-17-9' }]
  assert.deepEqual(textToRows(rowsToText(rows)), rows)
  assert.deepEqual(textToRows('新店｜新地址\n\n只有名字'), [
    { name: '新店', address: '新地址' }, { name: '只有名字', address: '' }
  ])
})

test('splitLink：拆卡保留連結分類、愛心圖片不繼承', () => {
  const link = { id: 'x', title: '東京六間私藏美食', url: 'https://ig/reel', category: '餐廳', by: '盧', area: '新宿', suggestedDate: '2027-01-24', image: 'combo.jpg', likedBy: ['u1'] }
  const cards = splitLink(link, [{ name: '牛たん荒', address: '西新宿1-16-4' }, { name: '綾川', address: '恵比寿1-21-18' }], i => `new-${i}`)
  assert.equal(cards.length, 2)
  assert.equal(cards[0].title, '牛たん荒')
  assert.equal(cards[0].url, 'https://ig/reel')
  assert.equal(cards[0].category, '餐廳')
  assert.match(cards[0].note, /來自合輯：東京六間私藏美食/)
  assert.deepEqual(cards[0].likedBy, [])
  assert.equal(cards[0].image, undefined)
  assert.equal(cards[1].suggestedDate, '2027-01-24')
})
