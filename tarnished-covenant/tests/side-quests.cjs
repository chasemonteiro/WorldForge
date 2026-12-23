// Side quests: offers, taking, rerolling, finishing (Favor), Ordeal reward
// picks, dropping, and region travel ending open quests. Synthetic states.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.run(`
  var s=initialRunState({region:'Cerulean Coast · DLC',severity:'standard',includeDlc:true,playerNames:['Chorg','Morg']});
  s.createdBy='test';
  s.history=[{name:'Dancer of Ranah',region:'Cerulean Coast · DLC'},{name:'Rellana',region:'Gravesite Plain · DLC'}];
  var offersA=tcQuestOffers(s,'chase').map(q=>q.id),offersB=tcQuestOffers(s,'morgan').map(q=>q.id);
`);
const all=app.json("tcQuestsForRegion('Cerulean Coast · DLC').map(q=>q.id)");
assert.equal(all.length,13,'13 Cerulean quests');
const a=app.json('offersA');
assert.equal(a.length,3);
assert.deepEqual(app.json("tcQuestOffers(s,'chase').map(q=>q.tier)"),['errand','labor','ordeal'],'one of each tier, easiest first');
assert.deepEqual(app.json("tcQuestOffers(s,'chase').map(q=>q.id)"),a,'offers are stable without a save');
// Taking one.
app.run(`var t=tcBuildTakeQuest(s,'chase',offersA[1],'Chase');`);
assert.equal(app.run("t.sideQuests.active.chase.id"),a[1]);
assert.deepEqual(app.json("tcQuestOffers(t,'chase')"),[],'holding a quest: no offers');
assert.ok(!app.json("tcQuestOffers(t,'morgan').map(q=>q.id)").includes(a[1]),'partner is not offered the quest you hold');
assert.equal(app.run("tcBuildTakeQuest(t,'chase',offersA[0],'Chase')"),null,'only one quest at a time');
assert.equal(app.run("tcBuildTakeQuest(s,'chase','AW-E1','Chase')"),null,'not a quest from another region');
// Finishing a Labor pays 3 Favor.
app.run(`var f0=smithingData(t).favor;var f=tcBuildFinishQuest(t,'chase','Chase');`);
assert.equal(app.run('smithingData(f).favor-f0'),3);
assert.equal(app.run('f.sideQuests.active.chase'),null);
assert.equal(app.run('f.sideQuests.log[0].outcome'),'done');
assert.ok(!app.json("tcQuestOffers(f,'chase').map(q=>q.id)").includes(a[1]),'a finished quest is not offered again');
// Reroll: once per region.
app.run(`var r=tcBuildRerollQuests(s,'chase','Chase');`);
assert.notDeepEqual(app.json("tcQuestOffers(r,'chase').map(q=>q.id)"),a,'reroll changes the offers');
assert.equal(app.run("tcBuildRerollQuests(r,'chase','Chase')"),null,'only one reroll per region');
// New offers after a fight in the region.
app.run(`var g=structuredClone(s);g.history.unshift({name:'Metyr',region:'Cerulean Coast · DLC'});`);
assert.notDeepEqual(app.json("tcQuestOffers(g,'chase').map(q=>q.id)"),a,'a boss fight brings new offers');
// Ordeal: three rewards drawn and saved, pick one, its deltas apply.
app.run(`
  var o=tcBuildTakeQuest(s,'chase',offersA[2],'Chase');
  var cands=tcOrdealCandidates(o);
  var oc=tcBuildClaimOrdeal(o,'chase','Chase',cands);
  var before=structuredClone(smithingData(oc));
  var op=tcBuildPickOrdeal(oc,'chase','Chase',1);
  var after=smithingData(op);
`);
assert.equal(app.run('cands.length'),3);
assert.equal(app.run("tcBuildFinishQuest(o,'chase','Chase')"),null,'an Ordeal pays a reward pick, not Favor');
assert.equal(app.run('oc.sideQuests.active.chase.claim.candidates.length'),3);
assert.equal(app.run("tcBuildClaimOrdeal(oc,'chase','Chase',cands)"),null,'rewards are drawn once');
for(const [k,v] of Object.entries(app.json('cands[1].deltas')))assert.equal(app.run(`after['${k}']-before['${k}']`),v,`delta ${k}`);
assert.equal(app.run('op.sideQuests.log.at(-1).reward'),app.run('cands[1].reward.label'));
// Dropping is free and logged.
app.run(`var d=tcBuildDropQuest(t,'chase','Chase');`);
assert.equal(app.run('d.sideQuests.active.chase'),null);
assert.equal(app.run('smithingData(d).favor'),app.run('smithingData(t).favor'));
assert.equal(app.run('d.sideQuests.log.at(-1).outcome'),'dropped');
// Leaving the region ends open quests.
app.run(`var both=tcBuildTakeQuest(t,'morgan',tcQuestOffers(t,'morgan')[0].id,'Morgan');var moved=startNextRegion(both,'Chase','Abyssal Woods · DLC');`);
assert.equal(app.run('moved.sideQuests.active.chase'),null);
assert.equal(app.run('moved.sideQuests.active.morgan'),null);
assert.deepEqual(app.json("moved.sideQuests.log.map(e=>e.outcome)"),['left','left']);
assert.equal(app.run("tcQuestOffers(moved,'chase').length"),3,'the new region has its own offers');
// Solo: one player.
assert.deepEqual(app.json("tcQuestSlots({mode:'solo'})"),['chase']);
// Data: every quest has a known tier and a task.
assert.ok(app.run("TC_QUESTS.quests.every(q=>TC_QUEST_TIERS[q.tier]&&q.task&&q.title&&q.region)"));
console.log('side-quests: ok');
