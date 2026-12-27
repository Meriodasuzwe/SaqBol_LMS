import test from 'node:test';
import assert from 'node:assert/strict';
import {goalProgress, goalLimits, courseLanguage, returningCourse, selectExam} from '../src/learning/preparation.js';

const kk = {program_code:'M094',language:'kk'};
const ru = {...kk,language:'ru'};
const configs = [
  {id:'demo',is_demo:true,available:true,language:'kk',program:{code:'M094'}},
  {id:'other',available:true,language:'kk',program:{code:'OTHER'}},
  {id:'ru',available:true,language:'ru',program:{code:'M094'}},
  {id:'kk',available:true,language:'kk',program:{code:'M094'}},
];

test('respect programme and language without auto-starting another language or demo',()=>{
  assert.equal(selectExam(configs,kk),'kk');
  assert.equal(selectExam(configs,ru),'ru');
  assert.equal(selectExam(configs.slice(0,3),kk),'');
  assert.equal(selectExam(configs,kk,'ru'),'ru');
  assert.equal(selectExam(configs,kk,'invalid'),'kk');
  assert.equal(selectExam([{...configs[2],available:false},configs[3]],ru,'ru'),'');
});

test('returning from a lesson keeps its subject and temporary language without changing preferences',()=>{
  const row={program:{code:'M094'},subject:{code:'DB'},courses:[{id:8,language:'ru'},{id:9,language:'kk'}]};
  const rows=[{courses:[]},row];
  const target=returningCourse(rows,'9');
  assert.deepEqual(target,{program:row.program,subject:'DB',language:'kk'});
  for (const pref of [null,ru,kk]) {
    assert.deepEqual(courseLanguage(row,pref,target.language).courses,[row.courses[1]]);
  }
  assert.equal(courseLanguage(row,ru).courses[0].id,8);
  assert.equal(returningCourse(rows,'999'),null);
});

test('an alternate course is opt-in and never changes the study preference',()=>{
  const row={courses:[{id:1,language:'ru'}]};
  const empty=courseLanguage(row,kk);
  assert.equal(empty.missing,true);
  assert.equal(empty.alternate,'ru');
  assert.deepEqual(empty.courses,[]);
  const fallback=courseLanguage(row,kk,'ru');
  assert.equal(fallback.switched,true);
  assert.equal(fallback.courses[0].id,1);
  assert.equal(courseLanguage(row,kk).courses.length,0);
  assert.equal(courseLanguage(row,null),row);
  row.courses.push({id:2,language:'kk'});
  assert.deepEqual(courseLanguage(row,kk).courses.map(c=>c.id),[2]);
  assert.equal(courseLanguage(row,ru).courses[0].id,1);
});

test('goal tracks only the latest matching profile score, including zero', () => {
  const pref = {program_code:'M094', language:'kk', goal:{format:'profile', total:60}};
  const group = {program_code:'M094',language:'kk',format:'profile',max_points:70,
    attempts:[{earned_points:65},{earned_points:0}]};
  for (const other of [{language:'ru'}, {program_code:'M001'}, {format:'scientific'}, {max_points:150}]) {
    assert.equal(goalProgress(pref,[{...group,...other}]).remaining,null);
  }
  assert.equal(goalProgress(pref,[group]).remaining,60);
  assert.equal(goalProgress(pref,[{...group,attempts:group.attempts.slice(0,1)}]).remaining,0);
});

test('scientific target never treats a profile result as a score out of 150', () => {
  const pref = {program_code:'M094', language:'ru', goal:{format:'scientific',total:120}};
  const groups = [{program_code:'M094',language:'ru',format:'profile',max_points:70,attempts:[{earned_points:48}]}];
  assert.equal(goalProgress(pref,groups).remaining,null);
  pref.goal.sections = {english:40,readiness:25,first_subject:25,second_subject:30};
  assert.equal(goalProgress(pref,groups).remaining,7);
  assert.equal(Object.values(goalLimits('scientific')).reduce((a,b)=>a+b),150);
  assert.equal(Object.values(goalLimits('profile')).reduce((a,b)=>a+b),70);
});

test('full goal tracks the matching complete exam independently of profile history', () => {
  const pref = {program_code:'M094', language:'ru', goal:{format:'scientific',total:120}};
  const full = {program_code:'M094',language:'ru',format:'scientific',max_points:150,attempts:[{earned_points:103}]};
  const profile = {...full,format:'profile',max_points:70,attempts:[{earned_points:55}]};
  assert.equal(goalProgress(pref,[profile,full]).remaining,17);
  assert.equal(goalProgress(pref,[profile,{...full,language:'kk'}]).remaining,null);
  pref.goal = {format:'profile',total:60};
  assert.equal(goalProgress(pref,[full,profile]).remaining,5);
});
