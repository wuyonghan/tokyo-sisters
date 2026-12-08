import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import {
  CalendarDays, MapPinned, Wallet, Link2, Heart, Users, Plane,
  House, Sparkles, Plus, LogIn, LogOut, Check, ExternalLink,
  Menu, X, ClipboardList, Clock3, MapPin, Trash2
} from "lucide-react";
import "./style.css";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
const TRIP_ID = import.meta.env.VITE_TRIP_ID || "tokyo-sisters-2027";
const members = ["吳", "翁", "盧"];

const seedDays = [
  { date:"1/19", title:"抵達東京・哈利波特魔法日", items:["桃園出發 JX800 08:25","抵達成田機場","Warner Bros. Studio Tour Tokyo","官方商店購物"], status:"指定" },
  { date:"1/20", title:"富士山一日遊", items:["07:45 新宿西口集合","河口湖四季堂本舖、抹茶體驗","新倉淺間神社","御殿場 Premium Outlets"], status:"已購買" },
  { date:"1/21", title:"澀谷購物日", items:["澀谷商圈、服飾店","藥妝、Loft、Don Quijote 候選","美食、咖啡廳、拍照"], status:"指定方向" },
  { date:"1/22", title:"淺草＋下町", items:["淺草寺、仲見世商店街","周邊小店與下町散步","晴空塔／晴空街道候選"], status:"候選" },
  { date:"1/23", title:"原宿／表參道", items:["竹下通","表參道逛街","咖啡廳與拍照"], status:"候選" },
  { date:"1/24", title:"彈性探索日", items:["下北澤咖啡廳、小店候選","自由之丘甜點候選","兩區擇一，依體力調整"], status:"彈性" },
  { date:"1/25", title:"東京車站・丸之內・日比谷", items:["東京車站周邊","丸之內燈飾候選","日比谷燈飾候選"], status:"候選" },
  { date:"1/26", title:"回家日", items:["整理行李、退房","前往成田機場","JX803 15:40 起飛"], status:"指定" }
];

function App() {
  const [session,setSession] = useState(null);
  const [profile,setProfile] = useState(null);
  const [tab,setTab] = useState("home");
  const [selectedDay,setSelectedDay] = useState("1/19");
  const [links,setLinks] = useState([]);
  const [expenses,setExpenses] = useState([]);
  const [newUrl,setNewUrl] = useState("");
  const [newNote,setNewNote] = useState("");
  const [newSender,setNewSender] = useState("吳");
  const [newExpense,setNewExpense] = useState({title:"",amount:"",payer:"吳",category:"餐飲"});
  const [exchange,setExchange] = useState("0.22");
  const [notice,setNotice] = useState("");
  const [loading,setLoading] = useState(false);
  const [menuOpen,setMenuOpen] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({data}) => setSession(data.session));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !session) return;
    loadData();
  }, [session]);

  async function loadData() {
    const [{data: p},{data:l},{data:e}] = await Promise.all([
      supabase.from("profiles").select("*").eq("id",session.user.id).maybeSingle(),
      supabase.from("trip_links").select("*").eq("trip_id",TRIP_ID).order("created_at",{ascending:false}),
      supabase.from("expenses").select("*").eq("trip_id",TRIP_ID).order("spent_at",{ascending:false})
    ]);
    setProfile(p); setLinks(l || []); setExpenses(e || []);
  }

  async function signIn() {
    if (!supabase) { setNotice("尚未設定 Supabase。請依 README 完成雲端設定後即可啟用 Google 登入。"); return; }
    const {error} = await supabase.auth.signInWithOAuth({
      provider:"google",
      options:{ redirectTo:window.location.origin, queryParams:{ access_type:"offline", prompt:"consent" } }
    });
    if (error) setNotice(error.message);
  }
  async function signOut() { await supabase?.auth.signOut(); setLinks([]); setExpenses([]); }

  async function addLink(e) {
    e.preventDefault();
    if (!newUrl.trim()) return;
    if (!supabase || !session) { setNotice("請先使用 Google 帳號登入並完成雲端設定。"); return; }
    setLoading(true); setNotice("");
    const {data,error} = await supabase.from("trip_links").insert({
      trip_id:TRIP_ID, url:newUrl.trim(), note:newNote.trim(), shared_by:newSender,
      status:"待整理", category:"待分類"
    }).select().single();
    setLoading(false);
    if (error) { setNotice(error.message); return; }
    setLinks([data,...links]); setNewUrl(""); setNewNote("");
    setNotice("連結已加入收集箱。AI 整理功能需部署 Edge Function 並設定 API Key。");
  }

  async function addExpense(e) {
    e.preventDefault();
    const amount = Number(newExpense.amount);
    if (!newExpense.title.trim() || !amount) return;
    if (!supabase || !session) { setNotice("請先登入並完成雲端設定。"); return; }
    const {data,error} = await supabase.from("expenses").insert({
      trip_id:TRIP_ID, title:newExpense.title.trim(), amount_jpy:amount,
      payer:newExpense.payer, category:newExpense.category, shared_by:session.user.id
    }).select().single();
    if (error) { setNotice(error.message); return; }
    setExpenses([data,...expenses]); setNewExpense({title:"",amount:"",payer:"吳",category:"餐飲"});
  }

  async function updateLinkStatus(id,status) {
    if (!supabase) return;
    const {error} = await supabase.from("trip_links").update({status}).eq("id",id);
    if (!error) setLinks(links.map(x=>x.id===id?{...x,status}:x));
  }

  const totalJPY = expenses.reduce((s,x)=>s+Number(x.amount_jpy||0),0);
  const totalTWD = Math.round(totalJPY*Number(exchange||0));
  const currentDay = seedDays.find(x=>x.date===selectedDay) || seedDays[0];
  const nav = [
    ["home","首頁",House],["itinerary","每日行程",CalendarDays],["links","情報收集箱",Link2],
    ["map","景點地圖",MapPinned],["money","旅費記帳",Wallet],["memo","收藏備忘",Heart]
  ];

  function changeTab(id){setTab(id);setMenuOpen(false);}
  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={()=>changeTab("home")}><span className="brand-mark">♡</span><span>Tokyo Sisters<small>OUR LITTLE WINTER TRIP</small></span></button>
      <button className="mobile-menu" onClick={()=>setMenuOpen(!menuOpen)}>{menuOpen?<X/>:<Menu/>}</button>
      <nav className={menuOpen?"nav open":"nav"}>{nav.map(([id,label,Icon])=><button key={id} className={tab===id?"nav-item active":"nav-item"} onClick={()=>changeTab(id)}><Icon size={17}/>{label}</button>)}</nav>
      <div className="account">{session?<><span className="user-email">{session.user.email}</span><button className="icon-button" title="登出" onClick={signOut}><LogOut size={17}/></button></>:<button className="login-button" onClick={signIn}><LogIn size={16}/> Google 登入</button>}</div>
    </header>

    <main>
      {notice && <div className="notice"><Sparkles size={16}/>{notice}<button onClick={()=>setNotice("")}>×</button></div>}
      {tab==="home" && <Home onTab={changeTab} session={session} />}
      {tab==="itinerary" && <section className="section">
        <SectionHead eyebrow="YOUR DAILY PLAN" title="每日行程" desc="一天一至兩個相近區域，留一點時間給意外的驚喜。"/>
        <div className="day-tabs">{seedDays.map(d=><button key={d.date} className={selectedDay===d.date?"day-tab selected":"day-tab"} onClick={()=>setSelectedDay(d.date)}>{d.date}</button>)}</div>
        <div className="day-card"><div className="day-card-head"><div><span className="eyebrow">TOKYO · 2027</span><h2>{currentDay.title}</h2></div><span className="status-pill">{currentDay.status}</span></div>
          <div className="timeline">{currentDay.items.map((item,i)=><div className="timeline-item" key={item}><span className="timeline-dot"/><span>{item}</span></div>)}</div>
          <p className="muted small">行程為目前草案；實際交通、營業時間及預約時段需出發前確認。</p>
        </div>
      </section>}
      {tab==="links" && <section className="section">
        <SectionHead eyebrow="SHARED DISCOVERY BOX" title="旅遊情報收集箱 ♡" desc="吳、翁、盧都可以丟連結。相同地點整理時合併，保留分享者與備註。"/>
        <div className="two-col">
          <form className="panel form-panel" onSubmit={addLink}>
            <h3><Plus size={18}/> 新增旅遊情報</h3>
            <label>貼上網址<input required type="url" placeholder="Threads / Instagram / TikTok / Google Maps" value={newUrl} onChange={e=>setNewUrl(e.target.value)}/></label>
            <label>分享者<select value={newSender} onChange={e=>setNewSender(e.target.value)}>{members.map(m=><option key={m}>{m}</option>)}</select></label>
            <label>補充說明<textarea rows="3" placeholder="例如：這家甜點看起來很好吃！" value={newNote} onChange={e=>setNewNote(e.target.value)}/></label>
            <button className="primary-button" disabled={loading}>{loading?"加入中…":"加入收集箱 ♡"}</button>
            <p className="muted tiny">登入後可寫入共享資料庫。私人帳號貼文可能需要補充文字或截圖。</p>
          </form>
          <div className="panel">
            <h3>收集到的情報 <span className="count">{links.length}</span></h3>
            {!links.length?<Empty text="還沒有連結，先丟第一個靈感進來吧！"/>:links.map(item=><article className="link-card" key={item.id}>
              <div className="link-card-top"><span className="status-pill">{item.status||"待整理"}</span><span className="muted tiny">{item.shared_by} 分享</span></div>
              <a href={item.url} target="_blank" rel="noreferrer">{item.url}<ExternalLink size={13}/></a>
              {item.note&&<p>{item.note}</p>}
              <div className="inline-actions"><button onClick={()=>updateLinkStatus(item.id,"想去")}>♡ 想去</button><button onClick={()=>updateLinkStatus(item.id,"候選")}>候選</button><button onClick={()=>updateLinkStatus(item.id,"待確認")}>待確認</button></div>
            </article>)}
          </div>
        </div>
        <div className="tip-box"><Sparkles size={18}/><div><b>AI 自動整理預留功能</b><p>下一步接上 AI 服務後，會解析景點名稱、地址、區域、營業資訊，偵測重複地點並建議排入哪一天。</p></div></div>
      </section>}
      {tab==="money" && <section className="section">
        <SectionHead eyebrow="SHARED EXPENSES" title="旅費記帳" desc="日幣記帳、台幣換算與三人分帳。"/>
        <div className="money-summary"><div><span>目前記錄總額</span><strong>¥{totalJPY.toLocaleString("ja-JP")}</strong><small>約 NT${totalTWD.toLocaleString("zh-TW")}</small></div><label>日幣匯率（台幣）<input value={exchange} onChange={e=>setExchange(e.target.value)} inputMode="decimal"/></label></div>
        <div className="two-col">
          <form className="panel form-panel" onSubmit={addExpense}><h3><Plus size={18}/> 新增支出</h3>
            <label>項目<input required value={newExpense.title} onChange={e=>setNewExpense({...newExpense,title:e.target.value})} placeholder="例如：拉麵、藥妝"/></label>
            <label>金額（日圓）<input required type="number" min="1" value={newExpense.amount} onChange={e=>setNewExpense({...newExpense,amount:e.target.value})}/></label>
            <label>付款人<select value={newExpense.payer} onChange={e=>setNewExpense({...newExpense,payer:e.target.value})}>{members.map(m=><option key={m}>{m}</option>)}</select></label>
            <label>分類<select value={newExpense.category} onChange={e=>setNewExpense({...newExpense,category:e.target.value})}>{["餐飲","購物","交通","門票","住宿","其他"].map(x=><option key={x}>{x}</option>)}</select></label>
            <button className="primary-button">記下一筆</button>
          </form>
          <div className="panel"><h3>支出紀錄</h3>{expenses.length?expenses.map(x=><div className="expense-row" key={x.id}><div><b>{x.title}</b><small>{x.category} · {x.payer} 付款</small></div><strong>¥{Number(x.amount_jpy).toLocaleString("ja-JP")}</strong></div>):<Empty text="還沒有支出紀錄。已知富士山團費 NT$1,604 尚未換算為日幣，暫不列入此帳本。"/>}</div>
        </div>
      </section>}
      {tab==="map" && <section className="section"><SectionHead eyebrow="EXPLORE TOKYO" title="景點地圖" desc="先依區域分組，避免每天跨城移動。"/>
        <div className="map-grid">{[["淺草・下町","淺草寺、仲見世、晴空塔"],["澀谷・原宿","澀谷購物、竹下通、表參道"],["下北澤","咖啡廳、古著與特色小店"],["自由之丘","甜點、咖啡廳"],["東京站・丸之內","東京車站、丸之內燈飾、日比谷"],["富士山周邊","河口湖、新倉淺間神社、御殿場"]].map(([a,b])=><div className="map-place" key={a}><MapPin size={18}/><div><b>{a}</b><small>{b}</small></div></div>)}</div>
        <div className="tip-box"><MapPinned size={18}/><div><b>地圖與導航</b><p>正式版可接 Google Maps 連結與逐日路線；目前先用區域清單整理，未產生未經核實的交通時間。</p></div></div>
      </section>}
      {tab==="memo" && <section className="section"><SectionHead eyebrow="SAVED IDEAS" title="收藏備忘" desc="把想去的店、活動與購物清單集中放在一起。"/>
        <div className="memo-grid">{[["冬季燈飾","丸之內、日比谷；活動日期以官方公告為準。"],["咖啡廳","下北澤小店候選。"],["甜點","自由之丘甜點候選。"],["行程默契","步行盡量 15 分鐘內；需要調整提早討論。"],["飲食提醒","吳不吃辣、不吃蝦；盧不喜歡香菜；餐廳要留意替代選項。"],["交通與住宿","住宿房間 103；詳細地址及交通路線待核實。"]].map(([a,b])=><div className="memo-card" key={a}><Heart size={17}/><b>{a}</b><p>{b}</p></div>)}</div>
      </section>}
    </main>
    <footer><span>♡ Tokyo Sisters</span><span>吳 · 翁 · 盧　|　2027.01.19—01.26</span></footer>
  </div>;
}

function SectionHead({eyebrow,title,desc}) { return <div className="section-head"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{desc}</p></div>; }
function Empty({text}) { return <div className="empty"><Heart size={23}/><p>{text}</p></div>; }
function Home({onTab,session}) {
  return <><section className="hero">
    <div className="hero-copy"><span className="eyebrow">OUR LITTLE WINTER TRIP</span><h1>Tokyo Sisters <em>♡</em></h1><h2>東京八日旅行日記</h2><p>2027.01.19 — 01.26　·　8 DAYS 7 NIGHTS</p>
      <div className="hero-tags"><span>吳</span><span>翁</span><span>盧</span><span className="tag-light">Girls' winter escape</span></div>
      <button className="primary-button" onClick={()=>onTab("itinerary")}>開始探索行程 <span>→</span></button>
    </div>
    <div className="hero-art"><div className="sun-disc"/><div className="mt-fuji"><div className="snow-cap"/></div><div className="cloud cloud-one">〰</div><div className="cloud cloud-two">〰</div><div className="sakura">✿</div><div className="hero-stamp">TOKYO<br/>2027</div></div>
  </section>
  <section className="quick-grid">
    <div className="quick-card"><Plane/><small>GO FLIGHT</small><b>JX800　08:25</b><span>1/19 桃園 → 成田</span></div>
    <div className="quick-card"><Plane className="plane-return"/><small>RETURN FLIGHT</small><b>JX803　15:40</b><span>1/26 成田 → 桃園</span></div>
    <div className="quick-card"><House/><small>ACCOMMODATION</small><b>Airbnb · Room 103</b><span>住宿位置待確認</span></div>
    <div className="quick-card"><Users/><small>TRAVEL BUDDIES</small><b>吳 · 翁 · 盧</b><span>Shared trip space</span></div>
  </section>
  <section className="section home-lower"><SectionHead eyebrow="TRIP HIGHLIGHTS" title="這趟旅行的重點" desc="先固定重要行程，其他時間慢慢填滿。"/>
    <div className="highlight-grid"><button onClick={()=>onTab("itinerary")}><span>01</span><b>1/19 哈利波特影城</b><small>影城參觀與官方商店</small></button><button onClick={()=>onTab("itinerary")}><span>02</span><b>1/20 富士山一日遊</b><small>KKday 已購買 · NT$1,604</small></button><button onClick={()=>onTab("itinerary")}><span>03</span><b>1/21 澀谷購物日</b><small>藥妝、服飾、美食、拍照</small></button></div>
    <div className="tip-box"><Sparkles size={18}/><div><b>旅行默契 ♡</b><p>一天一至兩個相近區域・步行盡量 15 分鐘內・保留休息時間・行程異動提早討論。</p></div></div>
    {!session&&<div className="login-nudge"><b>準備好一起編輯了嗎？</b><p>先使用 Google 帳號登入；完成雲端設定後，邀請另外兩位加入同一趟旅行。</p></div>}
  </section></>;
}

createRoot(document.getElementById("root")).render(<App/>);
