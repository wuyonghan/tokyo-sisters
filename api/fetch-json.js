// 匯入整理結果：伺服器代抓 JSON 網址（避開瀏覽器 CORS）
// POST /api/fetch-json { "url": "https://.../import.json" } -> { ok:true, text }
// 只抓 https、限大小、回傳前確認是 JSON 物件文字。
const MAX_BYTES = 512 * 1024
const TIMEOUT_MS = 10000

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ ok: false, error: 'method_not_allowed' })
  }
  let body = req.body
  if (typeof body === 'string') {
    try { body = JSON.parse(body) } catch { body = null }
  }
  let url
  try { url = new URL(String(body?.url || '')) } catch { return res.status(400).json({ ok: false, error: 'invalid_url' }) }
  if (url.protocol !== 'https:') return res.status(400).json({ ok: false, error: 'https_only' })
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Pengqu/1.0)' },
      redirect: 'follow',
    })
    if (!r.ok) return res.status(502).json({ ok: false, error: 'fetch_failed' })
    const text = await r.text()
    if (text.length > MAX_BYTES) return res.status(413).json({ ok: false, error: 'too_large' })
    JSON.parse(text)
    return res.status(200).json({ ok: true, text })
  } catch {
    return res.status(502).json({ ok: false, error: 'fetch_failed' })
  }
}
