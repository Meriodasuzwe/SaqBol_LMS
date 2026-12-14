import test from 'node:test';
import assert from 'node:assert/strict';
import {bankCounts,emptyFilters,filterChange,libraryCopy,libraryQuery} from '../src/question-bank/library.js';
import {coverageRows} from '../src/question-bank/readiness.js';

test('list scopes review filters to exams and keeps search, pagination and classification',()=>{
  const filters={...emptyFilters,search:'C++',status:'draft',language:'kk',exam_topic_code:'ADS-01',difficulty:'A'};
  const query=new URL(libraryQuery(filters,2),'https://test.invalid').searchParams;
  assert.deepEqual(Object.fromEntries(query),{page:'2',search:'C++',language:'kk',exam_topic_code:'ADS-01',difficulty:'A',for_exam:'true',exam_status:'draft'});
  assert.equal(filterChange(filters,'subject','second_subject').exam_topic_code,'');
  assert.equal(filterChange(filters,'usage','training').status,'');
  assert.equal(filterChange({...filters,usage:'training'},'status','approved').usage,'');
  assert.equal(libraryQuery(emptyFilters,1),'/quizzes/bank/?page=1');
});

test('counters keep training-only questions out of exam totals',async()=>{
  const data=[{usage:'both',status:'approved'},{usage:'training',status:'draft'},{usage:'exam',status:'draft'}];
  const api={get:async path=>{
    const query=new URL(path,'https://test.invalid').searchParams;
    assert.equal(query.get('page_size'),'1');
    const rows=data.filter(r=>(!query.has('for_exam')||r.usage!=='training')&&(!query.has('exam_status')||query.get('exam_status')===r.status));
    return {data:{count:rows.length,results:rows.slice(0,1)}};
  }};
  assert.deepEqual(await bankCounts(api),{total:3,pending:1,approved:1});
  await assert.rejects(bankCounts({get:async()=>({data:{count:null}})}));
});

test('shortages across both subjects precede exact matches and reserves, without reordering source',()=>{
  const row=(topic_code,required,available)=>({topic_code,required,available,missing:Math.max(0,required-available)});
  const groups=[{subject:'first_subject',rows:[row('ADS-01',2,5),row('ADS-02',1,1),row('ADS-03',1,0)]},
    {subject:'second_subject',rows:[row('DB-15',2,0),row('DB-03',1,3)]}];
  const sorted=coverageRows(groups);
  assert.deepEqual(sorted.map(r=>r.topic_code),['DB-15','ADS-03','ADS-02','DB-03','ADS-01']);
  assert.deepEqual(sorted.map(r=>r.reserve),[0,0,0,2,3]);
  assert.deepEqual(coverageRows(groups,'first_subject').map(r=>r.topic_code),['ADS-03','ADS-02','ADS-01']);
  assert.equal(groups[0].rows[0].topic_code,'ADS-01');
});

test('every library label has Kazakh and English translations',()=>{
  for(const language of ['kk','en']){
    const dict=libraryCopy(language);
    assert.deepEqual(Object.keys(dict).sort(),Object.keys(libraryCopy('ru')).sort());
    assert.ok(Object.values(dict).every(value=>value.trim()));
  }
});
