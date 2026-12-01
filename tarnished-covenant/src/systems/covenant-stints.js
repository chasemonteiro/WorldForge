/* --- Extended use (weapon stints) and smithing-only runs: setup choices ---
   rules.stint = {length: 2|3|5|0, staggered}   (0 = a whole region)
   rules.smithing = 'regular' | 'somber'       (filter lives in covenant-themes.js)
   current.stint = {chase:{n,of}, morgan:{n,of}}: fight n of a stint of `of`.
   A weapon stays for its stint: when a fight is filed, the next encounter keeps
   each weapon whose stint isn't over and deals a fresh one where it is.
   Staggered stints start the second player halfway through, so one of you gets
   something new every couple of fights.
   An Appeal costs one penalty per fight left in that weapon's stint, all on the
   current fight and never the same penalty twice (a waiver still covers it all);
   the new weapon starts a fresh stint. A Strike's forced Appeal stays at one.
   Region travel carries a weapon that's mid-stint; region-long stints end there.
   Kit roll talismans follow the weapon's stint. */
const TC_STINT_REGION_APPEAL=2;
let tcStintAdvancing=null,tcStintSinglePenalty=false;
function tcStintRule(state){const r=state?.rules?.stint;return r&&(Number(r.length)>=2||Number(r.length)===0)?{length:Number(r.length),staggered:r.staggered!==false}:null;}
function tcStintKept(encounter,slot){return Number(encounter?.stint?.[slot]?.n||1)>1;}
function tcStintRemaining(encounter,slot){
  const s=encounter?.stint?.[slot];if(!s)return 1;
  return s.of===0?TC_STINT_REGION_APPEAL:Math.max(1,s.of-s.n+1);
}
function tcStintStart(rule,slot){
  const of=rule.length;
  if(of===0||!rule.staggered||slot==='chase')return {n:1,of};
  return {n:Math.floor(of/2)+1,of};// the second player's first stint is shorter
}
function tcStintDedupe(state,enc,keptSlot){
  const fresh=keptSlot==='chase'?'morgan':'chase';
  if(enc[fresh]?.name!==enc[keptSlot]?.name)return;
  for(let i=0;i<24;i++){let b=null;try{b=makeBuild(state.region,enc.target,[enc[keptSlot].name],state);}catch(_){return;}
    if(b&&b.name!==enc[keptSlot].name&&(typeof tcHardFits!=='function'||tcHardFits(state,fresh,b))){enc[fresh]=b;return;}}
}
const tcNewEncounterBeforeStints=newEncounter;
newEncounter=function(state){
  const enc=tcNewEncounterBeforeStints(state),rule=tcStintRule(state);
  if(!enc||!rule)return enc;
  const old=state.current;
  if(!old?.stint){enc.stint={chase:tcStintStart(rule,'chase'),morgan:tcStintStart(rule,'morgan')};return enc;}
  const fought=tcStintAdvancing===old.id;
  enc.stint={};
  for(const slot of ['chase','morgan']){
    const s=old.stint[slot]||{n:1,of:rule.length};
    const keep=!fought||(s.of===0?true:s.n<s.of);
    if(keep&&old[slot]?.name){
      enc[slot]=structuredClone(old[slot]);
      enc.stint[slot]={n:fought?s.n+1:s.n,of:s.of};
      if(enc.kit&&old.kit?.[slot])enc.kit[slot]=[...old.kit[slot]];
    }else enc.stint[slot]={n:1,of:rule.length};
  }
  for(const slot of ['chase','morgan'])if(enc.stint[slot].n>1||!fought)tcStintDedupe(state,enc,slot);
  return enc;
};
const tcCompleteEncounterBeforeStints=completeEncounter;
completeEncounter=function(state,actor){
  tcStintAdvancing=state?.current?.id||null;
  try{
    const next=tcCompleteEncounterBeforeStints(state,actor),entry=next?.history?.[0],s=state?.current?.stint;
    if(entry&&s)entry.stint={chase:{...s.chase},morgan:{...s.morgan}};
    return next;
  }finally{tcStintAdvancing=null;}
};
const tcInitialRunStateBeforeStints=initialRunState;
initialRunState=function(options={}){
  const state=tcInitialRunStateBeforeStints(options),want=options?.rules;
  if(!state||!want)return state;
  const length=Number(want.stint?.length);
  if(want.stint&&(length>=2||length===0)){
    state.rules={...(state.rules||{}),stint:{length,staggered:want.stint.staggered!==false}};
    const rule=tcStintRule(state);
    if(state.current)state.current.stint={chase:tcStintStart(rule,'chase'),morgan:tcStintStart(rule,'morgan')};
  }
  if(want.smithing==='regular'||want.smithing==='somber'){
    state.rules={...(state.rules||{}),smithing:want.smithing};
    // The first fight was dealt before the rule existed; deal its weapons again.
    if(state.current?.target){const pair=chooseWeaponPair(state,state.current.target);if(pair){state.current.chase=pair.chase;state.current.morgan=pair.morgan;}}
  }
  return state;
};
// Region travel: a weapon already in use carries over; region-long stints end.
const tcStartNextRegionBeforeStints=startNextRegion;
startNextRegion=function(state,actor,region,severity){
  const next=tcStartNextRegionBeforeStints(state,actor,region,severity),rule=tcStintRule(next),old=state?.current;
  if(!next?.current||!rule||!old?.stint)return next;
  const c=next.current;let carried=false;
  for(const slot of ['chase','morgan']){
    const s=old.stint[slot];
    if(rule.length!==0&&s&&s.n>1&&old[slot]?.name){c[slot]=structuredClone(old[slot]);c.stint[slot]={...s};if(c.kit&&old.kit?.[slot])c.kit[slot]=[...old.kit[slot]];carried=true;}
    else c.stint[slot]={n:1,of:rule.length};
  }
  if(carried){for(const slot of ['chase','morgan'])if(c.stint[slot].n>1)tcStintDedupe(next,c,slot);
    if(c.draft&&typeof tcAttachDraft==='function'){delete c.draft;c.draftPending=false;tcAttachDraft(next,c);}}
  return next;
};
// Taking a bounty re-deals weapons; a weapon mid-stint stays.
if(typeof tcBuildBountyPick==='function'){
  const tcBuildBountyPickBeforeStints=tcBuildBountyPick;
  tcBuildBountyPick=function(latest,encounterId,postId,actor){
    const next=tcBuildBountyPickBeforeStints(latest,encounterId,postId,actor);
    if(next?.current&&latest?.current?.stint){
      for(const slot of ['chase','morgan'])if(tcStintKept(latest.current,slot)){next.current[slot]=structuredClone(latest.current[slot]);}
      for(const slot of ['chase','morgan'])if(tcStintKept(next.current,slot))tcStintDedupe(next,next.current,slot);
    }
    return next;
  };
}
// Appeals: one penalty per fight left in the stint, stacked on this fight.
function tcExtraPenances(current,count){
  const have=new Set((current.penances||[]).map(p=>p.name));
  for(let k=0;k<count;k++){
    let p=null;for(let i=0;i<40;i++){const c=makePenance(current.target.name);if(!have.has(c.name)){p=c;break;}}
    if(!p)break;have.add(p.name);current.penances.push(p);
  }
}
const tcChangeWeaponsBeforeStints=changeWeapons;
changeWeapons=function(state,actor,which,useWaiver=false){
  const next=tcChangeWeaponsBeforeStints(state,actor,which,useWaiver),rule=tcStintRule(next);
  if(!rule||!next?.current||!state?.current)return next;
  const slots=which==='both'?['chase','morgan']:[which];
  const owed=Math.max(...slots.map(s=>tcStintRemaining(state.current,s)));
  const charged=(next.current.penances||[]).length>(state.current.penances||[]).length;
  if(charged&&!tcStintSinglePenalty&&owed>1){
    tcExtraPenances(next.current,owed-1);
    next.lastAction=next.lastAction.replace('a penalty was added.',`${owed} penalties were added, one for each fight left in the stint.`);
  }
  next.current.stint={...(next.current.stint||{})};
  for(const s of slots)next.current.stint[s]={n:1,of:rule.length};
  return next;
};
if(typeof tcBuildStrike==='function'){
  const tcBuildStrikeBeforeStints=tcBuildStrike;
  tcBuildStrike=function(...args){tcStintSinglePenalty=true;try{return tcBuildStrikeBeforeStints(...args);}finally{tcStintSinglePenalty=false;}};
}

// Setup: smithing kind and how long weapons last.
const tcTwistsMarkupBeforeStints=tcTwistsMarkup;
tcTwistsMarkup=function(){
  const chip=(group,value,label,on)=>`<button type="button" class="tc-theme-chip ${on?'on':''}" data-${group}-pick="${value}" aria-pressed="${on}">${h(label)}</button>`;
  return `${tcTwistsMarkupBeforeStints()}
    <div class="tc-twists tc-theme-pick tc-stint-pick"><span class="label">Weapons last</span>
      <div class="tc-theme-chips">${chip('stint','1','One fight',true)}${chip('stint','2','2 fights')}${chip('stint','3','3 fights')}${chip('stint','5','5 fights')}${chip('stint','0','A whole region')}</div>
      <button type="button" class="tc-set-row toggle" role="switch" aria-checked="true" data-stint-stagger hidden><span><strong>Stagger our swaps</strong><small>One of you gets a new weapon every couple of fights, instead of both at once.</small></span><i class="tc-switch on" aria-hidden="true"></i></button>
      <p class="tc-theme-help" data-stint-help>A new weapon every fight, as usual.</p></div>
    <div class="tc-twists tc-theme-pick tc-smithing-pick"><span class="label">Smithing</span>
      <div class="tc-theme-chips">${chip('smithing','any','Any weapon',true)}${chip('smithing','regular','Regular stones only')}${chip('smithing','somber','Somber stones only')}</div>
      <p class="tc-theme-help" data-smithing-help>Any weapon can be dealt.</p></div>`;
};
function tcStintHelp(v){
  if(v==='1')return 'A new weapon every fight, as usual.';
  const n=v==='0'?'the whole region':`${v} fights`;
  return `Each weapon stays for ${n}. An Appeal costs one penalty per fight left in that weapon’s stint${v==='0'?` (${TC_STINT_REGION_APPEAL} for region-long stints)`:''}, all on the current fight.`;
}
const TC_SMITHING_HELP={any:'Any weapon can be dealt.',regular:'Only weapons upgraded with Smithing Stones (+25). Every one can take an Ash of War and an affinity.',somber:'Only weapons upgraded with Somber Smithing Stones (+10): uniques, remembrance weapons and the like. Early regions offer fewer.'};
document.addEventListener('click',event=>{
  const chip=event.target.closest('[data-stint-pick],[data-smithing-pick]');
  if(chip){
    event.preventDefault();const box=chip.closest('.tc-theme-pick'),attr=chip.hasAttribute('data-stint-pick')?'data-stint-pick':'data-smithing-pick';
    box.querySelectorAll(`[${attr}]`).forEach(c=>{const on=c===chip;c.classList.toggle('on',on);c.setAttribute('aria-pressed',String(on));});
    if(attr==='data-stint-pick'){
      const v=chip.dataset.stintPick;box.querySelector('[data-stint-help]').textContent=tcStintHelp(v);
      const st=box.querySelector('[data-stint-stagger]');if(st)st.hidden=v==='1'||v==='0';
    }else box.querySelector('[data-smithing-help]').textContent=TC_SMITHING_HELP[chip.dataset.smithingPick]||'';
    return;
  }
  const st=event.target.closest('[data-stint-stagger]');
  if(st){event.preventDefault();const on=st.getAttribute('aria-checked')!=='true';st.setAttribute('aria-checked',String(on));st.querySelector('.tc-switch')?.classList.toggle('on',on);}
});
const tcReadTwistsBeforeStints=tcReadTwists;
tcReadTwists=function(root=document){
  const rules=tcReadTwistsBeforeStints(root)||{};
  const stint=root.querySelector?.('[data-stint-pick].on')?.dataset.stintPick||'1';
  if(stint!=='1')rules.stint={length:Number(stint),staggered:root.querySelector('[data-stint-stagger]')?.getAttribute('aria-checked')!=='false'};
  const smithing=root.querySelector?.('[data-smithing-pick].on')?.dataset.smithingPick;
  if(smithing==='regular'||smithing==='somber')rules.smithing=smithing;
  return Object.values(rules).some(Boolean)?rules:undefined;
};

// Weapons tab: how far into its stint each weapon is, and what an Appeal costs.
function tcStintLine(state,slot){
  const s=state?.current?.stint?.[slot];if(!s)return '';
  if(s.of===0)return 'Yours for this region';
  const left=s.of-s.n;
  return `Fight ${s.n} of ${s.of}${left?`. ${left} more after this`:'. Its last fight'}`;
}
function tcDecorateStints(){
  const state=run?.state,c=state?.current;if(!c?.stint)return;
  const weapons=app.querySelector('.tc-encounter-panel[data-panel="weapons"]');if(!weapons)return;
  weapons.querySelectorAll('.tc-loadout').forEach((card,i)=>{
    const slot=i===0?'chase':'morgan',text=tcStintLine(state,slot);
    let el=card.querySelector('.tc-stint-line');
    if(!el){el=document.createElement('div');el.className='tc-stint-line';(card.querySelector('.tc-prov-row')||card.querySelector('.tc-loadout-name'))?.after(el);}
    if(el.textContent!==text)el.textContent=text;
  });
  const appeal=weapons.querySelector('#appealOpen');
  if(appeal){
    const cost=['chase','morgan'].map(s=>`${playerLabel(s,state)} ${tcStintRemaining(c,s)}`).join(', ');
    const text=`An Appeal now costs ${['chase','morgan'].every(s=>tcStintRemaining(c,s)===1)?'one penalty each':`penalties by fights left: ${cost}`}.`;
    let el=weapons.querySelector('.tc-stint-cost');
    if(!el){el=document.createElement('p');el.className='tc-enc-hold tc-stint-cost';appeal.after(el);}
    if(el.textContent!==text)el.textContent=text;
  }
}
if(!window.__tcStintsBound){
  window.__tcStintsBound=true;let queued=false;
  const go=()=>{queued=false;try{tcDecorateStints();}catch(error){console.warn('Stints skipped',error);}};
  const start=()=>new MutationObserver(()=>{if(queued||!app.querySelector('.tc-encounter-shell'))return;queued=true;requestAnimationFrame(go);}).observe(document.body,{childList:true,subtree:true});
  if(document.body)start();else document.addEventListener('DOMContentLoaded',start);
}
/* --- End stints --- */
