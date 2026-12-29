import test from 'node:test';
import assert from 'node:assert/strict';
import {importGuide} from '../src/question-bank/importGuide.js';
import {splitQuestion} from '../src/question-bank/ocrFields.js';

test('Word prompt follows settings while help stays in the interface language', () => {
  const first = importGuide('ru', 'word', 'first_subject', 'ru');
  const second = importGuide('ru', 'word', 'second_subject', 'kk');
  const full = importGuide('ru', 'word', 'm094_full', 'kk');
  assert.match(first.prompt, /Только алгоритмы/);
  assert.match(first.sample, /Ответ: A\n/);
  assert.match(second.prompt, /Только базы данных.+казахский/);
  assert.match(second.sample, /Жауап: A,C/);
  assert.match(full.prompt, /1–30.+31–50/);
  assert.doesNotMatch(importGuide('ru', 'word').prompt, /undefined|31–50/);
});

for (const locale of ['ru','kk-KZ','en']) {
  test('Excel guide keeps template literals in ' + locale, () => {
    const {prompt,sample} = importGuide(locale,'excel');
    for (const literal of ['.xlsx','Вопросы','Справочник','АиСД','Базы данных','Тренировка','Оба','Пробник','Ответы']) {
      assert.ok(prompt.includes(literal), literal);
    }
    assert.match(sample, /DB-09 · B · (ru|kk) · Пробник/);
  });
  test('Screenshot example splits with the actual form parser in ' + locale, () => {
    const {sample} = importGuide(locale,'shots');
    const {text,choices} = splitQuestion(sample);
    assert.match(text,/LIFO/);
    assert.deepEqual(choices,sample.split('\n').slice(1).map(line => line.slice(3)));
    assert.equal(choices.length,2);
  });
}

test('TGO example includes the topic and four options in the selected language', () => {
  const guide=importGuide('ru','word','readiness','kk');
  assert.match(guide.sample,/^1\. \[TGO-02 B\].+\nA\..+\nB\..+\nC\..+\nD\..+\nЖауап: C$/);
  assert.match(guide.prompt,/TGO-02 B/);
  assert.match(guide.prompt,/В тексте/);
  assert.match(importGuide('ru','excel').prompt,/столбце Q/);
});
