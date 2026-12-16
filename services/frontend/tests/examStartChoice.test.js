import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {transformSync} from 'esbuild';
import React,{act} from 'react';
import * as jsx from 'react/jsx-runtime';
import * as router from 'react-router-dom';
import {createRoot} from 'react-dom/client';
import {JSDOM} from 'jsdom';
import {getExamCopy} from '../src/exams/examCopy.js';
const api={};
function load(file){
 const source=readFileSync(new URL('../src/exams/'+file,import.meta.url),'utf8');
 const code=transformSync(source,{loader:'jsx',format:'cjs',jsx:'automatic'}).code,module={exports:{}};
 new Script(code).runInNewContext({module,exports:module.exports,crypto:globalThis.crypto,document:globalThis.document,require:name=>{
  if(name==='./ExamProgress')return load('ExamProgress.jsx');
  if(name==='react')return React;if(name==='react/jsx-runtime')return jsx;if(name==='react-router-dom')return router;if(name==='../api')return api;if(name==='lucide-react')return new Proxy({},{get:()=>()=>null});if(name==='./ExamPrimitives')return load('ExamPrimitives.jsx');throw Error('Unexpected import '+name);
 }});return module.exports;
}
const configuration={id:'synthetic_profile',title:'Искусственный пробник',format:'profile',language:'ru',available:true,duration_seconds:6000,total_questions:50,max_points:70,program:{code:'M094',title:'Искусственная конфигурация'},sections:[{id:'first_subject',title:'Первый предмет',response_type:'single',question_count:30,max_points:30},{id:'second_subject',title:'Второй предмет',response_type:'multiple',question_count:20,max_points:40}]};
const active={id:'synthetic-active-attempt',status:'active',configuration:{id:configuration.id,title:configuration.title},started_at:'2026-12-11T10:00:00Z',deadline:'2026-12-11T11:40:00Z'};
test('starting screen makes resume primary and never creates a second attempt on an ordinary click',async()=>{
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://synthetic.test/exams'});
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false};
 const posts=[];api.get=async(path,options)=>({data:path==='exams/configurations/'?[configuration]:{results:options?.params?.status==='completed'?[]:[active],next_offset:null}});
 api.post=async(path,body)=>{posts.push({path,body});return {data:{id:'synthetic-new-attempt',status:'active'}}};
 const Component=load('ExamSetup.jsx').default,root=createRoot(document.getElementById('root'));
 try{
  await act(async()=>root.render(React.createElement(router.MemoryRouter,{initialEntries:['/exams']},React.createElement(Component,{c:getExamCopy('ru'),language:'ru'}))));
  const primary=document.querySelector('.exam-start-summary .exam-button-primary');assert.ok(primary);
  await act(async()=>primary.click());
  assert.equal(posts.length,0,'An existing attempt must be resumed or a new one explicitly confirmed before POST');
  assert.equal(primary.tagName,'A');assert.equal(primary.getAttribute('href'),'/exams/attempts/'+active.id);
 }finally{await act(async()=>root.unmount());dom.window.close();delete globalThis.window;delete globalThis.document;delete globalThis.IS_REACT_ACT_ENVIRONMENT}
});

async function setup(options,run){
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://synthetic.test/exams'});
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false};
 const posts=[],gets=[];
 api.get=async(path,query)=>{
  gets.push({path,query});
  if(path==='exams/configurations/')return {data:options.configurations||[configuration]};
  if(path==='exams/progress/')return {data:await options.progress()};
  const filter=query?.params;
  if(filter?.configuration_id)return {data:{results:await options.active(filter.configuration_id),next_offset:null}};
  return {data:{results:filter?.status==='active'?(options.list||[]):(options.history||[]),next_offset:null}};
 };
 api.post=async(path,body)=>{posts.push({path,body});if(options.post)return options.post(path,body);return {data:{id:'synthetic-new-attempt',status:'active'}}};
 const Component=load('ExamSetup.jsx').default,root=createRoot(document.getElementById('root'));
 const click=async(name,within=document)=>{const button=[...within.querySelectorAll('button')].find(b=>b.textContent===name||b.getAttribute('aria-label')===name);assert.ok(button,name);await act(async()=>button.click())};
 try{await act(async()=>root.render(React.createElement(router.MemoryRouter,{initialEntries:['/exams']},React.createElement(Component,{c:getExamCopy('ru'),language:'ru'}))));await run({posts,gets,click,root,dom});}
 finally{await act(async()=>root.unmount());dom.window.close();delete globalThis.window;delete globalThis.document;delete globalThis.IS_REACT_ACT_ENVIRONMENT}
}
test('progress shows the actual score series and switches to separate language history',async()=>{
 const attempts=[42,39,46].map((earned_points,i)=>({id:'a'+i,earned_points,completed_at:'2026-12-1'+i+'T10:00:00Z'}));
 const topic={section_id:'second_subject',section_title:'Базы данных',title:'SQL',affected_attempts:2,attempts:3,
  incorrect:2,partial:1,unanswered:1,review_attempt_id:'a2',question_id:34};
 const group={configuration_id:'kk-profile',language:'kk',title:'M094',max_points:70,attempts,topic_attempts:3,topics:[topic]};
 const single={...group,configuration_id:'ru-profile',language:'ru',attempts:attempts.slice(0,1),topic_attempts:0,topics:[]};
 const history=[{...active,status:'completed',completed_at:attempts[2].completed_at}];
 await setup({active:async()=>[],history,progress:async()=>({groups:[group,single]})},async({dom,posts})=>{
  const stats=()=>[...document.querySelectorAll('.exam-trend-stats strong')].map(n=>n.textContent);
  assert.deepEqual(stats(),['46 / 70','+7','46 / 70']);
  const bars=[...document.querySelectorAll('.exam-trend-bars a')];
  assert.deepEqual(bars.map(a=>a.textContent),['42','39','46']);
  assert.equal(bars[1].getAttribute('href'),'/exams/attempts/a1/result');
  const row=document.querySelector('.exam-error-topics li');
  assert.match(row.textContent,/2 \/ 3/);
  assert.equal(row.querySelector('a').getAttribute('href'),'/exams/attempts/a2/review?section=second_subject&question=34');
  const select=document.querySelector('.exam-progress select');
  await act(async()=>{select.value='ru-profile';select.dispatchEvent(new dom.window.Event('change',{bubbles:true}))});
  assert.deepEqual(stats(),['42 / 70']);
  assert.equal(document.querySelector('.exam-trend-bars'),null);
  assert.match(document.querySelector('.exam-progress').textContent,/темы вопросов не сохранены/);
  assert.equal(posts.length,0);
 });
});

test('failed progress request leaves history and start available',async()=>{
 const history=[{...active,status:'completed',completed_at:active.started_at}];
 await setup({active:async()=>[],history,progress:async()=>{throw Error('offline')}},async()=>{
  assert.ok(document.querySelector('.exam-history a'));
  assert.match(document.querySelector('[role=alert]').textContent,/динамику/);
  assert.equal(document.querySelector('.exam-start-summary .exam-button-primary').disabled,false);
 });
});

test('new attempt is created only after explicit confirmation; cancel and resume never POST',async()=>{
 await setup({active:async()=>[active],list:[active]},async({posts,click})=>{
  await click('Начать новую попытку');assert.equal(posts.length,0);assert.ok(document.querySelector('dialog').open);
  assert.match(document.querySelector('dialog').textContent,/отдельная попытка с пустыми ответами/);
  assert.equal(document.querySelector('dialog a').getAttribute('href'),'/exams/attempts/'+active.id);
  await click('Закрыть',document.querySelector('dialog'));assert.equal(posts.length,0);assert.equal(document.querySelector('dialog').open,false);
  await click('Начать новую попытку');await click('Да, начать новую',document.querySelector('dialog'));
  assert.equal(posts.length,1);assert.equal(posts[0].body.configuration_id,configuration.id);assert.match(posts[0].body.request_id,/^[0-9a-f-]{36}$/i);
 });
});
test('another tab starting an attempt between load and click triggers confirmation instead of POST',async()=>{
 let reads=0;await setup({active:async()=>++reads===1?[]:[active]},async({posts,click})=>{
  await click('Начать тест');assert.equal(posts.length,0);assert.equal(document.querySelector('dialog').open,true);
  await click('Закрыть',document.querySelector('dialog'));assert.equal(document.querySelector('.exam-start-summary .exam-button-primary').getAttribute('href'),'/exams/attempts/'+active.id);
 });
});
test('no active attempt keeps the normal one-click start; POST failure retries the same UUID',async()=>{
 let fail=true;await setup({active:async()=>[],post:async()=>{if(fail)throw {response:{status:503}};return {data:{id:'synthetic-new-attempt',status:'active'}}}},async({posts,click})=>{
  await click('Начать тест');assert.equal(posts.length,1);assert.equal(document.querySelector('dialog').open,false);
  fail=false;await click('Начать тест');assert.equal(posts.length,2);assert.equal(posts[0].body.request_id,posts[1].body.request_id);
 });
});
test('failed initial check blocks start until retry; failed click-time recheck never POSTs',async()=>{
 let fail=true;await setup({active:async()=>{if(fail)throw Error('Artificial offline');return []}},async({posts,click})=>{
  assert.match(document.querySelector('[role=alert]').textContent,/Не удалось проверить/);assert.equal(document.querySelector('.exam-start-summary .exam-button-primary').disabled,true);
  fail=false;await click('Повторить',document.querySelector('.exam-start-summary'));fail=true;await click('Начать тест');assert.equal(posts.length,0);assert.match(document.querySelector('[role=alert]').textContent,/Не удалось проверить/);
 });
});
test('an unavailable content source still offers resume and keeps separate new start disabled',async()=>{
 await setup({configurations:[{...configuration,available:false}],active:async()=>[active]},async({posts})=>{
  const summary=document.querySelector('.exam-start-summary');assert.equal(summary.querySelector('.exam-button-primary').tagName,'A');assert.equal(summary.querySelector('.exam-start-buttons button').disabled,true);assert.equal(posts.length,0);
 });
});
test('selected format ignores late attempt lookup for a previous format and preserves all listed attempts',async()=>{
 const second={...configuration,id:'synthetic_second',title:'Другой искусственный формат'},secondActive={...active,id:'synthetic-second-attempt',configuration:{id:second.id,title:second.title}};
 let release;const firstPending=new Promise(resolve=>{release=resolve});
 await setup({configurations:[configuration,second],list:[active,secondActive],active:async id=>id===configuration.id?firstPending:[secondActive]},async({posts})=>{
  assert.equal(document.querySelector('.exam-start-summary .exam-button-primary').disabled,true);
  await act(async()=>document.querySelectorAll('input[name=exam-format]')[1].click());
  assert.equal(document.querySelector('.exam-start-summary .exam-button-primary').getAttribute('href'),'/exams/attempts/'+secondActive.id);
  await act(async()=>release([active]));assert.equal(document.querySelector('.exam-start-summary .exam-button-primary').getAttribute('href'),'/exams/attempts/'+secondActive.id);
  assert.equal(document.querySelectorAll('.exam-continue a').length,2);assert.equal(posts.length,0);
 });
});
