import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import {
  CalendarDays, CloudSun, MapPinned, Link2, Wallet, Heart, House,
  Menu, Plus, Trash2, ExternalLink, LogIn, LogOut, Sparkles, Plane,
  MapPin, Clock3, Users, RefreshCw, X, CheckCircle2, Pencil, Camera, ShieldCheck, Lock, UserPlus, Copy,
  Luggage, Navigation, Type, ImagePlus, UtensilsCrossed, ShoppingBag, CakeSlice, Ticket, TrainFront, Landmark, ChevronLeft, BookOpen, BookmarkPlus, Upload, Store
} from 'lucide-react'
import { hasSupabase, supabase, signInWithGoogle, signOut } from './lib/supabase'
import { LAMB_IMAGE } from './lib/lamb-image'
import { loadWorkspace, saveWorkspace, loadLocal, setActivePref } from './lib/storage'
import { defaultDateForLink, defaultTimeForCategory, findAddedDate, addLinkToItinerary, isGuideLink, guideNoteFromLink, isGuideNote, isConvenienceNote, moveGuidesToNotes } from './lib/inbox'
import { parseImportBatch, previewImport, applyImportBatch, formatRating } from './lib/import-batch'
import { displayName, effectiveMemberIds, approveMember, removeMember, likedByIds, legacyLikeNames, toggleLikedBy, likeProgress, resolvePersonKey, expensePeople } from './lib/members'
import { TOKYO_TRIP_ID, tripDates, createTrip, activeTrip, setActiveTrip, addTrip, updateTrip as replaceTrip, deleteTrip } from './lib/trips'
import { Packing, TravelMode, BigTextOverlay, bigTextOf, resizeImageFile, todayLocal } from './extras'
const TripMap = lazy(() => import('./trip-map').then(m => ({ default: m.TripMap })))
import { normalizeRate, expenseCurrency, expenseTWD, formatMoney, formatTWD, formatExpense, countdownLabel, mapsDirectionsUrl, lodgingPlace, computeSettlements, expenseTotals, splitTextLinks, canShowBigText, timeOrderWarning } from './lib/features'
import { findSpotImage, needsSpotImage, applyImageResult } from './lib/spot-images'
import { detectMultiPlace, rowsToText, textToRows, splitLink } from './lib/split-places'
import { withDeletedSeedIds } from './lib/seed'
import { COUNTRIES, countryOf } from './lib/countries'

const allNav = [
  ['home','首頁',House],['itinerary','行程',CalendarDays],['travel','旅途',Navigation],['weather','天氣',CloudSun],
  ['inbox','收集箱',Link2],['map','地圖',MapPinned],['expenses','記帳',Wallet],['packing','行李',Luggage],['notes','備忘',Heart]
]
const CATEGORY_ICONS = { '景點': Landmark, '餐廳': UtensilsCrossed, '甜點': CakeSlice, '購物': ShoppingBag, '體驗': Ticket, '交通': TrainFront, '攻略': BookOpen, '其他': Sparkles }
const linkCategories = ['景點', '餐廳', '甜點', '購物', '體驗', '交通', '攻略', '其他']
const uid = () => crypto.randomUUID?.() || String(Date.now() + Math.random())
const WEEKDAYS = ['日','一','二','三','四','五','六']
const weekdayOf = d => WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]
const monthOf = d => ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][Number(d.slice(5,7))-1]
const shortDate = d => `${Number(d.slice(5,7))}/${Number(d.slice(8,10))}`
const rangeLabel = trip => `${trip.startDate.replaceAll('-','.')} — ${trip.endDate.replaceAll('-','.')}`
const AVATAR_CHOICES = ['🐰','🐻','🐱','🐶','🦊','🐼','🐨','🐸','🐷','🐥','🦄','🐹','🌸','🍓','🍑','⭐','🌙','🎀','🍰','☁️']
const isImageAvatar = avatar => /^(https?:|data:image)/i.test(avatar || '')
// 原創的粉色小羊雲朵標誌（通用幾何圖形繪製，非任何角色圖案）
function LambMark({size=40, className=''}) {
  return <img className={`lamb-mark ${className}`} src={LAMB_IMAGE} width={size} height={size} alt="朋趣粉色小羊" draggable={false}/>
}
function Avatar({profile, size=30, fallback='♡'}) {
  const avatar = profile?.avatar || ''
  if (isImageAvatar(avatar)) return <img className="profile-avatar" style={{width:size,height:size}} src={avatar} alt={profile?.name || ''} referrerPolicy="no-referrer"/>
  return <span className="profile-avatar emoji" style={{width:size,height:size,fontSize:Math.round(size*0.55)}}>{avatar || (profile?.name || fallback).slice(0,1)}</span>
}

// 邀請朋友：複製邀請訊息＋網站連結（clipboard API，失敗時退回舊方法）
async function copyInvite() {
  const text = `來一起玩朋趣！Google 登入、設定名字頭貼，等我同意加入：${window.location.origin}/`
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'; ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch { return false }
  }
}

export default function App() {
  const [page,setPageRaw] = useState('home')
  const pageHistory = useRef([])
  const [canGoBack,setCanGoBack] = useState(false)
  // 返回鍵：記住上一頁，頂欄顯示返回；瀏覽器/手機手勢返回也同步
  function setPage(next) {
    setPageRaw(prev => {
      if (next === prev) return prev
      pageHistory.current.push(prev)
      setCanGoBack(true)
      try { window.history.pushState({ pengquPage: next }, '') } catch { /* ignore */ }
      return next
    })
  }
  function goBack() {
    const prev = pageHistory.current.pop()
    setCanGoBack(pageHistory.current.length > 0)
    setPageRaw(prev || 'home')
  }
  useEffect(() => {
    const onPop = () => {
      const prev = pageHistory.current.pop()
      setCanGoBack(pageHistory.current.length > 0)
      if (prev) setPageRaw(prev)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const [data,setData] = useState(null) // v2 workspace { version, activeTripId, trips }
  const [user,setUser] = useState(null)
  const [toast,setToast] = useState('')
  const [saving,setSaving] = useState(false)
  const [selectedDate,setSelectedDate] = useState(null)
  const [menuOpen,setMenuOpen] = useState(false)
  const [tripForm,setTripForm] = useState(null) // null | { mode:'add' } | { mode:'edit' }
  const [profileOpen,setProfileOpen] = useState(false)
  const [accessOpen,setAccessOpen] = useState(false)
  const [bigText,setBigText] = useState(null)
  const [authChecked,setAuthChecked] = useState(!hasSupabase)
  const [loadError,setLoadError] = useState('')
  const profilePrompted = useRef(false)
  const loadedForUser = useRef(null)
  // 即時同步防覆蓋：儲存中/編輯中先擱置遠端更新，結束後再補抓
  const dataRef = useRef(null)
  const savingRef = useRef(0)
  const pendingRemoteRef = useRef(false)
  const refreshingRef = useRef(false)
  const lastRemoteToastRef = useRef(0)
  useEffect(() => { dataRef.current = data }, [data])

  useEffect(() => {
    if (!hasSupabase) { setData(loadLocal()); return }
    // 雲端模式：先確認登入狀態，未登入不載入任何行程資料
    async function handleSession(sessionUser) {
      setAuthChecked(true)
      if (!sessionUser) { loadedForUser.current = null; setUser(null); setData(null); return }
      if (loadedForUser.current === sessionUser.id) { setUser(sessionUser); return }
      loadedForUser.current = sessionUser.id
      setUser(sessionUser); setData(null); setLoadError('')
      try { setData(await loadWorkspace(sessionUser)) }
      catch(e) { loadedForUser.current = null; setLoadError(e.message || '載入失敗，請重新整理再試一次') }
    }
    supabase.auth.getSession().then(({data}) => handleSession(data.session?.user || null))
    const { data: listener } = supabase.auth.onAuthStateChange((_event,session) => handleSession(session?.user || null))
    return () => listener.subscription.unsubscribe()
  }, [])
  useEffect(() => { if (toast) { const t=setTimeout(()=>setToast(''),2800); return ()=>clearTimeout(t) } },[toast])
  // 每個按鈕按下都有小愛心/閃亮爆發回饋（尊重 prefers-reduced-motion）
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const glyphs = ['♡','♥','✦','♡']
    function onClick(e) {
      const btn = e.target.closest?.('button, .avatar-choice, .access-check')
      if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true') return
      const rect = btn.getBoundingClientRect()
      const cx = e.clientX || rect.left + rect.width / 2
      const cy = e.clientY || rect.top + rect.height / 2
      const big = btn.classList.contains('primary-btn') || btn.classList.contains('like-btn')
      const count = big ? 7 : 4
      for (let i = 0; i < count; i++) {
        const el = document.createElement('span')
        el.className = 'burst-particle'
        el.textContent = glyphs[i % glyphs.length]
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6
        const dist = (big ? 34 : 24) + Math.random() * 18
        el.style.left = `${cx}px`; el.style.top = `${cy}px`
        el.style.setProperty('--dx', `${Math.cos(angle) * dist}px`)
        el.style.setProperty('--dy', `${Math.sin(angle) * dist - 14}px`)
        el.style.setProperty('--rot', `${(Math.random() * 70 - 35).toFixed(0)}deg`)
        el.style.fontSize = `${11 + Math.random() * 8}px`
        document.body.appendChild(el)
        setTimeout(() => el.remove(), 750)
      }
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  const trip = data ? activeTrip(data) : null
  const dates = useMemo(() => (trip ? tripDates(trip) : []), [trip?.id, trip?.startDate, trip?.endDate])
  const isTokyo = trip?.id === TOKYO_TRIP_ID
  const nav = allNav
  const profiles = data?.profiles || {}
  const myProfile = user ? profiles[user.id] : null
  const isAdmin = !hasSupabase || Boolean(data?.isAdmin)
  const canManageAccess = isAdmin && !data?.legacy
  // 正式成員：同意加入的人（memberIds ∪ access ∪ 管理員）；本機預覽模式自己就是成員
  const memberIds = trip
    ? (hasSupabase ? effectiveMemberIds(trip, data?.access || {}, profiles)
      : (trip.memberIds?.length ? trip.memberIds : ['local-me']))
    : []
  const memberProfiles = hasSupabase ? profiles : { ...profiles, 'local-me': profiles['local-me'] || { name: '我', nickname: '', avatar: '🐰' } }
  const memberNames = memberIds.map(id => displayName(memberProfiles[id], '成員'))
  // 即時同步：訂閱 trips 變更＋45 秒輪詢備援；絕不覆蓋未存的本機編輯
  const modalOpen = Boolean(tripForm || profileOpen || accessOpen || bigText)
  async function refreshRemote() {
    if (!hasSupabase || !user || dataRef.current?.legacy || refreshingRef.current) return
    const editing = modalOpen || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')
    if (savingRef.current > 0 || editing) { pendingRemoteRef.current = true; return }
    refreshingRef.current = true
    try {
      const remote = await loadWorkspace(user)
      const local = dataRef.current
      if (!local) return
      const visible = w => JSON.stringify({ trips: w.trips, profiles: w.profiles, access: w.access, isAdmin: w.isAdmin })
      if (visible(remote) === visible(local)) return // 自己儲存的回音，什麼都不做
      const tripsChanged = JSON.stringify(remote.trips) !== JSON.stringify(local.trips)
      const keepActive = remote.trips.some(t => t.id === local.activeTripId) ? local.activeTripId : remote.activeTripId
      setData({ ...remote, activeTripId: keepActive })
      if (tripsChanged && Date.now() - lastRemoteToastRef.current > 10000) {
        lastRemoteToastRef.current = Date.now()
        setToast('行程已更新')
      }
    } catch { /* 暫時抓不到就等下次輪詢，不打擾使用者 */ }
    finally { refreshingRef.current = false }
  }
  const refreshRef = useRef(refreshRemote)
  refreshRef.current = refreshRemote
  useEffect(() => {
    if (!hasSupabase || !user || !data || data.legacy) return
    const channel = supabase.channel('pengqu-trips')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, () => refreshRef.current())
      .subscribe()
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refreshRef.current() }, 45000)
    const onFocusOut = () => setTimeout(() => { if (pendingRemoteRef.current) { pendingRemoteRef.current = false; refreshRef.current() } }, 300)
    document.addEventListener('focusout', onFocusOut)
    return () => { supabase.removeChannel(channel); clearInterval(timer); document.removeEventListener('focusout', onFocusOut) }
  }, [user?.id, !!data, data?.legacy])
  // 彈窗關閉後補抓擱置的遠端更新
  useEffect(() => {
    if (!modalOpen && pendingRemoteRef.current) { pendingRemoteRef.current = false; refreshRef.current() }
  }, [modalOpen])

  // 第一次登入還沒設定名字時，自動跳出設定視窗（只跳一次，可關閉）
  useEffect(() => {
    if (user && data && !profiles[user.id]?.name && !profilePrompted.current) {
      profilePrompted.current = true
      setProfileOpen(true)
    }
  }, [user?.id, !!data])

  // 管理員永遠是自己行程的成員：舊行程還沒寫 memberIds 時補上一次
  const ensuredMemberRef = useRef(false)
  useEffect(() => {
    if (!user || !data || data.legacy || !data.isAdmin || ensuredMemberRef.current) return
    if (data.trips.every(t => (t.memberIds || []).includes(user.id))) return
    ensuredMemberRef.current = true
    update({ ...data, trips: data.trips.map(t => ({ ...t, memberIds: approveMember(t.memberIds, user.id) })) })
  }, [user?.id, data])

  // 切換行程（或改日期）時，選取日重置為該行程第一天
  useEffect(() => {
    if (dates.length && !dates.includes(selectedDate)) setSelectedDate(dates[0])
  }, [trip?.id, dates.join(',')])

  async function update(next) {
    setData(next)
    savingRef.current += 1; setSaving(true)
    try { await saveWorkspace(next, user); setToast(hasSupabase ? '已儲存' : '已存本機') }
    catch(e) { setToast(`儲存失敗：${e.message}`) }
    finally {
      savingRef.current -= 1
      if (savingRef.current === 0) setSaving(false)
      if (savingRef.current === 0 && pendingRemoteRef.current) { pendingRemoteRef.current = false; refreshRef.current() }
    }
  }
  function updateCurrentTrip(nextTrip) { update(replaceTrip(data, trip.id, nextTrip)) }

  function switchTrip(tripId) {
    const next = setActiveTrip(data, tripId)
    const nextTrip = activeTrip(next)
    setData(next)
    setActivePref(user?.id, tripId)
    setSelectedDate(tripDates(nextTrip)[0] || null)
        setMenuOpen(false)
  }
  function handleCreateTrip(values) {
    const newTrip = createTrip({ ...values, creatorId: user?.id || 'local-me' }, uid())
    update(addTrip(data, newTrip))
    setSelectedDate(newTrip.startDate)
    setPage('itinerary')
    setTripForm(null)
    setMenuOpen(false)
    setToast(`已新增行程「${newTrip.title}」`)
  }
  function handleEditTrip(values) {
    updateCurrentTrip({
      ...trip,
      title: values.title.trim(),
      subtitle: values.subtitle.trim(),
      destination: values.destination.trim(),
      country: values.country,
      // 改國家：匯率換成新國家近似值（已記帳不轉換，舊幣別用近似匯率結算）
      exchangeRate: values.country !== trip.country ? countryOf(values.country).defaultExchangeRate : trip.exchangeRate,
      startDate: values.startDate,
      endDate: values.endDate
    })
    setTripForm(null)
    setToast('行程資料已更新')
  }
  function handleSaveProfile(profile) {
    update({ ...data, profiles: { ...profiles, [user.id]: { ...profiles[user.id], ...profile } } })
    setProfileOpen(false)
    setToast('已儲存')
  }
  function handleDeleteTrip() {
    if (data.trips.length <= 1) { setToast('至少要保留一個行程'); return }
    if (!window.confirm(`確定要刪除行程「${trip.title}」嗎？裡面的行程、情報、記帳和備忘都會一起刪除，無法復原。`)) return
    const next = deleteTrip(data, trip.id)
    update(next)
    setSelectedDate(tripDates(activeTrip(next))[0] || null)
    setPage('home')
    setMenuOpen(false)
  }

  async function inviteFriends() {
    const ok = await copyInvite()
    setToast(ok ? '邀請已複製' : '複製失敗，直接傳連結也可以')
  }
  async function login() {
    try { await signInWithGoogle() } catch(e) { setToast(e.message) }
  }

  if (hasSupabase && authChecked && !user) return <div className="login-screen">
    <span className="login-cloud c1"/><span className="login-cloud c2"/><span className="login-cloud c3"/>
    <span className="login-sparkle s1">✦</span><span className="login-sparkle s2">♡</span><span className="login-sparkle s3">✦</span>
    <div className="login-card panel">
      <div className="brand-mark login-mark"><LambMark size={56}/></div>
      <div className="eyebrow">朋趣 · PENGQU</div>
      <h1>朋友一起玩</h1>
      <p>登入、設定名字頭貼，等管理員同意加入。</p>
      <button className="primary-btn login-google" onClick={login}><LogIn size={16}/> 用 Google 登入</button>
      {toast&&<p className="form-error">{toast}</p>}
    </div>
  </div>
  if (!data) return <div className="loading">{loadError
    ? <div className="login-card panel"><h3>載入失敗</h3><p>{loadError}</p><button className="primary-btn" onClick={()=>window.location.reload()}>重新整理</button></div>
    : <div className="loading-inner"><LambMark size={84} className="loading-lamb"/><p>載入中…</p></div>}</div>
  if (!trip) return <div className="login-screen">
    <span className="login-cloud c1"/><span className="login-cloud c2"/><span className="login-cloud c3"/>
    <span className="login-sparkle s1">✦</span><span className="login-sparkle s2">♡</span><span className="login-sparkle s3">✦</span>
    <div className="login-card panel">
      <div className="brand-mark login-mark"><LambMark size={56}/></div>
      <div className="eyebrow">朋趣 · PENGQU</div>
      <h1>{isAdmin ? '還沒有行程' : '尚未開放'}</h1>
      <p>{isAdmin ? '新增第一個行程吧。' : '先設定名字頭貼，等管理員同意加入。'}</p>
      <div className="empty-actions">
        {user&&<button className="profile-btn" onClick={()=>setProfileOpen(true)}><Avatar profile={myProfile} size={26}/><span>{myProfile?.name ? displayName(myProfile) : '設定名字'}</span></button>}
        {isAdmin&&<button className="primary-btn" onClick={()=>setTripForm({mode:'add'})}><Plus size={15}/> 新增行程</button>}
        {user&&<button className="login-btn" onClick={()=>signOut()}><LogOut size={15}/> 登出</button>}
      </div>
    </div>
    {tripForm&&<TripFormModal mode="add" initial={null} onClose={()=>setTripForm(null)} onSubmit={handleCreateTrip}/>}
    {profileOpen&&user&&<ProfileModal user={user} initial={myProfile} onClose={()=>setProfileOpen(false)} onSubmit={handleSaveProfile}/>}
    {toast&&<div className="toast"><CheckCircle2 size={16}/>{toast}</div>}
  </div>

  const currentNav = nav.find(n=>n[0]===page)
  const title = currentNav?.[1] || '首頁'

  return <div className="app-shell">
    <aside className={`sidebar ${menuOpen?'open':''}`}>
      <div className="brand"><div className="brand-mark"><LambMark size={42}/></div><div><b>朋趣</b><small>{trip.title}</small></div><button className="mobile-close" onClick={()=>setMenuOpen(false)}><X size={18}/></button></div>
      <div className="trip-switcher">
        <label>目前行程
          <select value={trip.id} onChange={e=>switchTrip(e.target.value)} aria-label="切換行程">
            {data.trips.map(t=><option key={t.id} value={t.id}>{countryOf(t.country).flag} {t.title}（{shortDate(t.startDate)}–{shortDate(t.endDate)}）</option>)}
          </select>
        </label>
        {isAdmin&&<div className="trip-switcher-actions">
          <button type="button" onClick={()=>setTripForm({mode:'add'})}><Plus size={13}/> 新增行程</button>
          <button type="button" onClick={()=>setTripForm({mode:'edit'})}><Pencil size={12}/> 編輯</button>
          <button type="button" onClick={handleDeleteTrip} disabled={data.trips.length<=1} title={data.trips.length<=1?'至少保留一個行程':'刪除目前行程'}><Trash2 size={12}/> 刪除</button>
        </div>}
        {canManageAccess&&<button type="button" className="access-btn" onClick={()=>{setAccessOpen(true);setMenuOpen(false)}}><ShieldCheck size={13}/> 成員權限</button>}
        <button type="button" className="access-btn invite-btn" onClick={inviteFriends}><UserPlus size={13}/> 邀請朋友</button>
      </div>
      <div className="trip-chip"><span className="chip-dot"/> {countryOf(trip.country).flag} {countryOf(trip.country).name} · {rangeLabel(trip)}{trip.destination?` · ${trip.destination}`:''}</div>
      <nav>{nav.map(([id,label,Icon])=><button key={id} className={page===id?'nav-item active':'nav-item'} onClick={()=>{setPage(id);setMenuOpen(false)}}><Icon size={18}/><span>{label}</span>{page===id&&<i/>}</button>)}</nav>
      <div className="sidebar-bottom">
        <div className="travelers"><Users size={16}/><span>TRAVEL BUDDIES</span></div>
        <div className="profile-list">{memberIds.map(id=><div className="profile-chip" key={id}><Avatar profile={memberProfiles[id]} size={28}/><span>{displayName(memberProfiles[id],'成員')}{id===user?.id?'（你）':''}</span></div>)}</div>
        <p>{memberNames.join('・')}的旅行{memberIds.length<=1?<><br/>邀朋友登入後，在「成員權限」同意加入。</>:null}</p>
        <p className="install-hint">瀏覽器選單「加入主畫面」＝ App</p>
      </div>
    </aside>
    {menuOpen&&<div className="scrim" onClick={()=>setMenuOpen(false)}/>}
    <main className="main">
      <header className="topbar">{(canGoBack||page!=='home')&&<button type="button" className="back-btn" onClick={goBack} aria-label="返回上一頁"><ChevronLeft size={20}/><span>返回</span></button>}<button className="hamburger" onClick={()=>setMenuOpen(true)}><Menu/></button><div className="crumb">{(trip.destination||trip.title).toUpperCase()} / <b>{title.toUpperCase()}</b></div><div className="top-actions"><span className="sync-status" role="status"><span/> {saving?'儲存中…':hasSupabase?'雲端模式':'本機預覽'}</span>{user?<><button className="profile-btn" onClick={()=>setProfileOpen(true)} title="編輯名字和頭貼"><Avatar profile={myProfile} size={26}/><span>{myProfile?.name ? displayName(myProfile) : '設定名字'}</span></button><button className="login-btn logout-btn" onClick={()=>signOut()} aria-label="登出"><LogOut size={15}/><span>登出</span></button></>:<button className="login-btn" onClick={login}><LogIn size={15}/> Google 登入</button>}</div></header>
      <div className="content page-enter" key={`${trip.id}-${page}`}>
        {page==='home'&&<Home trip={trip} dates={dates} setPage={setPage} update={updateCurrentTrip} memberIds={memberIds} profiles={memberProfiles}/>}
        {page==='itinerary'&&<Itinerary trip={trip} update={updateCurrentTrip} dates={dates} selectedDate={selectedDate||dates[0]} setSelectedDate={setSelectedDate} showBig={d=>setBigText({...d,country:trip.country})} notify={setToast} saving={saving}/>}
        {page==='travel'&&<TravelMode trip={trip} dates={dates} showBig={d=>setBigText({...d,country:trip.country})} setPage={setPage}/>}
        {page==='weather'&&<Weather trip={trip}/>}
        {page==='inbox'&&<Inbox trip={trip} update={updateCurrentTrip} dates={dates} showBig={d=>setBigText({...d,country:trip.country})} userId={user?.id || (hasSupabase ? null : 'local-me')} memberIds={memberIds} profiles={memberProfiles} notify={setToast} canImport={isAdmin} saving={saving}/>}
        {page==='map'&&<Suspense fallback={<div className="panel empty-state">地圖載入中…</div>}><TripMap trip={trip} update={updateCurrentTrip} dates={dates} showBig={d=>setBigText({...d,country:trip.country})}/></Suspense>}
        {page==='expenses'&&<Expenses trip={trip} update={updateCurrentTrip} memberIds={memberIds} profiles={memberProfiles} userId={user?.id || (hasSupabase ? null : 'local-me')} notify={setToast} saving={saving}/>}
        {page==='packing'&&<Packing trip={trip} update={updateCurrentTrip} userId={user?.id || (hasSupabase ? null : 'local-me')} profiles={memberProfiles} memberIds={memberIds}/>}
        {page==='notes'&&<Notes trip={trip} update={updateCurrentTrip} notify={setToast} saving={saving}/>}
      </div>
      <footer>MADE WITH LOVE ♡ &nbsp; 朋趣 PENGQU</footer>
    </main>
    <nav className="bottom-nav" aria-label="主要導覽">
      {[['home','首頁',House],['itinerary','行程',CalendarDays],['inbox','收集箱',Link2],['expenses','記帳',Wallet]].map(([id,label,Icon])=>
        <button key={id} className={page===id?'bottom-nav-item active':'bottom-nav-item'} onClick={()=>{setPage(id);setMenuOpen(false)}} aria-current={page===id?'page':undefined}>
          <span className="bottom-nav-icon"><Icon size={21}/></span><span>{label}</span>
        </button>)}
    </nav>
    {tripForm&&<TripFormModal
      mode={tripForm.mode}
      initial={tripForm.mode==='edit' ? trip : null}
      onClose={()=>setTripForm(null)}
      onSubmit={tripForm.mode==='edit' ? handleEditTrip : handleCreateTrip}
    />}
    {profileOpen&&user&&<ProfileModal
      user={user}
      initial={myProfile}
      onClose={()=>setProfileOpen(false)}
      onSubmit={handleSaveProfile}
    />}
    {accessOpen&&canManageAccess&&<AccessModal
      trips={data.trips}
      profiles={profiles}
      access={data.access || {}}
      myId={user?.id}
      onClose={()=>setAccessOpen(false)}
      onSubmit={(nextAccess,nextTrips)=>{ update({ ...data, access: nextAccess, trips: nextTrips }); setAccessOpen(false); setToast('成員已更新') }}
    />}
    <BigTextOverlay data={bigText} onClose={()=>setBigText(null)}/>
    {toast&&<div className="toast"><CheckCircle2 size={16}/>{toast}</div>}
  </div>
}

function AccessModal({trips,profiles,access,myId,onClose,onSubmit}) {
  // 核准制：朋友登入建好檔案後出現在這裡，管理員同意加入才成為正式成員。
  // 狀態以「每個行程的正式成員集合」為準，儲存時 memberIds 與 trip_access 同步更新。
  const [memberMap,setMemberMap] = useState(() => {
    const init = {}
    for (const trip of trips) init[trip.id] = new Set(effectiveMemberIds(trip, access, profiles))
    return init
  })
  const [inviteCopied,setInviteCopied] = useState(false)
  async function inviteFromModal() {
    const ok = await copyInvite()
    setInviteCopied(ok)
    if (ok) setTimeout(()=>setInviteCopied(false), 3000)
  }
  function setJoined(tripId,userId,joined) {
    setMemberMap(prev => {
      const next = new Set(prev[tripId] || [])
      if (joined) next.add(userId); else next.delete(userId)
      if (myId) next.add(myId) // 管理員永遠是自己行程的成員
      return { ...prev, [tripId]: next }
    })
  }
  function submit(e) {
    e.preventDefault()
    const nextTrips = trips.map(trip => ({ ...trip, memberIds: [...(memberMap[trip.id] || [])] }))
    const nextAccess = { ...access }
    for (const id of Object.keys(profiles)) {
      if (id === myId || profiles[id]?.isAdmin) continue
      nextAccess[id] = trips.filter(trip => memberMap[trip.id]?.has(id)).map(trip => trip.id)
    }
    onSubmit(nextAccess, nextTrips)
  }
  const personRow = (id, trip) => {
    const profile = profiles[id] || {}
    const joined = memberMap[trip.id]?.has(id)
    const isMe = id === myId || profile.isAdmin
    return <div className="access-member" key={`${trip.id}-${id}`}>
      <div className="access-member-head">
        <Avatar profile={profile} size={40}/>
        <div className="access-person-info">
          <b>{displayName(profile)}{profile.nickname && profile.name ? <span className="access-real-name">（{profile.name}）</span> : null}{isMe ? ' · 管理員' : ''}</b>
          <small>{profile.email || '（沒有 email）'}</small>
        </div>
        {isMe
          ? <span className="access-joined-badge">成員</span>
          : joined
            ? <button type="button" className="outline-btn access-remove-btn" onClick={()=>setJoined(trip.id,id,false)}>移除</button>
            : <button type="button" className="primary-btn access-approve-btn" onClick={()=>setJoined(trip.id,id,true)}><UserPlus size={14}/> 同意加入</button>}
      </div>
    </div>
  }
  const otherIds = Object.keys(profiles).filter(id => id !== myId && !profiles[id]?.isAdmin)
  return <div className="modal-scrim" onClick={onClose}>
    <form className="modal panel access-modal" onClick={e=>e.stopPropagation()} onSubmit={submit}>
      <div className="panel-head"><div><div className="eyebrow">MEMBERS</div><h3>成員權限</h3></div><button type="button" className="icon-button" onClick={onClose} aria-label="關閉"><X size={17}/></button></div>
      <p className="form-hint">朋友登入後會出現在下面。同意加入，她才看得到行程。</p>
      {trips.map(trip => {
        const joinedIds = [...(memberMap[trip.id] || [])]
        const pendingIds = otherIds.filter(id => !memberMap[trip.id]?.has(id))
        return <div className="access-trip-section" key={trip.id}>
          <div className="access-trip-head"><b>{trip.title}</b><small>{shortDate(trip.startDate)}–{shortDate(trip.endDate)} · {joinedIds.length} 位成員</small></div>
          <div className="access-group-label">成員</div>
          {joinedIds.map(id => personRow(id, trip))}
          <div className="access-group-label">待同意</div>
          {pendingIds.length
            ? pendingIds.map(id => personRow(id, trip))
            : <p className="form-hint">{otherIds.length ? '沒有待同意的人。' : '還沒人登入，先傳邀請給朋友。'}</p>}
        </div>
      })}
      <div className="empty-invite"><button type="button" className="outline-btn" onClick={inviteFromModal}><Copy size={14}/> {inviteCopied ? '已複製' : '複製邀請'}</button></div>
      <div className="modal-actions">
        <button type="button" className="outline-btn" onClick={onClose}>取消</button>
        <button type="submit" className="primary-btn"><Lock size={14}/> 儲存</button>
      </div>
    </form>
  </div>
}

function ProfileModal({user,initial,onClose,onSubmit}) {
  const googleName = user.user_metadata?.full_name || user.user_metadata?.name || ''
  const googleAvatar = user.user_metadata?.avatar_url || user.user_metadata?.picture || ''
  const [name,setName] = useState(initial?.name || googleName)
  const [nickname,setNickname] = useState(initial?.nickname || '')
  const [avatar,setAvatar] = useState(initial?.avatar || '🐰')
  const [error,setError] = useState('')
  function submit(e) {
    e.preventDefault()
    if (!name.trim()) { setError('請填名字'); return }
    onSubmit({ name: name.trim().slice(0,30), nickname: nickname.trim().slice(0,20), avatar })
  }
  function onPhoto(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const img = new Image()
    img.onload = () => {
      // 縮小到 160x160 再存，避免把整包資料撐太大
      const canvas = document.createElement('canvas')
      canvas.width = 160; canvas.height = 160
      const side = Math.min(img.width, img.height)
      canvas.getContext('2d').drawImage(img, (img.width-side)/2, (img.height-side)/2, side, side, 0, 0, 160, 160)
      setAvatar(canvas.toDataURL('image/jpeg', 0.85))
      URL.revokeObjectURL(img.src)
    }
    img.onerror = () => setError('照片讀不到，換一張')
    img.src = URL.createObjectURL(file)
  }
  return <div className="modal-scrim" onClick={onClose}>
    <form className="modal panel profile-modal" onClick={e=>e.stopPropagation()} onSubmit={submit}>
      <div className="panel-head"><div><div className="eyebrow">YOUR PROFILE</div><h3>名字與頭貼</h3></div><button type="button" className="icon-button" onClick={onClose} aria-label="關閉"><X size={17}/></button></div>
      <div className="profile-preview"><Avatar profile={{name,nickname,avatar}} size={84}/><div><b>{nickname.trim() || name.trim() || '你的名字'}</b><small>{name.trim() && nickname.trim() ? name.trim() : '成員名單會顯示這個'}</small></div></div>
      <label>名字<input value={name} onChange={e=>setName(e.target.value)} placeholder="例如：吳小涵" maxLength={30} required/></label>
      <label>暱稱（選填）<input value={nickname} onChange={e=>setNickname(e.target.value)} placeholder="例如：涵涵" maxLength={20}/></label>
      <label className="avatar-label"><Camera size={15}/> 頭貼</label>
      <div className="avatar-grid">
        {AVATAR_CHOICES.map(choice=><button key={choice} type="button" className={avatar===choice?'avatar-choice selected':'avatar-choice'} onClick={()=>setAvatar(choice)} aria-label={`頭貼 ${choice}`}>{choice}</button>)}
        {googleAvatar&&<button type="button" className={avatar===googleAvatar?'avatar-choice photo selected':'avatar-choice photo'} onClick={()=>setAvatar(googleAvatar)} title="用 Google 頭貼"><img src={googleAvatar} alt="Google 頭貼" referrerPolicy="no-referrer"/></button>}
        <label className={isImageAvatar(avatar)&&avatar!==googleAvatar?'avatar-choice photo selected upload':'avatar-choice upload'} title="上傳自己的照片">
          {isImageAvatar(avatar)&&avatar!==googleAvatar?<img src={avatar} alt="上傳的頭貼"/>:<Camera size={18}/>}
          <input type="file" accept="image/*" onChange={onPhoto} hidden/>
        </label>
      </div>
      <p className="form-hint">點右上角頭貼，隨時可改。</p>
      {error&&<p className="form-error">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="outline-btn" onClick={onClose}>先不要</button>
        <button type="submit" className="primary-btn"><CheckCircle2 size={15}/> 儲存</button>
      </div>
    </form>
  </div>
}

function TripFormModal({mode,initial,onClose,onSubmit}) {
  const today = new Date().toISOString().slice(0,10)
  const [form,setForm] = useState({
    title: initial?.title || '',
    subtitle: initial?.subtitle || '',
    destination: initial?.destination || '',
    country: initial?.country || 'JP',
    startDate: initial?.startDate || today,
    endDate: initial?.endDate || today,
  })
  const [error,setError] = useState('')
  function submit(e) {
    e.preventDefault()
    if (!form.title.trim()) { setError('請填行程標題'); return }
    if (!form.startDate || !form.endDate) { setError('請選擇開始與結束日期'); return }
    if (form.endDate < form.startDate) { setError('結束日期不能早於開始日期'); return }
    onSubmit(form)
  }
  return <div className="modal-scrim" onClick={onClose}>
    <form className="modal panel" onClick={e=>e.stopPropagation()} onSubmit={submit}>
      <div className="panel-head"><div><div className="eyebrow">{mode==='edit'?'EDIT TRIP':'NEW TRIP'}</div><h3>{mode==='edit'?'編輯行程':'新增行程'}</h3></div><button type="button" className="icon-button" onClick={onClose} aria-label="關閉"><X size={17}/></button></div>
      <label>行程標題<input value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="例如：京都賞楓之旅" required/></label>
      <label>副標題（選填）<input value={form.subtitle} onChange={e=>setForm({...form,subtitle:e.target.value})} placeholder="例如：OUR AUTUMN TRIP"/></label>
      <label>目的地<input value={form.destination} onChange={e=>setForm({...form,destination:e.target.value})} placeholder="例如：京都"/></label>
      <label>國家<select value={form.country} onChange={e=>setForm({...form,country:e.target.value})} required aria-label="選擇國家">
        {COUNTRIES.map(c=><option key={c.code} value={c.code}>{c.flag} {c.name}（{c.currencySymbol} {c.currency} · {c.languageName}）</option>)}
      </select></label>
      <p className="form-hint">記帳幣別和「給店員看」語言會跟著國家走。{mode==='edit'&&initial&&form.country!==initial.country?'改國家不會轉換已記的帳，舊幣別用近似匯率結算。':''}</p>
      <div className="form-row">
        <label>開始日期<input type="date" value={form.startDate} onChange={e=>setForm({...form,startDate:e.target.value})} required/></label>
        <label>結束日期<input type="date" value={form.endDate} onChange={e=>setForm({...form,endDate:e.target.value})} required/></label>
      </div>
      <p className="form-hint">{mode==='edit'
        ? '改日期不會刪已排項目。成員在「成員權限」管理。'
        : '朋友登入後，在「成員權限」同意加入。'}</p>
      {error&&<p className="form-error">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="outline-btn" onClick={onClose}>取消</button>
        <button type="submit" className="primary-btn"><CheckCircle2 size={15}/> {mode==='edit'?'儲存':'建立'}</button>
      </div>
    </form>
  </div>
}

// 卡片文字中的長網址換成精簡標籤
function LinkifiedText({text}) {
  return <>{splitTextLinks(text).map((p,i)=>p.url
    ?<a key={i} className="inline-link-chip" href={p.url} target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()}>{p.label}</a>
    :<span key={i}>{p.text}</span>)}</>
}

function PageHeading({eyebrow,title,desc,extra}) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow} <span className="heading-hearts">♡ ✦ ♡</span></div><h1>{title}</h1><p>{desc}</p></div>{extra}</div>
}

function Home({trip,dates,setPage,update,memberIds=[],profiles={}}) {
  const memberNames=memberIds.map(id=>displayName(profiles[id],'成員'))
  const count=Object.values(trip.itinerary||{}).flat().length
  const country=countryOf(trip.country)
  const rate=normalizeRate(trip.exchangeRate,country.defaultExchangeRate)
  const totalTWD=(trip.expenses||[]).reduce((s,e)=>s+expenseTWD(e,rate,country.currency),0)
  const isTokyo=trip.id===TOKYO_TRIP_ID
  const [coverError,setCoverError]=useState('')
  // 實用優先：今日/最近行程、集合資訊、記帳結算摘要放最上層
  const today=todayLocal()
  const focusDate=dates.includes(today)?today:(dates.find(d=>d>=today)||dates[dates.length-1])
  const focusItems=trip.itinerary?.[focusDate]||[]
  const focusLabel=focusDate===today?'今日行程':focusDate>today?`最近行程 · ${shortDate(focusDate)}`:`最後一天 · ${shortDate(focusDate)}`
  const homePlace=lodgingPlace(trip.lodging)
  const people=expensePeople(trip.expenses||[],memberIds,profiles,trip.memberUsers||{})
  const settlements=computeSettlements(expenseTotals(trip.expenses||[],people,rate,v=>resolvePersonKey(v,trip.memberUsers||{}),country.currency))
  async function onCover(e){
    const file=e.target.files?.[0]; e.target.value=''
    if(!file)return
    try{ update({...trip,coverImage:await resizeImageFile(file,1200,1.5)}); setCoverError('') }
    catch(err){ setCoverError(err.message) }
  }
  return <><section className={`hero-cover ${trip.coverImage?'has-cover':''}`}>
    {trip.coverImage
      ?<img className="hero-cover-img" src={trip.coverImage} alt={`${trip.title} 封面`}/>
      :<div className="hero-cover-default"><span className="hero-cloud hc1"/><span className="hero-cloud hc2"/><LambMark size={128} className="hero-lamb"/><span className="floating-heart">♡</span><span className="floating-sparkle fs1">✦</span></div>}
    <div className="hero-cover-shade"/>
    <div className="hero-cover-copy">
      <div className="eyebrow hero-eyebrow">{`A LITTLE ESCAPE TO ${country.name}`}</div>
      <h1>{trip.title}</h1>
      <p>{country.flag} {country.name}{trip.destination?` · ${trip.destination}`:''} · {rangeLabel(trip)} · {dates.length} 天</p>
      <div className="hero-tags">
        <span className="hero-countdown">{countdownLabel(trip,todayLocal())}</span>
        {trip.flightInfo&&<span><Plane size={14}/> {trip.flightInfo.outbound.code} · {trip.flightInfo.inbound.code}</span>}
        <span><Users size={14}/> {memberNames.join('・') || '還沒有成員'}</span>
      </div>
    </div>
    <div className="hero-cover-actions">
      <label className="hero-cover-btn"><ImagePlus size={14}/> {trip.coverImage?'換封面':'封面照'}<input type="file" accept="image/*" onChange={onCover} hidden/></label>
      {trip.coverImage&&<button type="button" className="hero-cover-btn" onClick={()=>update({...trip,coverImage:''})}>移除</button>}
    </div>
  </section>
  {coverError&&<p className="form-error">{coverError}</p>}
  <div className="priority-grid">
    <button type="button" className="panel priority-card" onClick={()=>setPage('itinerary')}>
      <span className="eyebrow">TODAY</span><h3>{focusLabel}</h3>
      {focusItems.length?focusItems.slice(0,3).map(it=><p key={it.id}><b>{it.time}</b> {it.title}</p>):<p>這天還沒安排。</p>}
      {focusItems.length>3&&<small>還有 {focusItems.length-3} 個…</small>}
    </button>
    <button type="button" className="panel priority-card" onClick={()=>setPage('map')}>
      <span className="eyebrow">MEET UP</span><h3>集合資訊</h3>
      {trip.flightInfo&&<p><Plane size={14}/> {trip.flightInfo.outbound.code} · {trip.flightInfo.outbound.detail}</p>}
      {homePlace?<p><House size={14}/> {homePlace.title}{homePlace.address?` · ${homePlace.address}`:''}</p>:<p>住宿還沒設定。</p>}
      <small>{rangeLabel(trip)} · {memberNames.join('・')||'還沒有成員'}</small>
    </button>
    <button type="button" className="panel priority-card" onClick={()=>setPage('expenses')}>
      <span className="eyebrow">SETTLEMENT</span><h3>記帳結算</h3>
      <p className="priority-amount">{formatTWD(totalTWD)} <small>總支出（台幣）</small></p>
      {!(trip.expenses||[]).length?<p>還沒記帳。</p>:settlements.length?settlements.slice(0,2).map((t,i)=><p key={i}><b>{t.from}</b> 付給 <b>{t.to}</b> {formatTWD(t.amount)}</p>):<p>已結清。</p>}
    </button>
  </div>
  <div className="section-title"><div><div className="eyebrow">OUR JOURNEY</div><h2>總覽</h2></div><span className="muted">{shortDate(trip.startDate)} — {shortDate(trip.endDate)}</span></div>
  <div className="stats-grid">
    <Stat icon={CalendarDays} label="天數" value={`${dates.length} DAYS`} note={rangeLabel(trip)}/>
    <Stat icon={MapPin} label="行程" value={count} note="個項目"/>
    <Stat icon={Wallet} label="旅費" value={formatTWD(totalTWD)} note="台幣"/>
    <Stat icon={Users} label="夥伴" value={String(memberIds.length).padStart(2,'0')} note={memberNames.join('・') || '邀朋友加入'}/>
  </div>
  <div className="home-grid">
    {trip.flightInfo
      ?<div className="panel"><div className="panel-head"><div><div className="eyebrow">FLIGHT DETAILS</div><h3>航班</h3></div><Plane size={19}/></div><div className="flight-row"><div><small>{trip.flightInfo.outbound.label}</small><b>{trip.flightInfo.outbound.code}</b><span>{trip.flightInfo.outbound.detail}</span></div><div className="flight-line">✈ ─────────</div><div><small>{trip.flightInfo.inbound.label}</small><b>{trip.flightInfo.inbound.code}</b><span>{trip.flightInfo.inbound.detail}</span></div></div></div>
      :<div className="panel"><div className="panel-head"><div><div className="eyebrow">TRIP DETAILS</div><h3>行程</h3></div><MapPin size={19}/></div><div className="flight-row"><div><small>目的地</small><b>{trip.destination||'待定'}</b><span>{rangeLabel(trip)}</span></div><div className="flight-line">♡ ─────────</div><div><small>成員</small><b>{memberIds.length} 人</b><span>{memberNames.join('・')}</span></div></div></div>}
    <div className="panel highlight-panel"><div className="eyebrow">DON'T FORGET</div><h3>提醒</h3>{isTokyo
      ?<><p>1/20 富士山一日遊，出發前看天氣。</p><button className="text-link" onClick={()=>setPage('weather')}>天氣 <span>→</span></button></>
      :<><p>大家都喜歡，就能加入行程。</p><button className="text-link" onClick={()=>setPage('inbox')}>收集箱 <span>→</span></button></>}</div>
  </div>
  <div className="quick-links"><button onClick={()=>setPage('travel')}>旅途模式 <span>→</span></button><button onClick={()=>setPage('itinerary')}>每日行程 <span>→</span></button><button onClick={()=>setPage('packing')}>行李清單 <span>→</span></button><button onClick={()=>setPage('expenses')}>記帳 <span>→</span></button></div>
  </>;
}
function Stat({icon:Icon,label,value,note}) { return <div className="stat-card"><div className="stat-icon"><Icon size={18}/></div><small>{label}</small><b>{value}</b><span>{note}</span></div> }

function Itinerary({trip,update,dates,selectedDate,setSelectedDate,showBig,notify,saving}) {
  const [form,setForm]=useState({time:'上午',title:'',area:'',note:''})
  const [formOpen,setFormOpen]=useState(false)
  const items=trip.itinerary?.[selectedDate]||[]
  const home=lodgingPlace(trip.lodging)
  const lodgingRow=(kind)=>(<div className="timeline-item lodging-timeline-item" key={`lodging-${kind}`}><div className="timeline-dot lodging-dot"/><div className="timeline-time"><House size={13}/>{kind==='start'?'出發':'結束'}</div><div className="timeline-card lodging-timeline-card"><span className="item-thumb item-thumb-icon lodging-thumb"><House size={20}/></span><div className="timeline-card-body"><h4>{kind==='start'?`從${home.title}出發`:`回${home.title}`}</h4>{home.address&&<p className="item-address">{home.address}</p>}{home.note&&<small>{home.note}</small>}<div className="item-actions"><a className="mini-btn" href={mapsDirectionsUrl(home)} target="_blank" rel="noreferrer"><Navigation size={12}/> 導航回住宿</a></div></div></div></div>)
  const theme=trip.dayThemes?.[selectedDate]
  function add(e){
    e.preventDefault();if(!form.title.trim()||saving)return
    if(!dates.includes(selectedDate)&&!window.confirm('日期超出旅行範圍，確定要加入嗎？'))return
    const warn=timeOrderWarning(items,form.time)
    if(warn&&!window.confirm(warn))return
    update({...trip,itinerary:{...trip.itinerary,[selectedDate]:[...items,{...form,id:uid()}]}})
    setForm({time:'上午',title:'',area:'',note:''});setFormOpen(false);notify?.('已加入行程')
  }
  function remove(id){update(withDeletedSeedIds({...trip,itinerary:{...trip.itinerary,[selectedDate]:items.filter(x=>x.id!==id)}},id))}
  return <><PageHeading eyebrow="PLAN YOUR DAYS" title="行程" desc="一天排一兩個區域就好。"/>
    <div className="date-strip" style={{gridTemplateColumns:`repeat(${Math.min(dates.length,8)},1fr)`}}>{dates.map(d=><button key={d} onClick={()=>setSelectedDate(d)} className={selectedDate===d?'date-pill selected':'date-pill'}><small>{monthOf(d)}</small><b>{Number(d.slice(8,10))}</b><span>{weekdayOf(d)}</span></button>)}</div>
    <div className="itinerary-layout"><div className="panel itinerary-panel"><div className="panel-head"><div><div className="eyebrow">{selectedDate.replaceAll('-','.')}</div><h3>{theme?.theme||'Today’s little adventure'} {theme?.status&&<span className={`status-tag ${theme.status==='候選'?'candidate':'confirmed'}`}>{theme.status}</span>}</h3></div><span className="count-badge">{items.length} ITEMS</span></div>
      {items.length===0&&!home?<div className="empty-state">今天沒安排。去收集箱加入吧。</div>:<div className="timeline">{home&&lodgingRow('start')}{items.length===0&&<div className="empty-state">今天沒安排。去收集箱加入吧。</div>}{items.map((it)=><div className="timeline-item" key={it.id}><div className="timeline-dot"/><div className="timeline-time"><Clock3 size={13}/>{it.time}</div><div className="timeline-card">{it.image?<img className="item-thumb" src={it.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none'}}/>:(()=>{const CatIcon=CATEGORY_ICONS[it.category]||MapPin;return <span className="item-thumb item-thumb-icon"><CatIcon size={20}/></span>})()}<div className="timeline-card-body"><h4>{it.title}{it.status&&<span className={`status-tag ${it.status==='候選'?'candidate':'confirmed'}`}>{it.status}</span>}</h4><p><MapPin size={13}/>{it.area||'地點待補'}</p>{it.address&&<p className="item-address">{it.address}</p>}{it.note&&<small><LinkifiedText text={it.note}/></small>}{it.link&&<a className="item-link" href={it.link} target="_blank" rel="noreferrer">看影片 <ExternalLink size={11}/></a>}<div className="item-actions">{canShowBigText(it)&&<button type="button" className="mini-btn" onClick={()=>showBig(bigTextOf(it))}><Type size={12}/> 給店員看</button>}<a className="mini-btn" href={mapsDirectionsUrl(it)} target="_blank" rel="noreferrer"><Navigation size={12}/> 導航</a></div></div><button className="icon-button" onClick={()=>remove(it.id)} aria-label="刪除"><Trash2 size={15}/></button></div></div>)}{home&&items.length>0&&lodgingRow('end')}</div>}
    </div>{!formOpen
      ?<button type="button" className="outline-btn add-toggle" onClick={()=>setFormOpen(true)}><Plus size={16}/> 新增行程</button>
      :<form className="panel add-panel" onSubmit={add}><div className="eyebrow">ADD A STOP</div><h3>新增行程</h3><label>時間<select value={form.time} onChange={e=>setForm({...form,time:e.target.value})}>{['上午','中午','下午','晚上','全天','自訂時間'].map(x=><option key={x}>{x}</option>)}</select></label><label>景點／活動<input value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="想去的地方..." required/></label><label>區域<input value={form.area} onChange={e=>setForm({...form,area:e.target.value})} placeholder="例如：淺草"/></label><label>備註<textarea value={form.note} onChange={e=>setForm({...form,note:e.target.value})} placeholder="備註…"/></label><div className="form-foot"><button type="button" className="outline-btn" onClick={()=>setFormOpen(false)}>取消</button><button className="primary-btn" disabled={!form.title.trim()||saving}><Plus size={16}/> {saving?'儲存中…':'加入行程'}</button></div></form>}</div>
  </>;
}
function Weather({trip}) {
  const country=countryOf(trip.country)
  const isTokyo=trip.id===TOKYO_TRIP_ID
  // 地點：住宿座標優先，其次行程項目座標，最後國家代表城市；東京行維持河口湖（富士山）
  const lodging=lodgingPlace(trip.lodging)
  const itemWithCoord=Object.values(trip.itinerary||{}).flat().find(x=>Number.isFinite(Number(x.lat))&&Number.isFinite(Number(x.lng))&&x.lat&&x.lng)
  const spot=isTokyo
    ? {name:'河口湖',lat:35.498,lng:138.768,timezone:'Asia/Tokyo'}
    : lodging?.lat
      ? {name:lodging.title||'住宿附近',lat:Number(lodging.lat),lng:Number(lodging.lng),timezone:country.timezone}
      : itemWithCoord
        ? {name:itemWithCoord.title||country.capital,lat:Number(itemWithCoord.lat),lng:Number(itemWithCoord.lng),timezone:country.timezone}
        : {name:country.capital,lat:country.lat,lng:country.lng,timezone:country.timezone}
  const [result,setResult]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState('')
  async function refresh(){
    setLoading(true);setError('')
    try {
      const url=`https://api.open-meteo.com/v1/forecast?latitude=${spot.lat}&longitude=${spot.lng}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,snowfall_sum&timezone=${encodeURIComponent(spot.timezone)}&forecast_days=16`
      const r=await fetch(url);if(!r.ok)throw new Error('天氣服務暫時無法連線');const j=await r.json();setResult(j.daily)
    } catch(e){setError(e.message)} finally{setLoading(false)}
  }
  useEffect(()=>{refresh()},[trip.id]) // eslint-disable-line
  const fmt=d=>`${Number(d.slice(5,7))}/${Number(d.slice(8,10))}`
  const code=c=>c===0?'晴朗':c<=3?'多雲':c<=48?'霧':c<=67?'雨':c<=77?'降雪':c<=82?'陣雨':'雷雨'
  return <><PageHeading eyebrow="WEATHER WATCH" title="天氣" desc="出發前再看一次。" extra={<button className="outline-btn" onClick={refresh}><RefreshCw size={15}/> 更新預報</button>}/>
    <div className="weather-note"><Sparkles size={18}/><div><b>{isTokyo?'目標：看見完整富士山':`${country.flag} ${country.name} · ${spot.name}天氣`}</b><p>資料：Open-Meteo（{spot.name}）。太遠的日期不準。</p></div></div>
    {loading&&<div className="panel empty-state">載入中…</div>}{error&&<div className="panel error-box">{error}。請稍後再試。</div>}
    {result&&<><div className="weather-summary panel"><div><div className="eyebrow">{country.name} WEATHER</div><h2>{spot.name}</h2><p>座標約 {spot.lat.toFixed(2)}°, {spot.lng.toFixed(2)}°</p></div><CloudSun size={48}/></div><div className="weather-grid">{result.time.map((d,i)=><div className={`weather-day ${isTokyo&&d==='2027-01-20'?'focus-day':''}`} key={d}><small>{fmt(d)}</small><b>{code(result.weather_code[i])}</b><span>{Math.round(result.temperature_2m_max[i])}° / {Math.round(result.temperature_2m_min[i])}°</span><small>降雨 {result.precipitation_probability_max?.[i]??'—'}%</small><small>降雪 {result.snowfall_sum?.[i]??0} cm</small></div>)}</div></>}
    <p className="fine-print">預報 ≠ 實際天氣。出發前 1–3 天再確認。</p>
  </>;
}

function Inbox({trip,update,dates,showBig,userId,memberIds=[],profiles={},notify,canImport=false,saving}) {
  // 舊 memberUsers 只用來把舊 likes 名字轉成帳號；新制成員看 memberIds
  const memberUsers=trip.memberUsers||{}
  const isMember=Boolean(userId)&&memberIds.includes(userId)
  const myName=displayName(profiles[userId],'我')
  const [url,setUrl]=useState(''),[title,setTitle]=useState(''),[area,setArea]=useState(''),[note,setNote]=useState(''),[category,setCategory]=useState('景點'),[filter,setFilter]=useState('全部'),[by,setBy]=useState(myName)
  const [dateChoice,setDateChoice]=useState({}),[timeChoice,setTimeChoice]=useState({})
  // 自動抓取狀態：idle | hint（已貼上）| loading | success | error
  const [preview,setPreview]=useState({status:'idle',message:'',image:'',siteName:'',forUrl:'',autoTitle:'',autoNote:''})
  const links=trip.links||[]
  const shown=filter==='全部'?links:links.filter(x=>x.category===filter)
  // 景點圖片：自動補圖 / 手動換圖 / 合輯拆分狀態
  const [brokenImages,setBrokenImages]=useState({})
  const [fetchingImages,setFetchingImages]=useState({})
  const [imageEditId,setImageEditId]=useState(null)
  const [imageUrlDraft,setImageUrlDraft]=useState('')
  const [splitState,setSplitState]=useState(null) // {id, text}
  const [importOpen,setImportOpen]=useState(false)
  const [formOpen,setFormOpen]=useState(false)
  const [imageError,setImageError]=useState('')
  const tripRef=useRef(trip); tripRef.current=trip
  const updateRef=useRef(update); updateRef.current=update
  const imageQueueRef=useRef(new Set())
  function patchLink(id,patch){
    const current=tripRef.current
    updateRef.current({...current,links:(current.links||[]).map(x=>x.id===id?{...x,...patch}:x)})
  }
  async function fetchImageFor(link,force=false){
    if(!link||imageQueueRef.current.has(link.id))return
    imageQueueRef.current.add(link.id)
    setFetchingImages(prev=>({...prev,[link.id]:true}))
    try{
      const result=await findSpotImage(link)
      const current=(tripRef.current.links||[]).find(x=>x.id===link.id)
      // 使用者已手動換圖就不覆蓋
      if(current&&(!current.image||force))patchLink(link.id,applyImageResult(current,result))
    }catch{ /* 靜默失敗，留佔位圖 */ }
    finally{
      imageQueueRef.current.delete(link.id)
      setFetchingImages(prev=>({...prev,[link.id]:false}))
    }
  }
  // 進收集箱自動補圖：缺圖且沒試過的逐筆抓（節流，避免同時打爆來源站）
  const missingImageKey=links.filter(needsSpotImage).map(x=>x.id).join(',')
  useEffect(()=>{
    if(!isMember||!missingImageKey)return
    let cancelled=false
    ;(async()=>{
      for(const id of missingImageKey.split(',')){
        if(cancelled)return
        const link=(tripRef.current.links||[]).find(x=>x.id===id)
        if(link&&needsSpotImage(link))await fetchImageFor(link)
        await new Promise(r=>setTimeout(r,700))
      }
    })()
    return ()=>{cancelled=true}
  },[missingImageKey,isMember])
  function resetForm(){setUrl('');setTitle('');setArea('');setNote('');setPreview({status:'idle',message:'',image:'',siteName:'',forUrl:'',autoTitle:'',autoNote:''})}
  function add(e){
    e.preventDefault();if(!url.trim())return
    const fetched=preview.forUrl===url.trim()?preview:{image:'',siteName:''}
    const item={id:uid(),url:url.trim(),title:title.trim(),area:area.trim(),note,category,likedBy:[],by:by||myName,created:new Date().toISOString(),...(fetched.image?{image:fetched.image}:{}),...(fetched.siteName?{siteName:fetched.siteName}:{})}
    if(category==='攻略'){
      // 攻略不用投票，直接統整進收藏備忘
      const current=tripRef.current
      updateRef.current({...current,notes:[guideNoteFromLink(item,`guide-${item.id}`,item.created),...(current.notes||[])]})
      notify?.('已收進備忘')
    }else{
      update({...trip,links:[item,...links]})
      notify?.('已收進收集箱')
    }
    resetForm();setFormOpen(false)
  }
  const guideLinks=links.filter(isGuideLink)
  function moveGuides(ids){
    if(!isMember)return
    const current=tripRef.current
    const count=(current.links||[]).filter(x=>ids?ids.includes(x.id):isGuideLink(x)).length
    if(!count)return
    updateRef.current(moveGuidesToNotes(current,ids))
    notify?.(count===1?'已收進備忘':`已收進備忘（${count} 則）`)
  }
  function onUrlChange(value){
    setUrl(value)
    // 網址改了，之前抓到的縮圖/狀態就不再對應這條連結
    if(preview.forUrl&&preview.forUrl!==value.trim())setPreview(prev=>prev.status==='hint'?{...prev,image:'',siteName:'',forUrl:''}:{status:'idle',message:'',image:'',siteName:'',forUrl:'',autoTitle:prev.autoTitle,autoNote:prev.autoNote})
  }
  function onUrlPaste(e){
    const pasted=e.clipboardData?.getData('text')?.trim()||''
    if(/^https?:\/\//i.test(pasted))setPreview(prev=>({...prev,status:'hint',message:'按「自動抓取」帶入標題和圖片。'}))
  }
  async function fetchPreview(){
    const target=url.trim()
    if(!target||preview.status==='loading')return
    setPreview(prev=>({...prev,status:'loading',message:'抓取中…'}))
    try{
      const r=await fetch('/api/link-preview',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({url:target})})
      const contentType=r.headers.get('content-type')||''
      if(!contentType.includes('application/json')){
        // 本機 vite dev 沒有 /api，SPA fallback 會回 index.html
        throw new Error('本機模式不能自動抓取，請手動填。')
      }
      const data=await r.json().catch(()=>null)
      if(!data?.ok)throw new Error(data?.message||'抓不到，請手動填。')
      // 只填使用者還沒手動填的欄位；之前自動帶入的值可以被新結果取代
      const kept=[]
      let nextTitle=title,nextNote=note
      if(data.title){
        if(!title.trim()||title===preview.autoTitle)nextTitle=data.title
        else kept.push('標題')
      }
      if(data.description){
        if(!note.trim()||note===preview.autoNote)nextNote=data.description
        else kept.push('備註')
      }
      setTitle(nextTitle);setNote(nextNote)
      setPreview({status:'success',image:data.image||'',siteName:data.siteName||'',forUrl:target,autoTitle:data.title||'',autoNote:data.description||'',
        message:`抓到了${data.siteName?`（${data.siteName}）`:''}，檢查後收進去。${kept.length?`手填的${kept.join('和')}保留。`:''}`})
    }catch(err){
      setPreview(prev=>({...prev,status:'error',image:'',siteName:'',forUrl:'',message:err.message||'抓不到，請手動填。'}))
    }
  }
  function del(id){update(withDeletedSeedIds({...trip,links:links.filter(x=>x.id!==id)},id))}
  function openSplit(link){
    const rows=detectMultiPlace(link)
    setSplitState({id:link.id,text:rows.length?rowsToText(rows):`${link.title||''}｜${link.address||''}\n`})
  }
  function confirmSplit(){
    if(!splitState)return
    const current=tripRef.current
    const link=(current.links||[]).find(x=>x.id===splitState.id)
    const rows=textToRows(splitState.text)
    if(!link||rows.length<2)return
    const cards=splitLink(link,rows,()=>uid())
    updateRef.current(withDeletedSeedIds({...current,links:(current.links||[]).flatMap(x=>x.id===link.id?cards:[x])},link.id))
    setSplitState(null)
  }
  function applyManualImage(link){
    const url=imageUrlDraft.trim()
    if(!/^https?:\/\//i.test(url)&&!url.startsWith('data:image')){setImageError('請貼上 https:// 開頭的圖片網址。');return}
    setImageError('')
    patchLink(link.id,{image:url,imageSource:'手動設定',imageTried:true})
    setBrokenImages(prev=>({...prev,[link.id]:false}))
    setImageEditId(null);setImageUrlDraft('')
  }
  async function uploadSpotImage(link,file){
    if(!file)return
    try{
      const dataUrl=await resizeImageFile(file,800,16/9)
      patchLink(link.id,{image:dataUrl,imageSource:'自己上傳',imageTried:true})
      setBrokenImages(prev=>({...prev,[link.id]:false}))
      setImageEditId(null)
    }catch{ /* 讀不到就維持原圖 */ }
  }
  function toggle(link){
    // 一顆愛心：登入且為正式成員才能按，按了切換自己的喜歡
    if(!isMember||saving)return
    const wasLiked=likeProgress(link,memberIds,memberUsers).likedIds.includes(userId)
    update({...trip,links:links.map(x=>x.id===link.id?toggleLikedBy(x,userId,memberUsers):x)})
    notify?.(wasLiked?'已取消喜歡':'已按喜歡 ♡')
  }
  function addToItinerary(link){
    const date=dateChoice[link.id]||defaultDateForLink(link,{id:trip.id,dates})
    const time=timeChoice[link.id]||defaultTimeForCategory(link.category)
    update(addLinkToItinerary(trip,link,{date,time,id:uid(),memberIds,dates,tripId:trip.id}))
  }
  return <><PageHeading eyebrow="COLLECT INSPIRATION" title="收集箱" desc={`${memberIds.length} 人都喜歡，就能加入行程。`}/>
    {canImport&&<div className="import-row"><button type="button" className="outline-btn import-open-btn" onClick={()=>setImportOpen(true)}><Upload size={14}/> 匯入整理結果</button><small>管理員限定</small></div>}
    {!userId
      ?<div className="like-lock-note panel"><Lock size={16}/><span>登入並加入後，才能按愛心。</span></div>
      :!isMember
        ?<div className="like-lock-note panel"><Lock size={16}/><span>等管理員同意加入後，才能按愛心。</span></div>
        :memberIds.length<=1
          ?<div className="like-lock-note panel"><Heart size={16}/><span>目前只有你。朋友加入後，大家都喜歡才算通過。</span></div>
          :null}
    {isMember&&guideLinks.length>0&&<div className="guide-banner panel">
      <BookOpen size={20}/>
      <span>{guideLinks.length} 則攻略，不用投票，收進備忘？</span>
      <button type="button" className="primary-btn" onClick={()=>moveGuides(null)}><BookmarkPlus size={15}/> 全部移過去</button>
    </div>}
    {!formOpen
      ?<button type="button" className="primary-btn add-toggle" onClick={()=>setFormOpen(true)}><Plus size={16}/> 新增情報</button>
      :<form className="panel link-form" onSubmit={add}><div className="eyebrow">DROP A LINK</div><h3>新增情報</h3>
      <div className="form-row url-row"><input type="url" required value={url} onChange={e=>onUrlChange(e.target.value)} onPaste={onUrlPaste} placeholder="貼上網址 https://..."/><button type="button" className="outline-btn fetch-btn" onClick={fetchPreview} disabled={!url.trim()||preview.status==='loading'}><Sparkles size={14}/> {preview.status==='loading'?'抓取中…':'自動抓取'}</button><select value={category} onChange={e=>setCategory(e.target.value)} aria-label="分類">{linkCategories.map(x=><option key={x}>{x}</option>)}</select></div>
      {preview.status!=='idle'&&<div className={`preview-status ${preview.status}`} role="status">{preview.image&&preview.forUrl===url.trim()&&<img className="preview-thumb" src={preview.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none'}}/>}<p>{preview.message}</p></div>}
      <div className="form-row"><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="標題（選填）"/><input value={area} onChange={e=>setArea(e.target.value)} placeholder="區域（選填）"/></div><div className="form-row"><label className="inline-label">分享者<select value={by} onChange={e=>setBy(e.target.value)}>{memberIds.map(id=>{const label=displayName(profiles[id],'成員');return <option key={id} value={label}>{label}{id===userId?'（你）':''}</option>})}</select></label><span/></div><textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="備註…"/><div className="form-foot"><small>IG／Threads 可能抓不到，手填也可以。</small><span className="form-foot-actions"><button type="button" className="outline-btn" onClick={()=>setFormOpen(false)}>取消</button><button className="primary-btn" disabled={!url.trim()||preview.status==='loading'||saving}><Plus size={16}/> {saving?'儲存中…':category==='攻略'?'收進備忘':'收進收集箱'}</button></span></div></form>}
    <div className="section-title"><div><div className="eyebrow">SAVED LINKS</div><h2>情報</h2></div><span className="muted">{shown.length} / {links.length} LINKS</span></div>
    <div className="filter-chips">{['全部',...linkCategories].map(c=><button key={c} type="button" className={filter===c?'filter-chip active':'filter-chip'} onClick={()=>setFilter(c)}>{c}{c!=='全部'&&<span>{links.filter(x=>x.category===c).length}</span>}</button>)}</div>
    <div className="saved-list">{shown.map(x=>{
      const progress=likeProgress(x,memberIds,memberUsers)
      const {count,total,allLiked:ready}=progress
      const iLiked=Boolean(userId)&&progress.likedIds.includes(userId)
      const likerIds=progress.likedIds.filter(id=>memberIds.includes(id))
      const legacyNames=legacyLikeNames(x,memberUsers)
      const addedDate=findAddedDate(trip.itinerary,x.id)
      const CatIcon=CATEGORY_ICONS[x.category]||Link2
      const multi=detectMultiPlace(x)
      const showImage=x.image&&!brokenImages[x.id]
      return <div className={`saved-link panel spot-card${ready?' all-liked':''}`} key={x.id}>
        <div className="spot-hero">
          {showImage
            ?<img className="spot-hero-img" src={x.image} alt={x.title||'景點圖片'} loading="lazy" referrerPolicy="no-referrer" onError={()=>setBrokenImages(prev=>({...prev,[x.id]:true}))}/>
            :<div className="spot-hero-placeholder"><span>{x.category||'情報'}</span>{fetchingImages[x.id]&&<small>找圖片中…</small>}</div>}
          <div className="spot-hero-tags"><span className="tag">{x.category||'其他'}</span></div>
          {showImage&&x.imageSource&&<span className="spot-image-source">圖片：{x.imageSource}</span>}
          <button className="icon-button spot-delete" onClick={()=>del(x.id)} aria-label="刪除"><Trash2 size={15}/></button>
        </div>
        <div className="saved-body">
        <a className="spot-title" href={x.url} target="_blank" rel="noreferrer">{x.title||x.url}<ExternalLink size={14}/></a>
        {(formatRating(x)||x.area)&&<p className="spot-rating">{[formatRating(x),x.area].filter(Boolean).join(' · ')}</p>}
        {x.address&&<p className="item-address">{x.address}</p>}{x.note&&<p><LinkifiedText text={x.note}/></p>}<small>{x.siteName?`${x.siteName} · `:''}{x.by||'—'}{x.created?` · ${new Date(x.created).toLocaleDateString('zh-TW')}`:''}</small>
        {multi.length>=2&&<button type="button" className="split-banner" onClick={()=>openSplit(x)} disabled={!isMember}>
          <Sparkles size={16}/><span>這支有 {multi.length} 間，拆成 {multi.length} 張？</span><span className="split-banner-cta">拆分</span>
        </button>}
        <div className={`like-zone${ready?' ready':''}`}>
          <div className="like-main-row">
            <button type="button" disabled={!isMember||saving}
              className={`big-like-btn${iLiked?' liked':''}${isMember?'':' locked'}`}
              onClick={()=>toggle(x)} aria-pressed={iLiked}
              title={isMember?(iLiked?'取消喜歡':'按喜歡'):'加入後才能按'}
              aria-label={iLiked?'已喜歡，點一下取消':'按喜歡'}>
              <Heart size={34} className="like-heart-icon" fill={iLiked?'currentColor':'none'} strokeWidth={2.4}/>
              <span>{iLiked?'你喜歡':'喜歡'}</span>
            </button>
            <div className="like-summary">
              <span className="like-count">{ready?(total<=1?'可以加入行程':'全員喜歡！'):`${count}/${total} 人喜歡${count>0?`，還差 ${total-count} 人`:''}`}</span>
              {likerIds.length>0&&<span className="liker-avatars">{likerIds.map(id=><span key={id} title={`${displayName(profiles[id],'成員')}${id===userId?'（你）':''}`}><Avatar profile={profiles[id]} size={26}/></span>)}</span>}
            </div>
          </div>
          {legacyNames.length>0&&<div className="liker-chips">
            {legacyNames.map(name=><span className="liker-chip legacy" key={name} title="舊紀錄，不計入">{name}（舊紀錄）</span>)}
          </div>}
        </div>
        <div className="item-actions">{canShowBigText(x)&&<button type="button" className="mini-btn" onClick={()=>showBig(bigTextOf(x))}><Type size={12}/> 給店員看</button>}<a className="mini-btn" href={mapsDirectionsUrl(x)} target="_blank" rel="noreferrer"><Navigation size={12}/> 導航</a>
          {isMember&&<details className="more-actions"><summary aria-label="更多操作">⋯</summary><div className="more-actions-menu">
          {isGuideLink(x)&&<button type="button" className="mini-btn guide-move-btn" onClick={()=>moveGuides([x.id])}><BookmarkPlus size={12}/> 移至備忘</button>}
          <button type="button" className="mini-btn" onClick={()=>{setImageEditId(imageEditId===x.id?null:x.id);setImageUrlDraft('')}}><ImagePlus size={12}/> 換圖片</button>
          <button type="button" className="mini-btn" disabled={fetchingImages[x.id]} onClick={()=>{setBrokenImages(prev=>({...prev,[x.id]:false}));patchLink(x.id,{image:'',imageSource:'',imageTried:false});fetchImageFor({...x,image:'',imageTried:false},true)}}><RefreshCw size={12}/> {fetchingImages[x.id]?'抓圖中…':'重新抓圖'}</button>
          {multi.length<2&&<button type="button" className="mini-btn" onClick={()=>openSplit(x)}><Copy size={12}/> 拆分</button>}
          </div></details>}
        </div>
        {imageEditId===x.id&&<div className="image-edit-panel">
          <input type="url" value={imageUrlDraft} onChange={e=>setImageUrlDraft(e.target.value)} placeholder="貼上圖片網址 https://..."/>
          <button type="button" className="outline-btn" onClick={()=>applyManualImage(x)}>用這張</button>
          <label className="outline-btn image-upload-btn">上傳照片<input type="file" accept="image/*" hidden onChange={e=>uploadSpotImage(x,e.target.files?.[0])}/></label>
          {imageError&&<p className="form-error" role="alert">{imageError}</p>}
        </div>}
        <div className="add-itinerary-row">
          <label>日期<select value={dateChoice[x.id]||defaultDateForLink(x,{id:trip.id,dates})} onChange={e=>setDateChoice({...dateChoice,[x.id]:e.target.value})} disabled={!!addedDate}>{dates.map(d=><option key={d} value={d}>{shortDate(d)}（{weekdayOf(d)}）</option>)}</select></label>
          <label>時間<select value={timeChoice[x.id]||defaultTimeForCategory(x.category)} onChange={e=>setTimeChoice({...timeChoice,[x.id]:e.target.value})} disabled={!!addedDate}>{['上午','中午','下午','晚上','全天'].map(t=><option key={t}>{t}</option>)}</select></label>
          {addedDate
            ?<button type="button" className="primary-btn added-btn" disabled><CheckCircle2 size={15}/> 已加入 {shortDate(addedDate)}</button>
            :<button type="button" className="primary-btn" disabled={!ready} onClick={()=>addToItinerary(x)}><Plus size={15}/> {ready?'加入行程':`還差 ${total-count} 人`}</button>}
        </div>
      </div></div>
    })}{!shown.length&&<div className="empty-state panel">{links.length?'這類還沒有。':'還沒有情報，貼連結進來吧。'}</div>}</div>
    {splitState&&<div className="modal-scrim" onClick={()=>setSplitState(null)}>
      <div className="modal panel split-modal" onClick={e=>e.stopPropagation()} role="dialog" aria-label="拆分合輯">
        <div className="panel-head"><div><div className="eyebrow">SPLIT PLACES</div><h3>拆成多張卡片</h3></div><button type="button" className="icon-button" onClick={()=>setSplitState(null)} aria-label="關閉"><X size={17}/></button></div>
        <p className="form-hint">每行一間：「店名｜地址」。可補漏、刪不要的。</p>
        <textarea className="split-textarea" value={splitState.text} onChange={e=>setSplitState({...splitState,text:e.target.value})} rows={7} aria-label="拆分清單"/>
        <p className="form-hint">拆成 {textToRows(splitState.text).length} 張{textToRows(splitState.text).length<2?'（至少 2 間）':''}</p>
        <div className="form-foot"><button type="button" className="outline-btn" onClick={()=>setSplitState(null)}>取消</button>
        <button type="button" className="primary-btn" disabled={textToRows(splitState.text).length<2} onClick={confirmSplit}><Sparkles size={15}/> 確認拆分</button></div>
      </div>
    </div>}
    {importOpen&&<ImportModal trip={tripRef.current} onClose={()=>setImportOpen(false)}
      onImport={batch=>{
        // 用最新 trip 套用（彈窗開著時朋友的更新也不會被覆蓋）
        const result=applyImportBatch(tripRef.current,batch)
        if(!result.ok)return result.error
        updateRef.current(result.trip)
        const s=result.summary
        notify?.(`匯入完成：+${s.addedCards} 卡、取代 ${s.replacedCards}、+${s.addedNotes} 備忘`)
        setImportOpen(false)
        return ''
      }}/>}
  </>;
}

// 匯入整理結果：貼上 JSON → 解析預覽 → 確認匯入（同一批 importId 擋重複）
function ImportModal({trip,onClose,onImport}) {
  const [text,setText]=useState('')
  const [error,setError]=useState('')
  const [parsed,setParsed]=useState(null) // {batch, preview}
  function onTextChange(value){ setText(value); setParsed(null); setError('') }
  async function parse(){
    let raw=text.trim()
    if(/^https?:\/\//.test(raw)){
      try{
        const r=await fetch('/api/fetch-json',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:raw})})
        const j=await r.json().catch(()=>null)
        if(!r.ok||!j?.ok) throw new Error('fetch_failed')
        raw=j.text
      }
      catch{ setParsed(null); setError('網址抓不到，改貼 JSON 全文。'); return }
    }
    const result=parseImportBatch(raw)
    if(!result.ok){ setParsed(null); setError(result.error); return }
    setError('')
    setParsed({batch:result.batch,preview:previewImport(trip,result.batch)})
  }
  function confirm(){
    if(!parsed)return
    const message=onImport(parsed.batch)
    if(message)setError(message)
  }
  const preview=parsed?.preview
  return <div className="modal-scrim" onClick={onClose}>
    <div className="modal panel import-modal" onClick={e=>e.stopPropagation()} role="dialog" aria-label="匯入整理結果">
      <div className="panel-head"><div><div className="eyebrow">IMPORT</div><h3>匯入整理結果</h3></div><button type="button" className="icon-button" onClick={onClose} aria-label="關閉"><X size={17}/></button></div>
      <p className="form-hint">貼 JSON 或網址 → 預覽 → 匯入。同一批只能匯一次。</p>
      <textarea className="split-textarea import-textarea" value={text} onChange={e=>onTextChange(e.target.value)} rows={8} placeholder={'{"importId":"2026-12-30-...","cards":[...],"notes":[...]}'} aria-label="整理結果 JSON"/>
      {error&&<p className="form-error import-error" role="alert">{error}</p>}
      {preview&&(preview.alreadyImported
        ?<p className="form-error import-error" role="alert">這批（{preview.importId}）已匯入過。內容更新請換 importId。</p>
        :<div className="import-preview">
          <p className="import-summary">+{preview.addCards.length} 卡、取代 {preview.replaced.length}、+{preview.addNotes.length} 備忘{(preview.skippedCards.length||preview.skippedNotes.length)?`（跳過 ${preview.skippedCards.length+preview.skippedNotes.length} 個已存在）`:''}</p>
          <ul className="import-list">
            {preview.addCards.map(c=><li key={c.id}><span className="tag">{c.category||'其他'}</span>{c.title}{formatRating(c)?<span className="spot-rating inline">{formatRating(c)}</span>:null}</li>)}
            {preview.replaced.map(c=><li key={`replaced-${c.id}`} className="import-replaced"><span className="tag">取代</span>{c.title||c.id}</li>)}
            {preview.addNotes.map(n=><li key={n.id}><span className="tag">{n.category||'攻略'}{n.tag?` · ${n.tag}`:''}</span>{n.title||'備忘'}</li>)}
          </ul>
        </div>)}
      <div className="form-foot import-actions">
        <button type="button" className="outline-btn" onClick={onClose}>取消</button>
        <span className="import-actions-right">
          <button type="button" className="outline-btn" onClick={parse} disabled={!text.trim()}><Sparkles size={14}/> 解析預覽</button>
          <button type="button" className="primary-btn" onClick={confirm} disabled={!preview||preview.alreadyImported}><Upload size={15}/> 確認匯入</button>
        </span>
      </div>
    </div>
  </div>
}
function Expenses({trip,update,memberIds=[],profiles={},userId,notify,saving}) {
  const memberUsers=trip.memberUsers||{}
  const country=countryOf(trip.country)
  const localCur=country.currency
  const isLocalTWD=localCur==='TWD'
  const rate=normalizeRate(trip.exchangeRate,country.defaultExchangeRate)
  const list0=trip.expenses||[]
  // 付款人/分攤選項：正式成員（存 userId）；舊支出名字在結算時併入同一人
  const people=expensePeople(list0,memberIds,profiles,memberUsers)
  const labelOf=key=>people.find(p=>p.key===key)?.label||key
  const [form,setForm]=useState({title:'',amount:'',currency:localCur,payer:userId&&memberIds.includes(userId)?userId:(memberIds[0]||''),split:[...memberIds],date:trip.startDate})
  const [rateInput,setRateInput]=useState(String(rate))
  const [formOpen,setFormOpen]=useState(false)
  const [rateOpen,setRateOpen]=useState(false)
  const [formError,setFormError]=useState('')
  const [rateError,setRateError]=useState('')
  const list=list0
  function add(e){
    e.preventDefault()
    if(!form.title.trim()){setFormError('請填項目名稱。');return}
    if(!(Number(form.amount)>0)){setFormError('金額要大於 0。');return}
    if(!form.split.length){setFormError('至少選一位分攤成員。');return}
    setFormError('')
    update({...trip,expenses:[{...form,title:form.title.trim(),id:uid(),amount:Number(form.amount)},...list]})
    setForm({...form,title:'',amount:''});setFormOpen(false);notify?.('已記帳')
  }
  function del(id){update({...trip,expenses:list.filter(x=>x.id!==id)})}
  function saveRate(){
    const next=Number(rateInput)
    if(!Number.isFinite(next)||next<=0||next>=1000){setRateError(`匯率要大於 0，例如 ${country.defaultExchangeRate}。`);setRateInput(String(rate));return}
    setRateError('')
    if(next!==rate)update({...trip,exchangeRate:next})
  }
  const totalTWD=list.reduce((s,x)=>s+expenseTWD(x,rate,localCur),0)
  const totalLocal=list.filter(x=>expenseCurrency(x,localCur)===localCur).reduce((s,x)=>s+Number(x.amount||0),0)
  const totals=expenseTotals(list,people,rate,v=>resolvePersonKey(v,memberUsers),localCur)
  const settlements=useMemo(()=>computeSettlements(totals),[list,people.map(p=>p.key).join(','),rate])
  const isTokyo=trip.id===TOKYO_TRIP_ID
  return <><PageHeading eyebrow="TRIP BUDGET" title="記帳" desc={isLocalTWD?'台幣記帳，結算台幣。':`${country.currencyName}、台幣都能記，結算換台幣。`}/>
    <div className="expense-total panel"><div><div className="eyebrow">TOTAL EXPENSES</div><small>總額（台幣）</small><strong>{formatTWD(totalTWD)}</strong>{!isLocalTWD&&totalLocal>0&&<small>{country.currencyName} {formatMoney(totalLocal,localCur)} · 匯率 {rate}</small>}</div><Wallet size={38}/></div>
    <div className="expense-layout"><div>
    {!formOpen
      ?<button type="button" className="primary-btn add-toggle" onClick={()=>setFormOpen(true)}><Plus size={16}/> 新增支出</button>
      :<form className="panel add-panel" onSubmit={add}><div className="eyebrow">ADD EXPENSE</div><h3>新增支出</h3><label>項目<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="例如：晚餐"/></label>
      <div className="form-row amount-row"><label>金額<input required type="number" min="1" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="0"/></label>
      <label>幣別<select value={form.currency} onChange={e=>setForm({...form,currency:e.target.value})}>{!isLocalTWD&&<option value={localCur}>{country.currencySymbol} {country.currencyName} {localCur}</option>}<option value="TWD">NT$ 台幣 TWD</option></select></label></div>
      {form.amount>0&&<p className="form-hint">{form.currency!=='TWD'?`${formatMoney(form.amount,form.currency)} ≈ ${formatTWD(expenseTWD(form,rate,localCur))}`:`${formatTWD(form.amount)}（台幣，不換算）`}</p>}
      <label>付款人<select value={form.payer} onChange={e=>setForm({...form,payer:e.target.value})}>{memberIds.map(id=><option key={id} value={id}>{displayName(profiles[id],'成員')}{id===userId?'（你）':''}</option>)}</select></label><label>分攤成員<div className="check-row">{memberIds.map(id=><label className="check" key={id}><input type="checkbox" checked={form.split.includes(id)} onChange={e=>setForm({...form,split:e.target.checked?[...form.split,id]:form.split.filter(y=>y!==id)})}/><Avatar profile={profiles[id]} size={22}/>{displayName(profiles[id],'成員')}</label>)}</div></label><label>日期<input type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
      {formError&&<p className="form-error" role="alert">{formError}</p>}
      <div className="form-foot"><button type="button" className="outline-btn" onClick={()=>setFormOpen(false)}>取消</button><button className="primary-btn" disabled={!form.title.trim()||!(Number(form.amount)>0)||!form.split.length||saving}><Plus size={16}/> {saving?'儲存中…':'新增支出'}</button></div></form>}
    {isLocalTWD?null:!rateOpen
      ?<button type="button" className="outline-btn add-toggle rate-toggle" onClick={()=>setRateOpen(true)}>匯率 1 {country.currencySymbol} = NT$ {rate} · 調整</button>
      :<div className="panel rate-panel"><div className="eyebrow">EXCHANGE RATE</div><h3>匯率設定</h3>
      <label className="rate-row">1 {country.currencyName} {country.currencySymbol} = <input type="number" step="any" min="0" value={rateInput} onChange={e=>setRateInput(e.target.value)} onBlur={saveRate} aria-label="匯率"/> 台幣 NT$</label>
      {rateError?<p className="form-error" role="alert">{rateError}</p>:<p className="form-hint">近似匯率，可改。改完自動儲存。</p>}
      <button type="button" className="outline-btn" onClick={()=>{saveRate();setRateOpen(false)}}>完成</button></div>}
    </div>
    <div><div className="split-grid" style={{gridTemplateColumns:`repeat(${Math.min(Math.max(totals.length,1),3)},1fr)`}}>{totals.map(x=><div className="split-card panel" key={x.key}>{x.profileId?<Avatar profile={profiles[x.profileId]} size={30}/>:<span>{x.name.slice(0,1)}</span>}<small>{x.name} 已付款</small><b>{formatTWD(x.paid)}</b><small>應分攤</small><b>{formatTWD(x.share)}</b><small className={x.paid-x.share>=0?'positive':'negative'}>{x.paid-x.share>=0?'多付':'尚需分攤'} {formatTWD(Math.abs(x.paid-x.share))}</small></div>)}</div><div className="settlement panel"><div className="eyebrow">SETTLEMENT</div><h3>結算（台幣 NT$）</h3><p className="form-hint">{isLocalTWD?'台幣結算':`${country.currencyName} ${country.currencySymbol} 以匯率 ${rate} 換台幣${country.decimals===0?`（${country.currencyName}無小數）`:''}`}；台幣四捨五入到元，尾差併入餘額最大的人。</p>{!list.length?<p className="settlement-empty">還沒記帳。{isTokyo?'KKday NT$1,604 可用台幣記。':''}</p>:settlements.length?settlements.map((t,i)=><div className="settlement-row" key={i}><span><b>{t.from}</b> 付給 <b>{t.to}</b></span><strong>{formatTWD(t.amount)}</strong></div>):<p className="settlement-empty">已結清。</p>}</div><div className="section-title"><div><div className="eyebrow">TRANSACTIONS</div><h2>支出明細</h2></div></div><div className="transaction-list">{list.map(x=><div className="transaction panel" key={x.id}><div><b>{x.title}</b><small>{x.date} · {labelOf(resolvePersonKey(x.payer,memberUsers))} 付款 · 分攤：{[...new Set((x.split||[]).map(v=>labelOf(resolvePersonKey(v,memberUsers))))].join('、')}</small></div><strong>{formatExpense(x,rate,localCur)}<small className="txn-twd">{expenseCurrency(x,localCur)!=='TWD'?`${expenseCurrency(x,localCur)} ≈ ${formatTWD(expenseTWD(x,rate,localCur))}`:'TWD'}</small></strong><button className="icon-button" onClick={()=>del(x.id)}><Trash2 size={14}/></button></div>)}{!list.length&&<div className="empty-state panel">還沒記帳。</div>}</div></div></div>
  </>;
}
function Notes({trip,update,notify,saving}) {
  const [text,setText]=useState('')
  const [filter,setFilter]=useState('全部')
  const [brokenImages,setBrokenImages]=useState({})
  const notes=trip.notes||[]
  const guides=notes.filter(isGuideNote)
  const convenience=notes.filter(isConvenienceNote)
  const memos=notes.filter(n=>!isGuideNote(n)&&!isConvenienceNote(n))
  const shown=filter==='攻略'?guides:filter==='超商'?convenience:filter==='備忘'?memos:notes
  function add(e){e.preventDefault();if(!text.trim()||saving)return;update({...trip,notes:[{id:uid(),text,created:new Date().toISOString()},...notes]});setText('');notify?.('已新增備忘')}
  function del(id){const target=notes.find(x=>x.id===id);update(withDeletedSeedIds({...trip,notes:notes.filter(x=>x.id!==id)},[id,target?.sourceLinkId]))}
  return <><PageHeading eyebrow="LITTLE REMINDERS" title="備忘" desc="攻略、超商清單、備忘。"/>
    <form className="panel note-form" onSubmit={add}><textarea value={text} onChange={e=>setText(e.target.value)} placeholder="寫備忘…" required/><button className="primary-btn" disabled={!text.trim()||saving}><Plus size={16}/> {saving?'儲存中…':'新增備忘'}</button></form>
    <div className="filter-chips">{[['全部',notes.length],['攻略',guides.length],['超商',convenience.length],['備忘',memos.length]].map(([c,count])=><button key={c} type="button" className={filter===c?'filter-chip active':'filter-chip'} onClick={()=>setFilter(c)}>{c}<span>{count}</span></button>)}</div>
    <div className="notes-grid">{shown.map(n=>{
      if(!isGuideNote(n)&&!isConvenienceNote(n))
        return <div className="note-card" key={n.id}><span>♡</span><p><LinkifiedText text={n.text}/></p><small>{n.created?new Date(n.created).toLocaleDateString('zh-TW'):''}</small><button className="icon-button" onClick={()=>del(n.id)} aria-label="刪除備忘"><Trash2 size={14}/></button></div>
      const isStore=isConvenienceNote(n)
      const chipLabel=isStore?(n.tag||'超商'):'攻略'
      const PlaceholderIcon=isStore?Store:BookOpen
      const heroInner=<>{n.image&&!brokenImages[n.id]
        ?<img src={n.image} alt={n.title||`${chipLabel}圖片`} loading="lazy" referrerPolicy="no-referrer" onError={()=>setBrokenImages(prev=>({...prev,[n.id]:true}))}/>
        :<PlaceholderIcon size={44}/>}
        <span className={`tag guide-tag${isStore?' store-tag':''}`}>{chipLabel}</span>
        {n.image&&!brokenImages[n.id]&&n.imageSource&&<span className="spot-image-source">圖片：{n.imageSource}</span>}</>
      const heroClass=`guide-note-hero${n.image&&!brokenImages[n.id]?'':' guide-note-placeholder'}`
      return <div className="note-card guide-note-card" key={n.id}>
        {n.url
          ?<a className={heroClass} href={n.url} target="_blank" rel="noreferrer">{heroInner}</a>
          :<div className={heroClass}>{heroInner}</div>}
        <div className="guide-note-body">
          {n.url
            ?<a className="guide-note-title" href={n.url} target="_blank" rel="noreferrer">{n.title||n.url}<ExternalLink size={13}/></a>
            :<span className="guide-note-title">{n.title||chipLabel}</span>}
          {isStore&&n.tag&&<span className="convenience-tag"><Store size={12}/> {n.tag}</span>}
          {(n.text||n.note)&&<p><LinkifiedText text={n.text||n.note}/></p>}
          <small>{n.by?`${n.by} 分享 · `:''}{n.created?new Date(n.created).toLocaleDateString('zh-TW'):''}</small>
        </div>
        <button className="icon-button guide-note-delete" onClick={()=>del(n.id)} aria-label={`刪除${chipLabel}`}><Trash2 size={14}/></button>
      </div>
    })}
      {!shown.length&&<div className="empty-state panel">{filter==='攻略'?'還沒有攻略。':filter==='超商'?'還沒有超商清單。':filter==='備忘'?'還沒有備忘。':'還沒有收藏。'}</div>}
    </div>
  </>;
}
