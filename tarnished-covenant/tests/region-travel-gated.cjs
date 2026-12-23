// Travel into a region whose own weapons are gated behind its bosses must
// still arm both players: the first encounter is rolled against the run's
// real history and cleared regions (v2.10.1). Synthetic state.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.run(`
  var s=initialRunState({region:'Cerulean Coast · DLC',severity:'standard',includeDlc:true});
  s.clearedRegions=['Limgrave + Stormveil','Liurnia of the Lakes','Gravesite Plain · DLC','Scadu Altus + Shadow Keep · DLC'];
  s.history=[{name:'Ancient Dragon-Man',region:'Dragon’s Pit + Jagged Peak · DLC'},{name:'Rellana, Twin Moon Knight',region:'Gravesite Plain · DLC',exit:true}];
  var out=[];
  for(let i=0;i<20;i++){const n=startNextRegion(s,'Chase','Dragon’s Pit + Jagged Peak · DLC');out.push([n.region,n.current.chase.name,n.current.morgan.name]);}
`);
const rolls=app.json('out');
assert.equal(rolls.length,20,'travel into Dragon’s Pit + Jagged Peak never throws');
for(const [region,a,b] of rolls){assert.equal(region,'Dragon’s Pit + Jagged Peak · DLC');assert.ok(a&&b&&a!==b,'two different weapons');}
// A brand-new Covenant is unaffected.
app.run(`var fresh=initialRunState({region:'Limgrave + Stormveil',severity:'standard'});`);
assert.equal(app.run('fresh.history.length'),0);
assert.equal(app.run('fresh.clearedRegions.length'),0);
console.log('region-travel-gated: ok');
