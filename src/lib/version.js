// 自動更新版本比對（純函式）：以主 bundle 檔名（含 hash）當版本號

// 從 index.html 內容抓主 bundle 路徑，如 /assets/index-AbC123.js
export function extractBundleSrc(html) {
  const m = String(html || '').match(/(?:src|href)=["']([^"']*\/assets\/index-[^"']+\.js)["']/)
  return m ? m[1] : null
}

// 目前載入的 bundle 與最新 index.html 的不同 → 有新版
export function isNewVersion(currentSrc, latestHtml) {
  const latest = extractBundleSrc(latestHtml)
  if (!currentSrc || !latest) return false
  return latest !== currentSrc
}

// 決定動作：none（已最新）| reload（直接更新）| prompt（忙碌中或已試過，跳提示讓使用者點）
// triedVersion = sessionStorage 記的「已自動更新過的版本」，防無限重整
export function updateAction(currentSrc, latestHtml, { busy = false, triedVersion = null } = {}) {
  const latest = extractBundleSrc(latestHtml)
  if (!currentSrc || !latest || latest === currentSrc) return 'none'
  if (busy || triedVersion === latest) return 'prompt'
  return 'reload'
}
