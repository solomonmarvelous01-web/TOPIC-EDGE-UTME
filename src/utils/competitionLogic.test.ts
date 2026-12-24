import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeeklyQuizQuestions,
  buildWinnerSpeechScript,
  getNextSaturdayTimestamp,
  getSaturdayWindowStatus,
  getSubjectQuestionAllocation,
  maskPhoneNumber,
  scoreCompetitionAttempt,
  sortLeaderboardEntries,
} from './competitionLogic';
import type { CompetitionEntry, CompetitionQuestion, SubjectId } from '../types';

function makeQuestion(id: string, subjectId: SubjectId, sourceType: 'ai_tough' | 'past_verified' = 'past_verified'): CompetitionQuestion {
  return {
    id,
    subjectId,
    text: `Question ${id}`,
    options: { A: '1', B: '2', C: '3', D: '4' },
    correctAnswer: 'A',
    explanation: 'Because A is correct.',
    sourceType,
    examYear: sourceType === 'ai_tough' ? null : 2022,
  };
}

describe('competitionLogic', () => {
  it('masks Nigerian and international phone numbers safely', () => {
    assert.equal(maskPhoneNumber('08031234567'), '0803 •••• 4567');
    assert.equal(maskPhoneNumber('+2348031234567'), '+234 •••• 4567');
    assert.equal(maskPhoneNumber(''), 'Hidden');
    assert.equal(maskPhoneNumber('1234'), '••••••');
  });

  it('allocates exactly 100 questions with English=40 and other 3 subjects=20 each', () => {
    const alloc = getSubjectQuestionAllocation(['mathematics', 'english', 'physics', 'chemistry']);
    assert.equal(alloc.english, 40);
    assert.equal(alloc.chemistry, 20);
    assert.equal(alloc.physics, 20);
    assert.equal(alloc.mathematics, 20);
    const total = Object.values(alloc).reduce((a, b) => a + (b ?? 0), 0);
    assert.equal(total, 100);
  });

  it('builds the exact same deterministic 100 questions including all 3 tough AI questions per subject', () => {
    const subjects: SubjectId[] = ['english', 'biology', 'chemistry', 'physics', 'mathematics'];
    const pool: CompetitionQuestion[] = [];
    for (const s of subjects) {
      const pastCount = s === 'english' ? 37 : 17;
      for (let i = 1; i <= pastCount; i += 1) {
        pool.push(makeQuestion(`${s}-past-${i}`, s, 'past_verified'));
      }
      for (let i = 1; i <= 3; i += 1) {
        pool.push(makeQuestion(`${s}-tough-${i}`, s, 'ai_tough'));
      }
    }
    const quiz1 = buildWeeklyQuizQuestions(pool, ['physics', 'english', 'biology', 'chemistry']);
    const quiz2 = buildWeeklyQuizQuestions(pool, ['chemistry', 'biology', 'english', 'physics']);
    assert.equal(quiz1.length, 100);
    assert.deepEqual(quiz1.map((q) => q.id), quiz2.map((q) => q.id));
    assert.equal(quiz1.filter((q) => q.sourceType === 'ai_tough').length, 12);
  });

  it('scores accurately out of 400 with subject breakdowns for 100 questions', () => {
    const pool: CompetitionQuestion[] = [];
    for (let i = 1; i <= 40; i += 1) pool.push(makeQuestion(`e-${i}`, 'english'));
    for (let i = 1; i <= 20; i += 1) pool.push(makeQuestion(`b-${i}`, 'biology'));
    for (let i = 1; i <= 20; i += 1) pool.push(makeQuestion(`c-${i}`, 'chemistry'));
    for (let i = 1; i <= 20; i += 1) pool.push(makeQuestion(`p-${i}`, 'physics'));
    const answers: Record<string, 'A' | 'B'> = {};
    for (let i = 0; i < 75; i += 1) answers[pool[i].id] = 'A'; // 75 correct = 300/400
    for (let i = 75; i < 90; i += 1) answers[pool[i].id] = 'B'; // 15 wrong
    const res = scoreCompetitionAttempt(pool, answers, ['english', 'biology', 'chemistry', 'physics'], 1120);
    assert.equal(res.scoreOver400, 300);
    assert.equal(res.correct, 75);
    assert.equal(res.wrong, 15);
    assert.equal(res.unanswered, 10);
    assert.equal(res.total, 100);
    assert.equal(res.timeUsedSec, 1120);
    assert.equal(res.subjectScores.english?.correct, 40);
  });

  it('sorts leaderboard by score desc, then fastest time, then earliest submission', () => {
    const base: CompetitionEntry = {
      uid: 'u1',
      studentName: 'A',
      phoneMasked: '0803 •••• 0001',
      selectedSubjects: ['english', 'biology', 'chemistry', 'physics'],
      scoreOver400: 320,
      correct: 48,
      wrong: 12,
      unanswered: 0,
      total: 60,
      timeUsedSec: 1200,
      subjectScores: {},
      submittedAt: 200,
    };
    const entries: CompetitionEntry[] = [
      { ...base, uid: 'slow', scoreOver400: 320, timeUsedSec: 1400, submittedAt: 100 },
      { ...base, uid: 'fast', scoreOver400: 320, timeUsedSec: 900, submittedAt: 300 },
      { ...base, uid: 'top', scoreOver400: 360, timeUsedSec: 1500, submittedAt: 400 },
      { ...base, uid: 'fast-early', scoreOver400: 320, timeUsedSec: 900, submittedAt: 150 },
    ];
    assert.deepEqual(
      sortLeaderboardEntries(entries).map((e) => e.uid),
      ['top', 'fast-early', 'fast', 'slow']
    );
  });

  it('computes the upcoming Saturday in WAT and enforces strict Saturday 12:00 AM – 11:59 PM window', () => {
    // Wednesday 2026-12-23T10:00:00Z -> Saturday 2026-12-26T00:00:00 WAT (= 2026-12-25T23:00:00Z)
    const sat = getNextSaturdayTimestamp(Date.UTC(2026, 11, 23, 10, 0, 0));
    const satWat = new Date(sat + 3600_000);
    assert.equal(satWat.getUTCDay(), 6);
    assert.equal(satWat.getUTCDate(), 26);

    // Friday 23:59:59 WAT (= 22:59:59 UTC) -> CLOSED
    const friLate = getSaturdayWindowStatus(Date.UTC(2026, 11, 25, 22, 59, 59));
    assert.equal(friLate.isOpen, false);
    assert.equal(friLate.countdownLabel, '00h 00m 01s');

    // Saturday 00:00:00 WAT (= Fri 23:00:00 UTC) -> OPEN
    const satStart = getSaturdayWindowStatus(Date.UTC(2026, 11, 25, 23, 0, 0));
    assert.equal(satStart.isOpen, true);

    // Saturday 23:59:59 WAT (= Sat 22:59:59 UTC) -> OPEN
    const satEnd = getSaturdayWindowStatus(Date.UTC(2026, 11, 26, 22, 59, 59));
    assert.equal(satEnd.isOpen, true);

    // Sunday 00:00:00 WAT (= Sat 23:00:00 UTC) -> CLOSED
    const sunStart = getSaturdayWindowStatus(Date.UTC(2026, 11, 26, 23, 0, 0));
    assert.equal(sunStart.isOpen, false);
    assert.equal(sunStart.countdownLabel.startsWith('6d '), true);

    const script = buildWinnerSpeechScript('Chidi Okafor', 'Saturday, Dec 26, 2026');
    assert.match(script, /Being the highest is a privilege/);
    assert.match(script, /two hundred Naira reward/);
    assert.match(script, /stepping stone to your success/);
    assert.match(script, /airtime will be credited/);
  });

  it('shuffles the same question set into different deterministic orders per student', async () => {
    const { shuffleQuestionsForStudent } = await import('./competitionLogic');
    const qs: CompetitionQuestion[] = Array.from({ length: 40 }, (_, i) =>
      makeQuestion(`q-${i + 1}`, 'english')
    );
    const a1 = shuffleQuestionsForStudent(qs, 'student-alpha:round-1');
    const a2 = shuffleQuestionsForStudent(qs, 'student-alpha:round-1');
    const b1 = shuffleQuestionsForStudent(qs, 'student-beta:round-1');
    assert.equal(a1.length, 40);
    assert.deepEqual(
      a1.map((q) => q.id),
      a2.map((q) => q.id)
    );
    assert.deepEqual(
      new Set(a1.map((q) => q.id)),
      new Set(qs.map((q) => q.id))
    );
    assert.notDeepEqual(
      a1.map((q) => q.id),
      b1.map((q) => q.id)
    );
  });
});
