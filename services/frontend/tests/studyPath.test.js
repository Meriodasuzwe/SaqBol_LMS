import test from 'node:test';
import assert from 'node:assert/strict';
import {studyPath, reviewLinks} from '../src/learning/studyPath.js';

function fixture() {
  const lessons = [1,2,3].map(id => ({
    id, topic: id, steps: [1,2].map(n => ({id: id*10+n, done:false})),
  }));
  return {topics:[{id:1},{id:2},{id:3}], courses:[{id:1,language:'ru',lessons}]};
}

test('start without invented progress, resume exact step, skip completed topics', () => {
  const row = fixture();
  const [course] = row.courses;
  assert.equal(studyPath(row,'ru').next.url,'/lesson/1?step=11');
  course.position = {step:22,viewed_at:'2026-01-02'};
  course.lessons[0].steps.forEach(s=>s.done=true);
  const path = studyPath(row,'ru');
  assert.equal(path.resume.url,'/lesson/2?step=22');
  assert.equal(path.next.lesson.id,3);
  assert.equal(path.completed.size,1);
  course.lessons[1].steps[1].done=true;
  assert.equal(studyPath(row,'ru').resume.step.id,21);
  course.lessons.forEach(l=>l.steps.forEach(s=>s.done=true));
  const final = studyPath(row,'ru');
  assert.equal(final.completed.size,3);
  assert.equal(final.next,undefined);
  assert.equal(final.resume,undefined);
});

test('aggregate sections within one course without double-counting translations or locked content',()=>{
  const row=fixture();
  const [course]=row.courses;
  course.lessons[0].steps.forEach(s=>s.done=true);
  course.lessons.push({id:4,topic:1,steps:[{id:41,done:false}]});
  delete course.lessons[1].steps;
  course.position={step:99,viewed_at:'2026-01-01'};
  assert.equal(studyPath(row,'ru').resume.step.id,41);
  course.lessons.at(-1).steps[0].done=true;
  row.courses.push({id:2,language:'kk',lessons:[{id:5,topic:1,steps:[{id:51,done:true}]}]});
  const path=studyPath(row,'kk');
  assert.equal(path.completed.size,1);
  assert.equal(path.next.lesson.id,3);
});

test('review only unresolved topics in the current subject with valid lesson links',()=>{
  const path=studyPath(fixture(),'ru');
  const topic=(id,left,frequency)=>({study:{id,step_id:id*10+1,attempt_id:'exam'},remaining_count:left,affected_attempts:frequency});
  const links=reviewLinks([{topics:[topic(3,0,5),topic(9,1,7),topic(1,1,1),topic(2,2,3),topic(2,1,1)]}],path);
  assert.deepEqual(links.map(x=>x.url),['/lesson/2?step=21&exam=exam','/lesson/1?step=11&exam=exam']);
});
