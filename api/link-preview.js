// 情報收集箱「貼上連結自動抓取」— Vercel Serverless Function
// POST /api/link-preview  { "url": "https://..." }
// 只讀公開網頁的 Open Graph / Twitter Card / <title> / meta description，
// 不帶 cookie、不帶授權、不執行 JS，也不嘗試繞過登入或平台的存取限制。
// Instagram / Threads 若回登入牆或封鎖爬蟲，這裡就誠實回 ok:false，
// 前端會保留手動填寫。
//
// SSRF 防護（個人網站程度）：
// - 只允許 http/https，且只能用標準 port（80/443）、不允許 URL 內含帳密
// - 拒絕 localhost、單一標籤主機名、.local/.internal、雲端 metadata 主機名
// - IP 字面值與 DNS 解析結果（lookup all）逐一檢查私網/保留範圍，
//   任一筆落在私網就整體拒絕
// - redirect 手動跟隨（最多 5 跳），每一跳重新做完整驗證
// - 總逾時、回應大小上限、content-type 只接受 HTML
// 已知殘餘風險：DNS 檢查與實際連線是兩次解析，理論上存在 DNS rebinding
// 的時間差（TOCTOU）；要完全消除需把連線釘在已驗證的 IP 上並自行處理
// TLS SNI/Host，對個人旅行網站屬過度工程，故在此誠實註明（見 README）。
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

const MAX_REDIRECTS = 5
const TIMEOUT_MS = 9000
const MAX_BYTES = 1024 * 1024 // 1 MB，只需要 <head> 裡的 metadata
const MAX_URL_LENGTH = 2048

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
  'instance-data-compute'
])
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.intranet', '.home', '.corp', '.lan']

export class PreviewError extends Error {
  constructor(reason, message, status = 400) {
    super(message)
    this.reason = reason
    this.status = status
  }
}

// ---------- IP 私網 / 保留範圍檢查 ----------

function ipv4ToInt(ip) {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  let n = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const v = Number(part)
    if (v > 255) return null
    n = n * 256 + v
  }
  return n >>> 0
}

// [network, prefixLength]
const IPV4_BLOCKED = [
  ['0.0.0.0', 8],        // "this host on this network"
  ['10.0.0.0', 8],       // private
  ['100.64.0.0', 10],    // CGNAT shared address space
  ['127.0.0.0', 8],      // loopback
  ['169.254.0.0', 16],   // link-local（雲端 metadata 169.254.169.254 在此）
  ['172.16.0.0', 12],    // private
  ['192.0.0.0', 24],     // IETF protocol assignments
  ['192.0.2.0', 24],     // TEST-NET-1
  ['192.88.99.0', 24],   // 6to4 relay（已棄用）
  ['192.168.0.0', 16],   // private
  ['198.18.0.0', 15],    // benchmarking
  ['198.51.100.0', 24],  // TEST-NET-2
  ['203.0.113.0', 24],   // TEST-NET-3
  ['224.0.0.0', 4],      // multicast
  ['240.0.0.0', 4]       // reserved（含 255.255.255.255）
].map(([net, bits]) => [ipv4ToInt(net), bits])

export function isBlockedIpv4(ip) {
  const n = ipv4ToInt(ip)
  if (n === null) return true // 解析不了就當不安全
  return IPV4_BLOCKED.some(([net, bits]) => {
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
    return (n & mask) === (net & mask)
  })
}

// 把 IPv6 展開成 8 組 16-bit 數字；解析失敗回 null
function parseIpv6(ip) {
  let addr = String(ip).toLowerCase().split('%')[0] // 去掉 zone id
  // IPv4-mapped / compatible 尾巴：::ffff:1.2.3.4
  const v4Tail = addr.match(/(\d+\.\d+\.\d+\.\d+)$/)
  if (v4Tail) {
    const v4 = ipv4ToInt(v4Tail[1])
    if (v4 === null) return null
    const hi = ((v4 >>> 16) & 0xffff).toString(16)
    const lo = (v4 & 0xffff).toString(16)
    addr = addr.slice(0, addr.length - v4Tail[1].length) + hi + ':' + lo
  }
  const halves = addr.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  let groups
  if (halves.length === 2) {
    const missing = 8 - head.length - tail.length
    if (missing < 1) return null
    groups = [...head, ...Array(missing).fill('0'), ...tail]
  } else {
    groups = head
  }
  if (groups.length !== 8) return null
  const nums = groups.map(g => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN))
  return nums.some(Number.isNaN) ? null : nums
}

export function isBlockedIpv6(ip) {
  const g = parseIpv6(ip)
  if (!g) return true
  const [a, b, c, d, e, f, h, i] = g
  if (g.every(v => v === 0)) return true                    // :: unspecified
  if (g.slice(0, 7).every(v => v === 0) && i === 1) return true // ::1 loopback
  // IPv4-mapped ::ffff:x.x.x.x 與 IPv4-compatible ::x.x.x.x → 用 IPv4 規則判斷
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && (f === 0xffff || f === 0)) {
    return isBlockedIpv4(`${h >> 8}.${h & 0xff}.${i >> 8}.${i & 0xff}`)
  }
  if ((a & 0xfe00) === 0xfc00) return true                  // fc00::/7 unique local
  if ((a & 0xffc0) === 0xfe80) return true                  // fe80::/10 link-local
  if ((a & 0xff00) === 0xff00) return true                  // ff00::/8 multicast
  if (a === 0x0100 && b === 0 && c === 0 && d === 0) return true // 100::/64 discard-only
  if (a === 0x2001 && b === 0x0db8) return true             // 2001:db8::/32 documentation
  if (a === 0x2001 && b === 0x0002 && c === 0) return true  // 2001:2::/48 benchmarking
  if (a === 0x2001 && (b & 0xfff0) === 0x0020) return true  // 2001:20::/28 ORCHIDv2
  if (a === 0x2001 && b === 0x0000) return true             // 2001::/32 Teredo（內嵌 IPv4）
  if (a === 0x2002) return true                             // 2002::/16 6to4（內嵌 IPv4）
  if (a === 0x0064 && b === 0xff9b) return true             // 64:ff9b::/96、64:ff9b:1::/48 NAT64（內嵌 IPv4）
  if (a === 0x5f00) return true                             // 5f00::/16 SRv6 SIDs
  return false
}

export function isBlockedIp(ip) {
  const version = isIP(ip)
  if (version === 4) return isBlockedIpv4(ip)
  if (version === 6) return isBlockedIpv6(ip)
  return true
}

// ---------- URL 驗證 ----------

export function parseAndCheckUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new PreviewError('invalid-url', '請先貼上連結再自動抓取。')
  }
  if (rawUrl.length > MAX_URL_LENGTH) {
    throw new PreviewError('invalid-url', '連結太長了，請確認貼上的是完整網址。')
  }
  let url
  try {
    url = new URL(rawUrl.trim())
  } catch {
    throw new PreviewError('invalid-url', '這看起來不是完整的網址，請貼上 https:// 開頭的連結。')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new PreviewError('blocked-scheme', '只能抓取 http / https 的公開網頁連結。')
  }
  if (url.username || url.password) {
    throw new PreviewError('blocked-url', '連結裡不能包含帳號密碼。')
  }
  const defaultPort = url.protocol === 'https:' ? '443' : '80'
  if (url.port && url.port !== defaultPort) {
    throw new PreviewError('blocked-port', '為了安全，只能抓取標準 port（80/443）的網頁。')
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (!host) throw new PreviewError('invalid-url', '連結缺少主機名稱。')
  if (BLOCKED_HOSTNAMES.has(host) || BLOCKED_SUFFIXES.some(s => host.endsWith(s))) {
    throw new PreviewError('blocked-host', '這個主機位址不允許抓取。', 403)
  }
  const ipVersion = isIP(host.replace(/^\[|\]$/g, ''))
  if (ipVersion) {
    if (isBlockedIp(host.replace(/^\[|\]$/g, ''))) {
      throw new PreviewError('blocked-host', '這個 IP 位址不允許抓取（私網或保留範圍）。', 403)
    }
  } else if (!host.includes('.')) {
    // 單一標籤主機名（例如 intranet、metadata）只會是內網名稱
    throw new PreviewError('blocked-host', '這個主機位址不允許抓取。', 403)
  }
  url.hash = ''
  return url
}

async function assertHostResolvesPublic(url, lookupImpl) {
  const host = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '')
  if (isIP(host)) return // 字面 IP 已在 parseAndCheckUrl 檢查
  let records
  try {
    records = await lookupImpl(host, { all: true, verbatim: true })
  } catch {
    throw new PreviewError('dns-failed', '找不到這個網站（DNS 解析失敗），請確認連結是否正確。', 422)
  }
  if (!Array.isArray(records) || records.length === 0) {
    throw new PreviewError('dns-failed', '找不到這個網站（DNS 解析失敗），請確認連結是否正確。', 422)
  }
  // 任一筆解析到私網/保留範圍就拒絕，避免用多筆紀錄混淆
  if (records.some(r => isBlockedIp(r.address))) {
    throw new PreviewError('blocked-host', '這個主機位址不允許抓取（解析到私網或保留範圍）。', 403)
  }
}

// ---------- Metadata 解析 ----------

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’',
  ldquo: '“', rdquo: '”', copy: '©', reg: '®', trade: '™'
}

export function decodeEntities(text) {
  return String(text || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m)
}

function safeCodePoint(n) {
  try {
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
  } catch {
    return ''
  }
}

const clean = (text, max) => decodeEntities(text).replace(/\s+/g, ' ').trim().slice(0, max)

// 解析 <meta> 標籤的屬性（順序任意、單雙引號皆可）
function parseMetaTags(html) {
  const meta = {}
  const tagRe = /<meta\b[^>]*>/gi
  let match
  while ((match = tagRe.exec(html)) !== null) {
    const tag = match[0]
    const attrs = {}
    const attrRe = /([a-zA-Z][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+))/g
    let attr
    while ((attr = attrRe.exec(tag)) !== null) {
      attrs[attr[1].toLowerCase()] = attr[2] ?? attr[3] ?? attr[4] ?? ''
    }
    const key = (attrs.property || attrs.name || '').toLowerCase()
    if (key && attrs.content !== undefined && !(key in meta)) meta[key] = attrs.content
  }
  return meta
}

// og:image 只接受 http/https 且非私網字面值/localhost，避免把內網位址
// 存進資料庫讓成員的瀏覽器去載入。
function safeImageUrl(raw, baseUrl) {
  if (!raw) return ''
  try {
    const url = new URL(decodeEntities(raw).trim(), baseUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
    const host = url.hostname.toLowerCase().replace(/\.$/, '')
    if (BLOCKED_HOSTNAMES.has(host) || BLOCKED_SUFFIXES.some(s => host.endsWith(s))) return ''
    const bare = host.replace(/^\[|\]$/g, '')
    if (isIP(bare) && isBlockedIp(bare)) return ''
    if (!isIP(bare) && !host.includes('.')) return ''
    return url.href
  } catch {
    return ''
  }
}

export function parseMetadata(html, finalUrl) {
  const meta = parseMetaTags(html)
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ''
  const title = clean(meta['og:title'] || meta['twitter:title'] || titleTag, 300)
  const description = clean(
    meta['og:description'] || meta['twitter:description'] || meta.description || '',
    1000
  )
  const image = safeImageUrl(
    meta['og:image:secure_url'] || meta['og:image'] || meta['twitter:image'] || meta['twitter:image:src'] || '',
    finalUrl
  )
  let siteName = clean(meta['og:site_name'] || '', 120)
  if (!siteName) {
    try { siteName = new URL(finalUrl).hostname.replace(/^www\./, '') } catch { siteName = '' }
  }
  return { title, description, image, siteName }
}

// ---------- 抓取（含 redirect 逐跳驗證）----------

async function readBodyLimited(response, deadline) {
  const reader = response.body?.getReader?.()
  if (!reader) {
    const buf = Buffer.from(await response.arrayBuffer())
    return buf.subarray(0, MAX_BYTES)
  }
  const chunks = []
  let total = 0
  try {
    for (;;) {
      if (Date.now() > deadline) throw new PreviewError('timeout', '抓取逾時，請稍後再試或手動填寫。', 504)
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      chunks.push(Buffer.from(value))
      const buf = Buffer.concat(chunks)
      // metadata 都在 <head>，讀到 </head> 就不用再下載整個頁面
      if (buf.includes('</head>') || buf.includes('</HEAD>')) return buf
      if (total >= MAX_BYTES) return buf.subarray(0, MAX_BYTES)
    }
  } finally {
    try { await reader.cancel() } catch { /* 已讀完或已取消 */ }
  }
  return Buffer.concat(chunks)
}

function decodeHtml(buffer, contentType) {
  const charset = /charset=([\w-]+)/i.exec(contentType || '')?.[1]
  for (const label of [charset, 'utf-8']) {
    if (!label) continue
    try {
      return new TextDecoder(label).decode(buffer)
    } catch { /* 不支援的 charset，退回 utf-8 */ }
  }
  return buffer.toString('utf8')
}

export async function fetchLinkPreview(rawUrl, { fetchImpl = fetch, lookupImpl = lookup } = {}) {
  let url = parseAndCheckUrl(rawUrl)
  const deadline = Date.now() + TIMEOUT_MS

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertHostResolvesPublic(url, lookupImpl)
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw new PreviewError('timeout', '抓取逾時，請稍後再試或手動填寫。', 504)

    let response
    try {
      response = await fetchImpl(url.href, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(remaining),
        headers: {
          // 誠實表明是連結預覽抓取；不帶 cookie / 授權、不偽裝瀏覽器或社群爬蟲
          'user-agent': 'TokyoSisters-LinkPreview/1.0 (+https://tokyo-sisters.vercel.app/)',
          accept: 'text/html,application/xhtml+xml',
          'accept-language': 'zh-TW,zh;q=0.9,ja;q=0.8,en;q=0.7'
        }
      })
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new PreviewError('timeout', '抓取逾時，請稍後再試或手動填寫。', 504)
      }
      throw new PreviewError('fetch-failed', '連不上這個網站，請確認連結或稍後再試，也可以先手動填寫。', 502)
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      try { await response.body?.cancel() } catch { /* ignore */ }
      if (!location) throw new PreviewError('fetch-failed', '這個網站的轉址不完整，無法自動抓取，請手動填寫。', 502)
      if (hop === MAX_REDIRECTS) {
        throw new PreviewError('too-many-redirects', '這個連結轉址太多次，無法自動抓取，請手動填寫。', 422)
      }
      // 每一跳都重新走完整驗證（含 DNS），不信任上一跳
      url = parseAndCheckUrl(new URL(location, url).href)
      continue
    }

    if (response.status === 401 || response.status === 403 || response.status === 429) {
      try { await response.body?.cancel() } catch { /* ignore */ }
      throw new PreviewError(
        'blocked-by-site',
        '這個網站不讓自動抓取（Instagram／Threads 常見：需要登入或擋爬蟲）。沒關係，標題和備註手動填就好，連結一樣收得進情報箱。',
        422
      )
    }
    if (!response.ok) {
      try { await response.body?.cancel() } catch { /* ignore */ }
      throw new PreviewError('fetch-failed', `這個網站回應錯誤（HTTP ${response.status}），無法自動抓取，請手動填寫。`, 502)
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase()
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      try { await response.body?.cancel() } catch { /* ignore */ }
      throw new PreviewError('unsupported-content', '這個連結不是一般網頁（可能是檔案或影片本身），無法自動抓取，請手動填寫。', 422)
    }

    const buffer = await readBodyLimited(response, deadline)
    const html = decodeHtml(buffer, contentType)
    const meta = parseMetadata(html, url.href)
    if (!meta.title && !meta.description && !meta.image) {
      throw new PreviewError(
        'no-metadata',
        '這個頁面沒有提供可抓取的標題或說明（Instagram／Threads 可能只給登入頁）。請手動填標題和備註就好。',
        422
      )
    }
    return { ok: true, ...meta, finalUrl: url.href }
  }
  throw new PreviewError('too-many-redirects', '這個連結轉址太多次，無法自動抓取，請手動填寫。', 422)
}

// ---------- Vercel handler ----------

function sendJson(res, status, payload) {
  res.setHeader?.('content-type', 'application/json; charset=utf-8')
  res.setHeader?.('cache-control', 'no-store')
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(status).json(payload)
  }
  res.statusCode = status
  res.end(JSON.stringify(payload))
}

async function readRequestUrl(req) {
  let body = req.body
  if (body === undefined && req && typeof req[Symbol.asyncIterator] === 'function') {
    const chunks = []
    let total = 0
    for await (const chunk of req) {
      total += chunk.length
      if (total > 16 * 1024) throw new PreviewError('invalid-url', '請求內容太大了。')
      chunks.push(chunk)
    }
    body = Buffer.concat(chunks).toString('utf8')
  }
  if (typeof body === 'string') {
    try { body = JSON.parse(body) } catch { body = {} }
  }
  return body?.url
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, reason: 'method-not-allowed', message: '請用 POST 呼叫這個功能。' })
  }
  // 若瀏覽器有帶 Origin，必須與本站同源（擋跨站濫用；非瀏覽器請求仍受 SSRF 防護約束）
  const origin = req.headers?.origin
  const host = req.headers?.host
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) {
        return sendJson(res, 403, { ok: false, reason: 'cross-origin', message: '不接受跨站請求。' })
      }
    } catch {
      return sendJson(res, 403, { ok: false, reason: 'cross-origin', message: '不接受跨站請求。' })
    }
  }
  try {
    const url = await readRequestUrl(req)
    const result = await fetchLinkPreview(url)
    return sendJson(res, 200, result)
  } catch (err) {
    if (err instanceof PreviewError) {
      return sendJson(res, err.status, { ok: false, reason: err.reason, message: err.message })
    }
    return sendJson(res, 500, { ok: false, reason: 'internal-error', message: '自動抓取暫時失敗，請手動填寫就好。' })
  }
}
