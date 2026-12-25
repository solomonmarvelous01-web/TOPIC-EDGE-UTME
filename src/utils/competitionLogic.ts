import type {
  CompetitionEntry,
  CompetitionQuestion,
  OptionKey,
  SubjectId,
} from '../types';

export const COMPETITION_TOTAL_QUESTIONS = 100;
export const COMPETITION_ENGLISH_COUNT = 40;
export const COMPETITION_OTHER_SUBJECT_COUNT = 20;
export const COMPETITION_QUESTION_SECONDS = 40; // 40s per question
export const COMPETITION_DURATION_SECONDS = COMPETITION_TOTAL_QUESTIONS * COMPETITION_QUESTION_SECONDS; // 4000s = 66m 40s
export const COMPETITION_DURATION_MINUTES = Math.ceil(COMPETITION_DURATION_SECONDS / 60); // 67 min display ceiling
export const COMPETITION_PRIZE_NAIRA = 200;
export const COMPETITION_SCORE_MAX = 400;
export const COMPETITION_TOUGH_AI_PER_SUBJECT = 3;

export const ALL_COMPETITION_SUBJECTS: SubjectId[] = [
  'english',
  'biology',
  'chemistry',
  'physics',
  'mathematics',
];

const SUBJECT_SORT_ORDER: Record<SubjectId, number> = {
  english: 0,
  biology: 1,
  chemistry: 2,
  physics: 3,
  mathematics: 4,
};

export function maskPhoneNumber(rawPhone: string): string {
  const cleaned = String(rawPhone || '').trim();
  if (!cleaned) return 'Hidden';
  const hasPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7) return '••••••';
  const lastFour = digits.slice(-4);
  if (hasPlus && digits.length >= 11) {
    return `+${digits.slice(0, 3)} •••• ${lastFour}`;
  }
  return `${digits.slice(0, 4)} •••• ${lastFour}`;
}

export function normalizeCompetitionSubjects(selected: SubjectId[]): SubjectId[] {
  const unique = Array.from(
    new Set(selected.filter((s) => ALL_COMPETITION_SUBJECTS.includes(s)))
  );
  return unique.sort((a, b) => SUBJECT_SORT_ORDER[a] - SUBJECT_SORT_ORDER[b]);
}

/**
 * Splits 100 competition questions across exactly 4 selected subjects:
 * - When English is chosen (default & recommended): English = 40, other 3 = 20 / 20 / 20 (total 100).
 * - Defensive fallback if English is not selected: 25 each (total 100).
 */
export function getSubjectQuestionAllocation(selected: SubjectId[]): Partial<Record<SubjectId, number>> {
  const ordered = normalizeCompetitionSubjects(selected).slice(0, 4);
  const allocation: Partial<Record<SubjectId, number>> = {};
  if (ordered.length === 0) return allocation;

  if (ordered.includes('english') && ordered.length === 4) {
    allocation.english = COMPETITION_ENGLISH_COUNT; // 40
    const others = ordered.filter((s) => s !== 'english');
    others.forEach((subj) => {
      allocation[subj] = COMPETITION_OTHER_SUBJECT_COUNT; // 20 each
    });
    return allocation;
  }

  const base = Math.floor(COMPETITION_TOTAL_QUESTIONS / ordered.length);
  const extra = COMPETITION_TOTAL_QUESTIONS % ordered.length;
  ordered.forEach((subj, idx) => {
    allocation[subj] = base + (idx < extra ? 1 : 0);
  });
  return allocation;
}

/**
 * Deterministically picks the exact same scheduled questions for every student
 * choosing the same 4 subjects.
 */
export function buildWeeklyQuizQuestions(
  pool: CompetitionQuestion[],
  selectedSubjects: SubjectId[]
): CompetitionQuestion[] {
  const orderedSubjects = normalizeCompetitionSubjects(selectedSubjects).slice(0, 4);
  const allocation = getSubjectQuestionAllocation(orderedSubjects);
  const result: CompetitionQuestion[] = [];

  for (const subj of orderedSubjects) {
    const needed = allocation[subj] ?? 0;
    const subjPool = pool.filter((q) => q.subjectId === subj);
    // Keep canonical order: AI tough questions first (so every student gets all 3 tough ones), then past verified
    const tough = subjPool.filter((q) => q.sourceType === 'ai_tough');
    const past = subjPool.filter((q) => q.sourceType !== 'ai_tough');
    const combined = [...tough, ...past].slice(0, needed);
    result.push(...combined);
  }

  return result;
}

/**
 * Deterministically shuffles a student's competition question list using a seed
 * (e.g. `${userId}:${roundId}`) so every student receives the exact same questions
 * in a different order to prevent cheating.
 */
export function shuffleQuestionsForStudent(
  questions: CompetitionQuestion[],
  seed: string
): CompetitionQuestion[] {
  const copy = [...questions];
  let h = 2166136261;
  const s = String(seed || 'topicedge');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const nextRand = () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface CompetitionScoreResult {
  scoreOver400: number;
  correct: number;
  wrong: number;
  unanswered: number;
  total: number;
  timeUsedSec: number;
  subjectScores: Partial<Record<SubjectId, { correct: number; total: number }>>;
}

export function scoreCompetitionAttempt(
  questions: CompetitionQuestion[],
  answers: Record<string, OptionKey>,
  selectedSubjects: SubjectId[],
  timeUsedSec: number
): CompetitionScoreResult {
  const total = questions.length;
  let correct = 0;
  let wrong = 0;
  let unanswered = 0;
  const subjectScores: Partial<Record<SubjectId, { correct: number; total: number }>> = {};

  for (const s of normalizeCompetitionSubjects(selectedSubjects)) {
    subjectScores[s] = { correct: 0, total: 0 };
  }

  for (const q of questions) {
    if (!subjectScores[q.subjectId]) {
      subjectScores[q.subjectId] = { correct: 0, total: 0 };
    }
    subjectScores[q.subjectId]!.total += 1;
    const chosen = answers[q.id];
    if (!chosen) {
      unanswered += 1;
    } else if (chosen === q.correctAnswer) {
      correct += 1;
      subjectScores[q.subjectId]!.correct += 1;
    } else {
      wrong += 1;
    }
  }

  const scoreOver400 = total > 0 ? Math.round((correct / total) * COMPETITION_SCORE_MAX) : 0;
  const clampedTime = Math.max(0, Math.min(COMPETITION_DURATION_SECONDS, Math.round(timeUsedSec)));

  return {
    scoreOver400: Math.max(0, Math.min(COMPETITION_SCORE_MAX, scoreOver400)),
    correct,
    wrong,
    unanswered,
    total,
    timeUsedSec: clampedTime,
    subjectScores,
  };
}

export function sortLeaderboardEntries(entries: CompetitionEntry[]): CompetitionEntry[] {
  return [...entries].sort((a, b) => {
    if (b.scoreOver400 !== a.scoreOver400) return b.scoreOver400 - a.scoreOver400;
    if (a.timeUsedSec !== b.timeUsedSec) return a.timeUsedSec - b.timeUsedSec;
    return a.submittedAt - b.submittedAt;
  });
}

export interface SaturdayWindowStatus {
  isOpen: boolean;
  opensAtMs: number;
  closesAtMs: number;
  countdownMs: number;
  countdownLabel: string;
}

const WAT_OFFSET_MS = 60 * 60 * 1000; // Nigeria Time (Africa/Lagos, UTC+1, no DST)
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns the live status of the Weekly Saturday Competition window
 * in Nigeria Time (WAT / UTC+1):
 *   OPEN ONLY Saturday 00:00:00 (12:00 AM) – Saturday 23:59:59 (11:59 PM).
 */
export function getSaturdayWindowStatus(nowMs = Date.now()): SaturdayWindowStatus {
  const wat = new Date(nowMs + WAT_OFFSET_MS);
  const watDay = wat.getUTCDay(); // 0=Sun ... 6=Sat
  const watMidnightUtc =
    Date.UTC(wat.getUTCFullYear(), wat.getUTCMonth(), wat.getUTCDate(), 0, 0, 0, 0) -
    WAT_OFFSET_MS;

  const isOpen = watDay === 6;
  let opensAtMs: number;
  let closesAtMs: number;
  if (isOpen) {
    opensAtMs = watMidnightUtc;
    closesAtMs = watMidnightUtc + DAY_MS - 1;
  } else {
    const daysUntilSat = (6 - watDay + 7) % 7;
    opensAtMs = watMidnightUtc + daysUntilSat * DAY_MS;
    closesAtMs = opensAtMs + DAY_MS - 1;
  }

  const countdownMs = Math.max(0, (isOpen ? closesAtMs : opensAtMs) - nowMs);
  const totalSec = Math.floor(countdownMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const countdownLabel =
    days > 0
      ? `${days}d ${pad2(hours)}h ${pad2(mins)}m ${pad2(secs)}s`
      : `${pad2(hours)}h ${pad2(mins)}m ${pad2(secs)}s`;

  return {
    isOpen,
    opensAtMs,
    closesAtMs,
    countdownMs,
    countdownLabel,
  };
}

/**
 * Returns the timestamp for the upcoming Saturday at 12:00 AM WAT (23:00 UTC Friday).
 */
export function getNextSaturdayTimestamp(fromMs = Date.now()): number {
  const status = getSaturdayWindowStatus(fromMs);
  if (status.isOpen) return status.opensAtMs;
  return status.opensAtMs;
}

export function formatCompetitionWeekLabel(ts = getNextSaturdayTimestamp()): string {
  return new Date(ts).toLocaleDateString('en-NG', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function buildWinnerSpeechScript(winnerName: string, weekLabel?: string): string {
  const safeName = String(winnerName || 'Champion').trim() || 'Champion';
  const greeting = weekLabel
    ? `Congratulations ${safeName} on topping the TopicEdge Competition for ${weekLabel}.`
    : `Congratulations ${safeName} on topping the TopicEdge Competition this Saturday.`;

  return `${greeting} Being the highest is a privilege and proof that you can be great in life. This two hundred Naira reward is not just a gift — it is an encouragement to push even harder. You may be the best today, but keep striving to be the best in everything you do. No matter how small the reward seems, it is a stepping stone to your success. Thank you for being this week's Saturday champion! Your airtime will be credited to the phone number shown below.`;
}

export function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatSubjectShort(subjectId: SubjectId): string {
  if (subjectId === 'english') return 'ENG';
  if (subjectId === 'biology') return 'BIO';
  if (subjectId === 'chemistry') return 'CHM';
  if (subjectId === 'physics') return 'PHY';
  return 'MTH';
}

export function formatSubjectFull(subjectId: SubjectId): string {
  if (subjectId === 'english') return 'English Language';
  if (subjectId === 'biology') return 'Biology';
  if (subjectId === 'chemistry') return 'Chemistry';
  if (subjectId === 'physics') return 'Physics';
  return 'Mathematics';
}

export interface CompetitionAnalyticsThresholds {
  passedMinPct: number; // e.g., 60 => >= 60% Passed
  averageMinPct: number; // e.g., 40 => 40% to 59.9% Average; < 40% Failed
}

export const DEFAULT_COMPETITION_THRESHOLDS: CompetitionAnalyticsThresholds = {
  passedMinPct: 60,
  averageMinPct: 40,
};

export interface CompetitionPerformanceStats {
  total: number;
  passedCount: number;
  averageCount: number;
  failedCount: number;
  passedPct: number;
  averagePct: number;
  failedPct: number;
  averageScoreOver400: number;
  highestScoreOver400: number;
  lowestScoreOver400: number;
  passedMinPct: number;
  averageMinPct: number;
}

export function computeCompetitionAnalytics(
  entries: Array<{ scoreOver400: number }>,
  thresholds: CompetitionAnalyticsThresholds = DEFAULT_COMPETITION_THRESHOLDS
): CompetitionPerformanceStats {
  const passedMinPct = Math.max(10, Math.min(100, Number(thresholds.passedMinPct) || 60));
  const averageMinPct = Math.max(0, Math.min(passedMinPct - 1, Number(thresholds.averageMinPct) || 40));

  const total = entries.length;
  if (total === 0) {
    return {
      total: 0,
      passedCount: 0,
      averageCount: 0,
      failedCount: 0,
      passedPct: 0,
      averagePct: 0,
      failedPct: 0,
      averageScoreOver400: 0,
      highestScoreOver400: 0,
      lowestScoreOver400: 0,
      passedMinPct,
      averageMinPct,
    };
  }

  let passedCount = 0;
  let averageCount = 0;
  let failedCount = 0;
  let sum = 0;
  let highest = -Infinity;
  let lowest = Infinity;

  for (const e of entries) {
    const score = Math.max(0, Math.min(400, Number(e.scoreOver400) || 0));
    const pct = (score / 400) * 100;
    sum += score;
    if (score > highest) highest = score;
    if (score < lowest) lowest = score;

    if (pct >= passedMinPct) passedCount += 1;
    else if (pct >= averageMinPct) averageCount += 1;
    else failedCount += 1;
  }

  const passedPct = Math.round((passedCount / total) * 1000) / 10;
  const averagePct = Math.round((averageCount / total) * 1000) / 10;
  const failedPct = Math.max(0, Math.round((100 - passedPct - averagePct) * 10) / 10);

  return {
    total,
    passedCount,
    averageCount,
    failedCount,
    passedPct,
    averagePct,
    failedPct,
    averageScoreOver400: Math.round(sum / total),
    highestScoreOver400: Math.round(highest),
    lowestScoreOver400: Math.round(lowest),
    passedMinPct,
    averageMinPct,
  };
}

