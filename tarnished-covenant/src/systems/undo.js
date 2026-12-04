/* --- Undo the last action (v2.5; moved into Settings in v2.5.1) ---
   After a successful action on this phone (any commit that is not quiet and
   saved a new revision, except Build Lab saves), Settings → The run →
   "Undo your last action" can put the run back as it was just before, behind
   a confirm, for five minutes (the server's limit) and only if nobody has
   saved since. There is deliberately no button on the play screens, so it
   can't be hit by accident (the user's choice). After an undo the same row
   offers "Put it back".
   backend.undoLastSave(runId, revision): server undo_covenant_save in
   supabase/run-safety.sql (from public.run_revisions); local backend keeps
   the replaced copy in memory. The slot guard only lets it touch the run
   open in this slot. */
const TC_UNDO_MS=5*60*1000-10000;
let tcUndoOffer=null,tcUndoBusy=false;
function tcUndoShort(text){const t=String(text||'').replace(/\s+/g,' ').trim();return t.length>90?t.slice(0,88).trimEnd()+'…':t;}
function tcUndoLive(){
  const o=tcUndoOffer;
  if(!o)return null;
  if(Date.now()-o.at>TC_UNDO_MS||!run?.id||run.id!==o.runId||Number(run.revision)!==o.revision){tcUndoOffer=null;return null;}
  return o;
}
function tcOfferUndo(kind,label){
  if(!run?.id||typeof backend?.undoLastSave!=='function')return;
  tcUndoOffer={runId:run.id,revision:Number(run.revision),kind,label:String(label||''),at:Date.now()};
}
function tcUndoAgo(at){const m=Math.floor((Date.now()-at)/60000);return m<1?'just now':m===1?'1 minute ago':`${m} minutes ago`;}
// The Settings row (settings-menu.js puts it at the top of "The run").
function tcUndoRowMarkup(){
  const o=tcUndoLive();
  if(!o)return `<button type="button" class="tc-set-row tc-undo-row off" data-set="undo"><span><strong>Undo your last action</strong><small>Nothing to undo. After you do something, it can be undone here for five minutes, as long as nobody saves after it.</small></span></button>`;
  const redo=o.kind==='redo';
  return `<button type="button" class="tc-set-row tc-undo-row" data-set="undo"><span><strong>${redo?'Put back what you undid':'Undo your last action'}</strong><small>${h(tcUndoShort(o.label))} · ${tcUndoAgo(o.at)}</small></span><em>${redo?'Put back':'Undo'}</em></button>`;
}
function tcConfirmUndo(){
  const o=tcUndoLive();
  if(!o)return setToast('Nothing to undo right now.');
  const redo=o.kind==='redo',together=backend?.mode==='shared'&&!(typeof tcIsSolo==='function'&&tcIsSolo(run?.state));
  const s=tcSettingsSheet(redo?'Put it back?':'Undo your last action?',`<p class="tc-set-p">${redo?'Puts back':'Undoes'}: <strong>${h(tcUndoShort(o.label))}</strong></p>
    <p class="tc-set-p">${redo?'The run goes back to how it was before you undid it':'The run goes back to how it was just before'}${together?', on both phones':''}. It only works if nobody has saved since.</p>
    <button type="button" class="btn gold" data-confirm-undo>${redo?'Put it back':'Undo it'}</button>`);
  const go=s.el.querySelector('[data-confirm-undo]');
  go.addEventListener('click',async()=>{go.disabled=true;go.textContent=redo?'Putting back…':'Undoing…';s.close();await tcUndoNow();});
}
// Remember this phone's last real action.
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
  const offer=tcUndoLive();
  if(!offer)return setToast('Someone saved since, or it’s been over five minutes, so there’s nothing to undo.');
  if(tcUndoBusy)return;
  if(pending)return setToast('One action is still saving.');
  tcUndoBusy=true;pending=true;
  try{
    const res=await backend.undoLastSave(offer.runId,offer.revision);
    const revision=Number(res?.revision||0);
    if(res?.state&&revision>=Number(run.revision||0)&&run?.id===offer.runId){
      const previousState=run.state;
      run={...run,state:tcNormalizeRunState(res.state),revision};
      if(typeof tcClearStaleSharedTransients==='function')tcClearStaleSharedTransients(previousState,run.state);
      pendingRewardReveal=null;pendingRevealId=null;
    }
    if(!res?.success){tcUndoOffer=null;renderRun();setToast('Someone saved since, so nothing was undone.');return;}
    if(offer.kind==='redo'){tcUndoOffer=null;renderRun();setToast('Put back.');}
    else{tcOfferUndo('redo',offer.label);renderRun();setToast('Undone. You can put it back from here.');}
  }catch(error){
    console.warn('Undo failed',error);
    const msg=String(error?.message||'');
    tcUndoOffer=null;
    try{renderRun();}catch{}
    setToast(/Too late/.test(msg)?'Too late to undo that.':/Nothing to undo/.test(msg)?'There’s nothing to undo.':/protect/.test(msg)?msg:'Couldn’t undo. Nothing was changed.');
  }finally{tcUndoBusy=false;pending=false;}
}
/* --- End undo --- */
