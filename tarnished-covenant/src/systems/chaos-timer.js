/* --- Chaos timers ---
   A Chaos trigger or decree that names a stretch of 15 seconds or more
   ("30 seconds after the first player damages the boss", "when the fight
   reaches three minutes", "nobody may heal for 20 seconds") gets a small
   countdown on the Encounter's Chaos card and on the Chaos screen. Tap Start;
   at zero the phone buzzes, chimes and the timer flashes. Timers live on this
   phone only (never saved to the run); a timer started on the Chaos screen
   keeps running on the Encounter. Shorter counts (3-5 seconds) are left to
   counting out loud. */
const TC_TIMER_MIN_MS=15000;
const TC_TIMER_WORDS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,fifteen:15,twenty:20,thirty:30,forty:40,'forty-five':45,fifty:50,sixty:60,ninety:90};
// The first stretch of 15 s or more named in a rule, in ms, or 0. A hyphenated
// "30-second restriction" is a description, not a count, so only "N seconds".
function tcTimerMs(text){
  const re=/\b(\d+|forty-five|[a-z]+)\s+(seconds?|minutes?)\b/gi;let m;
  while((m=re.exec(String(text||'')))){
    const word=m[1].toLowerCase(),n=/^\d+$/.test(word)?Number(word):TC_TIMER_WORDS[word];
    if(!n)continue;
    const ms=n*(m[2].toLowerCase().startsWith('minute')?60000:1000);
    if(ms>=TC_TIMER_MIN_MS)return ms;
  }
  return 0;
}
function tcTimerClock(ms){
  const s=Math.max(0,Math.ceil(ms/1000));
  return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
}
// What needs timing right now: the trigger before the seal breaks, the decree after.
function tcChaosTimerSpec(state){
  const c=state?.current;if(!c)return null;
  const text=c.chaosTriggered?c.chaosConsequence:c.chaosTrigger;
  const ms=tcTimerMs(text);if(!ms)return null;
  const phase=c.chaosTriggered?'decree':'trigger';
  const upper=String(text).toUpperCase();
  const hint=phase==='decree'?'Start when the decree takes hold.'
    :upper.includes('DAMAGES THE BOSS')?'Start at the first hit on the boss. Chaos breaks at zero.'
    :upper.includes('FIGHT REACHES')?'Start when the fight begins. Chaos breaks at zero.'
    :'Chaos breaks at zero.';
  return {key:`${c.id||''}|${phase}|${text}`,ms,phase,hint};
}

// Running timers, by key: {endsAt, ms, alerted}. Kept in sessionStorage so a
// reload mid-fight doesn't lose one.
const TC_TIMER_STORE='tcChaosTimers';
let tcTimers={};
try{tcTimers=JSON.parse(sessionStorage.getItem(TC_TIMER_STORE)||'{}')||{};}catch(error){tcTimers={};}
function tcSaveTimers(){
  const now=Date.now();
  for(const [key,t] of Object.entries(tcTimers))if(!t||now-Number(t.endsAt)>3600000)delete tcTimers[key];
  try{sessionStorage.setItem(TC_TIMER_STORE,JSON.stringify(tcTimers));}catch(error){}
}
let tcTimerAudio=null;
function tcTimerChime(){
  try{
    const ctx=tcTimerAudio;if(!ctx)return;
    if(ctx.state==='suspended')ctx.resume();
    [0,.32,.64].forEach((at,i)=>{
      const osc=ctx.createOscillator(),gain=ctx.createGain(),t0=ctx.currentTime+at;
      osc.type='sine';osc.frequency.value=i===2?988:784;
      gain.gain.setValueAtTime(0,t0);gain.gain.linearRampToValueAtTime(.22,t0+.02);gain.gain.exponentialRampToValueAtTime(.001,t0+.28);
      osc.connect(gain).connect(ctx.destination);osc.start(t0);osc.stop(t0+.3);
    });
  }catch(error){}
}
function tcTimerAlert(){
  try{navigator.vibrate?.([350,150,350,150,700]);}catch(error){}
  tcTimerChime();
}
function tcTimerMarkup(spec){
  const t=tcTimers[spec.key],now=Date.now();
  const running=Boolean(t)&&now<t.endsAt,done=Boolean(t)&&now>=t.endsAt;
  const shown=running?t.endsAt-now:done?0:spec.ms;
  const label=done?(spec.phase==='trigger'?'Break the seal':'Time'):tcTimerClock(shown);
  return `<div class="tc-chaos-timer${running?' running':''}${done?' done':''}" data-timer-key="${h(spec.key)}" data-timer-ms="${spec.ms}">
    <span class="tc-timer-face" aria-live="polite">${h(label)}</span>
    <button type="button" class="tc-timer-btn" data-timer-act="${t?'reset':'start'}">${t?'Reset':'Start'}</button>
    <small>${h(spec.hint)}</small>
  </div>`;
}
function tcPlaceChaosTimer(host,spec,where='beforeend'){
  if(!host)return;
  let box=host.querySelector(':scope > .tc-chaos-timer-slot');
  if(!spec){box?.remove();return;}
  const html=tcTimerMarkup(spec),sig=`${spec.key}|${tcTimers[spec.key]?.endsAt||0}`;
  if(!box){box=document.createElement('div');box.className='tc-chaos-timer-slot';host.insertAdjacentElement(where,box);}
  if(box.dataset.sig!==sig){box.dataset.sig=sig;box.innerHTML=html;}
}
function tcDecorateChaosTimers(){
  const state=run?.state;if(!state?.current)return;
  const spec=tcChaosTimerSpec(state);
  // Encounter: the Chaos card.
  const card=app.querySelector('.tc-encounter-shell .tc-madness .tc-madness-body')||app.querySelector('.tc-encounter-shell .tc-feature.chaos .tc-feature-row > div:last-child')||app.querySelector('.tc-feature.chaos .tc-feature-row > div:last-child');
  if(card)tcPlaceChaosTimer(card,spec);
  // The Chaos screen, once the seal breaks.
  const reading=app.querySelector('.tc-chaos-event .tc-chaos-reading');
  if(reading)tcPlaceChaosTimer(reading,spec?.phase==='decree'?spec:null);
}
// One ticker updates every visible timer and fires each alert once.
function tcTickChaosTimers(){
  const now=Date.now();let changed=false;
  for(const [key,t] of Object.entries(tcTimers)){
    if(t&&!t.alerted&&now>=t.endsAt){t.alerted=true;changed=true;tcTimerAlert();}
  }
  if(changed)tcSaveTimers();
  document.querySelectorAll('.tc-chaos-timer').forEach(el=>{
    const t=tcTimers[el.dataset.timerKey];if(!t)return;
    const left=t.endsAt-now,done=left<=0,face=el.querySelector('.tc-timer-face');
    const label=done?(el.dataset.timerKey.includes('|trigger|')?'Break the seal':'Time'):tcTimerClock(left);
    if(face&&face.textContent!==label)face.textContent=label;
    el.classList.toggle('running',!done);el.classList.toggle('done',done);
  });
}
if(!window.__tcChaosTimerBound){
  window.__tcChaosTimerBound=true;let queued=false;
  const go=()=>{queued=false;try{tcDecorateChaosTimers();}catch(error){console.warn('Chaos timer skipped',error);}};
  const start=()=>tcWatchBody(()=>{if(queued||!app.querySelector('.tc-feature.chaos, .tc-madness, .tc-chaos-event'))return;queued=true;requestAnimationFrame(go);});
  if(document.body)start();else document.addEventListener('DOMContentLoaded',start);
  setInterval(()=>{if(Object.keys(tcTimers).length)tcTickChaosTimers();},250);
  document.addEventListener('click',event=>{
    const btn=event.target.closest('[data-timer-act]');if(!btn)return;
    const box=btn.closest('.tc-chaos-timer');if(!box)return;
    event.preventDefault();event.stopPropagation();
    const key=box.dataset.timerKey,ms=Number(box.dataset.timerMs)||0;
    if(btn.dataset.timerAct==='start'&&ms){
      // The tap unlocks sound for the chime later (phones block audio otherwise).
      try{if(!tcTimerAudio){const AC=window.AudioContext||window.webkitAudioContext;if(AC)tcTimerAudio=new AC();}tcTimerAudio?.resume?.();}catch(error){}
      tcTimers[key]={endsAt:Date.now()+ms,ms,alerted:false};
    }else delete tcTimers[key];
    tcSaveTimers();
    const slot=box.parentElement;if(slot)slot.dataset.sig='';
    tcDecorateChaosTimers();
  },true);
}
/* --- End Chaos timers --- */
