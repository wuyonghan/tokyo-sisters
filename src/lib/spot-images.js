// 情報收集箱「景點圖片」自動補圖（純函式 + 抓取流程）
// 來源順序：情報連結的 og:image → Wikimedia Commons → 日/英文 Wikipedia 主圖。
// 只存圖片網址與來源標示，不下載圖片本身；抓不到就留漸層佔位，使用者可手動換圖。

// 清理標題：去掉括號備註、價格、常見後綴，留下可搜尋的景點名
export function cleanSpotTitle(title = '') {
  let text = String(title || '')
  text = text.replace(/[（(【\[][^）)】\]]*[）)】\]]/g, ' ')
  text = text.replace(/[¥￥][\d,]+/g, ' ')
  text = text.replace(/\b\d+\s*選\b/g, ' ')
  text = text.replace(/(攻略|教學|指南|懶人包|推薦|必買|必吃|Vlog|vlog)\s*$/g, ' ')
  return text.replace(/\s+/g, ' ').trim()
}

// 從標題抽出日文片段（假名/漢字連續段），小店常以日文店名才搜得到
export function japanesePart(title = '') {
  const matches = String(title || '').match(/[぀-ヿ一-鿿々ー・]{3,}/g) || []
  const withKana = matches.filter(m => /[぀-ヿ]/.test(m))
  return (withKana[0] || '').replace(/・+$/g, '')
}

// 產生搜尋關鍵字（由精確到寬鬆，去重、最多 3 個）
export function searchQueriesFor(link) {
  const cleaned = cleanSpotTitle(link?.title || '')
  const area = String(link?.area || '').split(/[・／/]/)[0].trim()
  const jp = japanesePart(link?.title || '')
  const queries = []
  if (cleaned) queries.push(cleaned)
  if (jp && jp !== cleaned) queries.push(jp)
  if (cleaned && area && !cleaned.includes(area)) queries.push(`${area} ${cleaned}`)
  return [...new Set(queries)].slice(0, 3)
}

const BAD_IMAGE_WORDS = /(map|logo|diagram|chart|icon|flag|seal|emblem|coat[_ ]of[_ ]arms|location|banner|symbol|plan|floor|route|signage|pictogram|qr[_ ]?code)/i

// 檔名/標題是否像一張可用的景點照片（避開地圖、logo、圖表等）
export function isUsableImageTitle(title = '') {
  const name = String(title || '').replace(/^File:/i, '')
  if (!/\.(jpe?g|png|webp)$/i.test(name)) return false
  if (BAD_IMAGE_WORDS.test(name)) return false
  return true
}

// 從 Commons API 回應挑第一張合適圖片（依搜尋排序 index）
export function pickCommonsImage(data) {
  const pages = Object.values(data?.query?.pages || {})
  const sorted = pages.sort((a, b) => (a.index ?? 999) - (b.index ?? 999))
  for (const page of sorted) {
    if (!isUsableImageTitle(page.title)) continue
    const info = page.imageinfo?.[0]
    const url = info?.thumburl || info?.url
    if (url) return { image: url, imageSource: 'Wikimedia Commons' }
  }
  return null
}

// 從 Wikipedia pageimages 回應挑第一張主圖
export function pickWikipediaImage(data, lang = 'ja') {
  const pages = Object.values(data?.query?.pages || {})
  const sorted = pages.sort((a, b) => (a.index ?? 999) - (b.index ?? 999))
  for (const page of sorted) {
    const url = page.thumbnail?.source
    if (url && !BAD_IMAGE_WORDS.test(url)) {
      return { image: url, imageSource: lang === 'ja' ? 'Wikipedia（日文）' : 'Wikipedia' }
    }
  }
  return null
}

export function needsSpotImage(link) {
  return Boolean(link) && !link.image && !link.imageTried
}

// 把補圖結果套到情報上；result 為 null = 抓不到，記 imageTried 避免重抓
export function applyImageResult(link, result) {
  if (result?.image) {
    return { ...link, image: result.image, imageSource: result.imageSource || '', imageTried: true }
  }
  return { ...link, imageTried: true }
}

async function fetchJson(url, options) {
  const r = await fetch(url, options)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

async function imageFromLinkPreview(link) {
  if (!/^https?:\/\//i.test(link?.url || '')) return null
  const data = await fetchJson('/api/link-preview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: link.url })
  }).catch(() => null)
  if (data?.ok && data.image) {
    let source = data.siteName || ''
    if (!source) { try { source = new URL(link.url).hostname.replace(/^www\./, '') } catch { source = '連結網站' } }
    return { image: data.image, imageSource: source }
  }
  return null
}

async function imageFromCommons(query) {
  const params = new URLSearchParams({
    action: 'query', generator: 'search', gsrsearch: query, gsrnamespace: '6',
    gsrlimit: '10', prop: 'imageinfo', iiprop: 'url', iiurlwidth: '800',
    format: 'json', origin: '*'
  })
  const data = await fetchJson(`https://commons.wikimedia.org/w/api.php?${params}`).catch(() => null)
  return data ? pickCommonsImage(data) : null
}

async function imageFromWikipedia(query, lang) {
  const params = new URLSearchParams({
    action: 'query', generator: 'search', gsrsearch: query, gsrlimit: '5',
    prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '800',
    format: 'json', origin: '*'
  })
  const data = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?${params}`).catch(() => null)
  return data ? pickWikipediaImage(data, lang) : null
}

// 依序嘗試三種來源；全部失敗回傳 null（不丟錯）
export async function findSpotImage(link) {
  try {
    const fromLink = await imageFromLinkPreview(link)
    if (fromLink) return fromLink
    const queries = searchQueriesFor(link)
    for (const query of queries) {
      const fromCommons = await imageFromCommons(query)
      if (fromCommons) return fromCommons
    }
    for (const lang of ['ja', 'en']) {
      for (const query of queries) {
        const fromWiki = await imageFromWikipedia(query, lang)
        if (fromWiki) return fromWiki
      }
    }
  } catch { /* 靜默失敗，留佔位圖 */ }
  return null
}
