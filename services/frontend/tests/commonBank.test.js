import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chooseExamTopic, classifiedForExam, newDraft, nextInGroup, payload, restoreDraft,
    selectCorrect, switchSubject, validDraft} from '../src/question-bank/draft.js';

const topics=[
    {subject:'english',code:'EN-LISTEN',title:'Listening',material:'audio'},
    {subject:'english',code:'EN-GRAM',title:'Grammar',material:null},
    {subject:'readiness',code:'TGO-06',title:'Sources',quotas:{C:3}},
];

test('one shared recording survives recovery and is detached on topic change',()=>{
    const blank=newDraft();
    const draft=chooseExamTopic({...blank,...switchSubject(blank,'english')},'EN-LISTEN',topics);
    assert.equal(draft.language,'en');
    assert.equal(classifiedForExam(draft,topics),false);
    draft.material_id=crypto.randomUUID();
    assert.ok(classifiedForExam(draft,topics));
    draft.text='Example';
    draft.choices.forEach((choice,i)=>{choice.text='Example '+i;});
    draft.choices[0].is_correct=true;
    const edited=selectCorrect(draft,draft.choices[1].id,true);
    assert.ok(validDraft(edited));
    assert.equal(edited.choices[0].is_correct,false);
    const next=nextInGroup({...edited,id:1,revision:3});
    assert.equal(next.id,undefined);
    assert.equal(next.text,'');
    assert.ok(next.choices.every(c=>!c.text && !c.is_correct));
    assert.equal(payload(next).material_id,draft.material_id);
    assert.deepEqual(restoreDraft({getItem:()=>JSON.stringify(next)},'key'),next);
    assert.equal(chooseExamTopic(next,'EN-GRAM',topics).material_id,null);
});

test('TGO uses only allowed difficulty and 4 or 5 single-choice options',()=>{
    const blank=newDraft();
    const draft=chooseExamTopic({...blank,...switchSubject(blank,'readiness')},'TGO-06',topics);
    assert.equal(draft.difficulty,'C');
    draft.text='Sample';
    draft.choices.forEach((choice,i)=>{choice.text='Answer '+i;choice.is_correct=i===0;});
    assert.ok(validDraft(draft));
    assert.ok(!validDraft({...draft,choices:draft.choices.slice(0,3)}));
    assert.ok(!classifiedForExam({...draft,difficulty:'A'},topics));
});
