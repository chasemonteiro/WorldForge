// Hewg buys back: half price (rounded down), shop documents only, only while
// the Surplus is open, never more than held, each sale recorded once.
// Synthetic states only; no room is opened.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.run(`
  var base=initialRunState({region:'Scadu Altus + Shadow Keep · DLC',severity:'standard',includeDlc:true});
  base.smithing=Object.assign(smithingData(base),{favor:3,acquired:TC_BELL_BEARINGS.map(b=>b.id),freeBossKills:6,appealWaivers:3,riteRefreshes:4,chaosRefreshes:3,jointAppeals:2,clemencies:1,bossVetoes:5,blankAmendments:9,erdtreeWrits:4,masterworkCredits:2});
  var two=tcBuildShopSale(structuredClone(base),'s1','freeboss',2,'Chase');
  var again=tcBuildShopSale(two,'s1','freeboss',1,'Chase');
  var rite=tcBuildShopSale(structuredClone(base),'s2','rite',4,'Morgan');
  var locked=structuredClone(base);locked.smithing.acquired=locked.smithing.acquired.slice(1);
  var busy=structuredClone(base);busy.sharedRewardDraw={id:'x',count:1};
  var normalized=tcNormalizeRunState(structuredClone(two));
  var moved=startNextRegion(structuredClone(two),'Chase','Cerulean Coast · DLC');
`);
assert.deepEqual(app.json("['appeal','clemency','joint','chaos','rite','freeboss'].map(tcBuybackPrice)"),[2,2,3,1,1,4],'half the shop price, rounded down');
assert.deepEqual(app.json("['masterwork','remembrance','draw','veto','blank','writ','nope','__proto__'].map(tcBuybackPrice)"),[0,0,0,0,0,0,0,0],'only shop documents are bought back');
assert.equal(app.run('two.smithing.favor'),11,'2 Sanctioned Kills pay 8');
assert.equal(app.run('two.smithing.freeBossKills'),4);
assert.equal(app.run('two.smithing.appealWaivers'),3,'nothing else changes');
assert.equal(app.run('two.smithing.bossVetoes'),5);
assert.deepEqual(app.json('[two.smithing.shopLog.at(-1).sold,two.smithing.shopLog.at(-1).pay,two.smithing.shopLog.at(-1).cost,two.smithing.shopLog.at(-1).detail]'),[2,8,0,'2 Sanctioned Boss Kills']);
assert.match(app.run('two.lastAction'),/sold 2 Sanctioned Boss Kills back to Hewg for 8 Favor/);
assert.equal(app.run('again'),null,'the same sale id never pays twice');
assert.equal(app.run('rite.smithing.riteRefreshes'),0,'can sell every one held');
assert.equal(app.run('rite.smithing.favor'),7);
assert.equal(app.run("tcBuildShopSale(structuredClone(base),'s3','rite',5,'Chase')"),null,'never more than held');
assert.equal(app.run("tcBuildShopSale(structuredClone(base),'s3','rite',0,'Chase')"),null);
assert.equal(app.run("tcBuildShopSale(structuredClone(base),'s3','rite',1.5,'Chase')"),null);
assert.equal(app.run("tcBuildShopSale(structuredClone(base),'s3','masterwork',1,'Chase')"),null,'no Masterwork credits');
assert.equal(app.run("tcBuildShopSale(locked,'s3','rite',1,'Chase')"),null,'closed shop buys nothing');
assert.equal(app.run("tcBuildShopSale(busy,'s3','rite',1,'Chase')"),null,'waits for a shared reward');
assert.equal(app.run('normalized.smithing.shopLog.at(-1).sold'),2,'sale record survives normalization');
assert.deepEqual(app.json('[moved.smithing.favor,moved.smithing.freeBossKills,moved.smithing.shopLog.length]'),[11,4,1],'and region travel');
assert.match(app.run("tcShopLogLine(two.smithing.shopLog.at(-1),two)"),/ sold 2 Sanctioned Boss Kills back for 8 Favor\.$/,'log line names a sale');
assert.match(app.run("tcShopLogLine({by:'Morgan',item:'appeal',detail:'Appeal Waiver',cost:4},two)"),/ bought Appeal Waiver for 4 Favor\.$/,'and a purchase');
console.log('PASS tests/hewg-buyback.cjs');
