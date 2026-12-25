import test from 'node:test';
import assert from 'node:assert/strict';
import {homePlan} from '../src/student/homePlan.js';

const program = {code:'M094'};
const preference = {program_code:'M094', language:'ru', goal:{format:'scientific',total:120}};
const config = {id:'ru', program, language:'ru', available:true, format:'profile', max_points:70};
const first = {id:1, topic:9, steps:[{id:11},{id:12}]};
const course = {id:1,language:'ru',open_study:true, lessons:[first]};
const position = {step:12,viewed_at:'2026-01-01'};
const row = {program,topics:[{id:9}],courses:[course]};
const topic = {practice_key:'topic',practice_count:4,remaining_count:2,affected_attempts:3};
const group = {program_code:program.code,language:'ru',max_points:70,topics:[topic],
  attempts:[{id:'one',completed_at:'2026-01-01',earned_points:42}]};

function plan(changes={}) {
  return homePlan({preference,programs:[program],attempts:[],rows:[row],groups:[],
    configurations:[config],language:'kk',...changes});
}

test('home offers an available subject exam without treating its score as a 150-point total',()=>{
  assert.equal(plan().primary,'exam');
  assert.equal(plan({groups:[group]}).max,70);
  for (const change of [{available:false},{is_demo:true},{language:'kk'},{program:{code:'M001'}}]) {
    assert.equal(plan({configurations:[{...config,...change}]}).primary,'lesson');
  }
});

test('home gives active attempts priority, then resumes at the exact step',()=>{
  const rows = [{...row,courses:[{...course,position}]}];
  const other = {configuration:{...config,language:'kk'}};
  const mine = {configuration:config};
  const active = plan({rows,groups:[group],attempts:[other,mine]});
  assert.equal(active.primary,'active');
  assert.equal(active.active,mine);
  assert.equal(plan({attempts:[other]}).active,other);
  const resume = plan({rows,groups:[group]});
  assert.equal(resume.primary,'resume');
  assert.equal(resume.resume.url,'/lesson/1?step=12');
});

test('home suggests frequent outstanding mistakes and moves on when resolved',()=>{
  const lesser = {...topic,practice_key:'less',affected_attempts:1};
  const before = plan({groups:[{...group,topics:[lesser,topic]}]});
  assert.equal(before.primary,'practice');
  assert.equal(before.practice,topic);
  const after = plan({groups:[{...group,topics:[{...topic,remaining_count:0}]}]});
  assert.equal(after.primary,'lesson');
  assert.equal(after.next.url,'/lesson/1?step=11');
  assert.equal(after.latest.id,'one');
});

test('home does not mix topics or results across languages and programmes',()=>{
  for (const change of [{language:'kk'},{program_code:'M057'}]) {
    const result = plan({groups:[{...group,...change}]});
    assert.equal(result.primary,'exam');
    assert.equal(result.latest,undefined);
    assert.equal(result.practice,undefined);
  }
  const other = plan({rows:[{...row,courses:[{...course,position,language:'kk'}]}]});
  assert.equal(other.resume,undefined);
});

test('a grants-only programme never suggests M094 study material',()=>{
  const data = {programs:[program,{code:'M057',tracks:['scientific']}],
    preference:{...preference,program_code:'M057'},groups:[group]};
  const result = plan(data);
  assert.equal(result.primary,'grants');
  assert.ok(!result.exam && !result.practice && !result.next && !result.latest);
});

test('home avoids direct links to locked lessons and handles an empty catalogue',()=>{
  const rows = [{...row,courses:[{...course,position,open_study:false}]}];
  assert.equal(plan({rows,configurations:[]}).primary,'courses');
  assert.equal(plan({preference:null,programs:[],rows:[],configurations:[]}).primary,'setup');
});
