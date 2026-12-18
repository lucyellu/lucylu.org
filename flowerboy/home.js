const $=s=>document.querySelector(s),N=5;
const motion=matchMedia('(prefers-reduced-motion: reduce)');
function pulse(){
 if(typeof navigator.vibrate==='function') navigator.vibrate(12);
}
document.addEventListener('click',e=>{
 if(e.target.closest('button')) pulse();
 const link=e.target.closest('a[href^="#"]');
 if(link){
  const id=link.getAttribute('href').slice(1);
  const target=id&&document.getElementById(id);
  if(target){
   e.preventDefault();
   const block=(id==='home'||id==='playsec'||target.closest('.portfolio'))?'start':'center';
   target.scrollIntoView({behavior:motion.matches?'instant':'smooth',block});
   history.replaceState(null,'','#'+id);
  }
 }
});
if(matchMedia('(any-pointer: coarse)').matches)
 $('#hint').textContent='Swipe to scroll · hold and drag the light · tap to turn it';
const rgb=h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16)/255);
const lr=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
const cl=(v,a,b)=>Math.max(a,Math.min(b,v));
/* scenes: background, five light colours, five blobs (x,y,radius), ink, channel split */
const S=[
{bg:'#fbf4ea',c:['#7b8fe6','#ff9a62','#ffb3c1','#c7b8f0','#ffd2b0'],p:[[-.2,-.05,.27],[.2,.2,.2],[.04,-.26,.2],[.32,-.12,.17],[-.3,.26,.2]],ink:'#2b2233',sp:.006},
{bg:'#d9d6d8',c:['#ff3b0a','#ff1f6b','#ff6a3d','#f48fb1','#ff8a5c'],p:[[.06,0,.24],[-.38,-.12,.27],[.0,-.14,.28],[.22,.12,.16],[-.15,.22,.14]],ink:'#2b1620',sp:.01},
{bg:'#120d1a',c:['#ff2d7a','#a23cff','#ffe600','#ff7a00','#00b8ff'],p:[[0,.27,.3],[0,-.27,.3],[0,0,.09],[.3,.12,.13],[-.3,-.14,.13]],ink:'#fff3e6',sp:.026},
{bg:'#b3cde8',c:['#ffb01f','#ff7a2a','#e8a0c0','#ffd36b','#f59a7a'],p:[[-.08,0,.27],[.12,.04,.24],[.06,.13,.15],[.24,-.1,.19],[-.22,-.16,.14]],ink:'#22304a',sp:.008},
{bg:'#f6e9ef',c:['#ff5c8a','#ffa36b','#8aa0ff','#ffe27a','#c9a0ff'],p:[[-.25,.1,.22],[.25,-.1,.24],[.0,.25,.17],[.1,-.28,.19],[-.05,0,.15]],ink:'#2b2233',sp:.012}
].map(d=>({bg:rgb(d.bg),c:d.c.flatMap(rgb),p:d.p.flat(),ink:rgb(d.ink),sp:d.sp}));

/* ---------- WebGL ---------- */
const cv=$('#gl');
let gl=cv.getContext('webgl',{antialias:false});
let W,H,dpr;
function size(){dpr=Math.min(devicePixelRatio||1,1.5);W=innerWidth;H=innerHeight;dpr=Math.min(dpr,Math.sqrt(1600000/(W*H)));cv.width=W*dpr;cv.height=H*dpr;gl&&gl.viewport(0,0,cv.width,cv.height)}
size();addEventListener('resize',size);
const VS='attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS=`precision highp float;
uniform vec2 R;uniform float T,hue,split,ex;uniform vec3 bg,c[5],b[5],m,k;
vec3 scene(vec2 p){vec3 col=bg;for(int i=0;i<5;i++){float d=length(p-b[i].xy)/b[i].z;col=mix(col,c[i],exp(-d*d*1.4)*.93);}return col;}
vec3 hr(vec3 c,float a){vec3 u=vec3(.57735);return c*cos(a)+cross(u,c)*sin(a)+u*dot(u,c)*(1.-cos(a));}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*R)/R.y;
 vec2 dk=p-k.xy;float dd=length(dk);
 vec2 q=p+normalize(dk+1e-5)*sin(dd*40.-k.z*7.)*.014*exp(-k.z*1.5)*exp(-dd*2.);
 vec2 dm=q-m.xy;float dl=length(dm);vec2 dir=normalize(dm+1e-5);
 float s=split*(.35+exp(-dl*dl*6.)*1.4);
 vec3 col=vec3(scene(q+dir*s).r,scene(q).g,scene(q-dir*s).b);
 col+=vec3(1.,.85,.6)*exp(-dl*dl*40.)*m.z*.32;
 col=hr(col,hue);
 float n=fract(sin(dot(gl_FragCoord.xy+floor(T*10.),vec2(12.9898,78.233)))*43758.5453);
 col+=(n-.5)*.085;
 gl_FragColor=vec4(col,1.);}`;
const U={};
if(gl){
 const mk=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);return o};
 const pr=gl.createProgram();gl.attachShader(pr,mk(gl.VERTEX_SHADER,VS));gl.attachShader(pr,mk(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);
 if(gl.getProgramParameter(pr,gl.LINK_STATUS)){
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const a=gl.getAttribLocation(pr,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  ['R','T','hue','split','bg','c[0]','b[0]','m','k'].forEach(n=>U[n]=gl.getUniformLocation(pr,n));
  cv.classList.add('has-webgl');
 }else gl=null;
}
cv.addEventListener('webglcontextlost',()=>{gl=null;cv.classList.remove('has-webgl')});

/* ---------- shapes: paper cut-outs that drift behind each section ----------
   Each shape is drawn in a 200 x 200 box centred on 0,0. The same path strings feed the
   playground's canvas (through Path2D), so a shape looks the same in both places. */
const TAPE='M-16,-78 L-9,-83 L-1,-78 L8,-83 L15,-78 L18,-81 L19,0 L16,78 L8,83 L0,78 L-8,83 L-15,78 L-18,81 L-19,0 Z';
const BLOOM='M-16,-30 C-36,-76 -6,-92 14,-82 C28,-74 20,-42 18,-26 C56,-56 88,-34 80,-6 C72,18 42,10 26,12 C62,40 48,80 18,78 C-4,76 -6,42 -12,26 C-34,68 -74,62 -76,30 C-78,4 -42,0 -28,-8 C-74,-18 -82,-54 -52,-68 C-30,-78 -22,-46 -16,-30 Z';
const FROND='M0,82 C-16,66 -22,52 -54,48 C-48,26 -30,22 -32,8 C-60,-2 -64,-22 -30,-26 C-48,-46 -42,-66 -14,-58 C-10,-78 0,-90 0,-90 C0,-90 10,-78 14,-58 C42,-66 48,-46 30,-26 C64,-22 60,-2 32,8 C30,22 48,26 54,48 C22,52 16,66 0,82 Z';
const TULIP='M0,54 C-46,42 -64,-12 -46,-54 C-28,-58 -16,-24 -12,-14 C-10,-46 -4,-74 0,-80 C4,-74 10,-46 12,-14 C16,-24 28,-58 46,-54 C64,-12 46,42 0,54 Z';
const LEAF='M0,74 C-44,68 -76,30 -66,-6 C-46,24 -24,42 0,50 C24,42 46,24 66,-6 C76,30 44,68 0,74 Z';
const LOOP='M-86,22 C-62,24 -38,-40 -54,-48 C-70,-56 -78,8 -40,14 C-8,20 -4,-40 -20,-48 C-36,-56 -42,8 -4,14 C28,20 32,-40 16,-48 C0,-56 -6,8 32,14 C58,18 72,2 86,-10';
const ring=(n,f)=>Array.from({length:n},(_,i)=>f(i*6.2832/n));
const fx=v=>v.toFixed(1);
/* a sun with soft wavy rays */
const SUN=(()=>{let d='';ring(14,a=>{const b=a+.2244,c=a+.4488;d+=(d?'L':'M')+fx(Math.sin(a)*52)+','+fx(-Math.cos(a)*52)+'Q'+fx(Math.sin(b)*104)+','+fx(-Math.cos(b)*104)+' '+fx(Math.sin(c)*52)+','+fx(-Math.cos(c)*52)});return d+'Z'})();
/* a scalloped rosette, like pinking shears around a paper circle */
const SCALLOP=(()=>{const n=11;let d='';ring(n,a=>{const b=a+3.1416/n,c=a+6.2832/n;d+=(d?'':'M'+fx(Math.sin(a)*72)+','+fx(-Math.cos(a)*72))+'Q'+fx(Math.sin(b)*104)+','+fx(-Math.cos(b)*104)+' '+fx(Math.sin(c)*72)+','+fx(-Math.cos(c)*72)});return d+'Z'})();
const DOTS=ring(7,a=>[Math.sin(a)*44,-Math.cos(a)*44]);
const svg=(body,eye)=>`<svg viewBox="-100 -100 200 200" aria-hidden="true"><g class="pt">${body}</g>${eye||''}</svg>`;
const eye=(r,col='#fff',o=.75,cy=0)=>`<circle cy="${cy}" r="${r}" fill="${col}" fill-opacity="${o}" style="pointer-events:none"/>`;
const SHAPE={
 flower:(c,n=6)=>{const rx=n>7?15:21;return svg(ring(n,a=>`<ellipse cx="0" cy="-46" rx="${rx}" ry="48" fill="${c[0]}" fill-opacity=".62" transform="rotate(${fx(a*57.296)})"/>`).join(''),eye(9))},
 tape:(c,n=3)=>svg(ring(n,a=>a).map((a,i)=>`<path d="${TAPE}" fill="${c[i%c.length]}" fill-opacity=".62" style="mix-blend-mode:multiply" transform="rotate(${fx(8+a*28.648)})"/>`).join(''),eye(13,'#fffcf6',.86)),
 bloom:c=>svg(`<path d="${BLOOM}" fill="${c[0]}" fill-opacity=".62"/>`,eye(18,c[1]||'#fffcf6',.85)),
 frond:c=>svg(`<path d="${FROND}" fill="${c[0]}" fill-opacity=".6"/>`),
 tulip:c=>svg(`<path d="${LEAF}" fill="${c[1]||c[0]}" fill-opacity=".54"/><path d="${TULIP}" fill="${c[0]}" fill-opacity=".64"/>`,eye(13,'#f6be32',.82,8)),
 sun:c=>svg(`<path d="${SUN}" fill="${c[0]}" fill-opacity=".62"/><circle r="40" fill="${c[1]||c[0]}" fill-opacity=".5"/>`),
 scallop:c=>svg(`<path d="${SCALLOP}" fill="${c[0]}" fill-opacity=".62"/>`,DOTS.map(([x,y])=>`<circle cx="${fx(x)}" cy="${fx(y)}" r="7" fill="${c[1]||'#fffcf6'}" fill-opacity=".8" style="pointer-events:none"/>`).join('')+eye(16,c[1]||'#fffcf6',.8)),
 loop:c=>svg(`<path d="${LOOP}" fill="none" stroke="${c[0]}" stroke-opacity=".7" stroke-width="17" stroke-linecap="round" stroke-linejoin="round" style="pointer-events:stroke"/>`)
};
/* section, left%, top%, width vw, shape, colours, depth, blend, optional scale and minimum and maximum blur (vw) */
const FL=[[0,60,8,44,'tape',['#6f86e0','#8a9ef0','#7e7ae0'],1,'multiply',1.4,0,.32],[0,4,56,30,'scallop',['#ff9a62','#fff3e6'],.6,'multiply',1,1.25],
[1,43,6,40,'bloom',['#ff3b5c','#ffd2b0'],.8,'multiply'],[1,58,52,46,'sun',['#ff7a4d','#ffb08a'],1.1,'multiply'],
[2,8,8,38,'tape',['#ffd1e6','#c7a8f0','#ff9ac0'],1,'screen'],[2,30,54,28,'loop',['#9ad8ff'],.7,'screen'],
[3,55,42,42,'frond',['#ffffff'],1,'normal'],[3,5,8,28,'tulip',['#e6738f','#6f86e0'],.7,'multiply'],
[4,34,14,46,'flower',['#6f86e0'],1,'multiply'],[4,66,56,32,'tape',['#ff7a9a','#ffa46c','#c9a0ff'],.8,'multiply']];
const experience=$('#experience');
const secs=[...experience.querySelectorAll(':scope > section')];
const fls=FL.map(f=>{const d=document.createElement('div');d.className='fw';d.style.cssText=`--x:${f[1]+f[3]/2}%;--y:calc(${f[2]}% + var(--size) / 2);--size:min(calc(${f[3]}vw * ${f[8]??1.1}), calc((100vmin - min(6vw, 10svh)) / (2 * var(--radius,.52))));mix-blend-mode:${f[7]}`;d.dataset.shape=f[4];d.innerHTML=SHAPE[f[4]](f[5]);secs[f[0]].appendChild(d);
 const o={el:d,svg:d.firstChild,depth:f[6],minBlur:f[9]??0,maxBlur:f[10]??1.8,b:0,bt:0,h:0,ht:0,base:Math.random()*60};
 d.querySelector('.pt').addEventListener('click',()=>{o.bt=o.bt?0:1;o.ht+=70});return o});

/* nav dots */
const nav=$('.section-nav');
secs.forEach((s,i)=>{
 const button=document.createElement('button');
 button.type='button';
 button.setAttribute('aria-label',document.getElementById(s.getAttribute('aria-labelledby')).textContent);
 button.onclick=()=>s.scrollIntoView({behavior:motion.matches?'instant':'smooth',block:i===0||s.id==='playsec'?'start':'center'});
 nav.appendChild(button);
});
const dots=[...nav.children];

/* ---------- state ---------- */
const bl=Array.from({length:5},(_,i)=>({x:S[0].p[i*3]*W/H,y:S[0].p[i*3+1],vx:0,vy:0}));
const bArr=new Float32Array(15);
let sm=0,hue=0,hueT=0,grab=-1,down=null,ct=-99,vel=0,lastY=scrollY;
const ptr={x:0,y:0,sx:0,sy:0,on:0,g:0,speed:0};
const toG=(e)=>({x:(e.clientX-W/2)/H,y:-(e.clientY-H/2)/H});
addEventListener('pointermove',e=>{if(!e.isPrimary)return;const g=toG(e);ptr.speed=Math.hypot(g.x-ptr.x,g.y-ptr.y);ptr.x=g.x;ptr.y=g.y;ptr.on=1;
 bf.tx=e.clientX;bf.ty=e.clientY;$('#hint').style.opacity=0});
document.documentElement.addEventListener('pointerleave',()=>{ptr.on=0});
addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0||e.target.closest('a,button,details,#play,.portfolio,.footer'))return;const g=toG(e);ptr.x=g.x;ptr.y=g.y;ptr.on=1;down={x:e.clientX,y:e.clientY,start:performance.now(),touch:e.pointerType==='touch'};bf.tx=e.clientX;bf.ty=e.clientY;
 let best=9,bi=-1;bl.forEach((o,i)=>{const d=Math.hypot(o.x-g.x,o.y-g.y);if(d<best){best=d;bi=i}});
 grab=best<.6?bi:-1;if(grab>-1)document.body.classList.add('drag');
 clk={x:g.x,y:g.y};ct=performance.now();$('#hint').style.opacity=0});
// Keep a quick vertical swipe native. Lock a deliberate drag before Safari starts scrolling.
addEventListener('touchmove',e=>{
 if(!down?.touch||grab<0||e.touches.length!==1||!e.cancelable)return;
 const t=e.touches[0];
 if(!down.locked && performance.now()-down.start<180 &&
    Math.abs(t.clientY-down.y)>Math.abs(t.clientX-down.x))return;
 e.preventDefault();
 if(!down.locked){down.locked=true;pulse()}
},{passive:false});
const up=e=>{if(!e.isPrimary)return;if(e.type==='pointerup'&&down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<10){hueT+=.7;pulse()}if(e.pointerType==="touch")ptr.on=0;down=null;grab=-1;document.body.classList.remove('drag')};
addEventListener('pointerup',up);addEventListener('pointercancel',up);
$('#turn').addEventListener('click',e=>{e.stopPropagation();hueT+=.7;ct=performance.now();clk={x:0,y:0}});
let clk={x:0,y:0};
const bf={x:-200,y:-200,tx:innerWidth*.7,ty:innerHeight*.3,vx:0};
/* Write a style only when its value changes. Setting even the same --ink on <html> every frame makes
   the browser restyle the whole page, and a new blur value makes it repaint the shape. */
const put=(el,k,v)=>{const c=el._s||(el._s={});if(c[k]!==v){c[k]=v;k[0]==='-'?el.style.setProperty(k,v):el.style[k]=v}};
const wl=$('#wl'),wr=$('#wr'),bfEl=$('#bf'),copies=[...experience.querySelectorAll('.copy')];

/* ---------- loop ---------- */
function frame(now){
 requestAnimationFrame(frame);
 const pastExperience=experience.getBoundingClientRect().bottom<H/2;
 put(bfEl,'visibility',pastExperience?'hidden':'');
 nav.classList.toggle('past-experience',pastExperience);
 document.documentElement.classList.toggle('home-past',pastExperience);
 if(pastExperience){lastY=scrollY;return}
 const reduced=motion.matches,t=reduced?0:now/1000,asp=W/H;
 const bounds=secs.map(section=>section.getBoundingClientRect());
 const center=bounds.map(rect=>rect.top+rect.height/2-H/2);
 const next=center.slice(0,N).findIndex(offset=>offset>0);
 const target=next===0?0:next===-1?N-1:next-1+(-center[next-1])/(center[next]-center[next-1]);
 vel=reduced?0:vel*.9+Math.abs(scrollY-lastY)/H*.4;lastY=scrollY;
 sm+=(target-sm)*(reduced?1:.07);
 const i=Math.min(N-2,Math.floor(sm)),f0=sm-i,f=f0*f0*(3-2*f0),A=S[i],B=S[i+1];
 const bg=lr(A.bg,B.bg,f),C=lr(A.c,B.c,f),P=lr(A.p,B.p,f),ink=lr(A.ink,B.ink,f),sp=A.sp+(B.sp-A.sp)*f;
 const rs=x=>Math.round(x*255);
 put(document.documentElement,'--ink',`rgb(${ink.map(rs)})`);
 put(document.documentElement,'--bg',`rgb(${bg.map(rs)})`);
 let ai=0,am=Infinity;
 bounds.forEach((rect,k)=>{
  const distance=k===N&&rect.top<=H*.35?0:Math.abs(center[k]);
  if(distance<am){am=distance;ai=k}
 });
 dots.forEach((dot,k)=>{
  if(dot.classList.toggle('on',k===ai))dot.setAttribute('aria-current','location');
  else dot.removeAttribute('aria-current');
 });
 ptr.sx+=(ptr.x-ptr.sx)*.14;ptr.sy+=(ptr.y-ptr.sy)*.14;ptr.g+=(ptr.on-ptr.g)*.05;ptr.speed*=.9;
 hue+=(hueT-hue)*(reduced?1:.05);
 bl.forEach((o,k)=>{
  const hx=P[k*3]*asp+Math.sin(t*.3+k*1.7)*.04,hy=P[k*3+1]+Math.cos(t*.27+k*2.1)*.035;
  let tx=hx,ty=hy,st=.012;
  if(grab===k){tx=ptr.x;ty=ptr.y;st=.14}
  else if(ptr.on){const dx=ptr.x-o.x,dy=ptr.y-o.y,d=Math.hypot(dx,dy);if(d<.5){o.vx+=dx*.0007;o.vy+=dy*.0007}}
  o.vx=(o.vx+(tx-o.x)*st)*.86;o.vy=(o.vy+(ty-o.y)*st)*.86;o.x+=o.vx;o.y+=o.vy;
  bArr[k*3]=o.x;bArr[k*3+1]=o.y;bArr[k*3+2]=P[k*3+2]*(1+.06*Math.sin(t*.8+k))*(grab===k?1.15:1);
 });
 if(gl){
  gl.uniform2f(U.R,cv.width,cv.height);gl.uniform1f(U.T,t);gl.uniform1f(U.hue,hue);
  gl.uniform1f(U.split,sp+vel*.05+(reduced?0:ptr.speed*.2*(grab>-1?1:.3)));
  gl.uniform3fv(U.bg,bg);gl.uniform3fv(U['c[0]'],C);gl.uniform3fv(U['b[0]'],bArr);
  gl.uniform3f(U.m,ptr.sx,ptr.sy,ptr.g);gl.uniform3f(U.k,clk.x,clk.y,reduced?99:(now-ct)/1000);
  gl.drawArrays(gl.TRIANGLES,0,3);
 }else{
  cv.style.filter=`hue-rotate(${hue}rad)`;
  // Keep the light draggable even when WebGL is unavailable.
  const x=50+ptr.x*100/asp,y=50-ptr.y*100;
  cv.style.backgroundPosition=grab<0?'':`0 0, ${x-68}vw ${y-47}vh, 0 0`;
  cv.style.backgroundRepeat=grab<0?'':'repeat, no-repeat, no-repeat';
 }
 /* flowers: focus pull by distance from screen centre */
 fls.forEach(o=>{
  const r=o.el.getBoundingClientRect(),d=((r.top+r.height/2)-H/2)/H,ad=Math.abs(d);
  if(r.bottom < -H*.5 || r.top > H*1.5)return;
  if(Math.abs(o.bt-o.b)>.001){
   o.b+=(o.bt-o.b)*.09;
   put(o.el,'--radius',(.52+o.b*.2).toFixed(3));
  }o.h+=(o.ht-o.h)*.08;
  // Blur is rounded to half pixels so a slow drift doesn't repaint the shape on every frame.
  const blur=Math.round(2*Math.min(34,W*o.maxBlur/100,Math.max(W*o.minBlur/100,1.5+Math.pow(ad*2.4,1.6)*24*o.depth)))/2;
  put(o.svg,'transform',`translateY(${reduced?0:(-d*70*o.depth).toFixed(1)}px) rotate(${(o.base+(reduced?0:d*55)+o.b*50+t*2).toFixed(2)}deg) scale(${(1+o.b*.4+(1-Math.min(1,ad))*.06).toFixed(3)})`);
  put(o.svg,'filter',`blur(${blur}px) hue-rotate(${(o.h+hue*57).toFixed(0)}deg)`);
  put(o.svg,'opacity',cl(1.05-ad*.6,.25,1).toFixed(2));
 });
 copies.forEach(c=>{const r=c.getBoundingClientRect(),d=((r.top+r.height/2)-H/2)/H;
  const still=reduced||c.closest('.pl, #qualm');
  put(c,'opacity',still?'1':cl(1.15-Math.abs(d)*1.7,0,1).toFixed(2));
  put(c,'transform',still?'':`translateY(${(d*-30).toFixed(1)}px)`)});
 /* butterfly follows the pointer */
 const px=bf.tx+Math.cos(t*1.3)*40,py=bf.ty+Math.sin(t*1.7)*30-60;
 const ox=bf.x;bf.x+=(px-bf.x)*.035;bf.y+=(py-bf.y)*.035;
 bf.vx+=((bf.x-ox)-bf.vx)*.1;
 const flap=.3+.7*Math.abs(Math.sin(t*(9+Math.min(14,Math.abs(bf.vx)*4))));
 const wing=`scale(${flap.toFixed(3)},1)`;wl.setAttribute('transform',wing);wr.setAttribute('transform',wing);
 bfEl.style.transform=`translate(${bf.x-42}px,${bf.y-42}px) rotate(${cl(bf.vx*4,-35,35)}deg)`;
 put(bfEl,'filter',`hue-rotate(${(hue*57).toFixed(0)}deg) drop-shadow(0 4px 10px rgba(80,100,220,.25))`);
}
requestAnimationFrame(frame);

/* ---------- playground: globes, flowers, gravity, bounce ---------- */
(()=>{
const cv=$('#play'),cx=cv.getContext('2d'),objs=[],HUES=[340,15,35,50,210,255,290,170];
if(!cx)return;
let w=0,h=0,d=1,tool='globe',grav=true,vis=false,seeded=false,drag=null,mk=null,last=performance.now();
const rnd=(a,b)=>a+Math.random()*(b-a),hs=(a,s,l,o)=>`hsla(${a},${s}%,${l}%,${o})`;
const nc=document.createElement('canvas');nc.width=nc.height=128;
{const n=nc.getContext('2d'),im=n.createImageData(128,128);for(let i=0;i<im.data.length;i+=4){im.data[i]=im.data[i+1]=im.data[i+2]=Math.random()*255;im.data[i+3]=34}n.putImageData(im,0,0)}
const nz=cx.createPattern(nc,'repeat');
function fit(){
 const r=cv.getBoundingClientRect();
 d=Math.min(devicePixelRatio||1,2);w=r.width;h=r.height;cv.width=w*d;cv.height=h*d;
 for(const o of objs){o.r=Math.min(o.r,Math.min(w,h)/2-2);o.m=o.r*o.r}
}
fit();addEventListener('resize',fit);
const FT=['classic','daisy','poppy','tulip','star'],BR={bee:[14,30],ladybug:[12,26],ant:[9,20]},BUGS=Object.keys(BR);
const R1=a=>a[Math.floor(Math.random()*a.length)];
/* paper cut-outs share their outlines with the big shapes behind the page */
const CUTS=['tape','bloom','frond','tulip','sun','scallop','loop'],PATH={};
for(const[k,d]of Object.entries({tape:TAPE,bloom:BLOOM,frond:FROND,tulip:TULIP,leaf:LEAF,sun:SUN,scallop:SCALLOP,loop:LOOP}))PATH[k]=new Path2D(d);
const dot=(x,y,r)=>{cx.beginPath();cx.arc(x,y,r,0,7);cx.fill()};
function cutout(o){
 const h=o.h;cx.save();cx.translate(o.x,o.y);cx.rotate(o.rot);cx.scale(o.r/100,o.r/100);
 switch(o.t){
  case 'tape':cx.globalCompositeOperation='multiply';[h,h+28,h-28].forEach((q,i)=>{cx.save();cx.rotate(.14+i*1.0472);cx.fillStyle=hs(q,85,66,.7);cx.fill(PATH.tape);cx.restore()});cx.globalCompositeOperation='source-over';cx.fillStyle='rgba(255,252,246,.85)';dot(0,0,13);break;
  case 'bloom':cx.fillStyle=hs(h,85,60,.88);cx.fill(PATH.bloom);cx.fillStyle=hs(46,100,62,.9);dot(0,0,18);break;
  case 'frond':cx.fillStyle=hs(h,70,52,.85);cx.fill(PATH.frond);break;
  case 'tulip':cx.fillStyle=hs(h+150,50,48,.7);cx.fill(PATH.leaf);cx.fillStyle=hs(h,88,60,.88);cx.fill(PATH.tulip);cx.fillStyle=hs(44,95,58,.85);dot(0,8,13);break;
  case 'sun':cx.fillStyle=hs(h,95,62,.85);cx.fill(PATH.sun);cx.fillStyle=hs(h+30,100,72,.65);dot(0,0,40);break;
  case 'scallop':cx.fillStyle=hs(h,85,64,.88);cx.fill(PATH.scallop);cx.fillStyle='rgba(255,252,246,.8)';DOTS.forEach(([x,y])=>dot(x,y,7));dot(0,0,16);break;
  default:cx.strokeStyle=hs(h,85,58,.85);cx.lineWidth=17;cx.lineCap=cx.lineJoin='round';cx.stroke(PATH.loop);
 }
 cx.restore();
}
function make(x,y,r,k,hh,t){hh=hh??HUES[Math.floor(Math.random()*HUES.length)]+rnd(-12,12);
 r=Math.min(r,Math.min(w,h)/2-2);x=cl(x,r,w-r);y=cl(y,r,h-r);
 const bug=k in BR,o={x,y,vx:rnd(-60,60),vy:0,r,m:r*r,k,t:t||(k==='cut'?R1(CUTS):R1(FT)),bug,h:hh,ht:hh,rot:bug?0:rnd(0,6.28),vr:bug?0:rnd(-.8,.8),n:5+Math.floor(Math.random()*4),hit:0,dir:Math.random()<.5?-1:1,ph:rnd(0,6),tm:0,car:null,f:null};
 objs.push(o);if(objs.length>70)objs.shift();return o}
const pick=()=>{const t=tool==='mix'?R1(['globe','flower','cut','bug']):tool;return t==='bug'?R1(BUGS):t};
const bugR=(k,d)=>{const[a,b]=BR[k];return d<8?rnd(a,a+(b-a)*.4):cl(a+d*.2,a,b)};
const objectRadius=(kind,distance)=>kind in BR?bugR(kind,distance):cl(distance,18,Math.min(160,Math.min(w,h)/2-2));
function bugAI(o,dt,G,now){
 o.ph+=dt*(o.k==='bee'?45:o.k==='ant'?22:12);o.tm-=dt;
 let tgt=o.dir*1.5708;
 if(o.k==='bee'){
  if(!o.f||!objs.includes(o.f)){const fs=objs.filter(q=>q.k==='flower'||q.k==='cut');o.f=fs.length?R1(fs):null}
  const f=o.f,tx=(f?f.x:w/2+Math.sin(now/1400+o.dir)*w*.35)+Math.cos(o.ph*.04)*o.r*1.4,ty=(f?f.y-f.r*.3:h*.3)+Math.sin(o.ph*.05)*o.r*1.2;
  o.vx+=(tx-o.x)*5*dt;o.vy+=(ty-o.y)*5*dt;o.vx*=.985;o.vy*=.985;
  if(f&&o.tm<=0&&Math.hypot(f.x-o.x,f.y-o.y)<f.r+o.r){o.tm=1.8;const c=o.car;o.car=f.h;f.ht=c==null?f.ht+35:c;const fs=objs.filter(q=>(q.k==='flower'||q.k==='cut')&&q!==f);o.f=fs.length?R1(fs):f}
  tgt=Math.atan2(o.vy,o.vx)+1.5708;
 }else if(G){
  const sp=o.k==='ant'?120:55;
  if(o.y>=h-o.r-2){o.vx+=(o.dir*sp-o.vx)*.2;if(o.tm<=0){o.tm=rnd(1,4);if(Math.random()<.35)o.dir*=-1;if(Math.random()<.2)o.vy=-rnd(260,430)}}
  o.vy+=G*dt;
 }else{o.vx+=Math.cos(now/700+o.ph)*80*dt;o.vy+=Math.sin(now/900+o.ph)*80*dt;o.vx*=.995;o.vy*=.995;tgt=Math.atan2(o.vy,o.vx)+1.5708}
 if(o.x<o.r+3)o.dir=1;if(o.x>w-o.r-3)o.dir=-1;
 o.x+=o.vx*dt;o.y+=o.vy*dt;
 const da=Math.atan2(Math.sin(tgt-o.rot),Math.cos(tgt-o.rot));o.rot+=da*.15;
}
function petals(o,g){
 const r=o.r;cx.fillStyle=g;
 const ring=(c,rx,ry,cy)=>{for(let i=0;i<c;i++){cx.rotate(6.2832/c);cx.beginPath();cx.ellipse(0,cy*r,rx*r,ry*r,0,0,7);cx.fill()}};
 switch(o.t){
  case 'daisy':ring(16,.09,.42,-.56);cx.fillStyle=hs(48,100,58,.95);cx.beginPath();cx.arc(0,0,r*.2,0,7);cx.fill();return;
  case 'poppy':ring(5,.4,.36,-.46);cx.fillStyle=hs(o.h,40,18,.85);cx.beginPath();cx.arc(0,0,r*.14,0,7);cx.fill();for(let i=0;i<10;i++){cx.rotate(.628);cx.beginPath();cx.arc(0,-r*.22,r*.025,0,7);cx.fill()}return;
  case 'tulip':for(const s of[-1,0,1]){cx.save();cx.rotate(s*.38);cx.beginPath();cx.moveTo(0,0);cx.bezierCurveTo(-r*.45,-r*.35,-r*.3,-r*.85,0,-r);cx.bezierCurveTo(r*.3,-r*.85,r*.45,-r*.35,0,0);cx.fill();cx.restore()}return;
  case 'star':for(let i=0;i<8;i++){cx.rotate(.7854);cx.beginPath();cx.moveTo(0,0);cx.quadraticCurveTo(-r*.3,-r*.5,0,-r);cx.quadraticCurveTo(r*.3,-r*.5,0,0);cx.fill()}cx.fillStyle=hs(o.h+60,100,70,.9);cx.beginPath();cx.arc(0,0,r*.1,0,7);cx.fill();return;
  default:ring(o.n,o.n>6?.24:.31,.49,-.5);cx.fillStyle='rgba(255,255,255,.75)';cx.beginPath();cx.arc(0,0,r*.11,0,7);cx.fill();
 }
}
function drawBug(o){
 const u=o.r*(o.k==="ant"?.63:.75),dk='#2b1c12';cx.save();cx.translate(o.x,o.y);cx.rotate(o.rot);
 if(o.k==='bee'){
  const fl=.4+.6*Math.abs(Math.sin(o.ph));cx.fillStyle='rgba(255,255,255,.6)';
  for(const s of[-1,1]){cx.beginPath();cx.ellipse(s*.6*u,-.25*u,.55*u,.28*u*fl,s*.5,0,7);cx.fill()}
  cx.save();cx.fillStyle='hsl(46,100%,55%)';cx.beginPath();cx.ellipse(0,.1*u,.55*u,.85*u,0,0,7);cx.fill();cx.clip();cx.fillStyle=dk;cx.fillRect(-u,-.15*u,2*u,.28*u);cx.fillRect(-u,.42*u,2*u,.3*u);cx.restore();
  cx.fillStyle=dk;cx.beginPath();cx.arc(0,-.8*u,.34*u,0,7);cx.fill();
  if(o.car!=null){cx.fillStyle=hs(o.car,95,60,1);cx.beginPath();cx.arc(.5*u,.5*u,.2*u,0,7);cx.fill()}
 }else if(o.k==='ladybug'){
  cx.fillStyle='#1c1416';cx.beginPath();cx.arc(0,-.78*u,.38*u,0,7);cx.fill();
  cx.fillStyle='hsl(4,86%,50%)';cx.beginPath();cx.ellipse(0,.1*u,.8*u,.92*u,0,0,7);cx.fill();
  cx.strokeStyle='#1c1416';cx.lineWidth=.07*u;cx.beginPath();cx.moveTo(0,-.7*u);cx.lineTo(0,1*u);cx.stroke();
  cx.fillStyle='#1c1416';[[-.38,-.2],[.38,-.2],[-.42,.38],[.42,.38],[0,.7]].forEach(([a,b])=>{cx.beginPath();cx.arc(a*u,b*u,.16*u,0,7);cx.fill()});
  cx.fillStyle='rgba(255,255,255,.35)';cx.beginPath();cx.ellipse(-.3*u,-.15*u,.14*u,.3*u,.3,0,7);cx.fill();
 }else{
  const sw=Math.sin(o.ph);cx.strokeStyle=cx.fillStyle='#3b2418';cx.lineWidth=.1*u;cx.lineCap='round';
  for(let i=0;i<3;i++){const y=(-.1+i*.3)*u;for(const s of[-1,1]){cx.beginPath();cx.moveTo(0,y);cx.lineTo(s*.95*u,y+sw*(i%2?-1:1)*.35*u);cx.stroke()}}
  for(const s of[-1,1]){cx.beginPath();cx.moveTo(s*.12*u,-.8*u);cx.lineTo(s*.42*u,-1.2*u);cx.stroke()}
  [[.85,.5,.68],[.15,.34,.42],[-.5,.34,.34]].forEach(([y,a,b])=>{cx.beginPath();cx.ellipse(0,y*u,a*u,b*u,0,0,7);cx.fill()});
 }
 cx.restore();
}
function step(dt,now){
 const G=grav?1500:0;
 for(const o of objs){
  if(drag&&drag.o===o)continue;
  if(o.bug){bugAI(o,dt,G,now);continue}
  o.vy+=G*dt;o.x+=o.vx*dt;o.y+=o.vy*dt;o.rot+=o.vr*dt;o.vr*=.996;
  if(!grav){o.vx*=.9995;o.vy*=.9995}
 }
 for(let i=0;i<objs.length;i++)for(let j=i+1;j<objs.length;j++){
  const a=objs[i],b=objs[j],dx=b.x-a.x,dy=b.y-a.y,mn=a.r+b.r;
  if(dx*dx+dy*dy>=mn*mn||(a.k==='bee'&&b.k!=='bee')||(b.k==='bee'&&a.k!=='bee'))continue;
  const dist=Math.hypot(dx,dy)||.01,nx=dx/dist,ny=dy/dist;
  const ia=drag&&drag.o===a?0:1/a.m,ib=drag&&drag.o===b?0:1/b.m,is=ia+ib;if(!is)continue;
  const ov=mn-dist;a.x-=nx*ov*ia/is;a.y-=ny*ov*ia/is;b.x+=nx*ov*ib/is;b.y+=ny*ov*ib/is;
  const vn=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
  if(vn<0){const j2=-1.85*vn/is;a.vx-=j2*ia*nx;a.vy-=j2*ia*ny;b.vx+=j2*ib*nx;b.vy+=j2*ib*ny;a.vr-=vn*.002;b.vr+=vn*.002;
   if(vn<-60&&!a.bug&&!b.bug&&now-a.hit>300&&now-b.hit>300){a.hit=b.hit=now;const ha=a.ht,hb=b.ht;if(Math.abs(ha-hb)%360<25)a.ht+=70;else{a.ht=hb;b.ht=ha}}}
 }
 for(const o of objs){
  if(o.x<o.r){o.x=o.r;o.vx=Math.abs(o.vx)*.8}
  if(o.x>w-o.r){o.x=w-o.r;o.vx=-Math.abs(o.vx)*.8}
  if(o.y<o.r){o.y=o.r;o.vy=Math.abs(o.vy)*.8}
  if(o.y>h-o.r){o.y=h-o.r;o.vy=Math.abs(o.vy)<60?0:-Math.abs(o.vy)*.78;o.vx*=.99;o.vr+=(o.vx/o.r-o.vr)*.05}
 }
}
function draw(o){
 o.h+=(o.ht-o.h)*.12;
 if(o.bug){drawBug(o);return}
 if(o.k==='cut'){cutout(o);return}
 if(o.k==='globe'){
  const g=cx.createRadialGradient(o.x-o.r*.18,o.y-o.r*.18,0,o.x,o.y,o.r);
  g.addColorStop(0,hs(o.h+38,100,66,1));g.addColorStop(.5,hs(o.h,92,60,.92));g.addColorStop(1,hs(o.h-28,90,62,0));
  cx.fillStyle=g;cx.beginPath();cx.arc(o.x,o.y,o.r,0,7);cx.fill();
 }else{
  cx.save();cx.translate(o.x,o.y);cx.rotate(o.rot);
  const g=cx.createRadialGradient(0,0,0,0,0,o.r);g.addColorStop(0,hs(o.h+35,100,68,.95));g.addColorStop(1,hs(o.h,90,62,.5));
  petals(o,g);cx.restore();
 }
}
function loop(now){
 requestAnimationFrame(loop);if(!vis)return;
 const dt=Math.min(.033,(now-last)/1000)||.016;last=now;
 if(drag){const o=drag.o;o.vx=cl(o.vx+((drag.px-o.x)/dt-o.vx)*.4,-2500,2500);o.vy=cl(o.vy+((drag.py-o.y)/dt-o.vy)*.4,-2500,2500);o.x=drag.px;o.y=drag.py}
 for(let s=0;s<3;s++)step(dt/3,now);
 cx.setTransform(d,0,0,d,0,0);cx.clearRect(0,0,w,h);
 objs.forEach(draw);
 if(mk){const dm=Math.hypot(mk.px-mk.x,mk.py-mk.y),bg=mk.k in BR,r=dm<8?mk.initialRadius:objectRadius(mk.k,dm);const x=cl(mk.x,r,w-r),y=cl(mk.y,r,h-r);cx.globalAlpha=.7;draw({x,y,r,k:mk.k,t:mk.t,bug:bg,ph:now/60,dir:1,car:null,h:mk.h,ht:mk.h,rot:bg?0:now/900,n:6});cx.globalAlpha=1;cx.strokeStyle=hs(mk.h,90,45,.5);cx.setLineDash([5,6]);cx.beginPath();cx.arc(x,y,r-1,0,7);cx.stroke();cx.setLineDash([])}
 cx.save();cx.globalCompositeOperation='source-atop';cx.setTransform(1,0,0,1,0,0);cx.fillStyle=nz;cx.fillRect(0,0,cv.width,cv.height);cx.restore();
}
requestAnimationFrame(loop);
const P=e=>{const r=cv.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}};
cv.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0)return;
 cv.setPointerCapture(e.pointerId);const p=P(e);let hit=null;
 for(let i=objs.length-1;i>=0;i--){const o=objs[i];if(Math.hypot(o.x-p.x,o.y-p.y)<(e.pointerType==="touch"?Math.max(22,o.r):o.r)){hit=o;break}}
 pulse();
 if(hit){objs.push(objs.splice(objs.indexOf(hit),1)[0]);drag={o:hit,px:p.x,py:p.y,x0:p.x,y0:p.y,moved:0}}
 else{
  const k=pick();
  mk={x:p.x,y:p.y,px:p.x,py:p.y,k,t:k==='cut'?R1(CUTS):R1(FT),h:HUES[Math.floor(Math.random()*HUES.length)]+rnd(-12,12),initialRadius:objectRadius(k,32)};
 }
});
cv.addEventListener('pointermove',e=>{
 if(!e.isPrimary)return;
 const p=P(e);
 if(drag){drag.px=cl(p.x,drag.o.r,w-drag.o.r);drag.py=cl(p.y,drag.o.r,h-drag.o.r);drag.moved=Math.max(drag.moved,Math.hypot(p.x-drag.x0,p.y-drag.y0))}
 else if(mk){mk.px=p.x;mk.py=p.y}
});
cv.addEventListener('pointerup',e=>{
 if(!e.isPrimary)return;
 if(drag){if(drag.moved<(e.pointerType==="touch"?12:6)){if(drag.o.bug){drag.o.dir*=-1;drag.o.vy=-480;drag.o.vx=0}else{drag.o.ht+=55;drag.o.hit=performance.now();drag.o.vx=drag.o.vy=0}}drag=null}
 else if(mk){const p=P(e),distance=Math.hypot(p.x-mk.x,p.y-mk.y),r=distance<8?mk.initialRadius:objectRadius(mk.k,distance);make(mk.x,mk.y,r,mk.k,mk.h,mk.t);mk=null}
});
for(const type of ['pointercancel','lostpointercapture'])cv.addEventListener(type,e=>{if(e.isPrimary){drag=null;mk=null}});
cv.addEventListener('keydown',e=>{
 if(e.repeat||(e.key!=='Enter'&&e.key!==' '))return;
 e.preventDefault();
 const kind=pick();
 make(rnd(.25,.75)*w,.22*h,objectRadius(kind,38),kind);
});
document.querySelectorAll('.tl').forEach(b=>b.onclick=()=>{tool=b.dataset.t;document.querySelectorAll('.tl').forEach(x=>x.setAttribute('aria-pressed',x===b))});
$('#gv').onclick=e=>{grav=!grav;e.target.setAttribute('aria-pressed',grav);e.target.textContent=grav?'Gravity on':'Gravity off'};
$('#sk').onclick=()=>objs.forEach(o=>{o.vx+=rnd(-700,700);o.vy-=rnd(300,1100);o.vr+=rnd(-4,4)});
$('#cr').onclick=()=>{objs.length=0};
new IntersectionObserver(es=>{vis=es[0].isIntersecting;if(vis&&!seeded){seeded=true;fit();if(motion.matches)return;for(let i=0;i<7;i++)make(rnd(.15,.85)*w,rnd(.05,.5)*h,rnd(28,64),['globe','flower','cut'][i%3]);['bee','bee','ladybug','ant','ant'].forEach(k=>make(rnd(.1,.9)*w,rnd(.1,.5)*h,bugR(k,0),k))}},{threshold:.1}).observe(cv);
})();

/* Header and hint on small screens: the hint fades once you've started scrolling; on phones
   the header sits on a frosted bar once the page moves, tucks away while you scroll down and
   comes back on any scroll up. */
(()=>{
 const root=document.documentElement,hint=document.getElementById('hint'),phone=matchMedia('(max-width: 680px), (max-height: 500px) and (pointer: coarse)');
 let lastY=scrollY;
 const onScroll=()=>{
  const y=Math.max(0,scrollY);
  root.classList.toggle('eden-scrolled',y>12);
  if(hint&&y>innerHeight*.6)hint.style.opacity=0;
  const busy=document.activeElement&&document.activeElement.closest&&document.activeElement.closest('.topbar');
  if(!phone.matches||y<120||busy){root.classList.remove('nav-tucked');lastY=y;return}
  if(Math.abs(y-lastY)<8)return;
  root.classList.toggle('nav-tucked',y>lastY);lastY=y;
 };
 addEventListener('scroll',onScroll,{passive:true});onScroll();
})();
