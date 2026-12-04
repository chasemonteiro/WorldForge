// Fake Supabase client for the cloud-mode sandbox (not part of the app).
// Serve a copy of tarnished-covenant/ with TARNISHED_CONFIG pointed at a fake
// URL and have Playwright fulfil the supabase-js import with this module.
// State lives in localStorage.fakedb = {runs:{id:{id,join_code,state,revision}},
// archives:[], hist:{runId:{revision:state}}, deleted:{runId:{by,at}}}.
// window.__writes logs every rpc with its target room and state mode.
// Mirrors: create/join/update/archive_and_restart, delete_covenant_run,
// delete_covenant_archive, covenant_run_deleted, undo_covenant_save.
const KEY='fakedb';
const load=()=>JSON.parse(localStorage.getItem(KEY)||'{"runs":{},"archives":[],"members":{}}');
const save=db=>localStorage.setItem(KEY,JSON.stringify(db));
window.__writes=window.__writes||[];
const listeners=new Map();
function code(){const a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let s='';for(let i=0;i<6;i++)s+=a[Math.floor(Math.random()*a.length)];return s;}
export function createClient(){
  return {
    auth:{getSession:async()=>({data:{session:{user:{id:'u1'}}}}),signInAnonymously:async()=>({data:{session:{}}})},
    async rpc(name,a){
      const db=load();
      window.__writes.push({name,run:a.p_run_id||null,mode:(a.p_new_state||a.p_initial_state)?.mode||'coop'});
      if(name==='create_covenant_run'){const id='run-'+Math.random().toString(36).slice(2,8);const r={id,join_code:code(),state:a.p_initial_state,revision:0};db.runs[id]=r;save(db);return {data:[r],error:null};}
      if(name==='join_covenant_run'){const r=Object.values(db.runs).find(x=>x.join_code===a.p_join_code);return r?{data:[r],error:null}:{data:null,error:{message:'No Covenant with that code.'}};}
      if(name==='update_covenant_state'||name==='archive_and_restart_covenant_run'){
        const r=db.runs[a.p_run_id];if(!r)return {data:null,error:{message:'missing'}};
        if(r.revision!==a.p_expected_revision)return {data:[{success:false,state:r.state,revision:r.revision}],error:null};
        if(name==='archive_and_restart_covenant_run')db.archives.push({id:'ar-'+Date.now(),run_id:r.id,archived_at:new Date().toISOString(),archived_revision:r.revision,summary:a.p_summary,state:r.state});
        db.hist=db.hist||{};db.hist[r.id]=db.hist[r.id]||{};db.hist[r.id][r.revision]=r.state;
        r.state=a.p_new_state;r.revision+=1;r.updated=Date.now();save(db);
        (listeners.get(r.id)||[]).forEach(fn=>setTimeout(()=>fn({new:{id:r.id,join_code:r.join_code,state:r.state,revision:r.revision}}),0));
        return {data:[{success:true,state:r.state,revision:r.revision}],error:null};
      }
      if(name==='delete_covenant_run'){
        const r=db.runs[a.p_run_id];if(!r)return {data:null,error:{message:'Not a member of this Covenant'}};
        if(r.revision!==a.p_expected_revision)return {data:[{success:false,revision:r.revision}],error:null};
        delete db.runs[a.p_run_id];db.archives=db.archives.filter(x=>x.run_id!==a.p_run_id);
        db.deleted=db.deleted||{};db.deleted[a.p_run_id]={by:window.__deleter||'Chase',at:new Date().toISOString()};save(db);
        return {data:[{success:true,revision:r.revision}],error:null};
      }
      if(name==='undo_covenant_save'){
        const r=db.runs[a.p_run_id];if(!r)return {data:null,error:{message:'Not a member of this Covenant'}};
        if(r.revision!==a.p_expected_revision)return {data:[{success:false,state:r.state,revision:r.revision}],error:null};
        const prev=((db.hist||{})[r.id]||{})[r.revision-1];if(!prev)return {data:null,error:{message:'Nothing to undo'}};
        db.hist[r.id][r.revision]=r.state;r.state=prev;r.revision+=1;save(db);
        (listeners.get(r.id)||[]).forEach(fn=>setTimeout(()=>fn({new:{id:r.id,join_code:r.join_code,state:r.state,revision:r.revision}}),0));
        return {data:[{success:true,state:r.state,revision:r.revision}],error:null};
      }
      if(name==='delete_covenant_archive'){const before=db.archives.length;db.archives=db.archives.filter(x=>x.id!==a.p_archive_id);save(db);return before===db.archives.length?{data:null,error:{message:'Past Covenant not found'}}:{data:true,error:null};}
      if(name==='covenant_run_deleted'){const d=(db.deleted||{})[a.p_run_id];return {data:[{deleted:Boolean(d),deleted_at:d?.at||null,deleted_by:d?.by||null}],error:null};}
      return {data:null,error:{message:'unknown rpc '+name}};
    },
    from(table){
      const q={_eq:{},select(){return q;},eq(k,v){q._eq[k]=v;return q;},
        order(){const db=load();return Promise.resolve({data:db.archives.filter(x=>x.run_id===q._eq.run_id).map(({state,...rest})=>rest),error:null});},
        async single(){const db=load();if(table==='runs'){const r=db.runs[q._eq.id];return r?{data:r,error:null}:{data:null,error:{message:'not found'}};}const a=db.archives.find(x=>x.id===q._eq.id);return {data:a||null,error:a?null:{message:'nf'}};}};
      return q;
    },
    channel(name){
      const runId=name.replace('covenant-','');
      const ch={on(_e,_f,fn){const l=listeners.get(runId)||[];l.push(fn);listeners.set(runId,l);ch._fn=fn;return ch;},subscribe(cb){setTimeout(()=>cb('SUBSCRIBED'),0);return ch;}};
      ch._runId=runId;return ch;
    },
    removeChannel(ch){const l=listeners.get(ch._runId)||[];listeners.set(ch._runId,l.filter(f=>f!==ch._fn));}
  };
}
