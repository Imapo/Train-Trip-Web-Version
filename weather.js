/* ═══════════════════════════════════════════════════════════════════════════
   ПОГОДА ОКНА ПОЕЗДА — единственный файл, который нужно править,
   чтобы добавить новый тип осадков или новый погодный сценарий.

   Как добавить осадки:
   1) напишите draw(g, e, k, st) — k это интенсивность 0..1,
      e = {W,H,S,T,X,spd,QK,FOG,NT,wind,glowC} — контекст кадра;
   2) добавьте объект в types[]: {id, label, def, phase, draw, sky}.
      phase:'scene' — рисуется до ночного затемнения (обычные осадки),
      phase:'emissive' — после (светящиеся: споры, угли, вспышки).
      sky:{c,d,t,g,w} — вклад в небо: облачность, темнота, башни грозы,
      серость, тёплый оттенок. Небо перестроится само, плавно.
   Слайдер в панели появится сам, HTML трогать не нужно.
   ═══════════════════════════════════════════════════════════════════════════ */
(function(){
"use strict";
const TAU=Math.PI*2;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const hs=n=>{n=Math.sin(n*127.1)*43758.5453;return n-Math.floor(n)};
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};

const FLAKE=(()=>{const n=48,c=mk(n,n),x=c.getContext('2d'),g=x.createRadialGradient(n/2,n/2,0,n/2,n/2,n/2);
  g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.35,'rgba(255,255,255,.85)');
  g.addColorStop(.7,'rgba(255,255,255,.25)');g.addColorStop(1,'rgba(255,255,255,0)');
  x.fillStyle=g;x.fillRect(0,0,n,n);return c})();
const PELLET=(()=>{const n=32,c=mk(n,n),x=c.getContext('2d'),g=x.createRadialGradient(n*.42,n*.38,0,n/2,n/2,n/2);
  g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.42,'rgba(232,244,255,.92)');
  g.addColorStop(.72,'rgba(190,214,238,.35)');g.addColorStop(1,'rgba(180,205,235,0)');
  x.fillStyle=g;x.fillRect(0,0,n,n);return c})();
const SPORE=new Map();
function sporeSprite(col){
  const q=[(col[0]|0)&240,(col[1]|0)&240,(col[2]|0)&240];
  const key=q[0]+'_'+q[1]+'_'+q[2];
  let s=SPORE.get(key);if(s)return s;
  const n=48,c=mk(n,n),x=c.getContext('2d'),g=x.createRadialGradient(n/2,n/2,0,n/2,n/2,n/2);
  g.addColorStop(0,`rgba(${q[0]},${q[1]},${q[2]},.80)`);
  g.addColorStop(.26,`rgba(${q[0]},${q[1]},${q[2]},.40)`);
  g.addColorStop(.60,`rgba(${q[0]},${q[1]},${q[2]},.11)`);
  g.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=g;x.fillRect(0,0,n,n);
  if(SPORE.size>28)SPORE.clear();
  SPORE.set(key,c);return c;
}
const LAY=[[1.1,.55,1.2],[2,.8,2.4],[3.6,1,4.2]];
const SPORE_LAY=[[1.1,.5,1.5],[2,.75,2.8],[3.6,1,4.6]];

/* ── ДОЖДЬ ── */
function drawRain(g,e,k){
  const MM=e.W*1.4,vyW=118,vxW=e.spd*3.5+e.wind*95;
  for(let L=0;L<LAY.length;L++){
    const l=LAY[L],p=l[0],n=Math.ceil(120*k*l[1]*e.QK);
    const vx=vxW*p,vy=vyW*p,sp=Math.hypot(vx,vy)||1,ux=vx/sp,uy=vy/sp;
    g.strokeStyle=`rgba(200,214,232,${((.20+L*.06)*k*(1-e.NT*.28)*(1-e.FOG*.30)).toFixed(3)})`;
    g.lineWidth=.6+L*.35;g.beginPath();
    for(let i=0;i<n;i++){
      const jit=hs(i*5.3+L*29.1),gu=(hs(i*11.7+L*3.3)-.5)*.14,ca=Math.cos(gu),sa=Math.sin(gu);
      const dx=ux*ca-uy*sa,dy=uy*ca+ux*sa,len=Math.min(sp*(.022+.02*jit),150*e.S);
      const x=((hs(i*3+L*101)*MM-e.X*p)%MM+MM)%MM-e.W*.2;
      const y=(hs(i*7+L*57)*e.H+e.T*vy)%e.H;
      g.moveTo(x,y);g.lineTo(x+dx*len,y-dy*len);
    }
    g.stroke();
  }
}
/* ── МОРОСЬ ── */
function drawDrizzle(g,e,k){
  const MM=e.W*1.3;
  for(let L=0;L<2;L++){
    const p=[1.4,2.4][L],n=Math.ceil(150*k*(.6+L*.4)*e.QK);
    g.fillStyle=`rgba(206,222,238,${((.12+L*.05)*k*(1-e.NT*.3)*(1-e.FOG*.25)).toFixed(3)})`;
    for(let i=0;i<n;i++){
      const x=((hs(i*4.1+L*77)*MM-e.X*p*.6+e.wind*24*p+Math.sin(e.T*.5+i)*6*p)%MM+MM)%MM-e.W*.15;
      const y=(hs(i*8.3+L*41)*e.H+e.T*(34+L*16)*e.S)%e.H;
      const s=(.7+hs(i*2.7)*.9)*e.S;
      g.fillRect(x,y,s,s*(2.2+L));
    }
  }
}
/* ── СНЕГ ── */
function drawSnow(g,e,k){
  const MM=e.W*1.4;
  for(let L=0;L<LAY.length;L++){
    const l=LAY[L],p=l[0],n=Math.ceil(100*k*l[1]*e.QK),sz=l[2]*e.S;
    const bl=Math.min(e.spd*3.5*p*.010,60*e.S);
    g.globalAlpha=(.95-L*.16)*k;
    for(let i=0;i<n;i++){
      const x=(((hs(i*3+L*101)*MM-e.X*p+e.wind*55*p+Math.sin(e.T*.8+i)*10*p)%MM)+MM)%MM-e.W*.2;
      const y=(hs(i*7+L*57)*e.H+e.T*55*p*e.S)%e.H,d=sz*(.9+1.3*hs(i));
      g.drawImage(FLAKE,x-d/2,y-d/2,d+bl,d);
    }
  }
  g.globalAlpha=1;
}
/* ── ГРАД ── */
function drawHail(g,e,k){
  const MM=e.W*1.4;
  for(let L=0;L<2;L++){
    const p=[2.2,3.6][L],n=Math.ceil(64*k*(.6+L*.4)*e.QK),sz=(1.7+L*1.5)*e.S;
    const bl=Math.min(e.spd*3.5*p*.012,70*e.S);
    g.globalAlpha=(.88-L*.16)*k*(1-e.FOG*.25);
    for(let i=0;i<n;i++){
      const x=((hs(i*3.9+L*53)*MM-e.X*p+e.wind*70*p)%MM+MM)%MM-e.W*.2;
      const y=(hs(i*6.7+L*29)*e.H+e.T*(215+L*95)*e.S)%e.H;
      const d=sz*(.8+1.1*hs(i*1.3));
      g.drawImage(PELLET,x-d/2,y-d/2,d+bl*.45,d+bl);
    }
  }
  g.globalAlpha=1;
}
/* ── ГРОЗА ── */
function drawStorm(g,e,k){
  drawRain(g,e,Math.min(1,k*.85));
  g.fillStyle=`rgba(26,32,46,${(k*.15).toFixed(3)})`;g.fillRect(0,0,e.W,e.H);
  const MM=e.W*1.5,n=Math.ceil(28*k*e.QK);
  g.strokeStyle=`rgba(182,200,222,${(k*.11).toFixed(3)})`;g.lineWidth=1.4*e.S;g.beginPath();
  for(let i=0;i<n;i++){
    const y=(hs(i*5.1)*e.H+e.T*46*e.S)%e.H;
    const x=((hs(i*2.3)*MM-e.X*4.2)%MM+MM)%MM-e.W*.25;
    const len=(70+hs(i*7.7)*170)*e.S;
    g.moveTo(x,y);g.lineTo(x+len,y+len*(.10+e.wind*.14));
  }
  g.stroke();
}
/* ── ПЫЛЬ ── */
function drawDust(g,e,k){
  const MM=e.W*1.6;
  g.fillStyle=`rgba(196,164,112,${(k*.11*(1-e.NT*.4)).toFixed(3)})`;g.fillRect(0,0,e.W,e.H);
  for(let L=0;L<3;L++){
    const p=[1.6,2.8,4.4][L],n=Math.ceil(70*k*(.5+L*.3)*e.QK);
    g.strokeStyle=`rgba(${212-L*14},${180-L*12},${128-L*10},${((.10+L*.05)*k*(1-e.NT*.35)).toFixed(3)})`;
    g.lineWidth=(.8+L*.9)*e.S;g.beginPath();
    for(let i=0;i<n;i++){
      const y=(hs(i*7.3+L*37)*e.H+Math.sin(e.T*.6+i)*11*e.S)%e.H;
      const x=((hs(i*3.1+L*91)*MM-e.X*p*1.6)%MM+MM)%MM-e.W*.3;
      const len=(50+hs(i*5.9)*190)*e.S*(1+L*.4);
      g.moveTo(x,y);g.lineTo(x+len,y+len*(.04+e.wind*.10));
    }
    g.stroke();
  }
}
/* ── ПЕПЕЛ ── */
function drawAsh(g,e,k){
  const MM=e.W*1.4,n=Math.ceil((e.QK>=.8?150:66)*k);
  for(let i=0;i<n;i++){
    const x=((hs(i*2.9)*MM-e.X*.7+e.wind*40+Math.sin(e.T*.5+i)*20*e.S)%MM+MM)%MM-e.W*.2;
    const y=(hs(i*6.1)*e.H+e.T*(24+hs(i)*22)*e.S)%e.H,s=(.8+hs(i*3.3)*1.9)*e.S;
    g.fillStyle=`rgba(${182+hs(i)*44|0},${174+hs(i)*38|0},${168+hs(i)*34|0},${((.16+.3*hs(i*1.7))*k).toFixed(3)})`;
    g.fillRect(x,y,s,s*1.4);
  }
}
/* ── ПАР ── */
function drawSteam(g,e,k){
  const n=Math.ceil((e.QK>=.8?26:12)*k),M=e.W*1.2;
  for(let i=0;i<n;i++){
    const life=((e.T*(.10+hs(i)*.09)+hs(i*3.1))%1);
    const x=((hs(i*5.7)*M-e.X*.5)%M+M)%M-e.W*.1+Math.sin(e.T*.4+i)*22*e.S*life+e.wind*30*life;
    const y=e.H*.74-life*e.H*.44,d=(26+life*130)*e.S*(.6+hs(i*2.3)*.8);
    g.globalAlpha=(1-life)*.30*k*(1-e.NT*.3);
    g.drawImage(FLAKE,x-d/2,y-d/2,d,d);
  }
  g.globalAlpha=1;
}
/* ── СПОРЫ ── */
function drawSpores(g,e,k){
  const spr=sporeSprite(e.glowC||[186,150,255]),MM=e.W*1.4;
  g.save();g.globalCompositeOperation='screen';
  for(let L=0;L<SPORE_LAY.length;L++){
    const l=SPORE_LAY[L],p=l[0],sz=l[2]*e.S;
    const n=Math.ceil(34*k*l[1]*e.QK),bl=Math.min(e.spd*3.5*p*.010,60*e.S);
    const base=(.24-L*.05)*k*(1-e.FOG*.35);
    if(n<1||base<=.004)continue;
    for(let i=0;i<n;i++){
      const x=(((hs(i*3.3+L*137)*MM-e.X*p+e.wind*45*p+Math.sin(e.T*.55+i*1.3)*14*p)%MM)+MM)%MM-e.W*.2;
      const y=(hs(i*7.7+L*61)*e.H+e.T*(30+hs(i*2.9)*12)*p*e.S)%e.H;
      const d=sz*(.85+1.25*hs(i*1.7));
      const fl=.62+.38*Math.sin(e.T*.7+i*2.1+L*1.7);
      g.globalAlpha=clamp(base*fl,0,1);
      g.drawImage(spr,x-(d+bl)/2,y-d/2,d+bl,d);
    }
  }
  g.globalAlpha=1;g.restore();
}
/* ── УГЛИ ── */
function drawEmbers(g,e,k){
  const n=Math.ceil((e.QK>=.8?46:22)*k),M=e.W*1.2;
  g.save();g.globalCompositeOperation='screen';
  for(let i=0;i<n;i++){
    const x=((hs(i*4.9)*M-e.X*.85+e.wind*36+Math.sin(e.T*.6+i*2)*14*e.S)%M+M)%M-e.W*.1;
    const y=e.H*.96-((hs(i*8.3)*e.H*.5+e.T*(22+hs(i)*30)*e.S)%(e.H*.5));
    const r=(.9+hs(i*1.9)*1.7)*e.S*3.4,a=(.14+.34*Math.abs(Math.sin(e.T*1.6+i*2.3)))*k;
    const g2=g.createRadialGradient(x,y,0,x,y,r);
    g2.addColorStop(0,`rgba(255,${140+hs(i)*70|0},60,${a.toFixed(3)})`);g2.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=g2;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();
  }
  g.restore();
}

/* ═══ РЕЕСТР ТИПОВ ═══
   sky: c — облачность, d — темнота туч, t — грозовые башни,
        g — серость (снег), w — тёплый оттенок (пыль/пепел)          */
const types=[
 {id:'rain',   label:'Дождь',  def:55,phase:'scene',    draw:drawRain,    sky:{c:.66,d:.44,t:.14,g:.20,w:0}},
 {id:'drizzle',label:'Морось', def:0, phase:'scene',    draw:drawDrizzle, sky:{c:.54,d:.24,t:0,  g:.34,w:0}},
 {id:'snow',   label:'Снег',   def:0, phase:'scene',    draw:drawSnow,    sky:{c:.84,d:.32,t:0,  g:1,  w:0}},
 {id:'hail',   label:'Град',   def:0, phase:'scene',    draw:drawHail,    sky:{c:.86,d:.64,t:.52,g:.24,w:0}},
 {id:'storm',  label:'Гроза',  def:0, phase:'scene',    draw:drawStorm,   sky:{c:1,  d:.94,t:1,  g:.10,w:0}},
 {id:'dust',   label:'Пыль',   def:0, phase:'scene',    draw:drawDust,    sky:{c:.40,d:.24,t:0,  g:0,  w:1}},
 {id:'ash',    label:'Пепел',  def:0, phase:'scene',    draw:drawAsh,     sky:{c:.76,d:.60,t:.16,g:.42,w:.22}},
 {id:'steam',  label:'Пар',    def:0, phase:'scene',    draw:drawSteam,   sky:{c:.30,d:.06,t:0,  g:.30,w:0}},
 {id:'spores', label:'Споры',  def:0, phase:'emissive', draw:drawSpores,  sky:{c:.16,d:.06,t:0,  g:0,  w:0}},
 {id:'embers', label:'Угли',   def:0, phase:'emissive', draw:drawEmbers,  sky:{c:.34,d:.30,t:0,  g:.10,w:.34}}
];
const bioMap={rain:'rain',snow:'snow',ash:'ash',steam:'steam',spore:'spores',ember:'embers'};

/* ═══ ПОГОДНЫЕ СЦЕНАРИИ ═══ */
const presets=[
 {id:'clear',   label:'Ясно',        k:{},                                  w:e=>1.4},
 {id:'drizzle', label:'Морось',      k:{drizzle:72,rain:14},                w:e=>1.1},
 {id:'rain',    label:'Дождь',       k:{rain:64,drizzle:22},                w:e=>1.2},
 {id:'downpour',label:'Ливень',      k:{rain:100,drizzle:38},               w:e=>.8},
 {id:'storm',   label:'Гроза',       k:{rain:82,storm:82,drizzle:26},       w:e=>.7},
 {id:'snow',    label:'Снег',        k:{snow:72},                           w:e=>.15+(e.bio.snow||0)*3},
 {id:'blizzard',label:'Метель',      k:{snow:100,dust:24},                  w:e=>.05+(e.bio.snow||0)*2.2},
 {id:'hail',    label:'Град',        k:{hail:82,rain:46},                   w:e=>.35},
 {id:'dust',    label:'Пыльная буря',k:{dust:88},                           w:e=>.2+(e.dry||0)*2.4},
 {id:'ashfall', label:'Пеплопад',    k:{ash:82,embers:38},                  w:e=>.05+(e.bio.ash||0)*4},
 {id:'steam',   label:'Пар',         k:{steam:88},                          w:e=>.05+(e.bio.steam||0)*4},
 {id:'spores',  label:'Спороцвет',   k:{spores:82},                         w:e=>.05+(e.bio.spores||0)*4}
];

function create(){
  const k={},tg={};
  types.forEach(t=>{k[t.id]=t.def/100;tg[t.id]=t.def/100});
  return {k,tg,auto:0,wind:.2,flash:0,bolt:null,boltT:3,thunder:false,timer:12,t:0,name:'Ясно'};
}
function pick(e){
  let tot=0;const w=presets.map(p=>{const v=Math.max(.02,p.w?p.w(e):1);tot+=v;return v});
  let r=Math.random()*tot;
  for(let i=0;i<presets.length;i++){r-=w[i];if(r<=0)return presets[i]}
  return presets[0];
}
function step(st,dt,e){
  st.t+=dt;
  if(st.auto){
    st.timer-=dt;
    if(st.timer<=0){
      st.timer=18+Math.random()*30;
      const p=pick(e);st.name=p.label;
      types.forEach(t=>st.tg[t.id]=(p.k[t.id]||0)/100);
    }
  }
  const rate=st.auto?.32:2.6;
  for(let i=0;i<types.length;i++){
    const id=types[i].id;
    st.k[id]+=(st.tg[id]-st.k[id])*(1-Math.exp(-dt*rate));
    if(st.k[id]<1e-4)st.k[id]=0;
  }
  const gust=Math.sin(st.t*.61)*.12+Math.sin(st.t*1.73)*.06;
  const wt=(e.wind||0)+gust*(.35+st.k.storm*1.2+st.k.dust*.8);
  st.wind+=(wt-st.wind)*(1-Math.exp(-dt*1.7));
  st.flash*=Math.exp(-dt*5.2);
  st.thunder=false;
  const sk=st.k.storm;
  if(sk>.06){
    st.boltT-=dt*(.35+sk*1.5);
    if(st.boltT<=0){
      st.boltT=2.4+Math.random()*7;
      st.flash=.55+Math.random()*.45;
      st.bolt={x:.12+Math.random()*.76,seed:Math.random()*997};
      st.thunder=true;
    }
  }else st.boltT=Math.min(st.boltT,3);
}
function eff(st,e,id){return clamp(st.k[id]+(e.bio[id]||0),0,1)}
function render(g,st,e,phase){
  for(let i=0;i<types.length;i++){
    const t=types[i];if(t.phase!==phase)continue;
    const k=eff(st,e,t.id);
    if(k<.02)continue;
    t.draw(g,e,k,st);
  }
  if(phase==='emissive'&&st.flash>.012)lightning(g,e,st);
}
function lightning(g,e,st){
  const f=st.flash;
  g.save();g.globalCompositeOperation='screen';
  g.fillStyle=`rgba(188,214,255,${(f*.28).toFixed(3)})`;g.fillRect(0,0,e.W,e.H);
  if(st.bolt&&f>.22){
    const bx=e.W*st.bolt.x,top=e.H*.03,bot=e.H*.46;
    const path=(w,al)=>{
      g.lineWidth=w;g.strokeStyle=`rgba(228,240,255,${al.toFixed(3)})`;
      g.beginPath();g.moveTo(bx,top);
      for(let i=1;i<=8;i++){
        const t=i/8;
        g.lineTo(bx+(hs(st.bolt.seed+i*3.1)-.5)*e.W*.11*(1-t*.35),top+(bot-top)*t);
      }
      g.stroke();
    };
    g.lineCap='round';g.lineJoin='round';
    path(6.5*e.S,f*.20);path(2.1*e.S,f*.85);
    g.lineWidth=1.2*e.S;g.strokeStyle=`rgba(210,230,255,${(f*.5).toFixed(3)})`;
    const by=top+(bot-top)*.45,bxx=bx+(hs(st.bolt.seed+4*3.1)-.5)*e.W*.11*.8;
    g.beginPath();g.moveTo(bxx,by);
    g.lineTo(bxx+e.W*.05,by+e.H*.09);g.lineTo(bxx+e.W*.02,by+e.H*.17);g.stroke();
  }
  g.restore();
}
/* цель для неба: объединение облачности и максимумы по характеру */
function skyTarget(st,e){
  let cov=.10,dark=0,tower=0,gray=0,warm=0;
  for(let i=0;i<types.length;i++){
    const t=types[i],s=t.sky;if(!s)continue;
    const k=eff(st,e,t.id);if(k<.01)continue;
    cov=1-(1-cov)*(1-clamp(s.c*k,0,1));
    if(s.d*k>dark)dark=s.d*k;
    if(s.t*k>tower)tower=s.t*k;
    if(s.g*k>gray)gray=s.g*k;
    if(s.w*k>warm)warm=s.w*k;
  }
  return {cover:clamp(cov,0,1),dark:clamp(dark,0,1),tower:clamp(tower,0,1),
          gray:clamp(gray,0,1),warm:clamp(warm,0,1)};
}
function wetness(st,e){
  return clamp(eff(st,e,'rain')*.95+eff(st,e,'drizzle')*.55+eff(st,e,'storm')*.5
    +eff(st,e,'hail')*.7+eff(st,e,'snow')*.28+eff(st,e,'spores')*.12,0,1);
}
function label(st,e){
  let best=null,bv=.07;
  for(let i=0;i<types.length;i++){const v=eff(st,e,types[i].id);if(v>bv){bv=v;best=types[i]}}
  return best?best.label:'Ясно';
}
window.TrainWeather={version:2,types,presets,bioMap,create,step,render,wetness,label,skyTarget};
})();