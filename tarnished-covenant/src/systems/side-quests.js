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

/* Markup: the tarot look (v2.11). Each tier is an arcana with its own line
   drawing; offers are dealt as a spread, the held quest stands as one card,
   an Ordeal's rewards are turned as three boons, and the Ledger lays out
   every card drawn this run (upright kept, reversed dropped, burnt left). */
const TC_QUEST_ARCANA={
  errand:{num:'I',name:'The Lamplighter',art:'<path d="M50 30 h20 l-4 10 h-12 z M53 40 v34 h14 v-34 M44 74 h32"/><circle cx="60" cy="52" r="6" class="glow"/><path d="M60 14 v-8 M84 26 l6 -6 M36 26 l-6 -6 M92 50 h8 M28 50 h-8" class="ray"/><circle cx="60" cy="52" r="36" class="halo"/>'},
  labor:{num:'II',name:'The Anvil',art:'<path d="M30 60 h60 l-8 10 h-44 z M44 70 l-4 14 h40 l-4 -14"/><path d="M66 24 l18 18 M58 32 l14 -14 l8 8 l-14 14 z" class="ember-line"/><path d="M40 46 l-6 -6 M48 42 l-2 -8 M32 54 l-8 -2" class="ray"/><circle cx="60" cy="52" r="36" class="halo"/>'},
  ordeal:{num:'III',name:'The Crown',art:'<path d="M34 66 l-4 -30 l16 14 l14 -22 l14 22 l16 -14 l-4 30 z M34 74 h52"/><circle cx="60" cy="24" r="3" class="glow"/><path d="M46 66 c-2 -6 2 -10 0 -16 M60 66 c-2 -8 3 -12 0 -20 M74 66 c-2 -6 2 -10 0 -16" class="flame"/><circle cx="60" cy="52" r="36" class="halo"/>'}
};
const TC_QUEST_BOON_ART={
  favor:'<circle cx="24" cy="24" r="14"/><path d="M24 14 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z"/>',
  windfall:'<ellipse cx="24" cy="32" rx="14" ry="5"/><ellipse cx="24" cy="24" rx="14" ry="5"/><ellipse cx="24" cy="16" rx="14" ry="5"/>',
  chaos:'<path d="M24 24 m0 0 c0 -4 6 -4 6 0 c0 7 -12 7 -12 0 c0 -10 18 -10 18 0 c0 13 -24 13 -24 0"/>',
  rite:'<path d="M18 42 h12 v-18 h-12 z M24 24 v-4"/><path d="M24 20 c-5 -5 -3 -10 0 -14 c3 4 5 9 0 14z" class="flame"/>',
  appeal:'<path d="M24 8 v32 M14 40 h20 M10 16 h28 M10 16 l-5 12 h10 z M38 16 l-5 12 h10 z"/>',
  aviary:'<path d="M8 30 c10 -2 16 -12 16 -20 c2 8 8 16 18 18 c-10 0 -16 6 -18 12 c-2 -6 -8 -10 -16 -10z"/>',
  tax:'<path d="M12 8 h24 v32 h-24 z M18 16 h12 M18 22 h12"/><circle cx="30" cy="34" r="5" class="seal"/>',
  freeboss:'<path d="M12 38 L34 12 M30 8 L40 18 M14 32 L20 38 M8 42 l4 -2 l-2 4 z"/>',
  veto:'<path d="M24 6 L38 12 V24 C38 34 30 40 24 42 C18 40 10 34 10 24 V12 Z"/><path d="M17 17 L31 31 M31 17 L17 31" class="ember-line"/>',
  clemency:'<path d="M10 8 h28 v32 h-28 z M16 16 h16 M16 22 h16 M16 28 h10"/><circle cx="32" cy="36" r="6" class="seal"/>',
  discount:'<path d="M8 16 h32 v6 a3 3 0 0 0 0 6 v6 h-32 v-6 a3 3 0 0 0 0 -6 z M20 16 v18" stroke-dasharray="2 3"/>',
  blank:'<path d="M12 8 h20 l6 6 v26 h-26 z M32 8 v6 h6"/>',
  joint:'<circle cx="18" cy="24" r="10"/><circle cx="30" cy="24" r="10"/>'
};
function tcQuestArt(tier,cls=''){
  const a=TC_QUEST_ARCANA[tier]||TC_QUEST_ARCANA.errand;
  return `<svg class="tc-tarot-art ${cls}" viewBox="0 0 120 92" aria-hidden="true">${a.art}</svg>`;
}
function tcQuestTierBadge(tier){
  const t=TC_QUEST_TIERS[tier]||TC_QUEST_TIERS.errand;
  return `<span class="tc-quest-tier ${tier}"><i>${t.glyph}</i>${t.label} · ${h(t.pay)}</span>`;
}
function tcQuestBody(quest,fold=false){
  const list=quest.steps?.length?`<ul class="tc-quest-steps">${quest.steps.map(s=>`<li>${h(s)}</li>`).join('')}</ul>`:'';
  // On a dealt card a long list folds away so the cards stay a card's shape.
  const steps=list&&fold?`<details class="tc-tarot-steps"><summary>What it takes · ${quest.steps.length}</summary>${list}</details>`:list;
  const fail=quest.failIf?`<p class="tc-quest-fail"><b>Fails if</b> ${h(quest.failIf)}</p>`:'';
  const unsure=quest.unconfirmed?`<p class="tc-quest-unsure"><b>Unconfirmed</b> ${h(quest.unconfirmed)}</p>`:'';
  return `<p class="tc-quest-task">${h(quest.task)}</p>${steps}${fail}${unsure}`;
}
// One face-up card: numerals, tier, the arcana's drawing, its name, the quest.
function tcQuestCardFace(quest,fold=false){
  const t=TC_QUEST_TIERS[quest.tier]||TC_QUEST_TIERS.errand,a=TC_QUEST_ARCANA[quest.tier]||TC_QUEST_ARCANA.errand;
  return `<div class="tc-tarot-top"><span>${a.num}</span><em class="${h(quest.tier)}">${t.label} · ${h(quest.tier==='ordeal'?'Pick a reward':t.pay)}</em><span>${a.num}</span></div>
    ${tcQuestArt(quest.tier)}
    <div class="tc-tarot-name">${a.name}</div>
    <h4>${h(quest.title)}</h4>
    <div class="tc-tarot-rule" aria-hidden="true"></div>
    <div class="tc-tarot-body">${tcQuestBody(quest,fold)}</div>`;
}
// The small card used for partner tags, side cards and the Ledger.
function tcQuestMiniCard(tier,cls=''){
  const a=TC_QUEST_ARCANA[tier]||TC_QUEST_ARCANA.errand;
  return `<span class="tc-tarot-mini ${h(tier)} ${cls}" aria-hidden="true"><b>${a.num}</b>${tcQuestArt(tier)}<i>${(TC_QUEST_TIERS[tier]||TC_QUEST_TIERS.errand).label}</i></span>`;
}
let tcQuestDropArmed=null,tcQuestDoneArmed=null,tcQuestFocus=null,tcQuestBoon=null;
function tcQuestTagMarkup(state,slot){
  const held=tcQuestData(state).active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
  if(!quest)return '';
  const a=TC_QUEST_ARCANA[quest.tier]||TC_QUEST_ARCANA.errand,t=TC_QUEST_TIERS[quest.tier];
  return `<article class="tc-tarot-tag ${h(quest.tier)}">${tcQuestMiniCard(quest.tier)}<div><small>${h(playerLabel(slot,state))} holds · ${a.name}</small><strong>${h(quest.title)}</strong><em>${held.claim?'Fulfilled · choosing a reward':`${t.label} · ${h(t.pay)}`}</em></div></article>`;
}
function tcQuestBoonsMarkup(state,slot,held,quest){
  const sel=tcQuestBoon?.id===held.id?tcQuestBoon.i:null;
  const cands=held.claim.candidates,chosen=sel!=null?cands[sel]?.reward:null;
  const nums=['I','II','III'];
  return `<section class="tc-tarot-boons">
    <div class="tc-tarot-fulfilled"><span class="tc-tarot-fcard">${tcQuestMiniCard(quest.tier)}<span class="tc-tarot-stamp">Fulfilled</span></span><div><small>${TC_QUEST_ARCANA[quest.tier].name}</small><strong>${h(quest.title)}</strong><em>${h(playerLabel(slot,state))} kept it.</em></div></div>
    <h3 class="tc-tarot-title">Three Boons Turned</h3>
    <p class="tc-tarot-sub">Take one. The others go back to the deck.</p>
    <div class="tc-tarot-boon-row" role="radiogroup" aria-label="Choose your reward">${cands.map((c,i)=>`<button type="button" role="radio" aria-checked="${sel===i}" class="tc-tarot-boon${sel===i?' chosen':''}" data-quest-boon="${i}"><span class="n">${nums[i]||i+1}</span><svg viewBox="0 0 48 48" aria-hidden="true">${TC_QUEST_BOON_ART[c.reward?.kind]||TC_QUEST_BOON_ART.favor}</svg><strong>${h(c.reward?.label||'Reward')}</strong></button>`).join('')}</div>
    <p class="tc-tarot-meaning">${chosen?h(chosen.detail||chosen.label):'Tap a boon to read it.'}</p>
    <button type="button" class="tc-tarot-gold" data-quest-pick="${sel??''}"${sel==null?' disabled':''}>${chosen?`Take ${h(chosen.label)}`:'Choose a boon'}</button>
  </section>`;
}
function tcQuestHeldMarkup(state,slot,mine){
  const held=tcQuestData(state).active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
  if(!quest)return '';
  if(!mine)return tcQuestTagMarkup(state,slot);
  if(held.claim?.candidates?.length)return tcQuestBoonsMarkup(state,slot,held,quest);
  const tier=TC_QUEST_TIERS[quest.tier];
  const doneArmed=tcQuestDoneArmed===held.id,dropArmed=tcQuestDropArmed===held.id;
  const pays=quest.tier==='ordeal'?'Fulfilling turns three boons':`Fulfilling pays ${tier.favor} Favor`;
  return `<div class="tc-tarot-held">
    <span class="tc-tarot-deck" aria-hidden="true"></span>
    <article class="tc-tarot-card big ${h(quest.tier)}">${tcQuestCardFace(quest)}
      <div class="tc-tarot-foot"><small>${pays}</small><div class="tc-tarot-actions">
        <button type="button" class="tc-tarot-gold tc-quest-done${doneArmed?' armed':''}" data-quest-done>${doneArmed?'Tap again':'Fulfilled'}</button>
        <button type="button" class="tc-tarot-ghost tc-quest-drop${dropArmed?' armed':''}" data-quest-drop>${dropArmed?'Tap again':'Cast aside'}</button>
      </div></div>
    </article>
  </div>`;
}
function tcQuestOffersMarkup(state,slot){
  const offers=tcQuestOffers(state,slot);
  const all=tcQuestsForRegion(state?.region);
  const back=`<span class="tc-tarot-back" aria-hidden="true"></span>`;
  if(!all.length)return `<div class="tc-quest-none">${back}<p>No side quests are written for ${h(String(state?.region||'this region').replace(/ · DLC$/,''))} yet.</p></div>`;
  if(!offers.length)return `<div class="tc-quest-none">${back}<p>You’ve drawn every card this region holds. The Covenant is almost impressed.</p></div>`;
  let at=offers.findIndex(q=>q.id===tcQuestFocus);
  if(at<0)at=Math.floor((offers.length-1)/2);
  const focus=offers[at];
  const rerolls=Math.max(0,1-tcQuestRerollsUsed(state,slot));
  // The deal: a native sideways scroller, one card per snap. At either end a
  // swipe carries on to the Grace pages, as nested scrollers do on iPhone.
  return `<div class="tc-tarot-deal n${offers.length}" role="group" aria-label="Cards dealt" data-quest-deal>
      ${offers.map(q=>`<article class="tc-tarot-card ${h(q.tier)}" data-quest-card="${h(q.id)}">${tcQuestCardFace(q,true)}
        <div class="tc-tarot-foot"><button type="button" class="tc-tarot-gold tc-quest-take" data-quest-take="${h(q.id)}">${q.tier==='ordeal'?'Accept the Ordeal':'Take this card'}</button></div>
      </article>`).join('')}
    </div>
    ${offers.length>1?`<div class="tc-tarot-picks n${offers.length}" role="group" aria-label="Turn to a card">${offers.map(q=>`<button type="button" class="${h(q.tier)}" data-quest-focus="${h(q.id)}" aria-pressed="${q===focus}"><small>${TC_QUEST_TIERS[q.tier].label} · ${TC_QUEST_TIERS[q.tier].glyph}</small><span>${h(q.title)}</span></button>`).join('')}</div>`:''}
    ${rerolls?`<button type="button" class="tc-quest-reroll" data-quest-reroll>Reshuffle the deck <small>${rerolls} left in this region</small></button>`:`<p class="tc-quest-reroll used">The deck reshuffles after the next boss.</p>`}`;
}
function tcQuestBoardMarkup(state){
  const me=tcMyQuestSlot(state),qd=tcQuestData(state),held=qd.active[me];
  const other=tcQuestSlots(state).find(s=>s!==me);
  const region=String(state?.region||'').replace(/ · DLC$/,'');
  const claiming=held?.claim?.candidates?.length;
  const head=claiming?'':held
    ?`<h3 class="tc-tarot-title">Your Card</h3><p class="tc-tarot-sub">Drawn by ${h(playerLabel(me,state))}. Hold it until it’s fulfilled or cast aside.</p>`
    :`<h3 class="tc-tarot-title">Draw a Writ</h3><p class="tc-tarot-sub">Three are dealt. Each of you may hold one.</p>`;
  const mine=held?tcQuestHeldMarkup(state,me,true):tcQuestOffersMarkup(state,me);
  const theirs=other?(qd.active[other]?tcQuestTagMarkup(state,other):`<p class="tc-quest-partner">${h(playerLabel(other,state))} holds no card.</p>`):'';
  return `<div class="tc-quests tc-tarot">
    <header class="tc-quest-head"><div class="tc-tarot-kicker">${h(region||'This region')}</div>${head}</header>
    ${mine}
    ${theirs}
    <p class="tc-quest-foot">Errands pay 1 Favor, Labors 3, Ordeals a pick of three rewards. New cards after every boss; leaving the region ends open quests. Never kill a boss the Covenant could deal you.</p>
  </div>`;
}
function tcQuestStripMarkup(state){
  const qd=tcQuestData(state),rows=tcQuestSlots(state).map(slot=>{
    const held=qd.active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
    return quest?`<span><b>${h(playerLabel(slot,state))}</b> ${TC_QUEST_TIERS[quest.tier].glyph} ${h(quest.title)}</span>`:'';
  }).filter(Boolean);
  return rows.length?`<button type="button" class="tc-quest-strip" data-quest-open><em>Side quests</em>${rows.join('')}</button>`:'';
}
// Ledger: every card drawn this run, newest region first.
function tcQuestLedgerMarkup(state){
  const log=tcQuestData(state).log.filter(e=>e&&['done','dropped','left'].includes(e.outcome));
  if(!log.length)return '';
  const kept=log.filter(e=>e.outcome==='done').length,dropped=log.filter(e=>e.outcome==='dropped').length,left=log.filter(e=>e.outcome==='left').length;
  const favor=log.filter(e=>e.outcome==='done').reduce((n,e)=>n+(Number(String(e.reward||'').match(/^\+(\d+) (?:Smithing )?Favor/)?.[1])||0),0);
  const regions=[];
  for(const e of [...log].reverse()){const r=String(e.region||'');if(!regions.includes(r))regions.push(r);}
  const word={done:'kept',dropped:'cast aside',left:'burnt on leaving'},pose={done:'',dropped:'reversed',left:'burnt'};
  const groups=regions.map(r=>`<section class="tc-tarot-region"><h5>${h(r.replace(/ · DLC$/,'')||'Unknown region')}</h5><ol>${[...log].reverse().filter(e=>String(e.region||'')===r).map(e=>`<li class="${h(e.outcome)}">${tcQuestMiniCard(e.tier,pose[e.outcome])}<span><strong>${h(e.title)}</strong><small>${h(e.player)} · ${word[e.outcome]}</small>${e.outcome==='done'&&e.reward?`<em>${h(e.reward)}</em>`:''}</span></li>`).join('')}</ol></section>`).join('');
  return `<details class="tc-quest-log tc-tarot-log"><summary class="tc-chapter-head"><strong>Side quests</strong><span>The reading so far · ${log.length}</span></summary>
    <dl class="tc-tarot-tally"><div><dt>Kept</dt><dd>${kept}</dd></div><div><dt>Reversed</dt><dd>${dropped}</dd></div><div><dt>Burnt</dt><dd>${left}</dd></div><div><dt>Favor</dt><dd>+${favor}</dd></div></dl>
    ${groups}
    <p class="tc-tarot-legend">Upright kept · reversed cast aside · burnt left behind when you traveled</p>
  </details>`;
}

/* Screens */
const tcRenderSanctuaryBeforeQuests=renderSanctuary;
renderSanctuary=function(){
  tcRenderSanctuaryBeforeQuests();
  const panel=app.querySelector('.tc-sanctuary-panel[data-panel="quests"]');
  if(panel&&run?.state){const box=document.createElement('div');box.innerHTML=tcQuestBoardMarkup(run.state);panel.append(...box.childNodes);tcQuestWatchDeal(panel);}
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
// Two-tap buttons: the first tap arms it for four seconds.
function tcQuestArm(btn,label,still,reset){
  // Disarm the sibling button if it was armed.
  btn.closest('.tc-tarot-actions')?.querySelectorAll('.armed').forEach(b=>{if(b!==btn){b.classList.remove('armed');b.textContent=b.matches('[data-quest-done]')?'Fulfilled':'Cast aside';}});
  btn.classList.add('armed');btn.textContent='Tap again';
  setTimeout(()=>{if(still()){reset();btn.classList.remove('armed');btn.textContent=label;}},4000);
}
// Redraw just the Quests panel (keeps its scroll position and the page track).
function tcQuestRepaint(mode=''){
  const box=app.querySelector('.tc-sanctuary-panel[data-panel="quests"] .tc-quests');
  if(!box||!run?.state)return renderRun();
  const wrap=document.createElement('div');wrap.innerHTML=tcQuestBoardMarkup(run.state);
  const next=wrap.firstElementChild;if(mode)next.classList.add('tc-tarot-'+mode);
  box.replaceWith(next);
  tcQuestWatchDeal(next);
}
// The deal scroller: start on the focused card, keep the focus and the name
// buttons in step with whichever card is centred.
function tcQuestShowCard(root,id,smooth){
  const deal=root?.querySelector('[data-quest-deal]'),card=deal&&[...deal.children].find(c=>c.dataset.questCard===id);
  if(!card)return;
  const left=card.offsetLeft-(deal.clientWidth-card.offsetWidth)/2;
  const still=document.documentElement.classList.contains('tc-pref-still')||matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(smooth&&!still)deal.scrollTo({left,behavior:'smooth'});else deal.scrollLeft=left;
  tcQuestMarkFocus(root,id);
}
function tcQuestMarkFocus(root,id){
  root?.querySelectorAll('.tc-tarot-picks [data-quest-focus]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.questFocus===id)));
  root?.querySelectorAll('[data-quest-card]').forEach(c=>c.classList.toggle('centred',c.dataset.questCard===id));
}
function tcQuestWatchDeal(root){
  const deal=root?.querySelector('[data-quest-deal]');
  if(!deal)return;
  const cards=[...deal.children];
  const at=cards.find(c=>c.dataset.questCard===tcQuestFocus)||cards[Math.floor((cards.length-1)/2)];
  if(at)tcQuestShowCard(root,at.dataset.questCard,false);
  let raf=0;
  deal.addEventListener('scroll',()=>{
    if(raf)return;
    raf=requestAnimationFrame(()=>{
      raf=0;
      const mid=deal.scrollLeft+deal.clientWidth/2;
      let best=null,dist=Infinity;
      for(const c of cards){const d=Math.abs(c.offsetLeft+c.offsetWidth/2-mid);if(d<dist){dist=d;best=c;}}
      if(best&&best.dataset.questCard!==tcQuestFocus){tcQuestFocus=best.dataset.questCard;tcQuestMarkFocus(root,tcQuestFocus);}
    });
  },{passive:true});
}
async function tcQuestCommit(build,toast){
  if(pending||!run?.state)return;
  const staged=build(run.state);
  if(!staged){setToast('That side quest changed on the other phone. Have another look.');return renderRun();}
  await commit(staged,{retryBuilder:build,successToast:toast});
}
app.addEventListener('click',event=>{
  const t=event.target.closest?.('[data-quest-take],[data-quest-done],[data-quest-drop],[data-quest-reroll],[data-quest-pick],[data-quest-open],[data-quest-focus],[data-quest-boon]');
  if(!t||!app.contains(t))return;
  const slot=tcMyQuestSlot(),actor=playerName();
  if(t.matches('[data-quest-open]')){uiScreen='sanctuary';tcSanctuaryPanelIndex=3;return renderRun();}
  if(t.matches('[data-quest-focus]')){tcQuestFocus=t.dataset.questFocus;return tcQuestShowCard(t.closest('.tc-quests'),tcQuestFocus,true);}
  if(t.matches('[data-quest-boon]')){const held=tcQuestData(run.state).active[slot];if(!held)return renderRun();tcQuestBoon={id:held.id,i:Number(t.dataset.questBoon)};return tcQuestRepaint();}
  if(t.matches('[data-quest-take]')){const id=t.dataset.questTake;return tcQuestCommit(s=>tcBuildTakeQuest(s,slot,id,actor),`Quest taken: ${TC_QUEST_BY_ID.get(id)?.title||''}`);}
  if(t.matches('[data-quest-reroll]'))return tcQuestCommit(s=>tcBuildRerollQuests(s,slot,actor),'New side quests offered.');
  if(t.matches('[data-quest-drop]')){
    const held=tcQuestData(run.state).active[slot];
    if(tcQuestDropArmed!==held?.id){tcQuestDropArmed=held?.id||null;tcQuestDoneArmed=null;tcQuestArm(t,'Cast aside',()=>tcQuestDropArmed===held?.id,()=>{tcQuestDropArmed=null;});return;}
    tcQuestDropArmed=null;return tcQuestCommit(s=>tcBuildDropQuest(s,slot,actor),'Quest dropped.');
  }
  if(t.matches('[data-quest-done]')){
    const held=tcQuestData(run.state).active[slot],quest=held&&TC_QUEST_BY_ID.get(held.id);
    if(!quest)return renderRun();
    if(tcQuestDoneArmed!==held.id){tcQuestDoneArmed=held.id;tcQuestDropArmed=null;tcQuestArm(t,'Fulfilled',()=>tcQuestDoneArmed===held.id,()=>{tcQuestDoneArmed=null;});return;}
    tcQuestDoneArmed=null;
    if(quest.tier!=='ordeal')return tcQuestCommit(s=>tcBuildFinishQuest(s,slot,actor),`${quest.title} done · +${TC_QUEST_TIERS[quest.tier].favor} Favor`);
    const candidates=tcOrdealCandidates(run.state);
    return tcQuestCommit(s=>tcBuildClaimOrdeal(s,slot,actor,candidates),'Ordeal done. Choose your reward.');
  }
  if(t.matches('[data-quest-pick]')){if(t.disabled||t.dataset.questPick==='')return;const i=Number(t.dataset.questPick);tcQuestBoon=null;return tcQuestCommit(s=>tcBuildPickOrdeal(s,slot,actor,i),'Reward taken.');}
});
/* --- End side quests --- */
