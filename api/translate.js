// 「給店員看」翻譯 — Vercel Serverless Function
// POST /api/translate  { "text": "澀谷蛋包飯" }              -> 日文（預設，向後相容）
// POST /api/translate  { "text": "明洞烤肉", "target": "ko" } -> 韓文
// 透過 Google Translate 公開端點翻譯繁中 -> 目標語言；失敗時誠實回 ok:false，
// 前端會退回顯示原文。只翻譯短文字（地點名稱/地址），不做批次濫用。
const MAX_TEXT_LENGTH = 300
const TIMEOUT_MS = 8000

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ ok: false, error: 'method_not_allowed' })
  }
  let body = req.body
  if (typeof body === 'string') {
    try { body = JSON.parse(body) } catch { body = null }
  }
  const text = typeof body?.text === 'string' ? body.text.trim() : ''
  const TARGETS = ['ja', 'ko', 'th', 'en', 'vi', 'fr', 'it', 'es', 'zh-CN', 'ms', 'id', 'tl']
  const target = TARGETS.includes(body?.target) ? body.target : 'ja'
  if (!text || text.length > MAX_TEXT_LENGTH) {
    return res.status(400).json({ ok: false, error: 'invalid_text' })
  }
  const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-TW&tl=' + target + '&dt=t&q='
    + encodeURIComponent(text)
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Pengqu/1.0)' },
    })
    if (!r.ok) return res.status(502).json({ ok: false, error: 'translate_failed' })
    const j = await r.json()
    // 格式：[[["譯文","原文",...],...],...]
    const translated = Array.isArray(j?.[0])
      ? j[0].map(seg => (Array.isArray(seg) ? seg[0] || '' : '')).join('').trim()
      : ''
    if (!translated) return res.status(502).json({ ok: false, error: 'translate_failed' })
    return res.status(200).json({ ok: true, translated })
  } catch {
    return res.status(502).json({ ok: false, error: 'translate_failed' })
  }
}
