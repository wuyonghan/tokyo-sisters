// node --test tests/workspace-sync.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diffTrips, diffAccess, ownProfileChanged, diffWorkspace, isEmptyDiff } from '../src/lib/workspace-sync.js'

test('diffTrips: added / changed / removed', () => {
  const prev = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }]
  const next = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B2' }, { id: 'd', title: 'D' }]
  const diff = diffTrips(prev, next)
  assert.deepEqual(diff.added.map(t => t.id), ['d'])
  assert.deepEqual(diff.changed.map(t => t.id), ['b'])
  assert.deepEqual(diff.removedIds, ['c'])
})

test('diffTrips: identical content is not changed', () => {
  const trips = [{ id: 'a', links: [{ id: 'l1', likes: ['吳'] }] }]
  const diff = diffTrips(trips, JSON.parse(JSON.stringify(trips)))
  assert.equal(isEmptyDiff({ trips: diff, access: { added: [], removed: [] }, profile: null }), true)
})

test('diffAccess: grant and revoke', () => {
  const prev = { u1: ['tokyo'], u2: ['tokyo', 'kyoto'] }
  const next = { u1: ['tokyo', 'kyoto'], u2: ['tokyo'] }
  const diff = diffAccess(prev, next)
  assert.deepEqual(diff.added, [{ trip_id: 'kyoto', user_id: 'u1' }])
  assert.deepEqual(diff.removed, [{ trip_id: 'kyoto', user_id: 'u2' }])
})

test('ownProfileChanged: only name/avatar, only self', () => {
  const prev = { me: { name: '小涵', avatar: '🐰', email: 'a@b.c', isAdmin: true } }
  assert.equal(ownProfileChanged(prev, { me: { name: '小涵', avatar: '🐰' } }, 'me'), null)
  assert.deepEqual(
    ownProfileChanged(prev, { me: { name: '涵涵', nickname: '', avatar: '🐻' } }, 'me'),
    { name: '涵涵', nickname: '', avatar: '🐻' }
  )
  assert.equal(ownProfileChanged(prev, { other: { name: 'x', avatar: '' } }, 'me'), null)
})

test('diffWorkspace: non-admin access changes are ignored', () => {
  const prev = { trips: [], profiles: {}, access: {} }
  const next = { trips: [], profiles: {}, access: { u1: ['tokyo'] } }
  const asMember = diffWorkspace(prev, next, { userId: 'u1', isAdmin: false })
  assert.deepEqual(asMember.access, { added: [], removed: [] })
  const asAdmin = diffWorkspace(prev, next, { userId: 'admin', isAdmin: true })
  assert.deepEqual(asAdmin.access.added, [{ trip_id: 'tokyo', user_id: 'u1' }])
})
