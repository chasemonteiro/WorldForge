// Character runs, stage 1: picks are honoured and never shared, solo copies
// its one pick, runs start as a Wretch, and the Build-tab stat rules (with the
// dealt-weapon allowance) read right. Synthetic states only.
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const {runtime,root}=require('./runtime.cjs');
const app=runtime();
app.loadBuild();
const catalog=JSON.parse(fs.readFileSync(path.join(root,'data/weapons.json'),'utf8')).weapons;
const ids=app.json('Object.keys(TC_CHARACTERS)');
assert.equal(ids.length,26,'26 characters');
// The first ten ids are stored in older saves and must not change.
for(const id of ['carianKnight','bloodyFinger','beast','goldenKnight','duelist','giantSlayer','sentinel','apostle','marksman','pilgrim'])assert.ok(ids.includes(id),`kept id ${id}`);
for(const id of ids){
  const ch=app.json(`TC_CHARACTERS[${JSON.stringify(id)}]`);
  for(const f of ['name','line','affinity','spells','armor','stat','start'])assert.ok(ch[f],`${id} has ${f}`);
  assert.equal(Object.values(ch.start).reduce((a,b)=>a+b,0),4,`${id}: the rune buys four levels`);
  const pool=catalog.filter(w=>app.run(`tcCharacterAdmits(TC_CHARACTERS[${JSON.stringify(id)}],${JSON.stringify(w.name)})`)).length;
  assert.ok(pool>=5,`${id} has a weapon pool (${pool})`);
  assert.ok(/\.$/.test(app.run(`tcStatRuleText(TC_CHARACTERS[${JSON.stringify(id)}])`)),`${id} stat rule reads as a sentence`);
}
assert.equal(app.run(`tcCharacterAdmits(TC_CHARACTERS.pureGlintstone,'Moonveil')`),true,'an Intelligence katana fits Pure Glintstone');
assert.equal(app.run(`tcCharacterAdmits(TC_CHARACTERS.pureGlintstone,'Uchigatana')`),false);
assert.equal(app.run(`tcCharacterAdmits(TC_CHARACTERS.pyromancer,"Giant's Red Braid")`),true,'a fire whip fits the Pyromancer');
assert.equal(app.run(`tcCharacterAdmits(TC_CHARACTERS.gambler,'Reduvia')`),true);
assert.equal(app.run(`tcCharacterAdmits(TC_CHARACTERS.gambler,'Dagger')`),false);

app.run(`
  var picked=initialRunState({region:'Limgrave + Stormveil',severity:'cursed',includeDlc:true,rules:{theme:{kind:'character',chase:'brute',morgan:'ronin'}}});
  var clash=initialRunState({region:'Limgrave + Stormveil',severity:'cursed',includeDlc:true,rules:{theme:{kind:'character',chase:'brute',morgan:'brute'}}});
  var half=initialRunState({region:'Limgrave + Stormveil',severity:'cursed',includeDlc:true,rules:{theme:{kind:'character',morgan:'reaper'}}});
  var junk=initialRunState({region:'Limgrave + Stormveil',severity:'cursed',includeDlc:true,rules:{theme:{kind:'character',chase:'nobody',morgan:'__proto__'}}});
  var plain=initialRunState({region:'Limgrave + Stormveil',severity:'cursed',includeDlc:true});
`);
assert.deepEqual(app.json('[picked.rules.theme.chase,picked.rules.theme.morgan]'),['brute','ronin'],'picks are honoured');
assert.notEqual(app.run('clash.rules.theme.chase'),app.run('clash.rules.theme.morgan'),'never the same character twice');
assert.equal(app.run('half.rules.theme.morgan'),'reaper');
assert.ok(app.run('Boolean(TC_CHARACTERS[half.rules.theme.chase])&&half.rules.theme.chase!=="reaper"'),'a missing pick is dealt');
assert.ok(app.run('Boolean(TC_CHARACTERS[junk.rules.theme.chase])&&Boolean(TC_CHARACTERS[junk.rules.theme.morgan])&&junk.rules.theme.chase!==junk.rules.theme.morgan'),'unknown ids are re-dealt');
assert.equal(app.run('plain.builds'),undefined,'non-character runs get no builds');
// Wretch start.
assert.deepEqual(app.json('[picked.builds.chase.startingClass,picked.builds.chase.level,picked.builds.chase.str,picked.builds.chase.dex]'),['wretch',5,14,10]);
assert.deepEqual(app.json('[picked.builds.morgan.dex,picked.builds.morgan.str]'),[14,10]);
app.run(`var qk=initialRunState({region:'Limgrave + Stormveil',severity:'cursed',includeDlc:true,rules:{theme:{kind:'character',chase:'qualityKnight',morgan:'shadow'}}});`);
assert.deepEqual(app.json('[qk.builds.chase.str,qk.builds.chase.dex]'),[12,12],'split starts');
// Region travel keeps theme and builds.
app.run(`var moved=startNextRegion(picked,'Chase','Weeping Peninsula');`);
assert.deepEqual(app.json('[moved.rules.theme.chase,moved.builds.chase.str]'),['brute',14],'travel keeps the character and build');
// Solo copies the one pick.
app.run(`tcActiveSlot='solo';var solo=initialRunState({region:'Limgrave + Stormveil',severity:'cursed',includeDlc:true,rules:{theme:{kind:'character',chase:'paladin'}}});tcActiveSlot='coop';`);
assert.deepEqual(app.json('[solo.rules.theme.chase,solo.rules.theme.morgan]'),['paladin','paladin'],'solo: one character');

// Stat rules.
const check=(id,stats,dealt=[])=>{
  const state={rules:{theme:{kind:'character',chase:id,morgan:'marksman'}},current:{chase:dealt[0]?{name:dealt[0]}:null},history:dealt.slice(1).map(n=>({chaseWeapon:n}))};
  return app.json(`tcStatRuleCheck(${JSON.stringify(state)},'chase',${JSON.stringify(stats)})`);
};
const base={vig:10,mind:10,end:10,str:10,dex:10,int:10,fai:10,arc:10};
assert.equal(check('brute',{...base,str:40}).ok,true,'Strength only: Strength may rise');
assert.equal(check('brute',{...base,str:40,dex:14}).ok,false,'Strength only: Dexterity may not');
assert.equal(check('brute',{...base,str:40,dex:13},['Uchigatana']).ok,true,'raising Dexterity to a current dealt weapon is in line');
assert.equal(check('brute',{...base,str:40,dex:15},['Dagger','Uchigatana']).ok,true,'…or to an earlier dealt weapon');
assert.equal(check('brute',{...base,str:40,dex:16},['Uchigatana']).ok,false,'…but no further');
assert.equal(check('brute',{...base,str:40,vig:60,mind:30,end:40}).ok,true,'Vigor, Mind, Endurance are free');
assert.equal(check('gambler',{...base,arc:30,dex:30}).ok,true,'Arcane highest: ties are fine');
assert.equal(check('gambler',{...base,arc:30,dex:31}).ok,false);
assert.equal(check('gambler',{...base,arc:12,dex:18,str:12},['Rivers of Blood']).ok,true,'highest: a dealt weapon may need more');
assert.equal(check('qualityKnight',{...base,str:30,dex:25}).ok,true,'within 5');
assert.equal(check('qualityKnight',{...base,str:30,dex:24}).ok,false);
assert.equal(check('glassCannon',{...base,vig:30}).ok,true);
assert.equal(check('glassCannon',{...base,vig:31}).ok,false,'Vigor cap');
assert.equal(check('monsterHunter',{...base,str:30,fai:21}).ok,false,'Faith cap');
assert.equal(check('monsterHunter',{...base,str:30,fai:20,int:11}).ok,false,'no Intelligence');
assert.equal(check('pureGlintstone',{...base,int:60}).ok,true);
assert.match(app.run(`tcWretchStartText(TC_CHARACTERS.brute)`),/four levels, all four into Strength \(level 5, Strength 14\)/);
assert.equal(app.json(`tcStatRuleCheck({rules:{}},'chase',{str:99})`).ok,true,'no character, no rule');
// The live co-op save shape (no rules) is untouched by the check.
assert.equal(app.run(`tcCharacterFor({current:{}},'chase')`),null);
console.log('PASS tests/character-runs.cjs');
