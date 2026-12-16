import test from 'node:test';
import assert from 'node:assert/strict';
import {fileProblem, importReport, submitWorkbook, downloadTemplate} from '../src/question-bank/excelImport.js';
import {excelCopy, wordCopy} from '../src/question-bank/excelCopy.js';

const file = new File(['artificial'], 'test.xlsx');
const row = {row: 2, action: 'create', data:{choices:[]}};
const preview = {create:1, skip:0, rows:[row], errors:[], token:'synthetic-preview'};

test('rejects multiple, empty, oversized and non-xlsx files before sending', () => {
  assert.equal(fileProblem([file]), '');
  assert.equal(fileProblem([file, file]), 'format');
  assert.equal(fileProblem([new File(['x'], 'sheet.xlsm')]), 'format');
  assert.equal(fileProblem([new File([], 'sheet.xlsx')]), 'size');
  assert.equal(fileProblem([{name:'test.XLSX', size:900*1024 + 1}]), 'size');
});

test('uses the same file and server token for explicit confirmation only', async () => {
  const calls = [];
  const api = {post:async (url, body, config) => {
    assert.equal(body.get('file'),file);
    assert.ok(config.validateStatus(400) && config.validateStatus(409) && !config.validateStatus(401));
    calls.push([url, body.get('token')]);
    return calls.length === 1 ? {status:200, data:preview} : {status:201,data:{created:1,skipped:0,ids:[9]}};
  }};
  const {report} = await submitWorkbook(api, file);
  assert.deepEqual(calls, [['/quizzes/bank/import/preview/',null]]);
  assert.deepEqual((await submitWorkbook(api, file, report)).done, {created:1,skipped:0});
  assert.deepEqual(calls[1], ['/quizzes/bank/import/confirm/',preview.token]);
});

test('errors preserve Excel row numbers and field messages, never permit partial imports', async () => {
  const report = importReport(400,{...preview, errors:[{row:4,fields:{'Ответы':['A','B'],'Код темы':'Нет темы'}}]});
  assert.equal(report.token, null);
  assert.deepEqual(report.items[1], {row:4,action:'error',fields:[['Ответы','A B'],['Код темы','Нет темы']]});
  await assert.rejects(submitWorkbook({},file,report),/Preview required/);
  assert.equal(importReport(400,{file:['Bad file']}).detail,'Bad file');
});

test('duplicates, stale confirmations and unexpected totals cannot create a false success', async () => {
  const onlySkipped = importReport(200,{...preview,create:0,skip:1,rows:[{...row,action:'skip'}]});
  await assert.rejects(submitWorkbook({},file,onlySkipped),/Preview required/);
  const valid = importReport(200,preview);
  const api = (status,data) => ({post: async () => ({status,data})});
  for (const status of [400,409]) {
    const outcome = await submitWorkbook(api(status,{detail:'Check again'}),file,valid);
    assert.equal(outcome.problem,'stale');
    assert.equal(outcome.report.token,null);
  }
  assert.throws(()=>importReport(200,{...preview,create:2}));
  assert.throws(()=>importReport(200,{...preview,token:undefined}));
  await assert.rejects(submitWorkbook(api(201,{created:5, skipped:0}),file,valid));
  assert.deepEqual((await submitWorkbook(api(200,{created:0, skipped:1}),file,valid)).done,{created:0,skipped:1});
  await assert.rejects(downloadTemplate({get:async()=>({data:new Blob(['html'])})}));
});

test('import controls have Russian, Kazakh and English copy', () => {
  for(const lang of ['kk-KZ','en']) {
    const copy=excelCopy(lang);
    assert.deepEqual(Object.keys(copy).sort(),Object.keys(excelCopy('ru')).sort());
    assert.notEqual(copy.title, excelCopy('ru').title);
  }
});

test('Word file selection checks extension and requires exactly one file up to 900 KB', () => {
  const doc = new File(['artificial'], 'M094.DOCX');
  assert.equal(fileProblem([doc], true), '');
  assert.equal(fileProblem([doc]), 'format');
  assert.equal(fileProblem([doc, doc], true), 'format');
  assert.equal(fileProblem([file], true), 'format');
  assert.equal(fileProblem([new File([], 'M094.docx')], true), 'size');
  assert.equal(fileProblem([{name:'M094.docx', size:900*1024+1}], true), 'size');
});

test('Word uses the existing preview and confirm sequence and passes selected settings', async () => {
  const doc = new File(['artificial'], 'M094.docx');
  const options = {subject:'first_subject', language:'kk'};
  const calls = [];
  const api = {post:async (url, body) => {
    assert.equal(body.get('file'), doc);
    assert.equal(body.get('subject'), options.subject);
    assert.equal(body.get('language'), options.language);
    calls.push([url, body.get('token')]);
    return calls.length === 1 ? {status:200, data:preview} : {status:201, data:{created:1, skipped:0}};
  }};
  const {report} = await submitWorkbook(api, doc, null, options);
  assert.deepEqual(calls, [['/quizzes/bank/import/preview/', null]]);
  assert.deepEqual((await submitWorkbook(api, doc, report, options)).done, {created:1, skipped:0});
  assert.deepEqual(calls[1], ['/quizzes/bank/import/confirm/', preview.token]);
  for (const lang of ['ru','kk-KZ','en']) {
    const copy = wordCopy(lang);
    assert.match(copy.limits, /\.docx/); assert.match(copy.example, /^1\..+\nA\./);
    assert.notEqual(copy.title, excelCopy(lang).title);
  }
});
