import test from 'node:test';
import assert from 'node:assert/strict';
import {quizBody} from '../src/quizRecording.js';

test('one file accompanies all questions and ordinary edits preserve the recording', () => {
    const payload = {step_id:7, questions:[{question:'Бір'}, {question:'Екі'}]};
    const file = new File(['speech'], 'example.mp3');
    const upload = quizBody(payload, {id:'previous', file});
    assert.deepEqual(upload.getAll('audio'), [file]);
    assert.deepEqual(JSON.parse(upload.get('payload')), {...payload, previous_audio:'previous'});
    assert.equal(quizBody(payload, {id:'previous'}), payload);
    assert.deepEqual(quizBody(payload, {id:'previous', remove:true}),
        {...payload, previous_audio:'previous', remove_audio:true});
});
