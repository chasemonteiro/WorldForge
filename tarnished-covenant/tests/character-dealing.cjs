// Character runs, stage 2: the reach table, dealing across regions from a
// shuffle bag, boss gates, pickup regions, fetching trips (fail, fetch, the
// free Appeal), the Dossier tally, and that other runs are dealt as before.
// Synthetic states only.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
const reach=expr=>app.json(`tcReachableRegions(${expr})`);

app.run(`
  var fresh=initialRunState({region:'Limgrave + Stormveil',severity:'standard',includeDlc:true,rules:{theme:{kind:'character',chase:'brute',morgan:'marksman'}}});
  var kill=(s,name,region)=>{s.history.unshift({name,region:region||s.region,chaseWeapon:'',morganWeapon:''});return s;};
`);
// Reach: game access, agreed with the players.
assert.deepEqual(reach('fresh'),['Limgrave + Stormveil','Weeping Peninsula','Caelid'],'a fresh run reaches the open south and Caelid');
app.run(`var s1=kill(structuredClone(fresh),'Godrick the Grafted');`);
assert.ok(reach('s1').includes('Liurnia of the Lakes'),'Godrick opens Liurnia');
assert.ok(!reach('s1').includes('Altus Plateau + Leyndell'),'one Great Rune is not enough for Altus');
app.run(`kill(s1,'Starscourge Radahn','Caelid');`);
for(const r of ['Altus Plateau + Leyndell','Mt. Gelmir','Siofra River + Nokron','Deeproot Depths'])assert.ok(reach('s1').includes(r),`${r} after two Great Runes and Radahn`);
for(const r of ['Mountaintops of the Giants','Mohgwyn Palace','Lake of Rot + Grand Cloister','Gravesite Plain · DLC'])assert.ok(!reach('s1').includes(r),`${r} not yet`);
app.run(`kill(s1,'Morgott, the Omen King','Altus Plateau + Leyndell');kill(s1,'Mohg, Lord of Blood','Mohgwyn Palace');`);
for(const r of ['Mountaintops of the Giants','Mohgwyn Palace','Gravesite Plain · DLC','Cerulean Coast · DLC','Dragon’s Pit + Jagged Peak · DLC'])assert.ok(reach('s1').includes(r),`${r} once open`);
for(const r of ['Miquella’s Haligtree','Crumbling Farum Azula','Scadu Altus + Shadow Keep · DLC','Ancient Ruins of Rauh · DLC','Enir-Ilim · DLC','Leyndell, Ashen Capital','The Erdtree'])assert.ok(!reach('s1').includes(r),`${r} still closed`);
app.run(`var noDlc=structuredClone(s1);noDlc.includeDlc=false;`);
assert.ok(!reach('noDlc').some(r=>r.includes('· DLC')),'no DLC regions without the DLC');
app.run(`kill(s1,'Commander Niall','Mountaintops of the Giants');kill(s1,'Fire Giant','Mountaintops of the Giants');kill(s1,'Rellana, Twin Moon Knight','Gravesite Plain · DLC');kill(s1,'Golden Hippopotamus','Scadu Altus + Shadow Keep · DLC');`);
for(const r of ['Miquella’s Haligtree','Crumbling Farum Azula','Scadu Altus + Shadow Keep · DLC','Abyssal Woods · DLC','Ancient Ruins of Rauh · DLC'])assert.ok(reach('s1').includes(r),`${r} opens`);
app.run(`var played=structuredClone(fresh);played.clearedRegions=['Leyndell, Ashen Capital'];`);
assert.ok(reach('played').includes('Leyndell, Ashen Capital'),'a played region always counts');

// Dealing: every weapon fits the character, comes from a reachable region,
// respects boss gates, and carries its pickup region.
app.run(`
  var deals=[];var s=structuredClone(fresh);
  for(let i=0;i<60;i++){const p=chooseWeaponPair(s,s.current.target);deals.push(p);
    s.history.unshift({name:'Test foe',region:s.region,chaseWeapon:p.chase.name,morganWeapon:p.morgan.name});}
  var poolSize=slot=>tcCharacterPool(fresh,slot,fresh.current.target).length;
`);
const deals=app.json('deals'),reachable=new Set(reach('fresh'));
const seen={chase:new Set(),morgan:new Set()};
for(const p of deals){
  assert.ok(app.run(`tcCharacterAdmits(TC_CHARACTERS.brute,${JSON.stringify(p.chase.name)})`),`Brute fits ${p.chase.name}`);
  assert.ok(app.run(`tcCharacterAdmits(TC_CHARACTERS.marksman,${JSON.stringify(p.morgan.name)})`),`Marksman fits ${p.morgan.name}`);
  for(const slot of ['chase','morgan']){const b=p[slot];
    assert.ok(reachable.has(b.pickup),`${b.name} picked up in reach (${b.pickup})`);
    assert.ok(app.run(`tcWeaponAcquisitionUnlocked(fresh,{name:${JSON.stringify(b.name)}})`),`${b.name} is not behind an unbeaten boss`);
    if(seen[slot].has(b.name))assert.equal(b.fetch,undefined,`${b.name} again: already held, no trip`);
    else if(b.pickup!=='Limgrave + Stormveil')assert.equal(b.fetch?.from,b.pickup,`${b.name} from elsewhere starts a trip`);
    seen[slot].add(b.name);
  }
  assert.notEqual(p.chase.name,p.morgan.name,'never the same weapon in both hands');
}
assert.ok(deals.some(p=>p.chase.pickup!=='Limgrave + Stormveil'||p.morgan.pickup!=='Limgrave + Stormveil'),'some weapons come from other regions');
// Shuffle bag: every weapon once before any repeat.
for(const slot of ['chase','morgan']){
  const size=app.run(`poolSize('${slot}')`),names=deals.map(p=>p[slot].name);
  assert.ok(size>=3,`${slot} has a real pool (${size})`);
  assert.equal(new Set(names.slice(0,size)).size,size,`${slot}: the whole bag before a repeat`);
  if(names.length>=size*2)assert.equal(new Set(names.slice(size,size*2)).size,size,`${slot}: the bag refills`);
}
// A weapon already held is never a trip.
app.run(`var held=structuredClone(fresh);var far=tcCharacterPool(held,'chase',held.current.target).find(x=>x.region!==held.region);
  held.history.unshift({name:'Test foe',region:held.region,chaseWeapon:far.weapon.name,morganWeapon:''});
  var again=tcCharacterBuild(held,'chase',far);var first=tcCharacterBuild(fresh,'chase',far);`);
assert.equal(app.run('again.fetch'),undefined,'already yours: no trip');
assert.equal(app.run('first.fetch.from'),app.run('far.region'));

// Appeals stay in the character's bag.
app.run(`var ap=structuredClone(fresh);ap.current.chase=first;var before=ap.current.chase.name;var ap2=changeWeapons(ap,'Chase','chase',false);`);
assert.notEqual(app.run('ap2.current.chase.name'),app.run('before'));
assert.ok(app.run(`tcCharacterAdmits(TC_CHARACTERS.brute,ap2.current.chase.name)`),'the re-dealt weapon still fits');
assert.equal(app.run('ap2.current.penances.length'),app.run('ap.current.penances.length')+1,'an ordinary Appeal still costs a penalty');

// Trips: fail, fail, fail, then a free Appeal; and a first-try fetch pays Favor.
app.run(`var t=structuredClone(fresh);t.current.chase=structuredClone(first);var id=t.current.id,w=first.name;
  var favor0=smithingData(t).favor;var pen0=t.current.penances.length;
  var early=tcBuildTripAppeal(t,id,'chase',w,'Chase');
  for(let i=0;i<3;i++)t=tcBuildTripResult(t,id,'chase',w,'fail','Chase');
  var freed=tcBuildTripAppeal(t,id,'chase',w,'Chase');`);
assert.equal(app.run('early'),null,'no free Appeal before three failed trips');
assert.equal(app.run('t.current.chase.fetch.fails'),3);
assert.deepEqual(app.json('t.tripTally.chase'),{fetched:0,failed:3,firstTry:0});
assert.match(app.run('t.lastAction'),/Travel expense claim denied/);
assert.notEqual(app.run('freed.current.chase.name'),app.run('w'),'the free Appeal re-deals');
assert.equal(app.run('freed.current.penances.length'),app.run('pen0'),'and adds no penalty');
assert.equal(app.run('smithingData(freed).appealWaivers'),app.run('smithingData(t).appealWaivers'),'and spends no waiver');
app.run(`var f=structuredClone(fresh);f.current.chase=structuredClone(first);var got=tcBuildTripResult(f,f.current.id,'chase',first.name,'done','Chase');`);
assert.equal(app.run('smithingData(got).favor'),app.run('favor0')+1,'first-try fetch: +1 Favor');
assert.equal(app.run('got.current.chase.fetch.done'),true);
assert.equal(app.run(`tcBuildTripResult(got,got.current.id,'chase',first.name,'done','Chase')`),null,'a fetched weapon cannot be fetched twice');
app.run(`var late=tcBuildTripResult(tcBuildTripResult(f,f.current.id,'chase',first.name,'fail','Chase'),f.current.id,'chase',first.name,'done','Chase');`);
assert.equal(app.run('smithingData(late).favor'),app.run('favor0'),'a later fetch pays nothing');
assert.deepEqual(app.json('late.tripTally.chase'),{fetched:1,failed:1,firstTry:0});
assert.equal(app.run(`tcBuildTripResult(f,'other-fight','chase',first.name,'fail','Chase')`),null,'stale taps are refused');

// The trip card, the Dossier strip, the character card and region travel.
assert.match(app.run(`tcPickupMarkup(t,'chase')`),/Appeal it free/);
assert.match(app.run(`tcPickupMarkup(got,'chase')`),/Fetched from/);
assert.match(app.run(`compendiumLedgerMarkup(late)`),/Fetching trips/);
assert.doesNotMatch(app.run(`compendiumLedgerMarkup(fresh)`),/Fetching trips/,'no strip before any trip');
assert.match(app.run(`tcCharacterCardMarkup('brute','Chase')`),/Fetching trips[\s\S]*Stones and seeds/);
app.run(`var moved=startNextRegion(late,'Chase','Weeping Peninsula');`);
assert.deepEqual(app.json('moved.tripTally'),app.json('late.tripTally'),'the trip tally travels with the run');
assert.equal(app.run('moved.rules.theme.kind'),'character');

// Other runs: dealt exactly as before, no pickup marks, no trips.
app.run(`var plain=initialRunState({region:'Limgrave + Stormveil',severity:'standard',includeDlc:true});var pp=chooseWeaponPair(plain,plain.current.target);`);
assert.equal(app.run('pp.chase.pickup'),undefined);
assert.equal(app.run('pp.chase.fetch'),undefined);
assert.equal(app.run(`tcPickupMarkup(plain,'chase')`),'');
assert.doesNotMatch(app.run(`compendiumLedgerMarkup(plain)`),/Fetching trips/);
console.log('Character runs stage 2: reach table, cross-region shuffle bag, gates, pickups, trips, free Appeal, Dossier tally, other runs untouched PASS');
