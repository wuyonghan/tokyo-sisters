// 真地圖：Leaflet + OpenStreetMap（延遲載入，不拖慢首頁）
// 地圖與當天行程清單同頁連動：點卡片→地圖定位開 popup；點 pin→卡片高亮捲入。
// 相鄰站顯示距離/步行/大眾運輸估算與查電車路線；地圖畫 OSRM 步行路線（失敗退直線虛線）。
// 清單可拖拉（桌機）或上移/下移（手機）排序，也可按「順路排序」最近鄰重排，寫回 payload。
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  LocateFixed, ExternalLink, Type, MapPin, Sparkles, GripVertical,
  ChevronUp, ChevronDown, Footprints, TrainFront, Route, Landmark,
  UtensilsCrossed, CakeSlice, ShoppingBag, Ticket, House, Trash2
} from 'lucide-react'
import {
  itemCoord, parseCoordinates, mapsSearchUrl, mapsDirectionsUrl,
  legEstimate, formatKm, transitDirectionsUrl, nearestNeighborOrder, moveItem,
  normalizeLodging, lodgingPlace, LODGING_ID
} from './lib/features'
import { bigTextOf, todayLocal, LodgingSettings } from './extras'
import { withDeletedSeedIds } from './lib/seed'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const weekdayOf = d => WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]
const shortDate = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
const CATEGORY_ICONS = { '景點': Landmark, '餐廳': UtensilsCrossed, '甜點': CakeSlice, '購物': ShoppingBag, '體驗': Ticket, '交通': TrainFront, '其他': Sparkles }

// OSRM 步行路線快取（同一組座標不重複抓；失敗也記住，不反覆打擾）
const routeCache = new Map()
async function fetchWalkingRoute(coords) {
  const key = coords.map(c => `${c.lng.toFixed(5)},${c.lat.toFixed(5)}`).join(';')
  if (routeCache.has(key)) return routeCache.get(key)
  let line = null
  try {
    const r = await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/driving/${key}?overview=full&geometries=geojson`)
    if (r.ok) {
      const j = await r.json()
      const pts = j?.routes?.[0]?.geometry?.coordinates
      if (Array.isArray(pts) && pts.length > 1) line = pts.map(([lng, lat]) => [lat, lng])
    }
  } catch { /* 抓不到就退回直線虛線 */ }
  routeCache.set(key, line)
  return line
}

const pinIcon = (num, selected) => L.divIcon({
  className: 'map-num-pin-wrap',
  html: `<span class="map-num-pin${selected ? ' selected' : ''}">${num}</span>`,
  iconSize: selected ? [38, 38] : [30, 30],
  iconAnchor: selected ? [19, 19] : [15, 15],
})

const homePinIcon = selected => L.divIcon({
  className: 'map-num-pin-wrap',
  html: `<span class="map-home-pin${selected ? ' selected' : ''}"><svg viewBox="0 0 24 24" width="${selected ? 20 : 16}" height="${selected ? 20 : 16}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg></span>`,
  iconSize: selected ? [40, 40] : [34, 34],
  iconAnchor: selected ? [20, 20] : [17, 17],
})

export function TripMap({ trip, update, dates, showBig }) {
  const today = todayLocal()
  const [date, setDate] = useState(dates.includes(today) ? today : dates[0])
  const [locating, setLocating] = useState(false)
  const [locateMsg, setLocateMsg] = useState('')
  const [sortMsg, setSortMsg] = useState('')
  const [manual, setManual] = useState({})
  const [selectedId, setSelectedId] = useState(null)
  const [dragIdx, setDragIdx] = useState(null)
  const [dragOverIdx, setDragOverIdx] = useState(null)
  const [routeLine, setRouteLine] = useState(null)
  const mapRef = useRef(null)
  const leafletRef = useRef(null)
  const routeLayerRef = useRef(null)
  const markerLayerRef = useRef(null)
  const markersRef = useRef(new Map())
  const cardRefs = useRef(new Map())
  const selectedRef = useRef(null)
  selectedRef.current = selectedId

  const items = useMemo(() => trip.itinerary?.[date] || [], [trip, date])
  const located = items.map((it, i) => ({ it, i, coord: itemCoord(it) })).filter(x => x.coord)
  const unlocated = items.map((it, i) => ({ it, i })).filter(x => !itemCoord(x.it))
  // 住宿（行程層級設定，每天衍生出發/回住宿，不寫進 items）
  const lodging = normalizeLodging(trip.lodging)
  const home = lodgingPlace(lodging)
  const homeCoord = itemCoord(lodging)
  // 路線座標：住宿 → 各站 → 住宿（有座標才納入）
  const routeCoords = [
    ...(homeCoord ? [homeCoord] : []),
    ...located.map(x => x.coord),
    ...(homeCoord && located.length ? [homeCoord] : [])
  ]
  const routeSig = routeCoords.map(c => `${c.lat},${c.lng}`).join('|')
  // 座標集合簽名（不含順序）：變了才 fitBounds，拖拉排序不跳地圖
  const fitSig = [...located.map(x => `${x.it.id}:${x.coord.lat},${x.coord.lng}`),
    ...(homeCoord ? [`${LODGING_ID}:${homeCoord.lat},${homeCoord.lng}`] : [])].sort().join('|')
  // 順序簽名：變了重畫 pin 編號與路線
  const orderSig = located.map(x => `${x.it.id}:${x.coord.lat},${x.coord.lng}`).join('|')
    + (homeCoord ? `|${LODGING_ID}:${homeCoord.lat},${homeCoord.lng}` : '')

  useEffect(() => {
    if (!mapRef.current || leafletRef.current) return
    const map = L.map(mapRef.current, { scrollWheelZoom: true })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
    }).addTo(map)
    map.setView([35.6812, 139.7671], 12)
    leafletRef.current = map
    routeLayerRef.current = L.layerGroup().addTo(map)
    markerLayerRef.current = L.layerGroup().addTo(map)
    return () => { map.remove(); leafletRef.current = null }
  }, [])

  // pin（編號跟著清單順序）
  useEffect(() => {
    const layer = markerLayerRef.current
    if (!layer) return
    layer.clearLayers()
    markersRef.current.clear()
    located.forEach(({ it, i, coord }) => {
      const marker = L.marker([coord.lat, coord.lng], { icon: pinIcon(i + 1, it.id === selectedRef.current), zIndexOffset: it.id === selectedRef.current ? 1000 : 0 })
        .addTo(layer)
        .bindPopup(`<b>${i + 1}. ${escapeHtml(it.title)}</b>${it.time ? `<br/>${escapeHtml(it.time)}` : ''}${it.address ? `<br/>${escapeHtml(it.address)}` : ''}`)
      marker.on('click', () => {
        setSelectedId(it.id)
        cardRefs.current.get(it.id)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      })
      markersRef.current.set(it.id, marker)
    })
    if (home && homeCoord) {
      const marker = L.marker([homeCoord.lat, homeCoord.lng], { icon: homePinIcon(selectedRef.current === LODGING_ID), zIndexOffset: 900 })
        .addTo(layer)
        .bindPopup(`<b>${escapeHtml(home.title)}</b>${home.address ? `<br/>${escapeHtml(home.address)}` : ''}<br/>每天從這裡出發、回這裡休息`)
      marker.on('click', () => {
        setSelectedId(LODGING_ID)
        cardRefs.current.get(LODGING_ID)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      })
      markersRef.current.set(LODGING_ID, marker)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderSig])

  // 選中 pin 樣式
  useEffect(() => {
    located.forEach(({ it, i }) => {
      const marker = markersRef.current.get(it.id)
      if (marker) {
        marker.setIcon(pinIcon(i + 1, it.id === selectedId))
        marker.setZIndexOffset(it.id === selectedId ? 1000 : 0)
      }
    })
    const homeMarker = markersRef.current.get(LODGING_ID)
    if (homeMarker) {
      homeMarker.setIcon(homePinIcon(selectedId === LODGING_ID))
      homeMarker.setZIndexOffset(selectedId === LODGING_ID ? 1100 : 900)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, orderSig])

  // fitBounds：日期或座標集合改變時
  useEffect(() => {
    const map = leafletRef.current
    if (!map || (!located.length && !homeCoord)) return
    const pts = [...located.map(({ coord }) => [coord.lat, coord.lng]),
      ...(homeCoord ? [[homeCoord.lat, homeCoord.lng]] : [])]
    const fit = () => { map.invalidateSize(); map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 15 }) }
    fit()
    const t = setTimeout(fit, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSig, date])

  // OSRM 步行路線（有座標的站依序連；抓不到退直線虛線）
  useEffect(() => {
    let alive = true
    if (routeCoords.length < 2) { setRouteLine(null); return }
    fetchWalkingRoute(routeCoords).then(line => { if (alive) setRouteLine(line) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeSig])

  useEffect(() => {
    const layer = routeLayerRef.current
    if (!layer) return
    layer.clearLayers()
    if (routeCoords.length < 2) return
    if (routeLine) {
      L.polyline(routeLine, { color: '#e56b96', weight: 4, opacity: 0.85, lineCap: 'round', lineJoin: 'round' }).addTo(layer)
    } else {
      L.polyline(routeCoords.map(c => [c.lat, c.lng]),
        { color: '#e56b96', weight: 3, dashArray: '2 7', lineCap: 'round' }).addTo(layer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeLine, routeSig])

  function selectFromCard(it) {
    setSelectedId(it.id)
    const coord = itemCoord(it)
    const map = leafletRef.current
    if (coord && map) {
      map.panTo([coord.lat, coord.lng], { animate: true })
      markersRef.current.get(it.id)?.openPopup()
    }
  }

  function saveDay(nextItems) {
    update({ ...trip, itinerary: { ...trip.itinerary, [date]: nextItems } })
  }
  function saveCoord(itemId, coord) {
    saveDay((trip.itinerary?.[date] || []).map(x => x.id === itemId ? { ...x, lat: coord.lat, lng: coord.lng } : x))
  }
  function reorder(fromIdx, toIdx) {
    if (fromIdx === toIdx) return
    saveDay(moveItem(items, fromIdx, toIdx))
    setSortMsg('')
  }
  function sortByRoute() {
    if (located.length < 2) { setSortMsg('至少要有兩個已定位的站，才能順路排序。'); return }
    saveDay(nearestNeighborOrder(items, homeCoord))
    setSortMsg(unlocated.length
      ? `排好了 ♡ 還沒定位的 ${unlocated.length} 站先放在最後，定位後可以再排一次。`
      : homeCoord
        ? '排好了 ♡ 從住宿出發，依最近的順序走，最後回住宿。'
        : '排好了 ♡ 以第一站為起點，依最近的順序走。')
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
      saveDay((trip.itinerary?.[date] || []).map(x => updates[x.id] ? { ...x, ...updates[x.id] } : x))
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

  // 相鄰兩站交通列（住宿段也共用）
  const renderLeg = (from, to) => {
    const leg = legEstimate(itemCoord(from), itemCoord(to))
    return <div className="map-leg">
      <span className="map-leg-line"/>
      {leg
        ? <span className="map-leg-info">{formatKm(leg.km)} · <Footprints size={12}/> 步行約 {leg.walkMin} 分 · <TrainFront size={12}/> 大眾運輸約 {leg.transitMin} 分</span>
        : <span className="map-leg-info">尚未定位，無法估算距離</span>}
      <a className="maps-link" href={transitDirectionsUrl(from, to)} target="_blank" rel="noreferrer">查電車路線 <ExternalLink size={11}/></a>
    </div>
  }
  // 住宿卡（出發/回住宿）：不參與拖拉排序
  const homeCard = kind => home && (
    <div
      ref={kind === 'start' ? el => { if (el) cardRefs.current.set(LODGING_ID, el); else cardRefs.current.delete(LODGING_ID) } : undefined}
      className={`map-card map-card-home${selectedId === LODGING_ID ? ' selected' : ''}`}
      onClick={() => selectFromCard(home)}>
      <span className="map-card-home-icon"><House size={17}/></span>
      <div className="map-card-body">
        <b>{kind === 'start' ? `從${home.title}出發` : `回${home.title}`}{!homeCoord && <small className="unpinned-tag">尚未定位</small>}</b>
        {home.address && <small className="item-address">{home.address}</small>}
        {home.note && <small className="map-card-meta">{home.note}</small>}
        <div className="item-actions" onClick={e => e.stopPropagation()}>
          <button type="button" className="mini-btn" onClick={() => showBig(bigTextOf(home))}><Type size={12}/> 給店員看</button>
          <a className="mini-btn" href={mapsDirectionsUrl(home)} target="_blank" rel="noreferrer">導航回住宿 <ExternalLink size={11}/></a>
        </div>
      </div>
    </div>
  )

  return <>
    <div className="page-heading"><div><div className="eyebrow">OUR PINNED PLACES <span className="heading-hearts">♡ ✦ ♡</span></div><h1>景點地圖</h1><p>選一天，地圖和行程清單一起看；點卡片地圖會跳過去，拖拉可以換順序。</p></div></div>
    <LodgingSettings trip={trip} update={update} showBig={showBig}/>
    <div className="date-strip" style={{ gridTemplateColumns: `repeat(${Math.min(dates.length, 8)},1fr)` }}>
      {dates.map(d => <button key={d} onClick={() => { setDate(d); setSelectedId(null); setSortMsg('') }} className={date === d ? 'date-pill selected' : 'date-pill'}>
        <small>{d === today ? '今天' : `${Number(d.slice(5, 7))}月`}</small><b>{Number(d.slice(8, 10))}</b><span>{weekdayOf(d)}</span>
      </button>)}
    </div>

    <div className="map-layout">
      <div className="trip-map-wrap panel">
        <div ref={mapRef} className="trip-map" aria-label="行程地圖"/>
        {!items.length && !home && <p className="map-hint">這一天還沒有行程項目，先去每日行程或情報收集箱加入吧。</p>}
        {!items.length && home && !homeCoord && <p className="map-hint">住宿還沒座標，在上方「編輯住宿」補上緯度經度，就會出現在地圖上。</p>}
        {!!items.length && !located.length && !homeCoord && <p className="map-hint">這一天的項目還沒有座標，按下方「自動定位」就會出現在地圖上。</p>}
        {routeCoords.length > 1 && <p className="map-hint">{routeLine ? '粉色實線是步行路線估算，搭電車請看清單裡的「查電車路線」。' : '粉色虛線連接各站順序。'}{homeCoord ? '橘色房子是住宿，每天從這裡出發、回來。' : ''}</p>}
      </div>

      <div className="panel map-day-list">
        <div className="map-list-head">
          <h3>{shortDate(date)} 的行程順序</h3>
          {!!items.length && <button type="button" className="mini-btn" onClick={sortByRoute}><Route size={12}/> 順路排序</button>}
        </div>
        {sortMsg && <p className="form-hint">{sortMsg}</p>}
        {!items.length && !home && <p className="form-hint">這一天還沒有安排。</p>}
        <div className="map-card-list">
          {homeCard('start')}
          {home && items.length > 0 && renderLeg(home, items[0])}
          {items.map((it, i) => {
            const CatIcon = CATEGORY_ICONS[it.category] || MapPin
            const next = items[i + 1]
            return <Fragment key={it.id}>
              <div
                ref={el => { if (el) cardRefs.current.set(it.id, el); else cardRefs.current.delete(it.id) }}
                className={`map-card${it.id === selectedId ? ' selected' : ''}${dragOverIdx === i && dragIdx !== null && dragIdx !== i ? ' drag-over' : ''}${dragIdx === i ? ' dragging' : ''}`}
                onClick={() => selectFromCard(it)}
                onDragOver={e => { if (dragIdx !== null) { e.preventDefault(); setDragOverIdx(i) } }}
                onDrop={e => { e.preventDefault(); if (dragIdx !== null) reorder(dragIdx, i); setDragIdx(null); setDragOverIdx(null) }}
              >
                <span className="map-card-grip" title="拖拉排序" draggable
                  onDragStart={e => { setDragIdx(i); e.dataTransfer.effectAllowed = 'move' }}
                  onDragEnd={() => { setDragIdx(null); setDragOverIdx(null) }}
                  onClick={e => e.stopPropagation()}><GripVertical size={16}/></span>
                <span className="travel-row-num">{i + 1}</span>
                {it.image
                  ? <img className="map-card-thumb" src={it.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.display = 'none' }}/>
                  : <span className="map-card-thumb map-card-thumb-icon"><CatIcon size={20}/></span>}
                <div className="map-card-body">
                  <b>{it.title}{!itemCoord(it) && <small className="unpinned-tag">尚未定位</small>}</b>
                  <small className="map-card-meta">{[it.time, it.area].filter(Boolean).join(' · ')}</small>
                  {it.address && <small className="item-address">{it.address}</small>}
                  <div className="item-actions" onClick={e => e.stopPropagation()}>
                    <button type="button" className="mini-btn" onClick={() => showBig(bigTextOf(it))}><Type size={12}/> 給店員看</button>
                    <a className="mini-btn" href={mapsDirectionsUrl(it)} target="_blank" rel="noreferrer">導航 <ExternalLink size={11}/></a>
                  </div>
                </div>
                <span className="map-card-move" onClick={e => e.stopPropagation()}>
                  <button type="button" className="icon-button" aria-label="上移" disabled={i === 0} onClick={() => reorder(i, i - 1)}><ChevronUp size={15}/></button>
                  <button type="button" className="icon-button" aria-label="下移" disabled={i === items.length - 1} onClick={() => reorder(i, i + 1)}><ChevronDown size={15}/></button>
                </span>
              </div>
              {next && renderLeg(it, next)}
            </Fragment>
          })}
          {home && items.length > 0 && renderLeg(items[items.length - 1], home)}
          {home && items.length > 0 && homeCard('end')}
        </div>
        {!!items.length && <p className="form-hint">拖拉左邊把手或用上下箭頭換順序{home ? '（住宿固定在頭尾，不用拖）' : ''}；交通時間是估算，實際班次以查電車路線為準。</p>}
      </div>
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

    <div className="section-title"><div><div className="eyebrow">PLACES TO VISIT</div><h2>候選地點</h2></div><span className="muted">{totalPlaces} PLACES</span></div>
    {groups.map(([area, list]) => <div className="place-group" key={area}><h3 className="place-group-title">{area}<span>{list.length}</span></h3>
      <div className="place-list">{list.map(place => <div className="place-row panel" key={place.id}><MapPin size={17}/>
        <div className="place-body"><b>{place.name || place.title}</b>{place.address && <small className="item-address">{place.address}</small>}</div>
        <button className="icon-button" title="給店員看" aria-label="給店員看大字" onClick={() => showBig(bigTextOf(place))}><Type size={15}/></button>
        <a className="maps-link" href={mapsSearchUrl(place)} target="_blank" rel="noreferrer">Google Maps <ExternalLink size={11}/></a>
        <button className="icon-button" title="刪除這個候選地點" aria-label="刪除候選地點" onClick={() => update(withDeletedSeedIds({ ...trip, places: (trip.places || []).filter(x => x.id !== place.id) }, place.id))}><Trash2 size={15}/></button>
      </div>)}</div></div>)}
    {!totalPlaces && <div className="empty-state panel">這個行程還沒有候選地點，先去情報收集箱收藏吧。</div>}
    <p className="fine-print"><Sparkles size={12}/> 地圖圖磚來自 OpenStreetMap，座標查詢使用 Nominatim，步行路線使用 OSRM；查不到的地址可以手動貼 Google Maps 連結補上。</p>
  </>
}
function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}
