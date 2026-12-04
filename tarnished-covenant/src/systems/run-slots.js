/* --- Two save slots: the shared co-op run and a personal solo run ---
   The co-op slot is exactly what the app always had: the same session key,
   the same cookie backup, the same room. Nothing about it is renamed.

   The solo slot is a second, one-member cloud room with its own session key.
   Every solo state carries mode:'solo'; a co-op state has no mode at all.

   Protection, in layers:
   1. Each slot remembers only its own room (separate keys; the co-op cookie
      and ?join= link are never written by the solo slot).
   2. A run is only opened into a slot whose mode matches it (a solo code
      can't be joined as co-op, and the co-op room can't load as solo).
   3. Every save and restart is checked just before it leaves the phone:
      the state's mode, the loaded run, and the target room must all match
      the active slot, and the target may never be the other slot's room.
      A failed check throws, so the save never happens. */
const TC_SOLO_SESSION_KEY='tarnished-covenant-solo-session-v1';
const TC_LOCAL_SOLO_RUN_KEY='tarnished-covenant-local-solo-run-v1';
const TC_TITLE_CACHE_KEY='tarnished-covenant-title-cache-v1';
let tcActiveSlot='coop';
let tcSlotIncomingCode='';

function tcRunMode(state){return state?.mode==='solo'?'solo':'coop';}
function tcIsSolo(state=run?.state){return tcRunMode(state)==='solo';}
function tcSoloSlotActive(){return tcActiveSlot==='solo';}

// Sessions. The co-op functions are the originals, untouched.
const tcLoadCoopSession=loadSession;
const tcSaveCoopSession=saveSession;
const tcClearCoopSession=clearSession;
function tcLoadSoloSession(){
  try{const v=JSON.parse(localStorage.getItem(TC_SOLO_SESSION_KEY)||'null');return v?.runId?v:null;}catch{return null;}
}
function tcSaveSoloSession(value){
  try{localStorage.setItem(TC_SOLO_SESSION_KEY,JSON.stringify(value));}catch{}
}
loadSession=function(){return tcSoloSlotActive()?tcLoadSoloSession():tcLoadCoopSession();};
saveSession=function(value){
  if(tcSoloSlotActive())return tcSaveSoloSession(value);
  return tcSaveCoopSession(value);
};
clearSession=function(){
  if(tcSoloSlotActive()){try{localStorage.removeItem(TC_SOLO_SESSION_KEY);}catch{}return;}
  return tcClearCoopSession();
};

// Local fallback saves (no cloud): each slot keeps its own copy.
loadLocalRun=function(){
  try{return JSON.parse(localStorage.getItem(tcSoloSlotActive()?TC_LOCAL_SOLO_RUN_KEY:LOCAL_RUN_KEY)||'null');}catch{return null;}
};
saveLocalRun=function(value){localStorage.setItem(tcSoloSlotActive()?TC_LOCAL_SOLO_RUN_KEY:LOCAL_RUN_KEY,JSON.stringify(value));};
clearLocalRun=function(){localStorage.removeItem(tcSoloSlotActive()?TC_LOCAL_SOLO_RUN_KEY:LOCAL_RUN_KEY);};

// The guard.
function tcOtherSlotRunId(){
  try{return (tcSoloSlotActive()?tcLoadCoopSession():tcLoadSoloSession())?.runId||null;}catch{return null;}
}
function tcSlotWriteProblem(runId,state){
  const slot=tcActiveSlot;
  if(tcRunMode(state)!==slot)return `the new save is a ${tcRunMode(state)} run`;
  if(run?.id&&runId!==run.id)return 'the save was addressed to a different room';
  if(run?.state&&tcRunMode(run.state)!==slot)return `the open run is a ${tcRunMode(run.state)} run`;
  const other=tcOtherSlotRunId();
  if(other&&other===runId)return 'the save was addressed to your other run';
  return '';
}
function tcAssertSlotWrite(runId,state,what){
  const problem=tcSlotWriteProblem(runId,state);
  if(!problem)return;
  console.error(`Blocked ${what} in the ${tcActiveSlot} slot: ${problem}.`,{runId,openRun:run?.id});
  throw new Error('That save was stopped to protect your other run. Nothing was changed.');
}
function tcAssertSlotRun(found,what){
  if(found?.state&&tcRunMode(found.state)!==tcActiveSlot){
    throw new Error(tcActiveSlot==='solo'?'That room is a co-op Covenant, not your solo run.':'That code belongs to a solo Covenant. Ask for the co-op room code instead.');
  }
  return found;
}
function tcGuardBackend(b){
  if(!b||b.__tcSlotGuard)return b;
  const updateRun=b.updateRun.bind(b),restartRun=b.restartRun.bind(b),createRun=b.createRun.bind(b),joinRun=b.joinRun.bind(b);
  b.updateRun=async(runId,expectedRevision,state)=>{tcAssertSlotWrite(runId,state,'save');return updateRun(runId,expectedRevision,state);};
  b.restartRun=async(runId,expectedRevision,state)=>{tcAssertSlotWrite(runId,state,'restart');return restartRun(runId,expectedRevision,state);};
  b.createRun=async(displayName,state)=>{
    if(tcRunMode(state)!==tcActiveSlot)throw new Error('That new run didn’t match the slot it was started from. Nothing was created.');
    return createRun(displayName,state);
  };
  b.joinRun=async(code,displayName)=>tcAssertSlotRun(await joinRun(code,displayName),'join');
  // Deleting is allowed only for the run open in this slot.
  if(typeof b.deleteRun==='function'){
    const deleteRun=b.deleteRun.bind(b);
    b.deleteRun=async(runId,expectedRevision)=>{
      const other=tcOtherSlotRunId();
      if(!run?.id||runId!==run.id||tcRunMode(run.state)!==tcActiveSlot||(other&&other===runId)){
        console.error(`Blocked delete in the ${tcActiveSlot} slot.`,{runId,openRun:run?.id});
        throw new Error('That delete was stopped to protect your other run. Nothing was changed.');
      }
      return deleteRun(runId,expectedRevision);
    };
  }
  // Undo, like delete, only touches the run open in this slot.
  if(typeof b.undoLastSave==='function'){
    const undoLastSave=b.undoLastSave.bind(b);
    b.undoLastSave=async(runId,expectedRevision)=>{
      const other=tcOtherSlotRunId();
      if(!run?.id||runId!==run.id||tcRunMode(run.state)!==tcActiveSlot||(other&&other===runId)){
        console.error(`Blocked undo in the ${tcActiveSlot} slot.`,{runId,openRun:run?.id});
        throw new Error('That undo was stopped to protect your other run. Nothing was changed.');
      }
      const result=await undoLastSave(runId,expectedRevision);
      if(result?.success&&result.state)tcAssertSlotRun({id:runId,state:result.state},'undo');
      return result;
    };
  }
  // A save or load that fails may mean the partner deleted the room.
  const getRun=b.getRun.bind(b),updateRunGuarded=b.updateRun;
  b.getRun=async(runId)=>{try{return await getRun(runId);}catch(error){if(typeof tcCheckDeleted==='function')tcCheckDeleted(runId);throw error;}};
  b.updateRun=async(runId,expectedRevision,state)=>{try{return await updateRunGuarded(runId,expectedRevision,state);}catch(error){if(typeof tcCheckDeleted==='function')tcCheckDeleted(runId);throw error;}};
  b.__tcSlotGuard=true;
  return b;
}
const tcCreateBackendBeforeSlots=createBackend;
createBackend=async function(cfg){return tcGuardBackend(await tcCreateBackendBeforeSlots(cfg));};

// A remembered run only opens into the slot it belongs to.
const tcActivateRememberedRunBeforeSlots=tcActivateRememberedRun;
tcActivateRememberedRun=function(recovered,remembered){
  if(recovered?.state&&tcRunMode(recovered.state)!==tcActiveSlot){
    console.error('Refused to open a run in the wrong slot',tcActiveSlot,recovered.id);
    tcRenderSlotMismatch();
    return false;
  }
  const opened=tcActivateRememberedRunBeforeSlots(recovered,remembered);
  if(tcSoloSlotActive()&&session)session={...session,displayName:'Chase'};
  return opened;
};
function tcRenderSlotMismatch(){
  setRegionTheme('');
  app.innerHTML=`${header(true)}<section class="menu-section stack tc-resume-guard"><div class="menu-title">Wrong run for this slot</div><div class="sub center">That room didn’t match the run you picked, so it wasn’t opened. Nothing was changed.</div><button id="tcBackToTitle" class="btn gold" type="button">Back to the title screen</button></section>`;
  document.querySelector('#tcBackToTitle')?.addEventListener('click',()=>tcGoToTitle());
}

// New runs started from the solo slot are solo runs, wherever they're built.
const tcInitialRunStateBeforeSlots=initialRunState;
initialRunState=function(options={}){
  const state=tcInitialRunStateBeforeSlots(options);
  if(state&&tcSoloSlotActive())state.mode='solo';
  return state;
};
// Region travel rebuilds the state; keep the label on it.
const tcStartNextRegionBeforeSlots=startNextRegion;
startNextRegion=function(state,...rest){
  const next=tcStartNextRegionBeforeSlots(state,...rest);
  if(next){if(state?.mode==='solo')next.mode='solo';else delete next.mode;}
  return next;
};

// Switching slots.
function tcEnterSlot(slot){
  if(pending)return setToast('One action is still saving.');
  backend=tcGuardBackend(backend);
  unsubscribe?.();unsubscribe=null;
  run=null;postBattleReport=null;pendingRewardReveal=null;pendingRevealId=null;
  try{acknowledgedChaos.clear();}catch{}
  tcActiveSlot=slot==='solo'?'solo':'coop';
  document.documentElement.classList.toggle('tc-solo',tcActiveSlot==='solo');
  if(tcActiveSlot==='solo'){
    // The ?join= link names the co-op room; it must never steer the solo slot.
    if(incomingCode)tcSlotIncomingCode=incomingCode;
    incomingCode='';
  }else if(!incomingCode&&tcSlotIncomingCode){incomingCode=tcSlotIncomingCode;}
  session=loadSession();
  uiScreen='sanctuary';
  return session;
}
function tcGoToTitle(){
  tcEnterSlot('coop');
  renderHome();
}

// Title screen data.
function tcTitleCache(){try{return JSON.parse(localStorage.getItem(TC_TITLE_CACHE_KEY)||'{}')||{};}catch{return {};}}
function tcSaveTitleCache(cache){try{localStorage.setItem(TC_TITLE_CACHE_KEY,JSON.stringify(cache));}catch{}}
function tcTitleSummary(found){
  const state=found?.state;if(!state)return null;
  let done=0,total=0;
  try{const req=requiredRemembrances(state);total=req.length;done=req.filter(name=>hasRemembrance(state,name)).length;}catch{}
  const names=typeof covenantNames==='function'?covenantNames(state):['',''];
  return {
    runId:found.id,joinCode:found.joinCode||'',
    region:String(state.region||''),
    boss:state.runComplete?'':String(state.current?.target?.name||''),
    fights:Array.isArray(state.history)?state.history.length:0,
    done,total,names:[names[0]||'',names[1]||''],
    complete:Boolean(state.runComplete),
    regionComplete:Boolean(state.regionComplete),
    at:Date.now()
  };
}
function tcWithTimeout(promise,ms){return Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(new Error('timeout')),ms))]);}
async function tcFetchTitleSummary(slot,runId){
  if(!runId||typeof backend?.getRun!=='function')return null;
  try{
    let found=null;
    if(backend.mode==='shared')found=await tcWithTimeout(backend.getRun(runId),6000);
    else{try{found=JSON.parse(localStorage.getItem(slot==='solo'?TC_LOCAL_SOLO_RUN_KEY:LOCAL_RUN_KEY)||'null');}catch{found=null;}}
    if(!found?.state||tcRunMode(found.state)!==slot||found.id!==runId)return null;
    return tcTitleSummary(found);
  }catch(error){console.warn('Title summary unavailable',slot,error);return null;}
}

// Title screen markup.
function tcTitleSealSvg(slot){
  const glyph=slot==='coop'?'<circle cx="17" cy="21" r="6.5"/><circle cx="27" cy="21" r="6.5"/>':'<circle cx="22" cy="21" r="7"/><path d="M22 10v22M15 14l14 14"/>';
  return `<svg class="tc-title-seal" width="44" height="44" viewBox="0 0 44 44" role="img" aria-label="${slot==='coop'?'Co-op':'Solo'} seal"><defs><radialGradient id="tcWax${slot}" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#b3443a"/><stop offset=".6" stop-color="#7d231d"/><stop offset="1" stop-color="#4c120e"/></radialGradient></defs><path d="M22 1c4 0 5 2.5 8.5 3.5s6 .5 8 4-1 5.5 0 9 4 5 3.5 8.5-4 4.5-5 8-1 6.5-4.5 8-6-.5-10.5-.5-6.5 2-10 .5-3.5-4.5-4.5-8S1 29.5 1 25.5s3.5-5 3-9-1-6.5 1-9 5.5-1.5 8.5-3S18 1 22 1z" fill="url(#tcWax${slot})"/><circle cx="22" cy="22" r="13.5" fill="none" stroke="#e08a77" stroke-opacity=".35"/><g fill="none" stroke="#f2b3a3" stroke-opacity=".8" stroke-width="1.5" stroke-linecap="round">${glyph}</g></svg>`;
}
function tcTitleCorners(){
  const p='<path d="M1 17V6a5 5 0 0 1 5-5h11" stroke="#c6a15a" stroke-width="1.2" fill="none"/><path d="M5 12V8a3 3 0 0 1 3-3h4" stroke="#8a7140" stroke-width=".8" fill="none"/><circle cx="5" cy="5" r="1.4" fill="#e0c17b"/>';
  return ['tl','tr','br','bl'].map(c=>`<svg class="tc-title-corner ${c}" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${p}</svg>`).join('');
}
function tcTitlePips(done,total){
  const n=Math.max(0,Math.min(40,Number(total)||0));if(!n)return '';
  let s='';for(let i=0;i<n;i++){const x=i*8+4;s+=`<path d="M${x} 1l3 4-3 4-3-4z" fill="${i<done?'#d9b468':'none'}" stroke="#8a7140" stroke-width=".8"/>`;}
  return `<svg class="tc-title-pips" width="${n*8}" height="10" viewBox="0 0 ${n*8} 10" role="img" aria-label="${done} of ${total} remembrances">${s}</svg>`;
}
function tcTitleCard(slot,summary,{offline=false}={}){
  const solo=slot==='solo';
  const kicker=solo?`Solo · ${summary?.names?.[0]||'just you'}`:`Co-op · ${summary?.names?.filter(Boolean).join(' & ')||'two Tarnished'}`;
  const region=String(summary?.region||'').replace(/ · DLC$/,'');
  const art=summary?.region?actualRegionImage(summary.region):'';
  const bossArt=summary?.boss?actualBossImage(summary.boss,summary.region):'';
  const next=summary?.complete?'<span class="tc-title-next-k">The Covenant is fulfilled</span>':summary?.boss?`<span class="tc-title-next-k">Next foe</span><span class="tc-title-next">${h(summary.boss)}</span>`:summary?.regionComplete?'<span class="tc-title-next-k">Region cleared</span><span class="tc-title-next">Choose where to go next</span>':'<span class="tc-title-next-k">Your run is saved</span>';
  const meta=summary?`${summary.done} of ${summary.total} remembrances, ${summary.fights} ${summary.fights===1?'fight':'fights'}`:(offline?'Details load when you’re back online':'Loading…');
  return `<section class="tc-title-card" aria-label="${solo?'Solo run':'Co-op run'}">${tcTitleCorners()}
    <div class="tc-title-art" style="${art?`background-image:url('${art}')`:''}"><div class="tc-title-art-shade"><span class="tc-title-kicker">${h(kicker)}</span><span class="tc-title-region">${h(region||(solo?'Solo Covenant':'Co-op Covenant'))}</span></div>${tcTitleSealSvg(slot)}</div>
    <div class="tc-title-body">
      <div class="tc-title-foe">${bossArt?`<img src="${bossArt}" alt="" loading="lazy">`:'<span class="tc-title-foe-blank" aria-hidden="true"></span>'}<div>${next}</div></div>
      <div class="tc-title-row"><div class="tc-title-progress">${summary?tcTitlePips(summary.done,summary.total):''}<span>${h(meta)}</span></div><button type="button" class="tc-title-go" data-title-open="${slot}">Continue</button></div>
    </div>
  </section>`;
}
function tcTitleEmptyCard(slot){
  const solo=slot==='solo';
  return `<section class="tc-title-card empty" aria-label="${solo?'Solo run':'Co-op run'}">${tcTitleCorners()}
    <div class="tc-title-empty">
      <svg width="48" height="34" viewBox="0 0 48 34" aria-hidden="true"><g fill="none" stroke="#6b5a38" stroke-linecap="round" stroke-width="1.3"><path d="M24 28c-4 0-6.3-2.6-6.3-6 0-4.6 4-6.3 4.6-11.3 3 2.3 3.3 5 2.9 7.3 1.7-1.1 2.3-2.9 2.3-4.6 2.9 2.3 3.3 5.2 3.3 8 0 4-2.8 6.6-6.8 6.6z" stroke-dasharray="2 2.5"/><ellipse cx="24" cy="31" rx="12" ry="2"/></g></svg>
      <span class="tc-title-kicker">${solo?'Solo · just you':'Co-op · two Tarnished'}</span>
      <p class="tc-title-empty-h">An unlit grace</p>
      <p class="tc-title-empty-p">${solo?'Walk the Lands Between alone, with all the same twists. Your co-op run stays exactly as it is.':'Start a shared Covenant, or join one with your partner’s room code.'}</p>
      <button type="button" class="tc-title-begin" data-title-begin="${slot}">${solo?'Begin a solo Covenant':'Begin or join a co-op Covenant'}</button>
    </div>
  </section>`;
}
const TC_TITLE_FLAME='<svg class="tc-title-flame" width="76" height="52" viewBox="0 0 76 52" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linecap="round"><path stroke-width="1.6" d="M38 44c-6 0-9.5-4-9.5-9 0-7 6-9.5 7-17 4.5 3.5 5 7.5 4.3 11 2.6-1.7 3.5-4.3 3.5-7 4.3 3.5 5 7.8 5 12 0 6-4.3 10-10.3 10z"/><path stroke-width="1" opacity=".55" d="M38 4v6M20 12l4 5M56 12l-4 5M8 26h7M61 26h7"/><ellipse stroke-width="1.2" opacity=".55" cx="38" cy="47" rx="15" ry="2.6"/><ellipse stroke-width="1" opacity=".28" cx="38" cy="47" rx="27" ry="4.2"/></g></svg>';
const TC_TITLE_RULE='<svg class="tc-title-rule" width="220" height="14" viewBox="0 0 220 14" aria-hidden="true"><g fill="none" stroke="currentColor"><path d="M4 7h84M132 7h84" stroke-width=".8"/><path d="M88 7l6-4 6 4-6 4z" stroke-width=".9"/><path d="M120 7l6-4 6 4-6 4z" stroke-width=".9"/><path d="M110 1l6 6-6 6-6-6z" fill="#c6a15a" stroke="none"/><circle cx="4" cy="7" r="1.6" fill="currentColor" stroke="none"/><circle cx="216" cy="7" r="1.6" fill="currentColor" stroke="none"/></g></svg>';

let tcTitleRenderSeq=0;
function tcRenderTitle(){
  const seq=++tcTitleRenderSeq;
  setRegionTheme('');
  const coop=tcLoadCoopSession(),solo=tcLoadSoloSession(),cache=tcTitleCache();
  const offline=backend?.mode!=='shared';
  const draw=()=>{
    if(seq!==tcTitleRenderSeq||run)return;
    const c=tcTitleCache();
    const coopCard=coop?.runId||coop?.joinCode?tcTitleCard('coop',c.coop&&c.coop.runId===coop.runId?c.coop:null,{offline}):tcTitleEmptyCard('coop');
    const soloCard=solo?.runId?tcTitleCard('solo',c.solo&&c.solo.runId===solo.runId?c.solo:null,{offline}):tcTitleEmptyCard('solo');
    app.innerHTML=`<section class="tc-title-screen">
      <div class="tc-title-embers" aria-hidden="true">${[[62,250,3,0],[118,300,2,3.2],[290,270,3,1.4],[330,330,2,5.6],[210,320,2,7.1],[30,690,2,2.3],[352,720,3,4.4]].map(([x,y,s,d])=>`<span style="left:${x/3.9}%;top:${y}px;width:${s}px;height:${s}px;animation-delay:${d}s"></span>`).join('')}</div>
      <header class="tc-title-head">${TC_TITLE_FLAME}<h1 aria-label="The Tarnished Covenant"><span class="tc-title-the" aria-hidden="true">The</span><span class="tc-title-word" aria-hidden="true">Tarnished</span><span class="tc-title-word" aria-hidden="true">Covenant</span></h1><p class="tc-title-office">Office of Oaths &amp; Assignments</p><p class="tc-title-ask">Which oath will you keep?</p></header>
      ${backend?.warning?`<p class="tc-title-warn">${h(backend.warning)}</p>`:''}
      <div class="tc-title-cards">${coopCard}${soloCard}</div>
      <footer class="tc-title-foot">${(coop?.runId||solo?.runId)?'<button type="button" class="tc-title-link" data-title-archive>Past Covenants</button>':''}<p>Version ${h(typeof TC_VERSION!=='undefined'?TC_VERSION:'')}. No maidens were consulted.</p></footer>
    </section>`;
    app.querySelectorAll('[data-title-open]').forEach(btn=>btn.addEventListener('click',()=>tcOpenSlot(btn.dataset.titleOpen)));
    app.querySelectorAll('[data-title-begin]').forEach(btn=>btn.addEventListener('click',()=>btn.dataset.titleBegin==='solo'?tcRenderSoloNew():tcRenderCoopHome()));
    app.querySelector('[data-title-archive]')?.addEventListener('click',()=>tcOpenTitleArchive());
  };
  draw();
  // Read-only lookups to fill in each card. Nothing here writes anything.
  const jobs=[];
  if(coop?.runId)jobs.push(tcFetchTitleSummary('coop',coop.runId).then(s=>{if(s){const c=tcTitleCache();c.coop=s;tcSaveTitleCache(c);}}));
  if(solo?.runId)jobs.push(tcFetchTitleSummary('solo',solo.runId).then(s=>{if(s){const c=tcTitleCache();c.solo=s;tcSaveTitleCache(c);}}));
  if(jobs.length)Promise.allSettled(jobs).then(draw);
}
function tcOpenSlot(slot){
  tcEnterSlot(slot);
  if(!session?.runId&&!session?.joinCode){tcEnterSlot('coop');return renderHome();}
  return tcRecoverRememberedRun();
}
async function tcOpenTitleArchive(){
  const ids=[tcLoadCoopSession()?.runId,tcLoadSoloSession()?.runId].filter(Boolean);
  tcTitleArchiveIds=ids;
  try{await tcOpenArchiveList();}finally{tcTitleArchiveIds=null;}
}
let tcTitleArchiveIds=null;
if(typeof tcListArchives==='function'){
  const tcListArchivesBeforeSlots=tcListArchives;
  tcListArchives=async function(){
    if(!tcTitleArchiveIds)return tcListArchivesBeforeSlots();
    if(typeof backend?.listArchives!=='function')return [];
    const lists=await Promise.all(tcTitleArchiveIds.map(id=>backend.listArchives(id).catch(()=>[])));
    return lists.flat().sort((a,b)=>String(b.archived_at||'').localeCompare(String(a.archived_at||'')));
  };
}

// The old opening screen is now the co-op "begin or join" screen.
const tcRenderCoopHomeBase=renderHome;
function tcRenderCoopHome(){
  tcEnterSlot('coop');
  tcRenderCoopHomeBase();
  const back=document.createElement('button');
  back.type='button';back.className='btn text-btn';back.textContent='Back to the title screen';
  back.addEventListener('click',()=>tcGoToTitle());
  app.appendChild(back);
}
renderHome=function(){
  // An invite link on a phone with no co-op run goes straight to joining.
  const coop=tcLoadCoopSession();
  if(incomingCode&&!coop?.runId&&!coop?.joinCode)return tcRenderCoopHome();
  tcEnterSlot('coop');
  tcRenderTitle();
};
boot=function(){
  // startApp built the first backend before this file loaded; guard it now.
  backend=tcGuardBackend(backend);
  // Retry buttons on the recovery screen call boot for the slot already open.
  if(run===null&&session&&(session.runId||session.joinCode)&&tcRecoveryInProgress)return tcRecoverRememberedRun();
  renderHome();
};
let tcRecoveryInProgress=false;
const tcRecoverRememberedRunBeforeSlots=tcRecoverRememberedRun;
tcRecoverRememberedRun=async function(){
  tcRecoveryInProgress=true;
  try{return await tcRecoverRememberedRunBeforeSlots();}
  finally{tcRecoveryInProgress=false;}
};
// The recovery screen gets a way home.
const tcRenderResumeRecoveryBeforeSlots=tcRenderResumeRecovery;
tcRenderResumeRecovery=function(lastError){
  tcRenderResumeRecoveryBeforeSlots(lastError);
  const retry=document.querySelector('#tcRetryResume');
  if(retry){
    const fresh=retry.cloneNode(true);retry.replaceWith(fresh);
    fresh.addEventListener('click',()=>tcRecoverRememberedRun());
  }
  const back=document.createElement('button');
  back.type='button';back.className='btn text-btn';back.textContent='Back to the title screen';
  back.addEventListener('click',()=>tcGoToTitle());
  document.querySelector('.tc-resume-guard')?.appendChild(back);
};

// Begin a solo Covenant.
function tcRenderSoloNew(){
  tcEnterSlot('solo');
  const coopNames=(tcTitleCache().coop?.names)||[];
  const me=String(tcLoadCoopSession()?.displayName||'Chase').toLowerCase()==='morgan'?1:0;
  const suggested=coopNames[me]||'';
  app.innerHTML=`${header(true)}
    <section class="menu-section stack new-run tc-solo-new">
      <div class="menu-title">A solo Covenant</div>
      <p class="sub center">One Tarnished, one weapon a fight, every twist you like. Your co-op run isn’t touched.</p>
      <div>
        <label class="label" for="tcSoloName">your character</label>
        <input id="tcSoloName" type="text" maxlength="24" autocomplete="off" placeholder="Character name" value="${h(suggested)}">
      </div>
      <div>
        <label class="label">starting region</label>
        <div class="status">Limgrave + Stormveil</div>
      </div>
      <div>
        <label class="label" for="ruleset">remembrance ruleset</label>
        <select id="ruleset"><option value="base" selected>Base Game · All Remembrances</option><option value="dlc">Base + Shadow of the Erdtree · All Remembrances</option></select>
      </div>
      ${typeof tcTwistsMarkup==='function'?tcTwistsMarkup():''}
      <button class="btn gold" id="tcSoloCreate" type="button">Begin a solo Covenant</button>
      <button class="btn text-btn" id="tcSoloBack" type="button">Back to the title screen</button>
    </section>`;
  app.querySelector('[data-twist="draft"]')?.remove();
  document.querySelector('#tcSoloBack').addEventListener('click',()=>tcGoToTitle());
  document.querySelector('#tcSoloCreate').addEventListener('click',async()=>{
    const name=document.querySelector('#tcSoloName').value.trim();
    if(!name)return setToast('Name your Tarnished first.');
    if(tcEntryMutationBusy||!tcSoloSlotActive())return;
    tcEntryMutationBusy=true;
    try{
      const state=initialRunState({
        region:'Limgrave + Stormveil',
        severity:'cursed',
        includeDlc:document.querySelector('#ruleset').value==='dlc',
        playerNames:[name,name],
        createdBy:'Chase',
        rules:typeof tcReadTwists==='function'?tcReadTwists():undefined
      });
      state.mode='solo';
      const created=await backend.createRun('Chase',state);
      if(!tcSoloSlotActive()||tcRunMode(created?.state)!=='solo')throw new Error('The solo run didn’t come back as a solo run.');
      run=created;
      session={runId:run.id,joinCode:run.joinCode,displayName:'Chase'};
      saveSession(session);
      subscribe();
      uiScreen='sanctuary';
      renderRun();
    }catch(error){
      console.error(error);
      setToast(error.message||'Could not begin the solo Covenant.');
    }finally{tcEntryMutationBusy=false;}
  });
}
// Solo never deals a Hostile draft: there's no partner to pick for.
if(typeof tcReadTwists==='function'){
  const tcReadTwistsBeforeSlots=tcReadTwists;
  tcReadTwists=function(root=document){
    const rules=tcReadTwistsBeforeSlots(root);
    if(rules&&tcSoloSlotActive())delete rules.draft;
    return rules;
  };
}

// Keep the solo flag on the page in step with the run that's open.
const tcRenderRunBeforeSlots=renderRun;
renderRun=function(){
  document.documentElement.classList.toggle('tc-solo',tcIsSolo());
  return tcRenderRunBeforeSlots();
};
/* --- End two save slots --- */
