import test from 'node:test';
import assert from 'node:assert/strict';
import { getPublicSourceReference, isPlaceholderExplanation } from './explanationUtils';

test('isPlaceholderExplanation flags empty and default import placeholders', () => {
  assert.equal(isPlaceholderExplanation(''), true);
  assert.equal(isPlaceholderExplanation('   '), true);
  assert.equal(isPlaceholderExplanation('N/A'), true);
  assert.equal(isPlaceholderExplanation('none'), true);
  assert.equal(isPlaceholderExplanation('Review and add explanation before approving.'), true);
  assert.equal(isPlaceholderExplanation('Explanation pending'), true);
  assert.equal(isPlaceholderExplanation('See verified answer key'), true);
  assert.equal(
    isPlaceholderExplanation('Correct answer is B. Review or edit this explanation anytime.'),
    true
  );
  assert.equal(isPlaceholderExplanation('Correct answer is C.'), true);
  assert.equal(isPlaceholderExplanation('Correct option is A.'), true);
});

test('isPlaceholderExplanation accepts concise real explanations and math workings', () => {
  assert.equal(isPlaceholderExplanation('$2x + 3 = 11 \\Rightarrow 2x = 8 \\Rightarrow x = 4$.'), false);
  assert.equal(
    isPlaceholderExplanation('Mitochondria produce ATP during cellular respiration.'),
    false
  );
  assert.equal(isPlaceholderExplanation('$8^{2/3} = 2^2 = 4$.'), false);
});

test('getPublicSourceReference hides generic PDF/Text import labels and keeps real exam refs', () => {
  assert.equal(getPublicSourceReference('PDF / Text import'), null);
  assert.equal(getPublicSourceReference('pdf/text'), null);
  assert.equal(getPublicSourceReference('Bulk import'), null);
  assert.equal(getPublicSourceReference('Original practice item'), null);
  assert.equal(getPublicSourceReference('Admin entry'), null);
  assert.equal(getPublicSourceReference(''), null);
  assert.equal(getPublicSourceReference('1990 · No. 14'), '1990 · No. 14');
  assert.equal(getPublicSourceReference('JAMB 2018 Q5'), 'JAMB 2018 Q5');
});
