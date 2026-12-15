import test from 'node:test';
import assert from 'node:assert/strict';
import {splitQuestion,recognizedFields,wouldReplace} from '../src/question-bank/ocrFields.js';
import {newDraft} from '../src/question-bank/draft.js';

test('OCR keeps Kazakh, line breaks, indentation and mixed Cyrillic/Latin labels',()=>{
  const stem='Қай жол?\nSELECT *\n  FROM demo\n WHERE n < 5';
  const parsed=splitQuestion(stem+'\n☑ А) Бір\nВ) Екі\nC) Три\nD) x\n  + y\nЕ) 5\nF) 6\nG) 7\nН) 8');
  assert.equal(parsed.text,stem);
  assert.deepEqual(parsed.choices,['Бір','Екі','Три','x\n  + y','5','6','7','8']);
  const patch=recognizedFields(parsed);
  assert.deepEqual(Object.keys(patch),['text','choices']);
  assert.ok(patch.choices.every(c=>c.is_correct===false));
  assert.equal(new Set(patch.choices.map(c=>c.id)).size,8);
});

test('missing, doubled, empty, oversized or out-of-order options keep the whole raw text',()=>{
  for(const raw of ['A) a\nB) b','Q\nA) a','Q\nA) x\nC) y','Q\nB) x\nA) y',
    'Q\nA) x\nA) y\nB) z','Q\nA) x\nB)','Q\nA) a\nB) '+'x'.repeat(256),
    'Q\nA) x\nB) y\nC) z\nD) t\nE) e\nF) 8\nG) 9\nH) 10\nI) 11']){
    assert.deepEqual(recognizedFields(splitQuestion(raw)),{text:raw});
  }
  assert.throws(()=>recognizedFields(splitQuestion('   ')));
  assert.throws(()=>recognizedFields(splitQuestion('x'.repeat(50001))));
});

test('overwriting text, existing choices or a checked key requires confirmation',()=>{
  const draft=newDraft(),full=splitQuestion('Q\nA. one\nB. two'),partial=splitQuestion('Q');
  assert.equal(wouldReplace(draft,full),false);
  draft.choices[0].is_correct=true;
  assert.equal(wouldReplace(draft,full),true);
  draft.choices[0].is_correct=false;
  draft.choices[0].text='Edited';
  assert.equal(wouldReplace(draft,full),true);
  assert.equal(wouldReplace(draft,partial),false);
  draft.text='Existing';
  assert.equal(wouldReplace(draft,partial),true);
  assert.equal(wouldReplace(draft,full),true);
});
