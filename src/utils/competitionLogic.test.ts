import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutoWeeklyCompetitionRound,
  buildDefaultCompetitionSubjects,
  buildWeeklyQuizQuestions,
  buildWinnerSpeechScript,
  getNextSaturdayTimestamp,
  getSaturdayRoundId,
  getSaturdayWindowStatus,
  getSubjectQuestionAllocation,
  isCompetitionElectiveLocked,
  isRoundForCurrentSaturday,
  maskPhoneNumber,
  scoreCompetitionAttempt,
  sortLeaderboardEntries,
} from './competitionLogic';
import type { CompetitionEntry, CompetitionQuestion, Question, SubjectId } from '../types';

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

  it('auto-builds the exact same shared weekly round regardless of input order and rotates every Saturday', () => {
    const subjects: SubjectId[] = ['english', 'biology', 'chemistry', 'physics', 'mathematics'];
    const bank: Question[] = [];
    for (const s of subjects) {
      const count = s === 'english' ? 90 : 50;
      for (let i = 1; i <= count; i += 1) {
        bank.push({
          id: `${s}-q-${String(i).padStart(3, '0')}`,
          subjectId: s,
          topicId: `${s}-topic`,
          subtopic: 'General',
          text: `${s} question ${i}`,
          options: { A: '1', B: '2', C: '3', D: '4' },
          correctAnswer: 'A',
          explanation: 'Because A.',
          examYear: 2022,
          sourceType: 'past_verified',
          sourceReference: 'UTME 2022',
          difficulty: 'medium',
          isFree: true,
          status: 'approved',
          createdAt: 1000,
        });
      }
    }

    const week1Ms = Date.UTC(2027, 0, 2, 10, 0, 0); // Saturday Jan 2, 2027 WAT
    const week2Ms = week1Ms + 7 * 24 * 60 * 60 * 1000; // Saturday Jan 9, 2027 WAT

    assert.equal(getSaturdayRoundId(week1Ms), 'sat-2027-01-02');
    assert.equal(getSaturdayRoundId(week2Ms), 'sat-2027-01-09');

    const round1A = buildAutoWeeklyCompetitionRound(bank, week1Ms);
    const round1B = buildAutoWeeklyCompetitionRound([...bank].reverse(), week1Ms);
    assert.ok(round1A && round1B);
    assert.equal(round1A.id, 'sat-2027-01-02');
    assert.equal(round1A.totalQuestions, 100);
    assert.equal(round1A.subjectPool.length, 120); // 40 ENG + 20 each x 4 electives
    // Fetch order must never change the shared weekly pool
    assert.deepEqual(
      round1A.subjectPool.map((q) => q.id),
      round1B.subjectPool.map((q) => q.id)
    );

    const week1Ids = new Set(round1A.subjectPool.map((q) => q.id));
    const round2 = buildAutoWeeklyCompetitionRound(bank, week2Ms, week1Ids);
    assert.ok(round2);
    assert.equal(round2.id, 'sat-2027-01-09');
    const overlap = round2.subjectPool.filter((q) => week1Ids.has(q.id)).length;
    assert.equal(overlap, 0);

    // Current-Saturday matcher rejects old closed rounds and accepts matching Saturday round
    assert.equal(isRoundForCurrentSaturday(round1A, week1Ms), true);
    assert.equal(isRoundForCurrentSaturday({ ...round1A, status: 'closed' }, week2Ms), false);
  });

  it('always locks English ON and prioritizes/enforces paid subjects', () => {
    const paidPack = new Set<SubjectId>(['biology', 'chemistry', 'mathematics']);
    const defaults = buildDefaultCompetitionSubjects(paidPack, false);
    assert.deepEqual(defaults, ['english', 'biology', 'chemistry', 'mathematics']);
    assert.equal(isCompetitionElectiveLocked('english', paidPack, false), false);
    assert.equal(isCompetitionElectiveLocked('physics', paidPack, false), true);
    assert.equal(isCompetitionElectiveLocked('mathematics', paidPack, false), false);

    // When a student has fewer than 3 paid electives, allow filling up to 4 total subjects
    const partialPaid = new Set<SubjectId>(['biology']);
    assert.equal(isCompetitionElectiveLocked('chemistry', partialPaid, false), false);
    const partialDefaults = buildDefaultCompetitionSubjects(partialPaid, false);
    assert.equal(partialDefaults.includes('english'), true);
    assert.equal(partialDefaults.includes('biology'), true);
    assert.equal(partialDefaults.length, 4);

    // Admin can freely select any elective
    assert.equal(isCompetitionElectiveLocked('physics', paidPack, true), false);
  });

  it('mixes 25 verified JAMB English + 15 Wounds to Wings novel questions and excludes AI questions', () => {
    const bank: Question[] = [];
    // Add 40 verified English + 25 Wounds to Wings novel + 15 ai_possible English
    for (let i = 1; i <= 40; i += 1) {
      bank.push({
        id: `eng-ver-${i}`,
        subjectId: 'english',
        topicId: 'eng-lexis',
        subtopic: 'Lexis',
        text: `Verified ENG ${i}`,
        options: { A: '1', B: '2', C: '3', D: '4' },
        correctAnswer: 'A',
        explanation: 'A',
        examYear: 2023,
        sourceType: 'past_verified',
        sourceReference: 'UTME 2023',
        difficulty: 'medium',
        isFree: true,
        status: 'approved',
        createdAt: 1000,
      });
    }
    for (let i = 1; i <= 25; i += 1) {
      bank.push({
        id: `eng-nov-${i}`,
        subjectId: 'english',
        topicId: 'eng-novel',
        subtopic: 'Wounds to Wings',
        text: `Novel Q ${i}`,
        options: { A: '1', B: '2', C: '3', D: '4' },
        correctAnswer: 'B',
        explanation: 'B',
        examYear: 2025,
        sourceType: 'ai_possible',
        sourceReference: 'JAMB Novel - Wounds to Wings',
        difficulty: 'medium',
        isFree: true,
        status: 'approved',
        createdAt: 1000,
      });
    }
    for (let i = 1; i <= 15; i += 1) {
      bank.push({
        id: `eng-ai-${i}`,
        subjectId: 'english',
        topicId: 'eng-oral',
        subtopic: 'Oral',
        text: `AI ENG ${i}`,
        options: { A: '1', B: '2', C: '3', D: '4' },
        correctAnswer: 'C',
        explanation: 'C',
        examYear: null,
        sourceType: 'ai_possible',
        sourceReference: 'AI Generated',
        difficulty: 'hard',
        isFree: false,
        status: 'approved',
        createdAt: 1000,
      });
    }
    for (const s of ['biology', 'chemistry', 'physics', 'mathematics'] as SubjectId[]) {
      for (let i = 1; i <= 25; i += 1) {
        bank.push({
          id: `${s}-ver-${i}`,
          subjectId: s,
          topicId: `${s}-t`,
          subtopic: 'General',
          text: `Verified ${s} ${i}`,
          options: { A: '1', B: '2', C: '3', D: '4' },
          correctAnswer: 'A',
          explanation: 'A',
          examYear: 2022,
          sourceType: 'past_verified',
          sourceReference: 'UTME 2022',
          difficulty: 'medium',
          isFree: true,
          status: 'approved',
          createdAt: 1000,
        });
      }
      for (let i = 1; i <= 10; i += 1) {
        bank.push({
          id: `${s}-ai-${i}`,
          subjectId: s,
          topicId: `${s}-ai`,
          subtopic: 'AI',
          text: `AI ${s} ${i}`,
          options: { A: '1', B: '2', C: '3', D: '4' },
          correctAnswer: 'D',
          explanation: 'D',
          examYear: null,
          sourceType: 'ai_possible',
          sourceReference: 'AI Possible',
          difficulty: 'hard',
          isFree: false,
          status: 'approved',
          createdAt: 1000,
        });
      }
    }

    const round = buildAutoWeeklyCompetitionRound(bank, Date.UTC(2027, 0, 2, 10, 0, 0));
    assert.ok(round);
    const engPool = round.subjectPool.filter((q) => q.subjectId === 'english');
    assert.equal(engPool.length, 40);
    assert.equal(engPool.filter((q) => q.sourceType === 'jamb_novel').length, 15);
    assert.equal(engPool.filter((q) => q.sourceType === 'past_verified').length, 25);
    assert.equal(round.subjectPool.filter((q) => q.id.includes('-ai-')).length, 0);
    assert.equal(round.subjectPool.filter((q) => q.sourceType === 'ai_tough').length, 0);

    const quiz = buildWeeklyQuizQuestions(round.subjectPool, ['english', 'biology', 'chemistry', 'physics']);
    assert.equal(quiz.length, 100);
    assert.equal(quiz.filter((q) => q.subjectId === 'english' && q.sourceType === 'jamb_novel').length, 15);
    assert.equal(quiz.filter((q) => q.subjectId === 'english' && q.sourceType === 'past_verified').length, 25);
  });

  it('cycles through the entire question bank with zero repeats across 4+ consecutive weeks (full month+)', () => {
    const bank: Question[] = [];
    // 100 verified English (4 weeks x 25 = 100 unique!) + 60 Wounds to Wings novel (4 weeks x 15 = 60 unique!)
    for (let i = 1; i <= 100; i += 1) {
      bank.push({
        id: `eng-ver-${String(i).padStart(3, '0')}`,
        subjectId: 'english',
        topicId: 'eng-lexis',
        subtopic: 'Lexis',
        text: `Verified ENG ${i}`,
        options: { A: '1', B: '2', C: '3', D: '4' },
        correctAnswer: 'A',
        explanation: 'A',
        examYear: 2023,
        sourceType: 'past_verified',
        sourceReference: 'UTME 2023',
        difficulty: 'medium',
        isFree: true,
        status: 'approved',
        createdAt: 1000,
      });
    }
    for (let i = 1; i <= 60; i += 1) {
      bank.push({
        id: `eng-nov-${String(i).padStart(3, '0')}`,
        subjectId: 'english',
        topicId: 'eng-novel',
        subtopic: 'Wounds to Wings',
        text: `Novel ${i}`,
        options: { A: '1', B: '2', C: '3', D: '4' },
        correctAnswer: 'B',
        explanation: 'B',
        examYear: 2025,
        sourceType: 'ai_possible',
        sourceReference: 'JAMB Novel - Wounds to Wings',
        difficulty: 'medium',
        isFree: true,
        status: 'approved',
        createdAt: 1000,
      });
    }
    // 120 verified Biology (6 weeks x 20 = 120 unique — goes well past 4 weeks before repeating!)
    for (let i = 1; i <= 120; i += 1) {
      bank.push({
        id: `bio-ver-${String(i).padStart(3, '0')}`,
        subjectId: 'biology',
        topicId: 'bio-cell',
        subtopic: 'Cell',
        text: `Bio ${i}`,
        options: { A: '1', B: '2', C: '3', D: '4' },
        correctAnswer: 'C',
        explanation: 'C',
        examYear: 2021,
        sourceType: 'past_verified',
        sourceReference: 'UTME 2021',
        difficulty: 'medium',
        isFree: true,
        status: 'approved',
        createdAt: 1000,
      });
    }

    const week1Start = Date.UTC(2027, 0, 2, 10, 0, 0); // Saturday Jan 2, 2027
    const seenEngVer = new Set<string>();
    const seenEngNov = new Set<string>();
    const seenBio = new Set<string>();

    // Weeks 1..4 must have 100% unique English verified (100), novel (60), and Biology (80)
    for (let w = 0; w < 4; w += 1) {
      const round = buildAutoWeeklyCompetitionRound(bank, week1Start + w * 7 * 86_400_000);
      assert.ok(round);
      for (const q of round.subjectPool) {
        if (q.subjectId === 'english' && q.sourceType === 'past_verified') {
          assert.equal(seenEngVer.has(q.id), false, `ENG verified repeated on week ${w + 1}: ${q.id}`);
          seenEngVer.add(q.id);
        } else if (q.subjectId === 'english' && q.sourceType === 'jamb_novel') {
          assert.equal(seenEngNov.has(q.id), false, `ENG novel repeated on week ${w + 1}: ${q.id}`);
          seenEngNov.add(q.id);
        } else if (q.subjectId === 'biology') {
          assert.equal(seenBio.has(q.id), false, `BIO repeated on week ${w + 1}: ${q.id}`);
          seenBio.add(q.id);
        }
      }
    }
    assert.equal(seenEngVer.size, 100);
    assert.equal(seenEngNov.size, 60);
    assert.equal(seenBio.size, 80);

    // Weeks 5 and 6 must continue into the remaining 40 unseen Biology questions (120 unique total!)
    for (let w = 4; w < 6; w += 1) {
      const round = buildAutoWeeklyCompetitionRound(bank, week1Start + w * 7 * 86_400_000);
      assert.ok(round);
      for (const q of round.subjectPool.filter((x) => x.subjectId === 'biology')) {
        assert.equal(seenBio.has(q.id), false, `BIO repeated on week ${w + 1}: ${q.id}`);
        seenBio.add(q.id);
      }
    }
    assert.equal(seenBio.size, 120);
  });
});
