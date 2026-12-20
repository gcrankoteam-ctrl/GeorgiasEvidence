import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const source=readFileSync(new URL('../public/worker-checklist.js',import.meta.url),'utf8');
test('worker checklist stays visible on an older or blank date, loads only today, and mounts below the shift details',async()=>{
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Melbourne'}).format(new Date()),field={value:''};let panel,observer,requests=[];
 const list={children:[],replaceChildren(){this.children=[];},append(x){this.children.push(x);},querySelectorAll(){return [];}},status={textContent:''},button={hidden:false},progress={after(){throw Error('Checklist must appear below shift details');}},basics={after(x){panel=x;}};
 const form={elements:{namedItem:()=>field},contains:x=>x===panel,querySelector:s=>s==='[data-step="0"] .form-grid'?basics:s==='.wizard-progress'?progress:null,prepend(x){panel=x;}};
 const document={readyState:'complete',body:{},getElementById:()=>form,addEventListener(){},createElement(tag){if(tag==='section')return {style:{},hidden:false,querySelector(s){return s==='button'?button:s==='[data-shift-checklist-items]'?list:status;}};return {style:{},append(){},addEventListener(){}};}};
 const runner={withSuccessHandler(success){return {withFailureHandler(){return {SUPPORT_APP_shiftChecklist(...args){requests.push({action:'SUPPORT_APP_shiftChecklist',args});success({date:today,tasks:[]});}};}};}};
 const context={document,window:{addEventListener(){},google:{script:{run:runner}}},MutationObserver:class{constructor(f){observer=f;}observe(){}},setInterval(){},Date,Intl,exampleMode:false};
 vm.runInNewContext(source,context);assert.ok(panel);assert.equal(panel.hidden,false);assert.match(status.textContent,/Select today/);assert.equal(requests.length,0);
 field.value='2020-01-01';observer();assert.equal(panel.hidden,false);assert.equal(button.hidden,true);assert.equal(requests.length,0);
 field.value=today;observer();await new Promise(r=>setImmediate(r));assert.equal(button.hidden,false);assert.equal(requests.length,1);assert.equal(requests[0].args[0],today);assert.match(status.textContent,/No saved tasks/);
 const original=panel;observer();assert.equal(panel,original);assert.equal(panel.hidden,false);
 field.value='2020-01-01';observer();assert.equal(panel.hidden,false);assert.equal(button.hidden,true);assert.equal(requests.length,1);assert.equal(list.children.length,0);
});
