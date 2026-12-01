const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function setup(question = async()=>({answer:'Réponse du service.'})) {
  const context = {window:{}, AtelierAPI:{question}};
  vm.createContext(context);
  for (const file of ['scenario.js','cream-flow.js','free-questions.js','assistant.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../js',file),'utf8'), context);
  return context.window.AtelierAssistant.getAssistantTurn;
}
test('asking about vegan never selects vegan or advances the brief',async()=>{
  const run=setup();
  const state={step:'constraints',product:'Crème pour les mains',notes:['Fraise'],constraints:[]};
  const before=JSON.stringify(state);
  const result=await run(state,{type:'text',text:'Que veut dire vegan ?'});
  assert.equal(result.step,'constraints');
  assert.equal(result.sideQuestion,true);
  assert.equal(Object.keys(result.projectUpdates).length,0);
  assert.equal(JSON.stringify(state),before);
  assert.match(result.message,/origine animale/);
});
test('question interrupts cream clarification without being stored as a product',async()=>{
  const result=await setup()({step:'cream-application',notes:['Fraise']},{type:'text',text:'Quelle différence entre frais et gourmand ?'});
  assert.equal(result.step,'cream-application');
  assert.equal(Object.keys(result.projectUpdates).length,0);
});
test('unknown questions use the question service and keep the current step',async()=>{
  let received;
  const result=await setup(async(s,q)=>{received=q;return {answer:'Explication adaptée.'};})
    ({step:'intensity'},{type:'text',text:'Pourquoi posez-vous cette question ?'});
  assert.equal(received,'Pourquoi posez-vous cette question ?');
  assert.equal(result.message,'Explication adaptée.');
  assert.equal(result.step,'intensity');
});
test('service unavailable never turns a question into an answer to the brief',async()=>{
  const result=await setup(async()=>{throw new Error('404');})({step:'business'},{type:'text',text:'Comment fonctionne votre accompagnement ?'});
  assert.equal(result.step,'business');
  assert.equal(Object.keys(result.projectUpdates).length,0);
  assert.match(result.message,/brief est conservé/);
});
