/* --- Side quests (v2.10) ---
   Optional tasks for the exploring between bosses. Each player holds one quest
   at a time, picked from three offers for the current region. Errands pay
   1 Favor, Labors 3, Ordeals a choice of three Covenant reward draws. Leaving
   the region ends open quests. Honor system: you mark your own quest done.
   Plan and rules: project docs side-quests-plan.md / side-quests-drafts.md.

   State (run-level, carried through region travel like any unknown key):
     sideQuests = {
       active:  {chase: Quest|null, morgan: Quest|null}
                Quest = {id, region, takenAt, claim?: {candidates:[{reward,deltas}], at}}
       rerolls: {[region]: {chase: n, morgan: n}}   one free reroll per region
       log:     [{id, title, tier, region, slot, player, outcome, reward, at}]
                outcome: 'done' | 'dropped' | 'left'
     }
   Offers are not stored: they come from a seeded shuffle of the region's
   quests, so both phones see the same three without a save. They change after
   each boss fight in the region (the seed includes the fight count) and on a
   reroll. Quest data: data/quests.json -> TC_QUESTS (never rename an id). */

const TC_QUEST_TIERS={
  errand:{label:'Errand',favor:1,glyph:'✦',pay:'1 Favor'},
  labor:{label:'Labor',favor:3,glyph:'⚒',pay:'3 Favor'},
  ordeal:{label:'Ordeal',favor:0,glyph:'♛',pay:'Pick 1 of 3 rewards'}
};
const TC_QUEST_BY_ID=new Map((TC_QUESTS?.quests||[]).map(q=>[q.id,q]));

function tcQuestData(state){
  const q=state?.sideQuests&&typeof state.sideQuests==='object'?state.sideQuests:{};
  const active=q.active&&typeof q.active==='object'?q.active:{};
  return {
    active:{chase:active.chase||null,morgan:active.morgan||null},
    rerolls:q.rerolls&&typeof q.rerolls==='object'?q.rerolls:{},
    log:Array.isArray(q.log)?q.log:[]
  };
}
function tcQuestSlots(state){return state?.mode==='solo'?['chase']:['chase','morgan'];}
function tcMyQuestSlot(state=run?.state){
  if(state?.mode==='solo')return 'chase';
  return String(playerName()).toLowerCase()==='morgan'?'morgan':'chase';
}
function tcQuestFightsHere(state){return (state?.history||[]).filter(x=>x?.region===state?.region).length;}
function tcQuestRerollsUsed(state,slot){return Number(tcQuestData(state).rerolls?.[state?.region]?.[slot]||0);}
function tcQuestsForRegion(region){return (TC_QUESTS?.quests||[]).filter(q=>q.region===region);}
function tcQuestSeed(text){
  let h=2166136261>>>0;
  for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}
  return ()=>{h=(h+0x6D2B79F5)>>>0;let t=h;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}
function tcQuestRunKey(state){return String(run?.id||state?.createdBy||'covenant');}
// One per tier when the region has them (errand, labor, ordeal), filled from
// the rest otherwise. The order is fixed by the seed, so what the partner holds
// only removes a card; it never reshuffles yours.
function tcQuestOffers(state,slot){
  const qd=tcQuestData(state);
  if(qd.active[slot])return [];
  const done=new Set(qd.log.filter(e=>e?.slot===slot&&e?.outcome==='done').map(e=>e.id));
  const other=slot==='chase'?'morgan':'chase',otherActive=qd.active[other]?.id;
  const rand=tcQuestSeed(`${tcQuestRunKey(state)}|${state?.region}|${tcQuestFightsHere(state)}|${slot}|${tcQuestRerollsUsed(state,slot)}`);
  const order=tcQuestsForRegion(state?.region).map(q=>({q,k:rand()})).sort((a,b)=>a.k-b.k).map(x=>x.q);
  const open=order.filter(q=>!done.has(q.id)&&q.id!==otherActive);
  const picks=[];
  for(const tier of ['errand','labor','ordeal']){const q=open.find(x=>x.tier===tier&&!picks.includes(x));if(q)picks.push(q);}
  for(const q of open){if(picks.length>=3)break;if(!picks.includes(q))picks.push(q);}
  const rank={errand:0,labor:1,ordeal:2};
  return picks.slice(0,3).sort((a,b)=>rank[a.tier]-rank[b.tier]);
}
function tcQuestCopy(state){
  const next=typeof smithingCopy==='function'?smithingCopy(state):structuredClone(state);
  next.sideQuests=structuredClone(tcQuestData(state));
  return next;
}
function tcQuestLogEntry(next,slot,quest,outcome,reward=''){
  return {id:quest.id,title:quest.title,tier:quest.tier,region:quest.region,slot,player:playerLabel(slot,next),outcome,reward,at:new Date().toISOString()};
}
function tcQuestStamp(next,text){next.lastAction=text;next.updatedAt=new Date().toISOString();return next;}

/* Builders: each re-checks against the latest saved state and returns null
   when the action no longer applies (the other phone got there first). */
function tcBuildTakeQuest(latest,slot,id,actor){
  if(!latest)return null;
  const quest=TC_QUEST_BY_ID.get(id);
  if(!quest||quest.region!==latest.region)return null;
  if(!tcQuestOffers(latest,slot).some(q=>q.id===id))return null;
  const next=tcQuestCopy(latest);
  next.sideQuests.active[slot]={id,region:latest.region,takenAt:new Date().toISOString()};
  return tcQuestStamp(next,`${actor} took the side quest “${quest.title}”.`);
}
function tcBuildRerollQuests(latest,slot,actor){
  const qd=tcQuestData(latest);
  if(qd.active[slot]||tcQuestRerollsUsed(latest,slot)>=1||!tcQuestsForRegion(latest?.region).length)return null;
  const next=tcQuestCopy(latest),r=next.sideQuests.rerolls;
  r[latest.region]={...(r[latest.region]||{}),[slot]:tcQuestRerollsUsed(latest,slot)+1};
  return tcQuestStamp(next,`${actor} asked for different side quests.`);
}
function tcBuildDropQuest(latest,slot,actor){
  const held=tcQuestData(latest).active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
  if(!held||!quest)return null;
  const next=tcQuestCopy(latest);
  next.sideQuests.log.push(tcQuestLogEntry(next,slot,quest,'dropped'));
  next.sideQuests.active[slot]=null;
  return tcQuestStamp(next,`${actor} dropped the side quest “${quest.title}”.`);
}
function tcBuildFinishQuest(latest,slot,actor){
  const held=tcQuestData(latest).active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
  if(!held||!quest||quest.tier==='ordeal')return null;
  const tier=TC_QUEST_TIERS[quest.tier],next=tcQuestCopy(latest);
  next.smithing.favor=Number(next.smithing.favor||0)+tier.favor;
  next.sideQuests.log.push(tcQuestLogEntry(next,slot,quest,'done',`+${tier.favor} Favor`));
  next.sideQuests.active[slot]=null;
  return tcQuestStamp(next,`${actor} finished the ${tier.label} “${quest.title}” (+${tier.favor} Favor).`);
}
// An Ordeal's three rewards are drawn once and saved, so closing the app
// doesn't redraw them.
function tcOrdealCandidates(state){
  const out=[],seen=new Set();
  for(let tries=0;out.length<3&&tries<14;tries++){
    const payload=tcGenerateSharedRewardPayload(state,1),reward=payload.rewards?.[0];
    if(!reward)continue;
    if(seen.has(reward.label)&&tries<10)continue;
    seen.add(reward.label);
    out.push({reward:{kind:reward.kind,label:reward.label,detail:reward.detail},deltas:payload.deltas});
  }
  return out;
}
function tcBuildClaimOrdeal(latest,slot,actor,candidates){
  const held=tcQuestData(latest).active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
  if(!held||!quest||quest.tier!=='ordeal'||held.claim||!candidates?.length)return null;
  const next=tcQuestCopy(latest);
  next.sideQuests.active[slot]={...held,claim:{candidates:structuredClone(candidates),at:new Date().toISOString()}};
  return tcQuestStamp(next,`${actor} finished the Ordeal “${quest.title}” and drew three rewards to choose from.`);
}
function tcBuildPickOrdeal(latest,slot,actor,index){
  const held=tcQuestData(latest).active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
  const choice=held?.claim?.candidates?.[index];
  if(!quest||!choice)return null;
  const next=tcQuestCopy(latest),sm=next.smithing;
  for(const [key,delta] of Object.entries(choice.deltas||{}))sm[key]=Number(sm[key]||0)+Number(delta||0);
  next.sideQuests.log.push(tcQuestLogEntry(next,slot,quest,'done',choice.reward.label));
  next.sideQuests.active[slot]=null;
  return tcQuestStamp(next,`${actor} took ${choice.reward.label} for the Ordeal “${quest.title}”.`);
}

// Leaving a region ends its open quests (logged as left).
const tcStartNextRegionBeforeQuests=startNextRegion;
startNextRegion=function(state,actor,region,...rest){
  const next=tcStartNextRegionBeforeQuests(state,actor,region,...rest);
  if(!next||!state?.sideQuests)return next;
  const qd=structuredClone(tcQuestData(state));
  for(const slot of ['chase','morgan']){
    const held=qd.active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
    if(!held)continue;
    if(quest)qd.log.push(tcQuestLogEntry(next,slot,quest,'left'));
    qd.active[slot]=null;
  }
  next.sideQuests=qd;
  return next;
};

/* Markup */
function tcQuestTierBadge(tier){
  const t=TC_QUEST_TIERS[tier]||TC_QUEST_TIERS.errand;
  return `<span class="tc-quest-tier ${tier}"><i>${t.glyph}</i>${t.label} · ${h(t.pay)}</span>`;
}
function tcQuestBody(quest){
  const steps=quest.steps?.length?`<ul class="tc-quest-steps">${quest.steps.map(s=>`<li>${h(s)}</li>`).join('')}</ul>`:'';
  const fail=quest.failIf?`<p class="tc-quest-fail"><b>Fails if</b> ${h(quest.failIf)}</p>`:'';
  const unsure=quest.unconfirmed?`<p class="tc-quest-unsure"><b>Unconfirmed</b> ${h(quest.unconfirmed)}</p>`:'';
  return `<p class="tc-quest-task">${h(quest.task)}</p>${steps}${fail}${unsure}`;
}
let tcQuestDropArmed=null;
function tcQuestHeldMarkup(state,slot,mine){
  const held=tcQuestData(state).active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
  if(!quest)return '';
  const tier=TC_QUEST_TIERS[quest.tier];
  let actions='';
  if(mine&&held.claim?.candidates?.length){
    actions=`<div class="tc-quest-claim"><div class="tc-kicker gold">Choose your reward</div>${held.claim.candidates.map((c,i)=>`<button type="button" class="tc-quest-reward" data-quest-pick="${i}"><strong>${h(c.reward.label)}</strong><small>${h(c.reward.detail||'')}</small></button>`).join('')}</div>`;
  }else if(mine){
    const armed=tcQuestDropArmed===held.id;
    actions=`<div class="tc-quest-actions"><button type="button" class="btn gold tc-quest-done" data-quest-done>${quest.tier==='ordeal'?'Done · draw 3 rewards':`Done · +${tier.favor} Favor`}</button><button type="button" class="tc-quest-drop ${armed?'armed':''}" data-quest-drop>${armed?'Tap again to drop it':'Drop it'}</button></div>`;
  }
  return `<article class="tc-quest-writ ${quest.tier}${mine?'':' theirs'}">
    <div class="tc-quest-seal" aria-hidden="true">${tier.glyph}</div>
    <div class="tc-quest-who">${h(playerLabel(slot,state))}${mine?'':' is on'}</div>
    ${tcQuestTierBadge(quest.tier)}
    <h4>${h(quest.title)}</h4>
    ${mine?tcQuestBody(quest):`<p class="tc-quest-task short">${h(quest.task)}</p>`}
    ${actions}
  </article>`;
}
function tcQuestOffersMarkup(state,slot){
  const offers=tcQuestOffers(state,slot);
  const all=tcQuestsForRegion(state?.region);
  if(!all.length)return `<div class="tc-quest-none"><div class="tc-quest-seal" aria-hidden="true">✦</div><p>No side quests are written for ${h(String(state?.region||'this region').replace(/ · DLC$/,''))} yet.</p></div>`;
  if(!offers.length)return `<div class="tc-quest-none"><div class="tc-quest-seal" aria-hidden="true">✦</div><p>You’ve finished every side quest here. The Covenant is almost impressed.</p></div>`;
  const left=Math.max(0,1-tcQuestRerollsUsed(state,slot));
  return `<div class="tc-quest-offers">${offers.map(q=>`<article class="tc-quest-note ${q.tier}">
      ${tcQuestTierBadge(q.tier)}
      <h4>${h(q.title)}</h4>
      ${tcQuestBody(q)}
      <button type="button" class="btn ghost tc-quest-take" data-quest-take="${h(q.id)}">Take this quest</button>
    </article>`).join('')}</div>
    ${left?`<button type="button" class="tc-quest-reroll" data-quest-reroll>Different offers <small>${left} left in this region</small></button>`:`<p class="tc-quest-reroll used">New offers after the next boss.</p>`}`;
}
function tcQuestBoardMarkup(state){
  const me=tcMyQuestSlot(state),qd=tcQuestData(state);
  const other=tcQuestSlots(state).find(s=>s!==me);
  const mine=qd.active[me]?tcQuestHeldMarkup(state,me,true):tcQuestOffersMarkup(state,me);
  const theirs=other?(qd.active[other]?tcQuestHeldMarkup(state,other,false):`<p class="tc-quest-partner">${h(playerLabel(other,state))} is between quests.</p>`):'';
  const region=String(state?.region||'').replace(/ · DLC$/,'');
  return `<div class="tc-quests">
    <header class="tc-quest-head">
      <svg class="tc-quest-crest" viewBox="0 0 120 64" aria-hidden="true"><path d="M60 4 L70 24 L92 26 L76 40 L80 60 L60 50 L40 60 L44 40 L28 26 L50 24 Z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="60" cy="33" r="7" fill="currentColor" opacity=".55"/><path d="M6 33 H30 M90 33 H114" stroke="currentColor" stroke-width="1" opacity=".6"/></svg>
      <div class="tc-kicker gold">Writs of Errantry</div>
      <h3>${h(region||'This region')}</h3>
      <p>For the wandering between bosses. Errands pay 1 Favor, Labors 3, Ordeals a pick of three rewards.</p>
    </header>
    ${mine}
    ${theirs}
    <p class="tc-quest-foot">New offers after every boss. Leaving the region ends open quests. Never kill a boss the Covenant could deal you.</p>
  </div>`;
}
function tcQuestStripMarkup(state){
  const qd=tcQuestData(state),rows=tcQuestSlots(state).map(slot=>{
    const held=qd.active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
    return quest?`<span><b>${h(playerLabel(slot,state))}</b> ${TC_QUEST_TIERS[quest.tier].glyph} ${h(quest.title)}</span>`:'';
  }).filter(Boolean);
  return rows.length?`<button type="button" class="tc-quest-strip" data-quest-open><em>Side quests</em>${rows.join('')}</button>`:'';
}
function tcQuestLedgerMarkup(state){
  const log=tcQuestData(state).log.filter(e=>e?.outcome==='done');
  if(!log.length)return '';
  const rows=[...log].reverse().map(e=>`<li class="${h(e.tier)}"><i>${TC_QUEST_TIERS[e.tier]?.glyph||'✦'}</i><span><strong>${h(e.title)}</strong><small>${h(e.player)} · ${h(String(e.region||'').replace(/ · DLC$/,''))}</small></span><em>${h(e.reward||'')}</em></li>`).join('');
  return `<details class="tc-quest-log"><summary class="tc-chapter-head"><strong>Side quests</strong><span>${log.length} finished</span></summary><ol>${rows}</ol></details>`;
}

/* Screens */
const tcRenderSanctuaryBeforeQuests=renderSanctuary;
renderSanctuary=function(){
  tcRenderSanctuaryBeforeQuests();
  const panel=app.querySelector('.tc-sanctuary-panel[data-panel="quests"]');
  if(panel&&run?.state){const box=document.createElement('div');box.innerHTML=tcQuestBoardMarkup(run.state);panel.append(...box.childNodes);}
};
const tcRenderEncounterBeforeQuests=renderEncounter;
renderEncounter=function(){
  tcRenderEncounterBeforeQuests();
  const boss=app.querySelector('.tc-encounter-panel[data-panel="boss"]');
  const strip=run?.state&&tcQuestStripMarkup(run.state);
  if(boss&&strip&&!boss.querySelector('.tc-quest-strip')){
    const bar=boss.querySelector('.tc-boss-victory-actions');
    bar?bar.insertAdjacentHTML('beforebegin',strip):boss.insertAdjacentHTML('beforeend',strip);
  }
};
// Region complete: finish or leave open quests before choosing the next path.
let tcQuestLeaveConfirmed=false;
const tcRenderRegionCompleteSafeBeforeQuests=renderRegionCompleteSafe;
renderRegionCompleteSafe=function(){
  tcRenderRegionCompleteSafeBeforeQuests();
  const state=run?.state,qd=tcQuestData(state);
  const open=tcQuestSlots(state).filter(slot=>qd.active[slot]);
  const roads=app.querySelector('.tc-crossroads');
  if(!open.length||!roads)return;
  const me=tcMyQuestSlot(state);
  const cards=open.map(slot=>tcQuestHeldMarkup(state,slot,slot===me)).join('');
  app.querySelector('.tc-crossroads-head')?.insertAdjacentHTML('beforebegin',`<section class="tc-quest-exit"><div class="tc-kicker gold">Open side quests</div><p>Finish them here before you travel, or leave them unfinished.</p>${cards}</section>`);
  roads.addEventListener('click',event=>{
    const btn=event.target.closest('[data-safe-travel]');
    if(!btn||tcQuestLeaveConfirmed)return;
    event.preventDefault();event.stopPropagation();
    const names=open.map(slot=>TC_QUEST_BY_ID.get(qd.active[slot].id)?.title).filter(Boolean);
    const el=tcStrategicOverlay('Leave quests unfinished?',`<p>${h(names.map(n=>`“${n}”`).join(' and '))} ${names.length===1?'ends':'end'} when you leave ${h(String(state.region).replace(/ · DLC$/,''))}. No reward, no penalty.</p>`,`<button type="button" class="btn gold" data-quest-leave>Leave them</button>`);
    el.querySelector('[data-quest-leave]')?.addEventListener('click',()=>{el.remove();tcQuestLeaveConfirmed=true;try{btn.click();}finally{tcQuestLeaveConfirmed=false;}});
  },true);
};
const tcCompendiumLedgerMarkupBeforeQuests=compendiumLedgerMarkup;
compendiumLedgerMarkup=function(state){
  const base=tcCompendiumLedgerMarkupBeforeQuests(state),log=tcQuestLedgerMarkup(state);
  if(!log)return base;
  const at=base.indexOf('<details class="tc-chapter"');
  return at>=0?base.slice(0,at)+log+base.slice(at):base+log;
};

/* Actions (delegated; the panels are rebuilt on every render) */
async function tcQuestCommit(build,toast){
  if(pending||!run?.state)return;
  const staged=build(run.state);
  if(!staged){setToast('That side quest changed on the other phone. Have another look.');return renderRun();}
  await commit(staged,{retryBuilder:build,successToast:toast});
}
app.addEventListener('click',event=>{
  const t=event.target.closest?.('[data-quest-take],[data-quest-done],[data-quest-drop],[data-quest-reroll],[data-quest-pick],[data-quest-open]');
  if(!t||!app.contains(t))return;
  const slot=tcMyQuestSlot(),actor=playerName();
  if(t.matches('[data-quest-open]')){uiScreen='sanctuary';tcSanctuaryPanelIndex=3;return renderRun();}
  if(t.matches('[data-quest-take]')){const id=t.dataset.questTake;return tcQuestCommit(s=>tcBuildTakeQuest(s,slot,id,actor),`Quest taken: ${TC_QUEST_BY_ID.get(id)?.title||''}`);}
  if(t.matches('[data-quest-reroll]'))return tcQuestCommit(s=>tcBuildRerollQuests(s,slot,actor),'New side quests offered.');
  if(t.matches('[data-quest-drop]')){
    const held=tcQuestData(run.state).active[slot];
    if(tcQuestDropArmed!==held?.id){tcQuestDropArmed=held?.id||null;t.classList.add('armed');t.textContent='Tap again to drop it';setTimeout(()=>{if(tcQuestDropArmed===held?.id){tcQuestDropArmed=null;t.classList.remove('armed');t.textContent='Drop it';}},4000);return;}
    tcQuestDropArmed=null;return tcQuestCommit(s=>tcBuildDropQuest(s,slot,actor),'Quest dropped.');
  }
  if(t.matches('[data-quest-done]')){
    const held=tcQuestData(run.state).active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
    if(!quest)return renderRun();
    if(quest.tier!=='ordeal')return tcQuestCommit(s=>tcBuildFinishQuest(s,slot,actor),`${quest.title} done · +${TC_QUEST_TIERS[quest.tier].favor} Favor`);
    const candidates=tcOrdealCandidates(run.state);
    return tcQuestCommit(s=>tcBuildClaimOrdeal(s,slot,actor,candidates),'Ordeal done. Choose your reward.');
  }
  if(t.matches('[data-quest-pick]')){const i=Number(t.dataset.questPick);return tcQuestCommit(s=>tcBuildPickOrdeal(s,slot,actor,i),'Reward taken.');}
});
/* --- End side quests --- */
