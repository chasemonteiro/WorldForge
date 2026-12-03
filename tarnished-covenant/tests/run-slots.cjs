// Two save slots and solo play. Synthetic states and a fake backend only.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.loadBuild();

// Co-op states are exactly as before: no mode label.
app.run(`
  tcActiveSlot='coop';
  var coopState=initialRunState({region:'Limgrave + Stormveil',severity:'cursed',playerNames:['A','B']});
  tcActiveSlot='solo';
  var soloState=initialRunState({region:'Limgrave + Stormveil',severity:'cursed',playerNames:['C','C']});
  var soloTravel=startNextRegion(soloState,'Chase','Weeping Peninsula');
  tcActiveSlot='coop';
  var coopTravel=startNextRegion(coopState,'Chase','Weeping Peninsula');
`);
assert.equal(app.run('coopState.mode'),undefined,'a co-op run carries no mode label');
assert.equal(app.run('soloState.mode'),'solo','a run started in the solo slot is labelled solo');
assert.equal(app.run('soloTravel.mode'),'solo','the label survives region travel');
assert.equal(app.run('coopTravel.mode'),undefined,'co-op travel stays unlabelled');

// The guard: every write is checked against the active slot.
app.run(`
  var sent=[];
  var fake={mode:'shared',warning:'',
    async createRun(n,s){sent.push(['create',s.mode||'coop']);return {id:'new',joinCode:'X',state:s,revision:0};},
    async joinRun(code){sent.push(['join',code]);return code==='SOLO01'?{id:'solo-1',state:soloState,revision:1}:{id:'coop-1',state:coopState,revision:1};},
    async getRun(){return null;},
    async updateRun(id,rev,s){sent.push(['update',id,s.mode||'coop']);return {success:true,id,state:s,revision:rev+1};},
    async restartRun(id,rev,s){sent.push(['restart',id,s.mode||'coop']);return {success:true,id,state:s,revision:rev+1};},
    subscribe(){return ()=>{};}};
  tcGuardBackend(fake);
  localStorage.setItem('tarnished-covenant-session-v1',JSON.stringify({runId:'coop-1',joinCode:'K3G7MY',displayName:'Chase'}));
  localStorage.setItem('tarnished-covenant-solo-session-v1',JSON.stringify({runId:'solo-1',joinCode:'SOLO01',displayName:'Chase'}));
  var outcome=async(fn)=>{try{await fn();return 'sent';}catch(e){return 'blocked';}};
  var results={};
  (async()=>{
    tcActiveSlot='coop';run={id:'coop-1',state:coopState,revision:5};
    results.coopToCoop=await outcome(()=>fake.updateRun('coop-1',5,structuredClone(coopState)));
    results.soloStateToCoop=await outcome(()=>fake.updateRun('coop-1',5,structuredClone(soloState)));
    results.coopToSoloRoom=await outcome(()=>fake.updateRun('solo-1',5,structuredClone(coopState)));
    results.joinSoloAsCoop=await outcome(()=>fake.joinRun('SOLO01'));
    results.createSoloInCoop=await outcome(()=>fake.createRun('Chase',structuredClone(soloState)));
    tcActiveSlot='solo';run={id:'solo-1',state:soloState,revision:2};
    results.soloToSolo=await outcome(()=>fake.updateRun('solo-1',2,structuredClone(soloState)));
    results.soloToCoopRoom=await outcome(()=>fake.updateRun('coop-1',2,structuredClone(soloState)));
    results.coopStateToSolo=await outcome(()=>fake.updateRun('solo-1',2,structuredClone(coopState)));
    results.restartSoloAsCoop=await outcome(()=>fake.restartRun('solo-1',2,structuredClone(coopState)));
    results.restartSolo=await outcome(()=>fake.restartRun('solo-1',2,structuredClone(soloState)));
    // A solo slot with the co-op run somehow loaded may not save anywhere.
    run={id:'coop-1',state:coopState,revision:5};
    results.wrongRunLoaded=await outcome(()=>fake.updateRun('coop-1',5,structuredClone(soloState)));
    tcActiveSlot='coop';run=null;
    results.done=true;
  })();
`);
app.drain?.();
const wait=()=>new Promise(r=>setTimeout(r,20));
(async()=>{
  for(let i=0;i<50&&!app.run('results.done');i++)await wait();
  const r=JSON.parse(app.run('JSON.stringify(results)'));
  assert.equal(r.coopToCoop,'sent','co-op saves to the co-op room as always');
  assert.equal(r.soloToSolo,'sent','solo saves to the solo room');
  assert.equal(r.restartSolo,'sent','a solo run can begin anew');
  for(const k of ['soloStateToCoop','coopToSoloRoom','joinSoloAsCoop','createSoloInCoop','soloToCoopRoom','coopStateToSolo','restartSoloAsCoop','wrongRunLoaded'])assert.equal(r[k],'blocked',`blocked: ${k}`);
  const sent=JSON.parse(app.run('JSON.stringify(sent)'));
  assert.equal(sent.filter(x=>x[0]==='update'&&x[1]==='coop-1'&&x[2]!=='coop').length,0,'no solo state ever reached the co-op room');
  assert.equal(sent.filter(x=>x[0]==='update'&&x[1]==='coop-1').length,1,'the co-op room got exactly the one co-op save');

  // Sessions: the solo slot never touches the co-op key.
  app.run(`tcActiveSlot='solo';saveSession({runId:'solo-2',joinCode:'S2',displayName:'Chase'});clearSession();tcActiveSlot='coop';`);
  assert.equal(JSON.parse(app.run(`localStorage.getItem('tarnished-covenant-session-v1')`)).runId,'coop-1','co-op session untouched by solo saves and clears');

  // Solo rules.
  app.run(`
    tcActiveSlot='solo';run={id:'solo-1',state:soloState,revision:2};
    var picks=new Set();for(let i=0;i<400;i++)picks.add(tcPickEscalatingChaos(soloState,2));
    var triggers=new Set();for(let i=0;i<300;i++)triggers.add(tcPickChaosTrigger(soloState));
    var scope=targetScope();
    var oneClear=tcBothWorldsCleared({worldClears:['chase']});
    tcActiveSlot='coop';run={id:'coop-1',state:coopState,revision:5};
    var coopOneClear=tcBothWorldsCleared({worldClears:['chase']});
    var coopScopes=new Set();for(let i=0;i<60;i++)coopScopes.add(targetScope().label);
    run=null;
  `);
  assert.equal(app.run('[...picks].some(tcSoloNeedsTwo)'),false,'solo never deals a two-person Chaos decree');
  assert.equal(app.run('[...triggers].some(tcSoloNeedsTwo)'),false,'solo never deals a two-person Chaos trigger');
  assert.equal(app.run('scope.label'),'CHASE','solo penalties land on you');
  assert.equal(app.run('oneClear'),true,'solo needs one world clear');
  assert.equal(app.run('coopOneClear'),false,'co-op still needs both worlds');
  assert.equal(app.run('coopScopes.size>1'),true,'co-op penalties still pick either player');
  assert.equal(app.run(`tcSoloWords('ROLLING BLACKOUT: neither player may roll for 15 seconds.')`),'ROLLING BLACKOUT: you may not roll for 15 seconds.');
  assert.equal(app.run(`tcSoloWords('WHEN EITHER PLAYER DRINKS ANY FLASK')`),'WHEN YOU DRINK ANY FLASK');
  assert.equal(app.run(`tcSoloWords('Both players must turn on a Lantern before the first attack.')`),'You must turn on a Lantern before the first attack.');
  console.log('PASS tests/run-slots.cjs');
})().catch(e=>{console.error(e);process.exit(1);});
