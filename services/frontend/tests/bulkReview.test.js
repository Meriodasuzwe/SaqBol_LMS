import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewQuery, reviewPayload, confirmedReview, initialFilters} from '../src/question-bank/bulkReview.js';
import {moderationCopy} from '../src/question-bank/moderationCopy.js';

const draft = {id:7, revision:3, exam_status:'draft', usage:'both', text:'Synthetic'};
const next = {...draft, id:8, usage:'exam'};

test('moderation requests exam candidates on the requested page with filters', () => {
  const url = new URL(reviewQuery({...initialFilters, search:'C++', difficulty:'C', exam_topic_code:'DB-15'}, 2), 'http://test');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    ...initialFilters, search:'C++', difficulty:'C', exam_topic_code:'DB-15', for_exam:'true', page_size:'50', page:'2'
  });
});

test('send only explicitly selected question ids and displayed revisions', () => {
  assert.deepEqual(reviewPayload([draft], 'draft'), {action:'approve',items:[{id:7,revision:3}]});
  assert.equal(reviewPayload([{...draft,exam_status:'approved'}], 'approved').action, 'withdraw');
  for (const rows of [[], [draft,draft], [{...draft,revision:null}], [{...draft,usage:'training'}],
    [draft,{...next,exam_status:'approved'}], Array.from({length:51},(_,i)=>({...draft,id:i+1}))]) {
    assert.throws(()=>reviewPayload(rows,'draft'));
  }
});

test('a partial, mismatched or stale response must not show success', () => {
  const request = reviewPayload([draft,next],'draft');
  const data = {status:'approved',items:[{id:8,revision:4},{id:7,revision:4}]};
  assert.ok(confirmedReview(request, data));
  for (const items of [[],[data.items[0]],[data.items[0],data.items[0]],[data.items[0],draft]]) {
    assert.equal(confirmedReview(request,{...data,items}),false);
  }
  assert.equal(confirmedReview(request,{...data,status:'draft'}),false);
});

test('all languages include the same moderation controls and feedback', () => {
  for (const lang of ['kk','en']) assert.deepEqual(Object.keys(moderationCopy(lang)).sort(),Object.keys(moderationCopy('ru')).sort());
});
