/* --- Feel: finger-tracked pages, draggable sheets, haptic ticks ---
   Presentation only: no state, storage or save behaviour changes. Every page
   change still goes through the tab buttons and every sheet still closes
   through its own close button, so the app's logic sees exactly what it saw
   before.

   Motion here follows two rules: whatever is on screen moves from where it
   actually is (never from where it was headed), and when a finger lets go the
   motion carries on at the finger's speed. Both come from a small spring. */

// Critically damped by default (damping 1: no overshoot). `response` is
// roughly how long it takes to get there, in seconds. Fixed-step integration
// keeps it stable on slow frames.
function tcSpring(o){
  const k=Math.pow(2*Math.PI/o.response,2),c=4*Math.PI*(o.damping??1)/o.response;
  let x=o.from-o.to,v=o.v||0,last=performance.now(),raf=0,stopped=false;
  const step=now=>{
    if(stopped)return;
    let dt=Math.min(.064,Math.max(0,(now-last)/1000));last=now;
    while(dt>0){const h=Math.min(1/240,dt),a=-k*x-c*v;v+=a*h;x+=v*h;dt-=h;}
    const done=o.until?o.until(o.to+x,v):(Math.abs(x)<.4&&Math.abs(v)<8);
    if(done){if(!o.until){x=0;v=0;}stopped=true;o.onUpdate(o.to+x,v);o.onDone?.();return;}
    o.onUpdate(o.to+x,v);raf=requestAnimationFrame(step);
  };
  raf=requestAnimationFrame(step);
  return {stop(){stopped=true;cancelAnimationFrame(raf);},get value(){return o.to+x;},get velocity(){return v;}};
}
// Where a flick would come to rest if it kept decelerating like a scroll
// (Apple's projection, decelerationRate .998).
const tcProject=v=>(v/1000)*.998/(1-.998);
// Past an edge the page follows less and less, so it reads as "nothing more
// this way" rather than frozen.
const tcRubber=(over,dim)=>(over*dim*.55)/(dim+.55*Math.abs(over));
// Release speed in px/s from the last ~100ms of movement.
function tcReleaseVelocity(hist,key){
  if(hist.length<2)return 0;
  const last=hist[hist.length-1];let first=hist[0];
  for(const p of hist)if(last.t-p.t<=100){first=p;break;}
  const dt=last.t-first.t;return dt>0?(last[key]-first[key])/dt*1000:0;
}
const tcStill=()=>Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
let tcSuppressClickUntil=0;
document.addEventListener('click',event=>{
  // A drag that ends over a button is not a tap on that button.
  if(event.isTrusted&&performance.now()<tcSuppressClickUntil){event.preventDefault();event.stopPropagation();tcSuppressClickUntil=0;}
},true);

/* 1. Pages (Grace and Encounter). The track's scroll position stays the
   app's page index; the panels ride on a transform offset (tx) on top of it,
   which is what the finger and the spring move. */
const TC_PAGE_SPRING={damping:1,response:.36};
const tcPageState=track=>track.__tcPage||(track.__tcPage={tx:0,spring:null});
// While a page is moving, the bottom bar's blur and the endless animations
// inside the pages pause (CSS: html.tc-paging). Re-blurring the bar and
// redrawing a live flame on every frame of a slide is what made swipes
// stutter on iPhone.
function tcPagingOn(on){document.documentElement.classList.toggle('tc-paging',Boolean(on));}
// Pages only slide: a plain translate is something the phone can move
// without redrawing the page.
function tcPaintPages(track,tx){
  const still=Math.abs(tx)<.5;
  for(const panel of track.children){
    if(still){if(panel.style.transform)panel.style.transform='';if(panel.style.opacity)panel.style.opacity='';continue;}
    panel.style.transform=`translate3d(${tx.toFixed(1)}px,0,0)`;
  }
  tcPagingOn(!still||Boolean(tcPageDrag?.on));
}
function tcSettlePages(track,v){
  const st=tcPageState(track);st.spring?.stop();
  if(Math.abs(st.tx)<.5&&Math.abs(v)<8){st.tx=0;st.spring=null;tcPaintPages(track,0);return;}
  st.spring=tcSpring({from:st.tx,to:0,v,...TC_PAGE_SPRING,
    onUpdate:x=>{if(!track.isConnected){st.spring?.stop();return;}st.tx=x;tcPaintPages(track,x);},
    onDone:()=>{st.spring=null;if(!tcPageDrag?.on)tcPagingOn(false);}});
}
// Replaces restyle.js's fixed-length turn. Called after the app's own tab
// handler; also how a released drag turns the page.
tcAnimateTrackTo=function(track,index){
  if(!track)return;
  const st=tcPageState(track),w=track.clientWidth||1,target=Math.max(0,index)*w,dist=target-track.scrollLeft;
  const fling=track.__tcFlingV||0;track.__tcFlingV=0;
  (track.__tcFlip||[]).forEach(anim=>{try{anim.cancel();}catch(_){}});track.__tcFlip=null;
  track.scrollLeft=target;track.dispatchEvent(new Event('scroll'));
  if(tcStill()){
    st.spring?.stop();st.spring=null;st.tx=0;tcPaintPages(track,0);
    if(Math.abs(dist)>=1)track.children[Math.round(target/w)]?.animate?.([{opacity:.3},{opacity:1}],{duration:160,easing:'ease-out'});
    return;
  }
  // Keep every panel exactly where it is on screen, then let it settle.
  const v=fling||(st.spring?st.spring.velocity:0);st.spring?.stop();st.spring=null;
  st.tx+=dist;tcPaintPages(track,st.tx);tcSettlePages(track,v);
};
let tcPageDrag=null;
// Touch events rather than pointer events: inside a page that scrolls on its
// own, Safari may claim a sideways pan and cancel pointer events, but touch
// events keep coming.
document.addEventListener('touchstart',event=>{
  tcPageDrag=null;
  if(event.touches.length!==1)return;
  const track=event.target.closest?.('.tc-encounter-track,.tc-sanctuary-track');
  if(!track||event.target.closest('input,select,textarea,[data-no-swipe]'))return;
  const st=tcPageState(track),caught=Boolean(st.spring),t=event.touches[0];
  // Touching a moving page catches it where it is.
  st.spring?.stop();st.spring=null;
  tcPageDrag={track,id:t.identifier,x0:t.clientX,y0:t.clientY,tx0:st.tx,on:false,caught,hist:[]};
},{capture:true,passive:true});
document.addEventListener('touchmove',event=>{
  const d=tcPageDrag;if(!d)return;
  const t=[...event.touches].find(x=>x.identifier===d.id);if(!t)return;
  if(!d.track.isConnected){tcPageDrag=null;return;}
  const dx=t.clientX-d.x0,dy=t.clientY-d.y0;
  if(!d.on){
    if(Math.hypot(dx,dy)<10)return;
    if(Math.abs(dx)<=Math.abs(dy)*1.2){tcPageDrag=null;if(d.caught)tcSettlePages(d.track,0);return;}
    // Committed to a sideways drag: track from here so nothing jumps.
    d.on=true;d.x0=t.clientX;d.startX=t.clientX;tcPagingOn(true);
  }
  d.lastX=t.clientX;d.hist.push({x:t.clientX,t:performance.now()});if(d.hist.length>12)d.hist.shift();
  if(tcStill())return;
  const st=tcPageState(d.track),w=d.track.clientWidth||1,count=tcPagingTabs(d.track)?.querySelectorAll('button').length||1;
  const index=Math.round(d.track.scrollLeft/w);
  let tx=d.tx0+(t.clientX-d.x0);
  if(index<=0&&tx>0)tx=tcRubber(tx,w);
  if(index>=count-1&&tx<0)tx=-tcRubber(-tx,w);
  st.tx=tx;tcPaintPages(d.track,tx);
},{capture:true,passive:true});
function tcReleasePage(event,cancelled){
  const d=tcPageDrag;if(!d)return;
  if(![...event.changedTouches].some(x=>x.identifier===d.id))return;
  tcPageDrag=null;
  if(!d.track.isConnected)return;
  if(!d.on){if(d.caught)tcSettlePages(d.track,0);return;}
  tcPagingOn(false);
  tcSuppressClickUntil=performance.now()+400;
  const st=tcPageState(d.track),w=d.track.clientWidth||1,buttons=[...(tcPagingTabs(d.track)?.querySelectorAll('button')||[])];
  const v=cancelled?0:tcReleaseVelocity(d.hist,'x'),index=Math.round(d.track.scrollLeft/w);
  // Under reduced motion the page did not follow the finger; judge the swipe itself.
  const moved=tcStill()?((d.lastX??d.x0)-d.x0):st.tx,projected=moved+tcProject(v);
  const dir=projected<-w/2?1:projected>w/2?-1:0,next=index+dir;
  if(dir&&next>=0&&next<buttons.length){d.track.__tcFlingV=v;buttons[next].click();return;}
  tcSettlePages(d.track,v);
}
document.addEventListener('touchend',event=>tcReleasePage(event,false),true);
document.addEventListener('touchcancel',event=>tcReleasePage(event,true),true);

/* 2. Bottom sheets: drag down to close. Only sheets with their own close
   button; closing is that button's click, after the sheet has gone. */
const TC_DRAG_SHEETS='.tc-overlay>.tc-sheet,.tc-pick-sheet-wrap>.tc-pick-sheet';
const TC_SHEET_CLOSE='[data-pick-close],[data-smith-action="close-contract"],#closeAppeal';
const TC_SHEET_SPRING={damping:1,response:.3};
let tcSheetDrag=null;
function tcSheetTranslate(sheet){
  const m=getComputedStyle(sheet).transform;if(!m||m==='none')return 0;
  const n=m.match(/matrix(3d)?\(([^)]+)\)/);if(!n)return 0;
  const parts=n[2].split(',').map(Number);return n[1]?parts[13]||0:parts[5]||0;
}
function tcPaintSheet(s,ty){
  s.sheet.style.transform=`translate3d(0,${ty.toFixed(2)}px,0)`;
  const p=Math.max(0,Math.min(1,ty/Math.max(1,s.h)));
  s.wrap.style.setProperty('background-color',`rgba(3,3,3,${(s.dim*(1-.85*p)).toFixed(3)})`,'important');
}
function tcSheetRest(s){
  // The opening animation stays off: turning it back on would replay it.
  s.sheet.style.transform='';s.sheet.style.transition='';
  s.wrap.style.removeProperty('background-color');
}
document.addEventListener('touchstart',event=>{
  tcSheetDrag=null;
  if(event.touches.length!==1)return;
  const sheet=event.target.closest?.(TC_DRAG_SHEETS);if(!sheet)return;
  const wrap=sheet.parentElement,close=sheet.querySelector(TC_SHEET_CLOSE);
  if(!close||wrap.classList.contains('tc-sheet-leaving')||wrap.classList.contains('tc-sheet-dismissed'))return;
  if(event.target.closest('input,select,textarea'))return;
  // Only when whatever is under the finger is scrolled to its top; otherwise
  // the drag belongs to the list.
  for(let el=event.target;el&&el!==wrap;el=el.parentElement){
    if(el.scrollTop>0&&el.scrollHeight>el.clientHeight+1&&/(auto|scroll)/.test(getComputedStyle(el).overflowY))return;
  }
  const t=event.touches[0];
  tcSheetDrag={sheet,wrap,close,x0:t.clientX,y0:t.clientY,on:false,ty0:0,h:sheet.offsetHeight||1,dim:.8,hist:[{y:t.clientY,t:performance.now()}]};
},{capture:true,passive:true});
document.addEventListener('touchmove',event=>{
  const s=tcSheetDrag;if(!s)return;
  const t=event.touches[0],dx=t.clientX-s.x0,dy=t.clientY-s.y0;
  if(!s.on){
    if(dy<=0&&Math.abs(dy)>=6){tcSheetDrag=null;return;}  // scrolling the sheet up: not ours
    if(dy>0&&event.cancelable)event.preventDefault();     // keep the page from bouncing
    if(Math.hypot(dx,dy)<6)return;
    if(Math.abs(dx)>dy){tcSheetDrag=null;return;}
    s.on=true;s.y0=t.clientY;s.hist=[];
    // Catch the sheet wherever it is, even mid-way through opening.
    s.spring?.stop();
    const ty=tcSheetTranslate(s.sheet);s.sheet.getAnimations?.().forEach(a=>a.cancel());
    s.sheet.style.animation='none';s.sheet.style.transition='none';s.ty0=ty;
    const bg=getComputedStyle(s.wrap).backgroundColor.match(/[\d.]+/g);s.dim=bg&&bg[3]!==undefined?Math.max(.4,Number(bg[3])):.8;
    tcPaintSheet(s,ty);
  }
  if(event.cancelable)event.preventDefault();
  s.hist.push({y:t.clientY,t:performance.now()});if(s.hist.length>12)s.hist.shift();
  let ty=s.ty0+(t.clientY-s.y0);
  if(ty<0)ty=-tcRubber(-ty,s.h);  // pulling up past the top meets resistance
  s.ty=ty;tcPaintSheet(s,ty);
},{capture:true,passive:false});
function tcReleaseSheet(event,cancelled){
  const s=tcSheetDrag;tcSheetDrag=null;if(!s||!s.on)return;
  tcSuppressClickUntil=performance.now()+400;
  const v=cancelled?0:tcReleaseVelocity(s.hist,'y'),ty=s.ty||0;
  if(!cancelled&&(ty+tcProject(v)>s.h*.35||(v>400&&ty>16))){
    // Leave downward at the finger's speed, then close it for real.
    s.wrap.style.pointerEvents='none';s.wrap.classList.add('tc-sheet-dismissed');
    const end=s.h+40;
    tcSpring({from:ty,to:end,v:Math.max(v,600),...TC_SHEET_SPRING,until:x=>x>=s.h,
      onUpdate:x=>tcPaintSheet(s,x),onDone:()=>{s.close.click();}});
    return;
  }
  const spring=tcSpring({from:ty,to:0,v,...TC_SHEET_SPRING,onUpdate:x=>{s.ty=x;tcPaintSheet(s,x);},onDone:()=>tcSheetRest(s)});
  s.spring=spring;
}
document.addEventListener('touchend',event=>tcReleaseSheet(event,false),true);
document.addEventListener('touchcancel',event=>tcReleaseSheet(event,true),true);

/* 3. Haptic tick on the three taps that matter: recording a world clear,
   breaking the reward seal, triggering Chaos. iPhone Safari has no vibration
   API, but toggling a switch-style checkbox (iOS 18+) plays the system's tick,
   so a hidden one is clicked inside the tap. Elsewhere, a short vibration. */
const tcHaptic=(()=>{
  let label=null;
  const ios=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  return function(){
    try{
      if(!ios&&typeof navigator.vibrate==='function'){navigator.vibrate(12);return;}
      if(!label){
        const input=document.createElement('input');
        if(!('switch' in input))return;
        input.type='checkbox';input.setAttribute('switch','');input.id='tcHapticSwitch';input.tabIndex=-1;
        label=document.createElement('label');label.htmlFor='tcHapticSwitch';label.setAttribute('aria-hidden','true');
        label.style.display='none';input.style.display='none';
        label.appendChild(input);document.body.appendChild(label);
      }
      label.click();
    }catch(_){}
  };
})();
const TC_HAPTIC_TAPS='.tc-world-clear-btn,#triggerChaos,#tcOpenLot';
document.addEventListener('click',event=>{
  if(!event.isTrusted)return;
  const btn=event.target.closest?.(TC_HAPTIC_TAPS);
  if(!btn||btn.disabled||btn.classList.contains('done')||btn.dataset.opening)return;
  if((typeof pending!=='undefined'&&pending)||(typeof tcWorldClearBusy!=='undefined'&&tcWorldClearBusy&&btn.matches('.tc-world-clear-btn')))return;
  tcHaptic();
},true);

/* 4. Frame-rate readout (Settings: Frame rate). A small corner badge with the
   current frame rate and the last swipe's average and worst frame, so swipes
   can be checked on the phone itself. Off by default; costs nothing when off. */
const tcFps=(()=>{
  let raf=0,last=0,frames=[],swipe=null,lastSwipe='';
  const loop=now=>{
    if(!tcPrefs?.fps){stop();return;}
    const dt=now-last;last=now;
    if(dt>0&&dt<500){
      frames.push(dt);
      if(document.documentElement.classList.contains('tc-paging'))(swipe||(swipe=[])).push(dt);
      else if(swipe){
        if(swipe.length>3){const avg=1000/(swipe.reduce((a,b)=>a+b,0)/swipe.length);lastSwipe=`swipe ${Math.round(avg)} · worst ${Math.round(1000/Math.max(...swipe))}`;}
        swipe=null;
      }
    }
    if(frames.length>=20){
      const avg=1000/(frames.reduce((a,b)=>a+b,0)/frames.length);frames=[];
      const el=document.getElementById('tcFps');if(el)el.textContent=`${Math.round(avg)} fps${lastSwipe?` · ${lastSwipe}`:''}`;
    }
    raf=requestAnimationFrame(loop);
  };
  function start(){
    if(raf)return;
    if(!document.getElementById('tcFps')){const el=document.createElement('div');el.id='tcFps';el.setAttribute('aria-hidden','true');el.textContent='… fps';document.body.appendChild(el);}
    last=performance.now();raf=requestAnimationFrame(loop);
  }
  function stop(){cancelAnimationFrame(raf);raf=0;document.getElementById('tcFps')?.remove();}
  return {sync(){if(tcPrefs?.fps&&document.visibilityState==='visible')start();else stop();}};
})();
setInterval(()=>tcFps.sync(),800);
document.addEventListener('visibilitychange',()=>tcFps.sync());
/* --- End feel --- */
