/* --- Undo the last action (v2.5) ---
   After a successful action (any commit that is not quiet and saved a new
   revision, except Build Lab saves), an "Undo" pill waits above the
   navigation for a minute. backend.undoLastSave(runId, revision) puts back
   the version that save replaced, as a new revision, only if nobody has saved
   since (server: undo_covenant_save in supabase/run-safety.sql, from
   public.run_revisions; local: the replaced copy kept in memory). Afterwards
   the pill offers "Put it back" for a minute, which is the same call again.
   The slot guard only lets it touch the run open in this slot. */
const TC_UNDO_MS=60000;
let tcUndoOffer=null,tcUndoTimer=null,tcUndoBusy=false;
function tcUndoShort(text){const t=String(text||'').replace(/\s+/g,' ').trim();return t.length>70?t.slice(0,68).trimEnd()+'…':t;}
function tcHideUndo(){
  clearTimeout(tcUndoTimer);tcUndoTimer=null;tcUndoOffer=null;
  const el=document.querySelector('#tcUndo');
  if(!el)return;
  el.classList.add('out');setTimeout(()=>{if(!tcUndoOffer)el.remove();},220);
}
function tcOfferUndo(kind,label){
  if(!run?.id||typeof backend?.undoLastSave!=='function')return;
  clearTimeout(tcUndoTimer);
  tcUndoOffer={runId:run.id,revision:Number(run.revision),kind,at:Date.now()};
  let el=document.querySelector('#tcUndo');
  if(!el){el=document.createElement('div');el.id='tcUndo';el.setAttribute('role','status');document.body.appendChild(el);}
  el.className=kind==='redo'?'redo':'';
  el.innerHTML=`<button type="button" data-undo>${kind==='redo'?'Put it back':'Undo'}</button><span>${h(kind==='redo'?`Undone: ${tcUndoShort(label)}`:tcUndoShort(label))}</span><i aria-hidden="true"></i>`;
  const bar=el.querySelector('i');
  if(bar?.animate&&!tcReducedMotion())bar.animate([{transform:'scaleX(1)'},{transform:'scaleX(0)'}],{duration:TC_UNDO_MS,easing:'linear',fill:'forwards'});
  tcUndoTimer=setTimeout(tcHideUndo,TC_UNDO_MS);
}
// Offer Undo after a real action.
const tcCommitBeforeUndo=commit;
commit=async function(nextState,options={}){
  const runId=run?.id,revision=Number(run?.revision);
  const ok=await tcCommitBeforeUndo(nextState,options);
  if(ok&&!options?.quiet&&run?.id===runId&&Number(run.revision)>revision){
    const action=run.state?.lastAction||'Your last action';
    if(!/’s build\.$|'s build\.$/.test(action))tcOfferUndo('undo',action);
  }
  return ok;
};
async function tcUndoNow(){
  const offer=tcUndoOffer;if(!offer||tcUndoBusy)return;
  if(pending)return setToast('One action is still saving.');
  if(!run?.id||run.id!==offer.runId||Number(run.revision)!==offer.revision){tcHideUndo();return setToast('Someone saved since, so there’s nothing to undo.');}
  const label=offer.kind==='redo'?'':run.state?.lastAction;
  tcUndoBusy=true;pending=true;
  const btn=document.querySelector('#tcUndo [data-undo]');if(btn){btn.disabled=true;btn.textContent=offer.kind==='redo'?'Putting back…':'Undoing…';}
  try{
    const res=await backend.undoLastSave(offer.runId,offer.revision);
    const revision=Number(res?.revision||0);
    if(res?.state&&revision>=Number(run.revision||0)&&run?.id===offer.runId){
      const previousState=run.state;
      run={...run,state:tcNormalizeRunState(res.state),revision};
      if(typeof tcClearStaleSharedTransients==='function')tcClearStaleSharedTransients(previousState,run.state);
      pendingRewardReveal=null;pendingRevealId=null;
      renderRun();
    }
    if(!res?.success){tcHideUndo();setToast('Someone saved since, so nothing was undone.');return;}
    if(offer.kind==='redo'){tcHideUndo();setToast('Put back.');}
    else{setToast('Undone.');tcOfferUndo('redo',label);}
  }catch(error){
    console.warn('Undo failed',error);
    const msg=String(error?.message||'');
    tcHideUndo();
    setToast(/Too late/.test(msg)?'Too late to undo that.':/Nothing to undo/.test(msg)?'There’s nothing to undo.':/protect/.test(msg)?msg:'Couldn’t undo. Nothing was changed.');
  }finally{tcUndoBusy=false;pending=false;}
}
document.addEventListener('click',event=>{if(event.target.closest('#tcUndo [data-undo]')){event.preventDefault();tcUndoNow();}});
// The offer ends when a newer save arrives, the run closes or another opens.
tcWatchBody(()=>{
  if(!tcUndoOffer||tcUndoBusy)return;
  if(!run?.id||run.id!==tcUndoOffer.runId||Number(run.revision)!==tcUndoOffer.revision)tcHideUndo();
});
/* --- End undo --- */
