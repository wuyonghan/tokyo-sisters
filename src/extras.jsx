// 質感升級新增元件：行李清單、旅途模式、給店員看大字、Leaflet 真地圖
import { useState, useEffect } from 'react'
import {
  Plus, Trash2, Check, Navigation, MapPin, Clock3, ChevronRight, RotateCcw,
  Type, Luggage, House, Pencil, LocateFixed, X, TriangleAlert, Users
} from 'lucide-react'
import {
  normalizePacking, packingListProgress, PACKING_UNCATEGORIZED,
  personalPacking, withPersonalPacking, togglePackingItem,
  packingCategoriesOf, renamePackingCategory, addPackingCategory,
  deletePackingCategory, updatePackingItem,
  setPackingAssignee, packingItemDone, packingDoneBy, flightWarning,
  initialNextIndex, mapsDirectionsUrl,
  normalizeLodging, lodgingPlace, suggestLodgingName, parseCoordinates, itemCoord, isValidCoord, canShowBigText
} from './lib/features'
import { displayName } from './lib/members'
import { countryOf, phrasesFor, PHRASE_LABELS, isChineseLanguage } from './lib/countries'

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
    img.onerror = () => reject(new Error('照片讀不到，換一張'))
    img.src = URL.createObjectURL(file)
  })
}

// 給店員／司機看：全螢幕大字，語言依行程國家自動切換（日本日文、韓國韓文…）。
// 名稱/地址若已是當地語言直接顯示；中文則自動翻譯（/api/translate，結果快取在本機），
// 原文小字顯示在下方讓自己對照。台灣/香港中文地區直接中文大字，不翻譯。
const looksJapanese = s => /[぀-ヿ]/.test(s || '')
const looksKorean = s => /[가-힯]/.test(s || '')
const looksThai = s => /[฀-๿]/.test(s || '')
const hasCJK = s => /[一-鿿]/.test(s || '')
// 已是當地語言就不用翻：日文含假名、韓文含諺文、泰文含泰文字、
// 簡中/繁中本來就看得懂；其他語言只要不是中文（多半已是英文/當地文）就不翻。
function needsTranslate(text, language) {
  if (!text || isChineseLanguage(language)) return false
  if (language === 'ja') return hasCJK(text) && !looksJapanese(text)
  if (language === 'ko') return hasCJK(text) && !looksKorean(text)
  if (language === 'th') return hasCJK(text) && !looksThai(text)
  if (language === 'zh-CN') return false // 繁中店名簡中也看得懂，大字直接顯示
  return hasCJK(text)
}
async function translateText(text, language) {
  if (!needsTranslate(text, language)) return text
  const key = `pengqu-tr:${language}:${text}`
  try {
    const cached = localStorage.getItem(key) || (language === 'ja' ? localStorage.getItem(`pengqu-ja:${text}`) : null)
    if (cached) return cached
  } catch { /* 快取不可用就直接翻 */ }
  try {
    const r = await fetch('/api/translate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, target: language }),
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
  const [translated, setTranslated] = useState(null)
  const [copied, setCopied] = useState(false)
  const country = countryOf(data?.country)
  const language = country.language
  const phrases = phrasesFor(language)
  useEffect(() => {
    if (!data) return
    setPhrase(0); setTranslated(null); setCopied(false)
    let alive = true
    ;(async () => {
      const localTitle = language === 'ja' ? data.titleJa : ''
      const localAddress = language === 'ja' ? data.addressJa : ''
      const [title, address] = await Promise.all([
        localTitle ? Promise.resolve(localTitle) : translateText(data.title, language),
        localAddress ? Promise.resolve(localAddress) : translateText(data.address || data.area, language),
      ])
      if (alive) setTranslated({ title, address })
    })()
    return () => { alive = false }
  }, [data]) // eslint-disable-line
  if (!data) return null
  const title = translated?.title ?? (language === 'ja' ? data.titleJa : '') ?? data.title
  const address = translated?.address ?? (language === 'ja' ? data.addressJa : '') ?? (data.address || data.area)
  const showOriginal = (title !== data.title || address !== (data.address || data.area)) && data.title
  const translating = !translated && (needsTranslate(data.title, language) || needsTranslate(data.address, language))
  async function copyText() {
    const text = [phrases[phrase], title, address].filter(Boolean).join('\n')
    try { await navigator.clipboard.writeText(text); setCopied(true) } catch { setCopied(false) }
  }
  return <div className="bigtext-overlay" onClick={onClose} role="dialog" aria-label={`給店員看（${country.languageName}）`}>
    <div className="bigtext-card" onClick={e => e.stopPropagation()}>
      <button type="button" className="bigtext-close" onClick={onClose} aria-label="關閉"><X size={22}/></button>
      <div className="bigtext-phrase">{phrases[phrase]}</div>
      <div className="bigtext-title" lang={language}>{title}</div>
      {address && <div className="bigtext-address" lang={language}>{address}</div>}
      {translating && <div className="bigtext-translating">{country.languageName}翻譯中…</div>}
      {data.note && <div className="bigtext-note">{data.note}</div>}
      {showOriginal && <div className="bigtext-original">{data.title}{data.address ? ` · ${data.address}` : ''}</div>}
      <div className="bigtext-phrases" onClick={e => e.stopPropagation()}>
        {PHRASE_LABELS.map((label, i) => <button key={label} type="button"
          className={`bigtext-phrase-btn${i === phrase ? ' active' : ''}`}
          onClick={() => setPhrase(i)}>{label}</button>)}
      </div>
      <div className="bigtext-actions">
        <button type="button" className="primary-btn" onClick={copyText}>{copied ? '已複製 ♡' : `複製${country.languageName}店名地址`}</button>
        <button type="button" className="outline-btn" onClick={onClose}>關閉</button>
      </div>
      <div className="bigtext-label">給店員／司機看 · {country.flag} {country.name}</div>
    </div>
  </div>
}
export const bigTextOf = (item, country) => ({
  title: item.name || item.title || '', address: item.address || '', area: item.area || '',
  titleJa: item.nameJa || item.titleJa || '', addressJa: item.addressJa || '',
  note: item.note || '', country: country || item.country || 'JP',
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
    if (!coord) { setMsg('短連結不行，貼完整 Maps 連結或手填座標。'); return }
    setForm(f => ({ ...f, lat: String(coord.lat), lng: String(coord.lng) }))
    setMsg('座標好了，按儲存。')
  }
  function save(e) {
    e.preventDefault()
    let coord = null
    const latText = form.lat.trim(), lngText = form.lng.trim()
    if (latText || lngText) {
      const lat = Number(latText), lng = Number(lngText)
      if (!latText || !lngText || !isValidCoord(lat, lng)) {
        setMsg('緯經度要一起填對，或先不填。'); return
      }
      coord = { lat, lng }
    }
    const next = normalizeLodging({
      name: form.name, address: form.address, note: form.note,
      ...(coord ? { lat: coord.lat, lng: coord.lng } : {})
    })
    if (!next) { setMsg('至少填名稱或地址。'); return }
    update({ ...trip, lodging: next })
    setEditing(false)
    setMsg('')
  }
  async function autoLocate() {
    const query = [form.address || form.name, trip.destination].filter(Boolean).join(' ')
    if (!query.trim() || locating) { setMsg('先填地址。'); return }
    setLocating(true); setMsg('查詢中…')
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`, { headers: { 'Accept': 'application/json' } })
      const rows = r.ok ? await r.json() : []
      if (rows[0]) {
        setForm(f => ({ ...f, lat: String(Number(rows[0].lat)), lng: String(Number(rows[0].lon)) }))
        setMsg('查到了，按儲存。')
      } else setMsg('查不到，貼 Maps 連結補座標。')
    } catch { setMsg('查詢失敗，稍後再試。') }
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
          ? <p className="lodging-sub">{lodging.address || '地址未填'}{itemCoord(lodging) ? ' · 已定位' : ' · 未定位'}{lodging.note ? ` · ${lodging.note}` : ''}</p>
          : <p className="lodging-sub">設定後，每天自動從這裡出發、回來。</p>}
      </div>
      {!editing && <span className="lodging-head-actions">
        <button type="button" className="outline-btn" onClick={openForm}><Pencil size={13}/> {lodging ? '編輯住宿' : '設定住宿'}</button>
      </span>}
    </div>
    {editing && form && <form className="lodging-form" onSubmit={save}>
      <label>住宿名稱<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="例如：Airbnb（Room 103）"/></label>
      <label>地址<input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} placeholder="地址"/></label>
      <div className="lodging-coord-grid">
        <label>緯度<input value={form.lat} onChange={e => setForm({ ...form, lat: e.target.value })} placeholder="35.68" inputMode="decimal"/></label>
        <label>經度<input value={form.lng} onChange={e => setForm({ ...form, lng: e.target.value })} placeholder="139.76" inputMode="decimal"/></label>
        <button type="button" className="outline-btn lodging-locate-btn" onClick={autoLocate} disabled={locating}><LocateFixed size={14}/> {locating ? '定位中…' : '自動定位'}</button>
      </div>
      <label>貼 Maps 連結補座標
        <span className="lodging-coord-row">
          <input value={form.linkText} onChange={e => setForm({ ...form, linkText: e.target.value })} placeholder="完整連結（短連結不行）"/>
          <button type="button" className="outline-btn" onClick={applyLink}>解析</button>
        </span>
      </label>
      <label>備註<input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="密碼、車站…"/></label>
      {msg && <p className="form-hint">{msg}</p>}
      <div className="lodging-form-actions">
        <button className="primary-btn">儲存住宿</button>
        <button type="button" className="outline-btn" onClick={() => setEditing(false)}><X size={14}/> 取消</button>
        {lodging && <button type="button" className="text-link lodging-clear" onClick={clearLodging}>清除</button>}
      </div>
    </form>}
  </div>
}

// ---------- 行李清單：個人（只有自己看得到）＋共用（全員同步、可指定負責人） ----------
function AvatarMini({ profile, label }) {
  const avatar = profile?.avatar || ''
  return /^(https?:|data:image)/.test(avatar)
    ? <img src={avatar} alt="" referrerPolicy="no-referrer"/>
    : <i>{avatar || '♡'}</i>
}

function PackingSection({ list, categories, save, userId, profiles, people = [], shared = false, emptyText, country = 'JP' }) {
  const memberIds = people.map(p => p.id)
  const { done, total, percent } = packingListProgress(list, memberIds)
  const cats = categories.length ? categories : [PACKING_UNCATEGORIZED]
  const [label, setLabel] = useState('')
  const [category, setCategory] = useState(cats[0])
  const [assignee, setAssignee] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [editLabel, setEditLabel] = useState('')
  const [editCategory, setEditCategory] = useState(cats[0])
  const [editingCat, setEditingCat] = useState(null)
  const [catDraft, setCatDraft] = useState('')
  const [addingCat, setAddingCat] = useState(false)
  const [newCat, setNewCat] = useState('')
  const warn = flightWarning(label, country)
  const editWarn = flightWarning(editLabel, country)
  const saveList = next => save(next, categories)
  useEffect(() => { if (!cats.includes(category)) setCategory(cats[0]) }, [cats.join('|')]) // eslint-disable-line
  function add(e) {
    e.preventDefault()
    const name = label.trim()
    if (!name) return
    const w = flightWarning(name, country)
    if (w && !window.confirm(`⚠️ ${name}：${w.text}\n還是要加入嗎？`)) return
    saveList([...list, {
      id: uid(), label: name, category, done: false,
      assignee: shared && assignee ? assignee : null
    }])
    setLabel('')
  }
  function startEdit(item) {
    setEditingId(item.id); setEditLabel(item.label); setEditCategory(item.category)
  }
  function commitEdit() {
    const name = editLabel.trim()
    if (!name || !editingId) return
    saveList(updatePackingItem(list, editingId, { label: name, category: editCategory }))
    setEditingId(null)
  }
  function removeItem(item) {
    if (!window.confirm(`刪除「${item.label}」？`)) return
    if (editingId === item.id) setEditingId(null)
    saveList(list.filter(x => x.id !== item.id))
  }
  function commitRenameCat(oldName) {
    const name = catDraft.trim()
    setEditingCat(null)
    if (!name || name === oldName) return
    const next = renamePackingCategory(list, categories, oldName, name)
    save(next.list, next.categories)
  }
  function removeCat(cat, count) {
    const fallback = cat === PACKING_UNCATEGORIZED ? '其他' : PACKING_UNCATEGORIZED
    const msg = count
      ? `刪除分類「${cat}」？\n裡面 ${count} 項會移到「${fallback}」，不會被刪掉。`
      : `刪除分類「${cat}」？`
    if (!window.confirm(msg)) return
    const next = deletePackingCategory(list, categories, cat)
    save(next.list, next.categories)
  }
  function commitAddCat(e) {
    e.preventDefault()
    const name = newCat.trim()
    if (!name) return
    save(list, addPackingCategory(categories, name))
    setCategory(name); setNewCat(''); setAddingCat(false)
  }
  const personOf = id => people.find(p => p.id === id)
  return <>
    <div className="panel packing-progress">
      <div className="packing-progress-head"><span><Luggage size={17}/> 已準備 {done} / {total}</span><b>{percent}%</b></div>
      <div className="progress-track"><div className="progress-fill" style={{ width: `${percent}%` }}/></div>
      {total > 0 && done === total && <p className="packing-done-note">全部好了，出發！</p>}
    </div>
    <form className="panel packing-add" onSubmit={add}>
      <input value={label} onChange={e => setLabel(e.target.value)} placeholder="新增物品…" aria-label="物品名稱"/>
      <select value={category} onChange={e => setCategory(e.target.value)} aria-label="分類">
        {cats.map(c => <option key={c}>{c}</option>)}
      </select>
      {shared && <select value={assignee} onChange={e => setAssignee(e.target.value)} aria-label="誰要帶">
        <option value="">未指定</option>
        <option value="all">大家都要帶</option>
        {people.map(p => <option key={p.id} value={p.id}>{p.label}帶</option>)}
      </select>}
      <button className="primary-btn" disabled={!label.trim()}><Plus size={15}/> 加入</button>
      {warn && <p className="packing-warn-hint"><TriangleAlert size={14}/> {warn.text}</p>}
    </form>
    {cats.map(cat => {
      const items = list.filter(x => x.category === cat)
      return <div className="panel packing-group" key={cat}>
        <div className="packing-group-head">
          {editingCat === cat
            ? <input className="packing-cat-input" value={catDraft} autoFocus aria-label="分類名稱"
                onChange={e => setCatDraft(e.target.value)}
                onBlur={() => commitRenameCat(cat)}
                onKeyDown={e => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                  if (e.key === 'Escape') { setCatDraft(cat); e.currentTarget.blur() }
                }}/>
            : <h3>{cat}<span>{items.filter(x => packingItemDone(x, memberIds)).length}/{items.length}</span></h3>}
          <span className="packing-group-actions">
            <button type="button" className="packing-icon-btn" aria-label={`改分類名：${cat}`} title="改分類名"
              onClick={() => { setEditingCat(cat); setCatDraft(cat) }}><Pencil size={15}/></button>
            <button type="button" className="packing-icon-btn" aria-label={`刪除分類：${cat}`} title="刪除分類"
              onClick={() => removeCat(cat, items.length)}><Trash2 size={15}/></button>
          </span>
        </div>
        {!items.length && <p className="packing-group-empty">這類還沒有東西。</p>}
        {items.map(item => {
          const isDone = packingItemDone(item, memberIds)
          const by = packingDoneBy(item)
          const w = flightWarning(item.label, country)
          const assigned = shared && item.assignee && item.assignee !== 'all' ? personOf(item.assignee) : null
          const mineToCheck = !shared || !item.assignee || item.assignee === 'all' || item.assignee === userId
          const checkedByMe = item.assignee === 'all' ? by.includes(userId) : isDone
          const byPerson = shared && !item.assignee && by[0] ? personOf(by[0]) : null
          if (editingId === item.id) return <form className="packing-row packing-edit" key={item.id}
            onSubmit={e => { e.preventDefault(); commitEdit() }}
            onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) commitEdit() }}>
            <input className="packing-edit-input" value={editLabel} autoFocus aria-label="物品名稱"
              onChange={e => setEditLabel(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') setEditingId(null) }}/>
            <select value={editCategory} aria-label="移到分類" onChange={e => setEditCategory(e.target.value)}>
              {cats.map(c => <option key={c}>{c}</option>)}
            </select>
            <button type="submit" className="primary-btn packing-edit-save" disabled={!editLabel.trim()}>儲存</button>
            <button type="button" className="packing-icon-btn" aria-label="取消編輯" title="取消"
              onClick={() => setEditingId(null)}><X size={16}/></button>
            {editWarn && <p className="packing-warn-hint"><TriangleAlert size={14}/> {editWarn.text}</p>}
          </form>
          return <div className={`packing-row ${isDone ? 'done' : ''}`} key={item.id}>
            <button type="button" className="packing-check" aria-pressed={checkedByMe}
              disabled={!mineToCheck}
              aria-label={mineToCheck ? (checkedByMe ? '取消勾選' : '勾選完成') : `等${assigned?.label || '負責人'}帶`}
              title={mineToCheck ? '' : `指定給${assigned?.label || '負責人'}帶，由本人勾`}
              onClick={() => saveList(togglePackingItem(list, item.id, userId, memberIds))}>
              {checkedByMe && <Check size={15}/>}
            </button>
            <span className="packing-label">
              <button type="button" className="packing-label-text" title="點一下編輯"
                onClick={() => startEdit(item)}>{item.label}</button>
              {w && <small className="packing-warn"><TriangleAlert size={12}/> {w.text}</small>}
              {shared && item.assignee === 'all' && <span className="packing-all-chips">
                {people.map(p => {
                  const has = by.includes(p.id)
                  const canTap = p.id === userId || !memberIds.includes(userId)
                  return <button type="button" key={p.id} disabled={!canTap}
                    className={`packing-chip ${has ? 'has' : ''}`}
                    title={has ? `${p.label}帶了` : `等${p.label}帶`}
                    onClick={() => saveList(togglePackingItem(list, item.id, p.id, memberIds))}>
                    <AvatarMini profile={p.profile} label={p.label}/>{p.label}{has && <Check size={12}/>}
                  </button>
                })}
                <em>{by.filter(id => memberIds.includes(id)).length}/{people.length}</em>
              </span>}
            </span>
            {shared && <span className="packing-assignee">
              {item.assignee === 'all'
                ? <Users size={16} aria-hidden="true"/>
                : assigned && <AvatarMini profile={assigned.profile} label={assigned.label}/>}
              <select value={item.assignee || ''} aria-label="指定誰要帶"
                onChange={e => saveList(setPackingAssignee(list, item.id, e.target.value || null))}>
                <option value="">未指定</option>
                <option value="all">大家都要帶</option>
                {people.map(p => <option key={p.id} value={p.id}>{p.label}帶</option>)}
                {item.assignee && item.assignee !== 'all' && !assigned &&
                  <option value={item.assignee}>{displayName(profiles?.[item.assignee], '成員')}帶</option>}
              </select>
            </span>}
            {byPerson && <span className="packing-done-by" title={`${byPerson.label} 勾的`}>
              <AvatarMini profile={byPerson.profile} label={byPerson.label}/>{byPerson.label}
            </span>}
            <button type="button" className="packing-icon-btn" aria-label={`編輯：${item.label}`} title="編輯"
              onClick={() => startEdit(item)}><Pencil size={15}/></button>
            <button type="button" className="packing-icon-btn" aria-label={`刪除：${item.label}`} title="刪除"
              onClick={() => removeItem(item)}><Trash2 size={15}/></button>
          </div>
        })}
      </div>
    })}
    {addingCat
      ? <form className="panel packing-add-cat" onSubmit={commitAddCat}>
          <input value={newCat} autoFocus placeholder="新分類名稱…" aria-label="新分類名稱"
            onChange={e => setNewCat(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') { setAddingCat(false); setNewCat('') } }}/>
          <button className="primary-btn" disabled={!newCat.trim()}><Plus size={15}/> 新增分類</button>
          <button type="button" className="packing-icon-btn" aria-label="取消新增分類"
            onClick={() => { setAddingCat(false); setNewCat('') }}><X size={16}/></button>
        </form>
      : <button type="button" className="packing-add-cat-btn" onClick={() => setAddingCat(true)}>
          <Plus size={15}/> 新增分類
        </button>}
    {!list.length && <div className="empty-state panel">{emptyText}</div>}
  </>
}

export function Packing({ trip, update, userId, profiles = {}, memberIds = [] }) {
  const [tab, setTab] = useState('mine')
  const myId = userId || 'local-me'
  const mine = personalPacking(trip, myId)
  const shared = normalizePacking(trip.packing)
  const mineCats = packingCategoriesOf(mine, trip.packingCategoriesByUser?.[myId])
  const sharedCats = packingCategoriesOf(shared, trip.packingCategories)
  // 成員：正式成員（memberIds+profiles）；本機模式只有自己時，用舊 members 名字 fallback
  const legacyNames = (Array.isArray(trip.members) ? trip.members : []).filter(Boolean)
  const people = memberIds.length > 1 || !legacyNames.length
    ? (memberIds.length ? memberIds : [myId]).map(id => ({
        id, label: id === myId ? '我' : displayName(profiles[id], '成員'), profile: profiles[id]
      }))
    : legacyNames.map(name => ({ id: name, label: name, profile: profiles[name] }))
  const peopleIds = people.map(p => p.id)
  const mineP = packingListProgress(mine)
  const sharedP = packingListProgress(shared, peopleIds)
  return <>
    <div className="page-heading"><div><div className="eyebrow">PACKING LIST <span className="heading-hearts">♡ ✦ ♡</span></div><h1>行李</h1><p>我的自己看，共用大家一起。</p></div></div>
    <div className="packing-tabs" role="tablist" aria-label="行李清單切換">
      <button type="button" role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'active' : ''}
        onClick={() => setTab('mine')}>我的行李<span>{mineP.done}/{mineP.total}</span></button>
      <button type="button" role="tab" aria-selected={tab === 'shared'} className={tab === 'shared' ? 'active' : ''}
        onClick={() => setTab('shared')}>共用行李<span>{sharedP.done}/{sharedP.total}</span></button>
    </div>
    {tab === 'mine'
      ? <PackingSection country={trip.country} list={mine} categories={mineCats} userId={myId} profiles={profiles} emptyText="清單是空的，自己加吧。"
          save={(next, cats) => update(withPersonalPacking(trip, myId, next, cats))}/>
      : <PackingSection country={trip.country} list={shared} categories={sharedCats} userId={myId} profiles={profiles} people={people} shared emptyText="清單是空的，大家一起加。"
          save={(next, cats) => update({ ...trip, packing: next, packingCategories: cats })}/>}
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
    <div className="page-heading"><div><div className="eyebrow">TRAVEL MODE <span className="heading-hearts">♡ ✦ ♡</span></div><h1>旅途</h1><p>{date === today ? '只看下一站。' : '預覽這天。'}</p></div></div>
    <div className="date-strip" style={{ gridTemplateColumns: `repeat(${Math.min(dates.length, 8)},1fr)` }}>
      {dates.map(d => <button key={d} onClick={() => pickDate(d)} className={date === d ? 'date-pill selected' : 'date-pill'}>
        <small>{d === today ? '今天' : `${Number(d.slice(5, 7))}月`}</small><b>{Number(d.slice(8, 10))}</b><span>{weekdayOf(d)}</span>
      </button>)}
    </div>
    {theme?.theme && <p className="travel-theme">{shortDate(date)} · {theme.theme}</p>}
    {!items.length
      ? <div className="empty-state panel">這天沒安排，去收集箱加入吧。<div className="empty-invite"><button className="primary-btn" onClick={() => setPage('inbox')}>收集箱</button></div></div>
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
              {canShowBigText(current) && <button className="outline-btn" onClick={() => showBig(bigTextOf(current, trip.country))}><Type size={15}/> 給店員看</button>}
            </div>
            <div className="travel-step-actions">
              <button type="button" className="outline-btn travel-prev" disabled={index === 0} onClick={() => setIndex(index - 1)}>上一步</button>
              <button className="travel-next" onClick={() => setIndex(index + 1)}>
                到了，下一站 <ChevronRight size={17}/>
              </button>
            </div>
            {items[index + 1]
              ? <p className="travel-after">再來是：{items[index + 1].time} · {items[index + 1].title}</p>
              : home && <p className="travel-after">結束後回{home.title}。</p>}
          </div>
        : <div className="travel-card panel travel-finished">
            <div className="travel-step">走完了</div>
            <h2 className="travel-title">{home ? `回${home.title}休息` : '辛苦啦，好好休息'}</h2>
            {home?.address && <p className="travel-place"><MapPin size={15}/> {home.address}</p>}
            <div className="travel-actions">
              {home && <a className="primary-btn travel-nav" href={mapsDirectionsUrl(home)} target="_blank" rel="noreferrer"><Navigation size={16}/> 導航回住宿</a>}
              <button className="outline-btn" onClick={() => setIndex(0)}><RotateCcw size={15}/> 重看</button>
            </div>
          </div>}
    {(items.length > 0 || home) && <div className="panel travel-list">
      <h3>全部行程</h3>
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

