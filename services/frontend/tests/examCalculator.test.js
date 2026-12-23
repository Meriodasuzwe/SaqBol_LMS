import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate } from '../src/exams/calculate.js';

test('calculator respects precedence, decimal comma and unary operators', () => {
  for (const [input, expected] of [
    ['-(2+3)×4+12÷3','-16'], ['0,1+0.2','0.3'], ['√(81)+3²','18'],
    ['200×15%','30'], ['(-5)²','25'], ['1e-7×10','0.000001'],
  ]) assert.equal(calculate(input), expected);
});

test('calculator rejects partial or unsafe expressions and invalid operations', () => {
  for (const input of ['', '1÷0', '√(-1)', '3+', '(4', '2(3)', 'alert(0)', '9'.repeat(121)]) {
    assert.equal(calculate(input), null);
  }
});
