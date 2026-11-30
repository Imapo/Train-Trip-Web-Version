/* ═══════════════════════════════════════════════════════════════════════════
   БИОМЫ ОКНА ПОЕЗДА — единственный файл, который нужно править,
   чтобы добавить новый биом, новое растение или новый тип рельефа.

   Как добавить биом:
   1) (необязательно) нарисуйте растение: функция draw(ctx, variantIndex)
      в серых тонах — движок сам тонирует его цветом flora биома и затемняет ночью;
   2) добавьте объект в plants[] с уникальным id;
   3) добавьте объект в biomes[]: plant:'id', bush:['id',...], relief:'имя профиля'.
   Основной HTML трогать не нужно.

   Профили рельефа (relief) задают характер поверхности: дюны, гряды, террасы,
   кратеры, карст, плато, зыбь, впадины. reliefAmp — сила, bandPow/bandJitter —
   как распределяются слои земли по глубине.

   Свечение растения описывается полем glow:
     core.anchors(vi) → [{x,y,r}] в координатах спрайта (свет изнутри),
     halo {x,y,r,a}   → мягкий ореол в долях спрайта.
   ═══════════════════════════════════════════════════════════════════════════ */
(function(){
"use strict";
const TAU=Math.PI*2;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const sstep=t=>t*t*(3-2*t);

/* ── быстрый value-noise без Math.sin (таблица + smoothstep) ── */
const PERM=new Float32Array(1024);
{let s=1234567;for(let i=0;i<1024;i++){s=(s*1664525+1013904223)>>>0;PERM[i]=s/4294967296}}
const nz=x=>{const i=Math.floor(x),f=x-i,u=f*f*(3-2*f);
  const a=PERM[i&1023],b=PERM[(i+1)&1023];return a+(b-a)*u};
const fbm=x=>nz(x)*.55+nz(x*2.13+37)*.28+nz(x*4.31+91)*.17;
const ridge=x=>1-Math.abs(nz(x)*2-1);

/* ── ПРОФИЛИ РЕЛЬЕФА. h(u) → 0..1, base — средний уровень ── */
const duneShape=u=>{
  const i=Math.floor(u),f=u-i;
  const s=f<.7?f/.7:1-(f-.7)/.3;
  return sstep(clamp(s,0,1))*(.62+.38*nz(i*3.77+5))*(.7+.3*nz(u*.21));
};
const terraceShape=(h,n)=>{const q=Math.round(h*n)/n;return q*.78+h*.22};
const plateauShape=u=>{const h=fbm(u);return sstep(clamp((h-.44)*4.2,0,1))*.84+h*.16};
const karstShape=u=>{const h=fbm(u);return Math.pow(Math.max(0,(h-.5)/.5),.55)};
const craterShape=u=>{
  const i=Math.floor(u),f=u-i,d=Math.abs(f-.5)*2;
  const rim=Math.exp(-Math.pow((d-.8)*4.6,2));
  const bowl=Math.exp(-Math.pow(d*1.7,2));
  return clamp(.46+rim*.44-bowl*.34+nz(i*7.31)*.14,0,1);
};
const relief={
  flat:    {base:.48,h:u=>fbm(u*.0007)*.34+.32},
  swell:   {base:.46,h:u=>nz(u*.00040)*.66+nz(u*.00105+13)*.34},
  rolling: {base:.42,h:u=>Math.pow(fbm(u*.00125),1.22)},
  hills:   {base:.40,h:u=>Math.pow(fbm(u*.00165),1.08)},
  dunes:   {base:.40,h:u=>duneShape(u*.00115)},
  ridges:  {base:.36,h:u=>ridge(u*.00125)*.68+fbm(u*.0041)*.32},
  mountain:{base:.32,h:u=>Math.pow(ridge(u*.00092),1.35)*.78+fbm(u*.0036)*.22},
  terrace: {base:.42,h:u=>terraceShape(fbm(u*.00115),5)},
  plateau: {base:.38,h:u=>plateauShape(u*.00085)},
  karst:   {base:.30,h:u=>karstShape(u*.00105)},
  craters: {base:.48,h:u=>craterShape(u*.00135)},
  ripple:  {base:.46,h:u=>fbm(u*.0044)*.58+nz(u*.00095)*.42},
  basin:   {base:.52,h:u=>1-Math.pow(fbm(u*.00105),1.28)},
  spikes:  {base:.28,h:u=>Math.pow(ridge(u*.00215),2.1)}
};

/* ── графические помощники для спрайтов (всё в серых тонах) ── */
let _rs=12345;
const rnd=()=>(_rs=(_rs*16807)%2147483647)/2147483647;
const srng=s=>{let q=(s>>>0)||1;return()=>((q=(q*1664525+1013904223)>>>0)/4294967296)};
const cl8=v=>Math.round(clamp(v*255,40,250));
const gv=v=>{const n=Math.round(clamp(v*255,14,252));return`rgb(${n},${n},${n})`};
const ga=(v,a)=>{const n=Math.round(clamp(v*255,8,255));return`rgba(${n},${n},${n},${a})`};
const GEO={};
const geo=(kind,vi,fn)=>{const k=kind+vi;return GEO[k]||(GEO[k]=fn(vi))};
function limb(o,x0,y0,x1,y1,w0,w1,bend,steps){
  const mx=(x0+x1)/2+bend,my=(y0+y1)/2-Math.abs(bend)*.25;
  let px=x0,py=y0;
  for(let i=1;i<=steps;i++){
    const t=i/steps,it=1-t;
    const x=it*it*x0+2*it*t*mx+t*t*x1,y=it*it*y0+2*it*t*my+t*t*y1;
    o.lineWidth=Math.max(.5,w0+(w1-w0)*t);
    o.beginPath();o.moveTo(px,py);o.lineTo(x,y);o.stroke();
    px=x;py=y;
  }
}
function clump(o,cx,cy,rx,ry,n,gx,gy,gk){
  o.fillStyle='rgb(52,52,52)';o.beginPath();o.ellipse(cx,cy,rx*.92,ry*.92,0,0,TAU);o.fill();
  for(let i=0;i<n;i++){
    const a=rnd()*TAU,d=Math.sqrt(rnd()),nx=Math.cos(a)*d,ny=Math.sin(a)*d;
    const px=cx+nx*rx,py=cy+ny*ry;
    const v=cl8(.4+.3*(-(nx*.45+ny*.85))*(.3+.7*d)+.16*(rnd()-.5)+gk*(gy-py)/(ry*4));
    o.fillStyle=`rgba(${v},${v},${v},.92)`;o.beginPath();
    o.ellipse(px,py,2.5+rnd()*rx/12,(2.5+rnd()*rx/12)*(.5+rnd()*.4),rnd()*Math.PI,0,TAU);o.fill()}
}
function shade(o,w,h,y0,y1,a){
  o.globalCompositeOperation='source-atop';
  const gr=o.createLinearGradient(0,y0,0,y1);
  gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(1,`rgba(0,0,0,${a})`);
  o.fillStyle=gr;o.fillRect(0,0,w,h);o.globalCompositeOperation='source-over';
}

/* ═══════════ РАСТЕНИЯ ═══════════ */
function bRound(o){[[112,96,50],[66,112,38],[158,114,38],[88,62,34],[136,60,34],[112,132,36],[72,80,30],[150,84,30]]
  .map(a=>[a[0]+(rnd()-.5)*12,a[1]+(rnd()-.5)*10,a[2]*(.85+rnd()*.3)])
  .sort((a,b)=>b[1]-a[1]).forEach(a=>clump(o,a[0],a[1],a[2],a[2]*.85,110,112,96,.5));
  shade(o,224,224,40,170,.4)}
function trunkRound(q){const gr=q.createLinearGradient(100,0,124,0);
  gr.addColorStop(0,'#4a382a');gr.addColorStop(.5,'#6b5744');gr.addColorStop(1,'#2e231b');
  q.fillStyle=gr;q.beginPath();q.moveTo(103,224);q.lineTo(121,224);q.lineTo(117,110);q.lineTo(108,110);q.fill();
  q.strokeStyle='#4a382a';q.lineWidth=5;q.beginPath();q.moveTo(112,150);q.lineTo(80,108);
  q.moveTo(113,140);q.lineTo(148,100);q.stroke()}
function bPine(o){const cx=75;o.lineCap='round';
  for(let i=0;i<7;i++){const yt=14+i*26,w=14+i*9;
    o.fillStyle='rgb(46,46,46)';o.beginPath();o.moveTo(cx,yt-6);o.lineTo(cx+w,yt+38);o.lineTo(cx-w,yt+38);o.fill();
    for(let k=0;k<90;k++){const sd=rnd()*2-1,r=Math.abs(sd),v=cl8(.38+.28*(-sd)+.2*rnd());
      o.strokeStyle=`rgb(${v},${v},${v})`;o.lineWidth=1.6+rnd()*1.6;o.beginPath();
      o.moveTo(cx+sd*w*.2,yt+4+rnd()*8+r*8);o.lineTo(cx+sd*w*(.7+rnd()*.4),yt+24+rnd()*18+r*6);o.stroke()}}
  shade(o,150,224,20,210,.3)}
function bCyp(o){for(let y=204;y>14;y-=9){const u=(y-14)/190,
    hw=4+24*Math.sqrt(Math.sin(Math.min(1,(1-u)*1.2)*1.5708));
    clump(o,45+(rnd()-.5)*3,y,hw,13,34,45,110,.6)}
  shade(o,90,224,20,220,.35)}
function bShrub(o){
  for(let i=0;i<9;i++){const u=(i+rnd()*.6)/9,hg=.55+.45*Math.sin(u*Math.PI);
    clump(o,24+u*208,100-hg*34*(.6+rnd()*.6),30+rnd()*14,(22+rnd()*10)*(.6+hg*.5),70,128,70,.5)}
  o.lineCap='round';
  for(let k=0;k<70;k++){const x=20+rnd()*216,l=12+rnd()*22,v=cl8(.4+rnd()*.45);
    o.strokeStyle=`rgba(${v},${v},${v},.9)`;o.lineWidth=1.3;o.beginPath();o.moveTo(x,124);
    o.quadraticCurveTo(x+(rnd()-.5)*10,124-l*.6,x+(rnd()-.5)*18,124-l);o.stroke()}
  shade(o,256,128,30,128,.4)}
function bPalm(o){o.lineCap='round';const cx=128,cy=70;
  for(let f=0;f<9;f++){const a=-Math.PI*(.1+.8*(f/8))+(rnd()-.5)*.2,L=70+rnd()*30,dr=30+rnd()*35;
    for(let k=1;k<=14;k++){const u=k/14,x=cx+Math.cos(a)*L*u,y=cy+Math.sin(a)*L*u*.8+dr*u*u,
      n=(1-u*.6)*22+3,v=cl8(.45+.3*(-Math.cos(a))+.15*rnd());
      o.strokeStyle=`rgb(${v},${v},${v})`;o.lineWidth=2.2;o.beginPath();
      o.moveTo(x,y);o.lineTo(x-n*.5,y+n*.9);o.moveTo(x,y);o.lineTo(x+n*.5,y+n*.9);o.stroke()}}}
function trunkPalm(q){q.lineCap='round';q.strokeStyle='#6a5843';q.lineWidth=9;
  q.beginPath();q.moveTo(130,256);q.quadraticCurveTo(116,170,126,74);q.stroke();
  q.strokeStyle='rgba(40,30,20,.5)';q.setLineDash([2,6]);q.stroke();q.setLineDash([])}
function bGrass(o){o.lineCap='round';
  for(let c=0;c<5;c++){const cx=24+c*44+rnd()*16,n=24+(rnd()*18|0),wd=26+rnd()*20;
    for(let k=0;k<n;k++){const bx=cx+(rnd()-.5)*wd,by=136,ang=(rnd()-.5)*1.15,L=38+rnd()*72,
      tx=bx+Math.sin(ang)*L+(rnd()-.5)*12,ty=by-Math.cos(ang)*L,v=cl8(.36+.42*(L/110)+.12*rnd());
      o.strokeStyle=`rgba(${v},${v},${v},.95)`;o.lineWidth=1.1+rnd()*1.5;o.beginPath();o.moveTo(bx,by);
      o.quadraticCurveTo(bx+Math.sin(ang)*L*.3+(rnd()-.5)*8,by-L*.62,tx,ty);o.stroke()}}
  shade(o,224,140,70,140,.5)}
function bScrub(o){o.lineCap='round';
  for(let s=0;s<11;s++){let x=70+rnd()*80,y=146,ang=-Math.PI/2+(rnd()-.5)*2,L=50+rnd()*60;
    for(let k=0;k<3;k++){const nl=L/3,nx=x+Math.cos(ang)*nl,ny=y+Math.sin(ang)*nl;
      o.strokeStyle='rgb(78,78,78)';o.lineWidth=2.4-k*.6;o.beginPath();o.moveTo(x,y);o.lineTo(nx,ny);o.stroke();
      x=nx;y=ny;ang+=(rnd()-.5)*.9;if(k>0)clump(o,x,y,8+rnd()*8,6+rnd()*6,12,x,y,.3)}}
  shade(o,220,150,70,150,.4)}
function bReeds(o){o.lineCap='round';
  for(let k=0;k<34;k++){const bx=20+rnd()*140,L=110+rnd()*120,lean=(rnd()-.5)*50,v=cl8(.4+.4*rnd());
    o.strokeStyle=`rgba(${v},${v},${v},.95)`;o.lineWidth=1.8+rnd()*1.6;o.beginPath();o.moveTo(bx,236);
    o.quadraticCurveTo(bx+lean*.2,236-L*.6,bx+lean,236-L);o.stroke()}
  shade(o,180,240,120,240,.45)}
function bRocks(o){const rs=[],n=3+(rnd()*3|0);
  for(let i=0;i<n;i++)rs.push([30+rnd()*180,rnd()*.5,22+rnd()*28]);rs.sort((a,b)=>a[1]-b[1]);
  const poly=(arr,v,al)=>{o.fillStyle=`rgba(${v},${v},${v},${al})`;o.beginPath();
    arr.forEach((p,i)=>i?o.lineTo(p[0],p[1]):o.moveTo(p[0],p[1]));o.closePath();o.fill()};
  for(const[cx,k,r]of rs){const cy=138-k*18,rx=r*(1.1+rnd()*.3),ry=r*(.7+rnd()*.2),pts=[],c0=[cx,cy-ry*.6];
    for(let j=0;j<9;j++){const a=j/9*6.283,q=1+(rnd()-.5)*.28;pts.push([cx+Math.cos(a)*rx*q,c0[1]+Math.sin(a)*ry*q*.9])}
    poly(pts,cl8(.5),1);poly([pts[5],pts[6],pts[7],pts[8],c0],cl8(.84),.75);
    poly([pts[0],pts[1],pts[2],pts[3],c0],cl8(.25),.6);
    o.strokeStyle='rgba(30,30,30,.4)';o.lineWidth=1.2;
    for(let j=0;j<3;j++){o.beginPath();const a=pts[(rnd()*9)|0];o.moveTo(a[0],a[1]);
      o.lineTo(c0[0]+(rnd()-.5)*r,c0[1]+(rnd()-.5)*ry);o.stroke()}}
  shade(o,240,150,60,150,.35)}
function bBamboo(o){o.lineCap='round';
  for(let s=0;s<7;s++){
    const bx=18+s*20+rnd()*10,lean=(rnd()-.5)*26,top=18+rnd()*30,v=cl8(.42+rnd()*.3);
    o.strokeStyle=`rgba(${v},${v},${v},.95)`;o.lineWidth=2.6+rnd()*1.2;
    o.beginPath();o.moveTo(bx,250);o.quadraticCurveTo(bx+lean*.3,140,bx+lean,top);o.stroke();
    o.lineWidth=1;
    for(let y=230;y>top+20;y-=22+rnd()*8){const nx=bx+lean*(1-y/250);
      o.beginPath();o.moveTo(nx-3,y);o.lineTo(nx+3,y);o.stroke()}
    for(let k=0;k<26;k++){const u=rnd(),lx=bx+lean*(1-u*.9)+(rnd()-.5)*26,ly=top+u*60+(rnd()-.5)*14;
      const vv=cl8(.4+rnd()*.4);o.strokeStyle=`rgba(${vv},${vv},${vv},.9)`;o.lineWidth=1.4;
      o.beginPath();o.moveTo(lx,ly);o.lineTo(lx+(rnd()-.5)*14,ly+3+rnd()*7);o.stroke()}}
  shade(o,160,256,120,252,.35)}
function bSakura(o){
  const blobs=[[112,84,56],[70,110,44],[158,108,46],[92,140,40],[140,142,42],[112,118,50]];
  for(const[cx,cy,r]of blobs){
    clump(o,cx+(rnd()-.5)*8,cy+(rnd()-.5)*6,r,r*.82,90,112,96,.45);
    for(let k=0;k<26;k++){const a=rnd()*TAU,d=Math.sqrt(rnd()),px=cx+Math.cos(a)*d*r*.9,py=cy+Math.sin(a)*d*r*.75;
      const v=cl8(.72+rnd()*.22);o.fillStyle=`rgba(${v},${v},${v},.85)`;
      o.beginPath();o.ellipse(px,py,2+rnd()*2.4,(2+rnd()*2.4)*.8,rnd()*Math.PI,0,TAU);o.fill()}}
  shade(o,224,224,60,180,.3)}
function bBirch(o){
  const blobs=[[90,70,40],[60,104,30],[120,100,34],[88,132,30],[108,60,26]];
  for(const[cx,cy,r]of blobs)clump(o,cx+(rnd()-.5)*8,cy,r,r*.8,64,90,70,.5);
  shade(o,180,240,60,170,.3)}
function trunkBirch(q){
  q.fillStyle='#e8e4da';
  q.beginPath();q.moveTo(82,240);q.lineTo(94,240);q.lineTo(91,90);q.lineTo(85,90);q.closePath();q.fill();
  q.fillStyle='rgba(30,28,24,.75)';
  for(let i=0;i<10;i++){const y=100+i*13+rnd()*6;q.fillRect(85+(rnd()*4-2),y,3+rnd()*5,1.6)}
  q.strokeStyle='rgba(120,116,108,.6)';q.lineWidth=1;q.beginPath();q.moveTo(94,240);q.lineTo(91,90);q.stroke()}
function bJoshua(o){
  const tips=[[90,58],[52,96],[128,92],[70,130],[112,128]];
  for(const[tx,ty]of tips){
    for(let k=0;k<26;k++){const a=k/26*TAU+rnd()*.2,L=12+rnd()*10,v=cl8(.4+rnd()*.35);
      o.strokeStyle=`rgba(${v},${v},${v},.9)`;o.lineWidth=1.5;
      o.beginPath();o.moveTo(tx,ty);o.lineTo(tx+Math.cos(a)*L,ty+Math.sin(a)*L);o.stroke()}
    o.fillStyle='rgb(70,70,70)';o.beginPath();o.arc(tx,ty,4,0,TAU);o.fill()}
  shade(o,180,240,80,200,.3)}
function trunkJoshua(q){q.strokeStyle='#4a3a2c';q.lineCap='round';q.lineWidth=8;
  q.beginPath();q.moveTo(90,236);q.lineTo(90,150);q.stroke();
  q.lineWidth=5;q.beginPath();q.moveTo(90,150);q.lineTo(52,100);q.moveTo(90,150);q.lineTo(128,96);
  q.moveTo(90,170);q.lineTo(70,134);q.moveTo(90,170);q.lineTo(112,132);q.stroke()}
function bMangrove(o){
  const blobs=[[110,58,46],[70,78,34],[150,76,36],[110,88,40]];
  for(const[cx,cy,r]of blobs)clump(o,cx,cy,r,r*.7,80,110,60,.5);
  shade(o,220,240,40,120,.3)}
function trunkMangrove(q){q.strokeStyle='#4a3828';q.lineCap='round';
  q.lineWidth=7;q.beginPath();q.moveTo(110,140);q.lineTo(110,70);q.stroke();
  q.lineWidth=3.5;
  for(let i=0;i<7;i++){const bx=60+i*17+(rnd()-.5)*8,sw=(rnd()-.5)*14;
    q.beginPath();q.moveTo(110,120-i*4);q.quadraticCurveTo((110+bx)/2+sw,170,bx,236);q.stroke()}}

/* сагуаро */
function geoSaguaro(vi){
  const R=srng(9001+vi*137);
  const base=262,cx=76+(R()-.5)*7,r=11.5+R()*4,top=48+R()*50,lean=(R()-.5)*6,ribs=13+(R()*6|0);
  const n=vi===0?0:(R()<.2?0:(R()<.55?1:(R()<.82?2:3)));
  const arms=[];let side=R()<.5?-1:1;
  for(let i=0;i<n;i++){
    const y0=Math.max(top+36,base-(56+R()*98)),up=Math.min(34+R()*74,y0-16);
    arms.push({side,y0,len:15+R()*15,up,w:r*(.60+R()*.16)});side=-side}
  const scars=[],ns=R()<.45?1+(R()*2|0):0;
  for(let i=0;i<ns;i++)scars.push({x:cx+(R()-.5)*r*1.1,y:top+42+R()*Math.max(10,base-top-76),w:3+R()*3.5,h:6+R()*9});
  return{base,cx,r,top,lean,ribs,arms,scars,flowers:R()<.3?3+(R()*4|0):0,seed:9001+vi*137};
}
function bSaguaro(o,vi){
  const G=geo('sag',vi,geoSaguaro),R=srng(G.seed+7);
  const{base,cx,r,top,lean,ribs,arms}=G;
  o.lineCap='round';o.lineJoin='round';
  o.fillStyle='rgba(0,0,0,.24)';o.beginPath();o.ellipse(cx+6,base+2,r*2.2,r*.44,0,0,TAU);o.fill();
  for(const a of arms){
    const path=(dx,dy)=>{
      const x0=cx+a.side*r*.45+dx,x1=cx+a.side*(r+a.len)+dx,y0=a.y0+dy,y1=a.y0-a.up+dy;
      o.beginPath();o.moveTo(x0,y0);o.lineTo(x1,y0);
      o.quadraticCurveTo(x1+a.side*a.w*.55,y0,x1+a.side*a.w*.35,y0-a.w*1.15);
      o.lineTo(x1+a.side*a.w*.15,y1)};
    o.strokeStyle=gv(.40);o.lineWidth=a.w*2;path(0,0);o.stroke();
    o.strokeStyle=ga(.60,.5);o.lineWidth=a.w*.8;path(-a.w*.42,-a.w*.3);o.stroke();
    o.strokeStyle=ga(.20,.5);o.lineWidth=a.w*.6;path(a.w*.5,a.w*.34);o.stroke();
    o.strokeStyle=ga(.13,.34);o.lineWidth=1.1;
    for(const f of[-.55,0,.55]){path(a.w*f,0);o.stroke()}
    o.fillStyle=ga(.78,.45);
    for(let t=.18;t<1;t+=.17){const x=cx+a.side*(r+a.len)+a.side*a.w*.15,y=a.y0-a.up*t;
      o.beginPath();o.arc(x,y,.85,0,TAU);o.fill()}}
  const lg=o.createLinearGradient(cx-r,0,cx+r,0);
  lg.addColorStop(0,gv(.23));lg.addColorStop(.2,gv(.43));lg.addColorStop(.44,gv(.59));
  lg.addColorStop(.62,gv(.51));lg.addColorStop(.86,gv(.31));lg.addColorStop(1,gv(.20));
  o.fillStyle=lg;
  o.beginPath();o.moveTo(cx-r,base);o.lineTo(cx-r*.93+lean,top+r*.95);
  o.quadraticCurveTo(cx+lean,top-r*.42,cx+r*.93+lean,top+r*.95);o.lineTo(cx+r,base);o.closePath();o.fill();
  for(let i=0;i<ribs;i++){
    const u=i/(ribs-1),x=cx-r*.9+u*r*1.8;
    o.strokeStyle=ga(.12,.30);o.lineWidth=1.3;
    o.beginPath();o.moveTo(x,base-1);o.lineTo(x+lean*.92,top+r*1.15);o.stroke();
    o.strokeStyle=ga(.72,.15);o.lineWidth=.9;
    o.beginPath();o.moveTo(x-1.1,base-1);o.lineTo(x-1.1+lean*.92,top+r*1.2);o.stroke();
    for(let y=base-6;y>top+r*1.3;y-=9){
      const xx=x+lean*(base-y)/(base-top);
      o.fillStyle=ga(.80,.5);o.beginPath();o.arc(xx,y,.8,0,TAU);o.fill();
      o.strokeStyle=ga(.84,.3);o.lineWidth=.6;
      for(let s=0;s<3;s++){const an=(s/3)*TAU+R()*1.2;
        o.beginPath();o.moveTo(xx,y);o.lineTo(xx+Math.cos(an)*2.5,y+Math.sin(an)*2.1);o.stroke()}}}
  for(const s of G.scars){
    o.fillStyle=ga(.15,.55);o.beginPath();o.ellipse(s.x,s.y,s.w,s.h,0,0,TAU);o.fill();
    o.strokeStyle=ga(.56,.24);o.lineWidth=1;o.beginPath();o.ellipse(s.x,s.y,s.w*1.25,s.h*1.15,0,0,TAU);o.stroke()}
  for(let i=0;i<G.flowers;i++){
    const an=-Math.PI*.5+(R()-.5)*1.9,x=cx+lean+Math.cos(an)*r*.85,y=top+Math.sin(an)*r*.5;
    o.fillStyle=ga(.88,.78);o.beginPath();o.ellipse(x,y,2.3,3.1,an+Math.PI/2,0,TAU);o.fill();
    o.fillStyle=ga(.5,.5);o.beginPath();o.arc(x,y-1,.8,0,TAU);o.fill()}
  o.globalCompositeOperation='source-atop';
  const bg=o.createLinearGradient(0,base-46,0,base+4);
  bg.addColorStop(0,'rgba(0,0,0,0)');bg.addColorStop(1,'rgba(0,0,0,.42)');
  o.fillStyle=bg;o.fillRect(0,base-46,152,52);o.globalCompositeOperation='source-over';
}
function postSaguaro(q,vi){
  const G=geo('sag',vi,geoSaguaro);
  q.save();q.globalCompositeOperation='source-atop';
  q.fillStyle='rgba(62,76,68,.28)';q.fillRect(0,0,152,272);
  q.globalCompositeOperation='source-over';q.fillStyle='rgba(0,0,0,.30)';
  for(const a of G.arms){q.beginPath();q.ellipse(G.cx+a.side*G.r*.72,a.y0+a.w*.55,G.r*.5,a.w*.72,0,0,TAU);q.fill()}
  q.restore();
}
/* акация */
function geoAcacia(vi){
  const R=srng(4201+vi*211);
  const base=186,cx=144+(R()-.5)*10,span=100+R()*26,topY=42+R()*14,dome=5+R()*9;
  const trunkTop=108+R()*16,lean=(R()-.5)*8,tw=4.2+R()*1.8;
  const nb=5+(R()*3|0),branches=[];
  for(let i=0;i<nb;i++){const u=(i+.5)/nb+(R()-.5)*.08;
    branches.push({x1:cx+(u-.5)*2*span*.94,y1:topY+dome+8+R()*12,bend:(R()-.5)*12,w:2.6+R()*1.4})}
  const clumps=[],n=24+(R()*12|0);
  for(let i=0;i<n;i++){const u=(i+.5)/n+(R()-.5)*.025;if(R()<.11)continue;
    const e=Math.sin(Math.PI*clamp(u,0,1));
    clumps.push({x:cx+(u-.5)*2*span,y:topY+dome*(1-e)+(R()-.5)*5,rx:8+R()*13,ry:4+R()*4.2,d:20+(R()*10|0)})}
  const fringe=[],nf=12+(R()*8|0);
  for(let i=0;i<nf;i++){const u=(i+.5)/nf;
    fringe.push({x:cx+(u-.5)*2*span*.96,y:topY+dome+10+R()*9,rx:5+R()*7,ry:2.6+R()*2.6})}
  const twigs=[],nt=7+(R()*7|0);
  for(let i=0;i<nt;i++){const u=R();
    twigs.push({x:cx+(u-.5)*2*span*.98,y:topY+dome*(1-Math.sin(Math.PI*u))-2-R()*7,l:4+R()*7,a:-Math.PI/2+(R()-.5)*1.1})}
  return{base,cx,span,topY,dome,trunkTop,lean,tw,branches,clumps,fringe,twigs,seed:4201+vi*211};
}
function bAcacia(o,vi){
  const G=geo('aca',vi,geoAcacia),R=srng(G.seed+13);
  const{base,cx,span,topY,dome,trunkTop,lean,tw}=G;
  o.lineCap='round';o.lineJoin='round';
  o.fillStyle='rgba(0,0,0,.22)';o.beginPath();o.ellipse(cx+7,base+1,tw*3.4,tw*.9,0,0,TAU);o.fill();
  const tg=o.createLinearGradient(cx-tw*1.6,0,cx+tw*1.6,0);
  tg.addColorStop(0,gv(.19));tg.addColorStop(.35,gv(.39));tg.addColorStop(.62,gv(.32));tg.addColorStop(1,gv(.16));
  o.fillStyle=tg;
  o.beginPath();o.moveTo(cx-tw*1.5,base);
  o.quadraticCurveTo(cx-tw*1.05+lean*.4,(base+trunkTop)/2,cx-tw*.55+lean,trunkTop);
  o.lineTo(cx+tw*.55+lean,trunkTop);
  o.quadraticCurveTo(cx+tw*1.15+lean*.4,(base+trunkTop)/2,cx+tw*1.6,base);o.closePath();o.fill();
  for(const b of G.branches){
    o.strokeStyle=gv(.29);limb(o,cx+lean,trunkTop+2,b.x1,b.y1,b.w*2.1,b.w*.55,b.bend,7);
    const mx=(cx+b.x1)/2+b.bend*.5,my=(trunkTop+b.y1)/2;
    o.strokeStyle=gv(.26);limb(o,mx,my,b.x1+(R()-.5)*22,b.y1-4-R()*8,b.w*.9,b.w*.35,(R()-.5)*8,5)}
  for(const c of G.clumps)clump(o,c.x,c.y,c.rx,c.ry,c.d,cx,topY,.55);
  for(const f of G.fringe)clump(o,f.x,f.y,f.rx,f.ry,12,cx,topY+26,.3);
  o.strokeStyle=ga(.26,.75);o.lineWidth=1;
  for(const t of G.twigs){o.beginPath();o.moveTo(t.x,t.y+3);
    o.lineTo(t.x+Math.cos(t.a)*t.l,t.y+3+Math.sin(t.a)*t.l);o.stroke()}
  o.globalCompositeOperation='source-atop';
  const rl=o.createLinearGradient(0,topY-6,0,topY+dome+6);
  rl.addColorStop(0,'rgba(255,255,255,.20)');rl.addColorStop(1,'rgba(255,255,255,0)');
  o.fillStyle=rl;o.fillRect(cx-span-8,topY-8,span*2+16,dome+16);
  const us=o.createLinearGradient(0,topY+dome+2,0,topY+dome+24);
  us.addColorStop(0,'rgba(0,0,0,0)');us.addColorStop(1,'rgba(0,0,0,.5)');
  o.fillStyle=us;o.fillRect(cx-span-8,topY+dome,span*2+16,26);
  o.globalCompositeOperation='source-over';
  o.fillStyle=ga(.55,.5);
  for(let i=0;i<70;i++){const u=R(),x=cx+(u-.5)*2*span*1.02,e=Math.sin(Math.PI*clamp(u,0,1));
    const y=topY+dome*(1-e)+(R()-.5)*10;
    o.beginPath();o.ellipse(x,y,1.1+R()*1.4,.7+R()*.8,R()*TAU,0,TAU);o.fill()}
}
function postAcacia(q,vi){
  const G=geo('aca',vi,geoAcacia);
  q.save();q.beginPath();q.rect(G.cx-G.tw*2.4,G.trunkTop-2,G.tw*4.8,G.base-G.trunkTop+4);q.clip();
  q.globalCompositeOperation='source-atop';q.fillStyle='rgba(56,46,38,.44)';q.fillRect(0,0,288,192);
  q.globalCompositeOperation='source-over';q.strokeStyle='rgba(0,0,0,.30)';q.lineWidth=.9;
  for(let i=0;i<5;i++){const x=G.cx-G.tw+i*G.tw*.5;
    q.beginPath();q.moveTo(x,G.base);q.quadraticCurveTo(x+G.lean*.5,(G.base+G.trunkTop)/2,x+G.lean,G.trunkTop);q.stroke()}
  q.restore();
}
/* баобаб */
function geoBaobab(vi){
  const R=srng(7701+vi*313);
  const base=226,cx=136+(R()-.5)*12,bw=27+R()*11,tw=11+R()*5,th=112+R()*18;
  const flutes=[],nfl=5+(R()*4|0);
  for(let i=0;i<nfl;i++)flutes.push({u:(i+.5)/nfl,a:.10+R()*.14,w:1+R()*1.6});
  const roots=[],nr=3+(R()*3|0);
  for(let i=0;i<nr;i++){const s=i%2?1:-1;
    roots.push({x0:cx+s*bw*(.55+R()*.35),x1:cx+s*(bw+8+R()*14),w:5+R()*4})}
  const branches=[],tips=[];
  const grow=(x,y,ang,len,w,d)=>{
    const x1=x+Math.cos(ang)*len,y1=y+Math.sin(ang)*len;
    branches.push({x0:x,y0:y,x1,y1,w0:w,w1:w*.62,bend:(R()-.5)*len*.34,d});
    if(d>=4||w<1.1){tips.push({x:x1,y:y1});return}
    const n=d===0?3+(R()*2|0):(R()<.72?2:3);
    for(let i=0;i<n;i++)grow(x1,y1,ang+(i-(n-1)/2)*(.42+R()*.3)+(R()-.5)*.22,len*(.66+R()*.16),w*(.58+R()*.12),d+1)};
  const nb0=3+(R()*2|0);
  for(let i=0;i<nb0;i++)grow(cx+(R()-.5)*tw*.8,th,-Math.PI/2+(i-(nb0-1)/2)*(.44+R()*.2)+(R()-.5)*.14,
    30+R()*14,tw*(.72+R()*.2),0);
  const pLeaf=vi===2?.16:.42,leaf=[];
  for(const t of tips)if(R()<pLeaf)leaf.push({x:t.x+(R()-.5)*6,y:t.y+(R()-.5)*5,rx:6+R()*7,ry:3.4+R()*3.4});
  return{base,cx,bw,tw,th,flutes,roots,branches,tips,leaf,seed:7701+vi*313};
}
function bBaobab(o,vi){
  const G=geo('bao',vi,geoBaobab),R=srng(G.seed+29);
  const{base,cx,bw,tw,th}=G;
  o.lineCap='round';o.lineJoin='round';
  o.fillStyle='rgba(0,0,0,.26)';o.beginPath();o.ellipse(cx+8,base+2,bw*1.5,bw*.34,0,0,TAU);o.fill();
  o.strokeStyle=gv(.29);
  for(const r of G.roots)limb(o,r.x0,base-10,r.x1,base+1,r.w,r.w*.35,(r.x1-r.x0)*.2,5);
  const edge=s=>{const pts=[];
    for(let i=0;i<=8;i++){const t=i/8,y=base+(th-base)*t,w=bw+(tw-bw)*Math.pow(t,.78),
      wob=Math.sin(t*7+G.seed*.01)*bw*.055;pts.push([cx+s*w+wob*s,y])}return pts};
  const L=edge(-1),Rt=edge(1);
  o.beginPath();o.moveTo(L[0][0],L[0][1]);
  for(let i=1;i<L.length;i++)o.lineTo(L[i][0],L[i][1]);
  for(let i=Rt.length-1;i>=0;i--)o.lineTo(Rt[i][0],Rt[i][1]);o.closePath();
  const tg=o.createLinearGradient(cx-bw,0,cx+bw,0);
  tg.addColorStop(0,gv(.23));tg.addColorStop(.22,gv(.41));tg.addColorStop(.46,gv(.53));
  tg.addColorStop(.68,gv(.43));tg.addColorStop(1,gv(.25));o.fillStyle=tg;o.fill();
  for(const f of G.flutes){
    const x0=cx-bw+f.u*bw*2,x1=cx-tw+f.u*tw*2;
    o.strokeStyle=ga(.16,f.a);o.lineWidth=f.w;
    o.beginPath();o.moveTo(x0,base-2);o.quadraticCurveTo((x0+x1)/2+2,(base+th)/2,x1,th+2);o.stroke();
    o.strokeStyle=ga(.66,f.a*.5);o.lineWidth=f.w*.6;
    o.beginPath();o.moveTo(x0-1.4,base-2);o.quadraticCurveTo((x0+x1)/2+.6,(base+th)/2,x1-1.2,th+2);o.stroke()}
  for(const b of G.branches){o.strokeStyle=gv(.36-b.d*.03);
    limb(o,b.x0,b.y0,b.x1,b.y1,b.w0*1.9,b.w1*1.9,b.bend,6)}
  o.strokeStyle=ga(.30,.8);o.lineWidth=.8;
  for(const t of G.tips)for(let i=0;i<3;i++){const a=-Math.PI/2+(R()-.5)*2.1,l=4+R()*8;
    o.beginPath();o.moveTo(t.x,t.y);o.lineTo(t.x+Math.cos(a)*l,t.y+Math.sin(a)*l);o.stroke()}
  for(const l of G.leaf)clump(o,l.x,l.y,l.rx,l.ry,16,cx,th-30,.5);
  o.globalCompositeOperation='source-atop';
  const bg=o.createLinearGradient(0,base-52,0,base+4);
  bg.addColorStop(0,'rgba(0,0,0,0)');bg.addColorStop(1,'rgba(0,0,0,.42)');
  o.fillStyle=bg;o.fillRect(0,base-52,272,58);o.globalCompositeOperation='source-over';
}
function postBaobab(q,vi){
  const G=geo('bao',vi,geoBaobab);
  q.save();q.beginPath();q.rect(G.cx-G.bw-16,G.th-4,G.bw*2+32,G.base-G.th+8);q.clip();
  q.globalCompositeOperation='source-atop';q.fillStyle='rgba(76,64,54,.42)';q.fillRect(0,0,272,232);
  q.globalCompositeOperation='source-over';q.strokeStyle='rgba(0,0,0,.20)';q.lineWidth=1;
  for(let i=0;i<4;i++){const y=G.base-14-i*22;
    q.beginPath();q.moveTo(G.cx-G.bw*.8,y);q.quadraticCurveTo(G.cx,y-4,G.cx+G.bw*.8,y-1);q.stroke()}
  q.restore();
}
/* гриб */
function geoMush(vi){
  const R=srng(3301+vi*173);
  const base=232,cx=100+(R()-.5)*14,sw=9+R()*5,sh=104+R()*26;
  const capR=52+R()*28,capY=sh-4+R()*10,capH=26+R()*15,lean=(R()-.5)*10;
  const spots=[],ns=8+(R()*10|0);
  for(let i=0;i<ns;i++){const a=R()*TAU,d=Math.sqrt(R());
    spots.push({x:cx+lean+Math.cos(a)*d*capR*.84,y:capY-capH*.42+Math.sin(a)*d*capH*.46,r:2+R()*3.2})}
  return{base,cx,sw,sh,capR,capY,capH,lean,spots,seed:3301+vi*173};
}
function bMushroom(o,vi){
  const G=geo('mush',vi,geoMush);
  const{base,cx,sw,sh,capR,capY,capH,lean}=G;
  o.fillStyle='rgba(0,0,0,.24)';o.beginPath();o.ellipse(cx+5,base+2,sw*2.6,sw*.6,0,0,TAU);o.fill();
  const sg=o.createLinearGradient(cx-sw,0,cx+sw,0);
  sg.addColorStop(0,gv(.27));sg.addColorStop(.4,gv(.5));sg.addColorStop(1,gv(.25));
  o.fillStyle=sg;
  o.beginPath();o.moveTo(cx-sw*1.3,base);
  o.quadraticCurveTo(cx-sw*.82+lean*.4,(base+sh)/2,cx-sw*.62+lean,sh);
  o.lineTo(cx+sw*.62+lean,sh);
  o.quadraticCurveTo(cx+sw*.92+lean*.4,(base+sh)/2,cx+sw*1.34,base);o.closePath();o.fill();
  o.fillStyle=ga(.62,.5);o.beginPath();o.ellipse(cx+lean*.7,sh+17,sw*1.6,4.6,0,0,TAU);o.fill();
  o.beginPath();o.moveTo(cx-capR+lean,capY);
  o.quadraticCurveTo(cx-capR*.7+lean,capY-capH*1.5,cx+lean,capY-capH*1.55);
  o.quadraticCurveTo(cx+capR*.7+lean,capY-capH*1.5,cx+capR+lean,capY);
  o.quadraticCurveTo(cx+lean,capY+capH*.55,cx-capR+lean,capY);o.closePath();
  const cg=o.createLinearGradient(0,capY-capH*1.6,0,capY+capH*.5);
  cg.addColorStop(0,gv(.64));cg.addColorStop(.55,gv(.46));cg.addColorStop(1,gv(.24));
  o.fillStyle=cg;o.fill();
  for(const s of G.spots){o.fillStyle=ga(.84,.5);o.beginPath();o.ellipse(s.x,s.y,s.r,s.r*.72,0,0,TAU);o.fill()}
  o.strokeStyle=ga(.2,.24);o.lineWidth=.9;
  for(let i=0;i<5;i++){const x=cx-sw*.8+i*sw*.4;
    o.beginPath();o.moveTo(x,base-2);o.quadraticCurveTo(x+lean*.4,(base+sh)/2,x+lean*.8,sh+4);o.stroke()}
}
function postMushroom(q,vi){
  const G=geo('mush',vi,geoMush);
  q.save();q.beginPath();q.ellipse(G.cx+G.lean,G.capY+G.capH*.16,G.capR*.95,G.capH*.4,0,0,TAU);q.clip();
  q.globalCompositeOperation='source-atop';q.fillStyle='rgba(0,0,0,.34)';q.fillRect(0,0,200,240);
  q.globalCompositeOperation='source-over';q.strokeStyle='rgba(0,0,0,.28)';q.lineWidth=1;
  for(let i=0;i<22;i++){const u=i/21,x=G.cx+G.lean+(u-.5)*2*G.capR*.92;
    q.beginPath();q.moveTo(x,G.capY-G.capH*.08);
    q.lineTo(G.cx+G.lean+(u-.5)*2*G.capR*.3,G.capY+G.capH*.48);q.stroke()}
  q.restore();
}
/* кристаллы */
function bCrystal(o,vi){
  const R=srng(5101+vi*197),base=232,n=3+(R()*3|0);
  o.fillStyle='rgba(0,0,0,.22)';o.beginPath();o.ellipse(92,base+2,54,10,0,0,TAU);o.fill();
  const shards=[];
  for(let i=0;i<n;i++){const cx=42+(n>1?i*(96/(n-1)):48)+(R()-.5)*14;
    shards.push({cx,h:70+R()*128,w:10+R()*13,tilt:(R()-.5)*.32})}
  shards.sort((a,b)=>a.h-b.h);
  for(const s of shards){
    const tx=s.cx+Math.sin(s.tilt)*s.h,ty=base-s.h;
    const p=[[s.cx-s.w,base],[s.cx-s.w*.72+Math.sin(s.tilt)*s.h*.55,base-s.h*.55],
             [tx,ty],[s.cx+s.w*.72+Math.sin(s.tilt)*s.h*.55,base-s.h*.55],[s.cx+s.w,base]];
    o.beginPath();p.forEach((q,i)=>i?o.lineTo(q[0],q[1]):o.moveTo(q[0],q[1]));o.closePath();
    const gr=o.createLinearGradient(s.cx-s.w,0,s.cx+s.w,0);
    gr.addColorStop(0,gv(.32));gr.addColorStop(.38,gv(.66));gr.addColorStop(.52,gv(.84));
    gr.addColorStop(.66,gv(.5));gr.addColorStop(1,gv(.26));o.fillStyle=gr;o.fill();
    o.strokeStyle=ga(.92,.4);o.lineWidth=1.1;
    o.beginPath();o.moveTo(s.cx-s.w*.2,base);o.lineTo(tx-s.w*.15,ty);o.stroke();
    o.strokeStyle=ga(.16,.4);o.lineWidth=1;
    o.beginPath();o.moveTo(s.cx+s.w*.45,base);o.lineTo(tx+s.w*.3,ty+4);o.stroke();
    o.fillStyle=ga(.9,.16);
    o.beginPath();o.moveTo(s.cx-s.w*.35,base-s.h*.18);o.lineTo(tx-s.w*.1,ty+s.h*.12);
    o.lineTo(s.cx+s.w*.1,base-s.h*.3);o.closePath();o.fill()}
  for(let i=0;i<7;i++){const x=30+R()*118,y=base-4-R()*8,r=3+R()*6;
    o.fillStyle=ga(.4+R()*.3,.8);o.beginPath();
    o.moveTo(x-r,y);o.lineTo(x,y-r*1.5);o.lineTo(x+r,y);o.closePath();o.fill()}
}
/* коралл */
function bCoral(o,vi){
  const R=srng(6601+vi*223),base=214,cx=110+(R()-.5)*16;
  o.lineCap='round';o.lineJoin='round';
  o.fillStyle='rgba(0,0,0,.22)';o.beginPath();o.ellipse(cx+4,base+2,34,8,0,0,TAU);o.fill();
  const tips=[];
  const grow=(x,y,ang,len,w,d)=>{
    const x1=x+Math.cos(ang)*len,y1=y+Math.sin(ang)*len;
    o.strokeStyle=gv(.42+d*.05);limb(o,x,y,x1,y1,w,w*.66,(R()-.5)*len*.3,6);
    if(d>=3||w<2){tips.push([x1,y1]);return}
    const n=R()<.6?2:3;
    for(let i=0;i<n;i++)grow(x1,y1,ang+(i-(n-1)/2)*(.5+R()*.34)+(R()-.5)*.2,len*(.7+R()*.14),w*.68,d+1)};
  const nb=3+(R()*2|0);
  for(let i=0;i<nb;i++)grow(cx+(R()-.5)*14,base,-Math.PI/2+(i-(nb-1)/2)*.42,34+R()*16,13+R()*5,0);
  for(const t of tips){
    o.fillStyle=ga(.72,.85);o.beginPath();o.arc(t[0],t[1],3.4,0,TAU);o.fill();
    o.fillStyle=ga(.92,.5);o.beginPath();o.arc(t[0]-1,t[1]-1,1.4,0,TAU);o.fill();
    o.strokeStyle=ga(.8,.38);o.lineWidth=.8;
    for(let k=0;k<5;k++){const a=k/5*TAU;
      o.beginPath();o.moveTo(t[0],t[1]);o.lineTo(t[0]+Math.cos(a)*5,t[1]+Math.sin(a)*5);o.stroke()}}
}
/* обугленное дерево */
function bCharred(o,vi){
  const R=srng(8801+vi*251),base=232,cx=90+(R()-.5)*14,w=8+R()*5,h=120+R()*68;
  o.lineCap='round';
  o.fillStyle='rgba(0,0,0,.26)';o.beginPath();o.ellipse(cx+4,base+2,w*2.4,w*.5,0,0,TAU);o.fill();
  const top=base-h,lean=(R()-.5)*10;
  const gr=o.createLinearGradient(cx-w,0,cx+w,0);
  gr.addColorStop(0,gv(.09));gr.addColorStop(.4,gv(.22));gr.addColorStop(.7,gv(.15));gr.addColorStop(1,gv(.07));
  o.fillStyle=gr;
  o.beginPath();o.moveTo(cx-w*1.4,base);
  o.quadraticCurveTo(cx-w*.8+lean*.4,(base+top)/2,cx-w*.42+lean,top+8);
  o.lineTo(cx-w*.1+lean,top-2);o.lineTo(cx+w*.16+lean,top+10);o.lineTo(cx+w*.4+lean,top+2);
  o.quadraticCurveTo(cx+w*.9+lean*.4,(base+top)/2,cx+w*1.45,base);o.closePath();o.fill();
  o.strokeStyle=gv(.13);
  const nb=3+(R()*3|0);
  for(let i=0;i<nb;i++){const y=top+18+R()*(h*.55),s=R()<.5?-1:1,L=16+R()*28;
    limb(o,cx+lean*(base-y)/h,y,cx+s*L+lean*(base-y)/h,y-L*(.3+R()*.5),4.5,1.6,s*6,5)}
  o.strokeStyle=ga(.44,.2);o.lineWidth=.8;
  for(let i=0;i<6;i++){const x=cx-w*.9+i*w*.36;
    o.beginPath();o.moveTo(x,base-4);o.quadraticCurveTo(x+lean*.4,(base+top)/2,x+lean*.8,top+12);o.stroke()}
}
/* серак */
function bSerac(o,vi){
  const R=srng(2401+vi*281),base=244,cx=85+(R()-.5)*12;
  o.fillStyle='rgba(0,0,0,.2)';o.beginPath();o.ellipse(cx+5,base+2,40,8,0,0,TAU);o.fill();
  let y=base,w=34+R()*10;const blocks=[];
  while(y>36&&w>10){const hh=24+R()*30,dx=(R()-.5)*12;
    blocks.push({y:y-hh,hh,w,dx});y-=hh*.92;w*=.82+R()*.1}
  for(const b of blocks){
    const x=cx+b.dx;
    o.beginPath();o.moveTo(x-b.w,b.y+b.hh);o.lineTo(x-b.w*.86,b.y);
    o.lineTo(x+b.w*.8,b.y-b.hh*.12);o.lineTo(x+b.w,b.y+b.hh);o.closePath();
    const gr=o.createLinearGradient(x-b.w,0,x+b.w,0);
    gr.addColorStop(0,gv(.42));gr.addColorStop(.35,gv(.7));gr.addColorStop(.6,gv(.57));gr.addColorStop(1,gv(.34));
    o.fillStyle=gr;o.fill();
    o.strokeStyle=ga(.94,.34);o.lineWidth=1.2;
    o.beginPath();o.moveTo(x-b.w*.86,b.y);o.lineTo(x+b.w*.8,b.y-b.hh*.12);o.stroke();
    o.strokeStyle=ga(.3,.3);o.lineWidth=1;
    o.beginPath();o.moveTo(x-b.w*.2,b.y+2);o.lineTo(x-b.w*.1,b.y+b.hh);o.stroke()}
}
/* обсидиан */
function bSpire(o,vi){
  const R=srng(4701+vi*307),base=252,cx=75+(R()-.5)*12,h=150+R()*78,w=13+R()*8,lean=(R()-.5)*18;
  o.fillStyle='rgba(0,0,0,.3)';o.beginPath();o.ellipse(cx+4,base+2,w*2.2,w*.5,0,0,TAU);o.fill();
  const pts=[[cx-w,base],[cx-w*.66+lean*.35,base-h*.45],[cx-w*.22+lean,base-h*.86],
             [cx+lean*1.1,base-h],[cx+w*.34+lean,base-h*.8],[cx+w*.78+lean*.3,base-h*.4],[cx+w,base]];
  o.beginPath();pts.forEach((p,i)=>i?o.lineTo(p[0],p[1]):o.moveTo(p[0],p[1]));o.closePath();
  const gr=o.createLinearGradient(cx-w,0,cx+w,0);
  gr.addColorStop(0,gv(.06));gr.addColorStop(.42,gv(.16));gr.addColorStop(.62,gv(.11));gr.addColorStop(1,gv(.05));
  o.fillStyle=gr;o.fill();
  o.strokeStyle=ga(.8,.5);o.lineWidth=1.6;
  o.beginPath();o.moveTo(cx-w*.62,base-6);o.lineTo(cx-w*.2+lean,base-h*.84);o.lineTo(cx+lean*1.05,base-h+3);o.stroke();
  o.strokeStyle=ga(.56,.22);o.lineWidth=1;
  o.beginPath();o.moveTo(cx+w*.5,base-10);o.lineTo(cx+w*.3+lean,base-h*.72);o.stroke();
  o.strokeStyle=ga(.42,.16);o.lineWidth=.9;
  for(let i=0;i<4;i++){const y=base-h*(.2+i*.18);
    o.beginPath();o.moveTo(cx-w*.7,y);o.quadraticCurveTo(cx,y-8,cx+w*.7,y+3);o.stroke()}
}
/* чужое растение-фонарик */
function geoLumen(vi){
  const R=srng(1501+vi*331);
  const base=250,cx=100+(R()-.5)*12,n=3+(R()*3|0),stalks=[],pods=[];
  for(let i=0;i<n;i++){
    const u=(i+.5)/n,x0=cx+(u-.5)*32,h=88+R()*118,lean=(R()-.5)*46;
    const tipX=x0+lean,tipY=base-h;
    stalks.push({x0,x1:tipX,y1:tipY,bend:(R()-.5)*26,w:3.2+R()*2.2});
    pods.push({x:tipX,y:tipY-9-R()*8,rx:6.5+R()*4.5,ry:12+R()*9,ang:(R()-.5)*.55})}
  const leaves=[],nl=2+(R()*3|0);
  for(let i=0;i<nl;i++){const s=R()<.5?-1:1;
    leaves.push({x0:cx+(R()-.5)*16,len:44+R()*54,ang:-Math.PI/2+s*(.5+R()*.7),w:5+R()*4,bend:s*(14+R()*20)})}
  const fil=[],nf=4+(R()*5|0);
  for(let i=0;i<nf;i++)fil.push({x:cx+(R()-.5)*74,y:base-40-R()*150,l:8+R()*16,a:-Math.PI/2+(R()-.5)*1.6});
  return{base,cx,stalks,pods,leaves,fil,seed:1501+vi*331};
}
function bLumen(o,vi){
  const G=geo('lum',vi,geoLumen);
  const{base,cx,stalks,pods,leaves,fil}=G;
  o.lineCap='round';o.lineJoin='round';
  o.fillStyle='rgba(0,0,0,.22)';o.beginPath();o.ellipse(cx+4,base+2,26,6,0,0,TAU);o.fill();
  for(const l of leaves){
    const x1=l.x0+Math.cos(l.ang)*l.len,y1=base+Math.sin(l.ang)*l.len;
    o.strokeStyle=ga(.28,.85);limb(o,l.x0,base,x1,y1,l.w,l.w*.2,l.bend,7);
    o.strokeStyle=ga(.64,.2);limb(o,l.x0-1,base-1,x1-1,y1-1,l.w*.32,l.w*.1,l.bend,7)}
  for(const s of stalks){
    o.strokeStyle=gv(.28);limb(o,s.x0,base,s.x1,s.y1,s.w,s.w*.5,s.bend,8);
    o.strokeStyle=ga(.68,.22);limb(o,s.x0-.9,base-1,s.x1-.9,s.y1-1,s.w*.32,s.w*.16,s.bend,8)}
  for(const p of pods){
    o.save();o.translate(p.x,p.y);o.rotate(p.ang);
    const gr=o.createRadialGradient(0,-p.ry*.14,0,0,0,p.ry*1.16);
    gr.addColorStop(0,gv(.88));gr.addColorStop(.32,gv(.56));gr.addColorStop(.72,gv(.32));gr.addColorStop(1,gv(.18));
    o.fillStyle=gr;o.beginPath();o.ellipse(0,0,p.rx,p.ry,0,0,TAU);o.fill();
    o.strokeStyle=ga(.92,.28);o.lineWidth=.9;
    for(let i=-2;i<=2;i++){o.beginPath();o.moveTo(i*p.rx*.34,p.ry*.86);
      o.quadraticCurveTo(i*p.rx*.52,0,i*p.rx*.24,-p.ry*.88);o.stroke()}
    o.fillStyle=ga(.96,.46);o.beginPath();o.ellipse(0,-p.ry*.06,p.rx*.34,p.ry*.48,0,0,TAU);o.fill();
    o.strokeStyle=ga(.14,.42);o.lineWidth=1;o.beginPath();o.ellipse(0,0,p.rx,p.ry,0,0,TAU);o.stroke();
    o.restore()}
  o.strokeStyle=ga(.38,.6);o.lineWidth=.8;
  for(const f of fil){
    const x1=f.x+Math.cos(f.a)*f.l,y1=f.y+Math.sin(f.a)*f.l;
    o.beginPath();o.moveTo(f.x,f.y);o.quadraticCurveTo((f.x+x1)/2+3,(f.y+y1)/2,x1,y1);o.stroke();
    o.fillStyle=ga(.94,.55);o.beginPath();o.arc(x1,y1,1.5,0,TAU);o.fill()}
}
function postLumen(q,vi){
  const G=geo('lum',vi,geoLumen);
  q.save();q.globalCompositeOperation='source-atop';
  q.fillStyle='rgba(26,54,62,.22)';q.fillRect(0,0,200,260);
  q.globalCompositeOperation='source-over';q.fillStyle='rgba(0,0,0,.24)';
  q.beginPath();q.ellipse(G.cx,G.base-2,24,5.5,0,0,TAU);q.fill();q.restore();
}
/* гейзерит */
function bSinter(o,vi){
  const R=srng(4101+vi*457),base=172,cx=110+(R()-.5)*16;
  o.fillStyle='rgba(0,0,0,.2)';o.beginPath();o.ellipse(cx+5,base+2,74,10,0,0,TAU);o.fill();
  let w=62+R()*14,y=base;const tiers=4+(R()*3|0);
  for(let i=0;i<tiers;i++){
    const hh=13+R()*11;
    o.beginPath();o.moveTo(cx-w,y);
    o.quadraticCurveTo(cx-w*.5,y-hh*1.3,cx,y-hh*1.15);
    o.quadraticCurveTo(cx+w*.5,y-hh*1.3,cx+w,y);
    o.quadraticCurveTo(cx,y+hh*.5,cx-w,y);o.closePath();
    const gr=o.createLinearGradient(0,y-hh*1.3,0,y+hh*.5);
    gr.addColorStop(0,gv(.76));gr.addColorStop(.5,gv(.56));gr.addColorStop(1,gv(.33));
    o.fillStyle=gr;o.fill();
    o.strokeStyle=ga(.94,.38);o.lineWidth=1.4;
    o.beginPath();o.moveTo(cx-w,y);o.quadraticCurveTo(cx-w*.5,y-hh*1.3,cx,y-hh*1.15);
    o.quadraticCurveTo(cx+w*.5,y-hh*1.3,cx+w,y);o.stroke();
    y-=hh*.86;w*=.76+R()*.08}
  o.fillStyle=ga(.16,.85);o.beginPath();o.ellipse(cx,y+2,w*.5,w*.22,0,0,TAU);o.fill();
  o.strokeStyle=ga(.82,.3);o.lineWidth=1.2;o.beginPath();o.ellipse(cx,y+2,w*.5,w*.22,0,0,TAU);o.stroke();
  o.strokeStyle=ga(.88,.2);o.lineWidth=1.6;
  for(let i=0;i<9;i++){const x=cx-56+i*14;
    o.beginPath();o.moveTo(x,base-4);o.quadraticCurveTo(x+2,base-22,x-1,base-40);o.stroke()}
}
/* магнитные иглы */
function bFerro(o,vi){
  const R=srng(7301+vi*433),base=192,cx=90+(R()-.5)*14;
  o.lineCap='round';
  o.fillStyle='rgba(0,0,0,.28)';o.beginPath();o.ellipse(cx+4,base+2,34,8,0,0,TAU);o.fill();
  o.fillStyle=gv(.15);o.beginPath();o.ellipse(cx,base-4,22,9,0,0,TAU);o.fill();
  const field=-Math.PI/2+(R()-.5)*.5,n=13+(R()*9|0);
  for(let i=0;i<n;i++){
    const u=i/(n-1),a=field+(u-.5)*2.1+(R()-.5)*.12,L=34+R()*96*(1-Math.abs(u-.5)*.7);
    const x0=cx+(u-.5)*30,y0=base-6-Math.abs(u-.5)*6;
    const x1=x0+Math.cos(a)*L,y1=y0+Math.sin(a)*L;
    o.strokeStyle=gv(.12);o.lineWidth=2.6+R()*1.6;
    o.beginPath();o.moveTo(x0,y0);o.lineTo(x1,y1);o.stroke();
    o.strokeStyle=ga(.8,.4);o.lineWidth=.9;
    o.beginPath();o.moveTo(x0-.8,y0);o.lineTo(x1-.8,y1);o.stroke();
    o.fillStyle=ga(.88,.5);o.beginPath();o.arc(x1,y1,1.3,0,TAU);o.fill()}
}
/* солерос */
function bGlasswort(o,vi){
  const R=srng(2901+vi*419),base=172,cx=80+(R()-.5)*12;
  o.lineCap='round';o.lineJoin='round';
  o.fillStyle='rgba(0,0,0,.2)';o.beginPath();o.ellipse(cx+3,base+2,26,6,0,0,TAU);o.fill();
  const seg=(x,y,ang,len,w,d)=>{
    const x1=x+Math.cos(ang)*len,y1=y+Math.sin(ang)*len;
    o.strokeStyle=gv(.44+d*.06);o.lineWidth=w;
    o.beginPath();o.moveTo(x,y);o.lineTo(x1,y1);o.stroke();
    o.strokeStyle=ga(.74,.28);o.lineWidth=w*.32;
    o.beginPath();o.moveTo(x-w*.2,y);o.lineTo(x1-w*.2,y1);o.stroke();
    if(d>=3||len<7)return;
    const n=d===0?3:2;
    for(let i=0;i<n;i++)seg(x1,y1,ang+(i-(n-1)/2)*.46+(R()-.5)*.16,len*.78,w*.82,d+1)};
  const nb=2+(R()*2|0);
  for(let i=0;i<nb;i++)seg(cx+(i-(nb-1)/2)*10,base,-Math.PI/2+(i-(nb-1)/2)*.2,26+R()*12,7+R()*3,0);
}
/* окаменелое дерево */
function bPetrified(o,vi){
  const R=srng(9301+vi*359),base=152;
  o.fillStyle='rgba(0,0,0,.24)';o.beginPath();o.ellipse(120,base+2,96,10,0,0,TAU);o.fill();
  const y0=base-16-R()*10,y1=base-30-R()*14,x0=26,x1=198,w0=16+R()*7,w1=11+R()*6;
  o.beginPath();o.moveTo(x0,y0-w0);o.lineTo(x1,y1-w1);o.lineTo(x1,y1+w1);o.lineTo(x0,y0+w0);o.closePath();
  const lg=o.createLinearGradient(0,y0-w0,0,y0+w0);
  lg.addColorStop(0,gv(.54));lg.addColorStop(.4,gv(.4));lg.addColorStop(1,gv(.2));
  o.fillStyle=lg;o.fill();
  o.strokeStyle=ga(.22,.3);o.lineWidth=1.4;
  for(let i=0;i<12;i++){const u=i/11,x=x0+(x1-x0)*u,y=y0+(y1-y0)*u,w=w0+(w1-w0)*u;
    o.beginPath();o.moveTo(x,y-w);o.lineTo(x+2,y+w);o.stroke()}
  o.fillStyle=gv(.62);o.beginPath();o.ellipse(x1,y1,w1*.55,w1,0,0,TAU);o.fill();
  for(let i=5;i>=1;i--){o.strokeStyle=ga(i%2?.3:.68,.5);o.lineWidth=1.2;
    o.beginPath();o.ellipse(x1,y1,w1*.55*i/5.5,w1*i/5.5,0,0,TAU);o.stroke()}
  o.fillStyle=ga(.24,.7);o.beginPath();o.ellipse(x1,y1,1.6,2.4,0,0,TAU);o.fill();
  const sx2=46+R()*28,sh=30+R()*22,sw=13+R()*6;
  o.fillStyle=gv(.34);
  o.beginPath();o.moveTo(sx2-sw,base);o.lineTo(sx2-sw*.8,base-sh);o.lineTo(sx2+sw*.8,base-sh-3);
  o.lineTo(sx2+sw,base);o.closePath();o.fill();
  o.fillStyle=gv(.6);o.beginPath();o.ellipse(sx2,base-sh-1,sw*.8,sw*.34,0,0,TAU);o.fill();
  for(let i=3;i>=1;i--){o.strokeStyle=ga(.3,.45);o.lineWidth=1;
    o.beginPath();o.ellipse(sx2,base-sh-1,sw*.8*i/3.4,sw*.34*i/3.4,0,0,TAU);o.stroke()}
  for(let i=0;i<8;i++){const x=22+R()*196,y=base-2-R()*6,r=3+R()*7;
    o.fillStyle=ga(.34+R()*.28,.85);o.beginPath();
    o.moveTo(x-r,y);o.lineTo(x-r*.3,y-r);o.lineTo(x+r*.8,y-r*.4);o.lineTo(x+r,y);o.closePath();o.fill()}
}
/* хвощ */
function bHorsetail(o,vi){
  const R=srng(6101+vi*389),base=252;
  o.lineCap='round';
  o.fillStyle='rgba(0,0,0,.22)';o.beginPath();o.ellipse(88,base+2,40,7,0,0,TAU);o.fill();
  const n=4+(R()*3|0);
  for(let s=0;s<n;s++){
    const bx=34+(n>1?s*(102/(n-1)):50)+(R()-.5)*10,h=120+R()*108,lean=(R()-.5)*16,w=3.2+R()*1.8;
    const segs=7+(R()*5|0);
    o.strokeStyle=gv(.36);o.lineWidth=w;
    o.beginPath();o.moveTo(bx,base);o.quadraticCurveTo(bx+lean*.4,base-h*.5,bx+lean,base-h);o.stroke();
    for(let i=1;i<=segs;i++){
      const u=i/segs,x=bx+lean*u*u,y=base-h*u;
      o.strokeStyle=ga(.2,.5);o.lineWidth=w*1.25;
      o.beginPath();o.moveTo(x-w*.7,y);o.lineTo(x+w*.7,y);o.stroke();
      if(i<segs){const bl=(1-u)*22+6;
        o.strokeStyle=ga(.44,.85);o.lineWidth=1.1;
        for(let k=-3;k<=3;k++){if(!k)continue;
          const dx=k/3*bl,dy=bl*.34+Math.abs(k)*1.6;
          o.beginPath();o.moveTo(x,y);o.quadraticCurveTo(x+dx*.6,y+dy*.3,x+dx,y+dy);o.stroke()}}}
    o.fillStyle=ga(.58,.9);o.beginPath();o.ellipse(bx+lean,base-h-5,w*1.1,7,0,0,TAU);o.fill()}
  shade(o,170,260,150,252,.35);
}
/* базальтовые органы */
function bBasalt(o,vi){
  const R=srng(11701+vi*463),base=246,cx=100+(R()-.5)*12;
  o.lineJoin='round';
  o.fillStyle='rgba(0,0,0,.28)';o.beginPath();o.ellipse(cx+5,base+2,66,10,0,0,TAU);o.fill();
  const cols=[],n=5+(R()*4|0);
  for(let i=0;i<n;i++){const u=(i+.5)/n,x=cx+(u-.5)*128+(R()-.5)*8;
    cols.push({x,w:11+R()*7,h:60+R()*150*(1-Math.abs(u-.5)*.75)})}
  cols.sort((a,b)=>a.h-b.h);
  for(const c of cols){
    const y=base-c.h,hw=c.w;
    o.beginPath();
    o.moveTo(c.x-hw,base);o.lineTo(c.x-hw,y+hw*.42);o.lineTo(c.x-hw*.5,y);
    o.lineTo(c.x+hw*.5,y);o.lineTo(c.x+hw,y+hw*.42);o.lineTo(c.x+hw,base);o.closePath();
    const gr=o.createLinearGradient(c.x-hw,0,c.x+hw,0);
    gr.addColorStop(0,gv(.10));gr.addColorStop(.34,gv(.24));gr.addColorStop(.55,gv(.19));gr.addColorStop(1,gv(.08));
    o.fillStyle=gr;o.fill();
    o.beginPath();o.moveTo(c.x-hw,y+hw*.42);o.lineTo(c.x-hw*.5,y);
    o.lineTo(c.x+hw*.5,y);o.lineTo(c.x+hw,y+hw*.42);o.lineTo(c.x+hw*.5,y+hw*.86);
    o.lineTo(c.x-hw*.5,y+hw*.86);o.closePath();
    o.fillStyle=gv(.34);o.fill();
    o.strokeStyle=ga(.62,.28);o.lineWidth=1;
    o.beginPath();o.moveTo(c.x-hw*.5,y);o.lineTo(c.x+hw*.5,y);o.stroke();
    o.strokeStyle=ga(.05,.5);o.lineWidth=1.1;
    o.beginPath();o.moveTo(c.x-hw*.5,y+hw*.86);o.lineTo(c.x-hw*.5,base);o.stroke();
    o.beginPath();o.moveTo(c.x+hw*.5,y+hw*.86);o.lineTo(c.x+hw*.5,base);o.stroke();
    o.strokeStyle=ga(.5,.14);o.lineWidth=.8;
    for(let k=1;k<4;k++){const yy=y+hw*.86+(base-y-hw*.86)*k/4;
      o.beginPath();o.moveTo(c.x-hw,yy);o.lineTo(c.x+hw,yy+1.5);o.stroke()}}
}

/* ═══════════ НОВЫЕ РАСТЕНИЯ ═══════════ */

/* КОСТЯНЫЕ ДУГИ —半захороненная грудная клетка: позвонки и рёбра */
function bBone(o,vi){
  const R=srng(13101+vi*479),base=172,cx=110+(R()-.5)*12;
  o.lineCap='round';
  o.fillStyle='rgba(0,0,0,.22)';o.beginPath();o.ellipse(cx+4,base+2,82,9,0,0,TAU);o.fill();
  const n=7+(R()*4|0);
  for(let i=0;i<n;i++){
    const u=i/(n-1),x=cx+(u-.5)*148,y=base-5-Math.sin(u*Math.PI)*3,sp=(u-.5)*2;
    if(i>0&&i<n-1){
      const broken=R()<.2;
      const h=(38+Math.sin(u*Math.PI)*66+R()*14)*(broken?.42:1);
      for(const s of[-1,1]){
        const bend=s*(28+R()*12),x1=x+bend+sp*9,y1=y-h;
        o.strokeStyle=gv(.60);o.lineWidth=Math.max(1.6,4.6-Math.abs(sp)*1.5);
        o.beginPath();o.moveTo(x,y-2);
        o.quadraticCurveTo(x+bend*1.15,y-h*.62,x1,y1);o.stroke();
        o.strokeStyle=ga(.88,.32);o.lineWidth=1.4;
        o.beginPath();o.moveTo(x-1.2,y-3);
        o.quadraticCurveTo(x+bend*1.15-1.2,y-h*.62-1,x1-1.2,y1-1);o.stroke();
        o.strokeStyle=ga(.24,.3);o.lineWidth=1;
        o.beginPath();o.moveTo(x+1.4,y-2);
        o.quadraticCurveTo(x+bend*1.15+1.4,y-h*.62+1,x1+1.4,y1+1);o.stroke();
        o.fillStyle=gv(.74);o.beginPath();o.arc(x1,y1,2.5,0,TAU);o.fill();
        o.fillStyle=ga(.3,.4);o.beginPath();o.arc(x1+.8,y1+.8,1.2,0,TAU);o.fill();
      }
    }
    o.fillStyle=gv(.58);o.beginPath();o.ellipse(x,y,7.2,5.2,0,0,TAU);o.fill();
    o.fillStyle=gv(.76);o.beginPath();o.ellipse(x-1.4,y-1.4,4.2,2.6,0,0,TAU);o.fill();
    o.fillStyle=ga(.28,.55);o.beginPath();o.ellipse(x,y+2,5.4,2.2,0,0,TAU);o.fill();
    o.strokeStyle=ga(.2,.35);o.lineWidth=.8;
    o.beginPath();o.moveTo(x-3,y-3.4);o.lineTo(x+2.4,y+2.6);o.stroke();
  }
  for(let i=0;i<7;i++){
    const x=cx+(R()-.5)*168,y=base-1-R()*5,l=6+R()*13,a=(R()-.5)*1.2;
    o.strokeStyle=gv(.55);o.lineWidth=2.2;
    o.beginPath();o.moveTo(x,y);o.lineTo(x+Math.cos(a)*l,y-Math.abs(Math.sin(a))*3);o.stroke();
    o.fillStyle=gv(.7);o.beginPath();o.arc(x,y,1.8,0,TAU);o.fill();
  }
  shade(o,220,180,base-40,base+4,.3);
}

/* ДРЕВОВИДНЫЙ ПАПОРОТНИК — рубчатый ствол и корона поникающих вай */
function bFern(o,vi){
  const R=srng(14201+vi*487),base=232,cx=120+(R()-.5)*10,th=100+R()*26,tw=8.5+R()*3.5;
  o.lineCap='round';
  o.fillStyle='rgba(0,0,0,.24)';o.beginPath();o.ellipse(cx+5,base+2,tw*3,tw*.8,0,0,TAU);o.fill();
  const tg=o.createLinearGradient(cx-tw,0,cx+tw,0);
  tg.addColorStop(0,gv(.17));tg.addColorStop(.38,gv(.33));tg.addColorStop(.7,gv(.26));tg.addColorStop(1,gv(.14));
  o.fillStyle=tg;
  o.beginPath();o.moveTo(cx-tw*1.35,base);
  o.quadraticCurveTo(cx-tw*.95,(base+base-th)/2,cx-tw*.66,base-th);
  o.lineTo(cx+tw*.66,base-th);
  o.quadraticCurveTo(cx+tw*.98,(base+base-th)/2,cx+tw*1.4,base);o.closePath();o.fill();
  o.strokeStyle=ga(.5,.22);o.lineWidth=1.1;
  for(let r2=0;r2<9;r2++){
    const y=base-8-r2*(th-12)/9;
    for(let c2=-1;c2<=1;c2++){
      const x=cx+c2*tw*.55;
      o.beginPath();o.moveTo(x-2.6,y);o.lineTo(x,y-3.2);o.lineTo(x+2.6,y);o.lineTo(x,y+3.2);o.closePath();o.stroke();
    }
  }
  const nf=8+(R()*4|0),y0=base-th;
  for(let i=0;i<nf;i++){
    const a=-Math.PI/2+(i-(nf-1)/2)*(2.05/nf)+(R()-.5)*.14;
    const L=62+R()*44,droop=.45+R()*.55;
    const x1=cx+Math.cos(a)*L,y1=y0+Math.sin(a)*L+L*droop*.44;
    const mx=(cx+x1)/2,my=Math.min(y0,y1)-16-R()*14;
    o.strokeStyle=gv(.38);o.lineWidth=2.4;
    o.beginPath();o.moveTo(cx,y0);o.quadraticCurveTo(mx,my,x1,y1);o.stroke();
    for(let k=1;k<=12;k++){
      const t=k/12,it=1-t;
      const px=it*it*cx+2*it*t*mx+t*t*x1,py=it*it*y0+2*it*t*my+t*t*y1;
      const dx=2*it*(mx-cx)+2*t*(x1-mx),dy=2*it*(my-y0)+2*t*(y1-my);
      const dl=Math.hypot(dx,dy)||1,ux=dx/dl,uy=dy/dl,nx=-uy,ny=ux;
      const pl=(1-t*.7)*13+3;
      o.strokeStyle=ga(.44+.14*(1-t),.92);o.lineWidth=1.5;
      for(const s of[-1,1]){
        o.beginPath();o.moveTo(px,py);
        o.quadraticCurveTo(px+nx*s*pl*.6+ux*pl*.28,py+ny*s*pl*.6+uy*pl*.28,
          px+nx*s*pl+ux*pl*.52,py+ny*s*pl+uy*pl*.52);o.stroke();
      }
    }
    o.fillStyle=ga(.6,.5);o.beginPath();o.arc(x1,y1,1.8,0,TAU);o.fill();
  }
  shade(o,240,240,base-46,base+4,.34);
}

/* ЯНТАРНОЕ ДЕРЕВО — тёмный ствол и полупрозрачные натёки смолы */
function geoAmber(vi){
  const R=srng(15301+vi*491);
  const base=242,cx=110+(R()-.5)*10,th=116+R()*24;
  const branches=[],blobs=[];
  const nb=3+(R()*3|0);
  for(let i=0;i<nb;i++){
    const u=(i+.5)/nb,a=-Math.PI/2+(u-.5)*1.55,L=32+R()*30;
    const x1=cx+Math.cos(a)*L,y1=base-th+Math.sin(a)*L;
    branches.push({x1,y1,bend:(R()-.5)*12,w:4+R()*2.4});
    const nbl=1+(R()*2|0);
    for(let k=0;k<nbl;k++){
      const t=.42+R()*.58;
      blobs.push({x:cx+(x1-cx)*t+(R()-.5)*7,y:base-th+(y1-(base-th))*t+7+R()*11,
        rx:5+R()*4.5,ry:8+R()*7.5})}
  }
  const drips=[],nd=3+(R()*3|0);
  for(let i=0;i<nd;i++)drips.push({x:cx+(R()-.5)*15,y:base-th+22+R()*(th-46),rx:3.4+R()*2.8,ry:7+R()*8});
  return{base,cx,th,branches,blobs,drips,seed:15301+vi*491};
}
function bAmber(o,vi){
  const G=geo('amb',vi,geoAmber),R=srng(G.seed+23);
  const{base,cx,th,branches,blobs,drips}=G;
  o.lineCap='round';o.lineJoin='round';
  o.fillStyle='rgba(0,0,0,.26)';o.beginPath();o.ellipse(cx+5,base+2,30,7,0,0,TAU);o.fill();
  const tw=8.5;
  const tg=o.createLinearGradient(cx-tw,0,cx+tw,0);
  tg.addColorStop(0,gv(.13));tg.addColorStop(.4,gv(.28));tg.addColorStop(.72,gv(.21));tg.addColorStop(1,gv(.11));
  o.fillStyle=tg;
  o.beginPath();o.moveTo(cx-tw*1.5,base);
  o.quadraticCurveTo(cx-tw*.9,(base+base-th)/2,cx-tw*.55,base-th);
  o.lineTo(cx+tw*.55,base-th);
  o.quadraticCurveTo(cx+tw*.95,(base+base-th)/2,cx+tw*1.55,base);o.closePath();o.fill();
  o.strokeStyle=gv(.19);
  for(const b of branches)limb(o,cx,base-th+3,b.x1,b.y1,b.w,b.w*.4,b.bend,6);
  o.strokeStyle=ga(.44,.18);o.lineWidth=.9;
  for(let i=0;i<5;i++){const x=cx-tw+i*tw*.5;
    o.beginPath();o.moveTo(x,base-3);o.quadraticCurveTo(x+1.5,(base+base-th)/2,x,base-th+4);o.stroke()}
  const resin=(p,k)=>{
    const gr=o.createRadialGradient(p.x-p.rx*.3,p.y-p.ry*.32,0,p.x,p.y,p.ry*1.15);
    gr.addColorStop(0,gv(.9));gr.addColorStop(.34,gv(.66));gr.addColorStop(.74,gv(.44));gr.addColorStop(1,gv(.26));
    o.fillStyle=gr;
    o.beginPath();
    o.moveTo(p.x,p.y-p.ry*1.25);
    o.quadraticCurveTo(p.x+p.rx,p.y-p.ry*.3,p.x+p.rx*.92,p.y+p.ry*.35);
    o.quadraticCurveTo(p.x,p.y+p.ry*1.2,p.x-p.rx*.92,p.y+p.ry*.35);
    o.quadraticCurveTo(p.x-p.rx,p.y-p.ry*.3,p.x,p.y-p.ry*1.25);
    o.closePath();o.fill();
    o.fillStyle=ga(.97,.5*k);o.beginPath();o.ellipse(p.x-p.rx*.3,p.y-p.ry*.34,p.rx*.26,p.ry*.3,-.4,0,TAU);o.fill();
    o.strokeStyle=ga(.2,.34);o.lineWidth=.9;
    o.beginPath();o.ellipse(p.x,p.y,p.rx*.94,p.ry*.98,0,0,TAU);o.stroke();
  };
  for(const p of blobs)resin(p,1);
  for(const p of drips)resin(p,.7);
  o.fillStyle=ga(.6,.55);o.beginPath();o.ellipse(cx+3,base-2,17,5,0,0,TAU);o.fill();
  o.fillStyle=ga(.9,.3);o.beginPath();o.ellipse(cx-1,base-3.4,7,2.2,0,0,TAU);o.fill();
  for(let i=0;i<5;i++){const x=cx+(R()-.5)*40,y=base-1-R()*4;
    o.fillStyle=ga(.72,.6);o.beginPath();o.ellipse(x,y,2+R()*2.4,1.4+R()*1.4,0,0,TAU);o.fill()}
}
function postAmber(q,vi){
  const G=geo('amb',vi,geoAmber);
  q.save();q.globalCompositeOperation='source-atop';
  q.fillStyle='rgba(52,34,14,.2)';q.fillRect(0,0,220,250);
  q.globalCompositeOperation='source-over';q.fillStyle='rgba(0,0,0,.24)';
  q.beginPath();q.ellipse(G.cx,G.base-2,24,5,0,0,TAU);q.fill();q.restore();
}

/* ГИПСОВАЯ РОЗА — веер плоских кристаллических лепестков */
function bGypsum(o,vi){
  const R=srng(16401+vi*499),base=162;
  o.lineJoin='round';
  o.fillStyle='rgba(0,0,0,.2)';o.beginPath();o.ellipse(102,base+2,76,9,0,0,TAU);o.fill();
  const roses=[{x:100+(R()-.5)*10,y:base-24,r:42+R()*8,n:9},
               {x:48+(R()-.5)*8,y:base-13,r:24+R()*6,n:7},
               {x:152+(R()-.5)*8,y:base-15,r:28+R()*6,n:8}];
  roses.sort((a,b)=>a.r-b.r);
  for(const rs of roses){
    for(let i=0;i<rs.n;i++){
      const a=-Math.PI*(.07+.86*(i/(rs.n-1)))+(R()-.5)*.1;
      const L=rs.r*(.68+R()*.5),w=rs.r*.17;
      const tx=rs.x+Math.cos(a)*L,ty=rs.y+Math.sin(a)*L;
      const nx=-Math.sin(a),ny=Math.cos(a),ux=Math.cos(a),uy=Math.sin(a);
      o.beginPath();
      o.moveTo(rs.x+nx*w*.28,rs.y+ny*w*.28);
      o.lineTo(tx+nx*w-ux*2,ty+ny*w-uy*2);
      o.lineTo(tx+nx*w*.35+ux*2,ty+ny*w*.35+uy*2);
      o.lineTo(tx-nx*w*.35+ux*2,ty-ny*w*.35+uy*2);
      o.lineTo(tx-nx*w-ux*2,ty-ny*w-uy*2);
      o.lineTo(rs.x-nx*w*.28,rs.y-ny*w*.28);
      o.closePath();
      const gr=o.createLinearGradient(rs.x+nx*w,rs.y+ny*w,rs.x-nx*w,rs.y-ny*w);
      gr.addColorStop(0,gv(.82));gr.addColorStop(.4,gv(.64));gr.addColorStop(.72,gv(.5));gr.addColorStop(1,gv(.34));
      o.fillStyle=gr;o.fill();
      o.strokeStyle=ga(.94,.34);o.lineWidth=1;
      o.beginPath();o.moveTo(rs.x+nx*w*.2,rs.y+ny*w*.2);o.lineTo(tx+nx*w*.8,ty+ny*w*.8);o.stroke();
      o.strokeStyle=ga(.28,.3);o.lineWidth=.9;
      o.beginPath();o.moveTo(tx+nx*w-ux*2,ty+ny*w-uy*2);o.lineTo(tx-nx*w-ux*2,ty-ny*w-uy*2);o.stroke();
    }
    o.fillStyle=ga(.44,.8);o.beginPath();o.ellipse(rs.x,rs.y,rs.r*.2,rs.r*.12,0,0,TAU);o.fill();
  }
  for(let i=0;i<9;i++){const x=24+R()*156,y=base-1-R()*5,r=2.5+R()*5;
    o.fillStyle=ga(.6+R()*.24,.85);
    o.beginPath();o.moveTo(x-r,y);o.lineTo(x-r*.2,y-r*.9);o.lineTo(x+r*.7,y-r*.3);o.lineTo(x+r,y);o.closePath();o.fill()}
  shade(o,200,170,base-30,base+4,.26);
}

/* ФУЛЬГУРИТ — спёкшаяся стеклянная труба с ветвями и открытым устьем */
function bFulgurite(o,vi){
  const R=srng(17501+vi*503),base=242,cx=85+(R()-.5)*10,h=138+R()*68,w=8.5+R()*4.5;
  o.lineJoin='round';o.lineCap='round';
  o.fillStyle='rgba(0,0,0,.26)';o.beginPath();o.ellipse(cx+4,base+2,w*3,w*.7,0,0,TAU);o.fill();
  const segs=6,pts=[];
  for(let i=0;i<=segs;i++){
    const t=i/segs;
    pts.push({x:cx+(R()-.5)*13*t+Math.sin(t*4.2)*5,y:base-h*t,w:w*(1-t*.42)});
  }
  const tube=(arr)=>{
    o.beginPath();
    o.moveTo(arr[0].x-arr[0].w,arr[0].y);
    for(let i=1;i<arr.length;i++)o.lineTo(arr[i].x-arr[i].w,arr[i].y);
    for(let i=arr.length-1;i>=0;i--)o.lineTo(arr[i].x+arr[i].w,arr[i].y);
    o.closePath();
  };
  tube(pts);
  const gr=o.createLinearGradient(cx-w,0,cx+w,0);
  gr.addColorStop(0,gv(.2));gr.addColorStop(.32,gv(.42));gr.addColorStop(.52,gv(.56));
  gr.addColorStop(.72,gv(.34));gr.addColorStop(1,gv(.17));
  o.fillStyle=gr;o.fill();
  const nb=2+(R()*3|0);
  for(let i=0;i<nb;i++){
    const j=1+(R()*(segs-2)|0),p=pts[j],s=R()<.5?-1:1;
    const L=20+R()*34,arr=[{x:p.x,y:p.y,w:p.w*.72}];
    for(let k=1;k<=3;k++){const t=k/3;
      arr.push({x:p.x+s*L*t,y:p.y-L*t*(.7+R()*.3),w:p.w*.72*(1-t*.55)})}
    tube(arr);
    const bg=o.createLinearGradient(p.x,p.y,p.x+s*L,p.y-L);
    bg.addColorStop(0,gv(.36));bg.addColorStop(.5,gv(.48));bg.addColorStop(1,gv(.24));
    o.fillStyle=bg;o.fill();
    const tip=arr[arr.length-1];
    o.fillStyle=ga(.12,.85);o.beginPath();o.ellipse(tip.x,tip.y,tip.w*.8,tip.w*.4,0,0,TAU);o.fill();
    o.strokeStyle=ga(.86,.4);o.lineWidth=1;
    o.beginPath();o.ellipse(tip.x,tip.y,tip.w*.8,tip.w*.4,0,0,TAU);o.stroke();
  }
  const top=pts[segs];
  o.fillStyle=ga(.1,.9);o.beginPath();o.ellipse(top.x,top.y,top.w*.86,top.w*.42,0,0,TAU);o.fill();
  o.strokeStyle=ga(.92,.5);o.lineWidth=1.4;
  o.beginPath();o.ellipse(top.x,top.y,top.w*.86,top.w*.42,0,0,TAU);o.stroke();
  o.strokeStyle=ga(.9,.28);o.lineWidth=1.2;
  o.beginPath();o.moveTo(pts[0].x-pts[0].w*.42,base-4);
  for(let i=1;i<=segs;i++)o.lineTo(pts[i].x-pts[i].w*.42,pts[i].y);
  o.stroke();
  o.fillStyle=ga(.66,.2);
  for(let i=0;i<70;i++){
    const t=R(),j=Math.min(segs-1,Math.floor(t*segs)),f=t*segs-j;
    const p=pts[j],q=pts[j+1];
    const x=p.x+(q.x-p.x)*f+(R()-.5)*(p.w+(q.w-p.w)*f)*1.9;
    const y=p.y+(q.y-p.y)*f;
    o.beginPath();o.arc(x,y,.5+R()*.9,0,TAU);o.fill();
  }
  for(let i=0;i<6;i++){const x=cx+(R()-.5)*54,y=base-1-R()*4,r=2+R()*4;
    o.fillStyle=ga(.4+R()*.3,.8);
    o.beginPath();o.moveTo(x-r,y);o.lineTo(x,y-r);o.lineTo(x+r,y);o.closePath();o.fill()}
}

/* МИЦЕЛИЕВАЯ СЕТЬ — тяжи между светящимися узлами */
function geoMyco(vi){
  const R=srng(18601+vi*509),base=192,nodes=[],n=5+(R()*4|0);
  for(let i=0;i<n;i++){const u=(i+.5)/n;
    nodes.push({x:26+u*168+(R()-.5)*11,y:base-8-R()*52,r:4+R()*3.6})}
  const arcs=[];
  for(let i=0;i<n-1;i++){
    if(R()<.84)arcs.push({a:i,b:i+1,lift:15+R()*34});
    if(R()<.32&&i<n-2)arcs.push({a:i,b:i+2,lift:22+R()*38});
  }
  return{base,nodes,arcs,seed:18601+vi*509};
}
function bMyco(o,vi){
  const G=geo('myc',vi,geoMyco),R=srng(G.seed+31);
  const{base,nodes,arcs}=G;
  o.lineCap='round';
  o.fillStyle='rgba(0,0,0,.2)';o.beginPath();o.ellipse(110,base+2,88,8,0,0,TAU);o.fill();
  o.strokeStyle=ga(.34,.5);o.lineWidth=.8;
  for(let i=0;i<58;i++){
    const x=18+R()*184,y=base-1-R()*7,l=6+R()*20,a=-Math.PI/2+(R()-.5)*2.4;
    o.beginPath();o.moveTo(x,y);
    o.quadraticCurveTo(x+Math.cos(a)*l*.5+(R()-.5)*5,y+Math.sin(a)*l*.6,x+Math.cos(a)*l,y+Math.sin(a)*l);o.stroke();
  }
  for(const nd of nodes){
    o.strokeStyle=ga(.36,.7);o.lineWidth=1.6;
    o.beginPath();o.moveTo(nd.x,base-1);o.quadraticCurveTo(nd.x+(R()-.5)*8,(base+nd.y)/2,nd.x,nd.y);o.stroke();
  }
  for(const a of arcs){
    const p=nodes[a.a],q=nodes[a.b];
    const mx=(p.x+q.x)/2,my=Math.min(p.y,q.y)-a.lift;
    o.strokeStyle=gv(.4);o.lineWidth=2.6;
    o.beginPath();o.moveTo(p.x,p.y);o.quadraticCurveTo(mx,my,q.x,q.y);o.stroke();
    o.strokeStyle=ga(.72,.26);o.lineWidth=1;
    o.beginPath();o.moveTo(p.x-.9,p.y-1);o.quadraticCurveTo(mx-.9,my-1,q.x-.9,q.y-1);o.stroke();
    for(let k=1;k<6;k++){
      const t=k/6,it=1-t;
      const px=it*it*p.x+2*it*t*mx+t*t*q.x,py=it*it*p.y+2*it*t*my+t*t*q.y;
      o.strokeStyle=ga(.44,.55);o.lineWidth=.7;
      const l=4+R()*8,s=R()<.5?-1:1;
      o.beginPath();o.moveTo(px,py);o.lineTo(px+s*l*.5,py+l);o.stroke();
      o.fillStyle=ga(.86,.45);o.beginPath();o.arc(px,py,1,0,TAU);o.fill();
    }
  }
  for(const nd of nodes){
    const gr=o.createRadialGradient(nd.x-nd.r*.3,nd.y-nd.r*.35,0,nd.x,nd.y,nd.r*1.3);
    gr.addColorStop(0,gv(.94));gr.addColorStop(.36,gv(.62));gr.addColorStop(.76,gv(.36));gr.addColorStop(1,gv(.2));
    o.fillStyle=gr;o.beginPath();o.ellipse(nd.x,nd.y,nd.r,nd.r*1.12,0,0,TAU);o.fill();
    o.strokeStyle=ga(.16,.4);o.lineWidth=.9;
    o.beginPath();o.ellipse(nd.x,nd.y,nd.r,nd.r*1.12,0,0,TAU);o.stroke();
    o.fillStyle=ga(.98,.5);o.beginPath();o.arc(nd.x-nd.r*.26,nd.y-nd.r*.3,nd.r*.3,0,TAU);o.fill();
  }
  o.fillStyle=ga(.9,.4);
  for(let i=0;i<26;i++){const x=20+R()*180,y=base-6-R()*90;
    o.beginPath();o.arc(x,y,.6+R()*1,0,TAU);o.fill()}
}
function postMyco(q,vi){
  const G=geo('myc',vi,geoMyco);
  q.save();q.globalCompositeOperation='source-atop';
  q.fillStyle='rgba(28,44,52,.2)';q.fillRect(0,0,220,200);
  q.globalCompositeOperation='source-over';q.fillStyle='rgba(0,0,0,.22)';
  q.beginPath();q.ellipse(110,G.base-1,80,5,0,0,TAU);q.fill();q.restore();
}

/* ═══════════ РЕЕСТР РАСТЕНИЙ ═══════════ */
const plants=[
 {id:'round',   w:224,h:224,n:4,k:2,   draw:bRound,   trunk:trunkRound},
 {id:'pine',    w:150,h:224,n:3,k:2.2, draw:bPine,    trunk:q=>{q.fillStyle='#4a382a';q.fillRect(71,186,8,38)}},
 {id:'cypress', w:90, h:224,n:3,k:2.3, draw:bCyp},
 {id:'shrub',   w:256,h:128,n:4,k:.8,  draw:bShrub},
 {id:'acacia',  w:288,h:192,n:3,k:1.55,draw:bAcacia,  post:postAcacia},
 {id:'palm',    w:256,h:256,n:3,k:2.4, draw:bPalm,    trunk:trunkPalm},
 {id:'grass',   w:224,h:140,n:4,k:.42, draw:bGrass},
 {id:'scrub',   w:220,h:150,n:4,k:.5,  draw:bScrub},
 {id:'reeds',   w:180,h:240,n:3,k:.55, draw:bReeds},
 {id:'saguaro', w:152,h:272,n:4,k:1.35,draw:bSaguaro, post:postSaguaro},
 {id:'rocks',   w:240,h:150,n:4,k:.55, draw:bRocks,   groundTint:true},
 {id:'bamboo',  w:160,h:256,n:3,k:2.6, draw:bBamboo},
 {id:'sakura',  w:224,h:224,n:3,k:2,   draw:bSakura,  trunk:trunkRound},
 {id:'baobab',  w:272,h:232,n:3,k:1.9, draw:bBaobab,  post:postBaobab},
 {id:'birch',   w:180,h:240,n:3,k:1.9, draw:bBirch,   trunk:trunkBirch},
 {id:'joshua',  w:180,h:240,n:3,k:1.5, draw:bJoshua,  trunk:trunkJoshua},
 {id:'mangrove',w:220,h:240,n:3,k:1.7, draw:bMangrove,trunk:trunkMangrove},
 {id:'mushroom',w:200,h:240,n:3,k:1.6, draw:bMushroom,post:postMushroom,
   glow:{halo:{x:.5,y:.44,r:.60,a:1}}},
 {id:'crystal', w:180,h:240,n:3,k:1.7, draw:bCrystal},
 {id:'coral',   w:220,h:220,n:3,k:1.5, draw:bCoral,
   glow:{halo:{x:.5,y:.44,r:.60,a:1}}},
 {id:'charred', w:180,h:240,n:3,k:1.7, draw:bCharred},
 {id:'serac',   w:170,h:250,n:3,k:1.8, draw:bSerac},
 {id:'spire',   w:150,h:260,n:3,k:1.9, draw:bSpire},
 {id:'lumen',   w:200,h:260,n:3,k:1.5, draw:bLumen,   post:postLumen,
   glow:{core:{a:.40,alternate:true,
     anchors:vi=>geo('lum',vi,geoLumen).pods.map(p=>({x:p.x,y:p.y,r:p.ry*1.45}))},
     halo:{x:.5,y:.40,r:.44,a:.10}}},
 {id:'sinter',  w:220,h:180,n:3,k:1.1, draw:bSinter},
 {id:'ferro',   w:180,h:200,n:3,k:1.3, draw:bFerro},
 {id:'glasswort',w:160,h:180,n:3,k:1.1,draw:bGlasswort},
 {id:'petrified',w:240,h:160,n:3,k:.95,draw:bPetrified},
 {id:'horsetail',w:170,h:260,n:3,k:1.9,draw:bHorsetail},
 {id:'basalt',  w:200,h:256,n:3,k:1.6, draw:bBasalt},
 /* ── новые ── */
 {id:'bone',    w:220,h:180,n:3,k:.95, draw:bBone},
 {id:'fern',    w:240,h:240,n:3,k:1.8, draw:bFern},
 {id:'amber',   w:220,h:250,n:3,k:1.7, draw:bAmber,   post:postAmber,
   glow:{core:{a:.34,alternate:true,
     anchors:vi=>{const G=geo('amb',vi,geoAmber);
       return G.blobs.concat(G.drips).map(p=>({x:p.x,y:p.y,r:p.ry*1.35}))}},
     halo:{x:.5,y:.46,r:.48,a:.12}}},
 {id:'gypsum',  w:200,h:170,n:3,k:.85, draw:bGypsum},
 {id:'fulgurite',w:170,h:250,n:3,k:1.6,draw:bFulgurite},
 {id:'mycelium',w:220,h:200,n:3,k:1.05,draw:bMyco,    post:postMyco,
   glow:{core:{a:.32,alternate:true,
     anchors:vi=>geo('myc',vi,geoMyco).nodes.map(p=>({x:p.x,y:p.y,r:p.r*2.3}))},
     halo:{x:.5,y:.55,r:.46,a:.10}}}
];

/* ═══════════ БИОМЫ ═══════════
   relief — профиль поверхности, reliefAmp — сила рельефа,
   bandPow / bandJitter — распределение и неровность слоёв земли.        */
const biomes=[
{n:'Виноградники Ла-Манчи',plant:'round',bush:['shrub','grass','grass','scrub'],relief:'rolling',reliefAmp:.55,bandPow:1.6,bandJitter:.45,
 amp:1,fr:.3,sk1:[78,134,204],sk2:[200,222,240],far:[122,150,150],f1:[64,106,36],f2:[108,130,50],gr:[142,116,78],tr:[46,90,34],den:.5,dim:0,sun:.5,warm:0},
{n:'Выжженная степь',plant:'scrub',bush:['grass','grass','grass','scrub'],relief:'swell',reliefAmp:.30,bandPow:1.8,bandJitter:.3,
 amp:.6,sk1:[96,152,214],sk2:[232,228,208],far:[160,160,140],f1:[176,158,96],f2:[152,140,82],gr:[150,126,92],tr:[90,100,50],den:.12,dim:0,sun:.7,warm:.1},
{n:'Хвойный лес',plant:'pine',bush:['shrub','shrub','grass','scrub'],relief:'hills',reliefAmp:.70,bandPow:1.55,bandJitter:.5,
 amp:1.1,sk1:[112,130,150],sk2:[196,204,208],far:[96,116,118],f1:[42,72,46],f2:[58,84,50],gr:[96,92,80],tr:[24,56,38],den:1,dim:.1,sun:.1,warm:0},
{n:'Золотая осень',plant:'round',bush:['shrub','grass','scrub'],relief:'rolling',reliefAmp:.62,bandPow:1.6,bandJitter:.45,
 amp:1.3,sk1:[124,146,190],sk2:[248,214,170],far:[150,130,120],f1:[156,112,50],f2:[120,98,46],gr:[128,100,70],tr:[176,92,30],den:.6,dim:.05,sun:.8,warm:.4},
{n:'Лавандовые поля',plant:'cypress',bush:['grass','grass','scrub'],relief:'swell',reliefAmp:.34,bandPow:1.75,bandJitter:.32,fp:1,
 amp:.9,sk1:[58,66,128],sk2:[255,168,108],far:[110,84,110],f1:[96,72,116],f2:[70,70,90],gr:[96,76,84],tr:[30,34,44],den:.45,dim:.3,sun:1,warm:.8},
{n:'Рассвет над холмами',plant:'round',bush:['shrub','grass','grass'],relief:'hills',reliefAmp:.85,bandPow:1.5,bandJitter:.5,
 amp:1.5,sk1:[96,114,176],sk2:[255,196,156],far:[120,110,140],f1:[84,108,68],f2:[110,116,70],gr:[120,104,86],tr:[44,76,48],den:.5,dim:.12,sun:.9,warm:.5},
{n:'Пустыня',plant:'scrub',bush:['scrub','scrub','rocks','grass'],relief:'dunes',reliefAmp:.55,bandPow:1.5,bandJitter:.55,
 amp:.5,sk1:[70,140,215],sk2:[240,225,190],far:[200,170,130],f1:[214,176,118],f2:[196,156,100],gr:[200,166,112],tr:[120,110,60],den:.06,dim:0,sun:1,warm:.15},
{n:'Саванна',plant:'acacia',bush:['grass','grass','grass','scrub'],relief:'swell',reliefAmp:.32,bandPow:1.78,bandJitter:.34,fm:.15,
 amp:.5,sk1:[96,150,210],sk2:[245,225,185],far:[170,150,110],f1:[170,150,70],f2:[150,130,60],gr:[160,128,80],tr:[80,92,40],den:.14,dim:0,sun:.9,warm:.3},
{n:'Редкий лес',plant:'round',bush:['shrub','grass','grass','scrub'],relief:'rolling',reliefAmp:.5,bandPow:1.62,bandJitter:.42,fm:.4,
 amp:1,sk1:[96,150,208],sk2:[210,225,230],far:[110,140,130],f1:[84,120,52],f2:[110,134,60],gr:[130,110,78],tr:[52,98,40],den:.22,dim:0,sun:.5,warm:0},
{n:'Зелёные холмы',plant:'round',bush:['grass','grass','grass','shrub'],relief:'hills',reliefAmp:1.05,bandPow:1.45,bandJitter:.55,fm:.6,
 amp:2,sk1:[84,142,210],sk2:[205,226,240],far:[108,140,150],f1:[76,126,50],f2:[100,140,60],gr:[128,110,76],tr:[44,92,40],den:.3,dim:0,sun:.6,warm:.05},
{n:'Заливные луга',plant:'round',bush:['grass','grass','reeds','shrub'],relief:'flat',reliefAmp:.16,bandPow:1.95,bandJitter:.22,fm:.8,
 amp:.25,sk1:[120,160,200],sk2:[225,232,228],far:[140,160,160],f1:[92,134,70],f2:[70,118,76],gr:[110,106,80],tr:[60,110,60],den:.18,dim:.05,sun:.3,warm:0},
{n:'Скалистые предгорья',plant:'pine',bush:['rocks','rocks','scrub','grass'],relief:'mountain',reliefAmp:1.35,bandPow:1.32,bandJitter:.72,
 amp:2.4,sk1:[100,140,190],sk2:[215,222,230],far:[120,128,140],f1:[118,112,96],f2:[96,100,84],gr:[124,120,112],tr:[48,70,50],den:.25,dim:.05,sun:.4,warm:0},
{n:'Зимняя тайга',plant:'pine',bush:['shrub','scrub','grass'],relief:'hills',reliefAmp:.68,bandPow:1.58,bandJitter:.46,snow:1,fog:.15,
 amp:1.2,sk1:[150,170,195],sk2:[225,232,240],far:[170,185,200],f1:[226,232,240],f2:[205,215,228],gr:[190,198,208],tr:[120,150,140],den:.75,dim:.05,sun:.2,warm:0},
{n:'Заснеженные поля',plant:'scrub',bush:['grass','scrub','grass'],relief:'swell',reliefAmp:.26,bandPow:1.85,bandJitter:.28,snow:.6,fog:.1,
 amp:.5,sk1:[160,180,205],sk2:[235,238,245],far:[185,195,210],f1:[232,236,244],f2:[214,222,234],gr:[200,206,216],tr:[120,110,100],den:.1,dim:0,sun:.3,warm:0},
{n:'Туманный лес',plant:'pine',bush:['shrub','shrub','grass','scrub'],relief:'hills',reliefAmp:.72,bandPow:1.55,bandJitter:.5,fog:.7,
 amp:1.2,sk1:[150,165,170],sk2:[205,212,210],far:[130,150,145],f1:[60,92,62],f2:[78,100,70],gr:[100,96,84],tr:[42,78,52],den:.8,dim:.1,sun:.1,warm:0},
{n:'Озёрный край',plant:'round',bush:['reeds','reeds','grass','shrub'],relief:'basin',reliefAmp:.40,bandPow:1.8,bandJitter:.35,w:.95,
 amp:1.4,sk1:[90,150,210],sk2:[210,228,240],far:[115,145,160],f1:[88,128,70],f2:[96,130,76],gr:[132,116,86],tr:[48,94,44],den:.5,dim:0,sun:.5,warm:0},
{n:'Болота и протоки',plant:'round',bush:['reeds','reeds','grass','shrub'],relief:'basin',reliefAmp:.30,bandPow:1.88,bandJitter:.3,w:.55,fog:.35,
 amp:.3,sk1:[130,160,180],sk2:[210,222,215],far:[130,150,140],f1:[84,112,66],f2:[70,98,60],gr:[96,100,76],tr:[56,88,52],den:.3,dim:.1,sun:.3,warm:0},
{n:'Тропики',plant:'palm',bush:['shrub','grass','shrub'],relief:'rolling',reliefAmp:.6,bandPow:1.6,bandJitter:.48,fr:.35,
 amp:1.3,sk1:[60,150,225],sk2:[220,238,240],far:[110,160,150],f1:[60,130,60],f2:[100,150,70],gr:[214,196,150],tr:[60,130,50],den:.4,dim:0,sun:.8,warm:.1},
{n:'Тропический лес',plant:'round',bush:['shrub','shrub','shrub','grass'],relief:'hills',reliefAmp:.8,bandPow:1.5,bandJitter:.55,fog:.3,
 amp:1.6,sk1:[100,150,190],sk2:[205,225,225],far:[80,130,110],f1:[36,100,50],f2:[50,116,56],gr:[120,96,70],tr:[28,96,44],den:1,dim:.12,sun:.2,warm:0},
{n:'Красные каньоны',plant:'rocks',bush:['rocks','rocks','scrub','saguaro'],relief:'plateau',reliefAmp:1.2,bandPow:1.38,bandJitter:.8,
 amp:2.2,sk1:[70,140,215],sk2:[245,215,180],far:[190,120,90],f1:[190,110,70],f2:[170,95,60],gr:[176,100,66],tr:[110,100,50],den:.07,dim:0,sun:.9,warm:.3},
{n:'Рапсовые поля',plant:'round',bush:['grass','grass','grass'],relief:'swell',reliefAmp:.3,bandPow:1.8,bandJitter:.3,fm:.15,
 amp:.7,sk1:[84,142,214],sk2:[210,228,240],far:[130,150,140],f1:[228,196,40],f2:[200,176,50],gr:[150,130,80],tr:[60,100,40],den:.1,dim:0,sun:.7,warm:.1},
{n:'Дождь над лугами',plant:'round',bush:['grass','grass','shrub','reeds'],relief:'rolling',reliefAmp:.45,bandPow:1.68,bandJitter:.4,fm:.5,rain:1,fog:.35,
 amp:.8,sk1:[110,125,140],sk2:[170,180,185],far:[110,125,130],f1:[70,106,60],f2:[86,112,64],gr:[104,96,76],tr:[44,84,46],den:.35,dim:.2,sun:0,warm:0},
{n:'Альпийские луга',plant:'pine',bush:['grass','grass','grass','rocks','scrub'],relief:'mountain',reliefAmp:1.45,bandPow:1.3,bandJitter:.7,fm:.9,
 amp:2.6,sk1:[66,124,205],sk2:[196,222,244],far:[118,140,170],f1:[88,140,64],f2:[112,150,70],gr:[120,110,84],tr:[34,84,50],den:.1,dim:0,sun:.5,warm:0},
{n:'Прерия',plant:'grass',bush:['grass','grass','grass','grass'],relief:'flat',reliefAmp:.14,bandPow:2.0,bandJitter:.2,fm:.2,
 amp:.3,sk1:[92,150,214],sk2:[226,226,204],far:[150,158,130],f1:[150,150,70],f2:[124,138,60],gr:[142,122,84],tr:[100,112,50],den:.02,dim:0,sun:.7,warm:.15},
{n:'Багряный лес',plant:'round',bush:['shrub','shrub','grass','scrub'],relief:'hills',reliefAmp:.66,bandPow:1.58,bandJitter:.48,fog:.1,
 amp:1.1,sk1:[120,140,180],sk2:[236,206,176],far:[140,110,100],f1:[120,84,44],f2:[96,70,44],gr:[110,84,60],tr:[196,64,28],den:.85,dim:.08,sun:.4,warm:.25},
{n:'Полупустыня',plant:'scrub',bush:['scrub','scrub','scrub','grass','rocks'],relief:'dunes',reliefAmp:.48,bandPow:1.55,bandJitter:.5,
 amp:1,sk1:[88,146,212],sk2:[236,226,200],far:[180,160,130],f1:[168,150,100],f2:[148,138,92],gr:[162,134,96],tr:[110,110,66],den:.05,dim:0,sun:.9,warm:.2},
{n:'Тундра',plant:'scrub',bush:['grass','scrub','rocks','grass'],relief:'ripple',reliefAmp:.34,bandPow:1.78,bandJitter:.5,fog:.15,
 amp:.7,sk1:[132,156,186],sk2:[214,222,226],far:[146,156,156],f1:[118,124,92],f2:[96,106,84],gr:[116,110,98],tr:[88,100,76],den:.02,dim:.06,sun:.2,warm:0},
{n:'Рисовые поля',plant:'palm',bush:['grass','grass','reeds'],relief:'terrace',reliefAmp:.42,bandPow:1.72,bandJitter:.85,w:.5,fog:.1,
 amp:.5,sk1:[84,148,214],sk2:[218,234,236],far:[110,150,140],f1:[112,170,70],f2:[84,150,74],gr:[116,110,80],tr:[56,128,52],den:.1,dim:0,sun:.6,warm:.05},
{n:'Сонорская пустыня',plant:'saguaro',bush:['saguaro','saguaro','scrub','rocks','grass'],relief:'dunes',reliefAmp:.5,bandPow:1.55,bandJitter:.52,
 amp:1.2,sk1:[70,140,216],sk2:[246,222,188],far:[190,148,112],f1:[208,170,112],f2:[190,152,96],gr:[196,158,104],tr:[104,118,74],den:.09,dim:0,sun:1,warm:.25},
{n:'Исландская пустошь',plant:'rocks',bush:['rocks','rocks','grass','grass'],relief:'plateau',reliefAmp:.85,bandPow:1.45,bandJitter:.7,fog:.3,
 amp:1.6,sk1:[116,140,170],sk2:[196,206,212],far:[108,122,128],f1:[92,112,84],f2:[110,118,96],gr:[94,92,88],tr:[84,106,78],den:.07,dim:.12,sun:.1,warm:0},
{n:'Тростниковая дельта',plant:'round',bush:['reeds','reeds','reeds','grass'],relief:'flat',reliefAmp:.12,bandPow:2.0,bandJitter:.2,w:.8,fog:.12,
 amp:.2,sk1:[100,152,204],sk2:[222,230,226],far:[130,150,140],f1:[132,140,84],f2:[104,126,80],gr:[120,110,80],tr:[96,110,60],den:.06,dim:.02,sun:.5,warm:.1},
{n:'Цветущая сакура',plant:'sakura',bush:['shrub','grass','grass'],relief:'rolling',reliefAmp:.5,bandPow:1.65,bandJitter:.42,fk:.7,
 amp:1,sk1:[96,150,214],sk2:[238,226,232],far:[140,140,150],f1:[96,130,66],f2:[120,140,74],gr:[140,124,90],tr:[236,158,178],den:.55,dim:0,sun:.7,warm:.25},
{n:'Бамбуковая роща',plant:'bamboo',bush:['grass','grass','grass'],relief:'hills',reliefAmp:.6,bandPow:1.6,bandJitter:.45,fog:.2,
 amp:.9,sk1:[104,150,160],sk2:[214,228,214],far:[110,140,120],f1:[64,120,70],f2:[88,140,84],gr:[120,116,80],tr:[96,150,70],den:.9,dim:.05,sun:.3,warm:0},
{n:'Саванна баобабов',plant:'baobab',bush:['scrub','grass','grass','rocks'],relief:'swell',reliefAmp:.3,bandPow:1.8,bandJitter:.32,
 amp:.6,sk1:[96,148,208],sk2:[248,226,182],far:[172,150,112],f1:[172,150,72],f2:[150,128,62],gr:[162,130,82],tr:[104,96,62],den:.12,dim:0,sun:.9,warm:.3},
{n:'Берёзовое мелколесье',plant:'birch',bush:['shrub','grass','grass'],relief:'rolling',reliefAmp:.48,bandPow:1.66,bandJitter:.42,
 amp:1,sk1:[110,150,200],sk2:[226,232,236],far:[120,140,140],f1:[128,140,60],f2:[150,150,72],gr:[136,120,86],tr:[214,208,150],den:.6,dim:0,sun:.5,warm:.15},
{n:'Пустыня Джошуа-три',plant:'joshua',bush:['saguaro','scrub','rocks','grass'],relief:'dunes',reliefAmp:.44,bandPow:1.6,bandJitter:.5,
 amp:.5,sk1:[80,132,206],sk2:[250,214,168],far:[190,150,110],f1:[206,168,110],f2:[188,150,96],gr:[196,160,106],tr:[116,120,76],den:.1,dim:0,sun:1,warm:.25},
{n:'Мангровые протоки',plant:'mangrove',bush:['reeds','reeds','grass'],relief:'flat',reliefAmp:.12,bandPow:1.98,bandJitter:.22,w:.7,fog:.22,
 amp:.25,sk1:[92,146,170],sk2:[216,230,222],far:[110,140,130],f1:[70,116,66],f2:[60,104,60],gr:[96,104,78],tr:[64,110,58],den:.4,dim:.05,sun:.4,warm:0},
{n:'Вересковая пустошь',plant:'scrub',bush:['grass','grass','scrub'],relief:'rolling',reliefAmp:.4,bandPow:1.7,bandJitter:.4,fp:.8,fog:.12,
 amp:.45,sk1:[116,140,176],sk2:[216,214,220],far:[130,130,140],f1:[110,96,110],f2:[92,88,96],gr:[124,110,92],tr:[96,92,66],den:.08,dim:.06,sun:.35,warm:.1},
{n:'Вулканические пустоши',plant:'rocks',bush:['rocks','rocks','scrub'],relief:'ridges',reliefAmp:.95,bandPow:1.42,bandJitter:.7,
 amp:1.6,sk1:[70,74,96],sk2:[190,120,84],far:[80,70,74],f1:[64,58,56],f2:[54,50,50],gr:[86,74,68],tr:[70,66,60],den:.06,dim:.35,sun:.3,warm:.5},
{n:'Грибной лес',plant:'mushroom',bush:['mushroom','grass','grass'],relief:'basin',reliefAmp:.5,bandPow:1.7,bandJitter:.5,fog:.35,spore:.65,
 amp:1.1,sk1:[58,44,86],sk2:[164,116,152],far:[86,66,104],f1:[74,58,86],f2:[96,74,98],gr:[116,96,108],tr:[196,124,158],den:.72,dim:.24,sun:.15,warm:.2},
{n:'Биолюминесцентная топь',plant:'lumen',bush:['lumen','reeds','lumen'],relief:'basin',reliefAmp:.34,bandPow:1.85,bandJitter:.38,
 w:.45,fog:.3,glow:1,glowC:[96,255,214],glowC2:[152,124,255],spore:.85,
 amp:.5,sk1:[6,14,30],sk2:[16,44,60],far:[14,34,46],f1:[16,36,42],f2:[22,46,52],gr:[26,50,56],tr:[54,146,134],den:.58,dim:.5,sun:0,warm:0},
{n:'Кристальные пустоши',plant:'crystal',bush:['crystal','crystal','rocks'],relief:'karst',reliefAmp:1.1,bandPow:1.4,bandJitter:.8,
 amp:1.8,sk1:[40,92,142],sk2:[186,224,244],far:[122,164,196],f1:[150,182,204],f2:[182,208,228],gr:[204,218,232],tr:[136,222,238],den:.34,dim:0,sun:1,warm:0},
{n:'Коралловый сад',plant:'coral',bush:['coral','coral','grass'],relief:'karst',reliefAmp:.7,bandPow:1.55,bandJitter:.65,glow:.4,glowC:[255,124,182],spore:.3,
 amp:.8,sk1:[92,40,92],sk2:[252,152,120],far:[152,82,112],f1:[182,92,112],f2:[204,122,122],gr:[214,152,142],tr:[255,124,146],den:.5,dim:.1,sun:.7,warm:.5},
{n:'Пепелище',plant:'charred',bush:['charred','scrub','rocks'],relief:'ridges',reliefAmp:.72,bandPow:1.5,bandJitter:.6,ash:.85,ember:.55,fog:.2,
 amp:1.2,sk1:[60,56,58],sk2:[146,124,112],far:[92,82,80],f1:[70,64,62],f2:[88,80,76],gr:[106,98,94],tr:[58,54,52],den:.3,dim:.3,sun:.2,warm:.35},
{n:'Ледяные столбы',plant:'serac',bush:['serac','serac','rocks'],relief:'spikes',reliefAmp:1.25,bandPow:1.34,bandJitter:.78,snow:.25,fog:.15,
 amp:2,sk1:[110,160,205],sk2:[228,242,250],far:[172,202,226],f1:[212,230,244],f2:[190,216,236],gr:[202,222,240],tr:[168,214,240],den:.3,dim:0,sun:.6,warm:0},
{n:'Обсидиановое поле',plant:'spire',bush:['spire','rocks','rocks'],relief:'spikes',reliefAmp:1.3,bandPow:1.32,bandJitter:.8,fog:.2,
 amp:2.2,sk1:[26,20,42],sk2:[96,62,116],far:[52,42,66],f1:[40,34,50],f2:[54,46,62],gr:[66,58,76],tr:[126,92,176],den:.28,dim:.4,sun:.25,warm:.15},
{n:'Солончак',plant:'rocks',bush:['rocks','rocks','grass'],relief:'flat',reliefAmp:.08,bandPow:2.05,bandJitter:.16,salt:.9,
 amp:.15,sk1:[120,170,215],sk2:[246,249,251],far:[202,216,226],f1:[236,238,240],f2:[226,230,234],gr:[244,246,248],tr:[198,198,194],den:.05,dim:0,sun:1,warm:.05},
{n:'Гейзерные террасы',plant:'sinter',bush:['sinter','rocks','rocks'],relief:'terrace',reliefAmp:.55,bandPow:1.7,bandJitter:.9,steam:.9,fog:.25,w:.3,
 amp:.35,sk1:[92,150,178],sk2:[230,240,242],far:[168,192,196],f1:[214,214,206],f2:[196,200,192],gr:[226,224,212],tr:[208,214,206],den:.32,dim:.02,sun:.7,warm:.1},
{n:'Магнетитовые дюны',plant:'ferro',bush:['ferro','ferro','rocks'],relief:'ripple',reliefAmp:.6,bandPow:1.58,bandJitter:.62,
 amp:.9,sk1:[34,30,52],sk2:[130,104,142],far:[70,62,84],f1:[54,50,64],f2:[72,66,82],gr:[94,86,102],tr:[138,134,160],den:.24,dim:.28,sun:.35,warm:.1},
{n:'Розовая лагуна',plant:'glasswort',bush:['glasswort','glasswort','grass'],relief:'flat',reliefAmp:.1,bandPow:2.0,bandJitter:.2,w:.75,salt:.5,
 amp:.2,sk1:[112,150,200],sk2:[250,214,226],far:[212,170,188],f1:[228,140,166],f2:[214,120,150],gr:[242,208,216],tr:[236,118,150],den:.26,dim:0,sun:.9,warm:.25},
{n:'Окаменелый лес',plant:'petrified',bush:['petrified','rocks','scrub'],relief:'plateau',reliefAmp:.75,bandPow:1.48,bandJitter:.66,fog:.15,
 amp:1.1,sk1:[104,132,168],sk2:[228,216,198],far:[148,138,128],f1:[152,134,112],f2:[130,116,98],gr:[170,154,132],tr:[166,148,126],den:.46,dim:.06,sun:.6,warm:.2},
{n:'Хвощевая топь',plant:'horsetail',bush:['horsetail','horsetail','reeds'],relief:'basin',reliefAmp:.36,bandPow:1.84,bandJitter:.4,w:.35,fog:.4,spore:.35,
 amp:.6,sk1:[52,84,80],sk2:[154,180,152],far:[74,102,88],f1:[48,84,58],f2:[62,98,66],gr:[88,106,80],tr:[74,126,74],den:.82,dim:.16,sun:.2,warm:.05},
{n:'Лунный реголит',plant:'rocks',bush:['rocks','rocks','grass'],relief:'craters',reliefAmp:.5,bandPow:1.72,bandJitter:.6,ash:.18,fog:.05,
 amp:.3,sk1:[6,8,16],sk2:[26,30,42],far:[52,54,62],f1:[106,106,112],f2:[88,88,94],gr:[130,130,136],tr:[144,144,150],den:.04,dim:.5,sun:.9,warm:0},
{n:'Базальтовые органы',plant:'basalt',bush:['basalt','rocks','grass'],relief:'plateau',reliefAmp:1.0,bandPow:1.4,bandJitter:.75,fog:.22,
 amp:1.7,sk1:[62,86,116],sk2:[176,190,204],far:[86,96,110],f1:[62,66,74],f2:[78,82,90],gr:[104,106,112],tr:[112,116,126],den:.3,dim:.2,sun:.35,warm:.05},
{n:'Серные дюны',plant:'sinter',bush:['sinter','rocks','scrub'],relief:'dunes',reliefAmp:.72,bandPow:1.5,bandJitter:.6,steam:.45,fog:.18,
 amp:.9,sk1:[96,110,140],sk2:[248,232,150],far:[196,178,110],f1:[214,196,96],f2:[196,176,80],gr:[228,214,132],tr:[212,206,120],den:.14,dim:.04,sun:.95,warm:.4},
/* ── новые необычные биомы ── */
{n:'Костяная пустошь',plant:'bone',bush:['bone','rocks','scrub'],relief:'craters',reliefAmp:.62,bandPow:1.7,bandJitter:.58,ash:.3,fog:.18,
 amp:1,sk1:[96,100,110],sk2:[216,208,192],far:[152,146,134],f1:[156,148,132],f2:[138,130,116],gr:[178,170,152],tr:[224,218,200],den:.24,dim:.18,sun:.5,warm:.1},
{n:'Папоротниковый лес',plant:'fern',bush:['fern','horsetail','reeds'],relief:'hills',reliefAmp:.82,bandPow:1.5,bandJitter:.52,fog:.45,spore:.4,w:.2,
 amp:1.3,sk1:[58,92,96],sk2:[168,198,180],far:[72,104,92],f1:[40,80,52],f2:[56,96,60],gr:[88,102,74],tr:[56,118,66],den:.85,dim:.18,sun:.2,warm:.05},
{n:'Янтарная топь',plant:'amber',bush:['amber','reeds','scrub'],relief:'basin',reliefAmp:.38,bandPow:1.82,bandJitter:.4,
 w:.3,fog:.28,glow:.55,glowC:[255,186,84],glowC2:[255,138,58],spore:.25,
 amp:.7,sk1:[72,54,34],sk2:[234,180,98],far:[142,106,60],f1:[124,88,42],f2:[150,108,50],gr:[178,134,68],tr:[188,134,54],den:.5,dim:.12,sun:.6,warm:.45},
{n:'Гипсовая пустыня',plant:'gypsum',bush:['gypsum','gypsum','rocks'],relief:'dunes',reliefAmp:.52,bandPow:1.6,bandJitter:.5,salt:.35,
 amp:.8,sk1:[96,146,206],sk2:[248,246,234],far:[208,200,184],f1:[234,228,210],f2:[218,210,192],gr:[244,240,226],tr:[238,234,216],den:.3,dim:0,sun:1,warm:.12},
{n:'Фульгуритовое поле',plant:'fulgurite',bush:['fulgurite','rocks','scrub'],relief:'ripple',reliefAmp:.58,bandPow:1.6,bandJitter:.64,fog:.12,rain:.4,
 amp:1,sk1:[46,50,66],sk2:[140,134,128],far:[94,90,88],f1:[98,92,86],f2:[118,110,102],gr:[140,132,122],tr:[178,182,192],den:.2,dim:.3,sun:.25,warm:.05},
{n:'Мицелиевая сеть',plant:'mycelium',bush:['mycelium','mycelium','mushroom'],relief:'karst',reliefAmp:.52,bandPow:1.65,bandJitter:.6,
 fog:.35,glow:.8,glowC:[140,255,190],glowC2:[180,140,255],spore:.7,
 amp:.8,sk1:[22,18,38],sk2:[74,60,106],far:[46,40,64],f1:[34,30,48],f2:[46,40,60],gr:[64,56,80],tr:[130,198,170],den:.6,dim:.42,sun:.1,warm:.05},
{n:'Титановые дюны',plant:'ferro',bush:['ferro','rocks','rocks'],relief:'dunes',reliefAmp:.85,bandPow:1.45,bandJitter:.6,w:.35,fog:.5,
 amp:1.2,sk1:[92,58,26],sk2:[216,148,74],far:[150,98,50],f1:[124,80,42],f2:[106,66,36],gr:[150,104,56],tr:[168,126,72],den:.1,dim:.22,sun:.35,warm:.5},
{n:'Ртутные озёра',plant:'ferro',bush:['ferro','crystal','rocks'],relief:'flat',reliefAmp:.12,bandPow:2.02,bandJitter:.2,w:.72,fog:.22,
 amp:.3,sk1:[58,70,86],sk2:[188,200,212],far:[130,140,152],f1:[130,136,144],f2:[150,156,164],gr:[178,184,192],tr:[198,206,216],den:.16,dim:.16,sun:.8,warm:0}
];

biomes.forEach(b=>{
  for(const k of['fog','snow','rain','w','fm','fp','fr','fk','glow','ash','salt','spore','ember','steam'])b[k]=b[k]||0;
  if(!relief[b.relief])b.relief='rolling';
  b.reliefAmp=b.reliefAmp==null?.5:b.reliefAmp;
  b.bandPow=b.bandPow||1.6;b.bandJitter=b.bandJitter==null?.4:b.bandJitter;
});

window.TrainBiomes={version:4,plants,biomes,relief,reliefNames:Object.keys(relief)};
})();