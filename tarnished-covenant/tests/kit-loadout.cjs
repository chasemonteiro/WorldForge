// Kit roll v2: a loadout from the current region (shield or spell with its
// catalyst, an Ash of War that fits the weapon, a Spirit Ash in solo), fit to
// Build-tab stats +5, character spell and shield lines, a shuffle bag, piece
// swaps, Ash re-deals on Appeal, the record line. Synthetic states only.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.loadBuild();
const regions=new Set(app.json('Object.keys(regions)'));
const pool=app.json('TC_KIT_POOL');
for(const cat of ['shields','spells','ashes','spirits']){
  assert.ok(pool[cat].length>30,`${cat}: a real pool (${pool[cat].length})`);
  for(const it of pool[cat]){
    for(const r of it.regions)assert.ok(regions.has(r),`${it.name}: known region ${r}`);
    for(const [r,gs] of Object.entries(it.gates||{}))for(const g of gs)assert.ok(regions.has(g.region),`${it.name}: gate region`);
  }
}
app.run(`
  var mk=(extra={})=>initialRunState({region:'Limgrave + Stormveil',severity:'standard',includeDlc:true,rules:{kitRoll:true,...extra}});
  var here=(cat,name)=>TC_KIT_POOL[cat].some(x=>x.name===name&&x.regions.includes('Limgrave + Stormveil'));
  var co=mk();
`);
assert.equal(app.run('co.current.kit.v'),2);
// Many deals: right region, right shape, coin flip lands both ways, no spirits in co-op.
app.run(`
  var shields=0,spells=0,bad=[],spirits=0;
  var caster=structuredClone(co);caster.builds={chase:{startingClass:'wretch',level:30,str:12,dex:10,int:20,fai:20,arc:10},morgan:{startingClass:'wretch',level:30,str:12,dex:10,int:20,fai:20,arc:10}};
  for(let i=0;i<200;i++){const k=tcKitDealFor(caster,'chase',caster.current.chase,caster.current.target);
    if(k.left&&k.left.kind==='shield'){shields++;if(!here('shields',k.left.name))bad.push(k.left.name);}
    if(k.spell){spells++;if(!here('spells',k.spell.name))bad.push(k.spell.name);
      const sp=TC_KIT_POOL.spells.find(s=>s.name===k.spell.name);for(const [s,v] of Object.entries(sp.req||{}))if(v>caster.builds.chase[s]+5)bad.push('req '+sp.name);
      if(!k.spell.withWeapon&&!(k.left&&k.left.kind==='catalyst'))bad.push('no catalyst');}
    if(k.ash&&k.ash.name&&!here('ashes',k.ash.name))bad.push(k.ash.name);
    if(k.spirit)spirits++;}
`);
assert.deepEqual(app.json('bad'),[],'everything from Limgrave, within stats +5, spells come with a catalyst');
assert.ok(app.run('shields')>40&&app.run('spells')>40,`coin flip lands both ways (${app.run('shields')} shields, ${app.run('spells')} spells)`);
assert.equal(app.run('spirits'),0,'no Spirit Ashes in co-op');
// Solo gets a Spirit Ash.
app.run(`var solo=mk();solo.mode='solo';var sk=tcKitDealFor(solo,'chase',solo.current.chase,solo.current.target);`);
if(app.run("typeof tcIsSolo==='function'&&tcIsSolo(solo)"))assert.ok(app.run('Boolean(sk.spirit&&sk.spirit.name)'),'solo deals a Spirit Ash');
// Stats: a weak build never gets a shield it can't lift (+5).
app.run(`var weak=structuredClone(co);weak.builds={chase:{startingClass:'wretch',level:10,str:8,dex:8,int:8,fai:8,arc:8}};var heavy=[];
  for(let i=0;i<120;i++){const k=tcKitDealFor(weak,'chase',weak.current.chase,weak.current.target);if(k.left&&k.left.kind==='shield'){const s=TC_KIT_POOL.shields.find(x=>x.name===k.left.name);if((s.req.str||0)>13)heavy.push(s.name);}}`);
assert.deepEqual(app.json('heavy'),[],'Strength 8 gets shields up to 13 Strength');
// Characters: no spells, shield sizes, no shields, fire only.
app.run(`
  var ch=(chase,region)=>{const s=initialRunState({region:region||'Limgrave + Stormveil',severity:'standard',includeDlc:true,rules:{kitRoll:true,theme:{kind:'character',chase,morgan:'brute'}}});s.builds={chase:{startingClass:'wretch',level:120,str:40,dex:40,int:40,fai:40,arc:40}};return s;};
  var draws=(s,n=80)=>Array.from({length:n},()=>tcKitDealFor(s,'chase',s.current.chase,s.current.target));
  var hop=draws(ch('hoplite'),60),duel=draws(ch('duelist'),60),pyro=draws(ch('pyromancer','Liurnia of the Lakes'),80),pure=draws(ch('pureGlintstone','Liurnia of the Lakes'),80);
`);
assert.ok(app.run("hop.every(k=>!k.spell&&(!k.left||k.left.size==='medium'))"),'Hoplite: no spells, medium shields only');
assert.ok(app.run("duel.every(k=>!k.spell&&!k.left)"),'Duelist: no spells and no shield');
assert.ok(app.run("pyro.every(k=>!k.spell||TC_KIT_POOL.spells.find(s=>s.name===k.spell.name).tags.includes('fire')&&k.spell.school==='incantation')"),'Pyromancer: fire incantations only');
assert.ok(app.run("pyro.some(k=>k.spell)"),'and gets some');
assert.ok(app.run("pure.every(k=>!k.spell||k.spell.school==='sorcery')"),'Pure Glintstone: sorceries only');
// Ash of War fits the weapon; somber weapons get none; staves cast their own sorceries.
app.run(`
  var w=s=>({name:s});var k1=tcKitDealFor(caster,'chase',w('Longsword'),null);var k2=tcKitDealFor(caster,'chase',w('Sword of Night and Flame'),null);
  var staffSpells=draws((()=>{const s=ch('pureGlintstone','Liurnia of the Lakes');s.current.chase={name:'Astrologer\\'s Staff'};return s;})(),60);
`);
assert.ok(app.run("!k1.ash.name||tcKitAshFits(TC_KIT_POOL.ashes.find(a=>a.name===k1.ash.name),'Straight Sword')"),'the Ash fits a straight sword');
assert.equal(app.run('k2.ash.none'),'somber','somber weapons take no Ash');
assert.ok(app.run("staffSpells.filter(k=>k.spell).every(k=>k.spell.withWeapon&&(!k.left||k.left.kind==='shield'))"),'a staff casts the sorcery; the left hand gets a shield');
// Shuffle bag: every fitting Limgrave shield before a repeat.
app.run(`
  var bagRun=ch('hoplite');var seen=[];var size=TC_KIT_POOL.shields.filter(s=>tcKitHere(bagRun,s)&&s.size==='medium').length;
  for(let i=0;i<size;i++){const k=tcKitDealFor(bagRun,'chase',bagRun.current.chase,bagRun.current.target);seen.push(k.left&&k.left.name);
    bagRun.history.unshift({name:'Test foe',region:bagRun.region,kit:{v:2,chase:k,morgan:null}});}
`);
assert.ok(app.run('size')>=2,'Hoplite has a medium-shield pool in Limgrave');
assert.equal(app.run('new Set(seen).size'),app.run('size'),'each shield once before any repeat');
// Swaps.
app.run(`var sw=structuredClone(caster);sw.current.kit={v:2,region:sw.region,swaps:0,chase:{left:{kind:'shield',name:TC_KIT_POOL.shields.find(s=>tcKitHere(sw,s)).name,size:'small'},spell:null,ash:null,spirit:null},morgan:null};
  var before=sw.current.kit.chase.left.name;var after=tcBuildKitPieceSwap(sw,sw.current.id,'chase','left','Chase');`);
assert.notEqual(app.run('after.current.kit.chase.left.name'),app.run('before'),'Don’t have it re-deals the shield');
assert.equal(app.run('after.current.kit.swaps'),1);
assert.equal(app.run(`tcBuildKitPieceSwap(sw,'stale','chase','left','Chase')`),null,'stale taps are refused');
// An Appeal re-deals the Ash for the new weapon; the record keeps the kit.
app.run(`var ap=mk();ap.current.chase={...ap.current.chase,name:'Longsword'};ap.current.kit.chase.ash={name:'Ash of War: Square Off'};
  ap.current.chase=buildFromWeapon(regions['Limgrave + Stormveil'].weapons.find(x=>tcWeaponClass(x.name)==='Greataxe'||tcWeaponClass(x.name)==='Colossal Weapon'));
  tcKitFixAshes(ap,ap.current);var done=completeEncounter(mk(),'Chase');`);
assert.notEqual(app.run('ap.current.kit.chase.ash.name'),'Ash of War: Square Off','an Ash that no longer fits is re-dealt');
assert.equal(app.run('done.history[0].kit.v'),2,'the record keeps the loadout');
assert.match(app.run(`tcKitRecordText(done.history[0].kit,['Chase','Morgan'])`),/^Kit: Chase — /);
// Stints carry the kit without breaking; runs without Kit roll get none.
app.run(`var st=mk({stint:{length:3,staggered:true}});for(let i=0;i<4&&st.current;i++)st=completeEncounter(st,'Chase');`);
assert.ok(app.run('!st.current||st.current.kit.v===2'),'stints and the loadout get along');
app.run(`var plain=initialRunState({region:'Limgrave + Stormveil',severity:'standard',includeDlc:true});`);
assert.equal(app.run('plain.current.kit'),undefined,'no Kit roll, no kit');
assert.match(app.run(`tcKitMarkup(co,'chase')`),/Don’t have it/);
console.log('Kit roll v2: region pool, fit +5, coin flip, characters, Ash fit, somber, staff casting, bag, swaps, Appeal re-deal, record PASS');
app.run(`var blank=mk();blank.builds={chase:{startingClass:'',level:1,str:10,dex:10,int:10,fai:10,arc:10}};`);
assert.equal(app.run(`tcKitStats(blank,'chase')`),null,'an untouched Build tab means no stat filter');
assert.match(app.run(`tcKitMarkup(blank,'chase')`),/Fill in your Build tab/);
