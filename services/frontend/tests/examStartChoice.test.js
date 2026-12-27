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
import * as preferences from '../src/learning/preparation.js';
const api={};
function load(file){
 const source=readFileSync(new URL('../src/exams/'+file,import.meta.url),'utf8');
 const code=transformSync(source,{loader:'jsx',format:'cjs',jsx:'automatic'}).code,module={exports:{}};
 new Script(code).runInNewContext({module,exports:module.exports,crypto:globalThis.crypto,AbortController,document:globalThis.document,require:name=>{
  if(name==='../learning/PreparationForm')return load('../learning/PreparationForm.jsx');
  if(name==='../learning/preparation'||name==='./preparation')return preferences;
  if(name==='./preparation.css')return {};
  if(name==='react-i18next')return {useTranslation:()=>({i18n:{language:'ru'}})};
  if(name==='./ExamProgress')return load('ExamProgress.jsx');
  if(name==='./ExamMaterial')return load('ExamMaterial.jsx');
  if(name==='../Listening')return {Player:({path})=>React.createElement('audio',{src:path})};
  if(name==='../quizRecording')return {listeningCopy:()=>({})};
  if(name==='./TopicPractice')return load('TopicPractice.jsx');
  if(name==='../question-bank/QuestionImage')return ()=>null;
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
  if(path==='courses/preparation/')return {data:{programs:[configuration.program],preference:options.preference||null}};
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
test('saved study language selects the matching exam without starting it',async()=>{
 const kk={...configuration,id:'profile-kk',language:'kk'};
 const preference={program_code:'M094',language:'kk'};
 await setup({preference,configurations:[configuration,kk],active:async()=>[]},async({posts,gets})=>{
  assert.equal(document.querySelector('input[name=exam-format]:checked').value,kk.id);
  assert.deepEqual(gets.map(g=>g.query?.params?.configuration_id).filter(Boolean),[kk.id]);
  assert.equal(posts.length,0);
 });
 await setup({preference,active:async()=>[]},async({posts})=>{
  assert.equal(document.querySelector('input[name=exam-format]:checked'),null);
  assert.equal(document.querySelector('.exam-start-summary'),null);
  assert.equal(posts.length,0);
 });
});

test('progress shows the actual score series and switches to separate language history',async()=>{
 const attempts=[42,39,46].map((earned_points,i)=>({id:'a'+i,earned_points,completed_at:'2026-12-1'+i+'T10:00:00Z'}));
 const topic={section_id:'second_subject',section_title:'Базы данных',title:'SQL',affected_attempts:2,attempts:3,
  incorrect:2,partial:1,unanswered:1,review_attempt_id:'a2',question_id:34};
 const group={configuration_id:'kk-profile',language:'kk',title:'M094',max_points:70,attempts,topic_attempts:3,topics:[topic]};
 const single={...group,configuration_id:'ru-profile',language:'ru',attempts:attempts.slice(0,1),topic_attempts:0,topics:[]};
 const history=[{...active,status:'completed',completed_at:attempts[2].completed_at}];
 await setup({active:async()=>[],history,progress:async()=>({groups:[group,single]})},async({dom,posts,click})=>{
  assert.equal(document.querySelector('.exam-progress'),null);
  await click('Мои результаты');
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

test('practice keeps shared playback and switches frozen materials across attempts',async()=>{
 const history=[{...active,status:'completed',completed_at:active.started_at,earned_points:82}];
 const topic={title:'Listening',topic_code:'EN-LISTEN',section_id:'english',section_title:'English',
  affected_attempts:1,attempts:1,incorrect:4,review_attempt_id:'a1',question_id:1,practice_key:'audio',practice_count:4};
 const group={configuration_id:'full',language:'ru',title:'M094',max_points:150,attempts:history,topic_attempts:1,topics:[topic]};
 const questions=[1,2,3,4].map(id=>({id,text:'Task '+id,response_type:'single',choices:[{id,text:'Option'}],
  attempt_id:id<=2?'a1':'a2',material_id:id===4?'read':'rec'}));
 const materials={a1:{rec:{audio:true}},a2:{rec:{audio:true},read:{passage:'Shared passage'}}};
 await setup({active:async()=>[],history,progress:async()=>({groups:[group]}),post:async()=>({data:{questions,materials}})},async({click})=>{
  await click('Мои результаты');
  await act(async()=>document.querySelector('.exam-topic-row summary').click());
  await click('Тренироваться · 4');
  const dialog=document.querySelector('.exam-practice');
  const player=()=>dialog.querySelector('audio');
  const first=player();
  assert.equal(first.getAttribute('src'),'exams/attempts/a1/audio/rec/');
  await click('Следующий вопрос',dialog);
  assert.equal(player(),first);
  await click('Следующий вопрос',dialog);
  assert.equal(player().getAttribute('src'),'exams/attempts/a2/audio/rec/');
  await click('Следующий вопрос',dialog);
  assert.equal(player(),null);
  assert.match(dialog.querySelector('details').textContent,/Shared passage/);
 });
});

test('topic practice retains choices on failure, reveals explanations after checking and restarts cleanly',async()=>{
 const topic={title:'SQL',section_id:'second_subject',section_title:'Базы данных',affected_attempts:1,attempts:1,
  incorrect:1,partial:0,unanswered:1,review_attempt_id:'a1',question_id:31,practice_key:'example',practice_count:2};
 const history=[{...active,status:'completed',completed_at:active.started_at,earned_points:65}];
 const group={configuration_id:'kk',language:'kk',title:'M094',max_points:70,attempts:history,topic_attempts:1,topics:[topic]};
 const questions=[1,2].map(id=>({id,text:'Task '+id,response_type:'multiple',
  choices:[1,2].map(i=>({id:2*(id-1)+i,text:'Option '+i}))}));
 let fail=true;
 const post=async(path,body)=>{
  assert.equal(body.practice_key,topic.practice_key);
  if(path==='exams/practice/')return {data:{questions}};
  assert.equal(path,'exams/practice/check/');
  if(fail){fail=false;throw Error('offline')}
  return {data:{correct_count:1,total_questions:2,score:50,questions:[
   {id:1,is_correct:true,correct_choice_ids:[1,2],explanation:'Test explanation'},
   {id:2,is_correct:false,correct_choice_ids:[4],explanation:'Second explanation'}]}};
 };
 await setup({active:async()=>[],history,progress:async()=>({groups:[group]}),post},async({click,posts})=>{
  await click('Мои результаты');
  await act(async()=>document.querySelector('.exam-topic-row summary').click());
  await click('Тренироваться · 2');
  const dialog=document.querySelector('.exam-practice');
  assert.ok(dialog.open);
  for(const box of dialog.querySelectorAll('input'))await act(async()=>box.click());
  await click('Закрыть',dialog);
  await click('Вернуться к вопросам',dialog);
  assert.equal(dialog.querySelectorAll(':checked').length,2);
  await click('Следующий вопрос',dialog);
  assert.equal(dialog.querySelectorAll(':checked').length,0);
  await click('Проверить ответы',dialog);
  assert.ok(dialog.querySelector('[role=alert]'));
  assert.equal(dialog.querySelector('.exam-explanation'),null);
  await click('Проверить ответы',dialog);
  assert.match(dialog.textContent,/1 \/ 2 \(50%\)/);
  assert.match(dialog.textContent,/Test explanation/);
  assert.equal(dialog.querySelectorAll(':checked').length,2);
  assert.equal(dialog.querySelector('fieldset').disabled,true);
  assert.deepEqual(JSON.parse(JSON.stringify(posts[2].body.answers)),[
    {question_id:1,choice_ids:[1,2]}, {question_id:2,choice_ids:[]}]);
  await click('Пройти заново',dialog);
  assert.equal(dialog.querySelector('.exam-explanation'),null);
  assert.equal(dialog.querySelectorAll(':checked').length,0);
  await click('Закрыть',dialog);
  assert.equal(document.querySelector('.exam-practice'),null);
  assert.equal(posts.length,3);
 });
});

test('corrections survive closing the dialog and shortened retries keep the full set available',async()=>{
 const history=[{...active,status:'completed',completed_at:active.started_at,earned_points:52}];
 const topic={title:'SQL',section_id:'second_subject',section_title:'Базы данных',attempts:1,affected_attempts:1,
  incorrect:1,partial:0,unanswered:1,review_attempt_id:'a1',question_id:31,practice_key:'full',practice_count:2,
  remaining_count:2,remaining_key:null};
 const group={configuration_id:'kk',language:'kk',title:'M094',max_points:70,attempts:history,topic_attempts:1,topics:[topic]};
 const question=(id,text)=>({id,text,response_type:'single',choices:[{id,text:'Option'}]});
 const post=async(path,body)=>{
  const full=body.practice_key==='full';
  const questions=full?[question(1,'First task'),question(2,'Second task')]:[question(1,'Second task')];
  if(path==='exams/practice/')return {data:{questions}};
  const correct=body.answers[0].choice_ids.length;
  return {data:{correct_count:correct,total_questions:questions.length,score:correct*100/questions.length,
   remaining_count:questions.length-correct,remaining_key:full?'rest':null,
   questions:questions.map(q=>({id:q.id,is_correct:q.id===1&&!!correct,correct_choice_ids:[q.id]}))}};
 };
 await setup({active:async()=>[],history,progress:async()=>({groups:[group]}),post},async({click,posts})=>{
  await click('Мои результаты');
  await act(async()=>document.querySelector('.exam-topic-row summary').click());
  const dialog=()=>document.querySelector('.exam-practice');
  const pick=()=>act(async()=>dialog().querySelector('input').click());
  await click('Тренироваться · 2');
  await pick();
  await click('Следующий вопрос',dialog());
  await click('Проверить ответы',dialog());
  await click('Повторить оставшиеся · 1',dialog());
  assert.equal(posts.at(-1).body.practice_key,'rest');
  assert.match(dialog().textContent,/Second task/);
  assert.equal(dialog().querySelector(':checked'),null);
  await click('Проверить ответы',dialog());
  await click('К моей динамике',dialog());
  assert.match(document.querySelector('.exam-practice-count').textContent,/1 из 2/);
  await click('Повторить оставшиеся · 1');
  assert.equal(posts.at(-1).body.practice_key,'rest');
  await pick();
  await click('Проверить ответы',dialog());
  await click('К моей динамике',dialog());
  assert.match(document.querySelector('.exam-practice-count').textContent,/2 из 2/);
  assert.doesNotMatch(document.querySelector('.exam-topic-actions').textContent,/оставшиеся/);
  await click('Повторить все · 2');
  assert.equal(posts.at(-1).body.practice_key,'full');
  assert.match(dialog().textContent,/First task/);
 });
});

test('failed progress request leaves history and start available',async()=>{
 const history=[{...active,status:'completed',completed_at:active.started_at}];
 await setup({active:async()=>[],history,progress:async()=>{throw Error('offline')}},async({click})=>{
  await click('Мои результаты');
  assert.ok(document.querySelector('.exam-history a'));
  assert.match(document.querySelector('[role=alert]').textContent,/динамику/);
  await click('Пройти пробник');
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
