// One shared page watcher: no feature starts its own MutationObserver, and the
// hub hands each callback only the records its old observer would have seen.
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const {runtime,root}=require('./runtime.cjs');
const sources=[path.join(root,'src/app.js'),...fs.readdirSync(path.join(root,'src/systems')).filter(f=>f.endsWith('.js')).map(f=>path.join(root,'src/systems',f))];
const observers=sources.flatMap(f=>(fs.readFileSync(f,'utf8').match(/new MutationObserver\(/g)||[]).map(()=>path.basename(f)));
assert.deepEqual(observers,['app.js'],'only the shared watcher creates a MutationObserver');
const app=runtime();
app.run(`
  var calls=[];
  function el(name,parent){return {name,parent,contains(n){for(let x=n;x;x=x.parent)if(x===this)return true;return false;}};}
  var body=document.body,host=el('app',null),child=el('card',host),text=el('#text',child);
  body.contains=n=>true;
  tcBodyWatchers.length=0;
  var a=tcWatchBody(r=>calls.push(['all',r.length]));
  var t=tcWatchBody(r=>calls.push(['text',r.length]),{characterData:true});
  var sub=tcWatchBody(r=>calls.push(['app-subtree',r.length]),{root:host});
  var top=tcWatchBody(r=>calls.push(['app-direct',r.length]),{root:host,subtree:false});
  var bodyTop=tcWatchBody(r=>calls.push(['body-direct',r.length]),{subtree:false});
  tcWatchBody(()=>{throw new Error('boom');});
  var late=tcWatchBody(r=>calls.push(['after-throw',r.length]));
  tcBodyDispatch([{type:'childList',target:host},{type:'childList',target:child},{type:'characterData',target:text},{type:'childList',target:body}]);
  var first=calls.slice();calls.length=0;
  t.disconnect();
  tcBodyDispatch([{type:'characterData',target:text}]);
`);
assert.deepEqual(app.json('first'),[['all',3],['text',4],['app-subtree',2],['app-direct',1],['body-direct',1],['after-throw',3]],'each watcher sees what its own observer saw, in order; one failure does not stop the rest');
assert.deepEqual(app.json('calls'),[],'a disconnected watcher hears nothing; text edits only reach text watchers');
console.log('PASS tests/page-watcher.cjs');
