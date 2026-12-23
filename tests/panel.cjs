const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
function element(){
 return {classList:{add(){},remove(){},toggle(){}},children:[],previousElementSibling:{},
 insertAdjacentHTML(){const children=Array.from({length:5},element);this.children.push({children,lastElementChild:children[4]})},
 close(){this.open=false},showModal(){this.open=true},reset(){},append(){},setAttribute(){},removeAttribute(){}};
}
const ids={};
const el=id=>ids[id]??=element();
const document={getElementById:el,body:element(),documentElement:element(),querySelectorAll:()=>[]};
let data={names:['İpek','Nil'],title:'Test',court:'Kort 1',branding:0,revision:0,
 score:{sets:[0,0],games:[0,0],server:0,finished:[]},labels:['0','0'],remaining:0};
let commands=0;
async function fetch(path,options){
 if(path==='/command'){
  commands++;
  const cmd=JSON.parse(options.body);
  assert.equal(options.headers['x-referee'],'test');
  assert.equal(cmd.revision,data.revision);
  data.revision++;data.labels[cmd.player??0]=cmd.action==='undo'?'0':'15';
 }
 return {ok:true,json:async()=>path==='/panel'?[]:path==='/logos'?['','']:structuredClone(data)};
}
const app=vm.createContext({localStorage:{},location:{hash:'#test'},document,fetch,AbortSignal,
 setTimeout(){},clearTimeout(){}});
vm.runInContext(fs.readFileSync('web/app.js','utf8'),app);
(async()=>{
 await new Promise(resolve=>setImmediate(resolve));
 const row=el('rows').children[0];
 assert.equal(row.children[0].textContent,'İpek');
 await Promise.all([row.lastElementChild.onclick(),row.lastElementChild.onclick()]);
 assert.equal(commands,1);
 assert.equal(row.children[3].textContent,'15');
 await el('undo').onclick();
 assert.equal(row.children[3].textContent,'0');
 el('setup').onclick();
 assert.equal(el('p0').value,'İpek');
 el('lang').onclick();
 assert.equal(document.documentElement.lang,'en');
 vm.runInContext('connection(false)',app);
 await row.lastElementChild.onclick();
 assert.equal(commands,2);
 console.log('PASS: initial state, double tap, point, undo, settings, language, offline lock');
})().catch(e=>{console.error(e);process.exitCode=1});
