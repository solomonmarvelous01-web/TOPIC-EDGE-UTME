import assert from 'node:assert/strict';
import test from 'node:test';
import { computeJambReadiness } from './jambReadiness';
import { AttemptRecord, SubjectMeta, Topic } from '../types';

const SUBJECTS: SubjectMeta[] = [
  { id: 'biology', name: 'Biology', shortName: 'Bio', description: '', targetQuestions: 2000, priceNaira: 2000, accessDays: 365, accentHex: '#15803D' },
  { id: 'chemistry', name: 'Chemistry', shortName: 'Chem', description: '', targetQuestions: 2000, priceNaira: 2000, accessDays: 365, accentHex: '#1D4ED8' },
  { id: 'physics', name: 'Physics', shortName: 'Phy', description: '', targetQuestions: 2000, priceNaira: 2000, accessDays: 365, accentHex: '#6D28D9' },
  { id: 'english', name: 'English Language', shortName: 'Eng', description: '', targetQuestions: 2000, priceNaira: 2000, accessDays: 365, accentHex: '#B45309' },
  { id: 'mathematics', name: 'Mathematics', shortName: 'Math', description: '', targetQuestions: 2000, priceNaira: 2000, accessDays: 365, accentHex: '#BE123C' },
];

const TOPICS: Topic[] = [
  { id: 'bio-cell', subjectId: 'biology', name: 'Cell Biology', description: '', subtopics: [], order: 1, isFree: true },
  { id: 'bio-gen', subjectId: 'biology', name: 'Genetics', description: '', subtopics: [], order: 2, isFree: false },
  { id: 'phy-opt', subjectId: 'physics', name: 'Optics', description: '', subtopics: [], order: 1, isFree: false },
  { id: 'chem-acid', subjectId: 'chemistry', name: 'Acids & Bases', description: '', subtopics: [], order: 1, isFree: false },
  { id: 'eng-comp', subjectId: 'english', name: 'Comprehension', description: '', subtopics: [], order: 1, isFree: true },
];

const makeAttempt = (subjectId: AttemptRecord['subjectId'], topicId: string, correct: number, total: number): AttemptRecord => ({
  id: `${subjectId}-${topicId}-${Math.random()}`,
  studentId: 'u1',
  subjectId,
  topicId,
  mode: 'topic',
  total,
  correct,
  incorrect: total - correct,
  unanswered: 0,
  percentage: Math.round((correct / total) * 100),
  timeUsedSec: 60,
  answers: {},
  wrongQuestionIds: [],
  createdAt: Date.now(),
});

test('computeJambReadiness reports no_data cleanly when student has zero attempts', () => {
  const report = computeJambReadiness({
    attempts: [],
    subjects: SUBJECTS,
    topics: TOPICS,
    targetScore: 280,
    comboSubjectIds: ['biology', 'chemistry', 'physics', 'english'],
  });

  assert.equal(report.status, 'no_data');
  assert.equal(report.practicedSubjectsCount, 0);
  assert.equal(report.estimatedScoreOutOf400, 0);
  assert.equal(report.projectedFullScoreOutOf400, null);
  assert.equal(report.subjectRows.length, 4);
  assert.equal(report.priorityTopics.length, 3);
  assert.ok(report.priorityTopics.every((t) => t.reason === 'unstarted'));
});

test('computeJambReadiness calculates exact /400 score and ranks weakest topics first', () => {
  const attempts: AttemptRecord[] = [
    makeAttempt('biology', 'bio-cell', 8, 10), // 80%
    makeAttempt('biology', 'bio-gen', 4, 10), // 40% -> bio total 12/20 = 60%
    makeAttempt('chemistry', 'chem-acid', 7, 10), // 70%
    makeAttempt('physics', 'phy-opt', 9, 10), // 90%
    makeAttempt('english', 'eng-comp', 8, 10), // 80%
  ];

  const report = computeJambReadiness({
    attempts,
    subjects: SUBJECTS,
    topics: TOPICS,
    targetScore: 290,
    comboSubjectIds: ['biology', 'chemistry', 'physics', 'english'],
  });

  assert.equal(report.practicedSubjectsCount, 4);
  assert.equal(report.estimatedScoreOutOf400, 60 + 70 + 90 + 80); // 300
  assert.equal(report.status, 'on_track');
  assert.equal(report.gapToTarget, -10);
  assert.equal(report.priorityTopics[0].topicId, 'bio-gen');
  assert.equal(report.priorityTopics[0].reason, 'weak');
  assert.equal(report.priorityTopics[0].accuracyPct, 40);
});

test('computeJambReadiness projects pace across 4 subjects when fewer than 4 practiced', () => {
  const attempts: AttemptRecord[] = [
    makeAttempt('biology', 'bio-cell', 5, 10), // 50%
    makeAttempt('chemistry', 'chem-acid', 7, 10), // 70%
  ];

  const report = computeJambReadiness({
    attempts,
    subjects: SUBJECTS,
    topics: TOPICS,
    targetScore: 260,
    comboSubjectIds: ['biology', 'chemistry', 'physics', 'english'],
  });

  assert.equal(report.practicedSubjectsCount, 2);
  assert.equal(report.estimatedScoreOutOf400, 120);
  assert.equal(report.projectedFullScoreOutOf400, 240);
  assert.equal(report.gapToTarget, 20);
  assert.equal(report.status, 'close');
});

import {
  buildReferralShareUrl,
  computeDailyStudyStreak,
  isValidPhoneNumber,
  normalizePhoneNumber,
} from './jambReadiness';

test('computeDailyStudyStreak tracks consecutive days and best streak accurately', () => {
  const dayMs = 24 * 60 * 60 * 1000;
  const base = Date.parse('2026-12-22T10:00:00Z');
  const attempts: AttemptRecord[] = [
    { ...makeAttempt('biology', 'bio-cell', 5, 10), createdAt: base },
    { ...makeAttempt('chemistry', 'chem-acid', 6, 10), createdAt: base - dayMs },
    { ...makeAttempt('physics', 'phy-opt', 7, 10), createdAt: base - 2 * dayMs },
    { ...makeAttempt('english', 'eng-comp', 8, 10), createdAt: base - 5 * dayMs },
  ];
  const streak = computeDailyStudyStreak(attempts, base);
  assert.equal(streak.currentStreakDays, 3);
  assert.equal(streak.bestStreakDays, 3);
  assert.equal(streak.practicedToday, true);
});

test('phone validation enforces required 10-15 digit phone numbers and referral links format cleanly', () => {
  assert.equal(isValidPhoneNumber('08137836553'), true);
  assert.equal(isValidPhoneNumber('+234 813 783 6553'), true);
  assert.equal(isValidPhoneNumber('0813'), false);
  assert.equal(isValidPhoneNumber(''), false);
  assert.equal(normalizePhoneNumber('0813-783-6553'), '08137836553');
  assert.equal(
    buildReferralShareUrl('https://topicedge.ng/', 'TE-AB12'),
    'https://topicedge.ng/?ref=TE-AB12'
  );
});

import { TARGET_COURSE_PRESETS } from './jambReadiness';

test('TARGET_COURSE_PRESETS contains only science courses without law, economics, or mass comm', () => {
  const labels = TARGET_COURSE_PRESETS.map((c) => c.label.toLowerCase());
  assert.ok(labels.some((l) => l.includes('medicine')));
  assert.ok(labels.some((l) => l.includes('microbiology')));
  assert.ok(labels.some((l) => l.includes('pharmacy')));
  assert.ok(labels.some((l) => l.includes('biology')));
  assert.ok(!labels.some((l) => l.includes('law')));
  assert.ok(!labels.some((l) => l.includes('economics')));
  assert.ok(!labels.some((l) => l.includes('accounting')));
  assert.ok(!labels.some((l) => l.includes('mass communication')));
});

import { checkPasswordStrength } from './jambReadiness';

test('checkPasswordStrength enforces strong 8+ char passwords with upper, lower, and number', () => {
  assert.equal(checkPasswordStrength('weak').valid, false);
  assert.equal(checkPasswordStrength('alllowercase1').valid, false);
  assert.equal(checkPasswordStrength('ALLUPPERCASE1').valid, false);
  assert.equal(checkPasswordStrength('NoNumbersHere').valid, false);
  assert.equal(checkPasswordStrength('Sh0rt').valid, false);
  const strong = checkPasswordStrength('TopicEdge2026');
  assert.equal(strong.valid, true);
  assert.equal(strong.label, 'Strong');
  assert.equal(strong.score, 4);
});

