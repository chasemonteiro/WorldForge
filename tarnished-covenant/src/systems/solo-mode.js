/* --- Solo play ---
   A solo run keeps the app's two internal slots so every existing system
   still works, but only the first ('chase') is the player. The second slot is
   still filled in the background and simply never shown.
   - One world seal: recording your victory clears the encounter.
   - The shared reward reveal closes after you've seen it.
   - Penalties always land on you.
   - Chaos, rites and debts that need a second person are never dealt, and the
     rest are reworded for one player when shown (tcSoloWords).
   - Hostile draft isn't offered (see run-slots.js).
   None of this runs unless the open run, or the slot being started, is solo. */
function tcSoloNow(){return tcSoloSlotActive()||tcIsSolo();}

// Never deal an entry that needs a second Tarnished.
const tcPickBeforeSolo=pick;
pick=function(arr){
  if(tcSoloNow()&&Array.isArray(arr)&&arr.length>1){
    const textOf=x=>typeof x==='string'?x:Array.isArray(x)?x.join(' '):'';
    const ok=arr.filter(x=>!tcSoloNeedsTwo(textOf(x)));
    if(ok.length&&ok.length<arr.length)return tcPickBeforeSolo(ok);
  }
  return tcPickBeforeSolo(arr);
};
const tcTargetScopeBeforeSolo=targetScope;
targetScope=function(){
  if(tcSoloNow())return {label:'CHASE',text:'Chase'};
  return tcTargetScopeBeforeSolo();
};

// One world to clear.
const tcBothWorldsClearedBeforeSolo=tcBothWorldsCleared;
tcBothWorldsCleared=function(encounter){
  if(tcIsSolo())return tcWorldClears(encounter).length>=1;
  return tcBothWorldsClearedBeforeSolo(encounter);
};
const tcBindCoopWorldClearControlsBeforeSolo=tcBindCoopWorldClearControls;
tcBindCoopWorldClearControls=function(state,c){
  if(!tcIsSolo(state))return tcBindCoopWorldClearControlsBeforeSolo(state,c);
  const original=document.querySelector('#complete');
  if(!original||!c)return;
  const unresolved=tcSharedRewardUnresolved(state);
  const card=document.createElement('div');
  card.className='tc-world-clear-card tc-solo-clear';
  const sigil=typeof TC_SEAL_SIGIL!=='undefined'?TC_SEAL_SIGIL:'';
  card.innerHTML=`<div class="tc-world-clear-head"><div><strong>Claim the victory</strong><div class="tc-world-clear-note" data-tc-styled="1">Beat ${h(c.target?.name||'the boss')}, then file the report.</div></div></div><div class="tc-world-clear-grid"><button type="button" class="btn tc-world-clear-btn tc-world-seal" data-tc-seal="1" data-solo-clear aria-label="Record the victory" ${unresolved?'disabled':''}><span class="tc-seal-disc">${sigil}</span><span class="tc-seal-name">${h(playerLabel('chase',state))}</span><small>Tap when defeated</small></button></div>${unresolved?'<div class="tc-world-clear-wait">Review the last reward first.</div>':''}`;
  original.replaceWith(card);
  card.querySelector('[data-solo-clear]')?.addEventListener('click',()=>tcRecordWorldClear('chase'));
};
const tcRecordWorldClearBeforeSolo=tcRecordWorldClear;
tcRecordWorldClear=async function(slot){
  if(!tcIsSolo())return tcRecordWorldClearBeforeSolo(slot);
  if(tcWorldClearBusy||pending)return;
  const state=run?.state,c=state?.current;
  if(!c)return;
  if(tcSharedRewardDrawPending(state)||tcSharedRewardUnresolved(state))return setToast('Finish the last reward first.');
  if(tcWorldClears(c).length)return;
  tcWorldClearBusy=true;
  const next=structuredClone(state);
  // Both internal seals, so every check that counts to two still agrees.
  next.current.worldClears=['chase','morgan'];
  next.lastAction=`${playerLabel('chase',next)} defeated ${c.target?.name||'the target'}.`;
  next.updatedAt=new Date().toISOString();
  try{await commit(next,{successToast:'Victory recorded. File the battle report.'});}
  finally{tcWorldClearBusy=false;}
};
const tcBuildSharedRewardAckBeforeSolo=tcBuildSharedRewardAck;
tcBuildSharedRewardAck=function(latest,rewardId,identity){
  const next=tcBuildSharedRewardAckBeforeSolo(latest,rewardId,identity);
  if(next&&tcIsSolo(latest))next.sharedRewardReveal=null;
  return next;
};

// Words for one player, everywhere they're shown.
const tcPersonalizePlayersBeforeSolo=personalizePlayers;
personalizePlayers=function(text,state=run?.state){
  const out=tcPersonalizePlayersBeforeSolo(text,state);
  return tcIsSolo(state&&state.mode!==undefined?state:run?.state)?tcSoloWords(out):out;
};
const TC_SOLO_HINT=/player|team|both|each|either|nobody|neither|somebody|their|they\b|chase and morgan/i;
function tcSoloRewordTree(root){
  if(!root||!tcIsSolo())return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(node){
    const p=node.parentElement;
    if(!p||p.closest('script,style,textarea,input,[data-solo-keep]'))return NodeFilter.FILTER_REJECT;
    return TC_SOLO_HINT.test(node.nodeValue)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;
  }});
  const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes){const next=tcSoloWords(node.nodeValue);if(next!==node.nodeValue)node.nodeValue=next;}
}
let tcSoloObserver=null;
function tcSyncSoloObserver(){
  const on=tcIsSolo();
  if(on&&!tcSoloObserver){
    tcSoloObserver=new MutationObserver(records=>{
      if(!tcIsSolo())return;
      for(const r of records){
        if(r.type==='characterData'){const n=r.target;if(n.parentElement&&TC_SOLO_HINT.test(n.nodeValue||'')){const v=tcSoloWords(n.nodeValue);if(v!==n.nodeValue)n.nodeValue=v;}continue;}
        r.addedNodes.forEach(n=>{if(n.nodeType===1)tcSoloRewordTree(n);else if(n.nodeType===3&&n.parentElement)tcSoloRewordTree(n.parentElement);});
      }
    });
    tcSoloObserver.observe(document.body,{childList:true,subtree:true,characterData:true});
  }else if(!on&&tcSoloObserver){tcSoloObserver.disconnect();tcSoloObserver=null;}
}
const tcRenderRunBeforeSolo=renderRun;
renderRun=function(){
  tcSyncSoloObserver();
  const out=tcRenderRunBeforeSolo();
  if(tcIsSolo())tcSoloRewordTree(document.body);
  return out;
};
/* --- End solo play --- */
