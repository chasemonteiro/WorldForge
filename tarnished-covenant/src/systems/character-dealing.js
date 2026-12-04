/* --- Character runs, stage 2: dealing across regions, and fetching trips ---
   Only Covenants begun with "Deal us characters" (rules.theme.kind
   'character'). Everything else is dealt exactly as before.
   - Reach: a weapon can come from any region you could have reached by now
     (tcRegionReachable, agreed with the players 2026-12-04), plus every region
     already played. Bosses stay in the current region.
   - Gates stay: a weapon behind a boss waits until that boss is on record
     (tcLegalRegionWeapons, which also keeps a boss's own weapon out of its fight).
   - Shuffle bag: each player gets every weapon their character admits once
     before any repeats (fewest deals first, ties shuffled). No "avoid recent"
     scoring: repeats are welcome.
   - A dealt build carries pickup (its region). If that's another region and
     the player has never held it, it also carries fetch={from,fails,done}: a
     fetching trip. The trip card sits on the Weapons tab.
   - state.tripTally={chase:{fetched,failed,firstTry},morgan:{…}} counts every
     trip for the Dossier (region travel carries unknown fields over). */
const TC_GREAT_RUNE_BOSSES=['Godrick the Grafted','Rennala, Queen of the Full Moon','Starscourge Radahn','Rykard, Lord of Blasphemy'];
const TC_TRIP_LINE='Go alone from a Grace here. Touch no Grace there, decline Stakes of Marika, walk back and rest here.';
const TC_TRIP_RULES='When your weapon lies in another region, you fetch it alone. Start from a Site of Grace in this region. Don’t touch or rest at any Grace in the other one, decline Stakes of Marika, and walk back (no warping). It counts once you rest at a Grace back here. Torrent and Spirit Ashes as normal; no bosses, Smithing Stones or Golden Seeds while you’re out. Dying sends you home and the trip starts over. Fetched on the first try: +1 Favor. Three failed trips: the weapon can be Appealed with no penalty.';
const TC_REACH_RULES='Weapons come from any region you could reach by now, not only this one. Bosses stay in this region.';
const TC_STONES_RULE='Smithing Stones and Golden Seeds only from regions you’ve played this Covenant.';

function tcIsCharacterRun(state){return typeof tcTheme==='function'&&tcTheme(state)?.kind==='character';}
function tcDealSlots(){return ['chase','morgan'];}
function tcBossOnRecord(state,name){return tcRecordedBossDefeated(state,{name});}
function tcPlayedRegions(state){
  const out=new Set([state?.region,...(state?.clearedRegions||[])].filter(Boolean));
  for(const entry of (state?.history||[]))if(entry?.region)out.add(entry.region);
  return out;
}
// The reach table: when a region's weapons can first be dealt (game access,
// not the Covenant's own region unlocks).
function tcRegionReachable(state,regionName){
  if(!regions?.[regionName])return false;
  if(String(regionName).includes('· DLC')&&!state?.includeDlc)return false;
  if(tcPlayedRegions(state).has(regionName))return true;
  const beaten=name=>tcBossOnRecord(state,name);
  switch(regionName){
    case 'Limgrave + Stormveil':
    case 'Weeping Peninsula':
    case 'Caelid':
      return true;
    case 'Liurnia of the Lakes':
      return beaten('Godrick the Grafted');
    case 'Siofra River + Nokron':
    case 'Deeproot Depths':
      return beaten('Starscourge Radahn');
    case 'Lake of Rot + Grand Cloister':
      return beaten('Rennala, Queen of the Full Moon')&&beaten('Regal Ancestor Spirit');
    case 'Altus Plateau + Leyndell':
    case 'Mt. Gelmir':
      return TC_GREAT_RUNE_BOSSES.filter(beaten).length>=2;
    case 'Mountaintops of the Giants':
    case 'Mohgwyn Palace':
      return beaten('Morgott, the Omen King');
    case 'Miquella’s Haligtree':
      return beaten('Commander Niall');
    case 'Crumbling Farum Azula':
      return beaten('Fire Giant');
    case 'Gravesite Plain · DLC':
    case 'Cerulean Coast · DLC':
    case 'Dragon’s Pit + Jagged Peak · DLC':
      return beaten('Starscourge Radahn')&&beaten('Mohg, Lord of Blood');
    case 'Scadu Altus + Shadow Keep · DLC':
    case 'Abyssal Woods · DLC':
      return beaten('Rellana, Twin Moon Knight');
    case 'Ancient Ruins of Rauh · DLC':
      return beaten('Golden Hippopotamus');
    case 'Enir-Ilim · DLC':
      return beaten('Messmer the Impaler')&&beaten('Romina, Saint of the Bud');
    default:
      return false;// Leyndell, Ashen Capital and the Erdtree: only once you're there
  }
}
function tcReachableRegions(state){return Object.keys(regions||{}).filter(name=>tcRegionReachable(state,name));}

// Every weapon this player's character admits, from every reachable region.
// A weapon found in several regions is picked up in the nearest: here first,
// then a region already played, then the earliest in the region order.
function tcCharacterPool(state,slot,target){
  const ch=tcCharacterFor(state,slot);if(!ch)return [];
  const here=state?.region,played=tcPlayedRegions(state);
  const rank=name=>name===here?0:played.has(name)?1:2;
  const order=tcReachableRegions(state).map((name,i)=>({name,i})).sort((a,b)=>rank(a.name)-rank(b.name)||a.i-b.i).map(x=>x.name);
  const byKey=new Map();
  for(const regionName of order){
    for(const weapon of tcLegalRegionWeapons(state,regionName,target)){
      if(!tcCharacterAdmits(ch,weapon.name))continue;
      if(typeof tcSmithingOk==='function'&&!tcSmithingOk(state,weapon))continue;
      const key=tcWeaponNameKey(weapon.name);
      if(!byKey.has(key))byKey.set(key,{weapon,region:regionName});
    }
  }
  return [...byKey.values()];
}
// How many times each weapon was dealt to this player (a weapon kept for a
// stint counts once).
function tcDealtCounts(state,slot){
  const counts=new Map();
  for(const entry of (state?.history||[])){
    const name=entry?.[slot+'Weapon'];if(!name)continue;
    if(Number(entry?.stint?.[slot]?.n||1)>1)continue;
    const key=tcWeaponNameKey(name);counts.set(key,(counts.get(key)||0)+1);
  }
  return counts;
}
function tcOwnsWeapon(state,slot,name){
  const key=tcWeaponNameKey(name);
  return (state?.history||[]).some(entry=>entry?.[slot+'Weapon']&&tcWeaponNameKey(entry[slot+'Weapon'])===key);
}
function tcBagOrder(state,slot,pool){
  const counts=tcDealtCounts(state,slot);
  return pool.map(item=>({item,count:counts.get(tcWeaponNameKey(item.weapon.name))||0,roll:Math.random()}))
    .sort((a,b)=>a.count-b.count||a.roll-b.roll).map(x=>x.item);
}
function tcCharacterBuild(state,slot,item){
  const build=buildFromWeapon(item.weapon);
  build.pickup=item.region;
  if(item.region!==state?.region&&!tcOwnsWeapon(state,slot,item.weapon.name))build.fetch={from:item.region,fails:0,done:false};
  return build;
}
// Draw one weapon for a player, or null if the character has nothing anywhere.
function tcCharacterDraw(state,slot,target,avoid=[]){
  const pool=tcCharacterPool(state,slot,target);if(!pool.length)return null;
  const avoided=new Set(avoid.filter(Boolean).map(tcWeaponNameKey));
  const cooldown=new Set([...tcAppealCooldownWeapons(state)].map(tcWeaponNameKey));
  let list=tcBagOrder(state,slot,pool).filter(x=>!avoided.has(tcWeaponNameKey(x.weapon.name)));
  const rested=list.filter(x=>!cooldown.has(tcWeaponNameKey(x.weapon.name)));
  if(rested.length)list=rested;
  return list.length?tcCharacterBuild(state,slot,list[0]):null;
}

// Dealing a fight's weapons.
const tcChooseWeaponPairBeforeDealing=chooseWeaponPair;
chooseWeaponPair=function(state,target){
  if(!tcIsCharacterRun(state))return tcChooseWeaponPairBeforeDealing(state,target);
  const chase=tcCharacterDraw(state,'chase',target);
  const morgan=tcCharacterDraw(state,'morgan',target,[chase?.name])||tcCharacterDraw(state,'morgan',target);
  if(chase&&morgan)return {chase,morgan};
  // A character with nothing anywhere yet keeps the old stand-in draw.
  let base=null;try{base=tcChooseWeaponPairBeforeDealing(state,target);}catch(error){if(!chase&&!morgan)throw error;}
  return {chase:chase||base?.chase,morgan:morgan||base?.morgan};
};
// Appeals re-deal from the same bag (penalties are unchanged).
const tcChangeWeaponsBeforeDealing=changeWeapons;
changeWeapons=function(state,actor,which,useWaiver=false){
  const next=tcChangeWeaponsBeforeDealing(state,actor,which,useWaiver);
  if(!tcIsCharacterRun(next)||!next?.current)return next;
  const c=next.current;
  for(const slot of (which==='both'?['chase','morgan']:[which])){
    const other=slot==='chase'?'morgan':'chase';
    const avoid=[...(c.appealedWeaponNames||[]),state?.current?.[slot]?.name,c[other]?.name];
    const build=tcCharacterDraw(next,slot,c.target,avoid);
    if(build)c[slot]=build;
  }
  return next;
};
// Hostile draft offers come from the same bag.
if(typeof tcDraftOptions==='function'){
  const tcDraftOptionsBeforeDealing=tcDraftOptions;
  tcDraftOptions=function(state,target,slot,avoid){
    if(!tcIsCharacterRun(state))return tcDraftOptionsBeforeDealing(state,target,slot,avoid);
    const out=[],names=[...avoid];
    for(let i=0;i<3;i++){const b=tcCharacterDraw(state,slot,target,names);if(!b)break;out.push(b);names.push(b.name);}
    return out.length>=2?out:tcDraftOptionsBeforeDealing(state,target,slot,avoid);
  };
}
// A weapon kept for its stint never sits in both hands.
if(typeof tcStintDedupe==='function'){
  const tcStintDedupeBeforeDealing=tcStintDedupe;
  tcStintDedupe=function(state,enc,keptSlot){
    if(!tcIsCharacterRun(state))return tcStintDedupeBeforeDealing(state,enc,keptSlot);
    const fresh=keptSlot==='chase'?'morgan':'chase';
    if(enc?.[fresh]?.name!==enc?.[keptSlot]?.name)return;
    const build=tcCharacterDraw(state,fresh,enc.target,[enc[keptSlot].name]);
    if(build)enc[fresh]=build;else tcStintDedupeBeforeDealing(state,enc,keptSlot);
  };
}

// --- Fetching trips -------------------------------------------------------
function tcTripOpen(state,slot){
  const f=state?.current?.[slot]?.fetch;
  return Boolean(f&&!f.done&&f.from&&f.from!==state.region);
}
function tcTripTally(state,slot){
  const t=state?.tripTally?.[slot]||{};
  return {fetched:Number(t.fetched||0),failed:Number(t.failed||0),firstTry:Number(t.firstTry||0)};
}
function tcBuildTripResult(latest,encounterId,slot,weaponName,result,actor){
  const c=latest?.current;if(!c||c.id!==encounterId||c[slot]?.name!==weaponName||!tcTripOpen(latest,slot))return null;
  const next=smithingCopy(latest),f=next.current[slot].fetch,tally=tcTripTally(next,slot),who=playerLabel(slot,next);
  f.fails=Number(f.fails||0);
  if(result==='fail'){
    f.fails+=1;tally.failed+=1;
    next.lastAction=`${who}’s trip to ${f.from} for ${weaponName} failed${f.fails>1?` (${f.fails} so far)`:''}.${f.fails===3?' Travel expense claim denied. The weapon may now be Appealed free.':''}`;
  }else{
    f.done=true;f.firstTry=f.fails===0;tally.fetched+=1;
    if(f.firstTry){tally.firstTry+=1;next.smithing.favor=Number(next.smithing.favor||0)+1;}
    next.lastAction=`${who} fetched ${weaponName} from ${f.from}${f.firstTry?' on the first try. +1 Favor.':` after ${f.fails} failed ${f.fails===1?'trip':'trips'}.`}`;
  }
  next.tripTally={...(next.tripTally||{}),[slot]:tally};
  next.updatedAt=new Date().toISOString();
  return next;
}
// Three failed trips: Appeal that weapon with no penalty and no waiver spent.
function tcBuildTripAppeal(latest,encounterId,slot,weaponName,actor){
  const c=latest?.current;if(!c||c.id!==encounterId||c[slot]?.name!==weaponName||!tcTripOpen(latest,slot))return null;
  if(Number(c[slot].fetch.fails||0)<3)return null;
  const next=changeWeapons(latest,actor,slot,false);
  if(!next?.current)return null;
  next.current.penances=structuredClone(c.penances||[]);
  next.lastAction=`${playerLabel(slot,latest)}’s ${weaponName} was appealed after three failed trips. No penalty.`;
  return next;
}
let tcTripBusy=false;
async function tcTripAction(slot,action){
  if(tcTripBusy||(typeof pending!=='undefined'&&pending))return;
  const state=run?.state,c=state?.current;if(!c?.[slot])return;
  const actor=playerName(),encounterId=c.id,weaponName=c[slot].name;
  const build=action==='appeal'
    ?latest=>tcBuildTripAppeal(latest,encounterId,slot,weaponName,actor)
    :latest=>tcBuildTripResult(latest,encounterId,slot,weaponName,action,actor);
  const staged=build(state);if(!staged)return setToast('That trip changed on the other phone.');
  const fails=Number(c[slot].fetch?.fails||0);
  const toast=action==='appeal'?'Appeal granted. No penalty: the trips were evidence enough.'
    :action==='done'?(fails===0?'Fetched on the first try. +1 Favor.':'Fetched. The clerk files the mileage.')
    :fails+1>=3?'Travel expense claim filed. Denied. The Appeal is now free.':'Trip failed. Try again when you’re ready.';
  tcTripBusy=true;
  try{await commit(staged,{successToast:toast,retryBuilder:build});}finally{tcTripBusy=false;}
}
function tcPickupMarkup(state,slot){
  const b=state?.current?.[slot];if(!b?.name||!b.pickup)return '';
  const f=b.fetch,open=tcTripOpen(state,slot),fails=Number(f?.fails||0);
  const region=name=>h(String(name).replace(/ · DLC$/,''));
  if(!open){
    if(f?.done)return `<div class="tc-pickup done"><p>Fetched from <b>${region(f.from)}</b>${f.firstTry?' on the first try':''}.</p></div>`;
    if(tcOwnsWeapon(state,slot,b.name))return `<div class="tc-pickup"><p>Already yours, from <b>${region(b.pickup)}</b>.</p></div>`;
    return `<div class="tc-pickup"><p>Pick up in <b>${region(f?.from||b.pickup)}</b>.</p></div>`;
  }
  return `<div class="tc-pickup trip">
    <p>Pick up in <b>${region(f.from)}</b>. A fetching trip.</p>
    <p class="tc-pickup-rule">${h(TC_TRIP_LINE)}${fails?'':' First try: +1 Favor.'}</p>
    ${fails?`<p class="tc-trip-tally">${fails} failed ${fails===1?'trip':'trips'}${fails>=3?'. Travel expenses: denied.':''}</p>`:''}
    <div class="tc-trip-row"><button type="button" class="btn ghost small" data-trip-action="fail" data-trip-slot="${slot}">Trip failed</button><button type="button" class="btn gold small" data-trip-action="done" data-trip-slot="${slot}">Fetched it</button></div>
    ${fails>=3?`<button type="button" class="btn curse small tc-trip-appeal" data-trip-action="appeal" data-trip-slot="${slot}">Appeal it free</button>`:''}
  </div>`;
}
function tcDecoratePickups(){
  const state=run?.state;if(!tcIsCharacterRun(state)||!state.current)return;
  const weapons=app.querySelector('.tc-encounter-panel[data-panel="weapons"]');if(!weapons)return;
  weapons.querySelectorAll('.tc-loadout').forEach((card,i)=>{
    const slot=i===0?'chase':'morgan',html=tcPickupMarkup(state,slot);
    let box=card.querySelector('.tc-pickup-box');
    if(!html){box?.remove();return;}
    if(!box){box=document.createElement('div');box.className='tc-pickup-box';(card.querySelector('.tc-stint-line')||card.querySelector('.tc-prov-row')||card.querySelector('.tc-loadout-name'))?.after(box);}
    if(box.dataset.sig!==html){box.dataset.sig=html;box.innerHTML=html;}
  });
}
// The Build tab: a one-line stones reminder by the upgrade level.
function tcDecorateStonesNote(){
  const screen=app.querySelector('.tc-build-screen');if(!screen)return;
  const field=screen.querySelector('.tc-upgrade-field');let note=screen.querySelector('.tc-stones-note');
  if(!field||!tcIsCharacterRun(run?.state)){note?.remove();return;}
  if(!note){note=document.createElement('p');note.className='tc-stones-note';note.textContent=TC_STONES_RULE;field.after(note);}
}
if(!window.__tcDealingBound){
  window.__tcDealingBound=true;let queued=false;
  const go=()=>{queued=false;try{tcDecoratePickups();tcDecorateStonesNote();}catch(error){console.warn('Pickup decoration skipped',error);}};
  const start=()=>tcWatchBody(()=>{if(queued||!(app.querySelector('.tc-encounter-shell')||app.querySelector('.tc-build-screen')))return;queued=true;requestAnimationFrame(go);});
  if(document.body)start();else document.addEventListener('DOMContentLoaded',start);
  document.addEventListener('click',event=>{
    const btn=event.target.closest('[data-trip-action]');if(!btn)return;
    event.preventDefault();btn.disabled=true;
    void tcTripAction(btn.dataset.tripSlot,btn.dataset.tripAction).finally(()=>{if(btn.isConnected)btn.disabled=false;});
  });
}

// The character card's reveal carries the road rules too.
const tcCharacterCardMarkupBeforeDealing=tcCharacterCardMarkup;
tcCharacterCardMarkup=function(id,who){
  const html=tcCharacterCardMarkupBeforeDealing(id,who);if(!html)return html;
  const row=(label,text)=>`<div class="tc-char-rule"><b>${h(label)}</b><p>${h(text)}</p></div>`;
  return html.replace(/<\/article>\s*$/,`${row('Weapons come from',TC_REACH_RULES)}${row('Fetching trips',TC_TRIP_RULES)}${row('Stones and seeds',TC_STONES_RULE)}</article>`);
};

// Dossier: each player's trip record.
const tcCompendiumBeforeTrips=compendiumLedgerMarkup;
compendiumLedgerMarkup=function(state){
  const html=tcCompendiumBeforeTrips(state);
  if(!tcIsCharacterRun(state))return html;
  const solo=typeof tcIsSolo==='function'&&tcIsSolo(state);
  const any=tcDealSlots().some(s=>{const t=tcTripTally(state,s);return t.fetched||t.failed;});
  if(!any)return html;
  const line=slot=>{const t=tcTripTally(state,slot);return `<span><b>${t.fetched}</b>${h(solo?'fetched':`${playerLabel(slot,state)} fetched`)}${t.failed?` · ${t.failed} failed`:''}${t.firstTry?` · ${t.firstTry} first try`:''}</span>`;};
  const strip=`<div class="tc-dossier-trips"><small>Fetching trips</small>${(solo?['chase']:tcDealSlots()).map(line).join('')}</div>`;
  return html.includes('<div class="tc-dossier-chips">')?html.replace('<div class="tc-dossier-chips">',`${strip}<div class="tc-dossier-chips">`):strip+html;
};
/* --- End character runs, stage 2 --- */
