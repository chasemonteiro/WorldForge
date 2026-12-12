// Remembrance weapons from Hewg, per player: each of you buys each one once,
// both may hold the same one in one fight, older purchases count, and
// Masterworks belong to a player. Synthetic states only.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.run(`
  var base=initialRunState({region:'Scadu Altus + Shadow Keep · DLC',severity:'standard',includeDlc:true});
  base.playerNames=['Chorg','Morg'];
  base.smithing=Object.assign(smithingData(base),{favor:40,acquired:TC_BELL_BEARINGS.map(b=>b.id)});
  base.history=[{name:'Starscourge Radahn'},{name:'Messmer the Impaler'}];
  var w='Spear of the Impaler';
  var m1=tcBuildShopPurchase(structuredClone(base),'a','remembrance','Morgan',{slot:'morgan',weapon:w});
  var c1=tcBuildShopPurchase(structuredClone(m1),'b','remembrance','Chase',{slot:'chase',weapon:w});
  var m2=tcBuildShopPurchase(structuredClone(c1),'c','remembrance','Morgan',{slot:'morgan',weapon:w});
`);
assert.ok(app.run('Boolean(m1)'),'Morgan buys it');
assert.deepEqual(app.json('smithingData(m1).remembranceBought'),{chase:[],morgan:['Spear of the Impaler']});
assert.equal(app.run("m1.smithing.shopLog.at(-1).slot"),'morgan','the log names whose purchase it was');
assert.ok(app.run('Boolean(c1)'),'Chase can buy the same weapon in the same fight');
assert.equal(app.run('c1.current.chase.name===w&&c1.current.morgan.name===w'),true,'both hold it');
assert.equal(app.run('m2'),null,'Morgan can’t buy it a second time');
// A later fight: still once each.
app.run(`var later=structuredClone(c1);later.current=newEncounter(later);later.current.remembranceSwaps=[];
  var c2=tcBuildShopPurchase(structuredClone(later),'d','remembrance','Chase',{slot:'chase',weapon:w});
  var c3=tcBuildShopPurchase(structuredClone(later),'e','remembrance','Chase',{slot:'chase',weapon:'Starscourge Greatsword'});`);
assert.equal(app.run('c2'),null,'once ever, not once per fight');
assert.ok(app.run('Boolean(c3)'),'other weapons are still for sale');
assert.deepEqual(app.json("tcRemembranceLeft(c3,'chase').map(x=>x.weapon)"),['Lion Greatbow']);
// Purchases from before this release count, read from the shop log.
app.run(`var old=structuredClone(base);old.smithing.shopLog=[{id:'z',item:'remembrance',cost:8,by:'Morgan',at:'2026-12-12T05:22:11.126Z',detail:'Morg: Great Stars → '+w}];
  var oldAgain=tcBuildShopPurchase(structuredClone(old),'f','remembrance','Morgan',{slot:'morgan',weapon:w});
  var oldChase=tcBuildShopPurchase(structuredClone(old),'g','remembrance','Chase',{slot:'chase',weapon:w});`);
assert.equal(app.run('oldAgain'),null,'an earlier purchase counts as that player’s one');
assert.ok(app.run('Boolean(oldChase)'),'and doesn’t count for the other player');
assert.match(app.run('tcShopMarkup?tcShopMarkup(base):""')||'',/Each of you can buy each one once|^$/);
// Masterworks are per player.
app.run(`var mw=structuredClone(c1);mw.smithing.masterworkCredits=2;
  var one=masterworkCurrent(mw,'morgan');var both=one&&masterworkCurrent(one,'chase');var dup=both&&masterworkCurrent(both,'chase');
  var legacy=structuredClone(base);legacy.smithing.masterworks=['Uchigatana'];`);
assert.ok(app.run('Boolean(one)&&Boolean(both)'),'each player Masterworks their own copy');
assert.equal(app.run('dup'),null,'but not the same player twice');
assert.equal(app.run('both.smithing.masterworkRecalls.filter(r=>r.weapon===w).length'),2);
assert.equal(app.run('both.smithing.masterworks.filter(n=>n===w).length'),1,'the name list stays unique');
assert.equal(app.run("tcMasterworkedBy(smithingData(legacy),'morgan','Uchigatana')&&tcMasterworkedBy(smithingData(legacy),'chase','Uchigatana')"),true,'old name-only Masterworks still count for both');
// Normalization keeps the lists.
assert.deepEqual(app.json('smithingData(tcNormalizeRunState(structuredClone(c1))).remembranceBought'),{chase:['Spear of the Impaler'],morgan:['Spear of the Impaler']});
console.log('Remembrance weapons per player: once each, shared fights, old purchases, per-player Masterworks PASS');
