// Amending a Rite or a Chaos decree always changes it, even when the
// eligible pool is tiny, and never hands back a card amended away earlier
// in the same fight. Synthetic states only.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.run(`
  var base=initialRunState({region:'Scadu Altus + Shadow Keep · DLC',severity:'standard',includeDlc:true});
  // Leave only four Grand rites eligible: recent history covers the rest by
  // name, the way a long run does.
  var grand=weirdness.filter(w=>tcTierRank(riteMeta(w).tier)===3);
  var keep=['The Long Introduction','Talisman Teetotaler','Deep Dish','Panacea'];
  base.history=grand.filter(w=>!keep.includes(w[0])).slice(0,12).map(w=>({oddRite:{name:w[0],text:w[1],tier:'Grand'}}));
  var w0=grand.find(w=>w[0]==='Deep Dish');
  base.current.weirdness={name:w0[0],text:w0[1],...riteMeta(w0)};
  var sameRite=0,backRite=0;
  for(let i=0;i<500;i++){
    const a=rerollWeirdness(base,'A');if(a.current.weirdness.name==='Deep Dish')sameRite++;
    const b=rerollWeirdness(a,'B');if(b.current.weirdness.name===a.current.weirdness.name||b.current.weirdness.name==='Deep Dish')backRite++;
  }
  var one=rerollWeirdness(base,'A');
  var t=structuredClone(base);t.current.chaosTriggered=false;var sameTrig=0;
  for(let i=0;i<500;i++)if(rerollChaos(t,'A').current.chaosTrigger===t.current.chaosTrigger)sameTrig++;
  var u=structuredClone(base);u.current.chaosTriggered=true;u.current.chaosConsequence=TC_CHAOS_LATE[0];var sameCons=0;
  for(let i=0;i<500;i++)if(rerollChaos(u,'A').current.chaosConsequence===TC_CHAOS_LATE[0])sameCons++;
`);
assert.equal(app.run('sameRite'),0,'an amended Rite is never the same Rite');
assert.equal(app.run('backRite'),0,'a second amend never returns to an earlier Rite of this fight');
assert.equal(app.run('one.current.weirdness.tier'),'Grand','the replacement is no easier');
assert.deepEqual(app.json('one.current.amendedRites'),['Deep Dish']);
assert.equal(app.run('sameTrig'),0,'an amended Chaos trigger always changes');
assert.equal(app.run('sameCons'),0,'an amended Chaos decree always changes');
console.log('amend-always-new: ok');
