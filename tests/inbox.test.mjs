// node --test tests/inbox.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeMemberUsers, canLike, memberForUser, assignMemberUser, autoMatchMember, claimMember,
  toggleLike, likeCount, canAddToItinerary,
  isGuideLink, guideNoteFromLink, isGuideNote, moveGuidesToNotes
} from '../src/lib/inbox.js'

const MEMBERS = ['吳', '翁', '盧']

test('身分對應：舊資料未設定 → 空對應，誰都不能按', () => {
  assert.deepEqual(normalizeMemberUsers(undefined, MEMBERS), {})
  assert.deepEqual(normalizeMemberUsers(null, MEMBERS), {})
  assert.equal(canLike(undefined, '吳', 'user-1'), false)
  assert.equal(canLike({}, '吳', 'user-1'), false)
  assert.equal(memberForUser(undefined, MEMBERS, 'user-1'), null)
})

test('身分對應：只有本人能按自己的喜歡', () => {
  const memberUsers = { '吳': 'user-wu', '翁': 'user-weng' }
  assert.equal(canLike(memberUsers, '吳', 'user-wu'), true)
  assert.equal(canLike(memberUsers, '翁', 'user-wu'), false) // 不能代按別人
  assert.equal(canLike(memberUsers, '盧', 'user-wu'), false) // 未設定的成員也不能按
  assert.equal(canLike(memberUsers, '吳', null), false) // 未登入
  assert.equal(canLike(memberUsers, '吳', ''), false)
  assert.equal(memberForUser(memberUsers, MEMBERS, 'user-weng'), '翁')
  assert.equal(memberForUser(memberUsers, MEMBERS, 'user-stranger'), null)
})

test('身分對應：normalize 過濾非成員、空值與重複 userId', () => {
  assert.deepEqual(
    normalizeMemberUsers({ '吳': 'u1', '路人': 'u2', '翁': '', '盧': 'u1' }, MEMBERS),
    { '吳': 'u1' }
  )
  assert.deepEqual(normalizeMemberUsers('not-an-object', MEMBERS), {})
})

test('assignMemberUser：指定、解除、同一人自動解除舊身分', () => {
  let m = assignMemberUser({}, '吳', 'user-wu')
  assert.deepEqual(m, { '吳': 'user-wu' })
  m = assignMemberUser(m, '翁', 'user-wu') // 同一人改成翁 → 吳自動解除
  assert.deepEqual(m, { '翁': 'user-wu' })
  m = assignMemberUser(m, '翁', '') // 解除設定
  assert.deepEqual(m, {})
  assert.deepEqual(assignMemberUser(null, '盧', 'user-lu'), { '盧': 'user-lu' })
})

test('既有 likes 邏輯不變：全員喜歡才可加入', () => {
  let link = { id: 'x', likes: ['吳'] }
  link = toggleLike(link, '翁')
  assert.equal(likeCount(link, MEMBERS), 2)
  assert.equal(canAddToItinerary(link, MEMBERS), false)
  link = toggleLike(link, '盧')
  assert.equal(canAddToItinerary(link, MEMBERS), true)
  link = toggleLike(link, '盧')
  assert.equal(canAddToItinerary(link, MEMBERS), false)
})

test('autoMatchMember：名字相同或包含成員名字就自動綁定', () => {
  assert.equal(autoMatchMember('吳', MEMBERS, {}), '吳')
  assert.equal(autoMatchMember('吳小明', MEMBERS, {}), '吳')
  assert.equal(autoMatchMember('小翁翁', MEMBERS, {}), '翁')
  assert.equal(autoMatchMember('盧', MEMBERS, { '吳': 'u1' }), '盧')
})

test('autoMatchMember：拼音不猜、已綁定不搶、對不上回 null', () => {
  assert.equal(autoMatchMember('yonghan wu', MEMBERS, {}), null)
  assert.equal(autoMatchMember('吳小明', MEMBERS, { '吳': 'someone-else' }), null)
  assert.equal(autoMatchMember('', MEMBERS, {}), null)
  assert.equal(autoMatchMember(null, MEMBERS, {}), null)
  assert.equal(autoMatchMember('陳小明', MEMBERS, {}), null)
})

test('claimMember：本人認領成功，已被綁或自己已綁不可搶', () => {
  assert.deepEqual(claimMember({}, '吳', 'u1'), { '吳': 'u1' })
  assert.deepEqual(claimMember(null, '翁', 'u2'), { '翁': 'u2' })
  assert.equal(claimMember({ '吳': 'u1' }, '吳', 'u2'), null) // 已被別人認領
  assert.equal(claimMember({ '吳': 'u1' }, '翁', 'u1'), null) // 自己已綁其他身分
  assert.equal(claimMember({ '吳': 'u1' }, '吳', 'u1'), null) // 不可重複綁
  assert.equal(claimMember({}, '', 'u1'), null)
  assert.equal(claimMember({}, '吳', ''), null)
})

test('isGuideLink：攻略/交通分類與明確關鍵字判定為攻略', () => {
  assert.equal(isGuideLink({ category: '攻略', title: '隨便' }), true)
  assert.equal(isGuideLink({ category: '交通', title: 'Klook 東京地鐵券攻略' }), true)
  assert.equal(isGuideLink({ category: '體驗', title: '日本編髮預約教學（Hotpepper Beauty）' }), true)
  assert.equal(isGuideLink({ category: '景點', title: '東京多景點自拍拍攝法' }), true)
  assert.equal(isGuideLink({ category: '景點', title: 'THE TOKYO TOILET 17 座設計公廁地圖' }), true)
  assert.equal(isGuideLink({ category: '景點', title: '東京旅遊蒙太奇（澀谷・淺草寺・晴空塔）' }), true)
  assert.equal(isGuideLink({ category: '購物', title: '池袋太陽城購物指南' }), true)
  assert.equal(isGuideLink({ category: '其他', title: '地鐵券', note: '實體票 vs 電子 QR 票、兌換站' }), true)
})

test('isGuideLink：一般餐廳/景點不誤判，備註隨口提到地圖不算', () => {
  assert.equal(isGuideLink({ category: '餐廳', title: '牛舌的檸檬 厚切牛舌定食', note: '東京分店很多' }), false)
  assert.equal(isGuideLink({ category: '景點', title: '淺草寺', note: '看地圖走過去約 5 分鐘' }), false)
  assert.equal(isGuideLink({ category: '甜點', title: '西洋菓子 しろたえ 起司蛋糕（赤坂）' }), false)
  assert.equal(isGuideLink(null), false)
  assert.equal(isGuideLink({}), false)
})

test('moveGuidesToNotes：攻略移到備忘、收集箱移除、其他情報不動', () => {
  const trip = {
    links: [
      { id: 'a', title: '地鐵券攻略', url: 'https://x/a', category: '交通', note: '兌換站', by: '翁', image: 'https://img/a.jpg' },
      { id: 'b', title: '牛舌的檸檬', url: 'https://x/b', category: '餐廳' },
      { id: 'c', title: '編髮預約教學', url: 'https://x/c', category: '體驗', by: '盧' }
    ],
    notes: [{ id: 'n1', text: '記得帶護照', created: '2026-12-30T00:00:00.000Z' }]
  }
  const next = moveGuidesToNotes(trip, null, '2026-12-30T01:00:00.000Z')
  assert.deepEqual(next.links.map(x => x.id), ['b'])
  assert.equal(next.notes.length, 3)
  assert.equal(next.notes[0].category, '攻略')
  assert.equal(next.notes[0].title, '地鐵券攻略')
  assert.equal(next.notes[0].image, 'https://img/a.jpg')
  assert.equal(next.notes[0].by, '翁')
  assert.equal(next.notes[2].text, '記得帶護照')
  assert.equal(isGuideNote(next.notes[0]), true)
  assert.equal(isGuideNote(next.notes[2]), false)
  // 原 trip 不被改動
  assert.equal(trip.links.length, 3)
})

test('moveGuidesToNotes：指定單張移動、已在備忘不重複新增', () => {
  const trip = {
    links: [{ id: 'a', title: '地鐵券攻略', url: 'https://x/a', category: '交通' }],
    notes: [guideNoteFromLink({ id: 'a', title: '地鐵券攻略', url: 'https://x/a' })]
  }
  const next = moveGuidesToNotes(trip, ['a'])
  assert.equal(next.links.length, 0)
  assert.equal(next.notes.length, 1)
  // 沒有可移的回傳原 trip
  const empty = { links: [{ id: 'b', title: '餐廳', category: '餐廳' }], notes: [] }
  assert.equal(moveGuidesToNotes(empty), empty)
})
