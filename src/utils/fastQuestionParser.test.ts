import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuestionDedupeKey,
  detectHighestQuestionNumber,
  parsePlainQuestionsFastDetailed,
  splitTextIntoQuestionChunks,
} from './fastQuestionParser';

test('detectHighestQuestionNumber supports >200 questions without capping at 200', () => {
  const lines = Array.from({ length: 361 }, (_, i) => `${i + 1}. Sample biology question ${i + 1}?`).join('\n');
  assert.equal(detectHighestQuestionNumber(lines), 361);
});

test('parsePlainQuestionsFastDetailed parses all 361 mixed-format JAMB questions with trailing answer key', () => {
  const blocks: string[] = [];
  const keyLines: string[] = [];
  const ansCycle = ['A', 'B', 'C', 'D'];

  for (let i = 1; i <= 361; i++) {
    const ans = ansCycle[(i - 1) % 4];
    keyLines.push(`${i}. ${ans}`);

    if (i % 5 === 0) {
      // Inline options right after question mark with non-breaking spaces
      blocks.push(
        `${i}.\u00A0Which cell structure controls activity #${i}?\u00A0A. Wall\u00A0B. Nucleus\u00A0C. Vacuole\u00A0D. Sap`
      );
    } else if (i % 5 === 1) {
      // Lowercase parenthesized options + extra E option (should drop E cleanly)
      blocks.push(
        `Q${i}. Identify the valid biology process ${i}:\n(a) Osmosis\n(b) Diffusion\n(c) Active transport\n(d) Plasmolysis\n(e) Evaporation`
      );
    } else if (i % 5 === 2) {
      // Missing space after option dot + inline pair rows
      blocks.push(
        `${i})What is the SI unit for item ${i}?\nA.Newton B.Joule\nC.Watt D.Pascal`
      );
    } else if (i % 5 === 3) {
      // Inline answer & explanation on separate line with form feed page break every 30
      blocks.push(
        `${i}. [2019] Which element reacts fastest in set ${i}?\nA. Sodium\nB. Iron\nC. Copper\nD. Gold\nAnswer: ${ans}\nExplanation: Sodium is an alkali metal in group ${i}.`
      );
    } else {
      // Standard vertical format
      blocks.push(
        `${i}. In physics set ${i}, calculate the resultant value.\nA. 10 N\nB. 20 N\nC. 30 N\nD. 40 N`
      );
    }

    if (i % 30 === 0) {
      blocks.push(`\fPage ${i / 30} of 13\nTopicEdge UTME`);
    }
  }

  const fullText = `${blocks.join('\n\n')}\n\nANSWER KEY\n${keyLines.join('  ')}`;
  const res = parsePlainQuestionsFastDetailed(fullText);

  assert.equal(res.questions.length, 361, `Expected 361 questions, got ${res.questions.length}`);
  assert.equal(res.maxQuestionNumber, 361);
  assert.equal(res.answerKeyCount, 361);
  assert.equal(res.questions[0].correct_answer, 'A');
  assert.equal(res.questions[1].correct_answer, 'B');
  assert.equal(res.questions[360].correct_answer, 'A');
  // Ensure option E never leaked into option D
  assert.equal(res.questions[0].option_d, 'Plasmolysis');
  // Ensure inline option A was split cleanly from stem
  assert.equal(res.questions[4].option_a, 'Wall');
  assert.equal(res.questions[4].option_d, 'Sap');
});

test('parsePlainQuestionsFastDetailed preserves all questions when numbering resets across years', () => {
  const sections: string[] = [];
  for (const year of [2018, 2019, 2020]) {
    sections.push(`${year} JAMB BIOLOGY PAST QUESTIONS`);
    for (let i = 1; i <= 50; i++) {
      sections.push(
        `${i}. (${year}) Question stem number ${i} about cells and tissues?\nA. Opt1-${i}\nB. Opt2-${i}\nC. Opt3-${i}\nD. Opt4-${i}\nAnswer: C`
      );
    }
  }
  const res = parsePlainQuestionsFastDetailed(sections.join('\n\n'));
  assert.equal(res.questions.length, 150);
  assert.equal(res.questions[0].year, '2018');
  assert.equal(res.questions[50].year, '2019');
  assert.equal(res.questions[100].year, '2020');
});

test('buildQuestionDedupeKey distinguishes questions sharing a long comprehension prefix', () => {
  const longPassage =
    'Read the passage carefully and answer the question that follows. '.repeat(4);
  const k1 = buildQuestionDedupeKey(`${longPassage} The writer feels:`, 'Angry', 'Calm');
  const k2 = buildQuestionDedupeKey(`${longPassage} The writer feels:`, 'Joyful', 'Afraid');
  assert.notEqual(k1, k2);
});

test('splitTextIntoQuestionChunks has no 8-chunk or 140k-char cap for huge papers', () => {
  const bigQuestions = Array.from(
    { length: 361 },
    (_, i) =>
      `${i + 1}. ${'A detailed Nigerian JAMB UTME science examination question stem '.repeat(5)}?\nA. Choice one for ${i + 1}\nB. Choice two for ${i + 1}\nC. Choice three for ${i + 1}\nD. Choice four for ${i + 1}\nAnswer: B`
  ).join('\n\n');
  assert.ok(bigQuestions.length > 140_000, 'Test fixture should exceed 140k chars');
  const chunks = splitTextIntoQuestionChunks(bigQuestions, 4_800);
  assert.ok(chunks.length > 8, `Expected >8 chunks, got ${chunks.length}`);
  const recombinedLen = chunks.reduce((sum, c) => sum + c.length, 0);
  assert.ok(recombinedLen > bigQuestions.length * 0.98, 'No tail questions may be dropped');
});
