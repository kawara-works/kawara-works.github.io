// 育つ植物（ためし中の機能）
// この機能をやめるときは、このファイルと index.html の plant.js の行、
// app.js の「育つ植物」と書いた行を消せば、ほかには影響しません。
(function(){
  const STEPS=[0,1,3,6,10];             // 芽・ふた葉・つぼみ・花になる、その週の完了の目安
  const COLORS=['#ff8fab','#ffb84d','#c39bff','#6fb8ff','#ff8f70','#f2cf3a','#6fd3a0'];
  const pad=n=>String(n).padStart(2,'0');
  function weekStart(ms){const d=new Date(ms);d.setHours(0,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);return d.getTime()}
  const keyOf=ms=>{const d=new Date(weekStart(ms));return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
  function colorOf(k){let h=7;for(const c of k)h=(h*31+c.charCodeAt(0))>>>0;return COLORS[h%COLORS.length]}
  function stageOf(n){let s=0;STEPS.forEach((v,i)=>{if(n>=v)s=i});return s}

  // 今週の段階と、これまでに咲いた花（端末にも覚えておく）
  function state(tasks,uid){
    const now=Date.now(),cur=keyOf(now),count={};
    for(const t of tasks){if(t.lane!=='done'||!t.doneAt)continue;const k=keyOf(+t.doneAt);count[k]=(count[k]||0)+1}
    const stage=stageOf(count[cur]||0);
    let kept=[];const LK='kb_garden_'+(uid||'x');
    try{kept=JSON.parse(localStorage.getItem(LK)||'[]')}catch(e){}
    const g=new Set(kept);
    Object.keys(count).forEach(k=>{if(count[k]>=STEPS[4])g.add(k)});
    const all=[...g].sort();
    try{localStorage.setItem(LK,JSON.stringify(all))}catch(e){}
    return {stage,color:colorOf(cur),garden:all.filter(k=>k<cur).map(k=>({week:k,color:colorOf(k)}))};
  }

  function flower(cx,cy,r,color){
    let p='';for(let i=0;i<5;i++){const a=(i*72-90)*Math.PI/180;p+=`<circle cx="${(cx+Math.cos(a)*r).toFixed(2)}" cy="${(cy+Math.sin(a)*r).toFixed(2)}" r="${(r*.95).toFixed(2)}" fill="${color}"/>`}
    return p+`<circle cx="${cx}" cy="${cy}" r="${(r*.7).toFixed(2)}" fill="#ffd65a"/>`;
  }
  // 鉢の絵（stage 0:土 1:芽 2:ふた葉 3:つぼみ 4:花）
  function svg(stage,color,size){
    const stem=['','M16 20.5V16.5','M16 20.5V14.5','M16 20.5V10','M16 20.5V10.5'][stage];
    let g='';
    if(stage>=1)g+=`<path d="${stem}" stroke="#5bb37c" stroke-width="1.6" stroke-linecap="round" fill="none"/>`;
    if(stage===1)g+=`<path d="M16 16.8q2.6-3.4 5.2-1.6q-2.2 3-5.2 1.6z" fill="#7fd08f"/>`;
    if(stage>=2){const y=stage===2?15.2:16;g+=`<path d="M16 ${y}q-3.8-3.2-6.4-.4q3 2.6 6.4.4z" fill="#7fd08f"/><path d="M16 ${y-.6}q3.8-3.2 6.4-.4q-3 2.6-6.4.4z" fill="#6cc482"/>`}
    if(stage===3)g+=`<ellipse cx="16" cy="7.6" rx="2.3" ry="3.1" fill="${color}"/><path d="M13.7 8.6q2.3 2.8 4.6 0q-.6 2.6-2.3 2.6t-2.3-2.6z" fill="#6cc482"/>`;
    if(stage===4)g+=flower(16,7.6,2.7,color);
    return `<svg class="plant" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">${g}
      <path d="M9.3 21.5h13.4l-1.5 7.6a1.6 1.6 0 0 1-1.6 1.3h-7.2a1.6 1.6 0 0 1-1.6-1.3z" fill="#e08a62"/>
      <rect x="8" y="19.4" width="16" height="3.2" rx="1.6" fill="#ee9f78"/>
      <ellipse cx="16" cy="20" rx="6.2" ry="1" fill="#6b4636"/></svg>`;
  }
  // 花だんに並べる花（鉢なし）
  function bloom(color,size){
    return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true"><path d="M16 30V14" stroke="#5bb37c" stroke-width="1.8" stroke-linecap="round"/><path d="M16 24q-4.6-3.6-7.6-.4q3.6 3 7.6.4z" fill="#7fd08f"/>${flower(16,11,4.2,color)}</svg>`;
  }
  window.KBPlant={state,svg,bloom,stageOf,weekStart};
})();
