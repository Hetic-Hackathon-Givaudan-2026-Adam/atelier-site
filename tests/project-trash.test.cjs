const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
async function setup() {
  const rows = [{id:'project-a', name:'Crème fraise', revision:3, created_at:'2026-12-01', updated_at:'2026-12-01',
    state:{product:'Crème', brief:{notes:['Fraise']}, conversation:[{reply:'Bonjour'}],status:'draft'}},
    {id:'project-b', name:'Bougie', revision:1, created_at:'2026-12-01', updated_at:'2026-12-01', state:{product:'Bougie'}}];
  let fail = false, calls = 0;
  const session = {id:'client-a',role:'client'};
  const context = {
    window:{}, crypto:{randomUUID:()=> 'generated'}, structuredClone, console,
    AtelierSession:{ready:Promise.resolve(session), get:()=>session,renderMessagesBadge(){}},
    supabaseClient:{from(table){return {select(){return {
      order(){return Promise.resolve({data:table==='projects'?structuredClone(rows):[]});},
      eq(){return {maybeSingle:async()=>({data:null})};}
    };}};}},
    AtelierAPI:{saveProject:async(id, revision, snapshot)=>{
      calls++;
      if(fail) throw new Error('Synchronisation refusée');
      const row = rows.find(row=>row.id===id);
      assert.equal(revision,row.revision);
      row.revision++; row.state=structuredClone(snapshot);
      return structuredClone(row);
    }}
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/data.js'),'utf8'),context);
  const data = context.window.AtelierData;
  await data.ready;
  return {data, rows, session, fail:()=>{fail=true;}, calls:()=>calls};
}
test('trash is persisted with the current revision and retains project details',async()=>{
  const {data,rows}=await setup();
  await data.deleteProject('project-a');
  assert.equal(data.projects().length,1);
  assert.equal(data.deletedProjects()[0].id,'project-a');
  assert.equal(rows[0].revision,4);
  assert.deepEqual(rows[0].state.brief.notes,['Fraise']);
  assert.equal(rows[0].state.conversation[0].reply,'Bonjour');
  await data.load();
  assert.equal(data.deletedProjects().length,1);
});
test('restore survives reload and does not recreate or duplicate the project',async()=>{
  const {data,rows}=await setup();
  await data.deleteProject('project-a');
  await data.restoreProject('project-a');
  await data.load();
  assert.equal(data.projects().length,2);
  assert.equal(data.deletedProjects().length,0);
  assert.equal(rows.length,2);
  assert.equal(rows[0].state.deletedAt,null);
});
test('failed save keeps the project visible',async()=>{
  const {data,fail}=await setup();fail();
  await assert.rejects(data.deleteProject('project-a'));
  assert.equal(data.projects().length,2);
  assert.equal(data.deletedProjects().length,0);
});
test('unknown projects and non-client sessions cannot request trash writes',async()=>{
  const {data,session,calls}=await setup();
  await assert.rejects(data.deleteProject('other-id'),/introuvable/);
  session.role='commercial';
  await assert.rejects(data.deleteProject('project-a'),/client requis/);
  assert.equal(calls(),0);
});
