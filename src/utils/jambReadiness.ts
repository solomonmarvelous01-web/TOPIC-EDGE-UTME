import { AttemptRecord, SubjectId, SubjectMeta, Topic } from '../types';
import { computeTopicMastery } from './topicEdgeLogic';

export interface TargetCoursePreset {
  id: string;
  label: string;
  targetScore: number;
  competitionLevel: 'Very High' | 'High' | 'Moderate';
  competitionNote: string;
}

export const TARGET_COURSE_PRESETS: TargetCoursePreset[] = [
  { id: 'medicine', label: 'Medicine & Surgery', targetScore: 290, competitionLevel: 'Very High', competitionNote: 'Eng · Bio · Chem · Phy — one of Nigeria’s most competitive JAMB courses; aim for 70%+ in every subject.' },
  { id: 'dentistry', label: 'Dentistry', targetScore: 280, competitionLevel: 'Very High', competitionNote: 'Eng · Bio · Chem · Phy — limited faculty slots nationwide; strong Biology & Chemistry give a clear edge.' },
  { id: 'pharmacy', label: 'Pharmacy', targetScore: 265, competitionLevel: 'High', competitionNote: 'Eng · Bio · Chem · Phy — strong demand across universities; prioritize Chemistry accuracy.' },
  { id: 'mls', label: 'Medical Lab Science', targetScore: 260, competitionLevel: 'High', competitionNote: 'Eng · Bio · Chem · Phy — fast-growing health science course; steady Bio/Chem/Phy mastery is key.' },
  { id: 'nursing', label: 'Nursing Science', targetScore: 255, competitionLevel: 'Very High', competitionNote: 'Eng · Bio · Chem · Phy — very popular nationwide; consistent daily CBT practice pays off.' },
  { id: 'optometry', label: 'Optometry', targetScore: 250, competitionLevel: 'High', competitionNote: 'Eng · Bio · Chem · Phy — strong scores in Physics & Biology boost merit admission.' },
  { id: 'csc', label: 'Computer Science', targetScore: 245, competitionLevel: 'High', competitionNote: 'Eng · Math · Phy · Chem — push Mathematics & Physics above 65/100.' },
  { id: 'engineering', label: 'Engineering (Civil / Elect / Mech)', targetScore: 240, competitionLevel: 'High', competitionNote: 'Eng · Math · Phy · Chem — practise timed speed calculations in Maths & Physics.' },
  { id: 'vetmed', label: 'Veterinary Medicine', targetScore: 235, competitionLevel: 'Moderate', competitionNote: 'Eng · Bio · Chem · Phy — strong Biology & Chemistry foundations help secure merit lists.' },
  { id: 'biochemistry', label: 'Biochemistry', targetScore: 230, competitionLevel: 'Moderate', competitionNote: 'Eng · Bio · Chem · Phy — great science option alongside Medicine; aim safely above 230.' },
  { id: 'microbiology', label: 'Microbiology', targetScore: 225, competitionLevel: 'High', competitionNote: 'Eng · Bio · Chem · Phy — very popular life-science course; strong Bio & Chem boosts admission.' },
  { id: 'anatomy', label: 'Anatomy / Physiology', targetScore: 220, competitionLevel: 'Moderate', competitionNote: 'Eng · Bio · Chem · Phy — solid merit chances with steady Biology & Chemistry scores.' },
  { id: 'biotech', label: 'Biotechnology', targetScore: 215, competitionLevel: 'Moderate', competitionNote: 'Eng · Bio · Chem · Phy — focus on Genetics, Cell Biology, and Organic Chemistry.' },
  { id: 'biology', label: 'Biology (Pure & Applied)', targetScore: 210, competitionLevel: 'Moderate', competitionNote: 'Eng · Bio · Chem · Phy — strong merit chances when Biology & English are above 60/100.' },
  { id: 'chemistry', label: 'Industrial / Pure Chemistry', targetScore: 210, competitionLevel: 'Moderate', competitionNote: 'Eng · Chem · Math · Phy — practise stoichiometry, equilibrium, and organic reactions.' },
  { id: 'physics', label: 'Physics / Mathematics', targetScore: 205, competitionLevel: 'Moderate', competitionNote: 'Eng · Math · Phy · Chem — aim for speed and accuracy on calculation questions.' },
];

export interface SubjectReadinessRow {
  subjectId: SubjectId;
  subjectName: string;
  attemptedQuestions: number;
  correctQuestions: number;
  sessionsCount: number;
  accuracyPct: number;
  projectedOutOf100: number;
  hasAttempts: boolean;
}

export interface PriorityFocusTopic {
  subjectId: SubjectId;
  subjectName: string;
  topicId: string;
  topicName: string;
  accuracyPct: number;
  attemptedQuestions: number;
  reason: 'weak' | 'unstarted';
}

export interface JambReadinessReport {
  targetScore: number;
  subjectRows: SubjectReadinessRow[];
  practicedSubjectsCount: number;
  estimatedScoreOutOf400: number;
  projectedFullScoreOutOf400: number | null;
  gapToTarget: number;
  progressPct: number;
  status: 'no_data' | 'on_track' | 'close' | 'needs_focus';
  priorityTopics: PriorityFocusTopic[];
}

export function computeJambReadiness(params: {
  attempts: AttemptRecord[];
  subjects: SubjectMeta[];
  topics: Topic[];
  targetScore: number;
  comboSubjectIds?: SubjectId[];
}): JambReadinessReport {
  const safeTarget = Math.min(400, Math.max(120, Math.round(params.targetScore || 250)));

  const bySubject = params.subjects.map((subject): SubjectReadinessRow => {
    const matching = params.attempts.filter((a) => a.subjectId === subject.id);
    const attemptedQuestions = matching.reduce((sum, a) => sum + a.total, 0);
    const correctQuestions = matching.reduce((sum, a) => sum + a.correct, 0);
    const accuracyPct =
      attemptedQuestions > 0 ? Math.round((correctQuestions / attemptedQuestions) * 100) : 0;
    return {
      subjectId: subject.id,
      subjectName: subject.name,
      attemptedQuestions,
      correctQuestions,
      sessionsCount: matching.length,
      accuracyPct,
      projectedOutOf100: attemptedQuestions > 0 ? Math.min(100, Math.max(0, accuracyPct)) : 0,
      hasAttempts: attemptedQuestions > 0,
    };
  });

  // Choose the 4 subjects for the JAMB /400 score: explicit combo if valid, else prioritize practiced + English
  let selectedRows: SubjectReadinessRow[];
  if (params.comboSubjectIds && params.comboSubjectIds.length === 4) {
    const idSet = new Set(params.comboSubjectIds);
    selectedRows = bySubject.filter((r) => idSet.has(r.subjectId)).slice(0, 4);
  } else {
    selectedRows = [...bySubject]
      .sort((a, b) => {
        if (a.hasAttempts !== b.hasAttempts) return a.hasAttempts ? -1 : 1;
        if (a.subjectId === 'english') return -1;
        if (b.subjectId === 'english') return 1;
        return b.projectedOutOf100 - a.projectedOutOf100;
      })
      .slice(0, 4);
  }

  const practicedRows = selectedRows.filter((r) => r.hasAttempts);
  const practicedSubjectsCount = practicedRows.length;
  const estimatedScoreOutOf400 = practicedRows.reduce((sum, r) => sum + r.projectedOutOf100, 0);

  // If 1-3 subjects have been practiced, show what average pace would project across 4 subjects
  const projectedFullScoreOutOf400 =
    practicedSubjectsCount > 0
      ? Math.min(
          400,
          Math.round((estimatedScoreOutOf400 / practicedSubjectsCount) * 4)
        )
      : null;

  const basisScore =
    practicedSubjectsCount === 4 ? estimatedScoreOutOf400 : (projectedFullScoreOutOf400 ?? 0);
  const gapToTarget = safeTarget - basisScore;
  const progressPct =
    practicedSubjectsCount === 0
      ? 0
      : Math.min(100, Math.max(0, Math.round((basisScore / safeTarget) * 100)));

  let status: JambReadinessReport['status'] = 'no_data';
  if (practicedSubjectsCount > 0) {
    if (gapToTarget <= 0) status = 'on_track';
    else if (gapToTarget <= 35) status = 'close';
    else status = 'needs_focus';
  }

  // Build priority focus list: weakest attempted topics first, then untouched topics from selected subjects
  const weakList: PriorityFocusTopic[] = [];
  const unstartedList: PriorityFocusTopic[] = [];

  for (const row of selectedRows) {
    const mastery = computeTopicMastery(row.subjectId, params.topics, params.attempts);
    for (const m of mastery) {
      if (m.attemptedQuestions > 0 && m.accuracyPct < 75) {
        weakList.push({
          subjectId: row.subjectId,
          subjectName: row.subjectName,
          topicId: m.topicId,
          topicName: m.topicName,
          accuracyPct: m.accuracyPct,
          attemptedQuestions: m.attemptedQuestions,
          reason: 'weak',
        });
      } else if (m.attemptedQuestions === 0) {
        unstartedList.push({
          subjectId: row.subjectId,
          subjectName: row.subjectName,
          topicId: m.topicId,
          topicName: m.topicName,
          accuracyPct: 0,
          attemptedQuestions: 0,
          reason: 'unstarted',
        });
      }
    }
  }

  weakList.sort((a, b) => a.accuracyPct - b.accuracyPct || b.attemptedQuestions - a.attemptedQuestions);
  const priorityTopics = [...weakList, ...unstartedList].slice(0, 3);

  return {
    targetScore: safeTarget,
    subjectRows: selectedRows,
    practicedSubjectsCount,
    estimatedScoreOutOf400,
    projectedFullScoreOutOf400,
    gapToTarget,
    progressPct,
    status,
    priorityTopics,
  };
}

export interface StudyStreakInfo {
  currentStreakDays: number;
  bestStreakDays: number;
  practicedToday: boolean;
}

const toLocalDayKey = (ts: number): string => {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export function computeDailyStudyStreak(
  attempts: AttemptRecord[],
  nowMs: number = Date.now()
): StudyStreakInfo {
  if (attempts.length === 0) {
    return { currentStreakDays: 0, bestStreakDays: 0, practicedToday: false };
  }
  const daySet = new Set(attempts.map((a) => toLocalDayKey(a.createdAt)));
  const todayKey = toLocalDayKey(nowMs);
  const yesterdayKey = toLocalDayKey(nowMs - 24 * 60 * 60 * 1000);
  const practicedToday = daySet.has(todayKey);

  // Current streak counts back from today (or yesterday if not practiced today yet)
  let currentStreakDays = 0;
  let cursorMs = practicedToday ? nowMs : daySet.has(yesterdayKey) ? nowMs - 24 * 60 * 60 * 1000 : -1;
  if (cursorMs >= 0) {
    while (daySet.has(toLocalDayKey(cursorMs))) {
      currentStreakDays += 1;
      cursorMs -= 24 * 60 * 60 * 1000;
    }
  }

  // Best streak across recorded dates
  const sortedDays = Array.from(daySet).sort();
  let bestStreakDays = 0;
  let run = 0;
  let prevTime = -Infinity;
  for (const key of sortedDays) {
    const t = Date.parse(`${key}T12:00:00Z`);
    if (Math.round((t - prevTime) / (24 * 60 * 60 * 1000)) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestStreakDays) bestStreakDays = run;
    prevTime = t;
  }

  return { currentStreakDays, bestStreakDays, practicedToday };
}

export function normalizePhoneNumber(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^\d+]/g, '')
    .slice(0, 18);
}

export function isValidPhoneNumber(raw: string): boolean {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export function buildReferralShareUrl(origin: string, studentCode: string): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  const cleanCode = encodeURIComponent(String(studentCode || '').trim().toUpperCase());
  return `${cleanOrigin}/?ref=${cleanCode}`;
}

export function buildReferralWhatsAppUrl(shareUrl: string, studentName: string): string {
  const first = (studentName || 'A friend').split(' ')[0];
  const msg = `Join me on TopicEdge UTME to prepare for JAMB with textbooks, instant Q&A explanations, and 4-subject mock exams! Register free with my invite link:\n${shareUrl}\n(When you unlock your 4-subject pack for ₦2,000, ${first} earns a ₦100 airtime study bonus!)`;
  return `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export interface PasswordStrengthResult {
  valid: boolean;
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  score: number;
  label: 'Weak' | 'Fair' | 'Strong';
}

export function checkPasswordStrength(password: string): PasswordStrengthResult {
  const value = String(password || '');
  const minLength = value.length >= 8;
  const hasUpper = /[A-Z]/.test(value);
  const hasLower = /[a-z]/.test(value);
  const hasNumber = /\d/.test(value);
  const score = [minLength, hasUpper, hasLower, hasNumber].filter(Boolean).length;
  const valid = score === 4;
  const label: PasswordStrengthResult['label'] = valid
    ? 'Strong'
    : score >= 2
    ? 'Fair'
    : 'Weak';
  return { valid, minLength, hasUpper, hasLower, hasNumber, score, label };
}
