import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectDiagramHeuristic,
  formatUploadDateInfo,
  getDiagramMissingReason,
  isDiagramMissing,
} from './diagramDetection.ts';
import type { Question } from '../types.ts';

function makeQuestion(overrides: Partial<Question>): Question {
  return {
    id: 'q-test-1',
    subjectId: 'biology',
    topicId: 'bio-cell',
    subtopic: 'Cell Structure',
    text: 'Which organelle produces ATP?',
    options: { A: 'Ribosome', B: 'Mitochondrion', C: 'Lysosome', D: 'Golgi body' },
    correctAnswer: 'B',
    explanation: 'Mitochondria produce ATP via respiration.',
    examYear: 2021,
    sourceType: 'past_verified',
    sourceReference: 'UTME 2021',
    difficulty: 'medium',
    status: 'approved',
    isFree: false,
    createdAt: Date.now(),
    ...overrides,
  };
}

test('formatUploadDateInfo classifies today, yesterday, week, and earlier accurately', () => {
  const now = new Date(2026, 11, 22, 14, 30, 0).getTime(); // Dec 22, 2026 2:30 PM
  const todayTs = new Date(2026, 11, 22, 9, 15, 0).getTime();
  const yesterdayTs = new Date(2026, 11, 21, 18, 0, 0).getTime();
  const threeDaysAgoTs = new Date(2026, 11, 19, 12, 0, 0).getTime();
  const oldTs = new Date(2026, 11, 10, 10, 0, 0).getTime();

  assert.equal(formatUploadDateInfo(todayTs, now).bucket, 'today');
  assert.match(formatUploadDateInfo(todayTs, now).label, /Uploaded Today/);

  assert.equal(formatUploadDateInfo(yesterdayTs, now).bucket, 'yesterday');
  assert.match(formatUploadDateInfo(yesterdayTs, now).label, /Uploaded Yesterday/);

  assert.equal(formatUploadDateInfo(threeDaysAgoTs, now).bucket, 'week');
  assert.equal(formatUploadDateInfo(threeDaysAgoTs, now).shortLabel, '3d ago');

  assert.equal(formatUploadDateInfo(oldTs, now).bucket, 'earlier');
  assert.match(formatUploadDateInfo(oldTs, now).label, /2026/);
});

test('detectDiagramHeuristic flags real diagram/figure/graph/circuit prompts and ignores false positives', () => {
  const hit1 = detectDiagramHeuristic(
    makeQuestion({ text: 'In the diagram above, the part labelled II represents?' })
  );
  assert.equal(hit1.needed, true);

  const hit2 = detectDiagramHeuristic(
    makeQuestion({ text: 'From the velocity-time graph shown, calculate the acceleration.' })
  );
  assert.equal(hit2.needed, true);

  const hit3 = detectDiagramHeuristic(
    makeQuestion({ text: 'Study the circuit below and find the effective resistance.' })
  );
  assert.equal(hit3.needed, true);

  const miss1 = detectDiagramHeuristic(
    makeQuestion({ text: 'Express 0.00456 correct to 2 significant figures.' })
  );
  assert.equal(miss1.needed, false);

  const miss2 = detectDiagramHeuristic(
    makeQuestion({ text: 'Identify the figure of speech used in the sentence.' })
  );
  assert.equal(miss2.needed, false);

  const hasImg = detectDiagramHeuristic(
    makeQuestion({
      text: 'In the diagram above, what is part X?',
      imageUrl: 'data:image/png;base64,abc',
    })
  );
  assert.equal(hasImg.needed, false);
});

test('isDiagramMissing respects uploaded image and explicit AI/admin diagramRequired flag', () => {
  const flaggedByText = makeQuestion({ text: 'The part labelled X in the figure below is?' });
  assert.equal(isDiagramMissing(flaggedByText), true);
  assert.ok(getDiagramMissingReason(flaggedByText).length > 0);

  const resolvedWithImg = makeQuestion({
    text: 'The part labelled X in the figure below is?',
    diagramRequired: true,
    imageUrl: 'data:image/webp;base64,xyz',
  });
  assert.equal(isDiagramMissing(resolvedWithImg), false);

  const dismissed = makeQuestion({
    text: 'The part labelled X in the figure below is?',
    diagramRequired: false,
  });
  assert.equal(isDiagramMissing(dismissed), false);

  const flaggedByAi = makeQuestion({
    text: 'Find the bearing of town B from town A.',
    diagramRequired: true,
    diagramNote: 'Needs bearing triangle diagram.',
  });
  assert.equal(isDiagramMissing(flaggedByAi), true);
  assert.equal(getDiagramMissingReason(flaggedByAi), 'Needs bearing triangle diagram.');
});
