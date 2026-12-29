// 質感升級新增元件：行李清單、旅途模式、給店員看大字、Leaflet 真地圖
import { useState, useEffect } from 'react'
import {
  Plus, Trash2, Check, Navigation, MapPin, Clock3, ChevronRight, RotateCcw,
  Type, Luggage, House, Pencil, LocateFixed, X
} from 'lucide-react'
import {
  normalizePacking, packingProgress, PACKING_CATEGORIES,
  initialNextIndex, mapsDirectionsUrl,
  normalizeLodging, lodgingPlace, suggestLodgingName, parseCoordinates, itemCoord, isValidCoord
} from './lib/features'

const uid = () => crypto.randomUUID?.() || String(Date.now() + Math.random())
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const weekdayOf = d => WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]
const shortDate = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
export const todayLocal = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// 上傳照片縮小成 data URL（封面約 1200px 寬、裁成 3:2，避免 payload 爆掉）
export function resizeImageFile(file, maxW = 1200, ratio = 1.5) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      try {
        const targetW = Math.min(maxW, img.width)
        const targetH = Math.round(targetW / ratio)
        const scale = Math.max(targetW / img.width, targetH / img.height)
        const sw = targetW / scale, sh = targetH / scale
        const canvas = document.createElement('canvas')
        canvas.width = targetW; canvas.height = targetH
        canvas.getContext('2d').drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, targetW, targetH)
        URL.revokeObjectURL(img.src)
        resolve(canvas.toDataURL('image/jpeg', 0.82))
      } catch (e) { reject(e) }
    }
    img.onerror = () => reject(new Error('這張照片讀不進來，換一張試試'))
    img.src = URL.createObjectURL(file)
  })
}

// 給店員／司機看：全螢幕日文大字，點一下關閉。
// 名稱/地址若已是日文（含假名）直接顯示；中文則自動翻成日文（/api/translate，結果快取在本機），
// 原文小字顯示在下方讓自己對照。下方可切換常用日文句子。
const JA_PHRASES = [
  { ja: 'すみません、ここへ行きたいです。', zh: '我想去這裡' },
  { ja: 'すみません、これはどこですか？', zh: '這在哪裡？' },
  { ja: 'すみません、これを探しています。', zh: '我在找這個' },
]
const looksJapanese = s => /[぀-ヿ]/.test(s || '')
const needsJa = s => !!s && /[一-鿿]/.test(s) && !looksJapanese(s)
async function toJapanese(text) {
  if (!needsJa(text)) return text
  const key = `pengqu-ja:${text}`
  try {
    const cached = localStorage.getItem(key)
    if (cached) return cached
  } catch { /* 快取不可用就直接翻 */ }
  try {
    const r = await fetch('/api/translate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    const j = await r.json()
    const out = j?.ok ? j.translated?.trim() : ''
    if (out) {
      try { localStorage.setItem(key, out) } catch { /* ignore */ }
      return out
    }
  } catch { /* 翻譯失敗就顯示原文 */ }
  return text
}
export function BigTextOverlay({ data, onClose }) {
  const [phrase, setPhrase] = useState(0)
  const [ja, setJa] = useState(null)
  useEffect(() => {
    if (!data) return
    setPhrase(0); setJa(null)
    let alive = true
    ;(async () => {
      const [title, address] = await Promise.all([
        data.titleJa ? Promise.resolve(data.titleJa) : toJapanese(data.title),
        data.addressJa ? Promise.resolve(data.addressJa) : toJapanese(data.address || data.area),
      ])
      if (alive) setJa({ title, address })
    })()
    return () => { alive = false }
  }, [data])
  if (!data) return null
  const title = ja?.title ?? data.titleJa ?? data.title
  const address = ja?.address ?? data.addressJa ?? (data.address || data.area)
  const showOriginal = (title !== data.title || address !== (data.address || data.area)) && data.title
  return <div className="bigtext-overlay" onClick={onClose} role="dialog" aria-label="給店員看（日文）">
    <div className="bigtext-card">
      <div className="bigtext-phrase">{JA_PHRASES[phrase].ja}</div>
      <div className="bigtext-title" lang="ja">{title}</div>
      {address && <div className="bigtext-address" lang="ja">{address}</div>}
      {!ja && (needsJa(data.title) || needsJa(data.address)) && <div className="bigtext-translating">日文翻譯中…</div>}
      {showOriginal && <div className="bigtext-original">{data.title}{data.address ? ` · ${data.address}` : ''}</div>}
      <div className="bigtext-phrases" onClick={e => e.stopPropagation()}>
        {JA_PHRASES.map((p, i) => <button key={p.zh} type="button"
          className={`bigtext-phrase-btn${i === phrase ? ' active' : ''}`}
          onClick={() => setPhrase(i)}>{p.zh}</button>)}
      </div>
      <div className="bigtext-label">給店員／司機看 · 點空白處關閉</div>
    </div>
  </div>
}
export const bigTextOf = item => ({
  title: item.name || item.title || '', address: item.address || '', area: item.area || '',
  titleJa: item.nameJa || item.titleJa || '', addressJa: item.addressJa || '',
})

// ---------- 住宿設定（行程層級；設定後每天自動從住宿出發、回住宿） ----------
export function LodgingSettings({ trip, update, showBig }) {
  const lodging = normalizeLodging(trip.lodging)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(null)
  const [msg, setMsg] = useState('')
  const [locating, setLocating] = useState(false)
  function openForm() {
    setForm({
      name: lodging?.name || suggestLodgingName(trip),
      address: lodging?.address || '',
      note: lodging?.note || '',
      lat: itemCoord(lodging) ? String(lodging.lat) : '',
      lng: itemCoord(lodging) ? String(lodging.lng) : '',
      linkText: ''
    })
    setMsg('')
    setEditing(true)
  }
  function applyLink() {
    const coord = parseCoordinates(form.linkText)
    if (!coord) { setMsg('這個連結解析不出座標（短連結不行），請改貼完整 Google Maps 連結，或直接手動填緯度、經度。'); return }
    setForm(f => ({ ...f, lat: String(coord.lat), lng: String(coord.lng) }))
    setMsg('座標填好了，按儲存就會出現在每天的地圖上 ♡')
  }
  function save(e) {
    e.preventDefault()
    let coord = null
    const latText = form.lat.trim(), lngText = form.lng.trim()
    if (latText || lngText) {
      const lat = Number(latText), lng = Number(lngText)
      if (!latText || !lngText || !isValidCoord(lat, lng)) {
        setMsg('緯度和經度要一起填、而且要是正確的數字；不填也可以先儲存名稱和地址。'); return
      }
      coord = { lat, lng }
    }
    const next = normalizeLodging({
      name: form.name, address: form.address, note: form.note,
      ...(coord ? { lat: coord.lat, lng: coord.lng } : {})
    })
    if (!next) { setMsg('至少填住宿名稱或地址喔。'); return }
    update({ ...trip, lodging: next })
    setEditing(false)
    setMsg('')
  }
  async function autoLocate() {
    const query = [form.address || form.name, trip.destination].filter(Boolean).join(' ')
    if (!query.trim() || locating) { setMsg('先填地址，再按自動定位。'); return }
    setLocating(true); setMsg('正在查詢座標…')
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`, { headers: { 'Accept': 'application/json' } })
      const rows = r.ok ? await r.json() : []
      if (rows[0]) {
        setForm(f => ({ ...f, lat: String(Number(rows[0].lat)), lng: String(Number(rows[0].lon)) }))
        setMsg('座標查到了，按儲存就會出現在每天的地圖上 ♡')
      } else setMsg('查不到這個地址，可以貼 Google Maps 連結補座標。')
    } catch { setMsg('查詢失敗，稍後再試，或貼 Google Maps 連結補座標。') }
    setLocating(false)
  }
  function clearLodging() {
    update({ ...trip, lodging: null })
    setEditing(false)
  }
  const place = lodgingPlace(lodging)
  return <div className="panel lodging-panel">
    <div className="lodging-head">
      <span className="lodging-icon"><House size={19}/></span>
      <div className="lodging-head-body">
        <div className="eyebrow">OUR STAY</div>
        <h3>{lodging ? (lodging.name || '住宿') : '還沒設定住宿'}</h3>
        {lodging
          ? <p className="lodging-sub">{lodging.address || '地址未填'}{itemCoord(lodging) ? ' · 已定位，每天地圖會自動從這裡出發、回來' : ' · 還沒座標，補上後每天地圖會自動從這裡出發、回來'}{lodging.note ? ` · ${lodging.note}` : ''}</p>
          : <p className="lodging-sub">設定後每天地圖會自動從住宿出發、回住宿，每日行程和旅途模式也會出現。</p>}
      </div>
      {!editing && <span className="lodging-head-actions">
        {place && showBig && <button type="button" className="mini-btn" onClick={() => showBig(bigTextOf(place))}><Type size={12}/> 給店員看</button>}
        <button type="button" className="outline-btn" onClick={openForm}><Pencil size={13}/> {lodging ? '編輯住宿' : '設定住宿'}</button>
      </span>}
    </div>
    {editing && form && <form className="lodging-form" onSubmit={save}>
      <label>住宿名稱<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="例如：Airbnb（Room 103）"/></label>
      <label>地址<input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} placeholder="拿到地址後貼在這裡（日文地址也可以）"/></label>
      <div className="lodging-coord-grid">
        <label>緯度<input value={form.lat} onChange={e => setForm({ ...form, lat: e.target.value })} placeholder="35.68" inputMode="decimal"/></label>
        <label>經度<input value={form.lng} onChange={e => setForm({ ...form, lng: e.target.value })} placeholder="139.76" inputMode="decimal"/></label>
        <button type="button" className="outline-btn lodging-locate-btn" onClick={autoLocate} disabled={locating}><LocateFixed size={14}/> {locating ? '定位中…' : '依地址自動定位'}</button>
      </div>
      <label>或貼完整 Google Maps 連結解析座標
        <span className="lodging-coord-row">
          <input value={form.linkText} onChange={e => setForm({ ...form, linkText: e.target.value })} placeholder="貼上完整連結（短連結解析不出座標）"/>
          <button type="button" className="outline-btn" onClick={applyLink}>解析連結</button>
        </span>
      </label>
      <label>備註<input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="例如：入住密碼、最近車站…"/></label>
      {msg && <p className="form-hint">{msg}</p>}
      <div className="lodging-form-actions">
        <button className="primary-btn">儲存住宿</button>
        <button type="button" className="outline-btn" onClick={() => setEditing(false)}><X size={14}/> 取消</button>
        {lodging && <button type="button" className="text-link lodging-clear" onClick={clearLodging}>清除住宿設定</button>}
      </div>
    </form>}
  </div>
}

// ---------- 行李清單（成員共用同一份，存在 trip payload） ----------
export function Packing({ trip, update }) {
  const list = normalizePacking(trip.packing)
  const { done, total, percent } = packingProgress(trip.packing)
  const [label, setLabel] = useState('')
  const [category, setCategory] = useState(PACKING_CATEGORIES[0])
  const save = next => update({ ...trip, packing: next })
  function add(e) {
    e.preventDefault()
    if (!label.trim()) return
    save([...list, { id: uid(), label: label.trim(), category, done: false }])
    setLabel('')
  }
  return <>
    <div className="page-heading"><div><div className="eyebrow">PACKING LIST <span className="heading-hearts">♡ ✦ ♡</span></div><h1>行李清單</h1><p>大家共用同一份，勾好的會即時同步。出發前一起確認，不漏東西。</p></div></div>
    <div className="panel packing-progress">
      <div className="packing-progress-head"><span><Luggage size={17}/> 已準備 {done} / {total}</span><b>{percent}%</b></div>
      <div className="progress-track"><div className="progress-fill" style={{ width: `${percent}%` }}/></div>
      {total > 0 && done === total && <p className="packing-done-note">全部準備好了，可以出發啦 ♡</p>}
    </div>
    <form className="panel packing-add" onSubmit={add}>
      <input value={label} onChange={e => setLabel(e.target.value)} placeholder="新增要帶的東西…" aria-label="物品名稱"/>
      <select value={category} onChange={e => setCategory(e.target.value)} aria-label="分類">
        {PACKING_CATEGORIES.map(c => <option key={c}>{c}</option>)}
      </select>
      <button className="primary-btn"><Plus size={15}/> 加入</button>
    </form>
    {PACKING_CATEGORIES.map(cat => {
      const items = list.filter(x => x.category === cat)
      if (!items.length) return null
      return <div className="panel packing-group" key={cat}>
        <h3>{cat}<span>{items.filter(x => x.done).length}/{items.length}</span></h3>
        {items.map(item => <div className={`packing-row ${item.done ? 'done' : ''}`} key={item.id}>
          <button type="button" className="packing-check" aria-pressed={item.done} aria-label={item.done ? '取消勾選' : '勾選完成'}
            onClick={() => save(list.map(x => x.id === item.id ? { ...x, done: !x.done } : x))}>
            {item.done && <Check size={15}/>}
          </button>
          <span className="packing-label">{item.label}</span>
          <button type="button" className="icon-button" aria-label="刪除"
            onClick={() => save(list.filter(x => x.id !== item.id))}><Trash2 size={14}/></button>
        </div>)}
      </div>
    })}
    {!list.length && <div className="empty-state panel">清單是空的，在上面新增要帶的東西吧。</div>}
  </>
}

// ---------- 旅途模式：只看下一站 ----------
export function TravelMode({ trip, dates, showBig, setPage }) {
  const today = todayLocal()
  const defaultDate = dates.includes(today) ? today : (today < dates[0] ? dates[0] : dates[dates.length - 1])
  const [date, setDate] = useState(defaultDate)
  const items = trip.itinerary?.[date] || []
  const now = new Date()
  const [index, setIndex] = useState(() => initialNextIndex(trip.itinerary?.[defaultDate] || [], defaultDate, today, now.getHours() * 60 + now.getMinutes()))
  function pickDate(d) {
    setDate(d)
    const n = new Date()
    setIndex(initialNextIndex(trip.itinerary?.[d] || [], d, today, n.getHours() * 60 + n.getMinutes()))
  }
  const current = items[index]
  const theme = trip.dayThemes?.[date]
  const home = lodgingPlace(trip.lodging)
  return <>
    <div className="page-heading"><div><div className="eyebrow">TRAVEL MODE <span className="heading-hearts">♡ ✦ ♡</span></div><h1>旅途模式</h1><p>{date === today ? '今天的行程，只看下一站就好。' : '預覽這一天的動線，出發當天會自動跳到今天。'}</p></div></div>
    <div className="date-strip" style={{ gridTemplateColumns: `repeat(${Math.min(dates.length, 8)},1fr)` }}>
      {dates.map(d => <button key={d} onClick={() => pickDate(d)} className={date === d ? 'date-pill selected' : 'date-pill'}>
        <small>{d === today ? '今天' : `${Number(d.slice(5, 7))}月`}</small><b>{Number(d.slice(8, 10))}</b><span>{weekdayOf(d)}</span>
      </button>)}
    </div>
    {theme?.theme && <p className="travel-theme">{shortDate(date)} · {theme.theme}</p>}
    {!items.length
      ? <div className="empty-state panel">這一天還沒有安排。去情報收集箱把大家都喜歡的地方加入行程吧 ♡<div className="empty-invite"><button className="primary-btn" onClick={() => setPage('inbox')}>打開情報收集箱</button></div></div>
      : current
        ? <div className="travel-card panel">
            {home && index === 0 && <p className="travel-home-note"><House size={14}/> 從{home.title}出發</p>}
            <div className="travel-step">下一站 · {index + 1} / {items.length}</div>
            <div className="travel-time"><Clock3 size={16}/> {current.time || '時間未定'}</div>
            <h2 className="travel-title">{current.title}</h2>
            {(current.area || current.address) && <p className="travel-place"><MapPin size={15}/> {current.address || current.area}</p>}
            {current.note && <p className="travel-note">{current.note}</p>}
            <div className="travel-actions">
              <a className="primary-btn travel-nav" href={mapsDirectionsUrl(current)} target="_blank" rel="noreferrer"><Navigation size={16}/> 導航去這裡</a>
              <button className="outline-btn" onClick={() => showBig(bigTextOf(current))}><Type size={15}/> 給店員看</button>
            </div>
            <button className="travel-next" onClick={() => setIndex(index + 1)}>
              到了，下一站 <ChevronRight size={17}/>
            </button>
            {items[index + 1]
              ? <p className="travel-after">再來是：{items[index + 1].time} · {items[index + 1].title}</p>
              : home && <p className="travel-after">最後一站結束後，回{home.title}休息 ♡</p>}
          </div>
        : <div className="travel-card panel travel-finished">
            <div className="travel-step">今天的行程走完了 ♡</div>
            <h2 className="travel-title">{home ? `回${home.title}休息` : '辛苦啦，好好休息'}</h2>
            {home?.address && <p className="travel-place"><MapPin size={15}/> {home.address}</p>}
            <div className="travel-actions">
              {home && <a className="primary-btn travel-nav" href={mapsDirectionsUrl(home)} target="_blank" rel="noreferrer"><Navigation size={16}/> 導航回住宿</a>}
              {home && <button className="outline-btn" onClick={() => showBig(bigTextOf(home))}><Type size={15}/> 給店員看</button>}
              <button className="outline-btn" onClick={() => setIndex(0)}><RotateCcw size={15}/> 從第一站再看一次</button>
            </div>
          </div>}
    {(items.length > 0 || home) && <div className="panel travel-list">
      <h3>這一天的全部行程</h3>
      {home && <div className="travel-row static travel-row-home">
        <span className="travel-row-num home"><House size={13}/></span>
        <span className="travel-row-time">出發</span>
        <span className="travel-row-title">從{home.title}出發</span>
      </div>}
      {items.map((it, i) => <button key={it.id} type="button" className={`travel-row ${i < index ? 'done' : ''} ${i === index ? 'current' : ''}`} onClick={() => setIndex(i)}>
        <span className="travel-row-num">{i < index ? <Check size={13}/> : i + 1}</span>
        <span className="travel-row-time">{it.time}</span>
        <span className="travel-row-title">{it.title}</span>
      </button>)}
      {home && items.length > 0 && <div className="travel-row static travel-row-home">
        <span className="travel-row-num home"><House size={13}/></span>
        <span className="travel-row-time">結束</span>
        <span className="travel-row-title">回{home.title}</span>
      </div>}
    </div>}
  </>
}

