import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateSkew} from '../src/question-bank/ocrSkew.js';
import {rowAnchors,technicalList} from '../src/question-bank/ocrRows.js';
import {recognizedFields,splitQuestion} from '../src/question-bank/ocrFields.js';

function tilted(angle){
  const width=460,height=440;
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  for(let row=0;row<8;row++){
    for(let x=40;x<400-row*17;x++){
      if(x%9<3)continue;
      const y=60+row*44+Math.round((x-230)*Math.tan(angle*Math.PI/180));
      for(let i=0;i<11;i++)data.fill(23,4*((y+i)*width+x),4*((y+i)*width+x)+3);
    }
  }
  return {data,width,height};
}

test('deskew finds both tilt directions without rotating level, empty or dense images',()=>{
  for(const angle of [-12,-7,0,1.75,4,10,14]){
    const found=estimateSkew(tilted(angle));
    assert.ok(Math.abs(found-angle)<.16,'estimated '+found+' for '+angle);
  }
  const blank=tilted(0);
  for(const color of [0,255]){
    blank.data.fill(color);
    assert.equal(estimateSkew(blank),0);
  }
});

test('a misread G is flagged only after A to F, preserving identifiers and correct answer selections as empty',()=>{
  const prefix='SQL\n[1 A) SELECT\nП В) INSERT\nС) UPDATE\nD) DELETE\nE) GROUP BY\nF) ORDER BY\n';
  for(const glyph of ['6','б','С','C']){
    const parsed=splitQuestion(prefix+glyph+') Q6_IO\nН) DISTINCT');
    assert.ok(parsed.inferred);
    assert.equal(parsed.choices[6],'Q6_IO');
    assert.equal(parsed.choices[7],'DISTINCT');
    assert.ok(recognizedFields(parsed).choices.every(item=>!item.is_correct));
  }
  assert.equal(splitQuestion(prefix+'G) Q6_IO').inferred,undefined);
  assert.equal(splitQuestion('Q\nA) first\nF) sixth\n6) not a label').choices.length,6);
  assert.equal(splitQuestion(prefix+'H) eighth').choices[6],'');
});

test('aligned rows reread bad F and G labels without copying C over G',()=>{
  const found=rowAnchors('А) a\nВ) b\nС) c\nD) d\nЕ) e\nЕ) f\nС) g\nН) h',8);
  assert.equal(found.get(2),'c');
  assert.ok(!found.has(5)&&!found.has(6));
  assert.equal(found.get(7),'h');
  assert.equal(rowAnchors('A) a\nB) b\nB) b\nD) d',8),null);
});

test('use English retry only with multiple technical cues and no clear Cyrillic choices',()=>{
  assert.equal(technicalList('SQL\nA) SELECT\nB) INSERT'),true);
  assert.equal(technicalList('Q\nA) SELECT\nB) Очередь\nD) UPDATE'),false);
  assert.equal(technicalList('A) SQL\nB) JOIN'),false);
});
