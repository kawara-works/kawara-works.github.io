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
  function pick(week){const species=ORDER[hash(week+'/kind')%ORDER.length],cs=KINDS[species].colors;return {species,color:cs[hash(week+'/color')%cs.length]}}
  const stageOf=n=>Math.max(0,Math.min(MAX,n|0));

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
    return {stage,...pick(cur),garden:all.filter(k=>k<cur).map(k=>({week:k,...pick(k)}))};
  }

  /* ---------- 絵の道具 ---------- */
  const f=v=>+(+v).toFixed(2);
  const rgb=h=>{const n=parseInt(h.slice(1),16);return [n>>16,n>>8&255,n&255]};
  const mix=(h,t,to)=>{const c=rgb(h);return 'rgb('+c.map((v,i)=>Math.round(v+(to[i]-v)*t)).join(',')+')'};
  const tint=(h,t)=>mix(h,t,[255,255,255]),shade=(h,t)=>mix(h,t,[40,20,30]);
  const light=h=>{const [r,g,b]=rgb(h);return .3*r+.59*g+.11*b>225};
  // 白い花びらは輪郭をつけて見えるように
  const P=(c,line)=>`fill="${c}"`+(line?' stroke="#d6cabf" stroke-width=".35"':'');
  const rot=(x,y,a,dx,dy)=>{const r=a*Math.PI/180;return [f(x+dx*Math.cos(r)-dy*Math.sin(r)),f(y+dx*Math.sin(r)+dy*Math.cos(r))]};
  // とがった葉：(x,y)から角度aの向きに長さL、幅W
  function leafP(x,y,a,L,W,c,vein){
    const t=rot(x,y,a,L,0),c1=rot(x,y,a,L*.45,W),c2=rot(x,y,a,L*.45,-W);
    let s=`<path d="M${f(x)} ${f(y)}Q${c1[0]} ${c1[1]} ${t[0]} ${t[1]}Q${c2[0]} ${c2[1]} ${f(x)} ${f(y)}z" fill="${c}"/>`;
    if(vein){const m=rot(x,y,a,L*.8,0);s+=`<path d="M${f(x)} ${f(y)}L${m[0]} ${m[1]}" stroke="${vein}" stroke-width=".3" fill="none"/>`}
    return s;
  }
  // 丸い葉（楕円）
  function leafE(x,y,a,L,c,w){const m=rot(x,y,a,L/2,0);return `<ellipse cx="${m[0]}" cy="${m[1]}" rx="${f(L/2)}" ry="${f(L*(w||.27))}" fill="${c}" transform="rotate(${a} ${m[0]} ${m[1]})"/>`}
  const G1='#7fd08f',G2='#5fbf78',DK='#3f8f55',DK2='#4e9e63';

  // 4つ角のキラキラ（大きめ）
  function spark(x,y,s,d){
    const k=s*.2;
    return `<path class="kira" style="animation-delay:${d}s" d="M${x} ${f(y-s)}Q${f(x+k)} ${f(y-k)} ${f(x+s)} ${y}Q${f(x+k)} ${f(y+k)} ${x} ${f(y+s)}Q${f(x-k)} ${f(y+k)} ${f(x-s)} ${y}Q${f(x-k)} ${f(y-k)} ${x} ${f(y-s)}z" fill="#ffe27a" stroke="#fff" stroke-width=".6"/>`;
  }
  const SPARKS=()=>spark(4.6,5,3.8,0)+spark(27.6,6.4,3.2,.6)+spark(27.8,25.6,3.6,1.1)+spark(4.2,24.4,3,1.6)+spark(16,2.6,2.4,.9);
  const POT=`<path d="M9.3 21.5h13.4l-1.5 7.6a1.6 1.6 0 0 1-1.6 1.3h-7.2a1.6 1.6 0 0 1-1.6-1.3z" fill="#e08a62"/>
      <rect x="8" y="19.4" width="16" height="3.2" rx="1.6" fill="#ee9f78"/>
      <ellipse cx="16" cy="20" rx="6.2" ry="1" fill="#6b4636"/>`;

  /* ---------- 上から（正面から）見た花 ---------- */
  const FLOWER={
    rose(cx,cy,r,c){
      const l=light(c),d=l?'#e3d6cb':shade(c,.28);let s='';
      for(let i=0;i<5;i++){const [x,y]=rot(cx,cy,i*72-90,r*.5,0);s+=`<circle cx="${x}" cy="${y}" r="${f(r*.52)}" ${P(c,l)}/>`}
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.62)}" ${P(tint(c,.08),l)}/>`;
      for(let i=0;i<5;i++){const [x,y]=rot(cx,cy,i*72-54,r*.28,0);s+=`<circle cx="${x}" cy="${y}" r="${f(r*.32)}" ${P(tint(c,.16),l)}/>`}
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.3)}" fill="${tint(c,.05)}"/>`;
      // うずまき
      s+=`<path d="M${f(cx)} ${f(cy-r*.05)}q${f(r*.14)} ${f(-r*.08)} ${f(r*.14)} ${f(r*.08)}q0 ${f(r*.18)} ${f(-r*.2)} ${f(r*.16)}q${f(-r*.24)} ${f(-r*.04)} ${f(-r*.2)} ${f(-r*.3)}q${f(r*.06)} ${f(-r*.3)} ${f(r*.4)} ${f(-r*.22)}" stroke="${d}" stroke-width="${f(Math.max(.35,r*.06))}" fill="none" stroke-linecap="round"/>`;
      return s;
    },
    pansy(cx,cy,r,c){
      const l=light(c),dark='#3b2547',in2=c==='#f6cd3c'||c==='#f08a3c'?shade(c,.15):tint(c,.12);let s='';
      // 後ろの2枚、横の2枚、下の1枚
      s+=`<ellipse cx="${f(cx-r*.34)}" cy="${f(cy-r*.42)}" rx="${f(r*.46)}" ry="${f(r*.5)}" ${P(shade(c,.12),l)}/>`;
      s+=`<ellipse cx="${f(cx+r*.34)}" cy="${f(cy-r*.42)}" rx="${f(r*.46)}" ry="${f(r*.5)}" ${P(shade(c,.12),l)}/>`;
      s+=`<ellipse cx="${f(cx-r*.5)}" cy="${f(cy+r*.06)}" rx="${f(r*.44)}" ry="${f(r*.38)}" ${P(in2,l)}/>`;
      s+=`<ellipse cx="${f(cx+r*.5)}" cy="${f(cy+r*.06)}" rx="${f(r*.44)}" ry="${f(r*.38)}" ${P(in2,l)}/>`;
      s+=`<ellipse cx="${cx}" cy="${f(cy+r*.42)}" rx="${f(r*.56)}" ry="${f(r*.48)}" ${P(c,l)}/>`;
      // まん中の顔（濃い模様）
      s+=`<path d="M${cx} ${f(cy-r*.02)}Q${f(cx-r*.42)} ${f(cy+r*.1)} ${f(cx-r*.3)} ${f(cy+r*.46)}Q${cx} ${f(cy+r*.6)} ${f(cx+r*.3)} ${f(cy+r*.46)}Q${f(cx+r*.42)} ${f(cy+r*.1)} ${cx} ${f(cy-r*.02)}z" fill="${dark}"/>`;
      s+=`<ellipse cx="${f(cx-r*.46)}" cy="${f(cy+r*.08)}" rx="${f(r*.18)}" ry="${f(r*.1)}" fill="${dark}"/><ellipse cx="${f(cx+r*.46)}" cy="${f(cy+r*.08)}" rx="${f(r*.18)}" ry="${f(r*.1)}" fill="${dark}"/>`;
      s+=`<circle cx="${cx}" cy="${f(cy+r*.06)}" r="${f(r*.13)}" fill="#ffd34d"/>`;
      return s;
    },
    tulip(cx,cy,r,c){
      const l=light(c),d=l?'#ece2d8':shade(c,.18),hi=tint(c,.25);let s='';
      const top=cy-r*.9,bot=cy+r*.75;
      // 横の花びら（奥）
      s+=`<path d="M${f(cx-r*.15)} ${f(bot)}Q${f(cx-r*.95)} ${f(bot-r*.1)} ${f(cx-r*.82)} ${f(top+r*.2)}Q${f(cx-r*.45)} ${f(top+r*.45)} ${f(cx-r*.1)} ${f(top+r*.55)}z" ${P(d,l)}/>`;
      s+=`<path d="M${f(cx+r*.15)} ${f(bot)}Q${f(cx+r*.95)} ${f(bot-r*.1)} ${f(cx+r*.82)} ${f(top+r*.2)}Q${f(cx+r*.45)} ${f(top+r*.45)} ${f(cx+r*.1)} ${f(top+r*.55)}z" ${P(d,l)}/>`;
      // まん中の花びら（手前）
      s+=`<path d="M${cx} ${f(bot+r*.05)}Q${f(cx-r*.78)} ${f(bot)} ${f(cx-r*.55)} ${f(top+r*.45)}Q${f(cx-r*.3)} ${f(top+r*.05)} ${cx} ${f(top)}Q${f(cx+r*.3)} ${f(top+r*.05)} ${f(cx+r*.55)} ${f(top+r*.45)}Q${f(cx+r*.78)} ${f(bot)} ${cx} ${f(bot+r*.05)}z" ${P(c,l)}/>`;
      s+=`<path d="M${f(cx-r*.22)} ${f(top+r*.5)}Q${f(cx-r*.28)} ${f(cy+r*.3)} ${f(cx-r*.06)} ${f(cy+r*.55)}" stroke="${hi}" stroke-width="${f(r*.12)}" fill="none" stroke-linecap="round"/>`;
      return s;
    },
    anemone(cx,cy,r,c){
      const l=light(c);let s='';
      for(let i=0;i<6;i++){const [x,y]=rot(cx,cy,i*60-90,r*.52,0);s+=`<ellipse cx="${x}" cy="${y}" rx="${f(r*.5)}" ry="${f(r*.4)}" ${P(i%2?c:tint(c,.08),l)} transform="rotate(${i*60-90} ${x} ${y})"/>`}
      for(let i=0;i<14;i++){const [x,y]=rot(cx,cy,i*25.7,r*.38,0);s+=`<circle cx="${x}" cy="${y}" r="${f(r*.06)}" fill="#2a2238"/>`}
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.3)}" fill="#2a2238"/><circle cx="${cx}" cy="${cy}" r="${f(r*.12)}" fill="${l?'#5a8f6a':'#4a3f66'}"/>`;
      return s;
    },
    cosmos(cx,cy,r,c){
      const l=light(c),d=l?'#e6d8cc':shade(c,.12);let s='';
      for(let i=0;i<8;i++){const a=i*45-90,b=rot(cx,cy,a,r*.15,0),p1=rot(cx,cy,a,r*.55,r*.3),p2=rot(cx,cy,a,r*.98,r*.25),n1=rot(cx,cy,a,r*.88,r*.08),n2=rot(cx,cy,a,r*.98,0),n3=rot(cx,cy,a,r*.88,-r*.08),p3=rot(cx,cy,a,r*.98,-r*.25),p4=rot(cx,cy,a,r*.55,-r*.3);
        s+=`<path d="M${b[0]} ${b[1]}Q${p1[0]} ${p1[1]} ${p2[0]} ${p2[1]}L${n1[0]} ${n1[1]}L${n2[0]} ${n2[1]}L${n3[0]} ${n3[1]}L${p3[0]} ${p3[1]}Q${p4[0]} ${p4[1]} ${b[0]} ${b[1]}z" ${P(i%2?c:d,l)}/>`}
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.24)}" fill="#f3b51f"/><circle cx="${cx}" cy="${cy}" r="${f(r*.13)}" fill="#e0901a"/>`;
      return s;
    },
    sunflower(cx,cy,r,c){
      let s='';
      for(let i=0;i<16;i++)s+=leafP(...rot(cx,cy,i*22.5+11,r*.3,0),i*22.5+11,r*.7,r*.2,'#e9a612');
      for(let i=0;i<16;i++)s+=leafP(...rot(cx,cy,i*22.5,r*.3,0),i*22.5,r*.7,r*.2,c);
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.44)}" fill="#6b3f1f"/><circle cx="${cx}" cy="${cy}" r="${f(r*.3)}" fill="#4a2a14"/>`;
      for(let i=0;i<10;i++){const [x,y]=rot(cx,cy,i*36,r*.36,0);s+=`<circle cx="${x}" cy="${y}" r="${f(r*.04)}" fill="#8a5a2c"/>`}
      return s;
    },
    sakura(cx,cy,r,c){
      let s='';const d=shade(c,.08);
      for(let i=0;i<5;i++){const a=i*72-90,b=rot(cx,cy,a,r*.1,0),p1=rot(cx,cy,a,r*.5,r*.48),t1=rot(cx,cy,a,r,r*.2),n=rot(cx,cy,a,r*.82,0),t2=rot(cx,cy,a,r,-r*.2),p2=rot(cx,cy,a,r*.5,-r*.48);
        s+=`<path d="M${b[0]} ${b[1]}Q${p1[0]} ${p1[1]} ${t1[0]} ${t1[1]}L${n[0]} ${n[1]}L${t2[0]} ${t2[1]}Q${p2[0]} ${p2[1]} ${b[0]} ${b[1]}z" fill="${c}" stroke="${d}" stroke-width="${f(Math.max(.2,r*.04))}"/>`}
      s+=`<circle cx="${cx}" cy="${cy}" r="${f(r*.24)}" fill="#e8708f"/>`;
      for(let i=0;i<5;i++){const [x,y]=rot(cx,cy,i*72-54,r*.32,0);s+=`<circle cx="${x}" cy="${y}" r="${f(r*.07)}" fill="#f2c94c"/>`}
      return s;
    }
  };

  /* ---------- 葉っぱとつぼみ（横から見た育ちかけ） ---------- */
  // どの種類も同じ場所に葉を足していく：s1 2枚、s2 3枚、s3 4枚、s4以降 5枚
  const SLOTS=[[0,0,-148],[0,-.2,-32],[18.2,0,-18],[16.6,0,-162],[14.6,0,-22]];
  const LEAF={
    rose:(x,y,a,L)=>{ // 小さな葉が3枚ずつの複葉（濃い緑）
      const t=rot(x,y,a,L,0);let s=`<path d="M${f(x)} ${f(y)}L${t[0]} ${t[1]}" stroke="${DK}" stroke-width=".35" fill="none"/>`;
      s+=leafP(...rot(x,y,a,L*.55,0),a,L*.5,L*.2,DK2,DK)+leafP(...rot(x,y,a,L*.35,0),a-50,L*.38,L*.15,DK2)+leafP(...rot(x,y,a,L*.35,0),a+50,L*.38,L*.15,DK2);
      return s;},
    pansy:(x,y,a,L)=>leafE(x,y,a,L*.95,'#5fae6a',.34),
    tulip:(x,y,a,L)=>leafP(x,y,a,L*1.25,L*.24,'#7fae8c'),
    anemone:(x,y,a,L)=>leafP(...rot(x,y,a,L*.2,0),a,L*.7,L*.12,G2)+leafP(...rot(x,y,a,L*.25,0),a-35,L*.6,L*.11,G1)+leafP(...rot(x,y,a,L*.25,0),a+35,L*.6,L*.11,G1)+`<path d="M${f(x)} ${f(y)}L${rot(x,y,a,L*.3,0).join(' ')}" stroke="${G2}" stroke-width=".35" fill="none"/>`,
    cosmos:(x,y,a,L)=>{ // 糸のように細い葉
      const t=rot(x,y,a,L,0);let s=`<path d="M${f(x)} ${f(y)}L${t[0]} ${t[1]}" stroke="#5fae6a" stroke-width=".45" fill="none" stroke-linecap="round"/>`;
      for(const k of [.35,.6,.85]){const b=rot(x,y,a,L*k,0);s+=`<path d="M${b[0]} ${b[1]}L${rot(b[0],b[1],a-50,L*.3,0).join(' ')}M${b[0]} ${b[1]}L${rot(b[0],b[1],a+50,L*.3,0).join(' ')}" stroke="#5fae6a" stroke-width=".4" fill="none" stroke-linecap="round"/>`}
      return s;},
    sunflower:(x,y,a,L)=>leafP(x,y,a,L*1.2,L*.42,'#5aa85e','#3e8a48')
  };
  // つぼみ（s5：緑、s6：色づく）
  function bud(sp,stage,c,top){
    const col=stage===6?c:'#9bd8a4',l=stage===6&&light(c),y=top-2.2,S=G2;
    if(sp==='rose')return `<path d="M16 ${f(y-3)}Q18.4 ${f(y)} 16 ${f(y+2.4)}Q13.6 ${f(y)} 16 ${f(y-3)}z" ${P(col,l)}/><path d="M16 ${f(y+2.6)}Q13.2 ${f(y+1.6)} 13.8 ${f(y-1.4)}Q14.6 ${f(y+1)} 16 ${f(y+1.4)}Q17.4 ${f(y+1)} 18.2 ${f(y-1.4)}Q18.8 ${f(y+1.6)} 16 ${f(y+2.6)}z" fill="${DK2}"/>`;
    if(sp==='tulip')return `<path d="M16 ${f(y+2.4)}Q13.2 ${f(y+2)} 13.6 ${f(y-1)}Q14.2 ${f(y-3.6)} 16 ${f(y-3.8)}Q17.8 ${f(y-3.6)} 18.4 ${f(y-1)}Q18.8 ${f(y+2)} 16 ${f(y+2.4)}z" ${P(col,l)}/>`;
    if(sp==='pansy')return `<path d="M16 ${f(top+.4)}Q17.6 ${f(top-1.8)} 18.4 ${f(top-.6)}" stroke="${S}" stroke-width=".7" fill="none"/><ellipse cx="18.6" cy="${f(top+.4)}" rx="1.4" ry="1.9" ${P(col,l)} transform="rotate(20 18.6 ${f(top+.4)})"/><path d="M17.6 ${f(top-.8)}l2.2 .4-.6 1z" fill="${S}"/>`;
    if(sp==='sunflower')return `<circle cx="16" cy="${f(y)}" r="2.6" fill="${stage===6?'#f7c21b':'#9bd8a4'}"/>${[0,60,120,180,240,300].map(a=>leafP(...rot(16,y,a,1.2,0),a,2.2,.7,S)).join('')}<circle cx="16" cy="${f(y)}" r="1.5" fill="${stage===6?'#6b3f1f':'#7fc58b'}"/>`;
    if(sp==='cosmos')return `<circle cx="16" cy="${f(y+.6)}" r="1.7" ${P(col,l)}/>${[200,250,290,340].map(a=>leafP(16,y+1.4,a,1.6,.4,S)).join('')}`;
    return `<circle cx="16" cy="${f(y+.4)}" r="2.1" ${P(col,l)}/><path d="M13.9 ${f(y+1.2)}Q16 ${f(y+3.4)} 18.1 ${f(y+1.2)}Q16 ${f(y+2.2)} 13.9 ${f(y+1.2)}z" fill="${S}"/>`; // アネモネ
  }
  function sidePlant(sp,stage,c){
    const low=sp==='pansy'; // パンジーは背が低い
    const top=(low?[0,17,16.2,15.4,14.6,13.4,13.4]:[0,16.8,14.6,13,11.6,10.2,10.2])[stage];
    const tl=[0,2.8,3.4,3.8,4,4,4][stage];
    let g='';
    const stemW=sp==='sunflower'?1.9:sp==='cosmos'?1:1.5;
    if(stage===1)g+=`<path d="M16 20.3V${top}" stroke="#5bb37c" stroke-width="1.3" stroke-linecap="round" fill="none"/>`+leafE(16,top,-148,tl,G1)+leafE(16,top-.2,-32,tl,G2);
    else{
      g+=`<path d="M16 20.3V${top}" stroke="${sp==='rose'?DK2:'#5bb37c'}" stroke-width="${stemW}" stroke-linecap="round" fill="none"/>`;
      if(sp==='rose')g+=[17.5,14.8,12.4].filter(y=>y>top).map(y=>`<path d="M16.6 ${y}l1 -.5-.9 1.1z" fill="${DK}"/>`).join(''); // とげ
      const n=Math.min(5,stage+1),ty=stage>=5?top+3:top;
      for(let i=0;i<n;i++){
        let [yy,dy,a]=SLOTS[i];
        let y=yy||ty+dy;
        if(sp==='tulip'){y=20.2;a=[-112,-68,-124,-56,-96][i]}
        if(low){y=19.6-(i>1?.6:0);a=[-160,-20,-130,-50,-95][i]}
        g+=LEAF[sp](16,y,a,sp==='tulip'?[5,5,6.5,6.5,7.5][i]:tl+(low?.6:0));
      }
      if(stage>=5)g+=bud(sp,stage,c,top);
    }
    return g+POT;
  }

  /* ---------- サクラは鉢植えの木：枝に蕾が増えていく ---------- */
  const SPOTS=[[22.4,10.4],[9.6,9.4],[17.4,6.4],[24.8,12.4],[7.2,11.4],[19.6,12],[12.4,11.2],[16.6,8.8],[13.8,7.4],[20.6,7.8],[11,7.2],[23.4,8.6],[8.6,13.2],[26,10.2]];
  function sakuraTree(stage,c){
    const wood='#8a5a3c';let g='';
    if(stage===1)return `<path d="M16 20.3V16.4" stroke="${wood}" stroke-width="1.2" stroke-linecap="round" fill="none"/>`+leafP(16,16.6,-150,3,1,G2)+leafP(16,16.4,-30,3,1,G1)+POT;
    g+=`<path d="M16 20.3Q15.4 17 16 ${stage>=3?12:14}" stroke="${wood}" stroke-width="${stage>=4?2:1.6}" stroke-linecap="round" fill="none"/>`;
    g+=`<path d="M16 15.4Q19 13.6 22.4 10.4" stroke="${wood}" stroke-width="1.1" stroke-linecap="round" fill="none"/>`;
    if(stage>=3)g+=`<path d="M16 13.8Q12.6 12.4 9.6 9.4M16 12.2Q16.6 9 17.4 6.4" stroke="${wood}" stroke-width="1" stroke-linecap="round" fill="none"/>`;
    if(stage>=4)g+=`<path d="M20.6 12Q23 12 24.8 12.4M11.2 11.2Q9 11 7.2 11.4M17 9.2Q19 8.6 20.6 7.8M15.2 9.6Q14 8.6 13.8 7.4" stroke="${wood}" stroke-width=".7" stroke-linecap="round" fill="none"/>`;
    if(stage===2)g+=leafP(22.4,10.4,-60,2.6,.9,G2)+leafP(16,14,-110,2.4,.8,G1);
    if(stage===3)g+=leafP(22.4,10.4,-60,2.6,.9,G2)+leafP(9.6,9.4,-120,2.6,.9,G1)+leafP(17.4,6.4,-80,2.4,.8,G2);
    const flowers=[0,0,0,0,0,0,0,3,7,12,14][stage],buds=[0,0,0,0,0,3,6,4,3,2,0][stage];
    for(let i=0;i<buds;i++){const [x,y]=SPOTS[flowers+i];g+=`<ellipse cx="${x}" cy="${y}" rx=".9" ry="1.2" fill="${stage===5?'#b78a5a':'#f19ab4'}"/>`}
    for(let i=0;i<flowers;i++){const [x,y]=SPOTS[i];g+=FLOWER.sakura(x,y,stage>=9?2.6:2.4,c)}
    if(stage===10)g+=`<ellipse cx="6" cy="18" rx=".9" ry=".55" fill="${c}" transform="rotate(30 6 18)"/><ellipse cx="25.6" cy="17" rx=".9" ry=".55" fill="${c}" transform="rotate(-20 25.6 17)"/>`;
    return g+POT;
  }

  // 花が咲いてから：鉢はなしで花が主役。後ろから葉が少しのぞく
  function topPlant(sp,stage,c){
    let g='';
    const L=sp==='tulip'?[[16,30,-110,9],[16,30,-70,9],[16,30,-130,8],[16,30,-50,8]]:[[16,17,200,12],[16,17,-20,12],[16,18,130,11],[16,18,50,11]];
    if(sp==='tulip')g+=`<path d="M16 31V24" stroke="#5bb37c" stroke-width="1.4" fill="none"/>`;
    L.forEach(([x,y,a,l])=>{g+=sp==='tulip'?leafP(x,y,a,l*1.2,2.2,'#7fae8c'):sp==='cosmos'?LEAF.cosmos(x,y,a,l*.9):sp==='rose'?leafP(x,y,a,l,l*.22,DK2,DK):sp==='sunflower'?leafP(x,y,a,l*1.05,l*.34,'#5aa85e','#3e8a48'):leafP(x,y,a,l,l*.24,sp==='pansy'?'#5fae6a':G2)});
    const F=stage>=9?[[10.8,11.2,6.9],[21.2,11.6,6.9],[16,21.2,7.2]]:stage===8?[[11.4,12.2,7.9],[20.6,19.8,7.9]]:[[16,16,11.6]];
    F.forEach(([x,y,r])=>{g+=FLOWER[sp](x,y,r,c)});
    return g;
  }

  // 鉢の絵（stage 0〜10、花の種類 sp）
  function svg(stage,color,size,sp){
    stage=stageOf(stage);sp=FLOWER[sp]?sp:'rose';
    let g=stage===0?POT:sp==='sakura'?sakuraTree(stage,color):stage<BLOOM?sidePlant(sp,stage,color):topPlant(sp,stage,color);
    if(stage>=10)g+=SPARKS();
    return `<svg class="plant" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">${g}</svg>`;
  }
  // 花だんに並べる花（鉢なし）
  function bloom(x,size){
    const sp=FLOWER[x.species]?x.species:'rose';
    const g=sp==='sakura'?`<path d="M3 26Q14 20 29 8" stroke="#8a5a3c" stroke-width="1.6" fill="none" stroke-linecap="round"/>`+FLOWER.sakura(10,21,5,x.color)+FLOWER.sakura(21.5,13.5,5.4,x.color)+`<ellipse cx="27" cy="10.5" rx="1.4" ry="1.8" fill="#f19ab4"/>`:topPlant(sp,7,x.color);
    return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">${g}</svg>`;
  }
  const nameOf=sp=>(KINDS[sp]||{}).name||'';
  window.KBPlant={state,svg,bloom,stageOf,weekStart,nameOf,KINDS,MAX,BLOOM};
})();
