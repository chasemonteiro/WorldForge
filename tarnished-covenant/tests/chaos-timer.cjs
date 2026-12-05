// Chaos timers: which triggers and decrees get a countdown (15 s or more),
// the duration read from the wording, and that nothing is saved to the run.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
const ms=text=>app.run(`tcTimerMs(${JSON.stringify(text)})`);
assert.equal(ms('30 SECONDS AFTER THE FIRST PLAYER DAMAGES THE BOSS'),30000);
assert.equal(ms('60 SECONDS AFTER THE FIRST PLAYER DAMAGES THE BOSS'),60000);
assert.equal(ms('WHEN THE FIGHT REACHES THREE MINUTES'),180000);
assert.equal(ms('POTION PROHIBITION: nobody may heal for 20 seconds.'),20000);
assert.equal(ms('STARVING TARNISHED: no healing of any kind for 45 seconds.'),45000);
assert.equal(ms('THE LONG WAIT: for 20 seconds, after either player dodges they must wait three seconds before attacking.'),20000,'the first long stretch wins');
assert.equal(ms('BOARD MEETING: both players stop attacking for ten seconds.'),0,'ten seconds: count it out loud');
assert.equal(ms('STAND THERE: both players stop moving for five seconds.'),0);
assert.equal(ms('THE HOLLOW BARGAIN: each player may ignore exactly one later 30-second healing restriction this attempt.'),0,'a 30-second restriction is not a countdown');
assert.equal(ms('WHEN THE BOSS REACHES 50% HEALTH'),0);
const triggers=app.json('chaosTriggers').filter(t=>ms(t)>0);
assert.deepEqual(triggers,['30 SECONDS AFTER THE FIRST PLAYER DAMAGES THE BOSS','60 SECONDS AFTER THE FIRST PLAYER DAMAGES THE BOSS','WHEN THE FIGHT REACHES THREE MINUTES']);
assert.equal(app.run('tcTimerClock(180000)'),'3:00');
assert.equal(app.run('tcTimerClock(29001)'),'0:30');
// Spec follows the seal: the trigger before it breaks, the decree after.
app.run(`var s=initialRunState({region:'Limgrave + Stormveil',severity:'standard',includeDlc:true});
  s.current.chaosTrigger='WHEN THE FIGHT REACHES THREE MINUTES';var before=JSON.stringify(s);
  var spec=tcChaosTimerSpec(s);var markup=tcTimerMarkup(spec);
  var t=structuredClone(s);t.current.chaosTriggered=true;t.current.chaosConsequence='POTION PROHIBITION: nobody may heal for 20 seconds.';var spec2=tcChaosTimerSpec(t);
  var u=structuredClone(t);u.current.chaosConsequence='STAND THERE: both players stop moving for five seconds.';`);
assert.equal(app.run('spec.phase'),'trigger');assert.equal(app.run('spec.ms'),180000);
assert.match(app.run('spec.hint'),/fight begins/);
assert.match(app.run('markup'),/3:00[\s\S]*Start/);
assert.equal(app.run('spec2.phase'),'decree');assert.equal(app.run('spec2.ms'),20000);
assert.equal(app.run('tcChaosTimerSpec(u)'),null,'short decrees get no timer');
assert.equal(app.run('JSON.stringify(s)'),app.run('before'),'reading a timer never touches the run');
console.log('Chaos timers: 15 s+ triggers and decrees, wording, seal phases, nothing saved PASS');
