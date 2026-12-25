// Chaos and Rite looks (v2.12): the Frenzied Seal and the Constellation.
// Markup only; synthetic states.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.run(`var s=initialRunState({region:'Limgrave + Stormveil',severity:'standard',includeDlc:false,playerNames:['Chorg','Morg']});`);
const has=(expr,re,msg)=>assert.match(app.run(expr),re,msg);
const lacks=(expr,re,msg)=>assert.doesNotMatch(app.run(expr),re,msg);

// Sealed: the seal is the #triggerChaos button, with the trigger above it.
app.run(`s.current.chaosTriggered=false;`);
has('tcMadnessPanelMarkup(s)',/data-state="sealed"/);
has('tcMadnessPanelMarkup(s)',/id="triggerChaos"/,'the seal keeps the id the haptic tick and tests look for');
has('tcMadnessPanelMarkup(s)',/class="tc-madness-body"/,'the Chaos timer still has a place to sit');
// Broken: the decree, and no seal to press again.
app.run(`s.current.chaosTriggered=true;s.current.chaosConsequence='PRE-2016 COMBAT DESIGN: no jumping and no weapon skills until victory or wipe.';`);
has('tcMadnessPanelMarkup(s)',/data-state="broken"/);
lacks('tcMadnessPanelMarkup(s)',/triggerChaos/);
has('tcMadnessPanelMarkup(s)',/Pre-2016 Combat Design/,'the decree name in title case');
has('tcMadnessPanelMarkup(s)',/>No jumping and no weapon skills until victory or wipe\.</,'the name is not repeated in front of the decree');
assert.equal(app.run(`tcDecreeBody('DOUBLE DECREE — X: a. SECOND DECREE — Y: b.','X')`),'DOUBLE DECREE — X: a. SECOND DECREE — Y: b.','a double decree is shown whole');
assert.equal(app.run(`tcChaosQuip({id:'abc'},'X')`),app.run(`tcChaosQuip({id:'abc'},'X')`),'the quip does not change between renders');

// The Rite: three, five or seven stars, the same sky every time for one Rite.
for(const [tier,n] of [['Minor',3],['True',5],['Grand',7]]){
  app.run(`s.current.weirdness={name:'Pottery Degree',text:'Land three different pot types.',tier:'${tier}',favor:1};`);
  const m=app.run('tcStarsMarkup(s,false)');
  assert.equal((m.match(/class="tc-shard"/g)||[]).length,n,`${tier} Rite has ${n} shards`);
  assert.equal((m.match(/class="tc-shard-glow"/g)||[]).length,n);
  assert.match(m,new RegExp(`data-tier="${tier}"`));
}
assert.equal(app.run(`JSON.stringify(tcConstellation('Pottery Degree',7))`),app.run(`JSON.stringify(tcConstellation('Pottery Degree',7))`),'seeded by name');
assert.notEqual(app.run(`tcConstellation('Pottery Degree',5).d`),app.run(`tcConstellation('Living Off The Land',5).d`),'different Rites, different skies');
app.run(`s.current.weirdness={name:'Odd',text:'x',tier:'Unknown'};`);
has('tcStarsMarkup(s,false)',/data-tier="True"/,'an unknown rank draws as True');
has('tcStarsMarkup(s,true)',/class="tc-stars drawing"/);
lacks('tcStarsMarkup(s,false)',/drawing/);
// v2.12.3: the fire draws the Flame-born eye, closed on the seal, and melts the seal.
lacks('tcMadnessSealSvg(false)',/<path/,'the texture seal has only its rings');
has('tcMadnessSealSvg()',/<path/,'the button seal still draws its eye where WebGL is off');
has('TC_FIRE_FS',/uniform float sm;/);
has('TC_FIRE_FS',/if\(eo<\.001\)\{/,'the closed eye shows only until the eye opens');
assert.ok(Number(app.run('TC_SEAL_EYE_MS'))<Number(app.run('TC_SEAL_MELT_MS')),'the eye opens while the seal is still melting');
// v2.13: Glintstone Shards turn the same way every time for one Rite.
app.run(`s.current.weirdness={name:'Pottery Degree',text:'x',tier:'Grand',favor:2};`);
assert.equal(app.run('tcStarsMarkup(s,false)'),app.run('tcStarsMarkup(s,false)'),'the same Rite draws the same shards');
has('tcStarsMarkup(s,false)',/id="tcShardGlow"/);
has('tcStarsMarkup(s,false)',/class="tc-stars-shimmer"/);
console.log('chaos and rite looks: ok');
