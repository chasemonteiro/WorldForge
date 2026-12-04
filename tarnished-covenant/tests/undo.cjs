// Undo: the local backend puts back exactly the version the latest save
// replaced, refuses when a newer save exists, undoes an undo, and the slot
// guard keeps undo on the run open in this slot.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.run(`
  var local=createLocalBackend();
  var base=initialRunState({region:'Limgrave + Stormveil',severity:'standard',includeDlc:true});
  var step=(s,label)=>{const n=structuredClone(s);n.lastAction=label;return n;};
`);
const r=async js=>JSON.parse(await app.run(`(async()=>{try{return JSON.stringify(await ${js});}catch(e){return JSON.stringify('ERR '+e.message);}})()`));
(async()=>{
  const created=await r("local.createRun('Chase',step(base,'start'))");
  app.run(`var id=${JSON.stringify(created.id)};`);
  assert.match(await r("local.undoLastSave(id,0)"),/^ERR Nothing to undo/,'nothing to undo before any save');
  await r("local.updateRun(id,0,step(base,'filed Ralva'))");
  await r("local.updateRun(id,1,step(base,'sold a Kill'))");
  assert.equal((await r("local.undoLastSave(id,1)")).success,false,'a newer save blocks the undo');
  const undone=await r("local.undoLastSave(id,2)");
  assert.deepEqual([undone.success,undone.revision,undone.state.lastAction],[true,3,'filed Ralva'],'undo restores the version the last save replaced, as a new revision');
  const back=await r("local.undoLastSave(id,3)");
  assert.deepEqual([back.success,back.revision,back.state.lastAction],[true,4,'sold a Kill'],'undoing the undo puts the action back');
  // Slot guard.
  app.run(`
    var calls=[];
    var fake={mode:'shared',async updateRun(){return {success:true};},async restartRun(){return {success:true};},async createRun(){return {};},async joinRun(){return {};},async getRun(){return null;},
      async undoLastSave(id,rev){calls.push([id,rev]);return {success:true,state:run.state,revision:rev+1};}};
    var guarded=tcGuardBackend(fake);
    tcActiveSlot='coop';run={id:'coop-1',revision:9,state:base};
    localStorage.setItem(TC_SOLO_SESSION_KEY,JSON.stringify({runId:'solo-1'}));
  `);
  assert.equal((await r("guarded.undoLastSave('coop-1',9)")).success,true);
  assert.match(await r("guarded.undoLastSave('solo-1',9)"),/^ERR .*protect your other run/);
  assert.deepEqual(app.json('calls'),[['coop-1',9]],'only the open run reached the server');
  console.log('PASS tests/undo.cjs');
})().catch(e=>{console.error(e);process.exit(1);});
