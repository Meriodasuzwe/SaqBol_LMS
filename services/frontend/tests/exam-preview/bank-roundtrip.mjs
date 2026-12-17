// Real session controller + real Django/ORM, only on the explicitly isolated bank runner.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createExamSession} from '../../src/exams/examSession.js';
const port=Number(process.argv[2]||4188);
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535);
const origin='http://127.0.0.1:'+port;
let access;
async function call(path,method='GET',body){
 const response=await fetch(origin+path,{method,headers:{'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 return {status:response.status,data:await response.json()};
}
async function real(path,method='GET',body){const response=await call('/api/'+path,method,body);if(response.status>=400)throw {response};return response;}
const control=(command,attempt_id)=>call('/__exam_preview__/control','POST',{command,attempt_id});
const state=async()=>{const result=await call('/__exam_preview__/state');assert.equal(result.data.isolated,true);assert.equal(result.data.database,'SQLite :memory:');return result.data};
// The server clock is response metadata, not persisted attempt content.
const durable=({server_time,...saved})=>saved;
try {
const bootstrap=await call('/__exam_preview__/bootstrap');assert.equal(bootstrap.data.isolated,true);assert.equal(bootstrap.data.bank_mode,true);
const config=bootstrap.data.configuration_id;assert.equal(config,'m094_profile_kk_v1');
const login=await call('/api/users/login/','POST',bootstrap.data.login);assert.equal(login.status,200);access=login.data.access;
const initial=await state();assert.equal(initial.counts.attempts,0);assert.equal(initial.counts.quizzes,0);assert.equal(initial.counts.bank_questions,0);
const configs=async()=>{const response=await real('exams/configurations/');return response.data.find(c=>c.id===config)};
assert.equal((await configs()).available,false);assert.ok((await configs()).unavailable_reason);
const start=key=>call('/api/exams/attempts/','POST',{configuration_id:config,request_id:key||randomUUID()});
assert.equal((await start()).status,400);assert.equal((await state()).counts.attempts,0);
console.log('PASS empty bank: unavailable configuration, HTTP400, no attempt/result writes');
assert.equal((await control('fill_bank')).status,200);assert.equal((await configs()).available,true);
const startKey=randomUUID(),started=await start(startKey);assert.equal(started.status,201);
const attempt=started.data,path='exams/attempts/'+attempt.id+'/';
assert.deepEqual(attempt.sections.map(s=>s.questions.length),[30,20]);
const serialized=JSON.stringify(attempt);for(const hidden of ['correct_choice_ids','explanation','is_correct','source_bank_id','exam_topic_code','difficulty'])assert.equal(serialized.includes('"'+hidden+'"'),false,hidden);
assert.equal((new Date(attempt.deadline)-new Date(attempt.started_at))/1000,6000);
const audit=(await control('audit_attempt',attempt.id)).data;assert.equal(audit.source,'question_bank');assert.equal(new Set(audit.bank_ids).size,50);
const blueprint=JSON.parse(readFileSync(new URL('../bank-preview/blueprint.json',import.meta.url)));
const expected=blueprint.topics.flatMap(t=>Object.entries(t.quotas).map(([difficulty,count])=>({topic_code:t.code,difficulty,count}))).sort((a,b)=>(a.topic_code+a.difficulty).localeCompare(b.topic_code+b.difficulty));
assert.deepEqual(audit.quotas,expected);assert.equal((await state()).counts.quizzes,0);
assert.deepEqual((await start(startKey)).data.sections,attempt.sections);assert.equal((await state()).counts.attempts,1);
console.log('PASS bank start: exact topic/level quotas, 30+20 distinct questions, 6000s, redaction, same UUID/snapshot');
const records=new Map(),storage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)};
const api={get:p=>real(p),patch:(p,b)=>real(p,'PATCH',b),post:(p,b)=>real(p,'POST',b)};
const recovery={storage,getOwnerId:async()=>(await real('users/me/')).data.id};
const session=()=>createExamSession({api,attemptId:attempt.id,recovery});
const multi=attempt.sections[1].questions[0],selected=[multi.choices[0].id,multi.choices[2].id];
let current=session();await current.load();current.setAnswer(multi.id,selected);current.toggleFlag(multi.id);current.setPosition('second_subject',multi.id);assert.equal(await current.flush(),true);await current.dispose();
// New controller and empty browser storage prove server resume, not only local recovery.
records.clear();current=session();await current.load();assert.deepEqual(current.getSnapshot().answers[multi.id],selected);assert.ok(current.getSnapshot().flaggedQuestionIds.includes(multi.id));assert.equal(current.getSnapshot().lastQuestionBySection.second_subject,multi.id);
assert.deepEqual(current.getSnapshot().attempt.sections,attempt.sections);assert.equal(current.getSnapshot().attempt.deadline,attempt.deadline);
assert.equal((await control('audit_attempt',attempt.id)).data.snapshot_hash,audit.snapshot_hash);
console.log('PASS server resume: all selected choices, flag, position, same questions and unchanged deadline');
await control('mutate_bank');assert.equal((await configs()).available,false);assert.equal((await start()).status,400);
const resumed=await real(path);assert.deepEqual(resumed.data.sections,attempt.sections);assert.equal((await control('audit_attempt',attempt.id)).data.snapshot_hash,audit.snapshot_hash);
for(const answer of audit.correct_answers)assert.equal(current.setAnswer(answer.question_id,answer.choice_ids),true);
await control('lose_next_finish_response');assert.equal(await current.finish(),false);assert.equal(current.getSnapshot().finishUncertain,true);assert.equal(await current.retryFinish(),true);
const result=(await real(path+'result/')).data,review=(await real(path+'review/')).data;
assert.equal(result.result.grading.earned_points,70);assert.equal(result.result.grading.max_points,70);
assert.deepEqual(result.topics_to_review, []);
assert.deepEqual(result.result.grading.sections.first_subject.earned_points,30);assert.equal(result.result.grading.sections.second_subject.earned_points,40);
for(const section of review.sections)for(const q of section.questions){const key=audit.correct_answers.find(a=>a.question_id===q.id);assert.deepEqual(q.selected_choice_ids,key.choice_ids);assert.ok(q.explanation.startsWith('Искусственное объяснение'));assert.equal(q.earned_points,section.id==='first_subject'?1:2);assert.equal('difficulty' in q,false)}
const completed=await state();assert.equal(completed.counts.attempts,1);assert.equal(completed.counts.results,1);assert.equal(completed.counts.details,1);assert.equal(completed.counts.answers,50);
await control('mutate_bank');assert.deepEqual(durable((await real(path+'result/')).data),durable(result));assert.deepEqual(durable((await real(path+'review/')).data),durable(review));assert.equal((await control('audit_attempt',attempt.id)).data.snapshot_hash,audit.snapshot_hash);
await current.dispose();
console.log('PASS finish: 70/70 (30+40), lost acknowledgement retry, one result/detail, 50 answers, immutable review after bank edits');
await control('fill_bank');const empty=await start();assert.equal(empty.status,201);
const finish=await real('exams/attempts/'+empty.data.id+'/finish/','POST',{request_id:randomUUID(),revision:0,answers:[]});assert.equal(finish.data.result.grading.earned_points,0);assert.equal(finish.data.result.grading.max_points,70);
const missed = (await real('exams/attempts/' + empty.data.id + '/result/')).data.topics_to_review;
assert.equal(missed.reduce((sum, topic) => sum + topic.max_points, 0), 70);
const links = missed.flatMap(topic => topic.questions);
assert.equal(links.length, 50);
assert.equal(new Set(links.map(q => q.id)).size, 50);
assert.ok(links.every(q => q.answer_state === 'unanswered'));
const anonymous=await fetch(origin+'/api/'+path+'review/');assert.equal(anonymous.status,401);
console.log('PASS zero answers: 0/70; unauthenticated review rejected');
const progress = (await real('exams/progress/')).data.groups;
assert.equal(progress.length, 1);
assert.deepEqual(progress[0].attempts.map(row => row.earned_points), [70, 0]);
assert.equal(progress[0].topic_attempts, 2);
assert.equal(progress[0].topics.reduce((n, row) => n + row.unanswered, 0), 50);
assert.ok(progress[0].topics.every(row => !row.affected_attempts && row.attempts === 2));
console.log('PASS progress: 70 then 0, all skips tracked separately');
const practiceTopic = progress[0].topics.find(t => t.section_id === 'first_subject');
const practice = { practice_key: practiceTopic.practice_key };
const packet = (await real('exams/practice/', 'POST', practice)).data;
assert.equal(packet.questions.length, 3);
for (const field of ['correct_choice_ids', 'is_correct', 'explanation', 'source_bank_id', 'difficulty']) {
  assert.equal(JSON.stringify(packet).includes('"'+field+'"'), false, field);
}
const graded = (await real('exams/practice/check/', 'POST', {
  ...practice, answers: packet.questions.slice(0, 2).map(q => ({question_id:q.id,choice_ids:[q.choices[0].id]})),
})).data;
assert.equal(graded.correct_count, 2);
assert.equal(graded.score, 66);
assert.ok(graded.questions.every(q => q.explanation && q.correct_choice_ids.length === 1));
assert.equal(practiceTopic.remaining_count, 3);
assert.equal(graded.remaining_count, 1);
assert.ok(graded.remaining_key);
const remaining = {practice_key: graded.remaining_key};
const retryItems = (await real('exams/practice/', 'POST', remaining)).data.questions;
assert.equal(retryItems.length, 1);
assert.equal(retryItems[0].text, packet.questions[2].text);
practiceTopic.remaining_count = 1;
practiceTopic.remaining_key = graded.remaining_key;
assert.deepEqual((await real('exams/progress/')).data.groups, progress);
console.log('PASS practice: two corrections persisted, only the skip left to retry, exam scores unchanged');
console.log(JSON.stringify({isolated:true,database:'SQLite :memory:',source:'question_bank',applicationMocks:false,scenarios:7,status:'PASS'}));

} catch(error) { console.error(error.stack); process.exitCode=1; }
