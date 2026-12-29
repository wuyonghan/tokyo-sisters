// 真地圖：Leaflet + OpenStreetMap（延遲載入，不拖慢首頁）
import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, ExternalLink, Type, MapPin, Sparkles } from 'lucide-react'
import { itemCoord, parseCoordinates, mapsSearchUrl } from './lib/features'
import { bigTextOf, todayLocal } from './extras'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const weekdayOf = d => WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]
const shortDate = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`

// ---------- 真地圖：Leaflet + OpenStreetMap ----------
export function TripMap({ trip, update, dates, showBig }) {
  const today = todayLocal()
  const [date, setDate] = useState(dates.includes(today) ? today : dates[0])
  const [locating, setLocating] = useState(false)
  const [locateMsg, setLocateMsg] = useState('')
  const [manual, setManual] = useState({})
  const mapRef = useRef(null)
  const leafletRef = useRef(null)
  const layerRef = useRef(null)
  const items = useMemo(() => trip.itinerary?.[date] || [], [trip, date])
  const located = items.map((it, i) => ({ it, i, coord: itemCoord(it) })).filter(x => x.coord)
  const unlocated = items.map((it, i) => ({ it, i })).filter(x => !itemCoord(x.it))

  useEffect(() => {
    if (!mapRef.current || leafletRef.current) return
    const map = L.map(mapRef.current, { scrollWheelZoom: true })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
    }).addTo(map)
    map.setView([35.6812, 139.7671], 12)
    leafletRef.current = map
    layerRef.current = L.layerGroup().addTo(map)
    return () => { map.remove(); leafletRef.current = null }
  }, [])

  useEffect(() => {
    const map = leafletRef.current, layer = layerRef.current
    if (!map || !layer) return
    layer.clearLayers()
    if (!located.length) return
    const points = located.map(({ coord }) => [coord.lat, coord.lng])
    if (points.length > 1) L.polyline(points, { color: '#e56b96', weight: 3, dashArray: '2 7', lineCap: 'round' }).addTo(layer)
    located.forEach(({ it, i, coord }) => {
      const icon = L.divIcon({ className: 'map-num-pin-wrap', html: `<span class="map-num-pin">${i + 1}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] })
      L.marker([coord.lat, coord.lng], { icon }).addTo(layer)
        .bindPopup(`<b>${i + 1}. ${escapeHtml(it.title)}</b>${it.time ? `<br/>${escapeHtml(it.time)}` : ''}${it.address ? `<br/>${escapeHtml(it.address)}` : ''}`)
    })
    map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 15 })
  }, [JSON.stringify(located.map(x => [x.it.id, x.coord.lat, x.coord.lng])), date])

  function saveCoord(itemId, coord) {
    update({
      ...trip,
      itinerary: {
        ...trip.itinerary,
        [date]: (trip.itinerary?.[date] || []).map(x => x.id === itemId ? { ...x, lat: coord.lat, lng: coord.lng } : x)
      }
    })
  }
  // 自動定位：只在使用者按按鈕時，逐筆間隔查詢 Nominatim（禮貌使用）
  async function autoLocate() {
    if (locating || !unlocated.length) return
    setLocating(true); setLocateMsg('正在查詢座標…')
    let found = 0
    const updates = {}
    for (const { it } of unlocated) {
      const query = [it.address || it.title, it.area, trip.destination].filter(Boolean).join(' ')
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`, { headers: { 'Accept': 'application/json' } })
        const rows = r.ok ? await r.json() : []
        if (rows[0]) { updates[it.id] = { lat: Number(rows[0].lat), lng: Number(rows[0].lon) }; found++ }
      } catch { /* 查不到就留給手動輸入 */ }
      await new Promise(res => setTimeout(res, 1100))
    }
    if (found) {
      update({
        ...trip,
        itinerary: {
          ...trip.itinerary,
          [date]: (trip.itinerary?.[date] || []).map(x => updates[x.id] ? { ...x, ...updates[x.id] } : x)
        }
      })
    }
    setLocateMsg(found
      ? `定位好了 ${found} 個 ♡${found < unlocated.length ? `，還有 ${unlocated.length - found} 個查不到，可以在下方手動貼座標或 Google Maps 連結。` : ''}`
      : '這次都查不到地址，可以在下方手動貼座標或 Google Maps 連結。')
    setLocating(false)
  }
  function applyManual(item) {
    const coord = parseCoordinates(manual[item.id])
    if (!coord) { setLocateMsg('看不懂這個座標，貼「35.68, 139.76」或 Google Maps 連結都可以。'); return }
    saveCoord(item.id, coord)
    setManual({ ...manual, [item.id]: '' })
    setLocateMsg('座標存好了 ♡')
  }

  const groups = useMemo(() => {
    const byArea = new Map()
    for (const place of trip.places || []) {
      const area = place.area || '其他'
      if (!byArea.has(area)) byArea.set(area, [])
      byArea.get(area).push(place)
    }
    return [...byArea.entries()]
  }, [trip])
  const totalPlaces = groups.reduce((s, [, l]) => s + l.length, 0)

  return <>
    <div className="page-heading"><div><div className="eyebrow">OUR PINNED PLACES <span className="heading-hearts">♡ ✦ ♡</span></div><h1>景點地圖</h1><p>選一天，看當天行程的編號路線；還沒定位的項目按「自動定位」補上座標。</p></div></div>
    <div className="date-strip" style={{ gridTemplateColumns: `repeat(${Math.min(dates.length, 8)},1fr)` }}>
      {dates.map(d => <button key={d} onClick={() => setDate(d)} className={date === d ? 'date-pill selected' : 'date-pill'}>
        <small>{d === today ? '今天' : `${Number(d.slice(5, 7))}月`}</small><b>{Number(d.slice(8, 10))}</b><span>{weekdayOf(d)}</span>
      </button>)}
    </div>
    <div className="trip-map-wrap panel">
      <div ref={mapRef} className="trip-map" aria-label="行程地圖"/>
      {!items.length && <p className="map-hint">這一天還沒有行程項目，先去每日行程或情報收集箱加入吧。</p>}
      {!!items.length && !located.length && <p className="map-hint">這一天的項目還沒有座標，按下方「自動定位」就會出現在地圖上。</p>}
    </div>
    {!!unlocated.length && <div className="panel unlocated-panel">
      <div className="panel-head"><div><div className="eyebrow">NOT PINNED YET</div><h3>尚未定位（{unlocated.length}）</h3></div>
        <button className="primary-btn" onClick={autoLocate} disabled={locating}><LocateFixed size={15}/> {locating ? '定位中…' : '自動定位'}</button></div>
      {locateMsg && <p className="form-hint">{locateMsg}</p>}
      {unlocated.map(({ it, i }) => <div className="unlocated-row" key={it.id}>
        <span className="travel-row-num">{i + 1}</span>
        <div className="unlocated-body"><b>{it.title}</b>{it.address && <small className="item-address">{it.address}</small>}
          <div className="manual-coord">
            <input value={manual[it.id] || ''} onChange={e => setManual({ ...manual, [it.id]: e.target.value })}
              placeholder="貼座標或 Google Maps 連結" aria-label={`${it.title} 座標`}/>
            <button className="outline-btn" onClick={() => applyManual(it)}>存座標</button>
          </div>
        </div>
      </div>)}
    </div>}
    {!!items.length && <div className="panel map-day-list">
      <h3>{shortDate(date)} 的行程順序</h3>
      {items.map((it, i) => <div className="travel-row static" key={it.id}>
        <span className="travel-row-num">{i + 1}</span>
        <span className="travel-row-time">{it.time}</span>
        <span className="travel-row-title">{it.title}{!itemCoord(it) && <small className="unpinned-tag">尚未定位</small>}</span>
        <button className="icon-button" title="給店員看" aria-label="給店員看大字" onClick={() => showBig(bigTextOf(it))}><Type size={15}/></button>
        <a className="maps-link" href={mapsSearchUrl(it)} target="_blank" rel="noreferrer">導航 <ExternalLink size={11}/></a>
      </div>)}
    </div>}
    <div className="section-title"><div><div className="eyebrow">PLACES TO VISIT</div><h2>候選地點</h2></div><span className="muted">{totalPlaces} PLACES</span></div>
    {groups.map(([area, list]) => <div className="place-group" key={area}><h3 className="place-group-title">{area}<span>{list.length}</span></h3>
      <div className="place-list">{list.map(place => <div className="place-row panel" key={place.id}><MapPin size={17}/>
        <div className="place-body"><b>{place.name || place.title}</b>{place.address && <small className="item-address">{place.address}</small>}</div>
        <button className="icon-button" title="給店員看" aria-label="給店員看大字" onClick={() => showBig(bigTextOf(place))}><Type size={15}/></button>
        <a className="maps-link" href={mapsSearchUrl(place)} target="_blank" rel="noreferrer">Google Maps <ExternalLink size={11}/></a>
      </div>)}</div></div>)}
    {!totalPlaces && <div className="empty-state panel">這個行程還沒有候選地點，先去情報收集箱收藏吧。</div>}
    <p className="fine-print"><Sparkles size={12}/> 地圖圖磚來自 OpenStreetMap，座標查詢使用 Nominatim；查不到的地址可以手動貼 Google Maps 連結補上。</p>
  </>
}
function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}
