import test from 'node:test';
import assert from 'node:assert/strict';
import {findPrograms, compareScore, grantSeries} from '../src/grants/stats.js';

test('programme lookup supports both M letters, numbers and words', () => {
  const programs = [{code:'M094',title:'Информационные технологии'}, {code:'M001',title:'Педагогика'}];
  for (const query of ['М094','m094','94','информ тех','ТЕХНОЛОГИИ']) {
    assert.deepEqual(findPrograms(programs,query),[programs[0]]);
  }
  assert.deepEqual(findPrograms(programs,'M998'),[]);
});

test('bounds and signed differences use the selected scale', () => {
  for (const [track,max] of [['profile',70],['scientific',150]]) {
    for (const n of [String(max+1),'-1','3.5','abc']) assert.ok(compareScore(n,track,36).invalid);
    assert.equal(compareScore(String(max),track,36).difference,max-36);
    assert.equal(compareScore('36',track,36).difference,0);
    assert.equal(compareScore('0',track,36).difference,-36);
    assert.equal(compareScore('',track,36),null);
  }
});

test('a missing grant year is a gap, never a zero or a score from another track', () => {
  const p = {scientific:[{year:2024,minimum:99}], profile:[{year:2025,minimum:30}]};
  assert.deepEqual(grantSeries(p,'profile',{2025:'a',2024:'b'}).map(x=>x.row?.minimum),[undefined,30]);
});
