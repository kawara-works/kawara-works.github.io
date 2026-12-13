// マイかんばん Service Worker
const BUILD='__BUILD__'; // 公開のたびに自動で書き換わります
const CORE='core-'+BUILD, FONTS='fonts-v1';
const ASSETS=['./','./index.html','./app.js','./plant.js','./firebase-config.js','./manifest.webmanifest',
  './vendor/firebase.js','./vendor/Sortable.min.js',
  './icons/icon-192.png','./icons/icon-512.png','./icons/apple-touch-icon.png','./icons/favicon-32.png'];

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CORE).then(c=>c.addAll(ASSETS.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())); // ブラウザの一時保存を飛ばして必ず最新を取る
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CORE&&k!==FONTS).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  // フォントは一度読んだら端末に保存
  if(url.hostname==='fonts.googleapis.com'||url.hostname==='fonts.gstatic.com'){
    e.respondWith(caches.open(FONTS).then(async c=>{
      const hit=await c.match(req);if(hit)return hit;
      const res=await fetch(req);if(res.ok||res.type==='opaque')c.put(req,res.clone());return res;
    }));
    return;
  }
  if(url.origin!==location.origin)return;          // Firebaseとの通信はそのまま
  if(url.pathname.startsWith('/__/'))return;       // ログイン用のページはそのまま
  if(req.mode==='navigate'){
    // ページ本体：まずネット、つながらなければ保存しておいたもの
    e.respondWith(fetch(req).then(res=>{const cp=res.clone();caches.open(CORE).then(c=>c.put('./index.html',cp));return res})
      .catch(()=>caches.match('./index.html',{ignoreSearch:true})));
    return;
  }
  // そのほか：まずネットから最新を取り、つながらない・遅いときだけ保存しておいたもの
  // （古いファイルが混ざって新しい機能が出ない、を防ぐ）
  e.respondWith(caches.open(CORE).then(async c=>{
    try{
      const res=await Promise.race([fetch(req,{cache:'no-cache'}),new Promise((_,ng)=>setTimeout(()=>ng(new Error('slow')),4000))]);
      if(res.ok)c.put(req,res.clone());return res;
    }catch(_){
      const hit=await c.match(req,{ignoreSearch:true});return hit||fetch(req);
    }
  }));
});
// 将来の通知機能：ここに push / notificationclick のイベントを追加できます
