import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBundleNarration,
  buildPaymentNarration,
  buildWhatsAppUrl,
  calculateBundleTotal,
  canAccessQuestion,
  computeSubjectStats,
  getPaymentSubjectIds,
  getRemainingCountdown,
  validateBulkRows,
} from './topicEdgeLogic';
import { Question, Topic } from '../types';

test('buildPaymentNarration and buildWhatsAppUrl include required fields', () => {
  const narr = buildPaymentNarration('Biology', 'TE-1042');
  assert.equal(narr, 'TopicEdge - Biology - TE-1042');
  const url = buildWhatsAppUrl({
    studentName: 'Ada',
    subjectName: 'Biology',
    reference: 'PAY-900',
  });
  assert.ok(url.startsWith('https://wa.me/2348137836553?text='));
  assert.ok(decodeURIComponent(url).includes('PAY-900'));
});

test('getRemainingCountdown computes minutes, seconds, and expiry cleanly', () => {
  const rem = getRemainingCountdown(1_800_000, 125_000);
  assert.equal(rem.expired, false);
  assert.equal(rem.minutes, '27');
  assert.equal(rem.seconds, '55');
  assert.equal(getRemainingCountdown(1000, 2000).expired, true);
});

test('canAccessQuestion enforces free gate and subject-specific entitlement expiry', () => {
  const paidQ: Question = {
    id: 'q1',
    subjectId: 'biology',
    topicId: 'bio-genetics',
    subtopic: 'Mendel',
    text: 'Test?',
    options: { A: '1', B: '2', C: '3', D: '4' },
    correctAnswer: 'A',
    explanation: 'Because.',
    examYear: null,
    sourceType: 'past_verified',
    sourceReference: 'Ref',
    difficulty: 'easy',
    status: 'approved',
    isFree: false,
    createdAt: 100,
  };
  assert.equal(canAccessQuestion(paidQ, undefined, 1000), false);
  assert.equal(
    canAccessQuestion(
      paidQ,
      {
        id: 'u1_biology',
        studentId: 'u1',
        subjectId: 'biology',
        paymentId: 'p1',
        approvedBy: 'admin',
        approvedAt: 100,
        expiresAt: 5000,
        active: true,
      },
      2000
    ),
    true
  );
  assert.equal(
    canAccessQuestion(
      paidQ,
      {
        id: 'u1_biology',
        studentId: 'u1',
        subjectId: 'biology',
        paymentId: 'p1',
        approvedBy: 'admin',
        approvedAt: 100,
        expiresAt: 500,
        active: true,
      },
      2000
    ),
    false
  );
});

test('computeSubjectStats never inflates verified past counts with demo samples', () => {
  const sample: Question[] = [
    {
      id: 'd1',
      subjectId: 'physics',
      topicId: 'phy-motion',
      subtopic: 'Kinematics',
      text: 'Demo?',
      options: { A: '1', B: '2', C: '3', D: '4' },
      correctAnswer: 'B',
      explanation: 'Demo exp.',
      examYear: null,
      sourceType: 'demo_sample',
      sourceReference: 'Sample',
      difficulty: 'easy',
      status: 'approved',
      isFree: true,
      createdAt: 1,
    },
  ];
  const stats = computeSubjectStats('physics', sample, 2000);
  assert.equal(stats.verifiedPastCount, 0);
  assert.equal(stats.demoSampleCount, 1);
  assert.equal(stats.remainingToTarget, 2000);
});

test('validateBulkRows catches invalid subjects, missing options, and duplicates', () => {
  const topics: Topic[] = [
    {
      id: 'bio-cell',
      subjectId: 'biology',
      name: 'Cell Biology',
      description: '',
      subtopics: ['Organelles'],
      order: 1,
      isFree: true,
    },
  ];
  const res = validateBulkRows(
    [
      {
        question_id: 'B1',
        subject: 'Biology',
        topic: 'Cell Biology',
        subtopic: 'Organelles',
        question_text: 'Which organelle synthesizes proteins?',
        option_A: 'Ribosome',
        option_B: 'Vacuole',
        option_C: 'Cell wall',
        option_D: 'Starch grain',
        correct_answer: 'A',
        explanation: 'Ribosomes synthesize proteins.',
        source_type: 'demo_sample',
        status: 'draft',
      },
      {
        question_id: 'B2',
        subject: 'Economics',
        topic: 'Demand',
        question_text: 'Invalid subject row',
        option_A: '1',
        option_B: '2',
        option_C: '3',
        option_D: '4',
        correct_answer: 'A',
        explanation: 'Should fail.',
      },
      {
        question_id: 'B3',
        subject: 'Biology',
        topic: 'Cell Biology',
        question_text: 'Which organelle synthesizes proteins?',
        option_A: 'Ribosome',
        option_B: 'Vacuole',
        option_C: 'Cell wall',
        option_D: 'Starch grain',
        correct_answer: 'A',
        explanation: 'Dup.',
        source_type: 'demo_sample',
      },
    ],
    new Set(),
    topics
  );
  assert.equal(res.totalDetected, 3);
  assert.equal(res.validQuestions.length, 1);
  assert.equal(res.duplicateCount, 1);
  assert.equal(res.failedRows.length, 2);
});

test('validateBulkRows topic override locks rows to selected topic and blocks mismatched subjects', () => {
  const topics: Topic[] = [
    {
      id: 'bio-cell',
      subjectId: 'biology',
      name: 'Cell Biology',
      description: '',
      subtopics: ['Organelles'],
      order: 1,
      isFree: true,
    },
  ];
  const res = validateBulkRows(
    [
      {
        question_id: 'T1',
        question_text: 'What is the powerhouse of the cell?',
        option_A: 'Mitochondrion',
        option_B: 'Nucleus',
        option_C: 'Ribosome',
        option_D: 'Golgi body',
        correct_answer: 'A',
        explanation: 'Mitochondria generate ATP.',
      },
      {
        question_id: 'T2',
        subject: 'Chemistry',
        question_text: 'What is the pH of neutral water?',
        option_A: '5',
        option_B: '7',
        option_C: '9',
        option_D: '12',
        correct_answer: 'B',
        explanation: 'Neutral pH is 7.',
      },
    ],
    new Set(),
    topics,
    {
      subjectId: 'biology',
      topicId: 'bio-cell',
      topicName: 'Cell Biology',
      sourceType: 'ai_possible',
    }
  );
  assert.equal(res.validQuestions.length, 1);
  assert.equal(res.validQuestions[0].subjectId, 'biology');
  assert.equal(res.validQuestions[0].topicId, 'bio-cell');
  assert.equal(res.validQuestions[0].sourceType, 'ai_possible');
  assert.equal(res.failedRows.length, 1);
  assert.ok(res.failedRows[0].reason.includes('Subject mismatch'));
});

test('bundle helpers enforce exact 4-subject ₦2,000 flat JAMB package and build bundle narration', () => {
  const subjects = [
    { id: 'biology' as const, priceNaira: 500 },
    { id: 'chemistry' as const, priceNaira: 500 },
    { id: 'physics' as const, priceNaira: 500 },
    { id: 'english' as const, priceNaira: 500 },
    { id: 'mathematics' as const, priceNaira: 500 },
  ];
  assert.equal(
    calculateBundleTotal(['biology', 'chemistry', 'physics', 'english'], subjects),
    2000
  );
  assert.equal(
    buildBundleNarration(['Biology', 'Chemistry', 'Physics', 'English'], 'TE-1234'),
    'TopicEdge - Bio+Che+Phy+Eng - TE-1234'
  );
  assert.deepEqual(
    getPaymentSubjectIds({ subjectId: 'biology' }),
    ['biology']
  );
  assert.deepEqual(
    getPaymentSubjectIds({
      subjectId: 'biology',
      subjectIds: ['biology', 'chemistry', 'physics', 'english', 'mathematics'],
    }),
    ['biology', 'chemistry', 'physics', 'english']
  );
});

test('validateBulkRows multi-topic mode routes each row to its selected topic and flags unselected topics', () => {
  const bioTopics: Topic[] = [
    {
      id: 'bio-cell',
      subjectId: 'biology',
      name: 'Life & Cellular Organization',
      description: '',
      subtopics: ['Cell Structure & Organelles'],
      order: 1,
      isFree: true,
    },
    {
      id: 'bio-classification',
      subjectId: 'biology',
      name: 'Progression & Classification of Living Forms',
      description: '',
      subtopics: ['Binomial Nomenclature'],
      order: 2,
      isFree: false,
    },
    {
      id: 'bio-internal-structure',
      subjectId: 'biology',
      name: 'Internal Anatomy of Flowering Plants & Mammals',
      description: '',
      subtopics: ['Root & Stem Internal Tissues'],
      order: 3,
      isFree: false,
    },
  ];

  const res = validateBulkRows(
    [
      {
        question_id: 'M1',
        topic: 'Life & Cellular Organization',
        question_text: 'Which organelle controls cell activities?',
        option_A: 'Nucleus',
        option_B: 'Vacuole',
        option_C: 'Wall',
        option_D: 'Membrane',
        correct_answer: 'A',
        explanation: 'The nucleus houses genetic material.',
      },
      {
        question_id: 'M2',
        topic: 'Classification of Living Forms',
        question_text: 'Who introduced binomial nomenclature?',
        option_A: 'Carolus Linnaeus',
        option_B: 'Darwin',
        option_C: 'Mendel',
        option_D: 'Lamarck',
        correct_answer: 'A',
        explanation: 'Linnaeus formalized binomial naming.',
      },
      {
        question_id: 'M3',
        topic: 'Internal anatomy',
        question_text: 'Which tissue transports water upward in stems?',
        option_A: 'Xylem',
        option_B: 'Phloem',
        option_C: 'Pith',
        option_D: 'Cortex',
        correct_answer: 'A',
        explanation: 'Xylem vessels conduct water and minerals.',
      },
      {
        question_id: 'M4',
        topic: 'Soil Composition, Types & Conservation',
        question_text: 'Which soil retains the most water?',
        option_A: 'Clay',
        option_B: 'Sand',
        option_C: 'Gravel',
        option_D: 'Silt',
        correct_answer: 'A',
        explanation: 'Clay has the smallest particles.',
      },
      {
        question_id: 'M5',
        subject: 'Chemistry',
        topic: 'Life & Cellular Organization',
        question_text: 'Wrong subject row',
        option_A: 'A',
        option_B: 'B',
        option_C: 'C',
        option_D: 'D',
        correct_answer: 'A',
        explanation: 'Should be rejected.',
      },
    ],
    new Set(),
    bioTopics,
    {
      subjectId: 'biology',
      allowedTopics: bioTopics.map((t) => ({ id: t.id, name: t.name, subtopics: t.subtopics })),
      sourceType: 'past_verified',
    }
  );

  assert.equal(res.validQuestions.length, 3);
  assert.equal(res.validQuestions[0].topicId, 'bio-cell');
  assert.equal(res.validQuestions[1].topicId, 'bio-classification');
  assert.equal(res.validQuestions[2].topicId, 'bio-internal-structure');
  assert.equal(res.failedRows.length, 2);
});
