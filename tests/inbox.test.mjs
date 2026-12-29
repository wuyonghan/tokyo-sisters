// node --test tests/inbox.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeMemberUsers, canLike, memberForUser, assignMemberUser, autoMatchMember, claimMember,
  toggleLike, likeCount, canAddToItinerary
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
