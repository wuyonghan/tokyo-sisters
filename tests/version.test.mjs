import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractBundleSrc, isNewVersion, updateAction } from '../src/lib/version.js'

const html = v => `<script type="module" crossorigin src="/assets/index-${v}.js"></script>`

test('版本比對：抓主 bundle、判斷新版', () => {
  assert.equal(extractBundleSrc(html('AbC123')), '/assets/index-AbC123.js')
  assert.equal(extractBundleSrc('<html>沒有 bundle</html>'), null)
  assert.equal(isNewVersion('/assets/index-Old.js', html('New')), true)
  assert.equal(isNewVersion('/assets/index-Same.js', html('Same')), false)
  assert.equal(isNewVersion(null, html('New')), false)
  assert.equal(isNewVersion('/assets/index-Old.js', ''), false)
})

test('更新動作：直接 reload／忙碌跳提示／已試過防無限重整', () => {
  assert.equal(updateAction('/assets/index-Old.js', html('New')), 'reload')
  assert.equal(updateAction('/assets/index-Old.js', html('New'), { busy: true }), 'prompt')
  assert.equal(updateAction('/assets/index-Old.js', html('New'), { triedVersion: '/assets/index-New.js' }), 'prompt')
  assert.equal(updateAction('/assets/index-New.js', html('New')), 'none')
  assert.equal(updateAction('/assets/index-Old.js', '<html></html>'), 'none')
})
