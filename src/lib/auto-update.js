// 自動更新：進站時與切回前景（visibilitychange，含加主畫面 PWA）檢查新版
// 有新版且使用者沒在輸入/沒開彈窗 → 自動 reload 一次；忙碌中改跳「點我更新」提示
import { extractBundleSrc, updateAction } from './version.js'

const TRIED_KEY = 'pengqu-updated-to'
let lastCheck = 0
let promptedFor = null

function currentBundleSrc() {
  const script = document.querySelector('script[src*="/assets/index-"]')
  if (script) return new URL(script.src).pathname
  const entry = performance.getEntriesByType?.('resource')
    .find(r => /\/assets\/index-[^/]+\.js/.test(r.name))
  return entry ? new URL(entry.name).pathname : null
}

function isBusy() {
  const el = document.activeElement
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return true
  return Boolean(document.querySelector('.modal, .bigtext-overlay, [role="dialog"]'))
}

function showUpdatePrompt(latest) {
  if (promptedFor === latest || document.getElementById('pengqu-update-prompt')) return
  promptedFor = latest
  const btn = document.createElement('button')
  btn.id = 'pengqu-update-prompt'
  btn.type = 'button'
  btn.textContent = '有新版本，點我更新 ♡'
  btn.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:9999;' +
    'background:#f0808c;color:#fff;border:0;border-radius:999px;padding:12px 22px;font-size:14px;' +
    'font-weight:700;box-shadow:0 8px 24px rgba(221,107,120,.35);cursor:pointer;min-height:44px'
  btn.onclick = () => {
    try { sessionStorage.setItem(TRIED_KEY, latest) } catch { /* ignore */ }
    location.reload()
  }
  document.body.appendChild(btn)
}

async function checkForUpdate() {
  const now = Date.now()
  if (now - lastCheck < 60_000) return
  lastCheck = now
  const current = currentBundleSrc()
  if (!current) return // 本機 dev 模式沒有 hash bundle，不檢查
  let html
  try {
    const res = await fetch(`/index.html?ts=${now}`, { cache: 'no-store' })
    if (!res.ok) return
    html = await res.text()
  } catch { return } // 離線就下次再說
  let tried = null
  try { tried = sessionStorage.getItem(TRIED_KEY) } catch { /* ignore */ }
  const action = updateAction(current, html, { busy: isBusy(), triedVersion: tried })
  if (action === 'reload') {
    try { sessionStorage.setItem(TRIED_KEY, extractBundleSrc(html)) } catch { /* ignore */ }
    location.reload()
  } else if (action === 'prompt') {
    showUpdatePrompt(extractBundleSrc(html))
  }
}

export function startAutoUpdate() {
  checkForUpdate()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate()
  })
}
