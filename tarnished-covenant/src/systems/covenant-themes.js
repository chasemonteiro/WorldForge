/* --- Themed runs: lore factions and dealt characters ---
   rules.theme = {kind:'lore', id} (shared by both players)
              or {kind:'character', chase:id, morgan:id} (dealt per player).
   Chosen only when a Covenant begins. Weapon classes come from
   src/weapon-classes.js (generated from the calculator data).
   - Lore: about half of all draws are steered toward the faction's signature
     arms when the region has any; a third of Odd Rites come from the
     faction's own Rites. Affinity and spell guidance is shown, not enforced.
   - Characters: each player's weapons are drawn from their character's weapon
     classes when the region offers them (re-sampling the normal draw, so
     gates, used weapons and region decks still apply); spell and armor rules
     are shown for the honor system.
   If a region has nothing that fits, the ordinary draw stands. */
const TC_LORE_THEMES={
  carian:{name:'Carian',line:'Moon, glintstone and the Carian royal family.',arms:/carian|moon|glintstone|crystal|azur|lusat|meteorite|astrologer|academy|rennala|ranni|loretta|dark moon/i,affinity:'Magic or Cold',spells:'Sorceries welcome; incantations frowned upon.',rites:[['Moonlit Etiquette','Before the first attack, both players crouch and bow to the boss.'],['Glintstone Doctrine','At least one sorcery must be cast during the fight. Any sorcery counts.'],['Royal Composure','No jumping attacks for the whole fight.']]},
  golden:{name:'Golden Order',line:'The Erdtree, its knights and its fundamentalists.',arms:/golden|erdtree|order|epitaph|sacred|gold|leyndell|marika|radagon|godfrey|morgott|crucible/i,affinity:'Sacred',spells:'Golden Order and Erdtree incantations; no sorceries.',rites:[['Gilded Formality','Open the fight with an incantation or a buff. Anything golden counts.'],['Measured Steps','No rolling for the first thirty seconds.'],['Fundamentalist Vow','No bleed or poison weapons or items this fight.']]},
  mohg:{name:'Mohg’s Dynasty',line:'Blood, the Formless Mother and the Bloody Fingers.',arms:/blood|mohg|reduvia|rivers|bloody|bloodhound|eleonora|helice|morgott|varr|nagakiba|curseblade/i,affinity:'Blood or Occult',spells:'Bloodflame incantations; nothing holy.',rites:[['Blood Tithe','Make the boss bleed at least once.'],['Bloody Welcome','Each player must take damage before dealing any.'],['Formal Banquet','No healing until the boss is below half health.']]},
  rot:{name:'Scarlet Rot',line:'Malenia’s bloom, the Kindred and the cleanrot knights.',arms:/rot|cleanrot|venom|poison|scarlet|malenia|miquella|scythe|thorn/i,affinity:'Poison or Occult',spells:'Rot and Miquella incantations.',rites:[['Bloom of Rot','Inflict poison or scarlet rot on the boss at least once.'],['Rotten Patience','No healing for the first sixty seconds.'],['Unbloomed','Neither player wears a helmet this fight.']]},
  fire:{name:'Fire and the Fell God',line:'The Fire Giants, the Fire Monks and Messmer’s flame.',arms:/fire|flame|magma|giant|fell|blasphemous|messmer|monk|torch|salamander|ember/i,affinity:'Fire or Flame Art',spells:'Fire incantations and fire sorceries.',rites:[['Kindled','Deal fire damage at least once: a weapon, a pot or a spell.'],['Giant’s Stance','Two-hand your weapon for the whole fight.'],['Burning Vigil','No shield blocking this fight.']]}
};
// Characters. classes = weapon classes dealt; traits (optional) also admit any
// weapon with that trait from TC_WEAPON_TRAITS (i Int, f Faith, a Arcane/blood/
// poison/rot, x fire), minus the classes in exclude. stat = the Build-tab stat
// rule: only (damage stats allowed above the Wretch's 10), highest, within
// [a,b,n], cap {stat:n}. start = where the Lands Between Rune's four levels go.
// Ids are stored in saves: never rename one.
const TC_CHARACTERS={
  carianKnight:{name:'Carian Knight',line:'Sworn to the moon and the Carian royal line.',classes:['Straight Sword','Thrusting Sword','Greatsword','Glintstone Staff','Thrusting Shield'],affinity:'Magic or Cold',spells:'Sorceries only.',armor:'Knightly. Blue, if you have it.',stat:{only:['int','dex']},start:{int:4}},
  bloodyFinger:{name:'Bloody Finger',line:'Invades for the Formless Mother. Rarely knocks.',classes:['Katana','Curved Sword','Dagger','Claw','Backhand Blade'],affinity:'Blood or Occult',spells:'Bloodflame incantations only.',armor:'Something sinister.',stat:{only:['dex','arc']},start:{arc:4}},
  beast:{name:'Wandering Beast',line:'Half prayer, half claw.',classes:['Fist','Claw','Beast Claw','Colossal Weapon','Hand-to-Hand Art'],affinity:'Heavy or Keen',spells:'Beast incantations only.',armor:'Furs, or nothing much.',stat:{only:['str','fai']},start:{str:4}},
  goldenKnight:{name:'Golden Order Knight',line:'Believes in the Erdtree with alarming sincerity.',classes:['Straight Sword','Greatsword','Halberd','Sacred Seal','Light Greatsword'],affinity:'Sacred',spells:'Golden Order and Erdtree incantations.',armor:'Gold, of course.',stat:{only:['str','dex','fai'],highest:'fai'},start:{fai:4}},
  duelist:{name:'Duelist',line:'One blade, one opponent, no excuses.',classes:['Thrusting Sword','Heavy Thrusting Sword','Katana','Curved Sword','Light Greatsword'],affinity:'Keen or Quality',spells:'No spells.',armor:'Light. No shield.',stat:{only:['dex']},start:{dex:4}},
  giantSlayer:{name:'Giant-Slayer',line:'Measures every problem against a giant.',classes:['Colossal Sword','Colossal Weapon','Great Hammer','Greataxe','Great Katana'],affinity:'Heavy',spells:'No spells.',armor:'As heavy as you can carry.',stat:{highest:'str'},start:{str:4}},
  sentinel:{name:'Spear Sentinel',line:'Holds the line, and the line holds a prayer.',classes:['Spear','Great Spear','Halberd','Reaper'],affinity:'Quality or Heavy',spells:'Incantations only.',armor:'Soldier’s kit.',stat:{within:['str','fai',5]},start:{str:2,fai:2}},
  apostle:{name:'Godskin Apostle',line:'Limber, devout, and unsettlingly flexible.',classes:['Twinblade','Curved Greatsword','Dagger','Curved Sword'],affinity:'Fire or Flame Art',spells:'Godskin and black flame incantations.',armor:'Robes. Stretchy ones.',stat:{only:['dex','fai'],highest:'fai'},start:{fai:4}},
  marksman:{name:'Marksman',line:'Prefers the fight to stay over there.',classes:['Light Bow','Bow','Greatbow','Crossbow','Ballista','Throwing Blade'],affinity:'Any',spells:'No spells.',armor:'Light, to keep your distance.',stat:{highest:'dex'},start:{dex:4}},
  pilgrim:{name:'Scarlet Pilgrim',line:'Walks where the rot blooms, and smiles.',classes:['Reaper','Whip','Spear','Curved Sword','Flail'],affinity:'Poison or Occult',spells:'Rot incantations only.',armor:'Tattered.',stat:{only:['fai','arc']},start:{arc:4}},
  brute:{name:'The Brute',line:'Solves things by hitting them harder.',classes:['Colossal Weapon','Great Hammer','Greataxe'],affinity:'Heavy',spells:'No spells.',armor:'Heavy. Then heavier.',stat:{only:['str']},start:{str:4}},
  pureGlintstone:{name:'Pure Glintstone',line:'Trusts the stars and nothing else.',classes:['Glintstone Staff'],traits:'i',exclude:['Sacred Seal'],affinity:'Magic or Cold',spells:'Sorceries only.',armor:'Robes, and a hat worth the name.',stat:{only:['int']},start:{int:4}},
  pyromancer:{name:'The Pyromancer',line:'Everything is kindling eventually.',classes:['Sacred Seal','Torch'],traits:'x',exclude:['Glintstone Staff'],affinity:'Fire or Flame Art',spells:'Fire incantations only.',armor:'Something already singed.',stat:{only:['fai']},start:{fai:4}},
  gambler:{name:'The Gambler',line:'Bets on blood loss and lets the odds work.',classes:[],traits:'a',exclude:['Glintstone Staff'],affinity:'Blood, Poison or Occult',spells:'Dragon incantations only.',armor:'Whatever the last win paid for.',stat:{highest:'arc'},start:{arc:4}},
  qualityKnight:{name:'The Quality Knight',line:'Strong and quick in equal measure, by regulation.',classes:['Straight Sword','Greatsword','Halberd'],affinity:'Quality',spells:'No spells.',armor:'A matched knight’s set.',stat:{within:['str','dex',5]},start:{str:2,dex:2}},
  glassCannon:{name:'The Glass Cannon',line:'Hits first, because there is no second.',classes:['Dagger','Katana','Light Greatsword'],affinity:'Keen or Blood',spells:'No spells.',armor:'Light, or nothing at all.',stat:{cap:{vig:30}},start:{dex:4}},
  blackSwordsman:{name:'The Black Swordsman',line:'Carries a sword far too large, and means it.',classes:['Colossal Sword','Crossbow'],affinity:'Heavy',spells:'No spells.',armor:'Dark armour, head to toe.',stat:{only:['str','dex'],highest:'str'},start:{str:4}},
  ronin:{name:'The Ronin',line:'Masterless, and keeps it that way.',classes:['Katana','Great Katana'],affinity:'Keen',spells:'No spells.',armor:'Travel-worn. No shield.',stat:{only:['str','dex'],highest:'dex'},start:{dex:4}},
  monsterHunter:{name:'The Monster Hunter',line:'One blade for people, one for everything else.',classes:['Straight Sword','Greatsword'],affinity:'Any physical: Standard, Heavy, Keen or Quality',spells:'A few simple incantations, used as signs.',armor:'Leather and a long cloak.',stat:{only:['str','dex','fai'],cap:{fai:20}},start:{str:4}},
  greyPilgrim:{name:'The Grey Pilgrim',line:'Wanders far, and always turns up in time.',classes:['Glintstone Staff','Straight Sword'],affinity:'Magic or Sacred',spells:'Light sorceries and incantations.',armor:'A grey cloak and a wide hat.',stat:{only:['int','fai']},start:{int:4}},
  nightHunter:{name:'The Night Hunter',line:'Inherited the whip and the grudge.',classes:['Whip','Flail'],affinity:'Sacred',spells:'No spells. Holy water pots encouraged.',armor:'A long coat in dark colours.',stat:{only:['dex','fai']},start:{fai:4}},
  hoplite:{name:'The Hoplite',line:'Shield up, spear out, step forward.',classes:['Spear','Great Spear'],affinity:'Quality',spells:'No spells.',armor:'A medium shield, always held.',stat:{only:['str','dex']},start:{str:4}},
  raider:{name:'The Raider',line:'Came by boat, leaving with everything.',classes:['Axe','Greataxe'],affinity:'Heavy',spells:'No spells.',armor:'A small shield, furs and mail.',stat:{only:['str','arc']},start:{str:4}},
  shadow:{name:'The Shadow',line:'Was here the whole time.',classes:['Dagger','Throwing Blade','Backhand Blade'],affinity:'Keen or Poison',spells:'No spells.',armor:'Light. No shield.',stat:{highest:'dex',cap:{vig:40}},start:{dex:4}},
  paladin:{name:'The Paladin',line:'Heals the party, then the hammer comes out.',classes:['Hammer','Great Hammer'],affinity:'Sacred',spells:'Healing incantations only.',armor:'Plate, and a greatshield always held.',stat:{only:['str','fai'],highest:'fai'},start:{fai:4}},
  reaper:{name:'The Reaper',line:'Collects, eventually, from everyone.',classes:['Reaper'],affinity:'Occult',spells:'No spells.',armor:'Dressed in black.',stat:{only:['dex','arc'],highest:'arc'},start:{arc:4}}
};
const TC_TRAIT_WORDS={i:'Intelligence',f:'Faith',a:'Arcane, blood, poison or rot',x:'fire'};
// Does a character's weapon list admit this weapon?
function tcCharacterAdmits(ch,name){
  if(!ch||!name)return true;
  const cls=tcWeaponClass(name);
  if(ch.exclude?.includes(cls))return false;
  if(ch.classes.includes(cls))return true;
  if(!ch.traits||typeof TC_WEAPON_TRAITS==='undefined')return false;
  const t=TC_WEAPON_TRAITS[tcWeaponKey(name)]||'';
  return [...ch.traits].some(x=>t.includes(x));
}
function tcCharacterWeaponsText(ch){
  if(!ch)return '';
  const extra=ch.traits?[...ch.traits].map(x=>`any ${TC_TRAIT_WORDS[x]} weapon`).join(', '):'';
  return [ch.classes.join(', '),extra].filter(Boolean).join(', plus ');
}
function tcWeaponKey(n){return String(n||'').replace(/\s*\(\+\d+\)$/,'').replace(/[’‘]/g,"'").trim().toLowerCase();}
function tcWeaponClass(name){return (typeof TC_WEAPON_CLASSES!=='undefined'&&TC_WEAPON_CLASSES[tcWeaponKey(name)])||'';}
function tcTheme(state){const t=state?.rules?.theme;return t&&(t.kind==='lore'&&TC_LORE_THEMES[t.id]||t.kind==='character')?t:null;}
function tcCharacterById(id){return typeof id==='string'&&Object.hasOwn(TC_CHARACTERS,id)?TC_CHARACTERS[id]:null;}
function tcCharacterFor(state,slot){const t=tcTheme(state);return t?.kind==='character'?tcCharacterById(t[slot]):null;}
// Smithing-only runs (rules.smithing: 'regular' | 'somber') are a hard limit,
// like a dealt character's classes; lore arms are only a preference.
function tcSmithingOk(state,build){
  const rule=state?.rules?.smithing;if(!rule||!build?.name||typeof TC_SOMBER_WEAPONS==='undefined')return true;
  const somber=TC_SOMBER_WEAPONS.has(tcWeaponKey(build.name));
  return rule==='somber'?somber:!somber;
}
function tcHardFits(state,slot,build){
  if(!build?.name)return true;
  if(!tcSmithingOk(state,build))return false;
  const t=tcTheme(state);
  if(t?.kind==='character'){const ch=tcCharacterFor(state,slot);return !ch||tcCharacterAdmits(ch,build.name);}
  return true;
}
function tcLoreFits(state,build){const t=tcTheme(state);return !(t?.kind==='lore')||!build?.name||TC_LORE_THEMES[t.id].arms.test(build.name);}
function tcHardRules(state){return Boolean(state?.rules?.smithing)||tcTheme(state)?.kind==='character';}
function tcBuildFits(state,slot,build){return tcHardFits(state,slot,build)&&tcLoreFits(state,build);}
// Re-sample the ordinary draw until it fits the theme (or give up and keep the best).
const tcChooseWeaponPairBeforeTheme=chooseWeaponPair;
chooseWeaponPair=function(state,target){
  let pair=tcChooseWeaponPairBeforeTheme(state,target);
  const t=tcTheme(state),hard=tcHardRules(state);if((!t&&!hard)||!pair)return pair;
  // Hard limits (character classes, smithing kind) always; lore leans on about half the draws.
  const wantLore=t?.kind==='lore'&&Math.random()<0.5;
  const score=p=>['chase','morgan'].reduce((n,s)=>n+(tcHardFits(state,s,p?.[s])?2:0)+(tcLoreFits(state,p?.[s])?1:0),0);
  const done=p=>['chase','morgan'].every(s=>tcHardFits(state,s,p?.[s]))&&(!wantLore||['chase','morgan'].some(s=>tcLoreFits(state,p?.[s])));
  for(let i=0;i<20&&!done(pair);i++){const p=tcChooseWeaponPairBeforeTheme(state,target);if(p&&score(p)>score(pair))pair=p;}
  // Re-deal just a slot that still breaks a hard limit.
  if(pair&&hard){
    for(const slot of ['chase','morgan']){
      if(tcHardFits(state,slot,pair[slot]))continue;
      const other=slot==='chase'?'morgan':'chase',avoid=[pair[other]?.name].filter(Boolean);
      for(let i=0;i<24;i++){let b=null;try{b=makeBuild(state.region,target,avoid,state);}catch(_){break;}if(b&&tcHardFits(state,slot,b)&&b.name!==pair[other]?.name){pair={...pair,[slot]:b};break;}}
    }
  }
  return pair||null;
};
// An Appeal re-draws one or both weapons; keep the character's classes there too.
const tcChangeWeaponsBeforeTheme=changeWeapons;
changeWeapons=function(state,actor,which,useWaiver=false){
  const next=tcChangeWeaponsBeforeTheme(state,actor,which,useWaiver);
  if(!tcHardRules(next)||!next?.current)return next;
  const c=next.current;
  for(const slot of (which==='both'?['chase','morgan']:[which])){
    if(tcHardFits(next,slot,c[slot]))continue;
    const other=slot==='chase'?'morgan':'chase',avoid=[c[other]?.name,state.current?.[slot]?.name,...(c.appealedWeaponNames||[])].filter(Boolean);
    for(let i=0;i<30;i++){let b=null;try{b=makeBuild(next.region,c.target,avoid,next);}catch(_){break;}if(b&&tcHardFits(next,slot,b)){c[slot]=b;break;}}
  }
  return next;
};
const tcPickRiteBeforeTheme=tcPickRite;
tcPickRite=function(state,minTier=2){
  const t=tcTheme(state);
  if(t?.kind==='lore'&&Math.random()<0.34){
    const recent=new Set((state?.history||[]).slice(0,6).map(x=>x?.oddRite?.name).filter(Boolean));
    const pool=TC_LORE_THEMES[t.id].rites.filter(r=>!recent.has(r[0]));
    if(pool.length)return pick(pool);
  }
  return tcPickRiteBeforeTheme(state,minTier);
};
// Characters picked (or spun) on the setup form; anything missing is dealt.
// Never the same character twice; a solo run copies its one pick to the
// hidden second slot.
function tcDealCharacters(want={}){
  const ids=Object.keys(TC_CHARACTERS),ok=id=>Boolean(tcCharacterById(id));
  let chase=ok(want.chase)?want.chase:null,morgan=ok(want.morgan)?want.morgan:null;
  if(typeof tcSoloSlotActive==='function'&&tcSoloSlotActive()){chase=chase||pick(ids);return {chase,morgan:chase};}
  if(chase&&chase===morgan)morgan=null;
  if(!chase)chase=pick(ids.filter(id=>id!==morgan));
  if(!morgan)morgan=pick(ids.filter(id=>id!==chase));
  return {chase,morgan};
}
const tcInitialRunStateBeforeTheme=initialRunState;
initialRunState=function(options={}){
  const state=tcInitialRunStateBeforeTheme(options),want=options?.rules?.theme;
  if(!state||!want)return state;
  let theme=null;
  if(want.kind==='lore'&&TC_LORE_THEMES[want.id])theme={kind:'lore',id:want.id};
  else if(want.kind==='character')theme={kind:'character',...tcDealCharacters(want)};
  if(!theme)return state;
  state.rules={...(state.rules||{}),theme};
  // Character runs start as a Wretch with the Lands Between Rune spent.
  if(theme.kind==='character'&&!state.builds&&typeof tcWretchBuild==='function')state.builds={chase:tcWretchBuild(TC_CHARACTERS[theme.chase]),morgan:tcWretchBuild(TC_CHARACTERS[theme.morgan])};
  // The first fight was dealt before the theme existed; deal its weapons again.
  if(state.current?.target){const pair=chooseWeaponPair(state,state.current.target);if(pair){state.current.chase=pair.chase;state.current.morgan=pair.morgan;}}
  return state;
};

// Setup: a theme choice under the twists.
const tcTwistsMarkupBeforeTheme=tcTwistsMarkup;
tcTwistsMarkup=function(){
  const chip=(value,label)=>`<button type="button" class="tc-theme-chip ${value==='none'?'on':''}" data-theme-pick="${value}" aria-pressed="${value==='none'}">${h(label)}</button>`;
  return `${tcTwistsMarkupBeforeTheme()}<div class="tc-twists tc-theme-pick"><span class="label">Theme</span>
    <div class="tc-theme-chips">${chip('none','None')}${chip('character','Deal us characters')}${Object.entries(TC_LORE_THEMES).map(([id,t])=>chip('lore:'+id,t.name)).join('')}</div>
    <p class="tc-theme-help" data-theme-help>No theme: weapons are drawn as usual.</p>${typeof tcCharacterPickerMarkup==='function'?tcCharacterPickerMarkup():''}</div>`;
};
function tcThemeHelp(value){
  if(value==='character')return 'Choose a character for each of you, or spin the reel. Each limits weapon classes, spells and stats, and starts as a Wretch.';
  const lore=value?.startsWith('lore:')&&TC_LORE_THEMES[value.slice(5)];
  if(lore)return `${lore.line} Draws lean toward its arms, some Rites are its own. Infuse with ${lore.affinity} where you can.`;
  return 'No theme: weapons are drawn as usual.';
}
document.addEventListener('click',event=>{
  const chip=event.target.closest('[data-theme-pick]');if(!chip)return;
  event.preventDefault();const box=chip.closest('.tc-theme-pick');
  box.querySelectorAll('[data-theme-pick]').forEach(c=>{const on=c===chip;c.classList.toggle('on',on);c.setAttribute('aria-pressed',String(on));});
  const help=box.querySelector('[data-theme-help]');if(help)help.textContent=tcThemeHelp(chip.dataset.themePick);
  const picker=box.querySelector('[data-char-picker]');
  if(picker){picker.hidden=chip.dataset.themePick!=='character';if(!picker.hidden&&typeof tcRefreshCharacterPicker==='function')tcRefreshCharacterPicker(picker);}
});
const tcReadTwistsBeforeTheme=tcReadTwists;
tcReadTwists=function(root=document){
  const rules=tcReadTwistsBeforeTheme(root)||{};
  const value=root.querySelector?.('[data-theme-pick].on')?.dataset.themePick||'none';
  if(value==='character')rules.theme={kind:'character',...(typeof tcReadCharacterPicks==='function'?tcReadCharacterPicks(root):{})};
  else if(value.startsWith('lore:'))rules.theme={kind:'lore',id:value.slice(5)};
  return Object.values(rules).some(Boolean)?rules:undefined;
};

// Showing the theme: on the Weapons tab, and in Settings.
function tcThemeMarkup(state){
  const t=tcTheme(state);if(!t)return '';
  if(t.kind==='lore'){const l=TC_LORE_THEMES[t.id];return `<section class="tc-theme-card"><h5>${h(l.name)} Covenant</h5><p>${h(l.line)} Draws lean toward its arms.</p><p class="tc-theme-rules">Infuse with ${h(l.affinity)} where you can. ${h(l.spells)}</p></section>`;}
  const solo=typeof tcIsSolo==='function'&&tcIsSolo(state);
  return (solo?['chase']:['chase','morgan']).map(slot=>{const ch=tcCharacterFor(state,slot);if(!ch)return '';const w=state.current?.[slot]?.name,fits=tcHardFits(state,slot,state.current?.[slot]);
    return `<section class="tc-theme-card"><h5>${h(playerLabel(slot,state))} · ${h(ch.name)}</h5><p>${h(tcCharacterWeaponsText(ch))}.</p><p class="tc-theme-rules">${h(ch.spells)} Infuse with ${h(ch.affinity)}. ${h(ch.armor)}</p>${typeof tcStatRuleText==='function'?`<p class="tc-theme-rules">Stats: ${h(tcStatRuleText(ch))}</p>`:''}${w&&!fits?`<p class="tc-theme-off">This region had nothing in your classes, so ${h(w)} stands in.</p>`:''}</section>`;}).join('');
}
function tcDecorateTheme(){
  const state=run?.state;if(!tcTheme(state))return;
  const weapons=app.querySelector('.tc-encounter-panel[data-panel="weapons"]');if(!weapons)return;
  const cards=weapons.querySelectorAll('.tc-loadout');if(!cards.length)return;
  const html=tcThemeMarkup(state);let box=weapons.querySelector('.tc-theme-box');
  if(!box){box=document.createElement('div');box.className='tc-theme-box';const anchor=weapons.querySelector('.tc-kit-box')||(cards[0].parentElement!==weapons?cards[0].parentElement:cards[cards.length-1]);anchor.after(box);}
  if(box.dataset.sig!==html){box.dataset.sig=html;box.innerHTML=html;}
}
if(!window.__tcThemeBound){
  window.__tcThemeBound=true;let queued=false;
  const go=()=>{queued=false;try{tcDecorateTheme();}catch(error){console.warn('Theme decoration skipped',error);}};
  const start=()=>new MutationObserver(()=>{if(queued||!app.querySelector('.tc-encounter-shell'))return;queued=true;requestAnimationFrame(go);}).observe(document.body,{childList:true,subtree:true});
  if(document.body)start();else document.addEventListener('DOMContentLoaded',start);
}
/* --- End themed runs --- */
