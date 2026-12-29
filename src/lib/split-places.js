// 合輯情報拆分（純函式，方便測試）
// 一支影片介紹多間店時，地址欄常寫成「店名：地址／店名：地址」。
// 解析出每間店，讓使用者預覽編輯後拆成多張卡片，各自投票、各自補圖。

// 解析「名稱：地址／名稱：地址」；全形/半形冒號與斜線都可。
// 回傳 [{name, address}]，少於 2 間回傳 []（不是合輯）。
export function parseMultiPlace(text = '') {
  const raw = String(text || '').trim()
  if (!raw) return []
  const segments = raw.split(/[／/]/).map(s => s.trim()).filter(Boolean)
  if (segments.length < 2) return []
  const rows = []
  for (const segment of segments) {
    const match = segment.match(/^([^：:]{1,40})[：:]\s*(.+)$/)
    if (!match) return [] // 有一段不像「名稱：地址」，整體不當合輯，避免誤拆
    const name = match[1].trim()
    const address = match[2].trim()
    if (!name || !address) return []
    rows.push({ name, address })
  }
  return rows.length >= 2 ? rows : []
}

// 從情報的 address（優先）或 note 偵測合輯
export function detectMultiPlace(link) {
  const fromAddress = parseMultiPlace(link?.address || '')
  if (fromAddress.length) return fromAddress
  return parseMultiPlace(link?.note || '')
}

// 編輯器文字 ↔ 列：每行「店名｜地址」（也接受 | 或冒號分隔）
export function rowsToText(rows) {
  return (rows || []).map(r => `${r.name}｜${r.address}`).join('\n')
}

export function textToRows(text = '') {
  return String(text || '')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const match = line.match(/^([^｜|:：]{1,60})[｜|:：]\s*(.*)$/)
      if (!match) return { name: line, address: '' }
      return { name: match[1].trim(), address: match[2].trim() }
    })
    .filter(r => r.name)
}

// 把一張合輯卡拆成多張：保留 url/category/by/area/suggestedDate，
// 愛心不繼承、圖片不共用（各自重新補圖），note 註明來源合輯。
export function splitLink(link, rows, makeId) {
  const valid = (rows || []).filter(r => r?.name?.trim())
  return valid.map((row, i) => ({
    id: makeId ? makeId(i) : `${link.id}-split-${i + 1}`,
    url: link.url || '',
    title: row.name.trim(),
    area: link.area || '',
    address: (row.address || '').trim(),
    note: `來自合輯：${link.title || link.url || ''}`,
    category: link.category || '其他',
    by: link.by || '',
    created: new Date().toISOString(),
    ...(link.suggestedDate ? { suggestedDate: link.suggestedDate } : {}),
    likedBy: [],
    likes: []
  }))
}
