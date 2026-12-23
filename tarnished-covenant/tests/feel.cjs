// Feel helpers (pages, sheets, haptics): the maths that decides whether a
// flick turns a page or closes a sheet. Gestures themselves are exercised in
// the sandbox (tools/sandbox/gestures.py) with real touch events.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
// Apple's projection: a 1000 px/s flick travels ~499px.
assert.equal(Math.round(app.run('tcProject(1000)')),499);
assert.equal(app.run('tcProject(0)'),0);
// Rubber band: follows less and less, never more than the drag.
const r=app.json('[tcRubber(50,390),tcRubber(200,390),tcRubber(1000,390)]');
assert.ok(r[0]<50&&r[1]<200&&r[2]<1000&&r[0]<r[1]&&r[1]<r[2]);
assert.ok(r[2]<390,'rubber band never travels a full page');
// Release speed from the last 100ms only.
assert.equal(Math.round(app.run("tcReleaseVelocity([{x:0,t:0},{x:10,t:500},{x:60,t:550},{x:110,t:600}],'x')")),1000);
assert.equal(app.run("tcReleaseVelocity([{x:5,t:0}],'x')"),0);
// Haptics only on the three taps that matter.
assert.equal(app.run('TC_HAPTIC_TAPS'),'.tc-world-clear-btn,#triggerChaos,#tcOpenLot,[data-quest-focus],[data-quest-boon]');
// Only bottom sheets with their own close button can be dragged away.
assert.equal(app.run('TC_SHEET_CLOSE'),'[data-pick-close],[data-smith-action="close-contract"],#closeAppeal');
console.log('feel: ok');
