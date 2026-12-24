import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateExpression, formatCalcResult } from './mathParser';

test('respects order of operations and brackets', () => {
  assert.equal(evaluateExpression('2 + 3 * 4'), 14);
  assert.equal(evaluateExpression('(2 + 3) * 4'), 20);
  assert.equal(evaluateExpression('2^3^2'), 512);
});

test('handles fractions, percentages, decimals, and scientific notation', () => {
  assert.equal(formatCalcResult(evaluateExpression('3/4 + 1/4')), '1');
  assert.equal(formatCalcResult(evaluateExpression('200 * 15%')), '30');
  assert.equal(formatCalcResult(evaluateExpression('1.5e3 + 250')), '1750');
  assert.equal(formatCalcResult(evaluateExpression('0.1 + 0.2')), '0.3');
});

test('evaluates trigonometry accurately in DEG and RAD modes', () => {
  assert.equal(formatCalcResult(evaluateExpression('sin(30)', 'DEG')), '0.5');
  assert.equal(formatCalcResult(evaluateExpression('cos(60)', 'DEG')), '0.5');
  assert.equal(formatCalcResult(evaluateExpression('tan(45)', 'DEG')), '1');
  assert.equal(formatCalcResult(evaluateExpression('sin(pi/2)', 'RAD')), '1');
  assert.equal(formatCalcResult(evaluateExpression('asin(0.5)', 'DEG')), '30');
});

test('evaluates logarithms, square roots, factorial, and implicit multiplication', () => {
  assert.equal(formatCalcResult(evaluateExpression('log(1000)')), '3');
  assert.equal(formatCalcResult(evaluateExpression('ln(e^2)')), '2');
  assert.equal(formatCalcResult(evaluateExpression('sqrt(144)')), '12');
  assert.equal(evaluateExpression('5!'), 120);
  assert.equal(evaluateExpression('2(3+4)'), 14);
});

test('rejects division by zero and malformed syntax safely', () => {
  assert.throws(() => evaluateExpression('10/0'), /divide by zero/i);
  assert.throws(() => evaluateExpression('sqrt(-9)'), /negative/i);
  assert.throws(() => evaluateExpression('process.exit(1)'));
});
