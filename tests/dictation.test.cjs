const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
function setup(supported = true) {
  const element = () => ({value:'', disabled:false, hidden:false, textContent:'', handlers:{}, attrs:{},
    classList:{add(){},remove(){}}, addEventListener(name,fn){this.handlers[name]=fn;},
    setAttribute(name,value){this.attrs[name]=value;}, dispatchEvent(){}});
  const input=element(), form=element(), button=element(), status=element(), send=element();
  form.querySelector=()=>send;
  const nodes={'composer':form,'composer-input':input,'composer-mic':button,'dictation-status':status};
  const sessions=[];
  class Recognition {
    constructor(){sessions.push(this);}
    start(){this.onstart();}
    stop(){this.onend();}
    abort(){this.onend();}
  }
  let observe;
  const context={window:{addEventListener(){},...(supported?{SpeechRecognition:Recognition}:{})},
    document:{getElementById:id=>nodes[id],addEventListener(){}},
    MutationObserver:class{constructor(fn){observe=fn;}observe(){}},
    Event:class{},setTimeout:()=>1,clearTimeout(){}};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/dictation.js'),'utf8'),context);
  return {input,form,button,status,send,sessions,observe};
}
test('dictation appends speech to the draft without submitting',()=>{
  const t=setup();t.input.value='Une crème';
  t.button.handlers.click();
  assert.equal(t.sessions[0].lang,'fr-FR');
  t.sessions[0].onresult({results:[[{transcript:'pour les mains'}]]});
  assert.equal(t.input.value,'Une crème pour les mains');
  assert.equal(t.button.attrs['aria-pressed'],'true');
  t.button.handlers.click();
  assert.equal(t.button.attrs['aria-pressed'],'false');
});
test('late speech cannot overwrite a draft being typed or sent',()=>{
  const t=setup();t.button.handlers.click();
  t.input.handlers.beforeinput();t.input.value='Texte corrigé';
  t.sessions[0].onresult({results:[[{transcript:'ancien résultat'}]]});
  assert.equal(t.input.value,'Texte corrigé');
  t.button.handlers.click();t.form.handlers.submit();
  t.sessions[1].onresult({results:[[{transcript:'retard'}]]});
  assert.equal(t.input.value,'Texte corrigé');
});
test('microphone refusal gives a French message and resets recording',()=>{
  const t=setup();t.button.handlers.click();t.sessions[0].onerror({error:'not-allowed'});
  assert.match(t.status.textContent,/Accès au micro refusé/);
  assert.equal(t.button.attrs['aria-pressed'],'false');
});
test('unsupported browsers keep typing available and disable the mic',()=>{
  const t=setup(false);
  assert.equal(t.button.disabled,true);
  assert.equal(t.input.disabled,false);
  assert.match(t.status.textContent,/indisponible/);
});
test('busy state stops recognition',()=>{
  const t=setup();t.button.handlers.click();t.send.disabled=true;t.observe();
  assert.equal(t.button.disabled,true);
  assert.equal(t.button.attrs['aria-pressed'],'false');
});
