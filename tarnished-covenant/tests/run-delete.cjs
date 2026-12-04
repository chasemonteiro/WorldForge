// Deleting a Covenant: the slot guard only lets a delete reach the run open in
// this slot, never the other slot's run; a failed load asks whether the room
// was deleted; local deletes drop only that run's archives.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.run(`
  var calls=[];
  var fake={mode:'shared',
    async updateRun(){throw new Error('Not a member of this Covenant');},
    async restartRun(){return {success:true};},async createRun(){return {};},async joinRun(){return {};},
    async getRun(id){throw new Error('not found '+id);},
    async deleteRun(id,rev){calls.push(['delete',id,rev]);return {success:true,id};},
    async runDeleted(id){calls.push(['asked',id]);return {deleted:false};}};
  var guarded=tcGuardBackend(fake);
  backend=guarded;
  tcActiveSlot='coop';
  run={id:'coop-1',revision:9,state:initialRunState({region:'Limgrave + Stormveil',severity:'standard',includeDlc:true})};
  localStorage.setItem(TC_SOLO_SESSION_KEY,JSON.stringify({runId:'solo-1'}));
  var results={};
`);
const r=async js=>JSON.parse(await app.run(`(async()=>{try{return JSON.stringify(await ${js});}catch(e){return JSON.stringify('ERR '+e.message);}})()`));
(async()=>{
  assert.deepEqual(await r("guarded.deleteRun('coop-1',9)"),{success:true,id:'coop-1'},'the open run can be deleted');
  assert.match(await r("guarded.deleteRun('solo-1',9)"),/^ERR .*protect your other run/,'never the other slot');
  assert.match(await r("guarded.deleteRun('someone-else',9)"),/^ERR .*protect/,'never a run that is not open');
  app.run("run=null;");
  assert.match(await r("guarded.deleteRun('coop-1',9)"),/^ERR .*protect/,'nothing open, nothing deleted');
  assert.deepEqual(app.json('calls.filter(c=>c[0]==="delete")'),[['delete','coop-1',9]],'only one delete reached the server');
  await r("guarded.getRun('coop-1')");await new Promise(res=>setTimeout(res,20));
  assert.ok(app.json('calls').some(c=>c[0]==='asked'&&c[1]==='coop-1'),'a failed load asks whether the room was deleted');
  assert.equal(app.run("localStorage.getItem(TC_SOLO_SESSION_KEY)!==null"),true,'a "not deleted" answer forgets nothing');
  app.run(`localStorage.setItem(TC_LOCAL_ARCHIVE_KEY,JSON.stringify([{id:'a',run_id:'r1'},{id:'b',run_id:'r2'},{id:'c',run_id:'r1'}]));tcLocalArchiveDropRun('r1');`);
  assert.deepEqual(app.json("tcLocalArchives().map(a=>a.id)"),['b'],'local delete drops only that run’s archives');
  app.run("tcLocalArchiveDrop('b');");
  assert.deepEqual(app.json("tcLocalArchives()"),[]);
  console.log('PASS tests/run-delete.cjs');
})().catch(e=>{console.error(e);process.exit(1);});
