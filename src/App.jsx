import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import {
  CalendarDays, CloudSun, MapPinned, Link2, Wallet, Heart, House,
  Menu, Plus, Trash2, ExternalLink, LogIn, LogOut, Sparkles, Plane,
  MapPin, Clock3, Users, RefreshCw, X, CheckCircle2, Pencil, Camera, ShieldCheck, Lock, UserPlus, Copy,
  Luggage, Navigation, Type, ImagePlus, UtensilsCrossed, ShoppingBag, CakeSlice, Ticket, TrainFront, Landmark
} from 'lucide-react'
import { hasSupabase, supabase, signInWithGoogle, signOut } from './lib/supabase'
import { LAMB_IMAGE } from './lib/lamb-image'
import { loadWorkspace, saveWorkspace, loadLocal, setActivePref } from './lib/storage'
import { defaultDateForLink, defaultTimeForCategory, likeCount, canAddToItinerary, toggleLike, findAddedDate, addLinkToItinerary, canLike, memberForUser, assignMemberUser, normalizeMemberUsers, autoMatchMember, claimMember } from './lib/inbox'
import { TOKYO_TRIP_ID, tripDates, parseMembers, createTrip, activeTrip, setActiveTrip, addTrip, updateTrip as replaceTrip, deleteTrip } from './lib/trips'
import { Packing, TravelMode, BigTextOverlay, bigTextOf, resizeImageFile, todayLocal } from './extras'
const TripMap = lazy(() => import('./trip-map').then(m => ({ default: m.TripMap })))
import { normalizeRate, expenseCurrency, expenseTWD, formatJPY, formatTWD, formatExpense, countdownLabel, mapsDirectionsUrl, lodgingPlace } from './lib/features'

const allNav = [
  ['home','首頁',House],['itinerary','每日行程',CalendarDays],['travel','旅途模式',Navigation],['weather','富士山天氣',CloudSun],
  ['inbox','情報收集箱',Link2],['map','景點地圖',MapPinned],['expenses','旅費記帳',Wallet],['packing','行李清單',Luggage],['notes','收藏備忘',Heart]
]
const CATEGORY_ICONS = { '景點': Landmark, '餐廳': UtensilsCrossed, '甜點': CakeSlice, '購物': ShoppingBag, '體驗': Ticket, '交通': TrainFront, '其他': Sparkles }
const linkCategories = ['景點', '餐廳', '甜點', '購物', '體驗', '交通', '其他']
const money = n => `¥${Number(n || 0).toLocaleString('ja-JP')}`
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
  const text = `來一起玩朋趣 ♡ 先用 Google 登入、設定名字和頭貼，我再開放行程給你：${window.location.origin}/`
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
  const [page,setPage] = useState('home')
  const [data,setData] = useState(null) // v2 workspace { version, activeTripId, trips }
  const [user,setUser] = useState(null)
  const [toast,setToast] = useState('')
  const [selectedDate,setSelectedDate] = useState(null)
  const [menuOpen,setMenuOpen] = useState(false)
  const [tripForm,setTripForm] = useState(null) // null | { mode:'add' } | { mode:'edit' }
  const [profileOpen,setProfileOpen] = useState(false)
  const [accessOpen,setAccessOpen] = useState(false)
  const [bigText,setBigText] = useState(null)
  const [authChecked,setAuthChecked] = useState(!hasSupabase)
  const [loadError,setLoadError] = useState('')
  const profilePrompted = useRef(false)
  const autoBindTried = useRef(new Set())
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
  const nav = allNav.filter(([id]) => id !== 'weather' || isTokyo)
  const profiles = data?.profiles || {}
  const myProfile = user ? profiles[user.id] : null
  const isAdmin = !hasSupabase || Boolean(data?.isAdmin)
  const canManageAccess = isAdmin && !data?.legacy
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
        setToast('朋友更新了行程 ♡')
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

  // 身分自動辨認：profile 名字對得上成員名字就自動綁定（對不上的人到收集箱自己認領）
  useEffect(() => {
    if (!user || !data || data.legacy || !myProfile?.name) return
    let changed = false
    const trips = data.trips.map(t => {
      const memberUsers = normalizeMemberUsers(t.memberUsers, t.members)
      if (memberForUser(memberUsers, t.members, user.id)) return t
      const key = `${user.id}:${t.id}:${myProfile.name}`
      if (autoBindTried.current.has(key)) return t
      autoBindTried.current.add(key)
      const match = autoMatchMember(myProfile.name, t.members, memberUsers)
      const claimed = match ? claimMember(memberUsers, match, user.id) : null
      if (!claimed) return t
      changed = true
      return { ...t, memberUsers: claimed }
    })
    if (changed) update({ ...data, trips })
  }, [user?.id, myProfile?.name, data])

  // 切換行程（或改日期）時，選取日重置為該行程第一天
  useEffect(() => {
    if (dates.length && !dates.includes(selectedDate)) setSelectedDate(dates[0])
  }, [trip?.id, dates.join(',')])

  async function update(next) {
    setData(next)
    savingRef.current += 1
    try { await saveWorkspace(next, user); setToast(hasSupabase ? '已儲存' : '已儲存於此裝置（尚未同步）') }
    catch(e) { setToast(`儲存失敗：${e.message}`) }
    finally {
      savingRef.current -= 1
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
    if (page === 'weather' && nextTrip.id !== TOKYO_TRIP_ID) setPage('home')
    setMenuOpen(false)
  }
  function handleCreateTrip(values) {
    const newTrip = createTrip(values, uid())
    update(addTrip(data, newTrip))
    setSelectedDate(newTrip.startDate)
    setPage('itinerary')
    setTripForm(null)
    setMenuOpen(false)
    setToast(`已新增行程「${newTrip.title}」`)
  }
  function handleEditTrip(values) {
    const members = parseMembers(values.members)
    updateCurrentTrip({
      ...trip,
      title: values.title.trim(),
      subtitle: values.subtitle.trim(),
      destination: values.destination.trim(),
      startDate: values.startDate,
      endDate: values.endDate,
      members
    })
    setTripForm(null)
    setToast('行程資料已更新')
  }
  function handleSaveProfile(profile) {
    update({ ...data, profiles: { ...profiles, [user.id]: { ...profiles[user.id], ...profile } } })
    setProfileOpen(false)
    setToast('個人檔案已儲存 ♡')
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
    setToast(ok ? '邀請訊息複製好了，貼給朋友吧 ♡' : '複製失敗，把網站連結直接傳給朋友也可以喔')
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
      <h1>朋友一起玩的旅行小天地</h1>
      <p>行程只開放給受邀成員，登入後就能看到管理員開放給你的行程 ♡</p>
      <button className="primary-btn login-google" onClick={login}><LogIn size={16}/> 用 Google 登入</button>
      {toast&&<p className="form-error">{toast}</p>}
    </div>
  </div>
  if (!data) return <div className="loading">{loadError
    ? <div className="login-card panel"><h3>載入失敗</h3><p>{loadError}</p><button className="primary-btn" onClick={()=>window.location.reload()}>重新整理</button></div>
    : <div className="loading-inner"><LambMark size={84} className="loading-lamb"/><p>正在準備你們的旅行 ♡</p></div>}</div>
  if (!trip) return <div className="login-screen">
    <span className="login-cloud c1"/><span className="login-cloud c2"/><span className="login-cloud c3"/>
    <span className="login-sparkle s1">✦</span><span className="login-sparkle s2">♡</span><span className="login-sparkle s3">✦</span>
    <div className="login-card panel">
      <div className="brand-mark login-mark"><LambMark size={56}/></div>
      <div className="eyebrow">朋趣 · PENGQU</div>
      <h1>{isAdmin ? '還沒有行程' : '還沒有開放給你的行程'}</h1>
      <p>{isAdmin ? '新增第一個行程，開始規劃旅行吧 ♡' : '請等管理員開放行程給你，開放後重新整理就會出現 ♡'}</p>
      <div className="empty-actions">
        {user&&<button className="profile-btn" onClick={()=>setProfileOpen(true)}><Avatar profile={myProfile} size={26}/><span>{myProfile?.name || '設定名字'}</span></button>}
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
            {data.trips.map(t=><option key={t.id} value={t.id}>{t.title}（{shortDate(t.startDate)}–{shortDate(t.endDate)}）</option>)}
          </select>
        </label>
        {isAdmin&&<div className="trip-switcher-actions">
          <button type="button" onClick={()=>setTripForm({mode:'add'})}><Plus size={13}/> 新增行程</button>
          <button type="button" onClick={()=>setTripForm({mode:'edit'})}><Pencil size={12}/> 編輯</button>
          <button type="button" onClick={handleDeleteTrip} disabled={data.trips.length<=1} title={data.trips.length<=1?'至少保留一個行程':'刪除目前行程'}><Trash2 size={12}/> 刪除</button>
        </div>}
        {canManageAccess&&<button type="button" className="access-btn" onClick={()=>{setAccessOpen(true);setMenuOpen(false)}}><ShieldCheck size={13}/> 成員權限</button>}
        <button type="button" className="access-btn invite-btn" onClick={inviteFriends}><UserPlus size={13}/> 邀請朋友一起玩</button>
      </div>
      <div className="trip-chip"><span className="chip-dot"/> {rangeLabel(trip)}{trip.destination?` · ${trip.destination}`:''}</div>
      <nav>{nav.map(([id,label,Icon])=><button key={id} className={page===id?'nav-item active':'nav-item'} onClick={()=>{setPage(id);setMenuOpen(false)}}><Icon size={18}/><span>{label}</span>{page===id&&<i/>}</button>)}</nav>
      <div className="sidebar-bottom">
        <div className="travelers"><Users size={16}/><span>TRAVEL BUDDIES</span></div>
        {Object.keys(profiles).length
          ? <div className="profile-list">{Object.entries(profiles).map(([id,profile])=><div className="profile-chip" key={id}><Avatar profile={profile} size={28}/><span>{profile.name || '未命名'}</span></div>)}</div>
          : <div className="avatars">{trip.members.map(name=><span key={name} title={name}>{name.slice(0,1)}</span>)}</div>}
        <p>{trip.members.join('・')}的旅行<br/>把想去的地方都收藏起來。</p>
        <p className="install-hint">手機瀏覽器選單點「加入主畫面」，就能像 App 一樣開朋趣 ♡</p>
      </div>
    </aside>
    {menuOpen&&<div className="scrim" onClick={()=>setMenuOpen(false)}/>}
    <main className="main">
      <header className="topbar"><button className="hamburger" onClick={()=>setMenuOpen(true)}><Menu/></button><div className="crumb">{(trip.destination||trip.title).toUpperCase()} / <b>{title.toUpperCase()}</b></div><div className="top-actions"><span className="sync-status"><span/> {hasSupabase?'雲端模式':'本機預覽'}</span>{user?<><button className="profile-btn" onClick={()=>setProfileOpen(true)} title="編輯名字和頭貼"><Avatar profile={myProfile} size={26}/><span>{myProfile?.name || '設定名字'}</span></button><button className="login-btn" onClick={()=>signOut()}><LogOut size={15}/> 登出</button></>:<button className="login-btn" onClick={login}><LogIn size={15}/> Google 登入</button>}</div></header>
      <div className="content page-enter" key={`${trip.id}-${page}`}>
        {page==='home'&&<Home trip={trip} dates={dates} setPage={setPage} update={updateCurrentTrip}/>}
        {page==='itinerary'&&<Itinerary trip={trip} update={updateCurrentTrip} dates={dates} selectedDate={selectedDate||dates[0]} setSelectedDate={setSelectedDate} showBig={setBigText}/>}
        {page==='travel'&&<TravelMode trip={trip} dates={dates} showBig={setBigText} setPage={setPage}/>}
        {page==='weather'&&isTokyo&&<Weather/>}
        {page==='inbox'&&<Inbox trip={trip} update={updateCurrentTrip} dates={dates} showBig={setBigText} userId={user?.id || null} profiles={profiles}/>}
        {page==='map'&&<Suspense fallback={<div className="panel empty-state">地圖載入中…</div>}><TripMap trip={trip} update={updateCurrentTrip} dates={dates} showBig={setBigText}/></Suspense>}
        {page==='expenses'&&<Expenses trip={trip} update={updateCurrentTrip}/>}
        {page==='packing'&&<Packing trip={trip} update={updateCurrentTrip}/>}
        {page==='notes'&&<Notes trip={trip} update={updateCurrentTrip}/>}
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
      onSubmit={(nextAccess,nextTrips)=>{ update({ ...data, access: nextAccess, trips: nextTrips }); setAccessOpen(false); setToast('成員權限與身分設定已更新 ♡') }}
    />}
    <BigTextOverlay data={bigText} onClose={()=>setBigText(null)}/>
    {toast&&<div className="toast"><CheckCircle2 size={16}/>{toast}</div>}
  </div>
}

function AccessModal({trips,profiles,access,myId,onClose,onSubmit}) {
  const others = Object.entries(profiles)
    .filter(([id,profile]) => id !== myId && !profile.isAdmin)
    .sort((a,b) => (a[1].name || a[1].email || '').localeCompare(b[1].name || b[1].email || ''))
  // 身分設定可選的人：全部已登入者（含管理員自己）
  const everyone = Object.entries(profiles)
    .sort((a,b) => (b[0] === myId) - (a[0] === myId) ||
      (a[1].name || a[1].email || '').localeCompare(b[1].name || b[1].email || ''))
  const [checked,setChecked] = useState(() => {
    const init = {}
    for (const [id] of others) init[id] = new Set(access[id] || [])
    return init
  })
  // 身分對應 { tripId: { 成員名字: userId } }
  const [identity,setIdentity] = useState(() => {
    const init = {}
    for (const trip of trips) init[trip.id] = normalizeMemberUsers(trip.memberUsers, trip.members)
    return init
  })
  function setMemberUser(tripId,member,userId) {
    setIdentity(prev => ({ ...prev, [tripId]: assignMemberUser(prev[tripId], member, userId || '') }))
  }
  const [inviteCopied,setInviteCopied] = useState(false)
  async function inviteFromModal() {
    const ok = await copyInvite()
    setInviteCopied(ok)
    if (ok) setTimeout(()=>setInviteCopied(false), 3000)
  }
  function toggle(userId,tripId) {
    setChecked(prev => {
      const next = { ...prev, [userId]: new Set(prev[userId] || []) }
      if (next[userId].has(tripId)) next[userId].delete(tripId); else next[userId].add(tripId)
      return next
    })
  }
  function submit(e) {
    e.preventDefault()
    const nextAccess = { ...access }
    for (const [id] of others) nextAccess[id] = [...(checked[id] || [])]
    const nextTrips = trips.map(trip => ({
      ...trip,
      memberUsers: normalizeMemberUsers(identity[trip.id], trip.members)
    }))
    onSubmit(nextAccess, nextTrips)
  }
  return <div className="modal-scrim" onClick={onClose}>
    <form className="modal panel access-modal" onClick={e=>e.stopPropagation()} onSubmit={submit}>
      <div className="panel-head"><div><div className="eyebrow">MEMBER ACCESS</div><h3>成員權限</h3></div><button type="button" className="icon-button" onClick={onClose} aria-label="關閉"><X size={17}/></button></div>
      <p className="form-hint">只有你能看到全部行程。勾選要開放給每個人的行程，沒勾的他們就看不到；被開放的人可以在行程裡一起編輯（按喜歡、加情報、記帳、備忘）。</p>
      {!others.length
        ? <div className="empty-state">名單裡還沒有其他人。<br/>先邀請朋友登入一次並設定名字，她們就會出現在這裡讓你勾選 ♡
            <div className="empty-invite"><button type="button" className="primary-btn" onClick={inviteFromModal}><Copy size={14}/> {inviteCopied ? '複製好了，貼給朋友吧 ♡' : '複製邀請訊息'}</button></div>
          </div>
        : others.map(([id,profile])=><div className="access-member" key={id}>
            <div className="access-member-head"><Avatar profile={profile} size={34}/><div><b>{profile.name || '（還沒設定名字）'}</b><small>{profile.email || ''}</small></div></div>
            <div className="access-trips">
              {trips.map(trip=><label className="check access-check" key={trip.id}>
                <input type="checkbox" checked={checked[id]?.has(trip.id) || false} onChange={()=>toggle(id,trip.id)}/>
                <span>{trip.title}<small>{shortDate(trip.startDate)}–{shortDate(trip.endDate)}</small></span>
              </label>)}
            </div>
          </div>)}
      <div className="identity-section">
        <div className="eyebrow">WHO IS WHO</div>
        <h4>身分設定（備用調整）</h4>
        <p className="form-hint">平常不用設定：大家登入後，系統會用帳號名字自動辨認，對不上的會自己在情報收集箱認領身分，喜歡每個人只能按自己的。這裡是備用調整——有人認領錯了，才來這裡改或解除。同一位登入者在同一個行程只能是一個身分，改選會自動解除舊的。</p>
        {trips.map(trip=><div className="identity-trip" key={trip.id}>
          <b>{trip.title}</b>
          {trip.members.map(member=><label className="identity-row" key={member}>
            <span className="identity-member"><Heart size={15}/> {member}</span>
            <select value={identity[trip.id]?.[member] || ''} onChange={e=>setMemberUser(trip.id,member,e.target.value)} aria-label={`${trip.title}：${member} 是誰`}>
              <option value="">尚未認領</option>
              {everyone.map(([id,profile])=><option key={id} value={id}>
                {profile.name || '（還沒設定名字）'}{profile.email ? `（${profile.email}）` : ''}{id===myId ? ' · 你自己' : ''}
              </option>)}
            </select>
          </label>)}
        </div>)}
        {!everyone.length&&<p className="form-hint">還沒有任何人登入過，大家登入後會自動辨認或自己認領身分。</p>}
      </div>
      <div className="modal-actions">
        <button type="button" className="outline-btn" onClick={onClose}>取消</button>
        <button type="submit" className="primary-btn"><Lock size={14}/> 儲存權限與身分</button>
      </div>
    </form>
  </div>
}

function ProfileModal({user,initial,onClose,onSubmit}) {
  const googleName = user.user_metadata?.full_name || user.user_metadata?.name || ''
  const googleAvatar = user.user_metadata?.avatar_url || user.user_metadata?.picture || ''
  const [name,setName] = useState(initial?.name || googleName)
  const [avatar,setAvatar] = useState(initial?.avatar || '🐰')
  const [error,setError] = useState('')
  function submit(e) {
    e.preventDefault()
    if (!name.trim()) { setError('請填名字'); return }
    onSubmit({ name: name.trim().slice(0,30), avatar })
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
    img.onerror = () => setError('這張照片讀不進來，換一張試試')
    img.src = URL.createObjectURL(file)
  }
  return <div className="modal-scrim" onClick={onClose}>
    <form className="modal panel profile-modal" onClick={e=>e.stopPropagation()} onSubmit={submit}>
      <div className="panel-head"><div><div className="eyebrow">YOUR PROFILE</div><h3>設定名字和頭貼</h3></div><button type="button" className="icon-button" onClick={onClose} aria-label="關閉"><X size={17}/></button></div>
      <div className="profile-preview"><Avatar profile={{name,avatar}} size={72}/><div><b>{name.trim() || '你的名字'}</b><small>大家會在網站上看到這個名字和頭貼</small></div></div>
      <label>名字<input value={name} onChange={e=>setName(e.target.value)} placeholder="例如：小涵" maxLength={30} required/></label>
      <label>選一個頭貼</label>
      <div className="avatar-grid">
        {AVATAR_CHOICES.map(choice=><button key={choice} type="button" className={avatar===choice?'avatar-choice selected':'avatar-choice'} onClick={()=>setAvatar(choice)} aria-label={`頭貼 ${choice}`}>{choice}</button>)}
        {googleAvatar&&<button type="button" className={avatar===googleAvatar?'avatar-choice photo selected':'avatar-choice photo'} onClick={()=>setAvatar(googleAvatar)} title="用 Google 頭貼"><img src={googleAvatar} alt="Google 頭貼" referrerPolicy="no-referrer"/></button>}
        <label className={isImageAvatar(avatar)&&avatar!==googleAvatar?'avatar-choice photo selected upload':'avatar-choice upload'} title="上傳自己的照片">
          {isImageAvatar(avatar)&&avatar!==googleAvatar?<img src={avatar} alt="上傳的頭貼"/>:<Camera size={18}/>}
          <input type="file" accept="image/*" onChange={onPhoto} hidden/>
        </label>
      </div>
      <p className="form-hint">最後一個是上傳自己的照片{googleAvatar?'，倒數第二個是你的 Google 頭貼':''}。之後隨時點右上角自己的頭貼就能改。</p>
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
    startDate: initial?.startDate || today,
    endDate: initial?.endDate || today,
    members: initial ? initial.members.join('、') : ''
  })
  const [error,setError] = useState('')
  function submit(e) {
    e.preventDefault()
    if (!form.title.trim()) { setError('請填行程標題'); return }
    if (!form.startDate || !form.endDate) { setError('請選擇開始與結束日期'); return }
    if (form.endDate < form.startDate) { setError('結束日期不能早於開始日期'); return }
    if (!parseMembers(form.members).length) { setError('至少要有一位成員（用逗號或換行分隔名字）'); return }
    onSubmit(form)
  }
  return <div className="modal-scrim" onClick={onClose}>
    <form className="modal panel" onClick={e=>e.stopPropagation()} onSubmit={submit}>
      <div className="panel-head"><div><div className="eyebrow">{mode==='edit'?'EDIT TRIP':'NEW TRIP'}</div><h3>{mode==='edit'?'編輯行程資料':'新增行程'}</h3></div><button type="button" className="icon-button" onClick={onClose} aria-label="關閉"><X size={17}/></button></div>
      <label>行程標題<input value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="例如：京都賞楓之旅" required/></label>
      <label>副標題（選填）<input value={form.subtitle} onChange={e=>setForm({...form,subtitle:e.target.value})} placeholder="例如：OUR AUTUMN TRIP"/></label>
      <label>目的地<input value={form.destination} onChange={e=>setForm({...form,destination:e.target.value})} placeholder="例如：京都"/></label>
      <div className="form-row">
        <label>開始日期<input type="date" value={form.startDate} onChange={e=>setForm({...form,startDate:e.target.value})} required/></label>
        <label>結束日期<input type="date" value={form.endDate} onChange={e=>setForm({...form,endDate:e.target.value})} required/></label>
      </div>
      <label>成員名字<textarea value={form.members} onChange={e=>setForm({...form,members:e.target.value})} placeholder={'用逗號或換行分隔，例如：\n小明、小華\n或每行一個名字'} required/></label>
      {mode==='edit'&&<p className="form-hint">改日期不會刪除已排的行程項目；改成員後，收集箱投票與記帳分攤會依新名單計算。</p>}
      {error&&<p className="form-error">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="outline-btn" onClick={onClose}>取消</button>
        <button type="submit" className="primary-btn"><CheckCircle2 size={15}/> {mode==='edit'?'儲存修改':'建立行程'}</button>
      </div>
    </form>
  </div>
}

function PageHeading({eyebrow,title,desc,extra}) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow} <span className="heading-hearts">♡ ✦ ♡</span></div><h1>{title}</h1><p>{desc}</p></div>{extra}</div>
}

function Home({trip,dates,setPage,update}) {
  const count=Object.values(trip.itinerary||{}).flat().length
  const rate=normalizeRate(trip.exchangeRate)
  const totalTWD=(trip.expenses||[]).reduce((s,e)=>s+expenseTWD(e,rate),0)
  const isTokyo=trip.id===TOKYO_TRIP_ID
  const [coverError,setCoverError]=useState('')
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
      <div className="eyebrow hero-eyebrow">{isTokyo?'A LITTLE ESCAPE TO JAPAN':`A LITTLE ESCAPE${trip.destination?` TO ${trip.destination}`:''}`}</div>
      <h1>{trip.title}</h1>
      <p>{trip.destination?`${trip.destination} · `:''}{rangeLabel(trip)} · {dates.length} 天</p>
      <div className="hero-tags">
        <span className="hero-countdown">{countdownLabel(trip,todayLocal())}</span>
        {trip.flightInfo&&<span><Plane size={14}/> {trip.flightInfo.outbound.code} · {trip.flightInfo.inbound.code}</span>}
        <span><Users size={14}/> {trip.members.join('・')}</span>
      </div>
    </div>
    <div className="hero-cover-actions">
      <label className="hero-cover-btn"><ImagePlus size={14}/> {trip.coverImage?'換封面':'設定封面照'}<input type="file" accept="image/*" onChange={onCover} hidden/></label>
      {trip.coverImage&&<button type="button" className="hero-cover-btn" onClick={()=>update({...trip,coverImage:''})}>移除</button>}
    </div>
  </section>
  {coverError&&<p className="form-error">{coverError}</p>}
  <div className="section-title"><div><div className="eyebrow">OUR JOURNEY</div><h2>旅行小總覽</h2></div><span className="muted">{shortDate(trip.startDate)} — {shortDate(trip.endDate)}</span></div>
  <div className="stats-grid">
    <Stat icon={CalendarDays} label="旅行天數" value={`${dates.length} DAYS`} note={rangeLabel(trip)}/>
    <Stat icon={MapPin} label="已安排項目" value={count} note="個行程項目"/>
    <Stat icon={Wallet} label="已記錄旅費" value={formatTWD(totalTWD)} note="換算台幣 · 共同記帳"/>
    <Stat icon={Users} label="旅行夥伴" value={String(trip.members.length).padStart(2,'0')} note={trip.members.join('・')}/>
  </div>
  <div className="home-grid">
    {trip.flightInfo
      ?<div className="panel"><div className="panel-head"><div><div className="eyebrow">FLIGHT DETAILS</div><h3>航班資訊</h3></div><Plane size={19}/></div><div className="flight-row"><div><small>{trip.flightInfo.outbound.label}</small><b>{trip.flightInfo.outbound.code}</b><span>{trip.flightInfo.outbound.detail}</span></div><div className="flight-line">✈ ─────────</div><div><small>{trip.flightInfo.inbound.label}</small><b>{trip.flightInfo.inbound.code}</b><span>{trip.flightInfo.inbound.detail}</span></div></div></div>
      :<div className="panel"><div className="panel-head"><div><div className="eyebrow">TRIP DETAILS</div><h3>行程資訊</h3></div><MapPin size={19}/></div><div className="flight-row"><div><small>目的地</small><b>{trip.destination||'待定'}</b><span>{rangeLabel(trip)}</span></div><div className="flight-line">♡ ─────────</div><div><small>成員</small><b>{trip.members.length} 人</b><span>{trip.members.join('・')}</span></div></div></div>}
    <div className="panel highlight-panel"><div className="eyebrow">DON'T FORGET</div><h3>旅行小提醒</h3>{isTokyo
      ?<><p>1/20 河口湖富士山一日遊，出發前記得再次確認雲量與能見度。</p><button className="text-link" onClick={()=>setPage('weather')}>查看富士山天氣 <span>→</span></button></>
      :<><p>把想去的地方先丟進情報收集箱，全部成員都喜歡後就能一鍵加入行程。</p><button className="text-link" onClick={()=>setPage('inbox')}>打開情報收集箱 <span>→</span></button></>}</div>
  </div>
  <div className="quick-links"><button onClick={()=>setPage('travel')}>旅途模式 <span>→</span></button><button onClick={()=>setPage('itinerary')}>打開每日行程 <span>→</span></button><button onClick={()=>setPage('packing')}>行李清單 <span>→</span></button><button onClick={()=>setPage('expenses')}>記錄旅費 <span>→</span></button></div>
  </>;
}
function Stat({icon:Icon,label,value,note}) { return <div className="stat-card"><div className="stat-icon"><Icon size={18}/></div><small>{label}</small><b>{value}</b><span>{note}</span></div> }

function Itinerary({trip,update,dates,selectedDate,setSelectedDate,showBig}) {
  const [form,setForm]=useState({time:'上午',title:'',area:'',note:''})
  const items=trip.itinerary?.[selectedDate]||[]
  const home=lodgingPlace(trip.lodging)
  const lodgingRow=(kind)=>(<div className="timeline-item lodging-timeline-item" key={`lodging-${kind}`}><div className="timeline-dot lodging-dot"/><div className="timeline-time"><House size={13}/>{kind==='start'?'出發':'結束'}</div><div className="timeline-card lodging-timeline-card"><span className="item-thumb item-thumb-icon lodging-thumb"><House size={20}/></span><div className="timeline-card-body"><h4>{kind==='start'?`從${home.title}出發`:`回${home.title}`}</h4>{home.address&&<p className="item-address">{home.address}</p>}{home.note&&<small>{home.note}</small>}<div className="item-actions"><button type="button" className="mini-btn" onClick={()=>showBig(bigTextOf(home))}><Type size={12}/> 給店員看</button><a className="mini-btn" href={mapsDirectionsUrl(home)} target="_blank" rel="noreferrer"><Navigation size={12}/> 導航回住宿</a></div></div></div></div>)
  const theme=trip.dayThemes?.[selectedDate]
  function add(e){e.preventDefault();if(!form.title.trim())return;update({...trip,itinerary:{...trip.itinerary,[selectedDate]:[...items,{...form,id:uid()}]}});setForm({time:'上午',title:'',area:'',note:''})}
  function remove(id){update({...trip,itinerary:{...trip.itinerary,[selectedDate]:items.filter(x=>x.id!==id)}})}
  return <><PageHeading eyebrow="PLAN YOUR DAYS" title="每日行程" desc="一天一至兩個相近區域，留一點時間給意外的驚喜。"/>
    <div className="date-strip" style={{gridTemplateColumns:`repeat(${Math.min(dates.length,8)},1fr)`}}>{dates.map(d=><button key={d} onClick={()=>setSelectedDate(d)} className={selectedDate===d?'date-pill selected':'date-pill'}><small>{monthOf(d)}</small><b>{Number(d.slice(8,10))}</b><span>{weekdayOf(d)}</span></button>)}</div>
    <div className="itinerary-layout"><div className="panel itinerary-panel"><div className="panel-head"><div><div className="eyebrow">{selectedDate.replaceAll('-','.')}</div><h3>{theme?.theme||'Today’s little adventure'} {theme?.status&&<span className={`status-tag ${theme.status==='候選'?'candidate':'confirmed'}`}>{theme.status}</span>}</h3></div><span className="count-badge">{items.length} ITEMS</span></div>
      {items.length===0&&!home?<div className="empty-state">今天還沒有安排。去情報收集箱，全部成員都按喜歡後按「加入行程」，就會自動排進來 ♡</div>:<div className="timeline">{home&&lodgingRow('start')}{items.length===0&&<div className="empty-state">今天還沒有安排。去情報收集箱，全部成員都按喜歡後按「加入行程」，就會自動排進來 ♡</div>}{items.map((it)=><div className="timeline-item" key={it.id}><div className="timeline-dot"/><div className="timeline-time"><Clock3 size={13}/>{it.time}</div><div className="timeline-card">{it.image?<img className="item-thumb" src={it.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none'}}/>:(()=>{const CatIcon=CATEGORY_ICONS[it.category]||MapPin;return <span className="item-thumb item-thumb-icon"><CatIcon size={20}/></span>})()}<div className="timeline-card-body"><h4>{it.title}{it.status&&<span className={`status-tag ${it.status==='候選'?'candidate':'confirmed'}`}>{it.status}</span>}</h4><p><MapPin size={13}/>{it.area||'地點待補'}</p>{it.address&&<p className="item-address">{it.address}</p>}{it.note&&<small>{it.note}</small>}{it.link&&<a className="item-link" href={it.link} target="_blank" rel="noreferrer">看影片 <ExternalLink size={11}/></a>}<div className="item-actions"><button type="button" className="mini-btn" onClick={()=>showBig(bigTextOf(it))}><Type size={12}/> 給店員看</button><a className="mini-btn" href={mapsDirectionsUrl(it)} target="_blank" rel="noreferrer"><Navigation size={12}/> 導航</a></div></div><button className="icon-button" onClick={()=>remove(it.id)} aria-label="刪除"><Trash2 size={15}/></button></div></div>)}{home&&items.length>0&&lodgingRow('end')}</div>}
    </div><form className="panel add-panel" onSubmit={add}><div className="eyebrow">ADD A STOP</div><h3>新增行程</h3><label>時間<select value={form.time} onChange={e=>setForm({...form,time:e.target.value})}>{['上午','中午','下午','晚上','全天','自訂時間'].map(x=><option key={x}>{x}</option>)}</select></label><label>景點／活動<input value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="想去的地方..." required/></label><label>區域<input value={form.area} onChange={e=>setForm({...form,area:e.target.value})} placeholder="例如：淺草"/></label><label>備註<textarea value={form.note} onChange={e=>setForm({...form,note:e.target.value})} placeholder="交通、預約或想做的事..."/></label><button className="primary-btn"><Plus size={16}/> 加入行程</button></form></div>
  </>;
}
function Weather() {
  const [result,setResult]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState('')
  async function refresh(){
    setLoading(true);setError('')
    try {
      const url='https://api.open-meteo.com/v1/forecast?latitude=35.498&longitude=138.768&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,snowfall_sum&timezone=Asia%2FTokyo&forecast_days=16'
      const r=await fetch(url);if(!r.ok)throw new Error('天氣服務暫時無法連線');const j=await r.json();setResult(j.daily)
    } catch(e){setError(e.message)} finally{setLoading(false)}
  }
  useEffect(()=>{refresh()},[])
  const fmt=d=>`${Number(d.slice(5,7))}/${Number(d.slice(8,10))}`
  const code=c=>c===0?'晴朗':c<=3?'多雲':c<=48?'霧':c<=67?'雨':c<=77?'降雪':c<=82?'陣雨':'雷雨'
  return <><PageHeading eyebrow="FUJI WEATHER WATCH" title="富士山天氣" desc="追蹤河口湖周邊天氣，出發前再確認雲量與能見度。 " extra={<button className="outline-btn" onClick={refresh}><RefreshCw size={15}/> 更新預報</button>}/>
    <div className="weather-note"><Sparkles size={18}/><div><b>拍攝小目標：看見完整的富士山 ♡</b><p>目前資料來自河口湖座標附近的 Open-Meteo。預報只涵蓋近期天數，距離 2027/01/20 太遠時不會有可靠逐日預報。</p></div></div>
    {loading&&<div className="panel empty-state">正在取得河口湖天氣…</div>}{error&&<div className="panel error-box">{error}。請稍後再試。</div>}
    {result&&<><div className="weather-summary panel"><div><div className="eyebrow">KAWAGUCHIKO · YAMANASHI</div><h2>河口湖天氣預報</h2><p>座標約 35.50°N, 138.77°E</p></div><CloudSun size={48}/></div><div className="weather-grid">{result.time.map((d,i)=><div className={`weather-day ${d==='2027-01-20'?'focus-day':''}`} key={d}><small>{fmt(d)}</small><b>{code(result.weather_code[i])}</b><span>{Math.round(result.temperature_2m_max[i])}° / {Math.round(result.temperature_2m_min[i])}°</span><small>降雨 {result.precipitation_probability_max?.[i]??'—'}%</small><small>降雪 {result.snowfall_sum?.[i]??0} cm</small></div>)}</div></>}
    <p className="fine-print">提醒：天氣預報不等於富士山能見度。山頂是否被雲遮住，仍需搭配即時攝影機、雲量與當地觀測判斷。長期日期請在出發前 7～10 天及前 1～3 天重新確認。</p>
  </>;
}

function Inbox({trip,update,dates,showBig,userId,profiles={}}) {
  const members=trip.members
  const memberUsers=normalizeMemberUsers(trip.memberUsers,members)
  const myMember=memberForUser(memberUsers,members,userId)
  const unassigned=members.filter(m=>!memberUsers[m])
  const [url,setUrl]=useState(''),[title,setTitle]=useState(''),[area,setArea]=useState(''),[note,setNote]=useState(''),[category,setCategory]=useState('景點'),[filter,setFilter]=useState('全部'),[by,setBy]=useState(members[0]||'')
  const [dateChoice,setDateChoice]=useState({}),[timeChoice,setTimeChoice]=useState({})
  // 自動抓取狀態：idle | hint（已貼上）| loading | success | error
  const [preview,setPreview]=useState({status:'idle',message:'',image:'',siteName:'',forUrl:'',autoTitle:'',autoNote:''})
  const links=trip.links||[]
  const shown=filter==='全部'?links:links.filter(x=>x.category===filter)
  function resetForm(){setUrl('');setTitle('');setArea('');setNote('');setPreview({status:'idle',message:'',image:'',siteName:'',forUrl:'',autoTitle:'',autoNote:''})}
  function add(e){
    e.preventDefault();if(!url.trim())return
    const fetched=preview.forUrl===url.trim()?preview:{image:'',siteName:''}
    update({...trip,links:[{id:uid(),url:url.trim(),title:title.trim(),area:area.trim(),note,category,likes:[],by,created:new Date().toISOString(),...(fetched.image?{image:fetched.image}:{}),...(fetched.siteName?{siteName:fetched.siteName}:{})},...links]})
    resetForm()
  }
  function onUrlChange(value){
    setUrl(value)
    // 網址改了，之前抓到的縮圖/狀態就不再對應這條連結
    if(preview.forUrl&&preview.forUrl!==value.trim())setPreview(prev=>prev.status==='hint'?{...prev,image:'',siteName:'',forUrl:''}:{status:'idle',message:'',image:'',siteName:'',forUrl:'',autoTitle:prev.autoTitle,autoNote:prev.autoNote})
  }
  function onUrlPaste(e){
    const pasted=e.clipboardData?.getData('text')?.trim()||''
    if(/^https?:\/\//i.test(pasted))setPreview(prev=>({...prev,status:'hint',message:'連結貼上了 ♡ 按「自動抓取」可以試著帶入標題、說明和縮圖。'}))
  }
  async function fetchPreview(){
    const target=url.trim()
    if(!target||preview.status==='loading')return
    setPreview(prev=>({...prev,status:'loading',message:'正在抓取標題和縮圖…'}))
    try{
      const r=await fetch('/api/link-preview',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({url:target})})
      const contentType=r.headers.get('content-type')||''
      if(!contentType.includes('application/json')){
        // 本機 vite dev 沒有 /api，SPA fallback 會回 index.html
        throw new Error('本機開發模式沒有自動抓取功能，部署到 Vercel 後就可以用了。現在先手動填標題和備註就好。')
      }
      const data=await r.json().catch(()=>null)
      if(!data?.ok)throw new Error(data?.message||'自動抓取失敗，請手動填標題和備註就好。')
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
        message:`抓到了${data.siteName?`（${data.siteName}）`:''} ♡ 檢查一下標題和備註，選好分類就能收進情報箱。${kept.length?`你手動填的${kept.join('和')}沒有被覆蓋。`:''}`})
    }catch(err){
      setPreview(prev=>({...prev,status:'error',image:'',siteName:'',forUrl:'',message:err.message||'自動抓取失敗，請手動填標題和備註就好。'}))
    }
  }
  function del(id){update({...trip,links:links.filter(x=>x.id!==id)})}
  function toggle(link,member){
    // 喜歡只能本人按：不是本人就直接擋下（不只靠按鈕 disabled）
    if(!canLike(memberUsers,member,userId))return
    update({...trip,links:links.map(x=>x.id===link.id?toggleLike(x,member):x)})
  }
  function claim(member){
    const claimed=claimMember(memberUsers,member,userId)
    if(!claimed)return
    update({...trip,memberUsers:claimed})
  }
  function addToItinerary(link){
    const date=dateChoice[link.id]||defaultDateForLink(link,{id:trip.id,dates})
    const time=timeChoice[link.id]||defaultTimeForCategory(link.category)
    update(addLinkToItinerary(trip,link,{date,time,id:uid(),members,dates,tripId:trip.id}))
  }
  return <><PageHeading eyebrow="COLLECT INSPIRATION" title="情報收集箱" desc={`先把想去的地方放在這裡。${members.length} 位成員都按喜歡後，按「加入行程」就會自動排進每日行程。`}/>
    {!userId
      ?<div className="like-lock-note panel"><Lock size={16}/><span>喜歡只能本人按。請先用 Google 登入，登入後系統會認你的帳號，你只能按自己的那顆愛心喔。</span></div>
      :!myMember
        ?(unassigned.length>0
          ?<div className="claim-card panel">
              <div className="claim-head"><Heart size={20}/><div><b>你是誰？</b><span>點一下你的名字，之後愛心就認你的帳號，只能按自己的喜歡。</span></div></div>
              <div className="claim-row">{unassigned.map(member=><button key={member} type="button" className="claim-btn" onClick={()=>claim(member)}><Heart size={20} fill="none" strokeWidth={2.4}/>{member}</button>)}</div>
              <small>認領後不能自己改喔，選錯的話請管理員在「成員權限」幫你調整。</small>
            </div>
          :<div className="like-lock-note panel"><Lock size={16}/><span>成員身分都已經被認領了。如果你是其中一位但認領錯了，請管理員在「成員權限」幫你調整。</span></div>)
        :unassigned.length>0
          ?<div className="like-lock-note panel"><Heart size={16}/><span>你是「{myMember}」，只能按自己的愛心。等 {unassigned.join('、')} 登入後認領身分，她們就能按喜歡了。</span></div>
          :null}
    <form className="panel link-form" onSubmit={add}><div className="eyebrow">DROP A LINK</div><h3>分享一個旅行情報</h3>
      <div className="form-row url-row"><input type="url" required value={url} onChange={e=>onUrlChange(e.target.value)} onPaste={onUrlPaste} placeholder="貼上網址 https://..."/><button type="button" className="outline-btn fetch-btn" onClick={fetchPreview} disabled={!url.trim()||preview.status==='loading'}><Sparkles size={14}/> {preview.status==='loading'?'抓取中…':'自動抓取'}</button><select value={category} onChange={e=>setCategory(e.target.value)} aria-label="分類">{linkCategories.map(x=><option key={x}>{x}</option>)}</select></div>
      {preview.status!=='idle'&&<div className={`preview-status ${preview.status}`} role="status">{preview.image&&preview.forUrl===url.trim()&&<img className="preview-thumb" src={preview.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none'}}/>}<p>{preview.message}</p></div>}
      <div className="form-row"><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="標題（選填，可自動抓取）"/><input value={area} onChange={e=>setArea(e.target.value)} placeholder="區域（選填）"/></div><div className="form-row"><label className="inline-label">分享者<select value={by} onChange={e=>setBy(e.target.value)}>{members.map(m=><option key={m}>{m}</option>)}</select></label><span/></div><textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="補充你看到的重點、想去的原因或貼文內容..."/><div className="form-foot"><small>貼上連結後按「自動抓取」，會試著帶入公開網頁的標題、說明和縮圖。Instagram／Threads 可能因登入限制抓不到，那就手動填，連結一樣收得進來。</small><button className="primary-btn"><Plus size={16}/> 收進情報箱</button></div></form>
    <div className="section-title"><div><div className="eyebrow">SAVED LINKS</div><h2>大家分享的情報</h2></div><span className="muted">{shown.length} / {links.length} LINKS</span></div>
    <div className="filter-chips">{['全部',...linkCategories].map(c=><button key={c} type="button" className={filter===c?'filter-chip active':'filter-chip'} onClick={()=>setFilter(c)}>{c}{c!=='全部'&&<span>{links.filter(x=>x.category===c).length}</span>}</button>)}</div>
    <div className="saved-list">{shown.map(x=>{
      const likes=Array.isArray(x.likes)?x.likes:[]
      const count=likeCount(x,members)
      const addedDate=findAddedDate(trip.itinerary,x.id)
      const ready=canAddToItinerary(x,members)
      const CatIcon=CATEGORY_ICONS[x.category]||Link2
      return <div className={`saved-link panel${ready?' all-liked':''}`} key={x.id}>{x.image?<img className="inbox-thumb" src={x.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.outerHTML='<span class=\"inbox-thumb inbox-thumb-icon\">♡</span>'}}/>:<span className="inbox-thumb inbox-thumb-icon"><CatIcon size={24}/></span>}<div className="saved-body"><span className="tag">{x.category||'其他'}</span>{x.area&&<span className="tag area-tag">{x.area}</span>}<a href={x.url} target="_blank" rel="noreferrer">{x.title||x.url}<ExternalLink size={13}/></a>{x.title&&<small className="saved-url">{x.url}</small>}{x.address&&<p className="item-address">{x.address}</p>}{x.note&&<p>{x.note}</p>}<small>{x.siteName?`${x.siteName} · `:''}{x.by||'分享者待確認'}{x.created?` · ${new Date(x.created).toLocaleDateString('zh-TW')}`:''}</small>
        <div className={`like-zone${ready?' ready':''}`}>
          <div className="like-head">
            <span className="like-hearts" aria-hidden="true">{members.map((m,i)=><Heart key={m} size={26} className={i<count?'filled':''} fill={i<count?'currentColor':'none'} strokeWidth={2.4}/>)}</span>
            <span className="like-count">{ready?'全員都喜歡！可以加入行程了 ♡':`${count}/${members.length} 人喜歡${count>0?`，還差 ${members.length-count} 人`:''}`}</span>
          </div>
          <div className="like-row">{members.map(member=>{
            const mine=canLike(memberUsers,member,userId)
            const liked=likes.includes(member)
            const boundProfile=memberUsers[member]?profiles[memberUsers[member]]:null
            return <button key={member} type="button" disabled={!mine}
              className={`like-btn${liked?' liked':''}${mine?' mine':' locked'}`}
              onClick={()=>toggle(x,member)} aria-pressed={liked}
              title={mine?'按你的喜歡':memberUsers[member]?'只有本人能按':'等本人登入後認領身分'}
              aria-label={mine?`${member}（你）${liked?'已喜歡，點一下取消':'按喜歡'}`:`${member}${liked?'已喜歡':''}，${memberUsers[member]?'只有本人能按':'等本人認領'}`}>
              <Heart size={24} className="like-heart-icon" fill={liked?'currentColor':'none'} strokeWidth={2.4}/>
              {boundProfile&&<Avatar profile={boundProfile} size={26}/>}
              <span className="like-btn-label"><span>{member}{mine?'（你）':''}</span>{!memberUsers[member]&&<small>等本人認領</small>}</span>
              {!mine&&memberUsers[member]&&<Lock size={13} className="like-lock-icon"/>}
            </button>
          })}</div>
          <p className="like-only-note">喜歡只能本人按，不能代按別人喔</p>
        </div>
        <div className="item-actions"><button type="button" className="mini-btn" onClick={()=>showBig(bigTextOf(x))}><Type size={12}/> 給店員看</button><a className="mini-btn" href={mapsDirectionsUrl(x)} target="_blank" rel="noreferrer"><Navigation size={12}/> 導航</a></div>
        <div className="add-itinerary-row">
          <label>日期<select value={dateChoice[x.id]||defaultDateForLink(x,{id:trip.id,dates})} onChange={e=>setDateChoice({...dateChoice,[x.id]:e.target.value})} disabled={!!addedDate}>{dates.map(d=><option key={d} value={d}>{shortDate(d)}（{weekdayOf(d)}）</option>)}</select></label>
          <label>時間<select value={timeChoice[x.id]||defaultTimeForCategory(x.category)} onChange={e=>setTimeChoice({...timeChoice,[x.id]:e.target.value})} disabled={!!addedDate}>{['上午','中午','下午','晚上','全天'].map(t=><option key={t}>{t}</option>)}</select></label>
          {addedDate
            ?<button type="button" className="primary-btn added-btn" disabled><CheckCircle2 size={15}/> 已加入 {shortDate(addedDate)} 行程</button>
            :<button type="button" className="primary-btn" disabled={!ready} onClick={()=>addToItinerary(x)}><Plus size={15}/> {ready?'加入行程':`加入行程（還差 ${members.length-count} 人喜歡）`}</button>}
        </div>
      </div><button className="icon-button" onClick={()=>del(x.id)} aria-label="刪除"><Trash2 size={15}/></button></div>
    })}{!shown.length&&<div className="empty-state panel">{links.length?'這個分類還沒有情報。':'還沒有情報，看到喜歡的連結就丟進來吧 ♡'}</div>}</div>
  </>;
}
function Expenses({trip,update}) {
  const members=trip.members
  const rate=normalizeRate(trip.exchangeRate)
  const [form,setForm]=useState({title:'',amount:'',currency:'JPY',payer:members[0]||'',split:[...members],date:trip.startDate})
  const [rateInput,setRateInput]=useState(String(rate))
  const list=trip.expenses||[]
  function add(e){e.preventDefault();if(!form.title||Number(form.amount)<=0||!form.split.length)return;update({...trip,expenses:[{...form,id:uid(),amount:Number(form.amount)},...list]});setForm({...form,title:'',amount:''})}
  function del(id){update({...trip,expenses:list.filter(x=>x.id!==id)})}
  function saveRate(){
    const next=Number(rateInput)
    if(!Number.isFinite(next)||next<=0||next>=10){setRateInput(String(rate));return}
    if(next!==rate)update({...trip,exchangeRate:next})
  }
  const totalTWD=list.reduce((s,x)=>s+expenseTWD(x,rate),0)
  const totalJPY=list.filter(x=>expenseCurrency(x)==='JPY').reduce((s,x)=>s+Number(x.amount||0),0)
  const totals=members.map(name=>({name,
    paid:list.filter(x=>x.payer===name).reduce((s,x)=>s+expenseTWD(x,rate),0),
    share:list.reduce((s,x)=>s+(x.split||[]).includes(name)?expenseTWD(x,rate)/(x.split||[]).length:0,0)}))
  const settlements=useMemo(()=>{
    const balances=totals.map(x=>({name:x.name,balance:Math.round(x.paid-x.share)}))
    const residual=balances.reduce((s,x)=>s+x.balance,0)
    if(residual!==0&&balances.length){
      const target=balances.reduce((a,b)=>Math.abs(b.balance)>Math.abs(a.balance)?b:a)
      target.balance-=residual
    }
    const debtors=balances.filter(x=>x.balance<0).map(x=>({...x,amount:-x.balance})).sort((a,b)=>b.amount-a.amount)
    const creditors=balances.filter(x=>x.balance>0).map(x=>({...x,amount:x.balance})).sort((a,b)=>b.amount-a.amount)
    const transfers=[]
    let i=0,j=0
    while(i<debtors.length&&j<creditors.length){
      const pay=Math.min(debtors[i].amount,creditors[j].amount)
      if(pay>0)transfers.push({from:debtors[i].name,to:creditors[j].name,amount:pay})
      debtors[i].amount-=pay;creditors[j].amount-=pay
      if(debtors[i].amount===0)i++
      if(creditors[j].amount===0)j++
    }
    return transfers
  },[list,members.join(','),rate])
  const isTokyo=trip.id===TOKYO_TRIP_ID
  return <><PageHeading eyebrow="TRIP BUDGET" title="旅費記帳" desc="日圓和台幣都能記，結算統一換算成台幣，誰先付款、怎麼分攤都清楚。"/>
    <div className="expense-total panel"><div><div className="eyebrow">TOTAL EXPENSES</div><small>目前記錄總額（換算台幣）</small><strong>{formatTWD(totalTWD)}</strong>{totalJPY>0&&<small>其中日圓支出 {formatJPY(totalJPY)}，匯率 1 JPY = {rate} TWD</small>}</div><Wallet size={38}/></div>
    <div className="expense-layout"><div>
    <form className="panel add-panel" onSubmit={add}><div className="eyebrow">ADD EXPENSE</div><h3>新增一筆支出</h3><label>項目<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="例如：晚餐"/></label>
      <div className="form-row amount-row"><label>金額<input required type="number" min="1" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="0"/></label>
      <label>幣別<select value={form.currency} onChange={e=>setForm({...form,currency:e.target.value})}><option value="JPY">日圓 ¥</option><option value="TWD">台幣 NT$</option></select></label></div>
      {form.amount>0&&<p className="form-hint">約 {formatTWD(expenseTWD(form,rate))}</p>}
      <label>付款人<select value={form.payer} onChange={e=>setForm({...form,payer:e.target.value})}>{members.map(x=><option key={x}>{x}</option>)}</select></label><label>分攤成員<div className="check-row">{members.map(x=><label className="check" key={x}><input type="checkbox" checked={form.split.includes(x)} onChange={e=>setForm({...form,split:e.target.checked?[...form.split,x]:form.split.filter(y=>y!==x)})}/>{x}</label>)}</div></label><label>日期<input type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label><button className="primary-btn"><Plus size={16}/> 新增支出</button></form>
    <div className="panel rate-panel"><div className="eyebrow">EXCHANGE RATE</div><h3>匯率設定</h3>
      <label className="rate-row">1 日圓 = <input type="number" step="0.001" min="0.001" value={rateInput} onChange={e=>setRateInput(e.target.value)} onBlur={saveRate} aria-label="匯率"/> 台幣</label>
      <p className="form-hint">改完離開欄位就會儲存，總額與結算會用新匯率重算。</p></div>
    </div>
    <div><div className="split-grid" style={{gridTemplateColumns:`repeat(${Math.min(members.length,3)},1fr)`}}>{totals.map(x=><div className="split-card panel" key={x.name}><span>{x.name.slice(0,1)}</span><small>{x.name} 已付款</small><b>{formatTWD(x.paid)}</b><small>應分攤</small><b>{formatTWD(x.share)}</b><small className={x.paid-x.share>=0?'positive':'negative'}>{x.paid-x.share>=0?'多付':'尚需分攤'} {formatTWD(Math.abs(x.paid-x.share))}</small></div>)}</div><div className="settlement panel"><div className="eyebrow">SETTLEMENT</div><h3>最終結算建議（台幣）</h3>{!list.length?<p className="settlement-empty">還沒有支出紀錄，記帳後這裡會算出誰要付給誰多少。{isTokyo?'富士山 KKday NT$1,604 可以用台幣幣別直接記入。':''}</p>:settlements.length?settlements.map((t,i)=><div className="settlement-row" key={i}><span><b>{t.from}</b> 付給 <b>{t.to}</b></span><strong>{formatTWD(t.amount)}</strong></div>):<p className="settlement-empty">大家已結清，不用再互相付款 ♡</p>}</div><div className="section-title"><div><div className="eyebrow">TRANSACTIONS</div><h2>支出明細</h2></div></div><div className="transaction-list">{list.map(x=><div className="transaction panel" key={x.id}><div><b>{x.title}</b><small>{x.date} · {x.payer} 付款 · 分攤：{(x.split||[]).join('、')}</small></div><strong>{formatExpense(x,rate)}{expenseCurrency(x)==='JPY'&&<small className="txn-twd">≈ {formatTWD(expenseTWD(x,rate))}</small>}</strong><button className="icon-button" onClick={()=>del(x.id)}><Trash2 size={14}/></button></div>)}{!list.length&&<div className="empty-state panel">還沒有支出紀錄。</div>}</div></div></div>
  </>;
}
function Notes({trip,update}) {
  const [text,setText]=useState('')
  const notes=trip.notes||[]
  function add(e){e.preventDefault();if(!text.trim())return;update({...trip,notes:[{id:uid(),text,created:new Date().toISOString()},...notes]});setText('')}
  return <><PageHeading eyebrow="LITTLE REMINDERS" title="收藏備忘" desc="把購物清單、提醒和臨時想到的小事放在這裡。"/>
    <form className="panel note-form" onSubmit={add}><textarea value={text} onChange={e=>setText(e.target.value)} placeholder="例如：記得帶護照、想買的藥妝、餐廳預約資訊..." required/><button className="primary-btn"><Plus size={16}/> 新增備忘</button></form>
    <div className="notes-grid">{notes.map(n=><div className="note-card" key={n.id}><span>♡</span><p>{n.text}</p><small>{n.created?new Date(n.created).toLocaleDateString('zh-TW'):''}</small><button className="icon-button" onClick={()=>update({...trip,notes:notes.filter(x=>x.id!==n.id)})}><Trash2 size={14}/></button></div>)}{!notes.length&&<div className="empty-state panel">還沒有備忘，先把想到的事情記下來吧。</div>}</div>
  </>;
}
