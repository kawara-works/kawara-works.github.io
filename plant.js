// 育つ植物（ためし中の機能）
// この機能をやめるときは、このファイルと index.html の plant.js の行、
// app.js の「育つ植物」と書いた行を消せば、ほかには影響しません。
(function(){
  // その週の完了1回ごとに1段階育つ（0:鉢だけ … 7:花が咲く … 10:キラキラ）
  const MAX=10,BLOOM=7;
  // 花の色：タブの色からグレーを除いた7色（週ごとにランダムに決まる）
  const COLORS=['#3f7fd9','#ff7a59','#4fae7f','#9b6bd6','#e0569b','#1f9aa8','#d9932b'];
  const pad=n=>String(n).padStart(2,'0');
  function weekStart(ms){const d=new Date(ms);d.setHours(0,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);return d.getTime()}
  const keyOf=ms=>{const d=new Date(weekStart(ms));return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
  function colorOf(k){let h=7;for(const c of k)h=(h*31+c.charCodeAt(0))>>>0;h^=h>>>13;h=Math.imul(h,0x5bd1e995)>>>0;h^=h>>>15;return COLORS[h%COLORS.length]}
  const stageOf=n=>Math.max(0,Math.min(MAX,n|0));
  function tint(hex,t){const n=parseInt(hex.slice(1),16),f=v=>Math.round(v+(255-v)*t);return `rgb(${f(n>>16)},${f(n>>8&255)},${f(n&255)})`}

  // 今週の段階と、これまでに咲いた花（端末にも覚えておく）
  function state(tasks,uid){
    const now=Date.now(),cur=keyOf(now),count={};
    for(const t of tasks){if(t.lane!=='done'||!t.doneAt)continue;const k=keyOf(+t.doneAt);count[k]=(count[k]||0)+1}
    const stage=stageOf(count[cur]||0);
    let kept=[];const LK='kb_garden_'+(uid||'x');
    try{kept=JSON.parse(localStorage.getItem(LK)||'[]')}catch(e){}
    const g=new Set(kept);
    Object.keys(count).forEach(k=>{if(count[k]>=BLOOM)g.add(k)});
    const all=[...g].sort();
    try{localStorage.setItem(LK,JSON.stringify(all))}catch(e){}
    return {stage,color:colorOf(cur),garden:all.filter(k=>k<cur).map(k=>({week:k,color:colorOf(k)}))};
  }

  const f1=v=>+v.toFixed(2);
  // 葉っぱ1枚：(x,y)から角度degの向きに長さL
  function leaf(x,y,deg,L,c){
    const a=deg*Math.PI/180,cx=f1(x+Math.cos(a)*L/2),cy=f1(y+Math.sin(a)*L/2);
    return `<ellipse cx="${cx}" cy="${cy}" rx="${f1(L/2)}" ry="${f1(L*.27)}" fill="${c}" transform="rotate(${deg} ${cx} ${cy})"/>`;
  }
  const LA='#7fd08f',LB='#5fbf78';
  // 上から見た花（花びら2重＋まん中）
  function topFlower(cx,cy,r,color){
    let p='';
    for(let i=0;i<8;i++){const a=i*45,rad=a*Math.PI/180,x=f1(cx+Math.cos(rad)*r*.55),y=f1(cy+Math.sin(rad)*r*.55);
      p+=`<ellipse cx="${x}" cy="${y}" rx="${f1(r*.47)}" ry="${f1(r*.3)}" fill="${color}" transform="rotate(${a} ${x} ${y})"/>`}
    for(let i=0;i<8;i++){const a=i*45+22.5,rad=a*Math.PI/180,x=f1(cx+Math.cos(rad)*r*.33),y=f1(cy+Math.sin(rad)*r*.33);
      p+=`<ellipse cx="${x}" cy="${y}" rx="${f1(r*.3)}" ry="${f1(r*.19)}" fill="${tint(color,.38)}" transform="rotate(${a} ${x} ${y})"/>`}
    p+=`<circle cx="${cx}" cy="${cy}" r="${f1(r*.25)}" fill="#ffd65a"/><circle cx="${f1(cx-r*.07)}" cy="${f1(cy-r*.07)}" r="${f1(r*.1)}" fill="#fff3b8"/>`;
    return p;
  }
  // キラキラ（4つ角の星）
  function spark(x,y,s,d){
    return `<path class="kira" style="animation-delay:${d}s" d="M${x} ${f1(y-s)}Q${f1(x+s*.18)} ${f1(y-s*.18)} ${f1(x+s)} ${y}Q${f1(x+s*.18)} ${f1(y+s*.18)} ${x} ${f1(y+s)}Q${f1(x-s*.18)} ${f1(y+s*.18)} ${f1(x-s)} ${y}Q${f1(x-s*.18)} ${f1(y-s*.18)} ${x} ${f1(y-s)}z" fill="#ffe27a" stroke="#fff" stroke-width=".5"/>`;
  }
  const POT=`<path d="M9.3 21.5h13.4l-1.5 7.6a1.6 1.6 0 0 1-1.6 1.3h-7.2a1.6 1.6 0 0 1-1.6-1.3z" fill="#e08a62"/>
      <rect x="8" y="19.4" width="16" height="3.2" rx="1.6" fill="#ee9f78"/>
      <ellipse cx="16" cy="20" rx="6.2" ry="1" fill="#6b4636"/>`;
  // 横から見た段階の葉っぱ（1:芽 2:3枚 3:4枚 4以降:5枚）
  function sidePlant(stage,color){
    const top=[0,16.8,14.6,13,11.6,10.2,10.2][stage],tl=[0,2.8,3.4,3.8,4,4,4][stage];
    let g=`<path d="M16 20.3V${top}" stroke="#5bb37c" stroke-width="1.5" stroke-linecap="round" fill="none"/>`;
    if(stage>=2)g+=leaf(16,18.2,-18,3.8,LB);
    if(stage>=3)g+=leaf(16,16.6,-162,3.9,LA);
    if(stage>=4)g+=leaf(16,14.6,-22,3.9,LB);
    const ty=stage>=5?top+3:top;
    g+=leaf(16,ty,-148,tl,LA)+leaf(16,ty-.2,-32,tl,LB);
    if(stage===5)g+=`<ellipse cx="16" cy="8.4" rx="2" ry="2.8" fill="#8fd99a"/><path d="M16 11.4q-2.6-.6-2.4-3.2q1.2 1.8 2.4 1.9q1.2-.1 2.4-1.9q.2 2.6-2.4 3.2z" fill="${LB}"/>`;
    if(stage===6)g+=`<ellipse cx="16" cy="8.2" rx="2.4" ry="3.2" fill="${color}"/><ellipse cx="15.3" cy="7.3" rx=".7" ry="1.3" fill="${tint(color,.45)}"/><path d="M16 11.6q-2.9-.5-2.7-3.4q1.3 2 2.7 2.1q1.4-.1 2.7-2.1q.2 2.9-2.7 3.4z" fill="${LB}"/>`;
    return g+POT;
  }
  // 花が咲いてから（上から見た感じ。鉢と葉っぱはふちが少しのぞくだけ）
  function topPlant(stage,color){
    let g=`<ellipse cx="16" cy="29.2" rx="7.2" ry="2.4" fill="#e08a62"/><ellipse cx="16" cy="28.5" rx="6.4" ry="1.7" fill="#ee9f78"/>`;
    g+=leaf(16,16,200,13,LB)+leaf(16,16,-20,13,LA)+leaf(16,17,120,12,LA)+leaf(16,17,60,12,LB);
    const F=stage>=9?[[11.2,11.6,6.6],[21.2,12.4,6.4],[16.2,20.6,6.8]]:stage===8?[[11.6,13,7.6],[20.8,19.2,7.4]]:[[16,15.6,10.6]];
    F.forEach(([x,y,r])=>{g+=topFlower(x,y,r,color)});
    if(stage>=10)g+=spark(5,5.4,2.6,0)+spark(27,6.6,2.2,.5)+spark(27.4,24.6,2.4,1)+spark(4.4,22.8,2,1.5)+spark(16,3,1.8,.8);
    return g;
  }
  // 鉢の絵（stage 0〜10）
  function svg(stage,color,size){
    stage=stageOf(stage);
    const g=stage===0?POT:stage<BLOOM?sidePlant(stage,color):topPlant(stage,color);
    return `<svg class="plant" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">${g}</svg>`;
  }
  // 花だんに並べる花（鉢なし）
  function bloom(color,size){
    return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">${leaf(16,17,200,12,LB)+leaf(16,17,-20,12,LA)}${topFlower(16,15,11,color)}</svg>`;
  }
  window.KBPlant={state,svg,bloom,stageOf,weekStart,MAX,BLOOM};
})();
