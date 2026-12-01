const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const context = { window: {} };
vm.createContext(context);
for (const file of ['scenario.js', 'cream-flow.js', 'assistant.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8'), context);
}
const run = context.window.AtelierAssistant.getAssistantTurn;
test('cotton candy request never becomes default citrus and mint', async () => {
  const first = await run({step:'product'},{type:'text',text:'j’aimerai une creme qui sentent de la barbapapa'});
  assert.deepEqual(Array.from(first.projectUpdates.notes),['Barbe à papa']);
  assert.equal(first.projectUpdates.ambiance,undefined);
  const next = await run({step:'ambiance',product:'Crème pour les mains',notes:[]},{type:'text',text:'barbe à papa'});
  assert.deepEqual(Array.from(next.projectUpdates.notes),['Barbe à papa']);
  assert.equal(next.projectUpdates.ambiance,undefined);
});
test('unknown scent stays in the client words and a correction clears unsupported defaults', async () => {
  const first = await run({step:'product'},{type:'text',text:'Une crème pour le visage qui sent l’orange'});
  assert.deepEqual(Array.from(first.projectUpdates.notes),['Orange']);
  const corrected = await run({step:'constraints',product:'Crème',notes:['Agrumes','Menthe'],ambiance:['Énergie','Fraîcheur']},
    {type:'text',text:'Je veux une senteur barbe à papa'});
  assert.deepEqual(Array.from(corrected.projectUpdates.notes),['Barbe à papa']);
  assert.deepEqual(Array.from(corrected.projectUpdates.ambiance),[]);
});
test('body oil asks its use, then offers scent exploration', async () => {
  const first = await run({step:'body-product'}, {type:'chips',values:['Huile pour le corps']});
  assert.equal(first.step,'care-use');
  assert.match(first.message,/massage/);
  const answer = await run({step:first.step,...first.projectUpdates},{type:'text',text:'Pour un massage'});
  assert.equal(answer.projectUpdates.careUse,'Massage');
  assert.match(answer.message,/cette huile/);
});
test('lotion asks when it will be used and can leave it unspecified', async () => {
  const first = await run({step:'body-product'}, {type:'chips',values:['Lait corporel']});
  assert.equal(first.step,'care-use');
  assert.match(first.message,/ce lait corporel/);
  const answer = await run({step:first.step,...first.projectUpdates},{type:'text',text:'À préciser plus tard'});
  assert.equal(answer.step,'ambiance');
  assert.equal(answer.projectUpdates.careUse,undefined);
});
test('other care asks for the product rather than recording Other', async () => {
  const first = await run({step:'body-product'}, {type:'chips',values:['Autre soin']});
  assert.equal(first.step,'care-detail');
  const pending = await run({step:first.step},{type:'text',text:'Je ne sais pas'});
  assert.equal(pending.step,'care-detail');
  const answer = await run({step:first.step},{type:'text',text:'Un baume pour le corps'});
  assert.equal(answer.step,'care-use');
  assert.equal(answer.projectUpdates.product,'Un baume pour le corps');
});
test('a known oil use and scent are not asked again', async () => {
  const answer = await run({step:'product'},{type:'text',text:'Une huile de massage à la vanille, vegan'});
  assert.equal(answer.step,'cream-profile');
  assert.equal(answer.projectUpdates.careUse,'Massage');
  assert.deepEqual(Array.from(answer.projectUpdates.notes),['Vanille']);
  assert.deepEqual(Array.from(answer.projectUpdates.constraints),['Vegan']);
  assert.match(answer.message,/Vanille/);
});
test('body care card asks the exact product before sensations', async () => {
  const first = await run({step:'product'}, {type:'chips', values:['Soin du corps']});
  assert.equal(first.step, 'body-product');
  const cream = await run({step:first.step}, {type:'chips', values:['Crème']});
  assert.equal(cream.step, 'cream-application');
  const body = await run({step:cream.step, ...cream.projectUpdates}, {type:'chips', values:['Corps']});
  assert.equal(body.step, 'ambiance');
  const scent = await run({step:body.step, ...body.projectUpdates}, {type:'text', text:'La fraise'});
  assert.equal(scent.step, 'cream-profile');
});
test('a cream and strawberry request asks application and keeps the stated note', async () => {
  const result = await run({step:'product'}, {type:'text', text:'Je veux créer une crème qui sent la fraise'});
  assert.equal(result.step, 'cream-application');
  assert.equal(result.projectUpdates.product, 'Crème');
  assert.deepEqual(Array.from(result.projectUpdates.notes), ['Fraise']);
});
test('known application skips the application question', async () => {
  const result = await run({step:'product'}, {type:'text', text:'Une crème pour les mains à la fraise, vegan'});
  assert.equal(result.step, 'cream-profile');
  assert.equal(result.projectUpdates.product, 'Crème pour les mains');
  assert.deepEqual(Array.from(result.projectUpdates.constraints), ['Vegan']);
});
test('application and scent refinement keep the original note', async () => {
  const state = {step:'cream-application', product:'Crème', notes:['Fraise']};
  const result = await run(state, {type:'chips', values:['Corps']});
  assert.equal(result.step, 'cream-profile');
  const next = {...state, ...result.projectUpdates, step:result.step};
  const profile = await run(next, {type:'chips', values:['Fraise façon bonbon']});
  assert.equal(profile.step, 'constraints');
  assert.deepEqual(Array.from(profile.projectUpdates.ambiance), ['Gourmand']);
  assert.deepEqual(next.notes, ['Fraise']);
});
test('uncertainty never invents an olfactory preference', async () => {
  const result = await run({step:'cream-profile', notes:['Fraise']}, {type:'chips', values:['Je ne sais pas encore']});
  assert.equal(result.step, 'cream-explore');
  assert.equal(Object.keys(result.projectUpdates).length, 0);
});
test('unknown application stays on the application question', async () => {
  const result = await run({step:'cream-application', notes:['Fraise']}, {type:'text', text:'Je ne sais pas'});
  assert.equal(result.step, 'cream-application');
});
test('a cream without scent offers help and uncertainty does not invent preferences', async () => {
  const result = await run({step:'cream-application', product:'Crème', notes:[]}, {type:'chips', values:['Visage']});
  assert.match(result.message, /crème pour le visage/);
  assert.match(result.message, /vos consommateurs/);
  const next = {...result.projectUpdates, step:result.step, notes:[]};
  const help = await run(next, {type:'text', text:'Je ne sais pas'});
  assert.equal(help.step, 'cream-explore');
  assert.equal(Object.keys(help.projectUpdates).length, 0);
  const later = await run({...next,step:help.step}, {type:'text', text:'À préciser plus tard'});
  assert.equal(later.step, 'constraints');
  assert.equal(Object.keys(later.projectUpdates).length, 0);
});
test('exploration keeps the named scent while collecting a feeling', async () => {
  const result = await run({step:'cream-explore', product:'Crème pour les mains', notes:['Fraise']}, {type:'text', text:'Un moment de calme et de détente'});
  assert.equal(result.step, 'constraints');
  assert.deepEqual(Array.from(result.projectUpdates.ambiance), ['Douceur']);
  assert.equal(result.projectUpdates.notes, undefined);
});
