/* --- Deleting a Covenant (v2.4) ---
   Settings → Danger zone → "Delete this Covenant", behind a typed DELETE.
   backend.deleteRun(runId, expectedRevision) removes the room for good: on the
   shared backend the server (supabase/run-delete.sql) deletes the run, its
   members and its Past Covenants, but only if this phone holds the latest
   save; locally it drops the slot's saved run and its archives. The slot guard
   (run-slots.js) only lets it target the run open in this slot.
   The other phone: when a load or save fails, tcCheckDeleted asks the server
   whether the room was deleted on purpose (covenant_run_deleted). Only a yes
   empties that slot; a network or sign-in problem never does.
   Single Past Covenants are deleted from inside their viewer. */
function tcLocalArchiveDrop(id){
  const list=tcLocalArchives().filter(a=>a.id!==id);
  try{localStorage.setItem(TC_LOCAL_ARCHIVE_KEY,JSON.stringify(list));}catch(error){console.warn(error);}
}
function tcLocalArchiveDropRun(runId){
  const list=tcLocalArchives().filter(a=>a.run_id!==runId);
  try{localStorage.setItem(TC_LOCAL_ARCHIVE_KEY,JSON.stringify(list));}catch(error){console.warn(error);}
}
// Forget a slot's run on this phone: its session and its title-screen card.
function tcForgetSlot(slot){
  if(slot==='solo'){try{localStorage.removeItem(TC_SOLO_SESSION_KEY);}catch{}}
  else{tcClearCoopSession();tcSlotIncomingCode='';}
  const cache=tcTitleCache();delete cache[slot];tcSaveTitleCache(cache);
}
// A notice that stays on the title screen (a toast is wiped by its redraw)
// until a run is opened.
let tcTitleNotice='';
tcWatchBody(()=>{
  const screen=app.querySelector('.tc-title-screen');
  if(!screen){if(run)tcTitleNotice='';return;}
  if(!tcTitleNotice||screen.querySelector('.tc-title-notice'))return;
  const note=document.createElement('p');note.className='tc-title-notice';note.setAttribute('role','status');note.textContent=tcTitleNotice;
  screen.querySelector('.tc-title-cards')?.before(note);
});
function tcLeaveDeletedRun(slot,message){
  unsubscribe?.();unsubscribe=null;
  run=null;postBattleReport=null;pendingRewardReveal=null;pendingRevealId=null;
  document.querySelectorAll('.tc-pick-sheet-wrap,.tc-past-view,.tc-overlay').forEach(el=>el.remove());
  tcForgetSlot(slot);
  tcTitleNotice=message||'';
  tcGoToTitle();
}
const tcDeletedChecks=new Map(),tcDeletedSeen=new Map();
async function tcCheckDeleted(runId){
  if(!runId||backend?.mode!=='shared'||typeof backend.runDeleted!=='function')return false;
  const last=tcDeletedChecks.get(runId)||0;
  if(Date.now()-last<20000)return false;
  tcDeletedChecks.set(runId,Date.now());
  let res=null;
  try{res=await backend.runDeleted(runId);}catch(error){console.warn('Delete check unavailable',error);return false;}
  if(!res?.deleted)return false;
  const slot=tcLoadCoopSession()?.runId===runId?'coop':(tcLoadSoloSession()?.runId===runId?'solo':null);
  if(!slot)return true;
  const who=String(res.deletedBy||'').trim();
  const message=slot==='solo'?'Your solo Covenant was deleted.':`${who||'Your partner'} deleted your co-op Covenant.`;
  tcDeletedSeen.set(runId,message);
  if(run?.id===runId)tcLeaveDeletedRun(slot,message);
  else{
    tcForgetSlot(slot);
    // While resuming, the resume wrapper below takes the phone to the title.
    if(!run){tcTitleNotice=message;if(!tcRecoveryInProgress&&app.querySelector('.tc-title-screen'))tcRenderTitle();}
    else setToast(message);
  }
  return true;
}
// Resuming a run that was deleted: go to the title instead of retrying.
const tcRecoverRememberedRunBeforeDelete=tcRecoverRememberedRun;
tcRecoverRememberedRun=async function(){
  const remembered={...(session||{})};
  const result=await tcRecoverRememberedRunBeforeDelete();
  if(result===false&&remembered.runId){
    tcDeletedChecks.delete(remembered.runId);
    await tcCheckDeleted(remembered.runId);
    const message=tcDeletedSeen.get(remembered.runId);
    if(message&&!run){tcTitleNotice=message;tcGoToTitle();}
  }
  return result;
};

function tcConfirmDeleteRun(){
  if(!run?.id||!run.state)return;
  if(pending)return setToast('One action is still saving.');
  const state=run.state,solo=tcIsSolo(state),together=backend?.mode==='shared'&&!solo;
  const fights=Array.isArray(state.history)?state.history.length:0;
  const where=String(state.region||'').replace(/ · DLC$/,'');
  const s=tcSettingsSheet('Delete this Covenant?',`<p class="tc-set-p">This deletes the run${where?` in ${h(where)}`:''}, ${fights} ${fights===1?'fight':'fights'} in, <strong>for good</strong>${together?', on both phones':''}. It isn’t saved to Past Covenants.</p>
    <p class="tc-set-p" data-del-archives>Checking for Past Covenants saved in this ${solo?'run':'room'}…</p>
    <p class="tc-set-p muted">To keep a copy, use Begin a new Covenant instead, or download a backup first.</p>
    <label class="tc-set-label" for="tcDeleteWord">Type DELETE to continue</label>
    <input id="tcDeleteWord" class="tc-pick-search" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done">
    <button type="button" class="btn curse" data-confirm-delete disabled>Delete it for good</button>`);
  const input=s.el.querySelector('#tcDeleteWord'),go=s.el.querySelector('[data-confirm-delete]'),note=s.el.querySelector('[data-del-archives]');
  Promise.resolve(typeof backend?.listArchives==='function'?backend.listArchives(run.id):[]).then(list=>{
    const n=Array.isArray(list)?list.length:0;
    note.textContent=n?`${n} ${n===1?'Past Covenant':'Past Covenants'} saved here will be deleted too.`:'No Past Covenants are saved here.';
  }).catch(()=>{note.textContent='Any Past Covenants saved here will be deleted too.';});
  input.addEventListener('input',()=>{go.disabled=input.value.trim().toUpperCase()!=='DELETE';});
  go.addEventListener('click',async()=>{
    if(go.disabled)return;
    go.disabled=true;input.disabled=true;go.textContent='Deleting…';
    const slot=tcActiveSlot,runId=run.id;
    try{
      const res=await backend.deleteRun(runId,run.revision);
      if(!res?.success){
        s.close();
        try{const fresh=await backend.getRun(runId);if(fresh?.state&&run?.id===runId){run={...run,...fresh,state:tcNormalizeRunState(fresh.state)};renderRun();}}catch(error){console.warn(error);}
        setToast('A newer save just arrived, so nothing was deleted. Check it and try again.');
        return;
      }
      s.close();
      tcLeaveDeletedRun(slot,'Covenant deleted.');
    }catch(error){
      console.warn('Delete failed',error);
      go.textContent='Delete it for good';input.disabled=false;go.disabled=input.value.trim().toUpperCase()!=='DELETE';
      setToast(String(error?.message||'').includes('protect')?error.message:'Couldn’t delete it. Nothing was changed. Check your connection and try again.');
    }
  });
}

// Past Covenants: delete one from inside its viewer.
const tcOpenArchiveViewBeforeDelete=tcOpenArchiveView;
tcOpenArchiveView=function(rec){
  tcOpenArchiveViewBeforeDelete(rec);
  const view=document.querySelector('.tc-past-view');
  if(!view||!rec?.id||typeof backend?.deleteArchive!=='function')return;
  const btn=document.createElement('button');
  btn.type='button';btn.className='tc-past-delete';btn.textContent='Delete this Past Covenant';
  view.querySelector('.tc-past-inner')?.appendChild(btn);
  btn.addEventListener('click',()=>{
    const s=tcSettingsSheet('Delete this Past Covenant?',`<p class="tc-set-p">It’s removed from Past Covenants for good${backend?.mode==='shared'?' on both phones':''}. Your current run isn’t touched.</p><button type="button" class="btn curse" data-confirm-archive-delete>Delete it</button>`);
    s.el.classList.add('tc-over-past');
    const go=s.el.querySelector('[data-confirm-archive-delete]');
    go.addEventListener('click',async()=>{
      go.disabled=true;go.textContent='Deleting…';
      try{await backend.deleteArchive(rec.id);s.close();view.remove();setToast('Past Covenant deleted.');}
      catch(error){console.warn(error);go.disabled=false;go.textContent='Delete it';setToast('Couldn’t delete it. Nothing was changed.');}
    });
  });
};
/* --- End deleting a Covenant --- */
