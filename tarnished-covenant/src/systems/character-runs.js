/* --- Character runs, stage 1: picking, the reel, stat rules ---
   Builds on the "Deal us characters" theme (covenant-themes.js), whose state is
   rules.theme={kind:'character', chase:id, morgan:id}. Nothing here changes a
   run without a character theme.
   - Picking: on the begin / begin-anew forms, each player's character is chosen
     from the list or dealt by a reel. The reel is final: once it lands, that
     player's choice is locked. The two players never share a character (solo
     picks one; the hidden second slot copies it).
   - Wretch start: the run's builds start as a Wretch with the Lands Between
     Rune spent at once (3,000 runes = four levels, Wretch 1 to 5) in the
     character's chosen stat.
   - Stat rules: shown on the Build tab as a quiet in-line / out-of-line mark,
     never a penalty. A stat outside the rule may rise as far as the
     requirement of any weapon that player has been dealt this Covenant. */
const TC_STAT_WORDS={vig:'Vigor',mind:'Mind',end:'Endurance',str:'Strength',dex:'Dexterity',int:'Intelligence',fai:'Faith',arc:'Arcane'};
const TC_DAMAGE_STATS=['str','dex','int','fai','arc'];
const TC_WRETCH_BASE=10;
const TC_CHAR_SIGIL='<path d="M16 44c0-14 7-26 16-26s16 12 16 26v8H16z"/><path d="M21 37h22"/><path d="M32 18v-7M27 13h10"/><path d="M26 46h12" opacity=".5"/>';
function tcCharSigil(){return `<svg class="tc-forge-sigil" viewBox="0 0 64 64" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${TC_CHAR_SIGIL}</g></svg>`;}
function tcStatList(keys){const w=keys.map(k=>TC_STAT_WORDS[k]||k);return w.length<2?w.join(''):`${w.slice(0,-1).join(', ')} and ${w[w.length-1]}`;}
// "Strength only." / "Dexterity and Arcane only, Arcane highest." / …
function tcStatRuleText(ch){
  const r=ch?.stat;if(!r)return 'No stat rule.';
  const parts=[];
  if(r.only&&r.highest)parts.push(`${tcStatList(r.only)} only, ${TC_STAT_WORDS[r.highest]} highest`);
  else if(r.only)parts.push(`${tcStatList(r.only)} only`);
  else if(r.highest)parts.push(`${TC_STAT_WORDS[r.highest]} highest`);
  if(r.within)parts.push(`${TC_STAT_WORDS[r.within[0]]} and ${TC_STAT_WORDS[r.within[1]]} within ${r.within[2]} of each other`);
  if(r.cap)Object.entries(r.cap).forEach(([k,n])=>parts.push(`${TC_STAT_WORDS[k]} never above ${n}`));
  const text=parts.join('; ');return text.charAt(0).toUpperCase()+text.slice(1)+'.';
}
function tcWretchStats(ch){
  const s={vig:10,mind:10,end:10,str:10,dex:10,int:10,fai:10,arc:10};
  Object.entries(ch?.start||{}).forEach(([k,n])=>{if(k in s)s[k]+=Number(n)||0;});
  return s;
}
function tcWretchStartText(ch){
  const start=Object.entries(ch?.start||{});if(!start.length)return 'Begin as a Wretch.';
  const s=tcWretchStats(ch);
  const where=start.length===1?`all four into ${TC_STAT_WORDS[start[0][0]]}`:start.map(([k,n])=>`${n===2?'two':n} into ${TC_STAT_WORDS[k]}`).join(' and ');
  return `Begin as a Wretch and use the Lands Between Rune at once: its 3,000 runes buy four levels, ${where} (level 5, ${start.map(([k])=>`${TC_STAT_WORDS[k]} ${s[k]}`).join(', ')}).`;
}
// A Build Lab build for the Wretch start (same shape as build-lab.js blankBuild).
function tcWretchBuild(ch){
  return {startingClass:'wretch',level:5,...tcWretchStats(ch),scadu:0,talismans:['','','',''],physickTears:['',''],weapon:{weaponName:'',variantName:'',upgrade:0}};
}

// Every weapon this player has been dealt this Covenant (current fight + record).
function tcDealtWeaponNames(state,slot){
  const out=new Set(),add=v=>{const n=typeof v==='string'?v:v?.name;if(n)out.add(n);};
  add(state?.current?.[slot]);
  (state?.history||[]).forEach(x=>{add(x?.[slot+'Weapon']);add(x?.[slot+'Build']);});
  return out;
}
// How far each damage stat may rise just to wield a dealt weapon.
function tcStatAllowance(state,slot){
  const allow={};TC_DAMAGE_STATS.forEach(k=>{allow[k]=TC_WRETCH_BASE;});
  if(typeof TC_WEAPON_REQS==='undefined')return allow;
  tcDealtWeaponNames(state,slot).forEach(name=>{
    const req=TC_WEAPON_REQS[tcWeaponKey(name)];if(!req)return;
    TC_DAMAGE_STATS.forEach(k=>{if(req[k]>allow[k])allow[k]=req[k];});
  });
  return allow;
}
// {ok, breaks:[sentences]} for a set of entered stats.
function tcStatRuleCheck(state,slot,stats){
  const ch=tcCharacterFor(state,slot),r=ch?.stat;if(!r)return {ok:true,breaks:[]};
  const v=k=>Number(stats?.[k])||TC_WRETCH_BASE,allow=tcStatAllowance(state,slot),breaks=[];
  const neededFor=k=>v(k)<=allow[k];
  if(r.only)TC_DAMAGE_STATS.filter(k=>!r.only.includes(k)).forEach(k=>{
    if(!neededFor(k))breaks.push(`${TC_STAT_WORDS[k]} is ${v(k)}; it may only rise to ${allow[k]}${allow[k]>TC_WRETCH_BASE?' for a dealt weapon':''}.`);
  });
  if(r.highest)TC_DAMAGE_STATS.filter(k=>k!==r.highest).forEach(k=>{
    if(v(k)>v(r.highest)&&!neededFor(k))breaks.push(`${TC_STAT_WORDS[k]} ${v(k)} is above ${TC_STAT_WORDS[r.highest]} ${v(r.highest)}.`);
  });
  if(r.within){
    const [a,b,n]=r.within,hi=v(a)>=v(b)?a:b,lo=hi===a?b:a;
    if(v(hi)-v(lo)>n&&!neededFor(hi))breaks.push(`${TC_STAT_WORDS[hi]} ${v(hi)} is more than ${n} above ${TC_STAT_WORDS[lo]} ${v(lo)}.`);
  }
  if(r.cap)Object.entries(r.cap).forEach(([k,n])=>{if(v(k)>n)breaks.push(`${TC_STAT_WORDS[k]} is ${v(k)}, above ${n}.`);});
  return {ok:!breaks.length,breaks};
}

// The full character card: the reel's reveal, and a tap on a picked face.
function tcCharacterCardMarkup(id,who){
  const ch=tcCharacterById(id);if(!ch)return '';
  const row=(label,text,extra='')=>`<div class="tc-char-rule"><b>${h(label)}</b><p>${h(text)}${extra}</p></div>`;
  return `<article class="tc-char-card" data-char-card="${h(id)}">
    <header class="tc-char-head"><span class="tc-forge-seal">${tcCharSigil()}</span><div>${who?`<small>${h(who)}</small>`:''}<strong>${h(ch.name)}</strong><em>${h(ch.line||'')}</em></div></header>
    ${row('Weapons',tcCharacterWeaponsText(ch)+'.')}
    ${row('Infuse with',ch.affinity+'.')}
    ${row('Spells',ch.spells)}
    ${row('Armor',ch.armor)}
    ${row('Stat rule',tcStatRuleText(ch),'<small>Vigor, Mind and Endurance are yours to spend. Another stat may rise only as far as a weapon you’ve been dealt needs.</small>')}
    ${row('Start',tcWretchStartText(ch))}
  </article>`;
}

// --- Setup: the picker inside the Theme box -------------------------------
function tcCharacterPickerMarkup(){
  const solo=typeof tcSoloSlotActive==='function'&&tcSoloSlotActive();
  const slot=s=>`<div class="tc-char-slot" data-char-slot="${s}" data-char-id="" data-char-locked="">
      <div class="tc-char-face" data-char-face></div>
      <div class="tc-char-actions">
        <button type="button" class="tc-char-btn" data-char-choose>Choose</button>
        <button type="button" class="tc-char-btn spin" data-char-spin>Spin the reel<small>The reel is final</small></button>
      </div>
    </div>`;
  return `<div class="tc-char-picker" data-char-picker hidden>
    ${slot('chase')}${solo?'':slot('morgan')}
  </div>`;
}
function tcCharWho(slot){
  const solo=typeof tcSoloSlotActive==='function'&&tcSoloSlotActive();
  const one=document.querySelector('#characterOne'),two=document.querySelector('#characterTwo'),soloName=document.querySelector('#tcSoloName');
  if(soloName)return soloName.value.trim()||'You';
  if(one||two)return slot==='chase'?(one?.value.trim()||'You'):(two?.value.trim()||'Your partner');
  if(run?.state)return playerLabel(slot,run.state);
  return solo||slot==='chase'?'You':'Your partner';
}
function tcCharOther(box,slot){return box?.querySelector(`[data-char-slot="${slot==='chase'?'morgan':'chase'}"]`)||null;}
function tcRefreshCharacterPicker(box){
  if(!box)return;
  box.querySelectorAll('[data-char-slot]').forEach(el=>{
    const slot=el.dataset.charSlot,id=el.dataset.charId,ch=tcCharacterById(id),locked=el.dataset.charLocked==='1',who=tcCharWho(slot);
    const face=el.querySelector('[data-char-face]');
    const html=ch
      ?`<button type="button" class="tc-char-chosen" data-char-view><span class="tc-forge-seal">${tcCharSigil()}</span><span><small>${h(who)}</small><strong>${h(ch.name)}</strong><em>${h(tcStatRuleText(ch))}${locked?' · dealt by the reel':''}</em></span></button>`
      :`<div class="tc-char-empty"><small>${h(who)}</small><strong>No character yet</strong></div>`;
    if(face.dataset.sig!==html){face.dataset.sig=html;face.innerHTML=html;}
    el.classList.toggle('locked',locked);
    el.querySelector('[data-char-choose]').hidden=locked;
    el.querySelector('[data-char-spin]').hidden=locked;
  });
}
function tcSetCharacter(el,id,locked){el.dataset.charId=id||'';if(locked)el.dataset.charLocked='1';tcRefreshCharacterPicker(el.closest('[data-char-picker]'));}
function tcCharSheet(label,inner,cls=''){
  document.querySelector('.tc-char-sheet-wrap')?.remove();
  const wrap=document.createElement('div');wrap.className='tc-pick-sheet-wrap tc-char-sheet-wrap';
  wrap.innerHTML=`<div class="tc-pick-sheet tc-char-sheet ${cls}" role="dialog" aria-modal="true" aria-label="${h(label)}">${inner}</div>`;
  document.body.appendChild(wrap);requestAnimationFrame(()=>wrap.classList.add('open'));
  const close=()=>{wrap.classList.remove('open');setTimeout(()=>wrap.remove(),260);};
  return {wrap,close};
}
function tcOpenCharacterList(el){
  const slot=el.dataset.charSlot,taken=tcCharOther(el.closest('[data-char-picker]'),slot)?.dataset.charId||'',who=tcCharWho(slot);
  const items=Object.entries(TC_CHARACTERS).map(([id,ch])=>{
    const off=id===taken;
    return `<button type="button" class="tc-pick-item ${id===el.dataset.charId?'on':''}" data-char-pick="${h(id)}" ${off?'disabled':''}><strong>${h(ch.name)}</strong><small>${off?`Taken by ${h(tcCharWho(slot==='chase'?'morgan':'chase'))}`:h(`${ch.classes.length?ch.classes.slice(0,3).join(', '):tcCharacterWeaponsText(ch)}${ch.classes.length>3?'…':''} · ${tcStatRuleText(ch)}`)}</small></button>`;
  }).join('');
  const {wrap,close}=tcCharSheet(`Choose for ${who}`,`<div class="tc-pick-head"><strong>Choose for ${h(who)}</strong><button type="button" class="tc-pick-close" data-pick-close aria-label="Close">✕</button></div>
    <input type="search" class="tc-pick-search" placeholder="Search characters" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
    <div class="tc-pick-list">${items}</div>`);
  wrap.addEventListener('click',event=>{
    if(event.target===wrap||event.target.closest('[data-pick-close]'))return close();
    const item=event.target.closest('[data-char-pick]');if(!item||item.disabled)return;
    close();tcSetCharacter(el,item.dataset.charPick,false);tcShowCharacterCard(el);
  });
  const search=wrap.querySelector('.tc-pick-search');
  search.addEventListener('input',()=>{const q=search.value.trim().toLowerCase();wrap.querySelectorAll('[data-char-pick]').forEach(b=>{b.hidden=Boolean(q)&&!b.textContent.toLowerCase().includes(q);});});
}
function tcShowCharacterCard(el){
  const id=el.dataset.charId;if(!tcCharacterById(id))return;
  const {wrap,close}=tcCharSheet(tcCharacterById(id).name,`<div class="tc-pick-head"><strong>${el.dataset.charLocked==='1'?'Dealt by the reel':'Your choice'}</strong><button type="button" class="tc-pick-close" data-pick-close aria-label="Close">✕</button></div>
    <div class="tc-char-scroll">${tcCharacterCardMarkup(id,tcCharWho(el.dataset.charSlot))}</div>
    <button type="button" class="btn gold" data-pick-close>So be it</button>`);
  wrap.addEventListener('click',event=>{if(event.target===wrap||event.target.closest('[data-pick-close]'))close();});
}
// The reel. The result is drawn and locked in before it starts to turn, so
// closing the sheet early can't buy a second spin.
function tcSpinCharacter(el){
  if(el.dataset.charLocked==='1')return;
  const slot=el.dataset.charSlot,taken=tcCharOther(el.closest('[data-char-picker]'),slot)?.dataset.charId||'';
  const ids=Object.keys(TC_CHARACTERS).filter(id=>id!==taken),win=pick(ids),who=tcCharWho(slot);
  tcSetCharacter(el,win,true);
  const ROW=58,LEN=30,strip=[];
  for(let i=0;i<LEN;i++)strip.push(pick(ids));
  const land=LEN-2;strip[land]=win;
  for(let i=1;i<LEN;i++)if(strip[i]===strip[i-1]&&i!==land)strip[i]=pick(ids);
  const {wrap,close}=tcCharSheet(`The reel deals ${who} a character`,`<p class="tc-char-kicker">The Covenant deals</p><h3 class="tc-char-for">${h(who)}</h3>
    <div class="tc-char-window" aria-hidden="true"><div class="tc-char-strip">${strip.map((id,i)=>`<span ${i===land?'data-win':''}>${h(tcCharacterById(id).name)}</span>`).join('')}</div></div>
    <div class="tc-char-scroll" data-char-result hidden>${tcCharacterCardMarkup(win,who)}<p class="tc-quip tc-char-quip">Filed. The reel does not take appeals.</p></div>
    <button type="button" class="btn gold" data-char-accept disabled>So be it</button>`,'tc-char-reel');
  const stripEl=wrap.querySelector('.tc-char-strip'),result=wrap.querySelector('[data-char-result]'),btn=wrap.querySelector('[data-char-accept]');
  const end=-(land-1)*ROW;
  const finish=()=>{stripEl.style.transform=`translateY(${end}px)`;stripEl.querySelector('[data-win]')?.classList.add('landed');result.hidden=false;btn.disabled=false;wrap.querySelector('.tc-char-sheet').classList.add('landed');};
  const still=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if(still||!stripEl.animate)finish();
  else{
    const a=stripEl.animate([{transform:'translateY(0)'},{transform:`translateY(${end}px)`}],{duration:2600,easing:'cubic-bezier(.12,.62,.16,1)',fill:'forwards'});
    a.onfinish=finish;setTimeout(()=>{if(btn.disabled)finish();},3400);
  }
  wrap.addEventListener('click',event=>{
    if(event.target.closest('[data-char-accept]')&&!btn.disabled)return close();
    if(event.target===wrap&&!btn.disabled)close();
  });
}
document.addEventListener('click',event=>{
  const el=event.target.closest('[data-char-slot]');if(!el)return;
  if(event.target.closest('[data-char-choose]')){event.preventDefault();return tcOpenCharacterList(el);}
  if(event.target.closest('[data-char-spin]')){event.preventDefault();return tcSpinCharacter(el);}
  if(event.target.closest('[data-char-view]')){event.preventDefault();return tcShowCharacterCard(el);}
});
document.addEventListener('input',event=>{
  if(!event.target.matches?.('#characterOne,#characterTwo,#tcSoloName'))return;
  document.querySelectorAll('[data-char-picker]').forEach(tcRefreshCharacterPicker);
});
// Begin only once every player has a character.
document.addEventListener('click',event=>{
  const go=event.target.closest('#createRun,#confirmRestart,#tcSoloCreate');if(!go)return;
  const form=go.closest('.confirm,.new-run,section')||document;
  const chip=form.querySelector('[data-theme-pick].on');if(chip?.dataset.themePick!=='character')return;
  const missing=[...form.querySelectorAll('[data-char-slot]')].filter(el=>!tcCharacterById(el.dataset.charId));
  if(!missing.length)return;
  event.preventDefault();event.stopImmediatePropagation();
  setToast(missing.length>1?'Choose or spin a character for each of you first.':`Choose or spin a character for ${tcCharWho(missing[0].dataset.charSlot)} first.`);
},true);
function tcReadCharacterPicks(root){
  const picks={};(root?.querySelectorAll?.('[data-char-slot]')||[]).forEach(el=>{if(tcCharacterById(el.dataset.charId))picks[el.dataset.charSlot]=el.dataset.charId;});
  return picks;
}

// --- Build tab: the stat-rule mark ----------------------------------------
function tcBuildScreenSlot(screen){
  if(typeof tcIsSolo==='function'&&tcIsSolo())return 'chase';
  return screen.querySelector('.tc-build-player-tabs .active')?.dataset.buildSlot||'chase';
}
function tcDecorateStatRule(){
  const screen=app.querySelector('.tc-build-screen');if(!screen)return;
  const pane=screen.querySelector('[data-build-pane="stats"]');if(!pane)return;
  const state=run?.state,slot=tcBuildScreenSlot(screen),ch=tcCharacterFor(state,slot);
  let box=pane.querySelector('.tc-statrule');
  if(!ch){box?.remove();return;}
  const saved=state?.builds?.[slot]||{},stats={};
  Object.keys(TC_STAT_WORDS).forEach(k=>{const input=pane.querySelector(`#tcBuild-${k}`);stats[k]=input&&input.value!==''?Number(input.value):saved[k];});
  const check=tcStatRuleCheck(state,slot,stats);
  const html=`<span class="tc-statrule-mark" aria-hidden="true">${check.ok?'✓':'!'}</span><p><strong>${check.ok?'In line':'Out of line'}</strong> <span>${h(ch.name)}: ${h(tcStatRuleText(ch))}</span>${check.ok?'':`<small>${h(check.breaks.join(' '))}</small>`}</p>`;
  if(!box){box=document.createElement('div');box.className='tc-statrule';const anchor=pane.querySelector('#tcBuildStatus')||pane.querySelector('.tc-level-seal');if(anchor)anchor.after(box);else pane.prepend(box);}
  box.classList.toggle('out',!check.ok);
  if(box.dataset.sig!==html){box.dataset.sig=html;box.innerHTML=html;}
}
if(!window.__tcStatRuleBound){
  window.__tcStatRuleBound=true;let queued=false;
  const go=()=>{queued=false;try{tcDecorateStatRule();}catch(error){console.warn('Stat rule skipped',error);}};
  const later=()=>{if(queued)return;queued=true;requestAnimationFrame(go);};
  const start=()=>new MutationObserver(()=>{if(app.querySelector('.tc-build-screen'))later();}).observe(document.body,{childList:true,subtree:true});
  if(document.body)start();else document.addEventListener('DOMContentLoaded',start);
  ['input','change','click'].forEach(type=>document.addEventListener(type,event=>{if(event.target.closest?.('.tc-build-screen'))later();}));
}
/* --- End character runs, stage 1 --- */
