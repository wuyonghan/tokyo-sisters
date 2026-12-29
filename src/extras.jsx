// 質感升級新增元件：行李清單、旅途模式、給店員看大字、Leaflet 真地圖
import { useState, useEffect } from 'react'
import {
  Plus, Trash2, Check, Navigation, MapPin, Clock3, ChevronRight, RotateCcw,
  Type, Luggage
} from 'lucide-react'
import {
  normalizePacking, packingProgress, PACKING_CATEGORIES,
  initialNextIndex, mapsDirectionsUrl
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
            {items[index + 1] && <p className="travel-after">再來是：{items[index + 1].time} · {items[index + 1].title}</p>}
          </div>
        : <div className="travel-card panel travel-finished">
            <div className="travel-step">今天的行程走完了 ♡</div>
            <h2 className="travel-title">辛苦啦，好好休息</h2>
            <button className="outline-btn" onClick={() => setIndex(0)}><RotateCcw size={15}/> 從第一站再看一次</button>
          </div>}
    {items.length > 0 && <div className="panel travel-list">
      <h3>這一天的全部行程</h3>
      {items.map((it, i) => <button key={it.id} type="button" className={`travel-row ${i < index ? 'done' : ''} ${i === index ? 'current' : ''}`} onClick={() => setIndex(i)}>
        <span className="travel-row-num">{i < index ? <Check size={13}/> : i + 1}</span>
        <span className="travel-row-time">{it.time}</span>
        <span className="travel-row-title">{it.title}</span>
      </button>)}
    </div>}
  </>
}

