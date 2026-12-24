import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePastedQuestions } from './pdfQuestionTools';

test('parsePastedQuestions parses numbered blocks, Topic headings, inline options, and answers', () => {
  const sample = `
Topic: Life & Cellular Organization
1. Which organelle is responsible for protein synthesis? (2019)
A. Ribosome   B. Vacuole   C. Cell wall   D. Starch grain
Answer: A
Explanation: Ribosomes assemble amino acids into proteins.

Topic: Progression & Classification of Living Forms
2) Who introduced binomial nomenclature?
(A) Carolus Linnaeus
(B) Charles Darwin
(C) Gregor Mendel
(D) Robert Hooke
Ans: A
`;

  const rows = parsePastedQuestions(sample, {
    subjectName: 'Biology',
    defaultTopicName: 'Life & Cellular Organization',
    sourceType: 'past_verified',
  });

  assert.equal(rows.length, 2);
  assert.equal(rows[0].topic, 'Life & Cellular Organization');
  assert.equal(rows[0].examination_year, '2019');
  assert.equal(rows[0].option_A, 'Ribosome');
  assert.equal(rows[0].option_D, 'Starch grain');
  assert.equal(rows[0].correct_answer, 'A');
  assert.match(rows[0].explanation, /Ribosomes assemble/);

  assert.equal(rows[1].topic, 'Progression & Classification of Living Forms');
  assert.equal(rows[1].option_A, 'Carolus Linnaeus');
  assert.equal(rows[1].correct_answer, 'A');
  assert.ok(rows[1].explanation.length > 5);
});
