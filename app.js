import { firebaseConfig } from './firebase-config.js';
import {
  initializeApp, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut,
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, setDoc, deleteDoc, onSnapshot, writeBatch
} from './vendor/firebase.js';

const LANES=[
  {k:'todo',n:'やること',c:'var(--acc)',i:'<path d="M5 12l4 4 10-10"/>'},
  {k:'wait',n:'待ち',c:'var(--wait)',i:'<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'},
  {k:'done',n:'完了',c:'var(--done)',i:'<circle cx="12" cy="12" r="8"/><path d="M8 12l3 3 5-6"/>'},
  {k:'trash',n:'破棄',c:'var(--trash)',i:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'}];
const W='日月火水木金土';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const svg=(p,s=20)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

let tasks=[],tab='work',showTrash=true,dragging=false,pending=false,col=null,user=null,editing=null,undoFn=null,tTimer,unsub=null;
let inline=null,draft=null,lastDrag=0; // その場編集中のタスクと、まだ保存していない新しいタスク
// 起動時はいちばん左のタブ。破棄レーンは常に表示
let dropChip=null,swipe=null; // swipe：スマホで左スワイプ中のカード
let _dc=null; // スマホでドラッグ中に指が乗っているレーン名

/* ---------- Firebase ---------- */
const configured=!!(firebaseConfig&&firebaseConfig.apiKey&&firebaseConfig.projectId);
let auth=null,db=null;
if(configured){
  const app=initializeApp(firebaseConfig);
  auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence],popupRedirectResolver:browserPopupRedirectResolver});
  db=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});
}

/* ---------- 保存先 ---------- */
const CK=uid=>'kb_cache_'+uid; // 起動を速くするための端末内コピー
function saveCache(){if(user)try{localStorage.setItem(CK(user.uid),JSON.stringify(tasks))}catch(e){}}
function clean(t){const {id,...d}=t;for(const k in d)if(d[k]===undefined)delete d[k];return d}
function put(t){
  t.updated=Date.now();
  const i=tasks.findIndex(x=>x.id===t.id);i<0?tasks.push(t):tasks[i]=t;
  saveCache();
  if(col)setDoc(doc(col,t.id),clean(t)).catch(()=>setStatus('保存に失敗しました。ログインし直してみてください'));
}
function remove(id){
  tasks=tasks.filter(x=>x.id!==id);saveCache();
  if(col)deleteDoc(doc(col,id)).catch(()=>{});
}
function setStatus(s){$('status').textContent=s}

/* ---------- タブ（好きな名前で増やせる。プロジェクトごとのボード） ---------- */
const PALETTE=['#3f7fd9','#ff7a59','#4fae7f','#9b6bd6','#e0569b','#1f9aa8','#d9932b','#6b7280'];
const DEFAULT_TABS=[{id:'work',name:'仕事',color:'#3f7fd9',order:1000},{id:'me',name:'個人',color:'#ff7a59',order:2000}];
let tabsStored=[],tabCol=null,tabsSynced=false;
const okColor=c=>/^#[0-9a-f]{6}$/i.test(c||'')?c:PALETTE[0];
const tabList=()=>(tabsStored.length?tabsStored:DEFAULT_TABS).slice().sort((a,b)=>(a.order??0)-(b.order??0));
const tabById=id=>tabList().find(x=>x.id===id);
const tabOf=t=>{const id=t.tab||'me';return tabById(id)?id:tabList()[0].id};
function soft(hex){const n=parseInt(okColor(hex).slice(1),16),m=c=>Math.round(c+(255-c)*.84);return `rgb(${m(n>>16)},${m(n>>8&255)},${m(n&255)})`}
const TK=uid=>'kb_tabs_'+uid;
function saveTabCache(){if(user)try{localStorage.setItem(TK(user.uid),JSON.stringify(tabsStored))}catch(e){}}
// はじめて触るときは、最初の「仕事」「個人」も保存してから変える
function materialize(){
  if(tabsStored.length)return;
  tabsStored=DEFAULT_TABS.map(x=>({...x}));
  if(tabCol)tabsStored.forEach(x=>setDoc(doc(tabCol,x.id),clean(x)).catch(()=>{}));
}
function tabsReady(){if(!tabsStored.length&&tabCol&&!tabsSynced){toast('同期中です。少し待ってからもう一度どうぞ');return false}return true}
function putTab(t){
  materialize();
  const i=tabsStored.findIndex(x=>x.id===t.id);i<0?tabsStored.push(t):tabsStored[i]=t;
  saveTabCache();
  if(tabCol)setDoc(doc(tabCol,t.id),clean(t)).catch(()=>setStatus('保存に失敗しました。ログインし直してみてください'));
}
function removeTab(id){
  materialize();
  tabsStored=tabsStored.filter(x=>x.id!==id);saveTabCache();
  if(tabCol)deleteDoc(doc(tabCol,id)).catch(()=>{});
}

/* ---------- 期限表示 ---------- */
const SOON_DAYS=2; // 何日先までを「期限が近い」にするか（今日＋2日＝明後日まで）
function dueInfo(t){
  if(!t.date)return null;
  const [y,m,d]=t.date.split('-').map(Number);const dt=new Date(y,m-1,d);
  const today=ymd(new Date());
  let label=t.date===today?'今日':(t.date===ymd(new Date(Date.now()+864e5))?'明日':`${m}/${d}(${W[dt.getDay()]})`);
  if(y!==new Date().getFullYear())label=`${y}/`+label;
  if(t.time)label+=' '+t.time;
  let cls='';
  const now=new Date();
  const end=t.time?new Date(y,m-1,d,...t.time.split(':').map(Number)):new Date(y,m-1,d,23,59);
  // 期限切れ＝赤、期限が近い（今日・明日・明後日）＝黄
  if(end<now)cls='over';else if(t.date<=ymd(new Date(now.getFullYear(),now.getMonth(),now.getDate()+SOON_DAYS)))cls='soon';
  return {label,cls};
}

/* ---------- 描画 ---------- */
const board=$('board');
board.innerHTML=LANES.map(l=>`<section class="lane" id="lane-${l.k}" style="--c:${l.c}">
  <div class="lh">${svg(l.i)}${l.n}${l.k==='done'?'<button type="button" class="pot" id="potBtn" data-pot aria-label="今週の鉢と花だん" hidden></button>':''}<span id="c-${l.k}"></span>${l.k==='trash'?`<button class="clr" data-clear hidden title="破棄のタスクをまとめて消す">${svg('<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',15)}空にする</button>`:''}${l.k=='todo'||l.k=='wait'?`<button class="addtop" data-top="${l.k}" aria-label="${l.n}の先頭に追加" title="先頭に追加">${svg('<path d="M12 5v14M5 12h14"/>',18)}</button>`:''}</div>
  <div class="list" data-lane="${l.k}">${l.k==='todo'||l.k==='wait'?`<form class="add" data-lane="${l.k}">${svg('<path d="M12 5v14M5 12h14"/>')}<input type="text" placeholder="${l.k==='todo'?'やることを追加':'待ちを追加'}" enterkeyhint="next" aria-label="${l.n}に追加"></form>`:''}<div class="fill" data-lane="${l.k}"></div></div>
</section>`).join('');

const allTasks=()=>draft?tasks.concat(draft):tasks;
function laneTasks(k){
  const a=allTasks().filter(t=>tabOf(t)===tab&&t.lane===k);
  return a.sort((x,y)=>(x.order??0)-(y.order??0));
}
/* ---------- 育つ植物（ためし中。plant.js とこのまとまりを消せば外せます） ---------- */
let plantOn=(()=>{try{return localStorage.getItem('kb_plant')!=='0'}catch(e){return true}})(),plantSt=null,plantShow=null;
// 週の目標（全端末で同じにするため users/{uid}/prefs/plant に保存。手元にも控え）
let plantGoal=10,goalUnsub=null,goalTimer=0;
const GK=uid=>'kb_goal_'+uid;
const plantPop=document.createElement('div');plantPop.className='duepop';plantPop.id='plantPop';plantPop.innerHTML='<div class="dpm plantm"></div>';document.body.appendChild(plantPop);
plantPop.addEventListener('click',()=>plantPop.classList.remove('open'));
function drawPlant(){
  const b=$('potBtn');if(!b)return;
  const P=window.KBPlant;
  if(!P||!plantOn){b.hidden=true;plantSt=null;plantShow=null;return}
  plantSt=P.state(tasks,user&&user.uid,plantGoal);b.hidden=false;
  // カードが完了へ飛んでいる間は前の姿のまま。スポッと入ったとき（plantGrow）に育てる
  const prev=plantShow;
  if(!(flying.size&&prev&&plantSt.stage>prev.stage))plantShow={stage:plantSt.stage,color:plantSt.color,species:plantSt.species};
  b.innerHTML=P.svg(plantShow.stage,plantShow.color,30,plantShow.species);
  if(prev&&plantShow.stage>prev.stage&&!calm())setTimeout(()=>{document.querySelectorAll('#potBtn svg,#chips .chippot svg').forEach(v=>v.animate&&v.animate([{transform:'scale(1)'},{transform:'translateY(-4px) scale(1.35) rotate(-8deg)',offset:.4},{transform:'scale(.94)',offset:.7},{transform:'none'}],{duration:620,easing:'ease-out'}))},40);
}
function plantGrow(){
  if(flying.size||!plantOn)return;
  drawPlant();const c=document.querySelector('#chips [data-go=done] .chippot');if(c)c.outerHTML=chipPot();
}
// スマホや狭い画面では、どのレーンにいても見える「完了」ボタンの右側にも鉢を出す
function chipPot(){const P=window.KBPlant;return P&&plantOn&&plantShow?`<span class="chippot">${P.svg(plantShow.stage,plantShow.color,24,plantShow.species)}</span>`:''}
function openPlant(){
  const P=window.KBPlant;if(!P||!plantSt)return;
  const m=plantPop.querySelector('.plantm'),g=plantSt.garden;
  const ps=plantShow||plantSt;
  m.innerHTML=`<div class="dph">今週の鉢${ps.stage>=P.BLOOM?'・'+P.nameOf(ps.species):''}</div><div class="potbig">${P.svg(ps.stage,ps.color,96,ps.species)}</div>${ps.stage<P.BLOOM?'<p class="gnone">何の花が咲くかはお楽しみ</p>':''}
    <div class="dph">花だん</div>${g.length?`<div class="garden">${g.map(x=>`<span title="${x.week}の週・${P.nameOf(x.species)}">${P.bloom(x,34)}</span>`).join('')}</div>`:'<p class="gnone">咲いた花はここに並びます</p>'}
    <p class="gnote">週の目標は${plantGoal}回。目標の10%ごとに育ち、70%で花が咲きます。毎週月曜に新しい鉢から始まります</p>`;
  const r=$('potBtn').getBoundingClientRect();
  m.style.top=Math.min(r.bottom+8,innerHeight-360)+'px';m.style.right='';m.style.left=Math.max(8,Math.min(r.left-20,innerWidth-268))+'px';
  plantPop.classList.add('open');
}
if($('swPlant')){$('swPlant').checked=plantOn;$('swPlant').addEventListener('change',e=>{plantOn=e.target.checked;try{localStorage.setItem('kb_plant',plantOn?'1':'0')}catch(_){}showGoal();render(true)})}
function showGoal(){
  const v=$('goalVal');if(!v)return;v.textContent=plantGoal;
  $('goalMinus').disabled=!plantOn||plantGoal<=1;$('goalPlus').disabled=!plantOn||plantGoal>=99;$('goalRow').classList.toggle('off',!plantOn);
}
function setGoal(n,save){
  const P=window.KBPlant;n=P?P.goalOf(n):Math.max(1,Math.min(99,n|0||10));
  if(n===plantGoal&&!save){showGoal();return}
  plantGoal=n;showGoal();
  if(user)try{localStorage.setItem(GK(user.uid),String(n))}catch(_){}
  // 目標を変えても、いまの段階からそのまま描き直す（はねる演出はしない）
  plantShow=null;render(true);
  if(save&&user&&typeof doc==='function'){clearTimeout(goalTimer);const uid=user.uid;goalTimer=setTimeout(()=>{setDoc(doc(db,'users',uid,'prefs','plant'),{goal:plantGoal},{merge:true}).catch(()=>{})},500)}
}
if($('goalMinus')){
  $('goalMinus').addEventListener('click',()=>setGoal(plantGoal-1,true));
  $('goalPlus').addEventListener('click',()=>setGoal(plantGoal+1,true));
  showGoal();
}
function watchGoal(u){
  if(goalUnsub){goalUnsub();goalUnsub=null}
  let g=10;try{g=+localStorage.getItem(GK(u.uid))||10}catch(_){}
  setGoal(g,false);
  try{goalUnsub=onSnapshot(doc(db,'users',u.uid,'prefs','plant'),d=>{const x=d.exists()&&d.data();if(x&&x.goal)setGoal(x.goal,false)},()=>{})}catch(_){}
}
/* ---------- 育つ植物ここまで ---------- */
// 完了：今日と昨日の分はそのまま、それより前は「前の完了」にたたむ
let foldOld=(()=>{try{return localStorage.getItem('kb_fold')!=='0'}catch(e){return true}})();
function recentFrom(){const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-1);return d.getTime()}
// ダークモード／ライトモード
const isDark=()=>document.documentElement.dataset.theme==='dark';
function mixHex(a,b,t){const p=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),x=p(a),y=p(b);return '#'+x.map((v,i)=>Math.round(v*t+y[i]*(1-t)).toString(16).padStart(2,'0')).join('')}
const ICON_SUN='<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>';
const ICON_MOON='<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>';
function drawTheme(){const b=$('themeBtn');if(!b)return;const d=isDark();b.innerHTML=svg(d?ICON_SUN:ICON_MOON,22);b.setAttribute('aria-label',d?'ライトモードにする':'ダークモードにする')}
$('themeBtn').addEventListener('click',()=>{const m=isDark()?'light':'dark';document.documentElement.dataset.theme=m;try{localStorage.setItem('kb_theme',m)}catch(e){}drawTheme();renderTabs()});
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',e=>{try{if(localStorage.getItem('kb_theme'))return}catch(_){}document.documentElement.dataset.theme=e.matches?'dark':'light';drawTheme();renderTabs()});
drawTheme();
function cardHTML(t,i,k,old){
  const du=dueInfo(t);
  const chk=`<button class="chk" data-act="chk" aria-label="${k==='done'||k==='trash'?'やることに戻す':'完了にする'}"><i>${k==='done'?svg('<path d="M6 12l4 4 8-8"/>',14):''}</i></button>`;
  const mark=du&&(k==='todo'||k==='wait')&&du.cls?' due-'+du.cls:'';
  return `<div class="card ${k}${mark}${old?' old':''}" data-id="${esc(t.id)}"${flying.has(t.id)?' style="visibility:hidden"':''}>${chk}<div class="body">
    <div class="tt" data-ph="${k==='wait'?'待ち':'やること'}">${esc(t.title)}</div>
    ${t.note&&t.note.trim()?`<div class="nt">${esc(t.note.replace(/\s+$/,''))}</div>`:''}
    ${du&&k!=='done'&&k!=='trash'?`<span class="due ${du.cls}">${svg('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',13)}${esc(du.label)}</span>`:''}
  </div><button class="info" data-act="info" aria-label="詳細" tabindex="-1">${svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/>',20)}</button></div>`;
}
function render(force){
  if(dragging||tabDrag||(swipe&&swipe.on)||(inline&&!force)){pending=true;return}
  swOpen=null;
  pending=false;
  renderTabs();
  renderAlerts();
  for(const l of LANES){
    const a=laneTasks(l.k);
    const el=board.querySelector(`.list[data-lane=${l.k}]`);
    el.querySelectorAll('.card,.swact,.oldbar,.gap').forEach(c=>c.remove());el.classList.remove('swl');
    if(l.k==='done'){
      const cut=recentFrom(),fresh=a.filter(t=>(t.doneAt||0)>=cut),old=a.filter(t=>(t.doneAt||0)<cut);
      el.classList.toggle('fold',foldOld);
      el.insertAdjacentHTML('afterbegin',fresh.map((t,i)=>cardHTML(t,i,l.k)).join('')
        +(old.length?`<button type="button" class="oldbar" data-fold aria-expanded="${!foldOld}">${svg('<path d="M6 9l6 6 6-6"/>',16)}前の完了</button>`+old.map((t,i)=>cardHTML(t,i,l.k,true)).join(''):''));
    }else{el.insertAdjacentHTML('afterbegin',a.map((t,i)=>cardHTML(t,i,l.k)).join(''));drawGaps(el,l.k,a)}
    $('c-'+l.k).textContent='';  // 件数は出さない（数の多さで疲れないように）
  }
  board.querySelector('[data-clear]').hidden=!laneTasks('trash').length;
  drawPlant(); // 育つ植物
  $('lane-trash').hidden=!showTrash;
  board.classList.toggle('tr',showTrash);
  $('chips').innerHTML=LANES.filter(l=>l.k!=='trash'||showTrash).map(l=>`<button data-go="${l.k}" style="--c:${l.c};color:${l.c}">${l.n}${l.k==='done'?chipPot():''}</button>`).join(''); // 完了ボタンにも鉢（育つ植物）
  syncChip();
}
const ICON_PEN='<path d="M4 20h4L19 9l-4-4L4 16z"/>';
function renderTabs(){
  const L=tabList();if(!tabById(tab))tab=L[0].id;
  const cur=tabById(tab),c=okColor(cur.color);
  document.body.style.setProperty('--acc',c);document.body.style.setProperty('--accsoft',soft(c));
  document.querySelector('meta[name=theme-color]').content=isDark()?mixHex(c,'#121116',.42):c;
  const box=$('tabs'),sl=box.scrollLeft;
  box.innerHTML=L.map(x=>`<button class="tab" role="tab" data-t="${esc(x.id)}" aria-selected="${x.id===tab}" style="--tc:${okColor(x.color)}"><i></i><span>${esc(x.name)}</span></button>`).join('')
    +`<button class="tabadd" id="tabAdd" aria-label="タブを追加" title="タブを追加">${svg('<path d="M12 5v14M5 12h14"/>',18)}</button>`;
  box.scrollLeft=sl;
}
/* ---------- 期限を画面で目立たせる（通知は使わない） ---------- */
function dueList(cls){
  return tasks.filter(t=>(t.lane==='todo'||t.lane==='wait')&&(dueInfo(t)||{}).cls===cls)
    .sort((a,b)=>(a.date+(a.time||'99')).localeCompare(b.date+(b.time||'99')));
}
let dueSig='';
function renderAlerts(){
  const o=dueList('over'),n=dueList('soon');
  dueSig=o.map(t=>t.id).join()+'|'+n.map(t=>t.id).join();
  $('alerts').innerHTML=(o.length?`<button class="al over" data-due="over" title="期限切れのタスクへ" aria-label="期限切れ ${o.length}件">${svg('<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.4v.1"/>',15)}<span>期限切れ</span><b>${o.length}</b></button>`:'')
    +(n.length?`<button class="al soon" data-due="soon" title="期限が近いタスクへ" aria-label="期限が近い ${n.length}件">${svg('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',15)}<span>もうすぐ</span><b>${n.length}</b></button>`:'');
  document.title=(o.length?`(${o.length}) `:'')+'マイかんばん';
}
// 押すと小さな一覧が出て、選んだタスクのカードへ飛ぶ
function jumpTo(t){
  endEdit(true);
  if(tabOf(t)!==tab){tab=tabOf(t);render()}
  const card=cardEl(t.id);if(!card)return;
  if(phone()){const l=$('lane-'+t.lane);board.scrollTo({left:l.offsetLeft-(board.clientWidth-l.offsetWidth)/2,behavior:'smooth'})}
  setTimeout(()=>{
    const r=card.getBoundingClientRect();
    scrollBy({top:r.top-innerHeight/2+r.height/2,behavior:'smooth'});
    if(!phone()&&(r.left<board.getBoundingClientRect().left||r.right>innerWidth))card.scrollIntoView({block:'nearest',inline:'center',behavior:'smooth'});
    card.classList.remove('flash');void card.offsetWidth;card.classList.add('flash');
  },phone()?260:0);
}
const duePop=document.createElement('div');duePop.className='duepop';duePop.id='duePop';
duePop.innerHTML='<div class="dpm" role="menu"></div>';document.body.appendChild(duePop);
function closeDue(){duePop.classList.remove('open')}
function openDue(b){
  const k=b.dataset.due,list=dueList(k);if(!list.length)return;
  endEdit(true);
  const many=tabList().length>1;
  const m=duePop.querySelector('.dpm');
  m.className='dpm '+k;
  m.innerHTML=`<div class="dph">${k==='over'?'期限切れ':'もうすぐ期限'}</div>`+list.map(t=>{
    const du=dueInfo(t)||{label:''},tb=tabById(tabOf(t))||{};
    const name=t.title||(t.note||'').trim().split('\n')[0]||'（無題）';
    return `<button type="button" role="menuitem" data-jump="${esc(t.id)}"><span class="dpt">${esc(name)}</span><span class="dps">${many?`<i style="--tc:${okColor(tb.color)}"></i>${esc(tb.name||'')}　`:''}<b>${esc(du.label)}</b></span></button>`}).join('');
  const r=b.getBoundingClientRect();
  m.style.top=(r.bottom+8)+'px';m.style.right=Math.max(8,innerWidth-r.right)+'px';
  duePop.classList.add('open');
}
$('alerts').addEventListener('click',e=>{const b=e.target.closest('[data-due]');if(b)openDue(b)});
duePop.addEventListener('click',e=>{
  const j=e.target.closest('[data-jump]');closeDue();
  if(j){const t=tasks.find(x=>x.id===j.dataset.jump);if(t)jumpTo(t)}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&duePop.classList.contains('open'))closeDue()});
addEventListener('resize',closeDue);
// 時間がたって期限切れになったら、開いたままでも表示を変える
setInterval(()=>{
  const sig=dueList('over').map(t=>t.id).join()+'|'+dueList('soon').map(t=>t.id).join();
  // 月曜0時をまたいだら、開いたままでも新しい鉢にする
  const P=window.KBPlant,wk=P?P.weekStart(Date.now()):0;
  if(sig!==dueSig||wk!==shownWeek){shownWeek=wk;render()}
},60000);
let shownWeek=window.KBPlant?window.KBPlant.weekStart(Date.now()):0;
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')render()});

function syncChip(){
  const lanes=[...board.querySelectorAll('.lane:not([hidden])')];
  const mid=board.scrollLeft+board.clientWidth/2;
  let best=lanes[0];for(const l of lanes)if(l.offsetLeft<=mid)best=l;
  document.querySelectorAll('#chips button').forEach(b=>b.classList.toggle('on',best&&b.dataset.go===best.id.slice(5)));
}
board.addEventListener('scroll',()=>requestAnimationFrame(syncChip),{passive:true});
$('chips').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const l=$('lane-'+b.dataset.go);board.scrollTo({left:l.offsetLeft-(board.clientWidth-l.offsetWidth)/2,behavior:'smooth'})});

/* ---------- 操作 ---------- */
const uid=()=>'t'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
function edgeOrder(k,top){const a=laneTasks(k);if(!a.length)return 1000;return top?a[0].order-1000:a[a.length-1].order+1000}
function moveTo(t,k,top){
  const prev={...t};
  const n={...t,lane:k,order:edgeOrder(k,top)};
  if(k==='done')n.doneAt=Date.now();
  put(n);render();
  return ()=>{put(prev);render()};
}
function toast(msg,fn){
  $('tMsg').textContent=msg;undoFn=fn;$('tUndo').hidden=!fn;
  $('toast').classList.add('show');clearTimeout(tTimer);tTimer=setTimeout(()=>$('toast').classList.remove('show'),4500);
}
$('tUndo').onclick=()=>{undoFn&&undoFn();undoFn=null;$('toast').classList.remove('show')};

// 追加欄：Enterで追加。Enterを押さずに離れても、書いた文字はタスクとして残す
function addFrom(f){
  const inp=f.querySelector('input'),v=inp.value.replace(/\s+/g,' ').trim();if(!v)return false;
  put({id:uid(),tab,lane:f.dataset.lane,title:v,note:'',date:'',time:'',order:edgeOrder(f.dataset.lane,false),created:Date.now()});
  inp.value='';return true;
}
function flushAdds(){let n=false;board.querySelectorAll('form.add').forEach(f=>{if(addFrom(f))n=true});if(n)render()}
board.addEventListener('submit',e=>{e.preventDefault();if(addFrom(e.target))render()});
board.addEventListener('focusout',e=>{const f=e.target.closest&&e.target.closest('form.add');if(f&&addFrom(f))render()});
board.addEventListener('click',e=>{
  const sw=e.target.closest('[data-sw]');
  if(sw){const c=cardEl(sw.dataset.id),t=c&&taskOf(c);swOpen=null;if(c)unslide(c);else sw.remove();if(t)trashTask(t);return}
  if(e.target.closest('[data-clear]')){clearTrash();return}
  if(e.target.closest('[data-pot]')){openPlant();return} // 育つ植物
  if(e.target.closest('[data-fold]')){foldOld=!foldOld;try{localStorage.setItem('kb_fold',foldOld?'1':'0')}catch(_){}render();return}
  const top=e.target.closest('[data-top]');
  if(top){newTop(top.dataset.top);return}
  const fill=e.target.closest('.fill');
  if(fill){const inp=board.querySelector(`form.add[data-lane=${fill.dataset.lane}] input`);if(inp)inp.focus();return}
  const card=e.target.closest('.card');if(!card)return;
  if(Date.now()-lastDrag<350)return;
  const id=card.dataset.id;
  if(e.target.closest('[data-act=info]')){e.preventDefault();endEdit(true);const t=tasks.find(x=>x.id===id);if(t)openSheet(t);return}
  if(e.target.closest('[data-act=chk]')){
    if(inline&&inline.id===id)endEdit(true);
    const t=tasks.find(x=>x.id===id);if(!t)return;
    if(t.lane==='todo'||t.lane==='wait')completeTask(t);
    else toast('やることに戻しました',moveTo(t,'todo',true));
    return;
  }
  if(inline&&inline.id===id)return;
  startEdit(id,e.clientX,e.clientY);
});

/* ---------- 完了のごほうび：ハンコ → ぴょんと跳ねて完了へ、ぜんぶ終わったら紙吹雪 ---------- */
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const allDoneIn=tabId=>tasks.length>0&&!tasks.some(x=>tabOf(x)===tabId&&(x.lane==='todo'||x.lane==='wait'));
function stampSVG(){
  // 花の形のふちどりに「済」
  let d='';const N=12,R=27,B=34;
  for(let i=0;i<=N;i++){
    const a=i/N*Math.PI*2-Math.PI/2,x=40+R*Math.cos(a),y=40+R*Math.sin(a);
    if(!i){d+=`M${x.toFixed(1)} ${y.toFixed(1)}`;continue}
    const m=(i-.5)/N*Math.PI*2-Math.PI/2;
    d+=`Q${(40+B*Math.cos(m)).toFixed(1)} ${(40+B*Math.sin(m)).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return `<svg viewBox="0 0 80 80" width="72" height="72"><path d="${d}Z" fill="rgba(255,251,249,.92)" stroke="#ec5a4f" stroke-width="3.2" stroke-linejoin="round"/><circle cx="40" cy="40" r="21" fill="none" stroke="#ec5a4f" stroke-width="1.6" stroke-dasharray="2.5 3"/><text x="40" y="49.5" text-anchor="middle" font-size="27" font-weight="900" fill="#ec5a4f" font-family="Zen Maru Gothic,Hiragino Maru Gothic ProN,sans-serif">済</text><path d="M60 15l1.6 3.4 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="#ffc75f"/></svg>`;
}
// 飛んでいる途中のカードは、完了レーンに先に出さない（同期で描き直されても隠したまま）
const flying=new Set();
// 完了へ飛んでいく間は、元の場所をあけたままにして、下のカードがすぐ詰まらないようにする
const leaving=new Map();
const gapPx=el=>parseFloat(getComputedStyle(el).rowGap)||0;
function drawGaps(el,k,a){
  for(const [id,g] of leaving){
    if(g.lane!==k||g.tab!==tab)continue;
    const cs=[...el.querySelectorAll('.card')],i=a.findIndex(x=>(x.order??0)>g.order);
    const d=document.createElement('div');d.className='gap';d.dataset.gap=id;
    if(g.shut){d.style.height='0px';d.style.marginBottom=-gapPx(el)+'px'}else d.style.height=g.h+'px';
    const ref=i>=0?cs[i]:null;if(ref)el.insertBefore(d,ref);else if(cs.length)cs[cs.length-1].after(d);else el.prepend(d);
  }
}
function shutGap(id){
  const g=leaving.get(id);if(!g||g.shut)return;g.shut=true;
  const d=document.querySelector(`.gap[data-gap="${CSS.escape(id)}"]`);if(!d)return;
  d.animate([{height:g.h+'px',marginBottom:'0px'},{height:'0px',marginBottom:-gapPx(d.parentElement)+'px'}],{duration:340,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'});
}
function dropGap(id){leaving.delete(id);const d=document.querySelector(`.gap[data-gap="${CSS.escape(id)}"]`);if(d)d.remove()}
function completeTask(t){
  const card=cardEl(t.id),r0=card&&card.getBoundingClientRect();
  const clone=card&&r0&&r0.width&&!calm()?card.cloneNode(true):null;
  if(clone){flying.add(t.id);leaving.set(t.id,{lane:t.lane,tab:tabOf(t),order:t.order??0,h:r0.height})}
  const undo=moveTo(t,'done',true);
  const all=allDoneIn(tabOf(t));
  toast(all?'ぜんぶ完了！おつかれさまでした':'完了にしました',undo);
  if(clone)flyDone(clone,r0,t.id,all);else if(all)confetti();
}
function flyDone(clone,r0,id,all){
  clone.classList.remove('editing','swiping','swanim','flash','due-over','due-soon');clone.removeAttribute('style');
  const i=clone.querySelector('.chk i');if(i)i.innerHTML=svg('<path d="M6 12l4 4 8-8"/>',14);
  const layer=document.createElement('div');layer.className='fly';
  Object.assign(layer.style,{left:r0.left+'px',top:r0.top+'px',width:r0.width+'px',height:r0.height+'px'});
  layer.appendChild(clone);
  layer.insertAdjacentHTML('beforeend',`<div class="stamp">${stampSVG()}</div>`);
  document.body.appendChild(layer);
  const hide=()=>{const e=cardEl(id);if(e)e.style.visibility='hidden'};hide();
  const st=layer.querySelector('.stamp');
  // ハンコをポンと押す
  st.animate([{transform:'rotate(-16deg) scale(2.4)',opacity:0},{transform:'rotate(-12deg) scale(.86)',opacity:1,offset:.62},{transform:'rotate(-12deg) scale(1)',opacity:1}],{duration:360,easing:'cubic-bezier(.3,1.5,.5,1)',fill:'forwards'});
  clone.animate([{transform:'none'},{transform:'scale(.965)',offset:.55},{transform:'none'}],{duration:380});
  if(navigator.vibrate)navigator.vibrate(10);
  let chip=null,done=false;
  const finish=()=>{
    if(done)return;done=true;flying.delete(id);dropGap(id);layer.remove();plantGrow(); // スポッと入ったら植物が育つ
    const e=cardEl(id);if(e){e.style.visibility='';e.animate([{transform:'scale(.92)'},{transform:'scale(1.03)'},{transform:'none'}],{duration:280,easing:'ease-out'})}
    if(chip)chip.animate([{transform:'scale(1)'},{transform:'scale(1.18)'},{transform:'scale(1)'}],{duration:320,easing:'ease-out'});
    if(all)confetti();
  };
  setTimeout(()=>{
    hide();shutGap(id);
    const nav=$('chips');let tr=null,toChip=false;
    if(phone()&&getComputedStyle(nav).display!=='none'){chip=nav.querySelector('[data-go=done]');if(chip){tr=chip.getBoundingClientRect();toChip=true}}
    if(!tr){const e=cardEl(id);if(e)tr=e.getBoundingClientRect()}
    if(!tr||!tr.width){finish();return}
    const dx=tr.left+tr.width/2-(r0.left+r0.width/2),dy=tr.top+tr.height/2-(r0.top+r0.height/2);
    const sc=toChip?.16:Math.min(1.05,tr.width/r0.width);
    // ぴょんと跳ねてから、完了のほうへすっと吸い込まれる
    const a=layer.animate([
      {transform:'translate(0,0) scale(1) rotate(0)',easing:'cubic-bezier(.2,.8,.4,1)'},
      {transform:'translate(0,-16px) scale(1.05) rotate(-3deg)',offset:.3,easing:'cubic-bezier(.55,0,.8,.4)'},
      {transform:`translate(${dx}px,${dy}px) scale(${sc}) rotate(4deg)`,opacity:toChip?.15:1}
    ],{duration:640,fill:'forwards'});
    a.onfinish=finish;setTimeout(finish,900);
  },560);
}
// ぜんぶ完了したら、左右からクラッカーのように紙吹雪（ハートと星まじり）
function confetti(){
  if(calm())return;
  const cv=document.createElement('canvas');cv.className='confetti';document.body.appendChild(cv);
  const dpr=Math.min(2,devicePixelRatio||1),W=innerWidth,H=innerHeight;
  cv.width=W*dpr;cv.height=H*dpr;const g=cv.getContext&&cv.getContext('2d');if(!g){cv.remove();return}
  g.scale(dpr,dpr);
  const C=['#ff8fab','#ffc75f','#7ed6a7','#7cc4ff','#c39bff','#ff9e7a','#ffe066'];
  const P=[];
  for(const side of [0,1])for(let i=0;i<70;i++){
    const ang=-(Math.PI*(.22+Math.random()*.26)),sp=10+Math.random()*10; // 斜め上へ
    P.push({x:side?W+10:-10,y:H*.8,vx:Math.cos(ang)*sp*(side?-1:1),vy:Math.sin(ang)*sp*1.25,r:4+Math.random()*5,c:C[i%C.length],
      k:['c','r','h','s'][Math.floor(Math.random()*4)],a:Math.random()*6,va:(Math.random()-.5)*.3,w:Math.random()*6});
  }
  const shape=(p)=>{
    g.fillStyle=p.c;g.beginPath();const r=p.r;
    if(p.k==='c')g.arc(0,0,r*.7,0,7);
    else if(p.k==='r')g.rect(-r,-r*.45,r*2,r*.9);
    else if(p.k==='h'){g.moveTo(0,r*.9);g.bezierCurveTo(-r*1.6,-r*.2,-r*.6,-r*1.3,0,-r*.35);g.bezierCurveTo(r*.6,-r*1.3,r*1.6,-r*.2,0,r*.9)}
    else{for(let j=0;j<10;j++){const rr=j%2?r*.45:r,aa=j*Math.PI/5-Math.PI/2;g.lineTo(Math.cos(aa)*rr,Math.sin(aa)*rr)}}
    g.fill();
  };
  const t0=performance.now();
  (function frame(now){
    const t=now-t0;g.clearRect(0,0,W,H);
    for(const p of P){
      p.vy+=.32;p.vx*=.985;p.vy*=.985;p.x+=p.vx+Math.sin((t/300)+p.w)*.6;p.y+=p.vy;p.a+=p.va;
      g.save();g.globalAlpha=t>2000?Math.max(0,1-(t-2000)/700):1;g.translate(p.x,p.y);g.rotate(p.a);g.scale(1,.6+.4*Math.abs(Math.cos(t/160+p.w)));shape(p);g.restore();
    }
    if(t<2700)requestAnimationFrame(frame);else cv.remove();
  })(t0);
}

/* ---------- その場編集（リマインダーと同じ感覚） ---------- */
// 編集中に丸ボタンや詳細ボタンを押しても、文字入力が先に閉じないようにする
board.addEventListener('mousedown',e=>{if(inline&&e.target.closest('.editing [data-act]'))e.preventDefault()});
function cardEl(id){return board.querySelector(`.card[data-id="${CSS.escape(id)}"]`)}
function caretTo(el,x,y){
  const sel=getSelection();let r=null;
  if(x!=null){
    if(document.caretRangeFromPoint)r=document.caretRangeFromPoint(x,y);
    else if(document.caretPositionFromPoint){const p=document.caretPositionFromPoint(x,y);if(p){r=document.createRange();r.setStart(p.offsetNode,p.offset)}}
    if(r&&!el.contains(r.startContainer))r=null;
  }
  if(!r){r=document.createRange();r.selectNodeContents(el);r.collapse(false)}
  sel.removeAllRanges();sel.addRange(r);
}
function startEdit(id,x,y){
  if(inline&&inline.id!==id)endEdit(true);
  const card=cardEl(id);if(!card)return;
  const tt=card.querySelector('.tt');
  inline={id,orig:tt.textContent};
  card.classList.add('editing');
  tt.contentEditable='plaintext-only';if(tt.contentEditable!=='plaintext-only')tt.contentEditable='true';
  tt.setAttribute('enterkeyhint','next');
  tt.focus({preventScroll:true});caretTo(tt,x,y);
  card.scrollIntoView({block:'nearest'});
  tt.onkeydown=onEditKey;tt.onblur=()=>setTimeout(()=>{if(inline&&inline.id===id&&!card.contains(document.activeElement))endEdit(true)},150);
  tt.onpaste=ev=>{ev.preventDefault();document.execCommand('insertText',false,(ev.clipboardData.getData('text/plain')||'').replace(/\s*\n\s*/g,' '))};
}
// save=true で保存して終了、false で元に戻して終了。戻り値は保存したタスク
function endEdit(save){
  flushAdds();
  if(!inline)return null;
  const {id,orig}=inline;inline=null;
  const card=cardEl(id),tt=card&&card.querySelector('.tt');
  const text=tt?tt.textContent.replace(/\s+/g,' ').trim():'';
  if(tt){tt.removeAttribute('contenteditable');tt.onkeydown=tt.onblur=tt.onpaste=null;card.classList.remove('editing')}
  let saved=null;
  if(draft&&draft.id===id){
    const d=draft;draft=null;
    if(save&&text){saved={...d,title:text};put(saved)}
  }else{
    const t=tasks.find(x=>x.id===id);
    const keepEmpty=!text&&t&&hasBody(t); // メモや期限があるタスクは、タイトルが空でも残す
    if(t&&save&&(text||keepEmpty)&&text!==t.title){saved={...t,title:text};put(saved)}
    else if(tt)tt.textContent=orig;
    if(!saved)saved=t;
  }
  render();
  return saved;
}
function onEditKey(e){
  if(e.isComposing||e.keyCode===229)return; // 日本語変換中のEnterは確定に使う
  const id=inline&&inline.id;if(!id)return;
  if(e.key==='Enter'){
    e.preventDefault();
    const tt=e.currentTarget;
    if(!tt.textContent.trim()){const t=tasks.find(x=>x.id===id);endEdit(!!(t&&hasBody(t)));return} // 空のまま改行したら終わり
    const t=endEdit(true);if(!t)return;
    newBelow(t);
  }else if(e.key==='Escape'){
    e.preventDefault();e.stopPropagation();endEdit(false);
  }else if(e.key==='Backspace'&&!e.currentTarget.textContent){
    e.preventDefault();
    const cur=tasks.find(x=>x.id===id);
    if(cur&&hasBody(cur))return; // メモがあるタスクは、タイトルを消しても消さない
    const a=laneTasks(laneOf(id)),i=a.findIndex(x=>x.id===id),prev=a[i-1];
    if(draft&&draft.id===id){endEdit(false)}
    else{const t=tasks.find(x=>x.id===id);inline=null;if(t){if(t.lane==='trash'){const p={...t};remove(id);toast('削除しました',()=>{put(p);render()})}else toast('破棄しました',moveTo(t,'trash',true))}render(true)}
    if(prev)startEdit(prev.id);
  }
}
const hasBody=t=>!!((t.note&&t.note.trim())||t.date);
const laneOf=id=>(allTasks().find(x=>x.id===id)||{}).lane;
function newBelow(t){
  const a=laneTasks(t.lane),i=a.findIndex(x=>x.id===t.id),next=a[i+1];
  const order=next?(t.order+next.order)/2:t.order+1000;
  draft={id:uid(),tab:tabOf(t),lane:t.lane,title:'',note:'',date:'',time:'',order,created:Date.now()};
  render(true);
  startEdit(draft.id);
}
// 先頭に新しいタスクを足して、すぐ入力できるようにする
function newTop(k){
  if(inline)endEdit(true);else flushAdds();
  draft={id:uid(),tab,lane:k,title:'',note:'',date:'',time:'',order:edgeOrder(k,true),created:Date.now()};
  render(true);
  startEdit(draft.id);
  if(innerWidth<=760){const l=$('lane-'+k);board.scrollTo({left:l.offsetLeft-(board.clientWidth-l.offsetWidth)/2,behavior:'smooth'})}
}
// スマホ右下の＋：いま見ているレーン（完了・破棄のときはやること）の先頭に追加
$('fab').addEventListener('click',()=>{
  const on=document.querySelector('#chips button.on');let k=on?on.dataset.go:'todo';
  if(k!=='todo'&&k!=='wait')k='todo';
  newTop(k);
});
// PC：N キーでやることの先頭に追加
document.addEventListener('keydown',e=>{
  if(e.key!=='n'&&e.key!=='N')return;
  if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||inline)return;
  const a=document.activeElement;if(a&&(a.isContentEditable||/INPUT|TEXTAREA|SELECT/.test(a.tagName)))return;
  if($('veil').classList.contains('open')||$('meVeil').classList.contains('open')||$('tabVeil').classList.contains('open')||!$('gate').hidden)return;
  e.preventDefault();newTop('todo');
});
$('tabs').addEventListener('click',e=>{
  if(e.target.closest('#tabAdd')){endEdit(true);openTabSheet(null);return}
  const b=e.target.closest('[data-t]');if(!b)return;
  if(Date.now()-lastDrag<350)return;
  endEdit(true);
  if(b.dataset.t===tab){openTabSheet(tab);return} // 選んでいるタブをもう一度押すと編集
  tab=b.dataset.t;render();board.scrollTo({left:0});
  const nb=$('tabs').querySelector('[aria-selected=true]');if(nb)nb.scrollIntoView({block:'nearest',inline:'nearest'});
});
$('tabs').addEventListener('contextmenu',e=>{const b=e.target.closest('[data-t]');if(!b)return;e.preventDefault();endEdit(true);openTabSheet(b.dataset.t)});

/* タブの追加・名前・色・並び・削除 */
let tabEd=null;
function openTabSheet(id){
  if(!tabsReady())return;
  const t=id?tabById(id):null;
  const used=tabList().map(x=>x.color);
  tabEd={id,color:t?okColor(t.color):(PALETTE.find(c=>!used.includes(c))||PALETTE[0])};
  $('tabHead').textContent=t?'タブを編集':'新しいタブ';
  $('tabOk').textContent=t?'完了':'追加';
  $('tabName').value=t?t.name:'';
  drawSwatches();
  $('tabMoveGrp').hidden=!t;
  const n=t?tasks.filter(x=>tabOf(x)===id).length:0;
  $('tabDel').hidden=!t||tabList().length<2;
  $('tabDel').dataset.arm='';$('tabDel').textContent='このタブを削除';$('tabDel').dataset.n=n;
  $('tabVeil').classList.add('open');
  if(!t)setTimeout(()=>$('tabName').focus(),60);
}
function drawSwatches(){
  $('tabColors').innerHTML=PALETTE.map(c=>`<button type="button" data-col="${c}" style="--c:${c}" class="${c===tabEd.color?'on':''}" aria-label="色"></button>`).join('');
}
$('tabColors').onclick=e=>{const b=e.target.closest('[data-col]');if(!b||!tabEd)return;tabEd.color=b.dataset.col;drawSwatches()};
function closeTabSheet(){$('tabVeil').classList.remove('open');tabEd=null}
$('tabCancel').onclick=closeTabSheet;
$('tabVeil').addEventListener('click',e=>{if(e.target.id==='tabVeil')closeTabSheet()});
$('tabName').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();$('tabOk').click()}});
$('tabOk').onclick=()=>{
  if(!tabEd)return;
  const name=$('tabName').value.replace(/\s+/g,' ').trim().slice(0,30);
  if(!name){$('tabName').focus();return}
  if(tabEd.id){const t=tabById(tabEd.id);if(t)putTab({...t,name,color:tabEd.color})}
  else{
    const L=tabList(),id='g'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
    putTab({id,name,color:tabEd.color,order:(L.length?L[L.length-1].order:0)+1000});
    tab=id;board.scrollTo({left:0});
  }
  closeTabSheet();render();
  const nb=$('tabs').querySelector('[aria-selected=true]');if(nb)nb.scrollIntoView({block:'nearest',inline:'nearest'});
};
function moveTab(dir){
  if(!tabEd||!tabEd.id)return;
  const L=tabList(),i=L.findIndex(x=>x.id===tabEd.id),j=i+dir;if(i<0||j<0||j>=L.length)return;
  const a=L[i],b=L[j];
  if(a.order===b.order){L.forEach((x,k)=>putTab({...x,order:(k+1)*1000}));return moveTab(dir)}
  putTab({...a,order:b.order});putTab({...b,order:a.order});render();
}
$('tabLeft').onclick=()=>moveTab(-1);$('tabRight').onclick=()=>moveTab(1);
$('tabDel').onclick=()=>{
  if(!tabEd||!tabEd.id)return;
  const del=$('tabDel'),n=+del.dataset.n||0;
  if(!del.dataset.arm){del.dataset.arm='1';del.textContent=n?`もう一度押すと削除（中のタスク${n}件も消えます）`:'もう一度押すと削除します';return}
  const t=tabById(tabEd.id);if(!t)return;
  const gone=tasks.filter(x=>tabOf(x)===t.id).map(x=>({...x}));
  gone.forEach(x=>remove(x.id));removeTab(t.id);
  closeTabSheet();tab=tabList()[0].id;render();board.scrollTo({left:0});
  toast(`「${t.name}」を削除しました`,()=>{putTab(t);gone.forEach(x=>put(x));tab=t.id;render()});
};

/* ---------- カードの操作：スワイプ・長押し・右クリック ---------- */
const phone=()=>innerWidth<=760;
const SW_W=88; // スワイプで止まる位置（削除ボタン80px＋すき間8px）
let swOpen=null,press=null,ctxAt=0,ctxReady=false;
const ICON_INFO='<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>';
const ICON_DEL='<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>';
function taskOf(card){return card&&tasks.find(x=>x.id===card.dataset.id)}
function trashTask(t){
  if(!t)return;
  if(t.lane==='trash'){const p={...t};remove(t.id);render();toast('削除しました',()=>{put(p);render()})}
  else toast('破棄しました',moveTo(t,'trash',true));
}
// 削除ボタンはカードの外（レーンの右端）に置き、カードが枠ごと左へ動くと外から出てくる
function ensureActs(card){
  const list=card.parentElement;
  let el=list.querySelector(`.swact[data-id="${CSS.escape(card.dataset.id)}"]`);if(el)return el;
  list.querySelectorAll('.swact').forEach(x=>x.remove());
  list.insertAdjacentHTML('beforeend',`<button class="swact" data-sw="del" data-id="${esc(card.dataset.id)}">${svg(ICON_DEL,20)}<span>削除</span></button>`);
  el=list.lastElementChild;
  el.style.top=card.offsetTop+'px';el.style.height=card.offsetHeight+'px';
  list.classList.add('swl');
  return el;
}
const actOf=card=>card.parentElement&&card.parentElement.querySelector(`.swact[data-id="${CSS.escape(card.dataset.id)}"]`);
// 動かすのは transform だけにして、指の動きは1フレームに1回だけ反映する（カクつき防止）
function slide(card,x,anim){
  card.classList.toggle('swanim',!!anim);
  card.classList.add('swiping');
  card.dataset.sx=x;
  card.style.transform=`translate3d(${x}px,0,0)`;
  const a=actOf(card);if(a){a.classList.toggle('swanim',!!anim);a.style.transform=`translate3d(${Math.max(0,x+SW_W)}px,0,0)`}
}
let swRaf=0;
function slideLater(card,x){
  swipe.dx=x;
  if(swRaf)return;
  swRaf=requestAnimationFrame(()=>{swRaf=0;if(swipe&&swipe.card===card)slide(card,swipe.dx,false)});
}
function unslide(c){
  c.classList.remove('swiping','swanim');delete c.dataset.sx;c.style.removeProperty('transform');
  const a=actOf(c);if(a)a.remove();
  if(c.parentElement&&!c.parentElement.querySelector('.swact'))c.parentElement.classList.remove('swl');
}
function closeSw(){
  const c=swOpen;swOpen=null;if(!c)return;
  slide(c,0,true);
  setTimeout(()=>{if(swOpen!==c)unslide(c);if(pending)render()},240);
}
function cancelPress(){if(press){clearTimeout(press.timer);press=null}}
board.addEventListener('touchstart',e=>{
  if(!phone()||e.touches.length!==1)return;
  const p=e.touches[0],card=e.target.closest('.card');
  cancelPress();
  if(swOpen&&!e.target.closest('.swact')){if(swOpen!==card){closeSw();lastDrag=Date.now();swipe=null;return}}
  if(!card||card.classList.contains('editing')||e.target.closest('.chk,.swact')||dragging){swipe=null;return}
  // 長押し：押したまま一定時間でメニュー
  const pr={card,x:p.clientX,y:p.clientY,moved:0};
  pr.timer=setTimeout(()=>{if(press===pr&&pr.moved<10&&!(swipe&&swipe.on)&&!dragging){press=null;swipe=null;openCtx(card)}},480);
  press=pr;
  const base=swOpen===card?-SW_W:0;
  swipe={card,x:p.clientX,y:p.clientY,base,dx:base,on:base!==0,dead:false};
},{passive:true});
board.addEventListener('touchmove',e=>{
  const p=e.touches[0];
  if(press){press.moved=Math.max(press.moved,Math.hypot(p.clientX-press.x,p.clientY-press.y));if(press.moved>=10)cancelPress()}
  if(!swipe||swipe.dead)return;
  if(dragging){swipe=null;return}
  const dx=p.clientX-swipe.x,dy=p.clientY-swipe.y;
  if(!swipe.on){
    if(Math.abs(dx)<10&&Math.abs(dy)<10)return;
    if(dx<0&&Math.abs(dx)>Math.abs(dy)*1.3)swipe.on=true;
    else{swipe.dead=true;return}
  }
  ensureActs(swipe.card);
  let x=Math.min(0,swipe.base+dx);
  if(x<-SW_W)x=-SW_W-Math.sqrt(-SW_W-x)*2; // ボタンの幅より先は少しだけ動いて止まる
  slideLater(swipe.card,x);
},{passive:true});
function swipeEnd(){
  const s=swipe;swipe=null;
  if(swRaf){cancelAnimationFrame(swRaf);swRaf=0}
  const moved=press?press.moved:99;cancelPress();
  if(s&&s.on){
    lastDrag=Date.now();
    const c=s.card;
    if(s.base&&moved<10){swOpen=c;closeSw();return} // 開いているカードをタップ：閉じる
    if(-s.dx>SW_W*.45){if(swOpen&&swOpen!==c)closeSw();swOpen=c;slide(c,-SW_W,true)}
    else{swOpen=c;closeSw()}
    return;
  }
  if(pending&&!swOpen)render();
}
board.addEventListener('touchend',swipeEnd);
board.addEventListener('touchcancel',()=>{cancelPress();if(swipe&&swipe.on){swOpen=swipe.card;closeSw()}swipe=null});

/* 長押し・右クリックのメニュー */
function openCtx(card,px,py){
  if(Date.now()-ctxAt<400)return;
  const t=taskOf(card);if(!t)return;
  if(inline)endEdit(true);
  closeSw();ctxAt=Date.now();ctxReady=false;
  try{getSelection().removeAllRanges()}catch(e){}
  const r=card.getBoundingClientRect(),ctx=$('ctx'),m=$('ctxm');
  const done=t.lane==='done'||t.lane==='trash';
  const moves=LANES.filter(l=>l.k!==t.lane);
  const others=tabList().filter(x=>x.id!==tabOf(t));
  m.innerHTML=`<div class="ctxtop"><button data-c="info">${svg(ICON_INFO,22)}詳細</button><button data-c="del" class="red">${svg(ICON_DEL,22)}${t.lane==='trash'?'完全に削除':'削除'}</button></div>
    <button class="ctxrow" data-c="chk">${svg(done?'<path d="M9 14l-4-4 4-4"/><path d="M5 10h9a5 5 0 0 1 0 10h-1"/>':'<circle cx="12" cy="12" r="8"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',20)}${done?'やることに戻す':'完了にする'}</button>
    <div class="ctxlbl">移動</div>
    <div class="ctxlanes">${moves.map(l=>`<button data-c="lane" data-k="${l.k}" style="--c:${l.c}">${l.n}</button>`).join('')}</div>
    ${others.length?`<div class="ctxlbl">別のタブへ</div><div class="ctxlanes wrap">${others.map(x=>`<button data-c="tab" data-k="${esc(x.id)}" style="--c:${okColor(x.color)}">${esc(x.name)}</button>`).join('')}</div>`:''}`;
  m.dataset.id=t.id;
  // カードの写しを浮かせて、その下（入らなければ上）にメニュー
  const ghost=$('ctxcard');
  if(px==null){ghost.innerHTML=card.outerHTML;Object.assign(ghost.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',display:'block'})}
  else ghost.style.display='none';
  ctx.classList.add('open');
  const mw=Math.min(280,innerWidth-24),mh=m.offsetHeight;
  let left=px!=null?px:r.left,top=px!=null?py:r.bottom+10;
  if(top+mh>innerHeight-12)top=px!=null?py-mh:r.top-mh-10;
  top=Math.max(12,Math.min(top,innerHeight-mh-12));
  left=Math.max(12,Math.min(left,innerWidth-mw-12));
  Object.assign(m.style,{left:left+'px',top:top+'px',width:mw+'px'});
}
function closeCtx(){$('ctx').classList.remove('open');$('ctxcard').style.display='none'}
$('ctx').addEventListener('click',e=>{
  if(!ctxReady)return; // 長押しを離したときのタップは無視（メニューを触り直してから）
  const b=e.target.closest('[data-c]');
  if(!b){closeCtx();return}
  const t=tasks.find(x=>x.id===$('ctxm').dataset.id);closeCtx();if(!t)return;
  const c=b.dataset.c;
  if(c==='info')openSheet(t);
  else if(c==='del')trashTask(t);
  else if(c==='chk'){if(t.lane==='todo'||t.lane==='wait')completeTask(t);else toast('やることに戻しました',moveTo(t,'todo',true))}
  else if(c==='lane'){const k=b.dataset.k;if(k==='done'&&(t.lane==='todo'||t.lane==='wait')){completeTask(t);return}toast((LANES.find(l=>l.k===k)||{}).n+'へ移しました',moveTo(t,k,true))}
  else if(c==='tab'){const prev={...t},save=tab;tab=b.dataset.k;const n={...t,tab:b.dataset.k,order:edgeOrder(t.lane,true)};tab=save;put(n);render();toast(`「${(tabById(b.dataset.k)||{}).name||''}」へ移しました`,()=>{put(prev);render()})}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('ctx').classList.contains('open'))closeCtx()});
['touchstart','mousedown'].forEach(t=>$('ctx').addEventListener(t,()=>{ctxReady=true},{passive:true}));
// PC：右クリックでメニュー
board.addEventListener('contextmenu',e=>{
  if(phone())return;
  const card=e.target.closest('.card');if(!card||card.classList.contains('editing'))return;
  e.preventDefault();ctxAt=0;openCtx(card,e.clientX,e.clientY);
});

/* ---------- ドラッグ ---------- */
// スマホ：カードを長押しで持ち上げて、上のレーン名（待ち など）に重ねて離すと移動
function markChip(k){document.querySelectorAll('#chips button').forEach(b=>b.classList.toggle('drop',b.dataset.go===k))}
function hitChip(x,y){
  const nav=$('chips');if(!dragging||getComputedStyle(nav).display==='none')return;
  let k=null;
  for(const b of nav.querySelectorAll('button')){const r=b.getBoundingClientRect();if(x>=r.left-4&&x<=r.right+4&&y>=r.top-10&&y<=r.bottom+10){k=b.dataset.go;break}}
  if(k!==dropChip){dropChip=k;markChip(k);if(k&&navigator.vibrate)navigator.vibrate(8)}
}
document.addEventListener('touchmove',e=>{const p=e.touches[0];if(p)hitChip(p.clientX,p.clientY)},{passive:true});
document.addEventListener('dragover',e=>hitChip(e.clientX,e.clientY));
document.addEventListener('pointermove',e=>{if(dragging)hitChip(e.clientX,e.clientY)},{passive:true});
// 破棄レーンを空にする（このタブの分だけ。すぐ下のトーストで戻せる）
function clearTrash(){
  const gone=laneTasks('trash').map(x=>({...x}));if(!gone.length)return;
  endEdit(true);gone.forEach(x=>remove(x.id));render();
  toast(`破棄の${gone.length}件を消しました`,()=>{gone.forEach(x=>put(x));render()});
}
// タブの並べ替え：PCはドラッグ、スマホは長押ししてから動かす
// 並びは横の位置だけで決める（レーンやボタンの上で離してもOK、縦にはついてこない）
let tabDrag=null,tabPress=null;
const tabsBox=$('tabs');
function tabStart(btn,x){
  if(!tabsReady())return;
  endEdit(true);closeDue();
  const r=btn.getBoundingClientRect();
  const fly=btn.cloneNode(true);fly.classList.add('tabfly');fly.removeAttribute('id');
  Object.assign(fly.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
  document.body.appendChild(fly);btn.classList.add('tabghost');document.body.classList.add('tabdrag');
  tabDrag={btn,fly,x0:x,x,raf:0};
  if(navigator.vibrate)navigator.vibrate(10);
}
function tabMove(x){
  const d=tabDrag;if(!d)return;d.x=x;
  d.fly.style.setProperty('--dx',(x-d.x0)+'px');
  const others=[...tabsBox.querySelectorAll('.tab')].filter(b=>b!==d.btn);
  let before=$('tabAdd');
  for(const b of others){const r=b.getBoundingClientRect();if(x<r.left+r.width/2){before=b;break}}
  if(d.btn.nextElementSibling!==before){
    const all=[...tabsBox.querySelectorAll('.tab')],old=new Map(all.map(b=>[b,b.getBoundingClientRect().left]));
    tabsBox.insertBefore(d.btn,before);
    all.forEach(b=>{if(b===d.btn)return;const dx=old.get(b)-b.getBoundingClientRect().left;if(dx&&b.animate)b.animate([{transform:`translateX(${dx}px)`},{transform:'none'}],{duration:160,easing:'ease-out'})});
  }
  // 端に近づいたら横にスクロール
  const br=tabsBox.getBoundingClientRect();
  if(!d.raf&&(x<br.left+36||x>br.right-36)){
    const step=()=>{d.raf=0;if(tabDrag!==d)return;const v=d.x<br.left+36?-8:d.x>br.right-36?8:0;if(!v)return;tabsBox.scrollLeft+=v;tabMove(d.x);d.raf=requestAnimationFrame(step)};
    d.raf=requestAnimationFrame(step);
  }
}
function tabEnd(){
  const d=tabDrag;if(!d)return;tabDrag=null;
  cancelAnimationFrame(d.raf);d.fly.remove();d.btn.classList.remove('tabghost');document.body.classList.remove('tabdrag');
  lastDrag=Date.now();
  const ids=[...tabsBox.querySelectorAll('[data-t]')].map(b=>b.dataset.t),L=tabList();
  ids.forEach((id,i)=>{const t=L.find(x=>x.id===id);if(t&&t.order!==(i+1)*1000)putTab({...t,order:(i+1)*1000})});
  render();
}
// PC（マウス）：押して4px動いたら開始
tabsBox.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='mouse'||e.button!==0)return;
  const b=e.target.closest('.tab');if(!b)return;
  tabPress={b,x:e.clientX,y:e.clientY,mouse:true};
});
document.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse')return;
  if(tabPress&&tabPress.mouse&&!tabDrag&&Math.hypot(e.clientX-tabPress.x,e.clientY-tabPress.y)>4){tabStart(tabPress.b,tabPress.x);tabPress=null}
  if(tabDrag){e.preventDefault();tabMove(e.clientX)}
});
document.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')return;tabPress=null;tabEnd()});
// スマホ：400ms長押しで開始（その前に指が動いたら普通のスクロール）
tabsBox.addEventListener('touchstart',e=>{
  if(e.touches.length!==1)return;
  const b=e.target.closest('.tab');if(!b)return;
  const t=e.touches[0];
  tabPress={b,x:t.clientX,y:t.clientY,timer:setTimeout(()=>{if(tabPress&&tabPress.b===b){tabStart(b,tabPress.x);tabPress=null}},400)};
},{passive:true});
document.addEventListener('touchmove',e=>{
  const t=e.touches[0];if(!t)return;
  if(tabPress&&!tabDrag&&Math.hypot(t.clientX-tabPress.x,t.clientY-tabPress.y)>8){clearTimeout(tabPress.timer);tabPress=null}
  if(tabDrag){if(e.cancelable)e.preventDefault();tabMove(t.clientX)}
},{passive:false});
const tabTouchEnd=()=>{if(tabPress){clearTimeout(tabPress.timer);tabPress=null}if(tabDrag)tabEnd()};
document.addEventListener('touchend',tabTouchEnd);document.addEventListener('touchcancel',tabTouchEnd);
tabsBox.addEventListener('contextmenu',e=>{if(tabDrag)e.preventDefault()},true);
function initSort(){
  if(!window.Sortable)return;
  board.querySelectorAll('.list').forEach(el=>Sortable.create(el,{
    group:'lanes',draggable:'.card',animation:160,delay:220,delayOnTouchOnly:true,touchStartThreshold:6,
    ghostClass:'ghost',chosenClass:'chosen',filter:'.chk,.info,.editing,.swact',preventOnFilter:false,
    onStart:()=>{dragging=true;dropChip=null;cancelPress();closeCtx();document.body.classList.add('dragging')},
    onEnd:ev=>{
      document.body.classList.remove('dragging');
      const chip=dropChip;dropChip=null;markChip(null);
      if(chip){ // 上のレーン名に重ねて離したら、そのレーンの一番上へ
        const t=tasks.find(x=>x.id===ev.item.dataset.id);
        dragging=false;lastDrag=Date.now();
        if(t&&t.lane!==chip){
          const prev={...t},n={...t,lane:chip,order:edgeOrder(chip,true)};
          if(chip==='done')n.doneAt=Date.now();
          put(n);render();
          const all=chip==='done'&&(prev.lane==='todo'||prev.lane==='wait')&&allDoneIn(tabOf(n));
          toast(all?'ぜんぶ完了！おつかれさまでした':(LANES.find(l=>l.k===chip)||{}).n+'へ移しました',()=>{put(prev);render()});
          if(all)confetti();
        }else render(true);
        return;
      }
      const lists=new Set([ev.from,ev.to]);let toDone=false;
      for(const l of lists){
        const k=l.dataset.lane;
        [...l.querySelectorAll('.card')].forEach((c,i)=>{
          const t=tasks.find(x=>x.id===c.dataset.id);if(!t)return;
          const o=(i+1)*1000;
          if(t.lane!==k||t.order!==o){const n={...t,lane:k,order:o};if(k==='done'&&t.lane!=='done'){n.doneAt=Date.now();if(t.lane==='todo'||t.lane==='wait')toDone=true}put(n)}
        });
      }
      dragging=false;lastDrag=Date.now();render();
      if(toDone&&allDoneIn(tab)){toast('ぜんぶ完了！おつかれさまでした');confetti()}
    }
  }));
}

/* ---------- 詳細シート ---------- */
const swD=$('swD'),swT=$('swT');
function nextHour(){const d=new Date();return pad((d.getHours()+1)%24)+':00'}
function syncSw(){
  $('pD').hidden=!swD.checked;$('pT').hidden=!swT.checked;
  const tmp={date:swD.checked?$('fD').value:'',time:swT.checked?$('fTm').value:''};
  const du=dueInfo(tmp);$('lD').textContent=swD.checked&&du?du.label.replace(/ \d\d:\d\d$/,''):'';
  $('lT').textContent=swT.checked?$('fTm').value:'';
}
swD.onchange=()=>{if(swD.checked&&!$('fD').value)$('fD').value=ymd(new Date());if(!swD.checked)swT.checked=false;syncSw()};
swT.onchange=()=>{if(swT.checked){if(!swD.checked){swD.checked=true;if(!$('fD').value)$('fD').value=ymd(new Date())}if(!$('fTm').value)$('fTm').value=nextHour()}syncSw()};
$('fD').oninput=syncSw;$('fTm').oninput=syncSw;
function seg(id,items,cur){
  $(id).innerHTML=items.map(x=>`<button type="button" data-v="${esc(x.k)}" class="${x.k===cur?'on':''}" style="--c:${x.c||'var(--acc)'}">${x.n}</button>`).join('');
  $(id).onclick=e=>{const b=e.target.closest('button');if(!b)return;$(id).querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b))};
}
const segVal=id=>$(id).querySelector('.on')?.dataset.v;
function openSheet(t){
  editing=t;$('fT').value=t.title||'';$('fN').value=t.note||'';
  $('fD').value=t.date||'';$('fTm').value=t.time||'';swD.checked=!!t.date;swT.checked=!!t.time;syncSw();
  seg('segL',LANES,t.lane);
  seg('segB',tabList().map(x=>({k:x.id,n:esc(x.name),c:okColor(x.color)})),tabOf(t));
  $('del').textContent=t.lane==='trash'?'完全に削除':'破棄する';$('del').dataset.arm='';
  $('veil').classList.add('open');
}
function closeSheet(){$('veil').classList.remove('open');editing=null}
$('cancel').onclick=closeSheet;
$('veil').addEventListener('click',e=>{if(e.target.id==='veil')closeSheet()});
document.addEventListener('keydown',e=>{if(e.key!=='Escape'||inline)return;if(editing)closeSheet();closeMe();closeTabSheet()});
$('ok').onclick=()=>{
  if(!editing)return;const t=editing;
  const n={...t,title:$('fT').value.trim()||($('fN').value.trim()||t.date?'':t.title),note:$('fN').value,date:swD.checked?$('fD').value:'',time:swT.checked&&swD.checked?$('fTm').value:''};
  const nl=segVal('segL'),nb=segVal('segB');
  if(nl!==t.lane||nb!==tabOf(t)){n.lane=nl;n.tab=nb;const save=tab;tab=nb;n.order=edgeOrder(nl,nl==='done'||(nl==='todo'&&(t.lane==='done'||t.lane==='trash')));tab=save;if(nl==='done')n.doneAt=Date.now()}
  const prev={...t};put(n);closeSheet();render();
  if(nl==='trash'&&t.lane!=='trash')toast('破棄しました',()=>{put(prev);render()});
  if(nl==='done'&&(t.lane==='todo'||t.lane==='wait')&&allDoneIn(nb)){toast('ぜんぶ完了！おつかれさまでした',()=>{put(prev);render()});confetti()}
};
$('del').onclick=()=>{
  if(!editing)return;
  if(editing.lane!=='trash'){const t=tasks.find(x=>x.id===editing.id)||editing;closeSheet();toast('破棄しました',moveTo(t,'trash',true));return}
  if(!$('del').dataset.arm){$('del').dataset.arm='1';$('del').textContent='もう一度押すと削除します';return}
  const prev={...editing};remove(editing.id);closeSheet();render();
  toast('削除しました',()=>{put(prev);render()});
};

/* ---------- アカウントとデータ ---------- */
function openMe(){
  const u=user;
  $('who').innerHTML=u?`${u.photoURL?`<img src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer">`:`<span class="av">${svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',22)}</span>`}<div><b>${esc(u.displayName||'')}</b><small>${esc(u.email||'')}</small></div>`:'';
  $('meVeil').classList.add('open');
}
function closeMe(){$('meVeil').classList.remove('open')}
$('meBtn').onclick=()=>{endEdit(true);openMe()};$('meClose').onclick=closeMe;
$('meVeil').addEventListener('click',e=>{if(e.target.id==='meVeil')closeMe()});
$('logoutBtn').onclick=async()=>{closeMe();if(auth)await signOut(auth)};

$('exportBtn').onclick=()=>{
  const data={app:'mykanban',version:2,exportedAt:new Date().toISOString(),tabs:tabList(),tasks};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`mykanban-${ymd(new Date())}.json`;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  toast(`${tasks.length}件を書き出しました`);
};
$('importBtn').onclick=()=>$('importFile').click();
const LANE_KEYS=LANES.map(l=>l.k);
function normalize(raw){
  let list=Array.isArray(raw)?raw:(raw&&(raw.tasks||raw.docs))||[];
  return list.map(x=>x&&typeof x==='object'?(x.data&&typeof x.data==='object'?{id:x.id,...x.data}:x):null).filter(Boolean).map((x,i)=>({
    id:String(x.id||uid()).replace(/\//g,'_'),
    tab:typeof x.tab==='string'&&x.tab?x.tab.replace(/\//g,'_').slice(0,64):'me',
    lane:LANE_KEYS.includes(x.lane)?x.lane:'todo',
    title:String(x.title??''),note:String(x.note??''),
    date:/^\d{4}-\d{2}-\d{2}$/.test(x.date||'')?x.date:'',
    time:/^\d{2}:\d{2}$/.test(x.time||'')&&x.date?x.time:'',
    order:Number.isFinite(+x.order)?+x.order:(i+1)*1000,
    created:+x.created||Date.now(),updated:Date.now(),
    ...(x.doneAt?{doneAt:+x.doneAt}:{})
  })).filter(t=>t.title||t.note);
}
$('importFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  let list,raw;
  try{raw=JSON.parse(await f.text());list=normalize(raw)}catch(err){toast('このファイルは読み込めませんでした');return}
  const tl=Array.isArray(raw&&raw.tabs)?raw.tabs.filter(x=>x&&typeof x.id==='string'&&x.id&&typeof x.name==='string').map((x,i)=>({id:x.id.replace(/\//g,'_').slice(0,64),name:x.name.slice(0,30)||'タブ',color:okColor(x.color),order:Number.isFinite(+x.order)?+x.order:(i+1)*1000})):[];
  if(tl.length&&!tabsReady())return;
  if(!list.length){toast('タスクが見つかりませんでした');return}
  if(!confirm(`${list.length}件のタスクを読み込みます。同じタスクがあれば上書きします。`))return;
  tl.forEach(putTab);
  for(const t of list){const i=tasks.findIndex(x=>x.id===t.id);i<0?tasks.push(t):tasks[i]=t}
  saveCache();render();closeMe();
  if(col){
    for(let i=0;i<list.length;i+=400){const b=writeBatch(db);list.slice(i,i+400).forEach(t=>b.set(doc(col,t.id),clean(t)));b.commit().catch(()=>setStatus('読み込んだタスクの保存に失敗しました'))}
  }
  toast(`${list.length}件を読み込みました`);
};

/* ---------- ログイン ---------- */
const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const mobile=/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
function showGate(msg=''){$('gate').hidden=false;$('gateMsg').textContent=msg;$('loginBtn').disabled=false}
$('loginBtn').onclick=async()=>{
  if(!auth)return;
  $('loginBtn').disabled=true;$('gateMsg').textContent='';
  try{
    // ホーム画面アプリとスマホは画面ごと移動する方式（いちばん確実）。PCはポップアップ
    if(standalone||mobile)await signInWithRedirect(auth,provider);
    else await signInWithPopup(auth,provider);
  }catch(err){
    if(err&&(err.code==='auth/popup-blocked'||err.code==='auth/operation-not-supported-in-this-environment')){await signInWithRedirect(auth,provider);return}
    showGate(err&&err.code==='auth/popup-closed-by-user'?'':'ログインできませんでした（'+(err&&err.code||'エラー')+'）');
  }
};

function startSync(u){
  if(unsub){unsub();unsub=null}
  user=u;col=collection(db,'users',u.uid,'tasks');tabCol=collection(db,'users',u.uid,'tabs');tabsSynced=false;
  try{tasks=JSON.parse(localStorage.getItem(CK(u.uid))||'[]')}catch(e){tasks=[]}
  try{tabsStored=JSON.parse(localStorage.getItem(TK(u.uid))||'[]')}catch(e){tabsStored=[]}
  render();
  const unTabs=onSnapshot(tabCol,{includeMetadataChanges:true},snap=>{
    if(!snap.metadata.fromCache)tabsSynced=true;
    if(snap.metadata.hasPendingWrites&&!snap.docs.length)return;
    tabsStored=snap.docs.map(d=>({id:d.id,...d.data()}));
    saveTabCache();render();
  },()=>{});
  unsub=onSnapshot(col,snap=>{
    tasks=snap.docs.map(d=>({id:d.id,...d.data()}));
    saveCache();setStatus('');render();
  },err=>setStatus('同期に失敗しました（'+(err.code||'エラー')+'）'));
  const unTasks=unsub;unsub=()=>{unTasks();unTabs();if(goalUnsub){goalUnsub();goalUnsub=null}};
  watchGoal(u);
  if(u.photoURL)$('meBtn').innerHTML=`<img src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer">`;
}

/* ---------- 起動 ---------- */
render();initSort();
// 見出しの「完」などの太字の文字を先に読み込んでおく（細い代わりの字で表示されるのを防ぐ）
if(document.fonts&&document.fonts.load){const HEAD='やること待ち完了破棄仕事個人期限切れもうすぐ詳細別のタブへ';
  ['900 17px','700 17px','700 14px','500 15px'].forEach(f=>document.fonts.load(f+' "Zen Maru Gothic"',HEAD).catch(()=>{}));
  document.fonts.ready.then(()=>{}).catch(()=>{})}
if(!configured){
  showGate('準備中です（Firebaseの設定がまだ入っていません）');$('loginBtn').disabled=true;
}else{
  getRedirectResult(auth).catch(err=>showGate('ログインできませんでした（'+(err.code||'エラー')+'）'));
  onAuthStateChanged(auth,u=>{
    if(u){$('gate').hidden=true;startSync(u)}
    else{if(unsub){unsub();unsub=null}user=null;col=null;tabCol=null;tabsStored=[];tabsSynced=false;tasks=[];render();showGate($('gateMsg').textContent)}
  });
}

/* ---------- オフライン対応 ---------- */
// 新しい版を公開したら、開いたとき（戻ってきたとき）に自動で切り替える
if('serviceWorker' in navigator){
  const hadSW=!!navigator.serviceWorker.controller;let reloadWanted=false;
  const tryReload=()=>{if(reloadWanted&&!inline&&!dragging&&!tabDrag&&!$('veil').classList.contains('open')&&!$('tabVeil').classList.contains('open')){reloadWanted=false;location.reload()}};
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadSW){reloadWanted=true;tryReload()}});
  addEventListener('load',()=>navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(reg=>{
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){reg.update().catch(()=>{});tryReload()}});
  }).catch(()=>{}));
}
// 将来の通知機能：ここで Notification.requestPermission() と Firebase Cloud Messaging の登録を追加できます
