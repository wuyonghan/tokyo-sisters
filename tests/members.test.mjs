// node --test tests/members.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  displayName, normalizeMemberIds, effectiveMemberIds, approveMember, removeMember,
  likedByIds, legacyLikeNames, toggleLikedBy, likeProgress, canAddByMembers,
  resolvePersonKey, expensePeople
} from '../src/lib/members.js'

test('displayName：暱稱優先，其次名字', () => {
  assert.equal(displayName({ name: '吳小涵', nickname: '涵涵' }), '涵涵')
  assert.equal(displayName({ name: '吳小涵', nickname: '' }), '吳小涵')
  assert.equal(displayName({ name: '', nickname: '  ' }), '未命名')
  assert.equal(displayName(null), '未命名')
})

test('核准加入與移除成員', () => {
  let ids = approveMember([], 'admin')
  ids = approveMember(ids, 'friend-1')
  ids = approveMember(ids, 'friend-1') // 重複同意不重複加入
  assert.deepEqual(ids, ['admin', 'friend-1'])
  assert.deepEqual(approveMember(ids, ''), ['admin', 'friend-1'])
  assert.deepEqual(removeMember(ids, 'friend-1'), ['admin'])
  assert.deepEqual(normalizeMemberIds(['a', 'a', '', 3, 'b']), ['a', 'b'])
  assert.deepEqual(normalizeMemberIds(undefined), [])
})

test('effectiveMemberIds：memberIds ∪ access ∪ 管理員（舊資料相容）', () => {
  const trip = { id: 't1', memberIds: ['admin'] }
  const access = { 'friend-1': ['t1'], 'friend-2': ['other'] }
  const profiles = { admin: { isAdmin: true }, 'friend-1': {}, 'friend-2': {} }
  assert.deepEqual(effectiveMemberIds(trip, access, profiles), ['admin', 'friend-1'])
  // 舊行程完全沒有 memberIds：管理員自動算成員
  assert.deepEqual(effectiveMemberIds({ id: 't1' }, {}, profiles), ['admin'])
  assert.deepEqual(effectiveMemberIds({ id: 't1' }, {}, {}), [])
})

test('愛心：新制 likedBy 存 userId，按了切換自己', () => {
  let link = { id: 'x' }
  link = toggleLikedBy(link, 'admin')
  assert.deepEqual(link.likedBy, ['admin'])
  link = toggleLikedBy(link, 'friend-1')
  assert.deepEqual(link.likedBy, ['admin', 'friend-1'])
  link = toggleLikedBy(link, 'admin') // 再按一次取消
  assert.deepEqual(link.likedBy, ['friend-1'])
  assert.equal(toggleLikedBy(link, ''), link) // 沒登入不能按
})

test('愛心：舊 likes 名字經 memberUsers 轉成 userId，對不到的不計入', () => {
  const memberUsers = { '吳': 'admin' }
  const link = { id: 'x', likes: ['吳', '翁'] }
  assert.deepEqual(likedByIds(link, memberUsers), ['admin'])
  assert.deepEqual(legacyLikeNames(link, memberUsers), ['翁'])
  // 全員判斷只看正式成員：目前只有管理員一位 → 1/1
  assert.deepEqual(likeProgress(link, ['admin'], memberUsers),
    { count: 1, total: 1, likedIds: ['admin'], allLiked: true })
  // 朋友加入後分母變 2，舊的「翁」紀錄不算她按過
  assert.equal(canAddByMembers(link, ['admin', 'friend-1'], memberUsers), false)
  // 管理員取消喜歡時，舊名字紀錄一併清掉不重複計算
  const toggled = toggleLikedBy(link, 'admin', memberUsers)
  assert.deepEqual(toggled.likedBy, [])
  assert.deepEqual(toggled.likes, ['翁'])
})

test('全員喜歡判斷：成員為空不算通過', () => {
  assert.equal(canAddByMembers({ likedBy: ['a'] }, []), false)
  assert.equal(canAddByMembers({ likedBy: ['a', 'b'] }, ['a', 'b']), true)
  assert.equal(canAddByMembers({ likedBy: ['a'] }, ['a', 'b']), false)
})

test('記帳相容：舊名字與新 userId 併成同一人', () => {
  const memberUsers = { '吳': 'admin' }
  assert.equal(resolvePersonKey('吳', memberUsers), 'admin')
  assert.equal(resolvePersonKey('翁', memberUsers), '翁')
  assert.equal(resolvePersonKey('friend-1', memberUsers), 'friend-1')
  const expenses = [
    { payer: '吳', split: ['吳', '翁', '盧'] },
    { payer: 'friend-1', split: ['admin', 'friend-1'] }
  ]
  const profiles = {
    admin: { name: '吳小涵', nickname: '涵涵' },
    'friend-1': { name: '翁小玲', nickname: '' }
  }
  const people = expensePeople(expenses, ['admin', 'friend-1'], profiles, memberUsers)
  assert.deepEqual(people.map(p => [p.key, p.label]), [
    ['admin', '涵涵'], ['friend-1', '翁小玲'], ['翁', '翁'], ['盧', '盧']
  ])
})
