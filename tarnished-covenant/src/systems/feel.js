/* --- Feel: native page scrolling, draggable sheets, haptic ticks ---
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

/* 1. Pages (Grace and Encounter) scroll natively: the tracks are horizontal
   scroll-snap containers (theme.css), so iPhone does the finger tracking,
   momentum and edge bounce itself, at the screen's full refresh rate. A tab
   tap scrolls smoothly to its page. The app's own scroll listener still
   sets the page index once the scroll settles. (2.9 and 2.9.1 animated the
   pages from script, capped at 60 fps; it never felt like iPhone scrolling.) */
tcAnimateTrackTo=function(track,index){
  if(!track)return;
  const left=Math.max(0,index)*(track.clientWidth||1);
  if(Math.abs(track.scrollLeft-left)<1)return;
  track.scrollTo({left,behavior:tcStill()?'auto':'smooth'});
};
// Marks a page as moving, for the frame-rate readout's swipe figures.
let tcPagingTimer=0;
function tcPagingOn(on){document.documentElement.classList.toggle('tc-paging',Boolean(on));}
document.addEventListener('scroll',event=>{
  if(!event.target?.matches?.('.tc-encounter-track,.tc-sanctuary-track'))return;
  if(!tcPagingTimer)tcPagingOn(true);
  clearTimeout(tcPagingTimer);tcPagingTimer=setTimeout(()=>{tcPagingTimer=0;tcPagingOn(false);},140);
},{capture:true,passive:true});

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
function tcSheetMove(event){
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
}
// The blocking (non-passive) touchmove listener sits on the sheets only. One
// on the whole document would make iPhone check with the script before every
// scroll anywhere in the app, page swipes included.
function tcBindSheetDrag(){
  document.querySelectorAll('.tc-overlay:not([data-tc-drag]),.tc-pick-sheet-wrap:not([data-tc-drag])').forEach(wrap=>{
    wrap.dataset.tcDrag='1';wrap.addEventListener('touchmove',tcSheetMove,{passive:false});
  });
}
tcBindSheetDrag();
tcWatchBody(()=>tcBindSheetDrag());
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
const TC_HAPTIC_TAPS='.tc-world-clear-btn,#triggerChaos,#tcOpenLot,[data-quest-focus],[data-quest-boon]';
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
