// 育つ植物（ためし中の機能）
// この機能をやめるときは、このファイルと index.html の plant.js の行、
// app.js の「育つ植物」と書いた行を消せば、ほかには影響しません。
(function(){
  // その週の完了1回ごとに1段階育つ（0:鉢だけ … 7:花が咲く … 10:キラキラ）
  const MAX=10,BLOOM=7;
  // 花の種類と、本物にある色（週ごとにランダムに決まる）
  const KINDS={
    rose:     {name:'バラ',      colors:['#d7263d','#f48fb1','#fbf6ef','#f6c945','#f59a5b','#b5174e']},
    pansy:    {name:'パンジー',  colors:['#7a4fd0','#f6cd3c','#fbf6ef','#4c6fdc','#f08a3c','#a33b8f']},
    tulip:    {name:'チューリップ',colors:['#e0303b','#f7cd3a','#f28db2','#fbf6ef','#f58a3a','#8e4fbf']},
    anemone:  {name:'アネモネ',  colors:['#d62839','#5a4cc4','#fbf6ef','#e5579b','#9a3fb8']},
    sakura:   {name:'サクラ',    colors:['#f8c5d3','#f4a7bf']},
    cosmos:   {name:'コスモス',  colors:['#f27fb6','#fbf6ef','#cf2f8a','#f3a13a']},
    sunflower:{name:'ひまわり',  colors:['#f7c21b']}
  };
  const ORDER=Object.keys(KINDS);
  const pad=n=>String(n).padStart(2,'0');
  function weekStart(ms){const d=new Date(ms);d.setHours(0,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);return d.getTime()}
  const keyOf=ms=>{const d=new Date(weekStart(ms));return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
  function hash(k){let h=7;for(const c of k)h=(h*31+c.charCodeAt(0))>>>0;h^=h>>>13;h=Math.imul(h,0x5bd1e995)>>>0;h^=h>>>15;return h>>>0}
  // 花と色は週ごとにランダム。種類が続くのはよいが、前の週と同じ「花と色の組み合わせ」は続けない
  // 2026-12-07と12-14の週は、すでに見えている花のまま固定
  const FIXED={'2026-12-14':{species:'tulip',color:'#e0303b'}},FIRST='2026-12-14',memo={};
  const COMBOS=ORDER.flatMap(s=>KINDS[s].colors.map(c=>({species:s,color:c})));
  const same=(a,b)=>a.species===b.species&&a.color===b.color;
  function base(w){const species=ORDER[hash(w+'/kind')%ORDER.length],cs=KINDS[species].colors;return {species,color:cs[hash(w+'/color')%cs.length]}}
  function pick(w){
    if(FIXED[w])return {...FIXED[w]};
    if(w<FIRST)return base(w);
    if(!memo[w]){
      const [y,m,d]=w.split('-').map(Number),prev=pick(keyOf(new Date(y,m-1,d-7).getTime()));
      let p=base(w);
      if(same(p,prev)){const rest=COMBOS.filter(x=>!same(x,prev));p=rest[hash(w+'/combo2')%rest.length]}
      memo[w]=p;
    }
    return {...memo[w]};
  }
  const stageOf=n=>Math.max(0,Math.min(MAX,n|0));

  // 今週の段階と、これまでに咲いた花（端末にも覚えておく）
  // goal：週の目標回数。目標の10%ごとに1段階（70%で花、100%でキラキラ）
  const GOAL=10;
  const goalOf=g=>Math.max(1,Math.min(99,Math.round(+g)||GOAL));
  const stageFor=(n,goal)=>stageOf(Math.floor(n*MAX/goalOf(goal)+1e-9));
  function state(tasks,uid,goal){
    const now=Date.now(),cur=keyOf(now),count={};
    for(const t of tasks){if(t.lane!=='done'||!t.doneAt)continue;const k=keyOf(+t.doneAt);count[k]=(count[k]||0)+1}
    const stage=stageFor(count[cur]||0,goal);
    let kept=[];const LK='kb_garden_'+(uid||'x');
    try{kept=JSON.parse(localStorage.getItem(LK)||'[]')}catch(e){}
    const g=new Set(kept);
    Object.keys(count).forEach(k=>{if(stageFor(count[k],goal)>=BLOOM)g.add(k)});
    const all=[...g].sort();
    try{localStorage.setItem(LK,JSON.stringify(all))}catch(e){}
    return {stage,...pick(cur),garden:all.filter(k=>k<cur).map(k=>({week:k,...pick(k)}))};
  }

  /* ---------- 絵の道具（丸くてかわいいシール風。本物らしさは色だけ） ---------- */
  const f=v=>+(+v).toFixed(2);
  const rgb=h=>{const n=parseInt(h.slice(1),16);return [n>>16,n>>8&255,n&255]};
  const mix=(h,t,to)=>{const c=rgb(h);return '#'+c.map((v,i)=>Math.round(v+(to[i]-v)*t).toString(16).padStart(2,'0')).join('')};
  const tint=(h,t)=>mix(h,t,[255,255,255]),shade=(h,t)=>mix(h,t,[60,30,40]);
  const light=h=>{const [r,g,b]=rgb(h);return .3*r+.59*g+.11*b>225};
  const line=c=>light(c)?'#d3c5b8':shade(c,.24);
  // ぬり＋やわらかいふち
  const P=(c,w)=>`fill="${c}" stroke="${line(c)}" stroke-width="${w||.45}" stroke-linejoin="round"`;
  const rot=(x,y,a,dx,dy)=>{const r=a*Math.PI/180;return [f(x+dx*Math.cos(r)-dy*Math.sin(r)),f(y+dx*Math.sin(r)+dy*Math.cos(r))]};
  const LEAFC='#6cc77f',LEAFC2='#58b56d',LEAFL='#3d9255',WOOD='#9a6644';
  // ぷっくりした葉：(x,y)から角度aの向きに長さL、太さW
  function leaf(x,y,a,L,W,c){
    c=c||LEAFC;const t=rot(x,y,a,L,0),c1=rot(x,y,a,L*.5,W*1.25),c2=rot(x,y,a,L*.5,-W*1.25),t1=rot(x,y,a,L*1.02,W*.25),t2=rot(x,y,a,L*1.02,-W*.25);
    return `<path d="M${f(x)} ${f(y)}C${c1[0]} ${c1[1]} ${t1[0]} ${t1[1]} ${t[0]} ${t[1]}C${t2[0]} ${t2[1]} ${c2[0]} ${c2[1]} ${f(x)} ${f(y)}z" fill="${c}" stroke="${LEAFL}" stroke-width=".5" stroke-linejoin="round"/>`;
  }
  const hl=(x,y,rx,ry,a)=>`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="#fff" fill-opacity=".55" transform="rotate(${a||-30} ${f(x)} ${f(y)})"/>`;

  // 4つ角のキラキラ（大きめ）
  function spark(x,y,s,d){
    const k=s*.22;
    return `<path class="kira" style="animation-delay:${d}s" d="M${x} ${f(y-s)}Q${f(x+k)} ${f(y-k)} ${f(x+s)} ${y}Q${f(x+k)} ${f(y+k)} ${x} ${f(y+s)}Q${f(x-k)} ${f(y+k)} ${f(x-s)} ${y}Q${f(x-k)} ${f(y-k)} ${x} ${f(y-s)}z" fill="#ffe27a" stroke="#f3b93a" stroke-width=".5" stroke-linejoin="round"/>`;
  }
  const SPARKS=()=>spark(5,5.2,5,0)+spark(27,5.8,4.2,.6)+spark(27.2,26,4.8,1.1)+spark(4.8,25.4,4,1.6)+spark(16,2.8,3,.9);
  const POT=`<path d="M9.3 21.5h13.4l-1.5 7.6a1.6 1.6 0 0 1-1.6 1.3h-7.2a1.6 1.6 0 0 1-1.6-1.3z" fill="#e08a62" stroke="#c26c47" stroke-width=".5" stroke-linejoin="round"/>
      <rect x="8" y="19.4" width="16" height="3.2" rx="1.6" fill="#ee9f78" stroke="#c26c47" stroke-width=".5"/>
      <ellipse cx="16" cy="20" rx="6.2" ry=".9" fill="#7a5040"/>`;

  /* ---------- 咲いた花（正面） ---------- */
  const FLOWER={
    rose(cx,cy,r,c){ // まあるいおまんじゅう形に、ぐるぐる
      let s='';
      for(let i=0;i<6;i++){const [x,y]=rot(cx,cy,i*60-90,r*.56,0);s+=`<circle cx="${x}" cy="${y}" r="${f(r*.44)}" ${P(c)}/>`}
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.7)}" fill="${c}"/>`;
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.5)}" ${P(tint(c,.12))}/>`;
      s+=`<path d="M${f(cx+r*.06)} ${f(cy-r*.02)}q${f(r*.12)} ${f(-r*.16)} ${f(r*.22)} 0q${f(r*.08)} ${f(r*.26)} ${f(-r*.22)} ${f(r*.26)}q${f(-r*.34)} ${f(-r*.04)} ${f(-r*.28)} ${f(-r*.36)}q${f(r*.08)} ${f(-r*.26)} ${f(r*.38)} ${f(-r*.24)}" stroke="${line(c)}" stroke-width="${f(Math.max(.5,r*.09))}" fill="none" stroke-linecap="round"/>`;
      return s+hl(cx-r*.42,cy-r*.42,r*.16,r*.09);
    },
    pansy(cx,cy,r,c){ // 丸い花びら5枚＋にっこり模様
      const back=light(c)?'#ece6f4':c==='#f6cd3c'||c==='#f08a3c'?shade(c,.08):tint(c,.1),dark='#4a2f5c';let s='';
      s+=`<circle cx="${f(cx-r*.36)}" cy="${f(cy-r*.4)}" r="${f(r*.44)}" ${P(back)}/><circle cx="${f(cx+r*.36)}" cy="${f(cy-r*.4)}" r="${f(r*.44)}" ${P(back)}/>`;
      s+=`<circle cx="${f(cx-r*.5)}" cy="${f(cy+r*.12)}" r="${f(r*.38)}" ${P(c)}/><circle cx="${f(cx+r*.5)}" cy="${f(cy+r*.12)}" r="${f(r*.38)}" ${P(c)}/>`;
      s+=`<circle cx="${cx}" cy="${f(cy+r*.4)}" r="${f(r*.46)}" ${P(c)}/>`;
      s+=`<path d="M${f(cx-r*.26)} ${f(cy+r*.06)}Q${cx} ${f(cy+r*.5)} ${f(cx+r*.26)} ${f(cy+r*.06)}Q${cx} ${f(cy+r*.2)} ${f(cx-r*.26)} ${f(cy+r*.06)}z" fill="${dark}"/>`;
      s+=`<circle cx="${cx}" cy="${f(cy+r*.06)}" r="${f(r*.13)}" fill="#ffd34d" stroke="#e0a21a" stroke-width=".35"/>`;
      return s+hl(cx-r*.46,cy-r*.56,r*.14,r*.08);
    },
    tulip(cx,cy,r,c){ // ころんとしたカップに、とんがり3つ
      const x0=cx-r*.72,x1=cx+r*.72,top=cy-r*.62,bot=cy+r*.78;let s='';
      s+=`<path d="M${f(x0)} ${f(top+r*.1)}L${f(cx-r*.36)} ${f(top+r*.42)}L${cx} ${f(top-r*.06)}L${f(cx+r*.36)} ${f(top+r*.42)}L${f(x1)} ${f(top+r*.1)}C${f(x1+r*.08)} ${f(cy+r*.4)} ${f(cx+r*.5)} ${f(bot)} ${cx} ${f(bot)}C${f(cx-r*.5)} ${f(bot)} ${f(x0-r*.08)} ${f(cy+r*.4)} ${f(x0)} ${f(top+r*.1)}z" ${P(c)}/>`;
      s+=`<path d="M${cx} ${f(top+r*.2)}C${f(cx-r*.28)} ${f(cy+r*.1)} ${f(cx-r*.18)} ${f(cy+r*.6)} ${cx} ${f(bot-r*.02)}" stroke="${line(c)}" stroke-width=".45" fill="none" stroke-linecap="round"/>`;
      return s+hl(cx-r*.42,cy-r*.05,r*.1,r*.26,10);
    },
    anemone(cx,cy,r,c){ // 丸い花びら6枚＋黒いまん中
      let s='';
      for(let i=0;i<6;i++){const [x,y]=rot(cx,cy,i*60-90,r*.52,0);s+=`<circle cx="${x}" cy="${y}" r="${f(r*.42)}" ${P(i%2?c:tint(c,.08))}/>`}
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.4)}" fill="${c}"/>`;
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.3)}" fill="#2e2540" stroke="#1d1729" stroke-width=".4"/>`;
      return s+hl(cx-r*.1,cy-r*.1,r*.09,r*.06)+hl(cx-r*.48,cy-r*.5,r*.14,r*.08);
    },
    cosmos(cx,cy,r,c){ // 先がギザっとした丸い花びら8枚
      let s='';
      for(let i=0;i<8;i++){const a=i*45-90,b=rot(cx,cy,a,r*.15,0),p1=rot(cx,cy,a,r*.5,r*.34),t1=rot(cx,cy,a,r*.95,r*.22),n1=rot(cx,cy,a,r*.86,r*.08),n2=rot(cx,cy,a,r*.96,0),n3=rot(cx,cy,a,r*.86,-r*.08),t2=rot(cx,cy,a,r*.95,-r*.22),p2=rot(cx,cy,a,r*.5,-r*.34);
        s+=`<path d="M${b[0]} ${b[1]}Q${p1[0]} ${p1[1]} ${t1[0]} ${t1[1]}Q${n1[0]} ${n1[1]} ${n2[0]} ${n2[1]}Q${n3[0]} ${n3[1]} ${t2[0]} ${t2[1]}Q${p2[0]} ${p2[1]} ${b[0]} ${b[1]}z" ${P(i%2?c:tint(c,.1))}/>`}
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.24)}" fill="#f6c02e" stroke="#d99a14" stroke-width=".45"/>`;
      return s+hl(cx-r*.07,cy-r*.08,r*.07,r*.05);
    },
    sunflower(cx,cy,r,c){ // 丸い花びら＋大きな茶色のまん中
      let s='';
      for(let i=0;i<12;i++){const a=i*30,[x,y]=rot(cx,cy,a,r*.66,0);s+=`<ellipse cx="${x}" cy="${y}" rx="${f(r*.3)}" ry="${f(r*.19)}" ${P(i%2?c:shade(c,.06))} transform="rotate(${a} ${x} ${y})"/>`}
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.46)}" fill="#7a4a26" stroke="#5a3418" stroke-width=".5"/>`;
      for(const [dx,dy] of [[-.18,-.1],[.12,-.2],[.2,.08],[-.06,.18],[-.22,.14],[.04,-.02]])s+=`<circle cx="${f(cx+r*dx)}" cy="${f(cy+r*dy)}" r="${f(r*.05)}" fill="#5a3418"/>`;
      return s+hl(cx-r*.2,cy-r*.22,r*.13,r*.07);
    },
    sakura(cx,cy,r,c){ // 先に切れこみのある丸い花びら5枚
      let s='';const w=Math.max(.25,r*.08);
      for(let i=0;i<5;i++){const a=i*72-90,b=rot(cx,cy,a,r*.12,0),p1=rot(cx,cy,a,r*.45,r*.55),t1=rot(cx,cy,a,r*.98,r*.26),n=rot(cx,cy,a,r*.78,0),t2=rot(cx,cy,a,r*.98,-r*.26),p2=rot(cx,cy,a,r*.45,-r*.55);
        s+=`<path d="M${b[0]} ${b[1]}Q${p1[0]} ${p1[1]} ${t1[0]} ${t1[1]}Q${n[0]} ${f(n[1])} ${t2[0]} ${t2[1]}Q${p2[0]} ${p2[1]} ${b[0]} ${b[1]}z" ${P(c,w)}/>`}
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.22)}" fill="#ef7d9a"/>`;
      for(let i=0;i<5;i++){const [x,y]=rot(cx,cy,i*72-54,r*.3,0);s+=`<circle cx="${x}" cy="${y}" r="${f(r*.07)}" fill="#f4c64a"/>`}
      return s;
    }
  };

  /* ---------- 育ちかけ（横から） ---------- */
  // 葉は同じ場所に足していく：s1 2枚、s2 3枚、s3 4枚、s4以降 5枚
  const SLOTS=[[0,0,-148],[0,-.2,-32],[18.4,0,-20],[16.8,0,-160],[14.8,0,-24]];
  const LEAF={
    rose:(x,y,a,L)=>leaf(x,y,a,L*.9,L*.3,'#4fae6a'),
    pansy:(x,y,a,L)=>leaf(x,y,a,L*.95,L*.42,LEAFC),
    tulip:(x,y,a,L)=>leaf(x,y,a,L*1.2,L*.24,'#86c49a'),
    anemone:(x,y,a,L)=>leaf(...rot(x,y,a,L*.25,0),a-38,L*.55,L*.2,LEAFC)+leaf(...rot(x,y,a,L*.25,0),a+38,L*.55,L*.2,LEAFC)+leaf(x,y,a,L*.85,L*.24,LEAFC2),
    cosmos:(x,y,a,L)=>{const t=rot(x,y,a,L,0),b=rot(x,y,a,L*.5,0),k1=rot(b[0],b[1],a-45,L*.4,0),k2=rot(b[0],b[1],a+45,L*.4,0);
      return `<path d="M${f(x)} ${f(y)}L${t[0]} ${t[1]}M${b[0]} ${b[1]}L${k1[0]} ${k1[1]}M${b[0]} ${b[1]}L${k2[0]} ${k2[1]}" stroke="#58b56d" stroke-width=".9" fill="none" stroke-linecap="round"/>`},
    sunflower:(x,y,a,L)=>leaf(x,y,a,L*1.15,L*.45,LEAFC2)
  };
  // つぼみ（s5：みどり、s6：色づく）
  function bud(sp,stage,c,top){
    const col=stage===6?c:'#a6e0ae',y=top-2.2,sep=`stroke="${LEAFL}" stroke-width=".5" stroke-linejoin="round"`;
    const sepal=`<path d="M13.9 ${f(y+1.2)}Q16 ${f(y+3.6)} 18.1 ${f(y+1.2)}Q16 ${f(y+2.2)} 13.9 ${f(y+1.2)}z" fill="${LEAFC2}" ${sep}/>`;
    if(sp==='rose'||sp==='tulip')return `<path d="M16 ${f(y-3.4)}C${sp==='rose'?18.8:19} ${f(y-1.6)} 18.6 ${f(y+2.6)} 16 ${f(y+2.6)}C13.4 ${f(y+2.6)} ${sp==='rose'?13.2:13} ${f(y-1.6)} 16 ${f(y-3.4)}z" ${P(col)}/>`+(sp==='rose'?sepal:'')+hl(15,y-1,.4,.8,10);
    if(sp==='pansy')return `<path d="M16 ${f(top+.4)}Q17.2 ${f(top-2)} 18.4 ${f(top-.8)}" stroke="#5bb37c" stroke-width=".9" fill="none" stroke-linecap="round"/><ellipse cx="18.8" cy="${f(top+.4)}" rx="1.6" ry="2.1" ${P(col)} transform="rotate(20 18.8 ${f(top+.4)})"/>`;
    if(sp==='sunflower')return `<circle cx="16" cy="${f(y)}" r="2.9" fill="${stage===6?'#f7c21b':'#a6e0ae'}" stroke="${stage===6?'#d79a12':LEAFL}" stroke-width=".5"/><circle cx="16" cy="${f(y)}" r="1.7" fill="${stage===6?'#7a4a26':'#7fc58b'}"/>`;
    return `<circle cx="16" cy="${f(y)}" r="2.4" ${P(col)}/>`+sepal+hl(15.2,y-.9,.5,.35);
  }
  function sidePlant(sp,stage,c){
    const low=sp==='pansy'; // パンジーは背が低い
    const top=(low?[0,17,16.2,15.4,14.6,13.4,13.4]:[0,16.8,14.6,13,11.6,10.2,10.2])[stage];
    const tl=[0,3,3.6,4,4.2,4.2,4.2][stage];
    let g='';
    if(stage===1)return `<path d="M16 20.3V${top}" stroke="#5bb37c" stroke-width="1.4" stroke-linecap="round" fill="none"/>`+leaf(16,top,-150,tl,1.2,LEAFC)+leaf(16,top-.2,-30,tl,1.2,LEAFC2)+POT;
    g+=`<path d="M16 20.3V${top}" stroke="#5bb37c" stroke-width="${sp==='sunflower'?2:1.6}" stroke-linecap="round" fill="none"/>`;
    const n=Math.min(5,stage+1),ty=stage>=5?top+3:top;
    for(let i=0;i<n;i++){
      let [yy,dy,a]=SLOTS[i],y=yy||ty+dy;
      if(sp==='tulip'){y=20.2;a=[-112,-68,-124,-56,-96][i]}
      if(low){y=19.6-(i>1?.6:0);a=[-160,-20,-128,-52,-95][i]}
      g+=LEAF[sp](16,y,a,sp==='tulip'?[5,5,6.4,6.4,7.4][i]:tl+(low?.4:0));
    }
    if(stage>=5)g+=bud(sp,stage,c,top);
    return g+POT;
  }

  /* ---------- サクラ：1本の枝先に蕾が集まり、房に分かれて1つずつ咲く ---------- */
  // 枝先 T。ここから3つの花芽（A・B・C）が出て、6回目にそれぞれ2本ずつの房に分かれる
  const TIP=[14.2,19.2];
  const BRANCH=[['M2.2 29.8Q6.6 26.6 9.8 23.8',2.6],['M9.8 23.8Q12.4 21.4 14.2 19.2',1.9],['M9.4 24.2Q8.2 23.4 7.6 22',.9]];
  // 花芽の位置（x,y,向き）。1回目はB、2回目にA、3回目にC
  const SPOTS=[[13.17,17.06,-118],[15.69,16.87,-55],[16.39,19.19,5]];
  // 房の先（どの花芽から出るか、花の中心x,y、花の大きさ、咲く順）
  const BORDER=[1,0,2];
  const HUB=[[19.4,17.6,4.8],[14.8,15.4,5.2]];
  const PED=[[0,8.66,11.91,5.4,2],[0,13.83,8.41,5.6,1],[1,20.35,9.88,5.8,0],[1,23.97,15.44,5.6,1],[2,22.47,21.37,5.2,2],[2,18.8,22.9,3.9,2]];
  function drop(x,y,a,L,W,fill,stroke){
    const t=rot(x,y,a,L,0),c1=rot(x,y,a,L*.4,W*1.25),c2=rot(x,y,a,L*.4,-W*1.25),t1=rot(x,y,a,L*1.02,W*.55),t2=rot(x,y,a,L*1.02,-W*.55);
    return `<path d="M${f(x)} ${f(y)}C${c1[0]} ${c1[1]} ${t1[0]} ${t1[1]} ${t[0]} ${t[1]}C${t2[0]} ${t2[1]} ${c2[0]} ${c2[1]} ${f(x)} ${f(y)}z" fill="${fill}" stroke="${stroke}" stroke-width=".5" stroke-linejoin="round"/>`;
  }
  const BROWN='#cd8d5f',BROWNL='#7a4c30',BUDPINK='#ef86a8',GRN='#a9d98a',GRNL='#5f9e55';
  // 開花前の蕾：縦長のたまご形（先は少しとがる）
  function egg(x,y,a,L,W,fill,stroke){
    const p=(t,w)=>rot(x,y,a,L*t,W*w).join(' ');
    return `<path d="M${f(x)} ${f(y)}C${p(.02,.75)} ${p(.32,1.12)} ${p(.58,1)}C${p(.8,.88)} ${p(.95,.42)} ${p(1,0)}C${p(.95,-.42)} ${p(.8,-.88)} ${p(.58,-1)}C${p(.32,-1.12)} ${p(.02,-.75)} ${f(x)} ${f(y)}z" fill="${fill}" stroke="${stroke}" stroke-width=".45" stroke-linejoin="round"/>`;
  }
  // がく（根もとを包む緑のギザギザ）。h はどこまで包むか
  function calyx(x,y,a,L,W,h){
    const p=(t,w)=>rot(x,y,a,L*t,W*w).join(' ');
    return `<path d="M${f(x)} ${f(y)}C${p(.02,.8)} ${p(h*.6,1.12)} ${p(h,1.02)}L${p(h*.78,.5)}L${p(h*1.04,0)}L${p(h*.78,-.5)}L${p(h,-1.02)}C${p(h*.6,-1.12)} ${p(.02,-.8)} ${f(x)} ${f(y)}z" fill="#8fcf7e" stroke="${GRNL}" stroke-width=".45" stroke-linejoin="round"/>`;
  }
  // 1〜5回目の花芽：brown 冬芽／green 緑の花芽／plump ふくらんでピンクにのぞく
  function sakuraBud(x,y,a,k){
    if(k==='brown')return drop(x,y,a,5.8,2.6,BROWN,BROWNL)+drop(x,y,a,2.6,2.7,'#a8704a',BROWNL)+hl(...rot(x,y,a,4.1,-.8),.8,.45,a);
    if(k==='green')return drop(x,y,a,6.3,2.9,GRN,GRNL)+drop(x,y,a,2.8,2.9,BROWN,BROWNL)+hl(...rot(x,y,a,4.6,-.9),.85,.48,a);
    return egg(x,y,a,7,2.7,BUDPINK,'#c95f84')+calyx(x,y,a,7,2.9,.6)+drop(x,y,a,2.2,2.6,BROWN,BROWNL)+hl(...rot(x,y,a,5,-1.1),.75,.42,a);
  }
  // 房の先の蕾（6回目以降、まだ咲いていないもの）。g は軸ののび具合
  function pedBud(p,g){
    const [sx,sy]=SPOTS[p[0]],a=Math.atan2(p[2]-sy,p[1]-sx)*180/Math.PI,len=Math.hypot(p[1]-sx,p[2]-sy)*g,[bx,by]=rot(sx,sy,a,len,0),L=6,W=1.9,last=p[4]===2&&g>.5;
    return [`<path d="M${sx} ${sy}L${bx} ${by}" stroke="#7fb86b" stroke-width=".75" stroke-linecap="round"/>`,
      egg(bx,by,a,L,W,last?'#f7b4c8':'#f096b3','#c95f84')
      +`<path d="M${rot(bx,by,a,L*.97,0).join(' ')}Q${rot(bx,by,a,L*.55,W*.6).join(' ')} ${rot(bx,by,a,L*.42,-W*.15).join(' ')}" stroke="#fcd9e3" stroke-width=".45" fill="none" stroke-linecap="round"/>`
      +calyx(bx,by,a,L,W*1.02,.34)+hl(...rot(bx,by,a,L*.7,-W*.42),.48,.26,a)];
  }
  function wood(n){
    let lo='',hi='';
    const spur=[0,1,2].filter(i=>BORDER.indexOf(i)<n).map(i=>[`M${TIP[0]} ${TIP[1]}L${SPOTS[i][0]} ${SPOTS[i][1]}`,1.3]);
    for(const [d,w] of BRANCH.concat(spur)){
      lo+=`<path d="${d}" stroke="${BROWNL}" stroke-width="${f(w+.8)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
      hi+=`<path d="${d}" stroke="${WOOD}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    }
    return lo+hi+`<path d="M4.4 27.6Q7 25.6 9.2 23.6" stroke="#bd8660" stroke-width=".6" stroke-linecap="round" fill="none"/>`;
  }
  // 1〜5回目：花芽の数と、そのうち緑の数
  const BUDS=[[0,0],[1,0],[2,0],[3,1],[3,3]];
  function sakuraBranch(stage,c){
    let g=wood(stage>=3?3:stage);
    if(stage===0)return g;
    if(stage<=4){const [n,gr]=BUDS[stage];for(let k=n-1;k>=0;k--){const i=BORDER[k];g+=sakuraBud(...SPOTS[i],k<gr?'green':'brown')}return g}
    if(stage===5){for(const i of [2,0,1])g+=sakuraBud(...SPOTS[i],'plump');return g}
    // 6：房に分かれる／7：1つ咲く／8：さらに咲く／9以降：全部咲く
    const open=stage>=9?3:stage-6;let st='',bd='',fl='';
    for(const p of PED){
      if(p[4]<open)continue;
      const [a,b]=pedBud(p,stage===6?.3:.45);st+=a;bd+=b;
    }
    const opened=PED.filter(p=>p[4]<open).sort((m,n)=>m[3]-n[3]);
    // 満開では枝先と軸が見えないよう、まんなかにも咲かせる
    if(stage>=9)for(const [x,y,r] of HUB)fl+=FLOWER.sakura(x,y,r,c);
    for(const p of opened){const [sx,sy]=SPOTS[p[0]];st+=`<path d="M${sx} ${sy}L${p[1]} ${p[2]}" stroke="#7fb86b" stroke-width=".75" stroke-linecap="round"/>`;fl+=FLOWER.sakura(p[1],p[2],p[3],c)}
    g+=st+bd+fl;
    if(stage>=10)g+=`<ellipse cx="27" cy="27" rx="1.5" ry=".85" fill="${c}" stroke="#e7a3b6" stroke-width=".35" transform="rotate(30 27 27)"/><ellipse cx="13.6" cy="28" rx="1.4" ry=".8" fill="${c}" stroke="#e7a3b6" stroke-width=".35" transform="rotate(-25 13.6 28)"/>`;
    return g;
  }

  // 花が咲いてから：鉢はなしで花が主役。後ろから葉がちょこっと
  function topPlant(sp,stage,c){
    let g='';
    const lc=sp==='tulip'?'#86c49a':sp==='rose'?'#4fae6a':LEAFC;
    if(sp==='tulip')g+=`<path d="M16 31V22" stroke="#5bb37c" stroke-width="1.6" stroke-linecap="round" fill="none"/>`+leaf(16,31,-118,10,2.6,lc)+leaf(16,31,-62,10,2.6,lc);
    else if(sp==='cosmos')g+=LEAF.cosmos(16,18,200,12)+LEAF.cosmos(16,18,-20,12)+LEAF.cosmos(16,19,125,11)+LEAF.cosmos(16,19,55,11);
    else g+=leaf(16,18,200,12.5,3,lc)+leaf(16,18,-20,12.5,3,lc)+leaf(16,19,128,11,2.6,LEAFC2)+leaf(16,19,52,11,2.6,LEAFC2);
    const F=stage>=9?[[10.8,11.2,6.9],[21.2,11.6,6.9],[16,21.2,7.2]]:stage===8?[[11.4,12.2,7.9],[20.6,19.8,7.9]]:[[16,16,11.4]];
    F.forEach(([x,y,r])=>{g+=FLOWER[sp](x,y,r,c)});
    return g;
  }

  // 鉢の絵（stage 0〜10、花の種類 sp）
  function svg(stage,color,size,sp){
    stage=stageOf(stage);sp=FLOWER[sp]?sp:'rose';
    let g=sp==='sakura'?sakuraBranch(stage,color):stage===0?POT:stage<BLOOM?sidePlant(sp,stage,color):topPlant(sp,stage,color);
    if(stage>=10)g+=SPARKS();
    return `<svg class="plant" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true" style="overflow:visible">${g}</svg>`;
  }
  // 花だんに並べる花（鉢なし）
  function bloom(x,size){
    const sp=FLOWER[x.species]?x.species:'rose';
    const g=sp==='sakura'?`<path d="M3 26Q14 20 29 8" stroke="${WOOD}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`+FLOWER.sakura(10,21,5.4,x.color)+FLOWER.sakura(21.5,13.5,5.8,x.color)+`<circle cx="27" cy="10.5" r="1.5" ${P('#f5a3bd',.4)}/>`:topPlant(sp,7,x.color);
    return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">${g}</svg>`;
  }
  const nameOf=sp=>(KINDS[sp]||{}).name||'';
  window.KBPlant={state,svg,bloom,stageOf,stageFor,goalOf,GOAL,weekStart,nameOf,KINDS,MAX,BLOOM};
})();
