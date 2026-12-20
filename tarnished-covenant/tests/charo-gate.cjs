// Charo's Hidden Grave (filed under Cerulean Coast) is only reachable past the
// Ancient Dragon-Man, so its fights wait for him. The same bosses elsewhere in
// the Lands Between are unaffected. Synthetic states only.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.run(`
  var base=initialRunState({region:'Limgrave + Stormveil',severity:'standard',includeDlc:true});
  base.region='Cerulean Coast · DLC';
  base.history=[{name:'Rellana, Twin Moon Knight',region:'Gravesite Plain · DLC'}];
  var charo=['Death Rite Bird','Lamenter','Tibia Mariner'];
  var before=availableRegionalBosses(base);
  var drawn=new Set();for(let i=0;i<400;i++){const t=chooseTarget(base);if(t?.name)drawn.add(t.name);}
  var after=structuredClone(base);after.history.unshift({name:'Ancient Dragon-Man',region:'Dragon’s Pit + Jagged Peak · DLC'});
  var opened=availableRegionalBosses(after);
  var limgrave=structuredClone(base);limgrave.region='Limgrave + Stormveil';
`);
assert.ok(app.json('before').length>0,'Cerulean still deals its own fights');
assert.deepEqual(app.json('before.filter(n=>charo.includes(n))'),[],'no Charo fight before the Dragon-Man');
assert.deepEqual(app.json('[...drawn].filter(n=>charo.includes(n))'),[],'chooseTarget never deals a Charo fight early');
assert.deepEqual(app.json('charo.filter(n=>opened.includes(n))').sort(),['Death Rite Bird','Lamenter','Tibia Mariner'],'all three open once he is beaten');
assert.ok(app.run("tcBossRandomAccessible(limgrave,'Tibia Mariner')"),'Limgrave’s Tibia Mariner is not gated');
assert.ok(!app.run("tcBossRandomAccessible(limgrave,'Lamenter','Cerulean Coast · DLC')"),'the region argument scopes the gate');
console.log('charo-gate: ok');
