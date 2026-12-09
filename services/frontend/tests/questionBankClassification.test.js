import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {parse} from '@babel/parser';
import {newDraft,payload,chooseExamTopic,classifiedForExam,storeDraft,restoreDraft,creationRequest} from '../src/question-bank/draft.js';
import {reviewQuestion,ReviewUncertainError} from '../src/question-bank/reviewQuestion.js';
const rules=JSON.parse(readFileSync(new URL('./bank-preview/blueprint.json',import.meta.url),'utf8')).topics;
const example=()=>({...chooseExamTopic({...newDraft(),subject:'second_subject'},'DB-15',rules),id:12,revision:2,exam_status:'draft'});

test('single-level topic fills the canonical title, topic code and level',()=>{
 const row=chooseExamTopic({...newDraft(),subject:'second_subject'},'DB-15',rules);
 assert.equal(row.difficulty,'C');assert.equal(row.exam_topic_code,'DB-15');
 assert.equal(row.topic,rules.find(t=>t.code==='DB-15').title);assert.equal(classifiedForExam(row,rules),true);
});
test('multi-level topic requires a deliberate choice and another topic resets it',()=>{
 let row=chooseExamTopic(newDraft(),'ADS-01',rules);assert.equal(row.difficulty,'');assert.equal(classifiedForExam(row,rules),false);
 row.difficulty='A';assert.equal(classifiedForExam(row,rules),true);
 row=chooseExamTopic(row,'ADS-06',rules);assert.equal(row.difficulty,'');assert.equal(classifiedForExam(row,rules),false);
 assert.equal(classifiedForExam({...row,difficulty:'C'},rules),true);
 assert.equal(classifiedForExam({...row,subject:'second_subject',difficulty:'A'},rules),false);
});
test('save includes classification but never sends the editorial approval or owner',()=>{
 const row={...example(),exam_status:'approved',owner:9};const body=payload(row);
 assert.equal(body.exam_topic_code,'DB-15');assert.equal(body.difficulty,'C');assert.equal(body.revision,2);
 assert.equal('exam_status' in body,false);assert.equal('owner' in body,false);
});
test('local recovery and uncertain create preserve exact classification and original request',()=>{
 const map=new Map();const storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const row=example();delete row.id;delete row.revision;const pending=creationRequest(row);
 storeDraft(storage,'author', {...row,_pendingCreate:pending},true);
 const restored=restoreDraft(storage,'author');assert.equal(restored.difficulty,'C');assert.equal(restored.exam_topic_code,'DB-15');
 assert.deepEqual(creationRequest({...restored,difficulty:'A'},restored._pendingCreate),pending);
});
test('review sends only revision and action, and accepts the server status',async()=>{
 const row=example(),calls=[];const api={post:async(path,body)=>{calls.push({path,body});return {data:{...row,revision:3,exam_status:'approved'}}}};
 const result=await reviewQuestion(api,row,'approve');
 assert.deepEqual(calls,[{path:'/quizzes/bank/12/exam-review/',body:{revision:2,action:'approve'}}]);
 assert.equal(result.confirmed,true);assert.equal(result.question.revision,3);
});
test('lost review response is confirmed by reading, without a second write',async()=>{
 const row=example();let writes=0,reads=0;
 const api={post:async()=>{writes++;throw new Error('Artificial lost response')},get:async()=>{reads++;return {data:{...row,revision:3,exam_status:'approved'}}}};
 const result=await reviewQuestion(api,row,'approve');assert.equal(result.confirmed,true);assert.equal(writes,1);assert.equal(reads,1);
});
test('a changed server question is loaded without falsely confirming the review',async()=>{
 const row=example();const latest={...row,revision:5,text:'A different synthetic question',exam_status:'draft'};
 const api={post:async()=>{throw {response:{status:400}}},get:async()=>({data:latest})};
 const result=await reviewQuestion(api,row,'approve');assert.equal(result.confirmed,false);assert.deepEqual(result.question,latest);
});
test('unknown review status remains uncertain; explicit refresh only reads',async()=>{
 const row=example();let writes=0;const api={post:async()=>{writes++;throw new Error('Artificial loss')},get:async()=>{throw new Error('Artificial loss')}};
 await assert.rejects(()=>reviewQuestion(api,row,'approve'),ReviewUncertainError);
 api.get=async()=>({data:{...row,revision:3,exam_status:'approved'}});
 const result=await reviewQuestion(api,row,'approve',{refreshOnly:true});assert.equal(writes,1);assert.equal(result.question.exam_status,'approved');
});
test('a response for another question never confirms a review',async()=>{
 const row=example(),api={post:async()=>({data:{...row,id:99,exam_status:'approved'}}),get:async()=>({data:{...row,id:99}})};
 await assert.rejects(()=>reviewQuestion(api,row,'approve'),ReviewUncertainError);
});
const source=readFileSync(new URL('../src/question-bank/QuestionBankPage.jsx',import.meta.url),'utf8');let reviewNode;
function walk(n){if(!n||typeof n!=='object')return;if(n.type==='VariableDeclarator'&&n.id?.name==='review')reviewNode=n.init;for(const [key,value] of Object.entries(n)){if(key==='loc')continue;if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value)}}
walk(parse(source,{sourceType:'module',plugins:['jsx']}));
function scopeFor(){
 const scope={storageKey:'synthetic-author',inflight:{current:false},dirty:false,pendingCreate:null,draft:example(),canReview:true,reviewQuestion,apiClient:{},c:{reviewed:'Reviewed',withdrawn:'Withdrawn',statusRefreshed:'Loaded',reviewConflict:'Changed',reviewUncertain:'Unknown'}};
 for(const [setter,key] of Object.entries({setSaving:'saving',setReviewState:'reviewState',setError:'error',setMessage:'message',setDraft:'draft',setDirty:'dirty',setReload:'reload'}))scope[setter]=value=>{scope[key]=value};
 scope.run=new Script('('+source.slice(reviewNode.start,reviewNode.end)+')').runInNewContext(scope);return scope;
}
test('real review handler blocks dirty, unsaved and unauthorized forms',async()=>{
 for(const mutate of [s=>{s.dirty=true},s=>{s.canReview=false},s=>{s.draft.id=null},s=>{s.pendingCreate={key:'pending'}}]){
  const scope=scopeFor();let calls=0;scope.apiClient.post=async()=>{calls++};mutate(scope);await scope.run('approve');assert.equal(calls,0);
 }
});
test('real review handler freezes an uncertain status until a confirmed refresh',async()=>{
 const scope=scopeFor();const row=scope.draft;
 scope.apiClient={post:async()=>{throw new Error('Artificial response loss')},get:async()=>{throw new Error('Artificial read loss')}};
 await scope.run('approve');assert.equal(scope.saving,true);assert.equal(scope.reviewState,'uncertain');assert.equal(scope.message,'');assert.equal(scope.draft.exam_status,'draft');
 scope.apiClient.get=async()=>({data:{...row,revision:3,exam_status:'approved'}});
 await scope.run('approve',true);assert.equal(scope.saving,false);assert.equal(scope.reviewState,'idle');assert.equal(scope.draft.exam_status,'approved');assert.equal(scope.message,'Loaded');
});
