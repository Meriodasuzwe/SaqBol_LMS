import test from 'node:test';
import assert from 'node:assert/strict';
import {splitQuestion,recognizedFields,wouldReplace} from '../src/question-bank/ocrFields.js';
import {newDraft} from '../src/question-bank/draft.js';
import {answerRows,rowAnchors,rowText} from '../src/question-bank/ocrRows.js';

test('fallback locates aligned options despite highlighted strips and horizontal rules',()=>{
  const width=400,height=310,data=new Uint8ClampedArray(4*width*height).fill(255);
  function block(x,y,w,h,value){
    for(let j=y;j<y+h;j++)data.fill(value,(j*width+x)*4,(j*width+x+w)*4);
  }
  block(10,10,120,12,0);
  block(145,10,110,12,0);
  for(let i=0;i<7;i++){
    const y=40*i+42;
    if(i===2||i===4){
      block(0,y-5,width,24,212);
      block(0,y-5,width,1,15);
    }
    block(20,y,10,12,0);
    block(45,y,100,12,0);
  }
  const layout=answerRows({data,width,height});
  assert.equal(layout.stemEnd,22);
  assert.equal(layout.rows.length,7);
  assert.ok(layout.rows.every(r=>r.left===45));
  assert.equal(rowAnchors('A) x\nA) y',7),null);
  assert.equal(rowAnchors('hello\nthere',7),null);
  assert.equal(rowAnchors('С.А) x\nв) y',7).get(1),'y');
  assert.deepEqual(splitQuestion(rowText('Q',['one','','three','four']).text).choices,['one','','three','four']);
});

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

test('incomplete OCR keeps option positions even when the question was outside the crop',()=>{
  const parsed=splitQuestion('B) CXCONSUMER\n\nD) WHAITIO\nF) BACKUPIO\nG) ASYNC_NETWORK_IO');
  assert.equal(parsed.text,'');
  assert.deepEqual(parsed.choices,['','CXCONSUMER','','WHAITIO','','BACKUPIO','ASYNC_NETWORK_IO']);
  assert.ok(recognizedFields(parsed).choices.every(c=>!c.is_correct));
  assert.deepEqual(splitQuestion('A) a\nB) b').choices,['a','b']);
  assert.deepEqual(splitQuestion('Q\nA) x\nC) y').choices,['x','','y']);
  assert.deepEqual(splitQuestion('Q\nA) x\nB)\nC) y').choices,['x','','y']);
});

test('mixed case, checkbox noise and full width delimiters do not select answers',()=>{
  const parsed=splitQuestion('SQL?\nо а） SELECT\n0 B) INSERT\n☑ с) UPDATE\nD) DELETE');
  assert.equal(parsed.text,'SQL?');
  assert.deepEqual(parsed.choices,['SELECT','INSERT','UPDATE','DELETE']);
  assert.ok(recognizedFields(parsed).choices.every(c=>!c.is_correct));
});

test('SQL qualifiers, single, doubled, oversized or out-of-order options keep the whole raw text',()=>{
  for(const raw of ['SELECT\nA.id,\nB.id\nFROM demo','Q\nA) a','Q\nB) x\nA) y',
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
