import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {transformSync} from 'esbuild';
import {JSDOM} from 'jsdom';
import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import * as jsx from 'react/jsx-runtime';
import * as router from 'react-router-dom';
import {calculate} from '../src/exams/calculate.js';
import {sectionProgress} from '../src/exams/examSession.js';
import {getExamCopy} from '../src/exams/examCopy.js';
import {browserExamStorage} from '../src/exams/examRecovery.js';

function load(file, dependencies) {
  const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
  const {code} = transformSync(source, {loader:'jsx', format:'cjs', jsx:'automatic'});
  const module = {exports:{}};
  new Script(code).runInNewContext({
    module, window:globalThis.window, document:globalThis.document,
    require(id) {
      if (!(id in dependencies)) throw Error('Missing dependency ' + id);
      return dependencies[id];
    },
  });
  return module.exports;
}

const sections = ['first_subject','second_subject'].map((id,i) => ({
  id, title:id, questions:[1,2].map(number => ({
    number, id:i*2+number, text:id+number, choices:[], selected_choice_ids:[], correct_choice_ids:[],
  })),
}));

async function withExam(run) {
  const dom = new JSDOM('<div id="app"></div>', {url:'https://study.test/'});
  globalThis.window = dom.window;
  globalThis.document = window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const root = createRoot(document.querySelector('#app'));
  const empty = () => null;
  const ExamTools = load('exams/ExamTools.jsx', {
    react: React, 'react/jsx-runtime':jsx, 'lucide-react':new Proxy({}, {get:()=>empty}),
    './ExamPrimitives':{ExamDialog:({open, children})=>open ? children : null},
    './examSession':{sectionProgress}, './calculate':{calculate},
  }).default;
  const ExamAttempt = load('exams/ExamAttempt.jsx', {
    '../Listening': {Player: ({path}) => React.createElement('audio', {src:path})}, '../quizRecording': {listeningCopy: () => ({})},
    react:React, 'react/jsx-runtime':jsx, 'react-router-dom':router,
    'lucide-react':new Proxy({}, {get:()=>empty}), '../question-bank/QuestionImage':empty,
    '../Wordmark': empty, '../BugReportWidget':empty, './ExamTools':ExamTools, './ExamResult':empty, './examRecovery':{browserExamStorage},
    './ExamNavigation':({onSection})=>React.createElement('button',{onClick:()=>onSection('second_subject')}),
    './ExamPrimitives':{DemoNotice:empty, ExamDialog:empty, ExamLoading:empty, ExamText:({text})=>text},
    './examSession':{formatRemainingTime:empty,sectionProgress:()=>({})},
    '../api':{get:async()=>({data:{sections}})},
    './useExamSession':id=>{
      const [positions, setPositions] = React.useState({first_subject:2,second_subject:4});
      return {
      attempt:{id, status:id==='done'?'completed':'active', sections, configuration:{program:{}}},
      lastQuestionBySection:positions, setPosition:(subject,question)=>setPositions({...positions,[subject]:question}), answers:{}, flaggedQuestionIds:[],
      editable:true, flush:async()=>true,
      };
    },
  }).default;
  let key = 0;
  const open = async (id, search='') => {
    await act(async()=>root.render(React.createElement(router.MemoryRouter,
      {key:++key, initialEntries:['/exams/attempts/'+id+search]},
      React.createElement(ExamAttempt,{attemptId:id, mode:id==='done'?'review':'active', c:getExamCopy('ru')}))));
  };
  try {
    await run(open,()=>document.querySelector('#exam-question-text').textContent,
      selector=>act(async()=>document.querySelector(selector).click()));
  } finally {
    await act(async()=>root.unmount());
    dom.window.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
}

test('number buttons jump within the selected subject and preserve each position',()=>withExam(async(open,current,click)=>{
  await open('numbers');
  const active = () => document.querySelector('.desk-numbers [aria-current="step"]').textContent;
  assert.equal(active(),'2');
  await click('.desk-numbers button:first-child');
  assert.equal(current(),'first_subject1');
  assert.equal(active(),'1');
  await click('.desk-subjects button:nth-child(2)');
  assert.equal(active(),'2');
  await click('.desk-numbers button:first-child');
  assert.equal(current(),'second_subject1');
  await click('.desk-subjects button:first-child');
  assert.equal(current(),'first_subject1');
  assert.equal(document.querySelector('.desk-map'),null);
}));

test('resume remembers the subject only for the same attempt',()=>withExam(async(open,current,click)=>{
  await open('one');
  await click('.desk-subjects button:nth-child(2)');
  await open('two');
  assert.equal(current(),'first_subject2');
  await open('one');
  assert.equal(current(),'second_subject2');
  await open('one','?section=first_subject');
  assert.equal(current(),'first_subject2');
}));

test('review starts at the beginning and advances across subjects independently of saved answers',()=>withExam(async(open,current,click)=>{
  await open('done');
  assert.equal(current(),'first_subject1');
  for (const expected of ['first_subject2','second_subject1','second_subject2']) {
    await click('.exam-question-actions .exam-button-primary');
    assert.equal(current(),expected);
  }
  await open('done','?section=second_subject&question=4');
  assert.equal(current(),'second_subject2');
}));

test('inline validation does not also display a toast or expose serialized field errors',async()=>{
  const messages = [];
  const {setupAxiosInterceptors} = load('utils/axiosErrorHandler.js',{
    'react-toastify':{toast:{warning:text=>messages.push(text)}}, '../i18n':{t:key=>key},
  });
  let reject;
  setupAxiosInterceptors({interceptors:{response:{use:(_,err)=>{reject=err;}}}});
  const response = {status:400,data:{non_field_errors:['Invalid code']}};
  await assert.rejects(reject({response,config:{inlineError:true}}));
  assert.deepEqual(messages,[]);
  await assert.rejects(reject({response,config:{}}));
  assert.equal(messages.length,1);
  assert.doesNotMatch(messages[0],/non_field_errors|[{}]/);
});

test('tools open on demand, retain calculations and jump across sections',()=>withExam(async(open,current,click)=>{
  await open('desk');
  assert.equal(document.querySelector('.desk-map, .desk-pad'),null);
  await click('.desk-tools button:first-child');
  assert.equal(document.querySelectorAll('.desk-grid button').length,4);
  await click('.desk-map nav:nth-child(2) button:first-child');
  assert.equal(current(),'second_subject1');
  assert.equal(document.querySelector('.desk-map'),null);
  await click('.desk-tools button:nth-child(2)');
  await click('.desk-keys button:nth-child(9)');
  await click('.desk-pad-head button');
  await click('.desk-tools button:nth-child(2)');
  assert.equal(document.querySelector('.desk-pad output').textContent,'7');
  assert.equal(current(),'second_subject1');
}));
