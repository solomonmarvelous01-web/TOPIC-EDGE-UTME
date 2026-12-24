import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPureEnglishText } from './englishModeration.ts';

test('denies SMS shorthand and single-letter chat abbreviations like u, ur, pls, r, b4', () => {
  const res1 = checkPureEnglishText('u and I will study tonight');
  assert.equal(res1.allowed, false);
  assert.ok(res1.flaggedTokens.includes('u'));
  assert.match(res1.reason || '', /Denied/i);

  const res2 = checkPureEnglishText('How r u doing pls send the notes b4 8pm');
  assert.equal(res2.allowed, false);
  assert.ok(res2.flaggedTokens.some((t) => t.toLowerCase() === 'r'));
  assert.ok(res2.flaggedTokens.some((t) => t.toLowerCase() === 'u'));
  assert.ok(res2.flaggedTokens.some((t) => t.toLowerCase() === 'pls'));
  assert.ok(res2.flaggedTokens.some((t) => t.toLowerCase() === 'b4'));

  assert.equal(checkPureEnglishText('wat is ur answer').allowed, false);
  assert.equal(checkPureEnglishText('thx for the help').allowed, false);
  assert.equal(checkPureEnglishText('lol that was easy').allowed, false);
});

test('denies Nigerian Pidgin English words and phrases', () => {
  assert.equal(checkPureEnglishText('Wetin dey happen for Biology class?').allowed, false);
  assert.equal(checkPureEnglishText('Abeg explain mitosis for me').allowed, false);
  assert.equal(checkPureEnglishText('How far my guy, no wahala').allowed, false);
  assert.equal(checkPureEnglishText('Make we read Chemistry tonight').allowed, false);
  assert.equal(checkPureEnglishText('I go solve the question later').allowed, false);
  assert.equal(checkPureEnglishText('You sabi physics well well').allowed, false);
});

test('denies abusive and disrespectful words', () => {
  assert.equal(checkPureEnglishText('Shut up and leave the group').allowed, false);
  assert.equal(checkPureEnglishText('You are stupid').allowed, false);
  assert.equal(checkPureEnglishText('That answer is nonsense').allowed, false);
});

test('allows clean standard English, MCQ option references, and science/math notation', () => {
  assert.equal(
    checkPureEnglishText('Good evening everyone. Please explain the difference between mitosis and meiosis.').allowed,
    true
  );
  assert.equal(checkPureEnglishText('I think the correct answer is option B because oxygen is released.').allowed, true);
  assert.equal(checkPureEnglishText('You and I should review Chemistry chapter 3 before tomorrow.').allowed, true);
  assert.equal(checkPureEnglishText('Solve for y = 2x + 5 when x = 3 and the force is 10 N.').allowed, true);
  assert.equal(checkPureEnglishText('Check the formula $E = mc^2$ and $v = u + at$ for the Physics test.').allowed, true);
});
