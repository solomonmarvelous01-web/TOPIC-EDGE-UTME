import type {
  CompetitionEntry,
  CompetitionQuestion,
  CompetitionRound,
  OptionKey,
  Question,
  SubjectId,
} from '../types';
import { isJambNovelQuestion } from './topicEdgeLogic';

export const COMPETITION_TOTAL_QUESTIONS = 100;
export const COMPETITION_ENGLISH_COUNT = 40;
export const COMPETITION_ENGLISH_NOVEL_COUNT = 15;
export const COMPETITION_ENGLISH_VERIFIED_COUNT =
  COMPETITION_ENGLISH_COUNT - COMPETITION_ENGLISH_NOVEL_COUNT; // 25 verified > 15 novel
export const COMPETITION_OTHER_SUBJECT_COUNT = 20;
export const COMPETITION_QUESTION_SECONDS = 40; // 40s per question
export const COMPETITION_DURATION_SECONDS = COMPETITION_TOTAL_QUESTIONS * COMPETITION_QUESTION_SECONDS; // 4000s = 66m 40s
export const COMPETITION_DURATION_MINUTES = Math.ceil(COMPETITION_DURATION_SECONDS / 60); // 67 min display ceiling
export const COMPETITION_PRIZE_NAIRA = 200;
export const COMPETITION_SCORE_MAX = 400;
export const COMPETITION_TOUGH_AI_PER_SUBJECT = 0;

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
    if (subj === 'english') {
      // Keep canonical mix: up to 15 JAMB Novel (Wounds to Wings) + verified past JAMB English (strictly more verified than novel)
      const novel = subjPool.filter((q) => q.sourceType === 'jamb_novel').slice(0, COMPETITION_ENGLISH_NOVEL_COUNT);
      const past = subjPool.filter((q) => q.sourceType === 'past_verified');
      const tough = subjPool.filter((q) => q.sourceType === 'ai_tough'); // legacy compatibility for older rounds/tests
      const combined = [...tough, ...past, ...novel];
      // Guarantee all selected novel questions are included when there are >= 15 novel and >= 25 verified
      if (novel.length > 0 && tough.length === 0) {
        const verifiedNeed = Math.max(0, needed - novel.length);
        result.push(...past.slice(0, verifiedNeed), ...novel);
        const remaining = needed - (Math.min(past.length, verifiedNeed) + novel.length);
        if (remaining > 0) {
          result.push(...past.slice(verifiedNeed, verifiedNeed + remaining));
        }
      } else {
        result.push(...combined.slice(0, needed));
      }
      continue;
    }
    // Keep canonical order: legacy AI tough (only if present in an old saved round), then verified past questions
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

/**
 * Returns the canonical Saturday round ID in WAT (e.g. "sat-2027-01-02").
 * Every student on the same Saturday (or waiting for the upcoming Saturday)
 * shares this exact ID and deterministic weekly question pool.
 */
export function getSaturdayRoundId(nowMs = Date.now()): string {
  const status = getSaturdayWindowStatus(nowMs);
  const satWat = new Date(status.opensAtMs + WAT_OFFSET_MS);
  const y = satWat.getUTCFullYear();
  const m = String(satWat.getUTCMonth() + 1).padStart(2, '0');
  const d = String(satWat.getUTCDate()).padStart(2, '0');
  return `sat-${y}-${m}-${d}`;
}

/**
 * Returns the previous Saturday's round ID (e.g. 7 days earlier) so we can
 * deprioritize last week's questions when building this week's pool.
 */
export function getPreviousSaturdayRoundId(nowMs = Date.now()): string {
  const status = getSaturdayWindowStatus(nowMs);
  const prevWat = new Date(status.opensAtMs - 7 * DAY_MS + WAT_OFFSET_MS);
  const y = prevWat.getUTCFullYear();
  const m = String(prevWat.getUTCMonth() + 1).padStart(2, '0');
  const d = String(prevWat.getUTCDate()).padStart(2, '0');
  return `sat-${y}-${m}-${d}`;
}

/**
 * Returns true if a persisted competition round belongs to the current/upcoming Saturday window
 * (preventing stale closed rounds from earlier weeks from taking over this Saturday's hub).
 */
export function isRoundForCurrentSaturday(
  round: CompetitionRound,
  nowMs = Date.now()
): boolean {
  const status = getSaturdayWindowStatus(nowMs);
  const currentId = getSaturdayRoundId(nowMs);
  if (round.id === currentId) return true;
  if (round.status === 'active' && round.subjectPool.length > 0) {
    // Allow an owner-published active custom round created for this week (ends within or after this Saturday)
    if (round.endsAt >= status.opensAtMs && round.startsAt <= status.closesAtMs) {
      return true;
    }
  }
  return false;
}

export const COMPETITION_NO_REPEAT_WEEKS = 4; // Minimum full-month (4-week) non-repeat window
const EPOCH_SATURDAY_WAT_MS = Date.UTC(2027, 0, 1, 23, 0, 0, 0); // Saturday Jan 2, 2027 00:00 WAT

function getAbsoluteSaturdayWeekIndex(satOpensAtMs: number): number {
  return Math.floor((satOpensAtMs - EPOCH_SATURDAY_WAT_MS) / (7 * DAY_MS));
}

/**
 * Deterministically picks `needed` questions for a given Saturday `weekIndex`
 * by dealing from a single cycle-shuffled deck across consecutive weeks.
 *
 * - Weeks 1, 2, 3, 4 (and beyond, until the ENTIRE uploaded bank is exhausted)
 *   receive 100% disjoint, non-repeating questions.
 * - Once every question in the bank has been used, the next cycle re-shuffles
 *   the deck into a brand-new order.
 * - Any IDs in `recentUsedIds` (e.g., from manually reshuffled rounds in the last 4 weeks)
 *   are pushed to the back so manual reshuffles never cause premature repeats either.
 */
function pickCyclingWeeklyQuestions(
  items: CompetitionQuestion[],
  needed: number,
  weekIndex: number,
  salt: string,
  recentUsedIds: Set<string>
): CompetitionQuestion[] {
  if (items.length === 0 || needed <= 0) return [];
  const total = items.length;
  const weeksPerCycle = Math.max(1, Math.floor(total / needed));
  const cycleIndex = Math.floor(weekIndex / weeksPerCycle);
  const slotInCycle = ((weekIndex % weeksPerCycle) + weeksPerCycle) % weeksPerCycle;

  // One consistent shuffled deck per cycle so every week gets a disjoint slice
  const cycleDeck = shuffleQuestionsForStudent(items, `cycle:${salt}:${cycleIndex}`);
  const start = slotInCycle * needed;
  const primarySlice = cycleDeck.slice(start, start + needed);

  // Pull unseen questions that are NOT in the last 4 saved rounds first
  const seen = new Set<string>();
  const picked: CompetitionQuestion[] = [];
  const pushIfFresh = (list: CompetitionQuestion[], skipRecent: boolean) => {
    for (const q of list) {
      if (picked.length >= needed) break;
      if (seen.has(q.id)) continue;
      if (skipRecent && recentUsedIds.has(q.id)) continue;
      seen.add(q.id);
      picked.push(q);
    }
  };

  // 1) This week's designated disjoint slice (excluding anything used in last 4 saved rounds)
  pushIfFresh(primarySlice, true);
  // 2) Any other question in this cycle's deck not yet used in last 4 saved rounds
  if (picked.length < needed) {
    const remainingCycle = [...cycleDeck.slice(start + needed), ...cycleDeck.slice(0, start)];
    pushIfFresh(remainingCycle, true);
  }
  // 3) Only if the bank genuinely has fewer unused questions than `needed`, fall back to primarySlice / full deck
  if (picked.length < needed) {
    pushIfFresh(primarySlice, false);
  }
  if (picked.length < needed) {
    pushIfFresh(cycleDeck, false);
  }
  return picked;
}

/**
 * Deterministically prepares a shared, auto-rotating weekly Saturday competition round
 * directly from the uploaded approved question bank (zero AI questions!).
 *
 * - Everyone gets the EXACT same question pool per subject for the same Saturday roundId.
 * - Deals non-repeating weekly slices across the entire uploaded bank so Weeks 1–4+ (a full month
 *   or longer until the whole bank has been used) never repeat questions.
 * - Guarantees the competition hub is never blank on Saturday even without manual publishing.
 */
export function buildAutoWeeklyCompetitionRound(
  allQuestions: Question[],
  nowMs = Date.now(),
  recentRoundQuestionIds?: Iterable<string>
): CompetitionRound | null {
  const approved = allQuestions.filter((q) => q.status === 'approved');
  if (approved.length === 0) return null;

  const status = getSaturdayWindowStatus(nowMs);
  const roundId = getSaturdayRoundId(nowMs);
  const weekLabel = formatCompetitionWeekLabel(status.opensAtMs);
  const weekIndex = getAbsoluteSaturdayWeekIndex(status.opensAtMs);
  const recentUsed = new Set<string>(recentRoundQuestionIds || []);

  const targetPerSubject: Record<SubjectId, number> = {
    english: COMPETITION_ENGLISH_COUNT,
    biology: COMPETITION_OTHER_SUBJECT_COUNT,
    chemistry: COMPETITION_OTHER_SUBJECT_COUNT,
    physics: COMPETITION_OTHER_SUBJECT_COUNT,
    mathematics: COMPETITION_OTHER_SUBJECT_COUNT,
  };

  // Deduplicate by question ID and keep a canonical ID-sorted baseline so fetch order never alters the pool
  const byId = new Map<string, Question>();
  for (const q of approved) {
    if (q.id && !byId.has(q.id)) byId.set(q.id, q);
  }
  const canonicalAll = Array.from(byId.values()).sort((a, b) => a.id.localeCompare(b.id));

  const pool: CompetitionQuestion[] = [];

  for (const subj of ALL_COMPETITION_SUBJECTS) {
    const needed = targetPerSubject[subj];
    const subjAll = canonicalAll.filter((q) => q.subjectId === subj);
    if (subjAll.length === 0) continue;

    const toCompQ = (q: Question, forceSource: 'past_verified' | 'jamb_novel'): CompetitionQuestion => ({
      id: q.id,
      subjectId: q.subjectId,
      text: q.text,
      options: { ...q.options },
      correctAnswer: q.correctAnswer,
      explanation: q.explanation || '',
      sourceType: forceSource,
      examYear: q.examYear,
    });

    if (subj === 'english') {
      // English mix: 25+ Verified JAMB English + up to 15 Wounds to Wings JAMB Novel questions (= 40 total)
      // ZERO AI-generated questions!
      const novelNoImg = subjAll
        .filter((q) => isJambNovelQuestion(q) && !q.imageUrl)
        .map((q) => toCompQ(q, 'jamb_novel'));
      const novelWithImg = subjAll
        .filter((q) => isJambNovelQuestion(q) && Boolean(q.imageUrl))
        .map((q) => toCompQ(q, 'jamb_novel'));
      const novelPool = novelNoImg.length >= COMPETITION_ENGLISH_NOVEL_COUNT
        ? novelNoImg
        : [...novelNoImg, ...novelWithImg];

      const pickedNovel = pickCyclingWeeklyQuestions(
        novelPool,
        COMPETITION_ENGLISH_NOVEL_COUNT,
        weekIndex,
        'eng-novel',
        recentUsed
      );

      const verifiedNeeded = Math.max(
        COMPETITION_ENGLISH_VERIFIED_COUNT,
        needed - pickedNovel.length
      );
      const verNoImg = subjAll
        .filter((q) => !isJambNovelQuestion(q) && q.sourceType === 'past_verified' && !q.imageUrl)
        .map((q) => toCompQ(q, 'past_verified'));
      const verWithImg = subjAll
        .filter((q) => !isJambNovelQuestion(q) && q.sourceType === 'past_verified' && Boolean(q.imageUrl))
        .map((q) => toCompQ(q, 'past_verified'));
      const demoEng = subjAll
        .filter((q) => !isJambNovelQuestion(q) && q.sourceType === 'demo_sample')
        .map((q) => toCompQ(q, 'past_verified'));

      const verPool = verNoImg.length >= verifiedNeeded
        ? verNoImg
        : verNoImg.length + verWithImg.length >= verifiedNeeded
        ? [...verNoImg, ...verWithImg]
        : [...verNoImg, ...verWithImg, ...demoEng];

      const pickedVerified = pickCyclingWeeklyQuestions(
        verPool,
        verifiedNeeded,
        weekIndex,
        'eng-verified',
        recentUsed
      );

      pool.push(...pickedVerified, ...pickedNovel);
      continue;
    }

    // Science & Mathematics: strictly uploaded verified JAMB questions (NO AI questions!)
    const verNoImg = subjAll
      .filter((q) => q.sourceType === 'past_verified' && !q.imageUrl)
      .map((q) => toCompQ(q, 'past_verified'));
    const verWithImg = subjAll
      .filter((q) => q.sourceType === 'past_verified' && Boolean(q.imageUrl))
      .map((q) => toCompQ(q, 'past_verified'));
    const demoSubj = subjAll
      .filter((q) => q.sourceType === 'demo_sample')
      .map((q) => toCompQ(q, 'past_verified'));

    const subjPool = verNoImg.length >= needed
      ? verNoImg
      : verNoImg.length + verWithImg.length >= needed
      ? [...verNoImg, ...verWithImg]
      : [...verNoImg, ...verWithImg, ...demoSubj];

    const picked = pickCyclingWeeklyQuestions(subjPool, needed, weekIndex, `${subj}-verified`, recentUsed);
    pool.push(...picked);
  }

  if (pool.length === 0) return null;

  // Determine the realistic per-student quiz length based on what the question bank currently holds
  const engCount = Math.min(
    COMPETITION_ENGLISH_COUNT,
    pool.filter((q) => q.subjectId === 'english').length
  );
  const otherCounts = ALL_COMPETITION_SUBJECTS.filter((s) => s !== 'english')
    .map((s) => Math.min(COMPETITION_OTHER_SUBJECT_COUNT, pool.filter((q) => q.subjectId === s).length))
    .sort((a, b) => b - a);
  const totalQuestions = Math.max(
    1,
    engCount + (otherCounts[0] || 0) + (otherCounts[1] || 0) + (otherCounts[2] || 0)
  );

  return {
    id: roundId,
    title: 'Saturday UTME Challenge',
    weekLabel,
    status: 'active',
    durationMinutes: Math.ceil((totalQuestions * COMPETITION_QUESTION_SECONDS) / 60),
    totalQuestions,
    englishCount: engCount,
    prizeNaira: COMPETITION_PRIZE_NAIRA,
    startsAt: status.opensAtMs,
    endsAt: status.closesAtMs,
    subjectPool: pool,
    winner: null,
    createdAt: status.opensAtMs,
    updatedAt: status.opensAtMs,
  };
}

export const ELECTIVE_COMPETITION_SUBJECTS: SubjectId[] = [
  'biology',
  'chemistry',
  'physics',
  'mathematics',
];

/**
 * Computes the student's default 4-subject competition combination:
 * - English Language is ALWAYS general and locked ON (40 Qs).
 * - Picks 3 electives from the remaining 4 subjects (biology, chemistry, physics, mathematics),
 *   prioritizing the student's paid/unlocked subjects first.
 */
export function buildDefaultCompetitionSubjects(
  unlockedSubjectIds?: Iterable<SubjectId>,
  isAdmin = false
): SubjectId[] {
  const unlockedSet = new Set<SubjectId>(unlockedSubjectIds || []);
  const paidElectives = ELECTIVE_COMPETITION_SUBJECTS.filter((s) => unlockedSet.has(s));
  const fallbackElectives = ELECTIVE_COMPETITION_SUBJECTS.filter((s) => !unlockedSet.has(s));

  const chosenElectives = isAdmin
    ? ELECTIVE_COMPETITION_SUBJECTS.slice(0, 3)
    : [...paidElectives, ...fallbackElectives].slice(0, 3);

  return normalizeCompetitionSubjects(['english', ...chosenElectives]);
}

/**
 * Checks whether a non-English elective subject is locked for this student.
 * Only locks an unpaid elective when the student already has at least 3 paid electives
 * (so a student who paid for Bio/Chem/Phys + English strictly competes in their paid pack,
 * while a student who hasn't unlocked 3 science subjects yet isn't blocked from picking 4 total).
 */
export function isCompetitionElectiveLocked(
  subjectId: SubjectId,
  unlockedSubjectIds: Set<SubjectId>,
  isAdmin: boolean
): boolean {
  if (isAdmin || subjectId === 'english') return false;
  const paidElectiveCount = ELECTIVE_COMPETITION_SUBJECTS.filter((s) =>
    unlockedSubjectIds.has(s)
  ).length;
  if (paidElectiveCount >= 3) {
    return !unlockedSubjectIds.has(subjectId);
  }
  return false;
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

