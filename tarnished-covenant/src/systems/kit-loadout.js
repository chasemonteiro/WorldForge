/* --- Kit roll, version 2: a loadout each fight ---
   The Kit roll twist (state.rules.kitRoll) no longer deals talismans. Each fight
   deals each player, from the current region only (TC_KIT_POOL, built by
   tools/make-kit.py into data/kit.json):
   - Left hand: a coin flip between a shield and a spell. A spell comes with the
     staff or seal to cast it, in the left hand; if the Covenant weapon is itself
     a staff or seal that casts it, the left hand gets a shield as well.
   - An Ash of War that fits the Covenant weapon (none on weapons whose skill is fixed).
   - A Spirit Ash, solo runs only.
   Everything must fit the player's Build-tab stats with 5 points to spare;
   character runs also follow the character's spell and shield lines. Each
   player gets everything in the region's pool once before any repeats (fewest
   deals first). "Don't have it" re-deals one piece for free.
   current.kit = {v:2, region, swaps, chase:{left,spell,ash,spirit}, morgan:{…}}
     left  = {kind:'shield', name, size} | {kind:'catalyst', name, school} (name '' = any you own)
     spell = {name, school, withWeapon?}, ash = {name} | {none:'somber'|'class'}, spirit = {name}
   Old talisman kits (arrays) still display as before. */
const TC_KIT_STRETCH=5;
function tcKitPool(){return typeof TC_KIT_POOL==='object'&&TC_KIT_POOL?TC_KIT_POOL:{shields:[],spells:[],ashes:[],spirits:[]};}
function tcKitIsV2(kit){return Boolean(kit&&kit.v===2);}
function tcKitHere(state,item){
  const region=state?.region;if(!region||!item?.regions?.includes(region))return false;
  const gates=item.gates?.[region]||[];
  return gates.every(g=>tcRecordedBossDefeated(state,{name:g.name,region:g.region}));
}
function tcKitStats(state,slot){
  const b=state?.builds?.[slot];if(!b)return null;
  // A Build tab never filled in (no class, level 1) tells us nothing: no stat filter.
  if(!b.startingClass&&Number(b.level||1)<=1)return null;
  const out={};let any=false;
  for(const k of ['str','dex','int','fai','arc']){const v=b[k];if(v!==''&&v!=null&&Number.isFinite(Number(v))){out[k]=Number(v);any=true;}}
  return any?out:null;
}
function tcKitFits(req,stats){
  if(!stats||!req)return true;
  return Object.entries(req).every(([k,v])=>!v||Number(stats[k]||0)+TC_KIT_STRETCH>=Number(v));
}
// What a character allows, read from its spell and armor lines.
function tcKitSpellRule(state,slot){
  const ch=typeof tcCharacterFor==='function'?tcCharacterFor(state,slot):null;
  if(!ch)return {};
  const t=String(ch.spells||'').toLowerCase();
  if(/^no spells/.test(t))return {none:true};
  const rule={};
  if(/sorceries only|sorceries welcome/.test(t))rule.school='sorcery';
  else if(/incantation/.test(t)&&!/sorcer/.test(t))rule.school='incantation';
  if(/no sorceries/.test(t))rule.school='incantation';
  const tags=[];
  if(/fire/.test(t))tags.push('fire');
  if(/bloodflame/.test(t))tags.push('blood');
  if(/beast/.test(t))tags.push('beast');
  if(/dragon/.test(t))tags.push('dragon');
  if(/godskin|black flame/.test(t))tags.push('godskin');
  if(/golden order|erdtree/.test(t))tags.push('golden');
  if(/healing/.test(t))tags.push('heal');
  if(/\brot\b/.test(t))tags.push('rot');
  if(/miquella/.test(t))tags.push('miquella');
  if(/^light /.test(t))tags.push('light');
  if(tags.length)rule.tags=tags;
  if(/simple/.test(t))rule.maxFai=15;
  return rule;
}
function tcKitShieldRule(state,slot){
  const ch=typeof tcCharacterFor==='function'?tcCharacterFor(state,slot):null;
  const t=String(ch?.armor||'').toLowerCase();
  if(/no shield/.test(t))return {none:true};
  if(/greatshield/.test(t))return {size:'great'};
  if(/medium shield/.test(t))return {size:'medium'};
  if(/small shield/.test(t))return {size:'small'};
  return {};
}
function tcKitSpellAllowed(spell,rule){
  if(rule.none)return false;
  if(rule.school&&spell.school!==rule.school)return false;
  if(rule.tags&&!rule.tags.some(tag=>spell.tags?.includes(tag)))return false;
  if(rule.maxFai&&Number(spell.req?.fai||0)>rule.maxFai)return false;
  return true;
}
// How often each name was dealt to this player (all pieces, all fights).
function tcKitCounts(state,slot){
  const counts=new Map(),add=name=>{if(name)counts.set(name,(counts.get(name)||0)+1);};
  for(const entry of (state?.history||[])){
    const k=entry?.kit?.[slot];if(!k||Array.isArray(k))continue;
    add(k.left?.name);add(k.spell?.name);add(k.ash?.name);add(k.spirit?.name);
  }
  return counts;
}
function tcKitPick(list,counts,avoid){
  const usable=list.filter(x=>!avoid.has(x.name));
  if(!usable.length)return null;
  return usable.map(x=>({x,c:counts.get(x.name)||0,r:Math.random()})).sort((a,b)=>a.c-b.c||a.r-b.r)[0].x;
}
// Ash of War weapon classes: '*melee', '*swords', named classes, '-X' exclusions.
const TC_KIT_NONMELEE=new Set(['Light Bow','Bow','Greatbow','Crossbow','Ballista','Glintstone Staff','Sacred Seal','Small Shield','Medium Shield','Greatshield','Thrusting Shield','Torch','Perfume Bottle','Throwing Blade']);
const TC_KIT_SWORDS=new Set(['Dagger','Straight Sword','Greatsword','Curved Sword','Curved Greatsword','Katana','Twinblade','Thrusting Sword','Heavy Thrusting Sword','Light Greatsword','Great Katana','Backhand Blade']);
function tcKitAshFits(ash,cls){
  if(!cls)return false;
  const on=ash?.on||[];
  if(on.includes('-'+cls))return false;
  if(on.includes(cls))return true;
  if(on.includes('*melee')&&!TC_KIT_NONMELEE.has(cls))return true;
  if(on.includes('*swords')&&TC_KIT_SWORDS.has(cls))return true;
  return false;
}
// Weapons that take no Ash of War (the game's own list: somber and fixed-skill weapons).
let tcKitNoAshSet=null;
function tcKitNoAsh(name){
  if(!tcKitNoAshSet)tcKitNoAshSet=new Set((tcKitPool().noAsh||[]).map(tcWeaponKey));
  const key=tcWeaponKey(name);
  return tcKitNoAshSet.has(key)||TC_SOMBER_WEAPONS.has(key);
}
function tcKitWeaponCasts(weapon,school){
  const cls=tcWeaponClass(weapon?.name||'');
  return (school==='sorcery'&&cls==='Glintstone Staff')||(school==='incantation'&&cls==='Sacred Seal');
}
function tcKitDealAsh(state,slot,weapon,counts,avoid){
  if(!weapon?.name)return null;
  if(tcKitNoAsh(weapon.name))return {none:'somber'};
  const cls=tcWeaponClass(weapon.name);
  const list=tcKitPool().ashes.filter(a=>tcKitHere(state,a)&&tcKitAshFits(a,cls));
  const pick=tcKitPick(list,counts,avoid);
  return pick?{name:pick.name}:{none:'class'};
}
function tcKitDealShield(state,slot,counts,avoid){
  const rule=tcKitShieldRule(state,slot);if(rule.none)return null;
  const stats=tcKitStats(state,slot);
  const list=tcKitPool().shields.filter(s=>tcKitHere(state,s)&&tcKitFits(s.req,stats)&&(!rule.size||s.size===rule.size));
  const pick=tcKitPick(list,counts,avoid);
  return pick?{kind:'shield',name:pick.name,size:pick.size}:null;
}
function tcKitSpellChoices(state,slot){
  const rule=tcKitSpellRule(state,slot);if(rule.none)return [];
  const stats=tcKitStats(state,slot);
  return tcKitPool().spells.filter(s=>tcKitHere(state,s)&&tcKitFits(s.req,stats)&&tcKitSpellAllowed(s,rule));
}
function tcKitDealCatalyst(state,slot,school,counts,avoid,target){
  const stats=tcKitStats(state,slot),want=school==='sorcery'?'Glintstone Staff':'Sacred Seal';
  const list=(typeof tcLegalRegionWeapons==='function'?tcLegalRegionWeapons(state,state.region,target||state?.current?.target||{name:''}):(regions?.[state.region]?.weapons||[]))
    .filter(w=>tcWeaponClass(w.name)===want&&tcKitFits(TC_WEAPON_REQS?.[tcWeaponKey(w.name)],stats));
  const pick=tcKitPick(list.map(w=>({name:w.name})),counts,avoid);
  return {kind:'catalyst',name:pick?.name||'',school};
}
function tcKitDealSpirit(state,slot,counts,avoid){
  if(!(typeof tcIsSolo==='function'&&tcIsSolo(state)))return null;
  const pick=tcKitPick(tcKitPool().spirits.filter(s=>tcKitHere(state,s)),counts,avoid);
  return pick?{name:pick.name}:null;
}
// One player's loadout. A coin flip picks spell or shield for the left hand.
function tcKitDealFor(state,slot,weapon,target){
  const counts=tcKitCounts(state,slot),avoid=new Set();
  const out={left:null,spell:null,ash:null,spirit:null};
  const spells=tcKitSpellChoices(state,slot);
  const shield=()=>tcKitDealShield(state,slot,counts,avoid);
  const canShield=!tcKitShieldRule(state,slot).none;
  if(spells.length&&(!canShield||Math.random()<0.5)){
    const sp=tcKitPick(spells,counts,avoid);
    if(sp){
      out.spell={name:sp.name,school:sp.school};
      if(tcKitWeaponCasts(weapon,sp.school)){out.spell.withWeapon=true;out.left=shield();}
      else out.left=tcKitDealCatalyst(state,slot,sp.school,counts,avoid,target);
    }
  }
  if(!out.left&&!out.spell)out.left=shield();
  out.ash=tcKitDealAsh(state,slot,weapon,counts,avoid);
  out.spirit=tcKitDealSpirit(state,slot,counts,avoid);
  return out;
}
function tcKitDeal(state,encounter){
  if(!encounter)return null;
  const kit={v:2,region:state?.region||'',swaps:0};
  for(const slot of ['chase','morgan'])kit[slot]=tcKitDealFor(state,slot,encounter[slot],encounter.target);
  return kit;
}
// Keep the Ash on each player's current weapon (Appeals, strikes, stints, drafts).
function tcKitFixAshes(state,encounter){
  const kit=encounter?.kit;if(!tcKitIsV2(kit))return;
  for(const slot of ['chase','morgan']){
    const k=kit[slot],weapon=encounter[slot];if(!k||!weapon?.name)continue;
    const somber=tcKitNoAsh(weapon.name);
    const ash=tcKitPool().ashes.find(a=>a.name===k.ash?.name);
    const ok=somber?k.ash?.none==='somber':(ash&&tcKitAshFits(ash,tcWeaponClass(weapon.name)));
    if(!ok)k.ash=tcKitDealAsh(state,slot,weapon,tcKitCounts(state,slot),new Set());
    if(k.spell){
      const casts=tcKitWeaponCasts(weapon,k.spell.school);
      if(casts&&!k.spell.withWeapon){k.spell.withWeapon=true;}
      else if(!casts&&k.spell.withWeapon){delete k.spell.withWeapon;k.left=tcKitDealCatalyst(state,slot,k.spell.school,tcKitCounts(state,slot),new Set(),encounter.target);}
    }
  }
}

// Dealing hooks: the rules layer deals a v2 kit instead of talismans.
tcApplyRulesToEncounter=function(encounter,state){
  if(!encounter)return encounter;const r=tcRules(state);
  if(r.kitRoll&&!encounter.kit){const kit=tcKitDeal(state,encounter);if(kit)encounter.kit=kit;}
  if(r.strikes&&!encounter.strikes)encounter.strikes={chase:0,morgan:0,forced:[]};
  return encounter;
};
const tcInitialRunStateBeforeKit=initialRunState;
initialRunState=function(options={}){
  const state=tcInitialRunStateBeforeKit(options);
  // Themes may re-deal weapons and set builds after the first kit; deal it again on the final state.
  if(state?.current&&tcRules(state).kitRoll){state.current.kit=tcKitDeal(state,state.current);}
  return state;
};
const tcNewEncounterBeforeKit=newEncounter;
newEncounter=function(state){
  const enc=tcNewEncounterBeforeKit(state);
  if(enc&&tcKitIsV2(enc.kit))tcKitFixAshes(state,enc);
  return enc;
};
const tcChangeWeaponsBeforeKit=changeWeapons;
changeWeapons=function(state,actor,which,useWaiver=false){
  const next=tcChangeWeaponsBeforeKit(state,actor,which,useWaiver);
  if(next?.current&&tcKitIsV2(next.current.kit))tcKitFixAshes(next,next.current);
  return next;
};

// "Don't have it": re-deal one piece.
function tcBuildKitPieceSwap(latest,encounterId,slot,piece,actor){
  const c=latest?.current;if(!c||c.id!==encounterId||!tcKitIsV2(c.kit))return null;
  const next=structuredClone(latest),enc=next.current,kit=enc.kit,k=kit[slot];if(!k)return null;
  const counts=tcKitCounts(next,slot);
  kit.seen=kit.seen||{};const seen=new Set(kit.seen[slot]||[]);
  [k.left?.name,k.spell?.name,k.ash?.name,k.spirit?.name].forEach(n=>n&&seen.add(n));
  const before=piece==='left'?k.left?.name:k[piece]?.name;let fresh=null;
  if(piece==='left'&&k.left?.kind==='shield'){fresh=tcKitDealShield(next,slot,counts,seen);if(fresh)k.left=fresh;}
  else if(piece==='left'&&k.left?.kind==='catalyst'){fresh=tcKitDealCatalyst(next,slot,k.left.school,counts,seen,enc.target);if(fresh?.name)k.left=fresh;else fresh=null;}
  else if(piece==='spell'){
    const sp=tcKitPick(tcKitSpellChoices(next,slot),counts,seen);
    if(sp){fresh=sp;const school=k.spell?.school;k.spell={name:sp.name,school:sp.school};
      if(tcKitWeaponCasts(enc[slot],sp.school))k.spell.withWeapon=true;
      else if(sp.school!==school||k.left?.kind!=='catalyst')k.left=tcKitDealCatalyst(next,slot,sp.school,counts,seen,enc.target);}
  }
  else if(piece==='ash'){const a=tcKitDealAsh(next,slot,enc[slot],counts,seen);if(a?.name){k.ash=a;fresh=a;}}
  else if(piece==='spirit'){const s=tcKitDealSpirit(next,slot,counts,seen);if(s){k.spirit=s;fresh=s;}}
  if(before)seen.add(before);kit.seen[slot]=[...seen];
  if(!fresh){next.lastAction=`${actor} didn’t have ${before||'it'}, and this region has nothing else to deal for it.`;if(piece==='ash')k.ash={none:'class'};else if(piece==='spirit')k.spirit=null;else if(piece==='spell'){k.spell=null;if(k.left?.kind==='catalyst')k.left=tcKitDealShield(next,slot,counts,seen);}else k.left=null;}
  else next.lastAction=`${actor} didn’t have ${before||'it'}; the kit dealt ${fresh.name} instead.`;
  kit.swaps=Number(kit.swaps||0)+1;next.updatedAt=new Date().toISOString();
  return next;
}

// Weapons tab markup.
function tcKitRow(label,name,slot,piece,note=''){
  const disc=typeof tcBuildSigil==='function'?tcBuildSigil(piece==='ash'?'weapon':'talisman'):'';
  return `<div class="tc-kit-item tc-kit2-item"><span class="tc-kit-disc">${disc}</span><span class="tc-kit2-text"><small>${h(label)}</small><strong>${h(name)}</strong>${note?`<em>${h(note)}</em>`:''}</span>${piece?`<button type="button" class="tc-kit-swap" data-kit2-swap="${slot}" data-kit2-piece="${piece}">Don’t have it</button>`:''}</div>`;
}
function tcKitV2Markup(state,slot){
  const k=state?.current?.kit?.[slot];if(!k)return '';
  const rows=[];
  if(k.left?.kind==='shield')rows.push(tcKitRow('Left hand',k.left.name,slot,'left',`${k.left.size==='great'?'Greatshield':k.left.size==='small'?'Small shield':'Medium shield'}`));
  else if(k.left?.kind==='catalyst')rows.push(k.left.name?tcKitRow('Left hand',k.left.name,slot,'left',k.left.school==='sorcery'?'Staff':'Seal'):tcKitRow('Left hand',k.left.school==='sorcery'?'Any staff you have':'Any seal you have',slot,'','None found here that fits you'));
  else if(!k.spell)rows.push(tcKitRow('Left hand','Empty',slot,'','Nothing here fits'));
  if(k.spell)rows.push(tcKitRow(k.spell.school==='sorcery'?'Sorcery':'Incantation',k.spell.name,slot,'spell',k.spell.withWeapon?'Cast with your Covenant weapon':''));
  if(k.ash?.name)rows.push(tcKitRow('Ash of War',k.ash.name.replace(/^Ash of War: /,''),slot,'ash','On your Covenant weapon'));
  else if(k.ash?.none)rows.push(tcKitRow('Ash of War',k.ash.none==='somber'?'None':'None here',slot,'',k.ash.none==='somber'?'This weapon’s skill can’t be changed':'Nothing here fits this weapon'));
  if(k.spirit?.name)rows.push(tcKitRow('Spirit Ash',k.spirit.name,slot,'spirit'));
  const hint=tcKitStats(state,slot)?'':'<p class="tc-kit2-hint">Fill in your Build tab stats and later kits will fit you.</p>';
  return `<div class="tc-kit tc-kit2"><span class="tc-kit-label">Kit</span>${rows.join('')}${hint}</div>`;
}
const tcKitMarkupBeforeV2=tcKitMarkup;
tcKitMarkup=function(state,slot){
  const c=state?.current;
  if(!tcKitIsV2(c?.kit)||!tcRules(state).kitRoll)return tcKitMarkupBeforeV2(state,slot);
  // Reuse the strikes part from the old markup by hiding the kit from it.
  const rest=tcKitMarkupBeforeV2({...state,current:{...c,kit:null}},slot);
  return tcKitV2Markup(state,slot)+rest;
};
document.addEventListener('click',event=>{
  const btn=event.target.closest('[data-kit2-swap]');if(!btn)return;
  event.preventDefault();const c=run?.state?.current;if(!c)return;
  const slot=btn.dataset.kit2Swap,piece=btn.dataset.kit2Piece,encounterId=c.id,actor=playerName();
  btn.disabled=true;
  const staged=tcBuildKitPieceSwap(run.state,encounterId,slot,piece,actor);if(!staged){btn.disabled=false;return;}
  void commit(staged,{retryBuilder:latest=>tcBuildKitPieceSwap(latest,encounterId,slot,piece,actor),quiet:true});
});
// The record line in the Dossier.
function tcKitRecordText(kit,names){
  if(!kit)return '';
  if(!tcKitIsV2(kit))return `Talismans worn: ${names[0]} — ${(kit.chase||[]).join(', ')||'none'}; ${names[1]} — ${(kit.morgan||[]).join(', ')||'none'}.`;
  const one=k=>[k?.left?.name,k?.spell?.name,k?.ash?.name?.replace(/^Ash of War: /,''),k?.spirit?.name].filter(Boolean).join(', ')||'nothing';
  return `Kit: ${names[0]} — ${one(kit.chase)}${kit.morgan&&names[1]?`; ${names[1]} — ${one(kit.morgan)}`:''}.`;
}
/* --- End Kit roll, version 2 --- */
