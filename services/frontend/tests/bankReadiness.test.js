import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {Script} from 'node:vm';
import {buildSync} from 'esbuild';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {JSDOM} from 'jsdom';
import {readinessSummary} from '../src/question-bank/readiness.js';
import {readinessMessages} from '../src/question-bank/readinessCopy.js';
const topics=JSON.parse(readFileSync(new URL('./bank-preview/blueprint.json',import.meta.url))).topics;
function report(language='kk',available=()=>0){
 const requirements=topics.flatMap(t=>Object.entries(t.quotas).map(([difficulty,required])=>{
  const count=available(t.code,difficulty,required);
  return {subject:t.subject,topic_code:t.code,topic_title:t.title,difficulty,required,available:count,missing:Math.max(0,required-count)};
 }));
 return {language,ready:requirements.every(r=>!r.missing),requirements,invalid_approved_questions:[]};
}
test('coverage is per quota: a surplus cannot cover another topic or level',()=>{
 const data=report('kk',(code,level)=>code==='ADS-01'&&level==='A'?100:code==='DB-09'?1:0);
 const groups=readinessSummary(data,topics,'kk');
 assert.deepEqual(groups.map(g=>[g.required,g.covered,g.missing]),[[30,2,28],[20,1,19]]);
 assert.equal(groups[0].rows[0].available,100);assert.equal(data.ready,false);
});
test('empty and full banks preserve the 30+20 quotas',()=>{
 assert.deepEqual(readinessSummary(report(),topics,'kk').map(g=>g.missing),[30,20]);
 assert.deepEqual(readinessSummary(report('ru',(_c,_d,n)=>n+2),topics,'ru').map(g=>[g.covered,g.missing]),[[30,0],[20,0]]);
});
test('incomplete, inconsistent or wrong-language reports never appear ready',()=>{
 for(const change of [r=>r.requirements.pop(),r=>{r.ready=true},r=>{r.language='ru'},r=>{r.requirements[0].missing=0},r=>{r.requirements[0].available=-1},r=>{r.requirements[0].available='2'},r=>{r.requirements[0]=r.requirements[1]}]){
  const data=report();change(data);assert.throws(()=>readinessSummary(data,topics,'kk'));
 }
});
test('RU KK EN readiness copy has matching nonempty keys',()=>{
 for(const lang of ['kk','en'])assert.deepEqual(Object.keys(readinessMessages[lang]).sort(),Object.keys(readinessMessages.ru).sort());
 for(const messages of Object.values(readinessMessages))for(const value of Object.values(messages))assert.ok(value.trim());
});
// Mount the real React component; only the external HTTP transport is artificial.
const compiled=buildSync({entryPoints:[new URL('../src/question-bank/BankReadiness.jsx',import.meta.url).pathname.replace(/^\/(.:)/,'$1')],bundle:true,platform:'node',format:'cjs',jsx:'automatic',external:['react','react/jsx-runtime'],write:false}).outputFiles[0].text;
const module={exports:{}};new Script(compiled).runInNewContext({module,exports:module.exports,require:createRequire(import.meta.url)});
const BankReadiness=module.exports.default;
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}};
test('real readiness UI: language isolation, refresh, revisions, failure and unmount',async t=>{
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://synthetic.test/'});
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let root;
 const mount=async(apiClient,revision=0,extra={})=>{root=createRoot(document.getElementById('root'));await act(async()=>root.render(React.createElement(BankReadiness,{apiClient,topics,uiLanguage:'ru',revision,...extra})));};
 const click=async text=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent===text);assert.ok(button,text);await act(async()=>button.click())};
 const unmount=async()=>{await act(async()=>root.unmount());root=null};
 try{
  await t.test('loads only GET, switches language without stale success, ignores late responses',async()=>{
   const calls=[],pending=[];const apiClient={get:path=>{calls.push(path);const p=deferred();pending.push(p);return p.promise}};
   await mount(apiClient);assert.match(document.body.textContent,/Проверяем квоты/);
   const change=async value=>act(async()=>{const select=document.querySelector('select');select.value=value;select.dispatchEvent(new window.Event('change',{bubbles:true}))});
   await change('ru');await act(async()=>pending[1].resolve({data:report('ru',(_c,_d,n)=>n)}));assert.match(document.body.textContent,/Квоты закрыты —/);
   await act(async()=>pending[0].resolve({data:report('kk')}));assert.match(document.body.textContent,/Квоты закрыты —/);
   await change('kk');assert.doesNotMatch(document.body.textContent,/Квоты закрыты —/);assert.match(document.body.textContent,/Проверяем квоты/);
   await act(async()=>pending[2].resolve({data:report('kk')}));assert.match(document.body.textContent,/ещё не хватает/);
   assert.deepEqual(calls,['/quizzes/bank/exam-pool/?language=kk','/quizzes/bank/exam-pool/?language=ru','/quizzes/bank/exam-pool/?language=kk']);await unmount();
  });
  await t.test('selecting a full subject never hides a deficit in the other subject',async()=>{
   const data=report('kk',(code,level,required)=>code==='DB-15'?0:required);
   await mount({get:async()=>({data})});
   assert.match(document.querySelector('tbody tr').textContent,/DB-15/);
   await act(async()=>{
    const subject=document.querySelector('.qbc-filter select');
    subject.value='first_subject';subject.dispatchEvent(new window.Event('change',{bubbles:true}));
   });
   assert.doesNotMatch(document.querySelector('tbody').textContent,/DB-15/);
   assert.match(document.querySelector('[role=status]').textContent,/ещё не хватает вопросов · 2/);
   await unmount();
  });
  await t.test('quota actions pass the exact row and selected report language, and respect disabled state',async()=>{
   const apiClient={get:async path=>({data:report(path.endsWith('ru')?'ru':'kk')})},actions=[];
   const onAddQuestion=(quota,language)=>actions.push({quota,language});
   await mount(apiClient,0,{onAddQuestion});
   const label='Добавить вопрос — DB-09 · Уровень B · Қазақша';
   assert.equal(document.querySelectorAll('.qb-quota-add').length,report().requirements.length);
   const button=[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===label);assert.ok(button);await act(async()=>button.click());
   assert.equal(actions[0].quota.topic_code,'DB-09');assert.equal(actions[0].quota.difficulty,'B');assert.equal(actions[0].language,'kk');
   await act(async()=>{const select=document.querySelector('select');select.value='ru';select.dispatchEvent(new window.Event('change',{bubbles:true}))});
   const ruButton=[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Добавить вопрос — ADS-01 · Уровень A · Русский');assert.ok(ruButton);await act(async()=>ruButton.click());assert.equal(actions[1].language,'ru');assert.equal(actions[1].quota.topic_code,'ADS-01');
   await act(async()=>root.render(React.createElement(BankReadiness,{apiClient,topics,uiLanguage:'ru',revision:0,onAddQuestion,addDisabled:true})));
   assert.ok([...document.querySelectorAll('.qb-quota-add')].every(b=>b.disabled));await act(async()=>document.querySelector('.qb-quota-add').click());assert.equal(actions.length,2);await unmount();
  });
  await t.test('refresh and bank revision re-read counts; table includes all topics and levels',async()=>{
   let count=0;const apiClient={get:async()=>{count++;return {data:report('kk')}}};
   await mount(apiClient);const before=count;assert.equal(document.querySelectorAll('tbody tr').length,topics.reduce((n,t)=>n+Object.keys(t.quotas).length,0));
   await click('Обновить готовность');assert.ok(count>before);const refreshed=count;
   await act(async()=>root.render(React.createElement(BankReadiness,{apiClient,topics,uiLanguage:'ru',revision:1})));assert.ok(count>refreshed);await unmount();
  });
  await t.test('failed refresh clears ready state and retry recovers; 403 is explicit',async()=>{
   let failure=false;const apiClient={get:async()=>{if(failure)throw {response:{status:503}};return {data:report('kk',(_c,_d,n)=>n)}}};
   await mount(apiClient);failure=true;await click('Обновить готовность');assert.match(document.querySelector('[role=alert]').textContent,/Не удалось/);assert.doesNotMatch(document.body.textContent,/Квоты закрыты —/);
   failure=false;await click('Повторить проверку');assert.match(document.body.textContent,/Квоты закрыты —/);await unmount();
   await mount({get:async()=>{throw {response:{status:403}}}});assert.match(document.body.textContent,/Нет доступа/);await unmount();
  });
  await t.test('invalid reviewed rows are clearly excluded; unmount ignores pending request',async()=>{
   const data=report();data.invalid_approved_questions=[{question_id:999,fields:{text:'synthetic'}}];await mount({get:async()=>({data})});assert.match(document.querySelector('[role=alert]').textContent,/исключённые сервером из подбора: 1/);await unmount();
   const pending=deferred();await mount({get:()=>pending.promise});await unmount();await act(async()=>pending.resolve({data:report()}));assert.equal(document.getElementById('root').textContent,'');
  });
 }finally{if(root)await unmount();dom.window.close();delete globalThis.window;delete globalThis.document;delete globalThis.IS_REACT_ACT_ENVIRONMENT}
});
