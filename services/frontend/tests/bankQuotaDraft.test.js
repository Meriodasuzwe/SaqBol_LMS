import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {parse} from '@babel/parser';
import {newDraft,chooseExamTopic,classifiedForExam,payload,restoreDraft,storeDraft} from '../src/question-bank/draft.js';
const source=readFileSync(new URL('../src/question-bank/QuestionBankPage.jsx',import.meta.url),'utf8');
const topics=JSON.parse(readFileSync(new URL('./bank-preview/blueprint.json',import.meta.url))).topics;
const nodes=[];
function walk(node){if(!node||typeof node!=='object')return;nodes.push(node);for(const [key,value] of Object.entries(node)){if(key==='loc')continue;if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value)}}
walk(parse(source,{sourceType:'module',plugins:['jsx']}));
const handler=nodes.find(n=>n.type==='VariableDeclarator'&&n.id?.name==='startForQuota');assert.ok(handler);
const row=(code,difficulty)=>{const topic=topics.find(t=>t.code===code);return {topic_code:code,subject:topic.subject,difficulty}};
function scopeFor(){
 const scope={canReview:true,storageKey:'synthetic-author',saving:false,inflight:{current:false},pendingCreate:null,dirty:false,examTopics:topics,newDraft,chooseExamTopic,window:{confirm:()=>true},c:{discard:'Discard artificial draft?'},draft:{...newDraft(),id:41,revision:3,exam_status:'approved',text:'Existing saved synthetic question'},heading:{current:{focus(){scope.focused=true}}}};
 for(const [setter,key] of Object.entries({setDraft:'draft',setDirty:'dirty',setError:'error',setMessage:'message'}))scope[setter]=value=>{scope[key]=value};
 scope.run=new Script('('+source.slice(handler.init.start,handler.init.end)+')').runInNewContext(scope);
 return scope;
}
test('actual quota handler prepares a new exam draft with exact language, topic and level, without a write',()=>{
 for(const [code,level,language] of [['DB-09','B','ru'],['ADS-01','A','kk'],['ADS-01','B','ru']]){
  const scope=scopeFor();let requests=0;scope.apiClient={post:()=>{requests++},put:()=>{requests++}};
  scope.run(row(code,level),language);
  assert.equal(scope.draft.subject,row(code,level).subject);assert.equal(scope.draft.language,language);assert.equal(scope.draft.exam_topic_code,code);assert.equal(scope.draft.difficulty,level);
  assert.equal(scope.draft.topic,topics.find(t=>t.code===code).title);assert.equal(scope.draft.usage,'exam');assert.equal(classifiedForExam(scope.draft,topics),true);
  assert.equal(scope.draft.text,'');assert.equal(scope.draft.explanation,'');assert.equal(scope.draft.choices.length,2);assert.ok(scope.draft.choices.every(c=>!c.is_correct&&!c.text));
  assert.equal(scope.draft.id,undefined);assert.equal(scope.draft.revision,undefined);assert.equal(scope.draft.exam_status,undefined);assert.equal(scope.dirty,true);assert.equal(scope.focused,true);assert.equal(requests,0);
  assert.equal('exam_status' in payload(scope.draft),false);assert.equal('revision' in payload(scope.draft),false);
 }
});
test('cancelled replacement preserves every unsaved field and leaves focus unchanged',()=>{
 const scope=scopeFor();scope.dirty=true;scope.draft.choices[0].text='Artificial unsaved answer';scope.error='Original error';const original=structuredClone(scope.draft);let confirmations=0;
 scope.window.confirm=message=>{assert.equal(message,scope.c.discard);confirmations++;return false};scope.run(row('DB-09','B'),'ru');
 assert.deepEqual(scope.draft,original);assert.equal(scope.dirty,true);assert.equal(scope.error,'Original error');assert.equal(scope.focused,undefined);assert.equal(confirmations,1);
});
test('confirmed replacement starts a fresh question and clears the previous status',()=>{
 const scope=scopeFor();scope.dirty=true;let confirmations=0;scope.window.confirm=()=>{confirmations++;return true};scope.error='Original error';scope.message='Original confirmation';scope.run(row('DB-15','C'),'kk');
 assert.equal(confirmations,1);assert.equal(scope.draft.exam_topic_code,'DB-15');assert.equal(scope.draft.text,'');assert.equal(scope.error,'');assert.equal(scope.message,'');assert.equal(scope.dirty,true);
});
test('unresolved create, saving, in-flight operation, missing author and unauthorized role cannot replace draft',()=>{
 for(const change of [s=>{s.pendingCreate={key:'synthetic-pending',body:{text:'Frozen question'}}},s=>{s.saving=true},s=>{s.inflight.current=true},s=>{s.storageKey=null},s=>{s.canReview=false}]){
  const scope=scopeFor();change(scope);const before=structuredClone(scope.draft),pending=scope.pendingCreate;scope.window.confirm=()=>assert.fail('No discard dialog during blocked operation');scope.run(row('DB-09','B'),'ru');
  assert.deepEqual(scope.draft,before);assert.equal(scope.pendingCreate,pending);assert.equal(scope.focused,undefined);
 }
});
test('unknown topic, wrong subject, invalid level and language cannot create a classified draft',()=>{
 for(const [quota,language] of [[{topic_code:'DB-99',subject:'second_subject',difficulty:'B'},'ru'],[{...row('DB-09','B'),subject:'first_subject'},'ru'],[row('DB-09','A'),'ru'],[row('DB-09','B'),'en']]){
  const scope=scopeFor(),before=structuredClone(scope.draft);scope.run(quota,language);assert.deepEqual(scope.draft,before);assert.equal(scope.focused,undefined);
 }
});
test('prefilled quota survives through the real browser draft persistence effect',()=>{
 const scope=scopeFor(),map=new Map();scope.run(row('ADS-01','B'),'ru');
 scope.browserDraftStorage={setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k),getItem:k=>map.get(k)};scope.browserSessionStorage={removeItem:()=>{}};scope.storeDraft=storeDraft;scope.setStorageProblem=value=>{scope.storageProblem=value};
 const effect=nodes.find(n=>n.type==='CallExpression'&&n.callee?.name==='useEffect'&&source.slice(n.arguments[0].start,n.arguments[0].end).includes('const stored=storeDraft('));assert.ok(effect);
 new Script('('+source.slice(effect.arguments[0].start,effect.arguments[0].end)+')').runInNewContext(scope)();
 const restored=restoreDraft(scope.browserDraftStorage,scope.storageKey);assert.equal(restored.exam_topic_code,'ADS-01');assert.equal(restored.difficulty,'B');assert.equal(restored.language,'ru');assert.equal(scope.storageProblem,false);
});
