import test from 'node:test';
import assert from 'node:assert/strict';
import {libraryCourses, subjectTitle} from '../src/learning/courseLibrary.js';

const english = {code:'ENGLISH', title:'Английский язык', title_kk:'Ағылшын тілі'};
const courses = [
    {id:1, title:'Legacy', status:'published', price:'10.00'},
    {id:2, title:'Listening', status:'published', study_subject:english, language:'kk', price:'0.00'},
    {id:3, title:'Listening', status:'published', study_subject:english, language:'ru', price:'5'},
    {id:4, title:'Draft', status:'draft', study_subject:english, language:'ru'},
];
const ids = options => libraryCourses(courses, options).map(c => c.id);

test('library keeps legacy courses and filters shared subjects by language', () => {
    assert.deepEqual(ids({}), [1,2,3]);
    assert.deepEqual(ids({subject:'ENGLISH', language:'ru'}), [3]);
    assert.deepEqual(ids({subject:'TGO'}), []);
    assert.deepEqual(ids({search:' ағылшын ', onlyFree:true}), [2]);
    assert.deepEqual(ids({search:'АНГЛИЙСКИЙ'}), [2,3]);
    assert.equal(subjectTitle(english, 'kk-KZ'), english.title_kk);
    assert.deepEqual(ids({sortBy:'price_asc'}), [2,3,1]);
    assert.deepEqual(ids({}), [1,2,3]);
});
