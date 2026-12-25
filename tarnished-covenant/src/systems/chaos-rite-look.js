/* --- Chaos and Rite looks (v2.12): the Frenzied Seal and the Constellation ---
   Chaos is madness: a seal ringed by a live yellow fire that surges when the
   seal breaks. The Odd Rite is a constellation: one star per rank (Minor 3,
   True 5, Grand 7), drawn star by star, its shape seeded from the Rite's name.
   Display only: no state is read or written here beyond what the old markup
   showed, and the buttons keep their ids (#triggerChaos, #ackChaos).
   Chosen from the design canvas "Chaos and Rite: alternative looks" on
   2026-12-25. */

// The fire: one WebGL canvas for the whole app, moved into whichever host
// needs it, so a re-render never makes a new GL context (iOS caps them).
const TC_FIRE_FS="precision mediump float;uniform vec2 r;uniform float t;uniform float k;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.02+vec2(1.7,9.2);a*=.5;}return v;}void main(){vec2 uv=gl_FragCoord.xy/r;float x=(uv.x-.5)*r.x/r.y;float s=t;float kk=clamp(k,0.,1.35);float k1=clamp(k,0.,1.);float top=mix(1.,1.2,kk);float wid=mix(.58,.54,k1);vec2 q=vec2(fbm(vec2(x*2.2,uv.y*2.-s*1.1)),fbm(vec2(x*2.2+4.,uv.y*2.-s*1.3)));vec2 p=vec2(x,uv.y)+(q-.5)*vec2(.22,.12)*(.3+uv.y);float env=1.-smoothstep(wid*.3,wid,abs(p.x)+max(p.y,0.)*.1);float tall=top*(.28+.95*fbm(vec2(p.x*7.,-s*1.1)))*(.55+.45*env)*(1.-.35*smoothstep(0.,wid,abs(p.x)));float y=clamp(p.y/max(tall,.05),0.,1.6);float body=(1.-y)*env;float lick=fbm(vec2(p.x*8.,p.y*3.2-s*2.6));float cut=fbm(vec2(p.x*14.,p.y*1.6-s*1.8));float fire=body*1.15+((lick-.5)*.95+(cut-.55)*.6*y)*env*(1.-smoothstep(1.,1.5,y));fire=pow(clamp(fire,0.,1.),1.35);vec3 c=vec3(.2,.13,.01);c=mix(c,vec3(.62,.44,.03),smoothstep(.05,.3,fire));c=mix(c,vec3(.94,.74,.06),smoothstep(.28,.55,fire));c=mix(c,vec3(1.,.9,.3),smoothstep(.52,.78,fire));c=mix(c,vec3(1.,.99,.84),smoothstep(.84,1.,fire));c+=vec3(.02,.05,-.02)*smoothstep(.2,.5,fire);float al=smoothstep(.0,.2,fire)*smoothstep(0.,.07,uv.y)*(1.-smoothstep(.9,1.,uv.y));gl_FragColor=vec4(c*al,al);}";
const tcFire={cv:null,gl:null,u:null,k:0,goal:0,flare:0,raf:0,start:0,failed:false,visible:true,io:null};
function tcFireStill(){return document.documentElement.classList.contains('tc-pref-still')||Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);}
function tcFireInit(){
  if(tcFire.gl)return true;if(tcFire.failed)return false;
  try{
    const cv=document.createElement('canvas');cv.className='tc-fire-canvas';cv.setAttribute('aria-hidden','true');
    const gl=cv.getContext('webgl',{premultipliedAlpha:true,alpha:true,antialias:false,powerPreference:'low-power'});
    if(!gl)throw new Error('no webgl');
    const mk=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);return s;};
    const pr=gl.createProgram();
    gl.attachShader(pr,mk(gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
    gl.attachShader(pr,mk(gl.FRAGMENT_SHADER,TC_FIRE_FS));gl.linkProgram(pr);
    if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw new Error('fire shader');
    gl.useProgram(pr);
    const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const loc=gl.getAttribLocation(pr,'a');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
    cv.addEventListener('webglcontextlost',e=>{e.preventDefault();tcFire.failed=true;tcFire.gl=null;cancelAnimationFrame(tcFire.raf);tcFire.raf=0;cv.parentNode?.classList.add('tc-fire-off');});
    tcFire.cv=cv;tcFire.gl=gl;tcFire.u={r:gl.getUniformLocation(pr,'r'),t:gl.getUniformLocation(pr,'t'),k:gl.getUniformLocation(pr,'k')};
    if(typeof IntersectionObserver!=='undefined'){tcFire.io=new IntersectionObserver(es=>{for(const e of es)tcFire.visible=e.isIntersecting;if(tcFire.visible)tcFireKick();});tcFire.io.observe(cv);}
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)tcFireKick();});
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.addEventListener?.('change',()=>tcFireKick());
    return true;
  }catch(error){tcFire.failed=true;return false;}
}
function tcFireSize(){
  const cv=tcFire.cv,host=cv?.parentNode;if(!host)return;
  const r=host.getBoundingClientRect(),w=r.width||330,hh=r.height||280;
  // The fire is soft, so it renders at a fraction of the screen's pixels.
  const s=Math.min(window.devicePixelRatio||1,2)*.6,W=Math.max(80,Math.round(w*s)),H=Math.max(80,Math.round(hh*s));
  if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
}
function tcFireDraw(time){
  const gl=tcFire.gl,cv=tcFire.cv;if(!gl||!cv)return;
  gl.viewport(0,0,cv.width,cv.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(tcFire.u.r,cv.width,cv.height);gl.uniform1f(tcFire.u.t,time);gl.uniform1f(tcFire.u.k,tcFire.k);
  gl.drawArrays(gl.TRIANGLES,0,3);
}
function tcFireKick(){
  if(!tcFire.gl||!tcFire.cv?.isConnected)return;
  tcFireSize();
  if(tcFireStill()){cancelAnimationFrame(tcFire.raf);tcFire.raf=0;tcFire.k=tcFire.goal;tcFire.flare=0;tcFireDraw(4.2);return;}
  if(tcFire.raf)return;
  if(!tcFire.start)tcFire.start=performance.now();
  const loop=now=>{
    if(!tcFire.cv?.isConnected||document.hidden||!tcFire.visible||!tcFire.gl){tcFire.raf=0;return;}
    tcFire.k+=(tcFire.goal+tcFire.flare-tcFire.k)*.06;tcFire.flare*=.965;
    tcFireDraw((now-tcFire.start)/1000);
    tcFire.raf=requestAnimationFrame(loop);
  };
  tcFire.raf=requestAnimationFrame(loop);
}
// goal: 0 a low fire behind the seal, 1 the full blaze. surge: start from low.
function tcFireMount(host,{goal=0,flare=0,surge=false}={}){
  if(!host)return;
  if(!tcFireInit()){host.classList.add('tc-fire-off');return;}
  if(tcFire.cv.parentNode!==host)host.appendChild(tcFire.cv);
  if(surge)tcFire.k=0;else if(tcFire.goal!==goal&&!tcFire.raf)tcFire.k=goal;
  tcFire.goal=goal;if(flare)tcFire.flare=flare;
  tcFireKick();
}

// Pieces.
function tcMadnessSealSvg(){
  return `<svg viewBox="0 0 150 150" aria-hidden="true"><circle cx="75" cy="75" r="62" fill="none" stroke="#e0b43a" stroke-width="1.4"/><circle cx="75" cy="75" r="54" fill="none" stroke="#e0b43a" stroke-width=".6" stroke-dasharray="2 4"/><path d="M38 76 C54 60 96 60 112 76 C96 90 54 90 38 76 Z" fill="none" stroke="#ffd23a" stroke-width="1.6"/><path d="M44 78 C58 86 92 86 106 78" fill="none" stroke="#ffd23a" stroke-width="1.6"/><path d="M54 84 l-4 8 M66 87 l-2 9 M84 87 l2 9 M96 84 l4 8" stroke="#ffd23a" stroke-width="1.2" stroke-linecap="round"/></svg>`;
}
function tcMadnessEyeSvg(){
  return `<svg class="tc-madness-eye" viewBox="0 0 110 56" aria-hidden="true"><path d="M4 28 C28 2 82 2 106 28 C82 54 28 54 4 28 Z" fill="#1a1004" stroke="#fff2b8" stroke-width="2"/><circle cx="55" cy="28" r="15" fill="#ffd23a"/><circle cx="55" cy="28" r="6.5" fill="#1a0e02"/><circle cx="50" cy="23" r="2.4" fill="#fff8d8"/></svg>`;
}
const TC_FIRE_FALLBACK='<svg class="tc-fire-fallback" viewBox="0 0 330 300" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><path d="M70 300 C60 230 110 220 96 160 C126 190 132 140 126 100 C166 150 160 190 176 205 C182 160 200 130 192 80 C236 130 246 180 240 220 C262 205 270 175 266 150 C296 210 286 260 270 300 Z" fill="#e0a010" opacity=".75"/></svg>';
function tcFireHostMarkup(){return `<div class="tc-fire-host" aria-hidden="true"><span class="tc-fire-bed"></span>${TC_FIRE_FALLBACK}</div>`;}
function tcHashText(text){let x=2166136261;for(const ch of String(text||'')){x^=ch.charCodeAt(0);x=Math.imul(x,16777619)>>>0;}return x>>>0;}
function tcTitleWords(text){
  const small=new Set(['a','an','and','the','of','or','no','to','in','on','for']);
  return String(text||'').toLowerCase().split(/(\s+|-)/).map((w,i)=>/^\s+$|^-$/.test(w)?w:(i&&small.has(w)?w:w.charAt(0).toUpperCase()+w.slice(1))).join('');
}
// The decree without its name in front, so the name is not said twice.
function tcDecreeBody(consequence,name){
  const text=String(consequence||'');const head=String(name||'').toUpperCase();
  if(head&&text.toUpperCase().startsWith(head+':')){const rest=text.slice(head.length+1).trim();return rest.charAt(0).toUpperCase()+rest.slice(1);}
  return text;
}
function tcChaosQuip(c,name){
  if(name==='DARK SOULS DEPARTMENT')return 'The Covenant has requested older, worse game design.';
  return chaosQuips[tcHashText(c?.id||c?.chaosConsequence)%chaosQuips.length];
}

// The Chaos panel.
function tcMadnessPanelMarkup(state){
  const c=state.current,trigger=personalizePlayers(c.chaosTrigger||'',state);
  if(!c.chaosTriggered){
    return `<div class="tc-madness" data-state="sealed"><div class="tc-madness-body">
      <div class="tc-madness-kicker">The flame waits behind the seal</div>
      <p class="tc-madness-trigger">${h(tcSentence(trigger))}</p>
      <div class="tc-madness-stage">${tcFireHostMarkup()}
        <button type="button" id="triggerChaos" class="tc-madness-seal" aria-label="Break the seal. Only when this happens in the fight.">${tcMadnessSealSvg()}</button>
      </div>
      <div class="tc-madness-cta">Press the seal to let it in</div>
      <p class="tc-madness-note">Only when it happens in the fight.</p>
    </div></div>`;
  }
  const name=chaosEventName(c.chaosConsequence||'');
  return `<div class="tc-madness" data-state="broken"><div class="tc-madness-body">
    <div class="tc-madness-kicker">Madness has the field</div>
    <div class="tc-madness-stage low">${tcFireHostMarkup()}${tcMadnessEyeSvg()}</div>
    <h4 class="tc-madness-name">${h(tcTitleWords(name))}</h4>
    <p class="tc-madness-decree">${h(personalizePlayers(tcDecreeBody(c.chaosConsequence,name),state))}</p>
    <p class="tc-madness-note">Trigger: ${h(tcSentence(trigger))}</p>
  </div></div>`;
}

// The Odd Rite as a constellation.
const TC_RITE_STARS={Minor:3,True:5,Grand:7};
function tcRng(seed){let a=seed>>>0||1;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function tcConstellation(name,count){
  const rnd=tcRng(tcHashText(name)),pts=[];
  for(let tries=0;pts.length<count&&tries<600;tries++){
    const p=[34+rnd()*252,26+rnd()*148];
    if(pts.every(q=>Math.hypot(q[0]-p[0],q[1]-p[1])>(count>5?46:58)))pts.push(p);
  }
  while(pts.length<count)pts.push([34+rnd()*252,26+rnd()*148]);
  // A walk from the leftmost star to its nearest unvisited neighbour, then one branch.
  const left=pts.reduce((m,p,i)=>p[0]<pts[m][0]?i:m,0),order=[left],used=new Set([left]);
  while(order.length<pts.length){const last=pts[order[order.length-1]];let best=-1,d=1e9;pts.forEach((p,i)=>{if(used.has(i))return;const dd=Math.hypot(p[0]-last[0],p[1]-last[1]);if(dd<d){d=dd;best=i;}});order.push(best);used.add(best);}
  const f=n=>n.toFixed(1);
  let d='M'+order.map(i=>`${f(pts[i][0])} ${f(pts[i][1])}`).join(' L');
  if(count>=5){const a=order[1],b=order[count-1];d+=` M${f(pts[a][0])} ${f(pts[a][1])} L${f(pts[b][0])} ${f(pts[b][1])}`;}
  const dust=Array.from({length:14},()=>[rnd()*320,rnd()*200,.5+rnd()*.9]);
  return {pts:order.map(i=>pts[i]),d,dust};
}
let tcStarsDrawn='',tcStarsAt=0;
// A re-render (a sync echo, say) inside the first moments carries the drawing
// on from where it was instead of starting it again or cutting it short.
const TC_LOOK_PLAY_MS=2600;
function tcLookPhase(key,last,at){
  const now=performance.now();
  if(key!==last)return {play:true,skip:0,at:now};
  const t=now-at;return t<TC_LOOK_PLAY_MS?{play:true,skip:t/1000,at}:{play:false,skip:0,at};
}
function tcStarsMarkup(state,animate,skip=0){
  const w=state.current.weirdness||{},tier=TC_RITE_STARS[w.tier]?w.tier:'True',n=TC_RITE_STARS[tier];
  const favor=Number(w.favor??1),sky=tcConstellation(w.name||'Rite',n);
  const words={3:'Three',5:'Five',7:'Seven'};
  return `<div class="tc-stars ${animate?'drawing':''}" data-tier="${h(tier)}" style="--skip:-${Number(skip).toFixed(2)}s">
    <svg class="tc-stars-sky" viewBox="0 0 320 200" role="img" aria-label="${n} stars drawn into a constellation: a ${h(tier)} Rite">
      <g class="tc-stars-dust">${sky.dust.map(([x,y,r],i)=>`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" style="--i:${i}"/>`).join('')}</g>
      <path class="tc-stars-line" pathLength="1" d="${sky.d}"/>
      <g class="tc-stars-points">${sky.pts.map(([x,y],i)=>`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i===0||i===n-1?4.2:3.4+(i%3)*.6}" style="--i:${i}"/>`).join('')}</g>
    </svg>
    <div class="tc-stars-tier">${words[n]} stars · ${h(tier)} Rite · ${favor>0?`+${favor} Favor`:'no Favor'}</div>
    <h4 class="tc-stars-name">${h(w.name||'No Rite')}</h4>
    <p class="tc-stars-text">${h(personalizePlayers(w.text||'',state))}</p>
  </div>`;
}

// Put both in place after every Encounter render.
function tcDecorateChaosRite(){
  const state=run?.state,c=state?.current;if(!c)return;
  const chaosPanel=app.querySelector('.tc-encounter-panel[data-panel="chaos"]');
  const oldChaos=chaosPanel?.querySelector('.tc-feature.chaos');
  if(oldChaos){
    const box=document.createElement('div');box.innerHTML=tcMadnessPanelMarkup(state);
    const next=box.firstElementChild;oldChaos.replaceWith(next);
    next.querySelector('#triggerChaos')?.addEventListener('click',()=>commit(triggerChaos(run.state,playerName())));
    const host=next.querySelector('.tc-fire-host');
    requestAnimationFrame(()=>tcFireMount(host,{goal:c.chaosTriggered?.62:0}));
  }
  const ritePanel=app.querySelector('.tc-encounter-panel[data-panel="rite"]');
  const oldRite=ritePanel?.querySelector('.tc-feature.rite');
  if(oldRite){
    const key=`${c.id||''}|${c.weirdness?.name||''}`,ph=tcLookPhase(key,tcStarsDrawn,tcStarsAt);tcStarsDrawn=key;tcStarsAt=ph.at;
    const box=document.createElement('div');box.innerHTML=tcStarsMarkup(state,ph.play,ph.skip);
    oldRite.replaceWith(box.firstElementChild);
  }
}
const tcRenderEncounterBeforeLooks=renderEncounter;
renderEncounter=function(){tcRenderEncounterBeforeLooks();try{tcDecorateChaosRite();}catch(error){console.warn('Chaos and Rite look skipped',error);}};

// The moment the seal breaks: its own screen, played once per decree.
let tcMadnessShown='',tcMadnessAt=0;
renderChaosEvent=function(){
  const c=run.state.current,state=run.state;
  const name=chaosEventName(c.chaosConsequence||''),reward=Number(c.chaosFavor??1);
  const key=`${c.id||''}|${c.chaosConsequence||''}`,ph=tcLookPhase(key,tcMadnessShown,tcMadnessAt),first=ph.play&&ph.skip===0;tcMadnessShown=key;tcMadnessAt=ph.at;
  const sparks=Array.from({length:7},(_,i)=>`<i class="tc-madness-spark" style="--x:${8+(i*37)%86}%;--d:${((i%5)-2)*9}px;--delay:${-(i*.53).toFixed(2)}s"></i>`).join('');
  app.innerHTML=`<section class="tc-chaos-event tc-madness-event${ph.play?' reveal':''}" style="--skip:-${ph.skip.toFixed(2)}s">
    <div class="tc-madness-sparks" aria-hidden="true">${sparks}</div>
    <div class="tc-madness-wash" aria-hidden="true"></div>
    <div class="tc-madness-head"><strong>Encounter</strong><span>${reward>0?`+${reward} Favor if survived`:'No Favor'}</span></div>
    <div class="tc-madness-reveal">
      <div class="tc-madness-stage big">${tcFireHostMarkup()}<span class="tc-madness-ash" aria-hidden="true">${tcMadnessSealSvg()}</span>${tcMadnessEyeSvg()}</div>
      <div class="tc-madness-kicker">Madness takes the field</div>
      <h2 class="tc-madness-name">${h(tcTitleWords(name))}</h2>
      <div class="tc-chaos-reading"><p class="tc-madness-decree">${h(personalizePlayers(tcDecreeBody(c.chaosConsequence,name),state))}</p></div>
      <p class="tc-madness-quip">“${h(tcChaosQuip(c,name))}”</p>
      <button id="ackChaos" type="button" class="tc-madness-endure">Endure decree</button>
    </div>
  </section>${navMarkup('encounter')}`;
  bindNav();
  document.querySelector('#ackChaos').addEventListener('click',()=>{acknowledgedChaos.add(c.id);uiScreen='encounter';renderRun();});
  const host=app.querySelector('.tc-madness-event .tc-fire-host');
  requestAnimationFrame(()=>tcFireMount(host,first?{goal:1,flare:.35,surge:true}:{goal:1}));
};
