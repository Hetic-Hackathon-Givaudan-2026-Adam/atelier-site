const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const context={window:{}};
vm.createContext(context);
for(const file of ['scenario.js','note-suggestions.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'../js',file),'utf8'),context);
const notes=context.window.AtelierNoteSuggestions;
test('inferred notes are written in the chat and excluded from the brief',()=>{
  const result=notes.decorate({notes:[]},{type:'text',text:'Je veux quelque chose de frais'},
    {step:'constraints',message:'Avez-vous des exigences ?',projectUpdates:{notes:['Agrumes','Menthe','Notes vertes']}});
  assert.equal(result.projectUpdates.notes.length,0);
  assert.match(result.message,/Agrumes, Menthe, Notes vertes/);
  assert.equal(result.projectUpdates.pendingNoteSuggestions.length,3);
  assert.equal(result.sideQuestion,true);
});
test('only selected suggestions become brief notes',()=>{
  const result=notes.turn({step:'constraints',notes:[],pendingNoteSuggestions:['Agrumes','Menthe'],pendingNoteQuestion:'Avez-vous des exigences ?'},
    {type:'text',text:'Je retiens la menthe'});
  assert.deepEqual(Array.from(result.projectUpdates.notes),['Menthe']);
  assert.equal(result.projectUpdates.pendingNoteSuggestions.length,0);
  assert.match(result.message,/Avez-vous des exigences/);
});
test('a vague yes never accepts several suggestions automatically',()=>{
  const result=notes.turn({step:'constraints',pendingNoteSuggestions:['Agrumes','Menthe']},{type:'text',text:'oui'});
  assert.equal(Object.keys(result.projectUpdates).length,0);
  assert.match(result.message,/Quelles pistes/);
});
test('refusing suggestions never adds them to the brief',()=>{
  const result=notes.turn({step:'constraints',notes:['Rose'],pendingNoteSuggestions:['Menthe']},{type:'text',text:'Non, pas de menthe'});
  assert.equal(result.projectUpdates.notes,undefined);
  assert.equal(result.projectUpdates.pendingNoteSuggestions.length,0);
});
test('notes explicitly requested by the client stay directly in the brief',()=>{
  const original={message:'D’accord',projectUpdates:{notes:['Agrumes','Menthe']}};
  assert.equal(notes.decorate({notes:[]},{type:'text',text:'Je voudrais du citron et de la menthe'},original),original);
});
