import test from 'node:test';
import assert from 'node:assert/strict';
import {batchPlan,readBatch,storeResult} from '../src/question-bank/batchOcr.js';
import {updateRegions} from '../src/question-bank/shotRegion.js';
import {nextShot} from '../src/question-bank/shotQueue.js';
import {followingDraft,newDraft,payload} from '../src/question-bank/draft.js';

const shared={left:0,top:.15,right:.9,bottom:.7},custom={...shared,top:.25};
const shot=n=>({key:String(n),name:n+'.png',hash:'img'+n,batchId:'zip',batchRegion:shared});

test('advance stays in this upload, sorts by number, wraps once and excludes saved records',()=>{
  const rows=[shot(10),shot(2),{...shot(3),saved:9},{...shot(4),batchId:'another'}];
  assert.deepEqual(nextShot(rows,shot(2)),shot(10));
  assert.deepEqual(nextShot(rows,shot(10)),shot(2));
  assert.equal(nextShot(rows.slice(1),shot(2)),null);
});

test('the next screenshot gets no previous answer key, text, image or request id',()=>{
  const previous={...newDraft(),subject:'second_subject',language:'ru',text:'old',topic:'SQL',
    exam_topic_code:'DB-09',difficulty:'B',_shot:shot(1),_pendingCreate:{key:'before'},image_data:'old'};
  previous.choices[0].is_correct=true;
  const next=followingDraft(previous,shot(2));
  assert.equal(next.subject,'second_subject');
  assert.equal(next.language,'ru');
  assert.equal(next._shot.key,'2');
  assert.equal(next.topic+next.text+next.exam_topic_code+next.difficulty,'');
  assert.equal(next._pendingCreate,undefined);
  assert.equal(next.image_data,undefined);
  assert.ok(next.choices.every(item=>!item.is_correct&&!item.text));
  const sameTopic=followingDraft({...previous,_reuseTopic:true},shot(2));
  assert.equal(sameTopic.exam_topic_code,'DB-09');
  assert.equal(sameTopic.difficulty,'B');
  assert.ok(!('_reuseTopic' in payload(sameTopic)));
});

test('one archive and language at a time, excluding finished questions',()=>{
  const active={...shot(1),ocr:{kk:'done'}},other=shot(2);
  const rows=[active,other,{...shot(3),saved:1},{...shot(4),batchId:'other'}];
  assert.deepEqual(batchPlan(rows,active,'kk'),{total:2,remaining:[other]});
  assert.deepEqual(batchPlan(rows,active,'ru').remaining,[active,other]);
  assert.deepEqual(storeResult(active,active,'ru','new').ocr,{kk:'done',ru:'new'});
});

test('reapplying the frame only clears results for changed crops',()=>{
  const rows=[shot(1),{...shot(2),ownRegion:custom},{...shot(3),ownRegion:null}]
    .map(row=>({...row,ocr:{kk:'cached',ru:'text'}}));
  assert.deepEqual(updateRegions(rows,rows[0],'batch',{...shared}),rows);
  const changed=updateRegions(rows,rows[0],'batch',custom);
  assert.equal(changed[0].ocr,undefined);
  assert.deepEqual(changed.slice(1),rows.slice(1).map(row=>({...row,batchRegion:custom})));
  assert.equal(updateRegions(rows,rows[1],'inherit',null)[0].ocr,undefined);
});

test('a late worker cannot overwrite a newer result, changed crop, saved or replaced file',()=>{
  const row=shot(1);
  for(const next of [undefined,{saved:1},{key:'new'},{hash:'new'},{ownRegion:null},{ocr:{kk:'new'}}]){
    assert.equal(storeResult(next&&{...row,...next},row,'kk','stale'),null);
  }
});

test('reads individual regions sequentially and skips empty results',async()=>{
  const calls=[];
  const missed=await readBatch([shot(1),{...shot(2),ownRegion:custom},{...shot(3),ownRegion:null}],{
    signal:new AbortController().signal,progress:()=>{},
    load:async hash=>hash,
    read:async(hash,box)=>{calls.push(box);return hash==='img2'?'':hash},
    save:async(row,text)=>calls.push(text),
  });
  assert.deepEqual(missed,['2.png']);
  assert.deepEqual(calls,[shared,'img1',custom,null,'img3']);
});

test('stop leaves completed results intact and the next run skips them',async()=>{
  const ac=new AbortController(),rows=[shot(1),shot(2),shot(3)],opened=[];
  await readBatch(rows,{signal:ac.signal,progress:()=>{},
    load:async hash=>{opened.push(hash);return hash},
    read:async hash=>{if(hash==='img2')ac.abort();return 'text'},
    save:async(row,text)=>rows[0]=storeResult(row,row,'kk',text),
  });
  assert.deepEqual(opened,['img1','img2']);
  assert.deepEqual(batchPlan(rows,rows[0],'kk').remaining,[shot(2),shot(3)]);
});
