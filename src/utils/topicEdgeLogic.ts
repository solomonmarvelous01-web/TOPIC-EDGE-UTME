import {
  AttemptRecord,
  BulkValidationResult,
  DifficultyLevel,
  Entitlement,
  OptionKey,
  Question,
  QuestionStatus,
  SourceType,
  SubjectId,
  Topic,
} from '../types';

export const BANK_DETAILS = {
  bankName: 'Union Bank',
  accountName: 'Solomon Marvelous Obiwale',
  accountNumber: '0187343047',
  whatsappDisplay: '08137836553',
  whatsappIntl: '2348137836553',
  defaultPriceNaira: 2000,
  bundlePriceNaira: 2000,
  defaultAccessDays: 365,
  paymentWindowMinutes: 30,
};

export const PAYMENT_WARNING_TEXT =
  "Please enter the exact name registered on the bank account you used to make this transfer. Do not enter a different person's name. Use the payment description or narration requested on this page so that your payment can be identified easily.";

export const AI_POSSIBLE_DISCLAIMER =
  'Predicted and AI-generated practice questions. These are not confirmed future JAMB questions.';

export const ALLOWED_SUBJECT_IDS: SubjectId[] = [
  'biology',
  'chemistry',
  'physics',
  'english',
  'mathematics',
];

export function formatNaira(amount: number): string {
  return `₦${Math.max(0, Math.round(amount)).toLocaleString('en-NG')}`;
}

export function formatAccessLabel(days: number): string {
  if (days === 365 || days === 366) return '1 UTME Season';
  if (days >= 360) return `${Math.round(days / 30)} Months`;
  return `${days} Days`;
}

export function formatAccessDetail(days: number): string {
  if (days === 365 || days === 366) return '1 UTME Season (12 months · non-renewing)';
  return `${days} days access`;
}

export const REQUIRED_BUNDLE_SUBJECTS = 4;
export const MAX_BUNDLE_SUBJECTS = 4;
export const BUNDLE_PRICE_NAIRA = 2000;

export function buildPaymentNarration(subjectName: string, studentCode: string): string {
  return `TopicEdge - ${subjectName} - ${studentCode}`;
}

export function buildBundleNarration(subjectShortNames: string[], studentCode: string): string {
  const unique = Array.from(new Set(subjectShortNames)).filter(Boolean);
  if (unique.length <= 1) {
    return buildPaymentNarration(unique[0] || 'Subject', studentCode);
  }
  const codes = unique.map((n) => n.replace(/[^a-zA-Z]/g, '').slice(0, 3)).join('+');
  return `TopicEdge - ${codes} - ${studentCode}`.slice(0, 120);
}

export function getPaymentSubjectIds(payment: {
  subjectId: SubjectId;
  subjectIds?: SubjectId[];
}): SubjectId[] {
  const list = payment.subjectIds?.length ? payment.subjectIds : [payment.subjectId];
  return Array.from(new Set(list)).slice(0, MAX_BUNDLE_SUBJECTS);
}

export function calculateBundleTotal(
  _subjectIds: SubjectId[],
  _subjects?: Array<{ id: SubjectId; priceNaira: number }>
): number {
  return BUNDLE_PRICE_NAIRA;
}

export function buildWhatsAppUrl(params: {
  studentName?: string;
  subjectName?: string;
  reference?: string;
  customMessage?: string;
}): string {
  const message =
    params.customMessage ||
    `Hello TopicEdge administrator. I need help with my subject payment. My name is ${
      params.studentName || '[Student Name]'
    }. My selected subject is ${params.subjectName || '[Subject]'}. My payment reference is ${
      params.reference || '[Reference]'
    }.`;
  return `https://wa.me/${BANK_DETAILS.whatsappIntl}?text=${encodeURIComponent(message)}`;
}

export function getRemainingCountdown(expiresAtMs: number, serverNowMs: number): {
  expired: boolean;
  remainingMs: number;
  minutes: string;
  seconds: string;
} {
  const remainingMs = Math.max(0, expiresAtMs - serverNowMs);
  const totalSec = Math.floor(remainingMs / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return {
    expired: remainingMs <= 0,
    remainingMs,
    minutes: String(min).padStart(2, '0'),
    seconds: String(sec).padStart(2, '0'),
  };
}

export function isEntitlementActive(
  entitlement: Entitlement | undefined,
  nowMs: number
): boolean {
  if (!entitlement || !entitlement.active) return false;
  return entitlement.expiresAt > nowMs;
}

export function canAccessQuestion(
  question: Question,
  entitlement: Entitlement | undefined,
  nowMs: number,
  isAdmin = false
): boolean {
  if (isAdmin) return true;
  if (question.isFree) return true;
  return isEntitlementActive(entitlement, nowMs);
}

export const POSSIBLE_TARGET_PER_SUBJECT = 200;
export const FREE_POSSIBLE_PREVIEW_COUNT = 2;

export function isJambNovelQuestion(
  q: Pick<Question, 'subjectId' | 'topicId' | 'sourceReference' | 'subtopic'>
): boolean {
  if (q.topicId === 'eng-novel') return true;
  if (q.subjectId !== 'english') return false;
  const hay = `${q.sourceReference || ''} ${q.subtopic || ''}`.toLowerCase();
  return (
    hay.includes('jamb novel') ||
    hay.includes('wounds of wind') ||
    hay.includes('wounds to wings') ||
    hay.includes('wounds to wing') ||
    hay.includes('wounds of wings')
  );
}

export function computeSubjectStats(
  subjectId: SubjectId,
  questions: Question[],
  targetQuestions = 2000,
  possibleTarget = POSSIBLE_TARGET_PER_SUBJECT
) {
  const subQs = questions.filter((q) => q.subjectId === subjectId && q.status === 'approved');
  const verifiedPastCount = subQs.filter((q) => q.sourceType === 'past_verified').length;
  const demoSampleCount = subQs.filter((q) => q.sourceType === 'demo_sample').length;
  const jambNovelList = subQs.filter((q) => isJambNovelQuestion(q));
  const jambNovelCount = jambNovelList.length;
  const possibleList = subQs.filter(
    (q) => q.sourceType === 'ai_possible' && !isJambNovelQuestion(q)
  );
  const possibleCount = possibleList.length;
  const possibleFreeCount = possibleList.filter((q) => q.isFree).length;
  const possibleLockedCount = possibleList.filter((q) => !q.isFree).length;
  const freeCount = subQs.filter((q) => q.isFree && q.sourceType !== 'ai_possible').length;
  const pendingReviewCount = questions.filter(
    (q) => q.subjectId === subjectId && q.status === 'draft'
  ).length;
  return {
    verifiedPastCount,
    demoSampleCount,
    jambNovelCount,
    possibleCount,
    possibleFreeCount,
    possibleLockedCount,
    possibleTarget,
    possibleRemainingToTarget: Math.max(0, possibleTarget - possibleCount),
    totalApprovedCount: verifiedPastCount + demoSampleCount,
    freeCount,
    pendingReviewCount,
    remainingToTarget: Math.max(0, targetQuestions - verifiedPastCount),
  };
}

export function computeTopicMastery(
  subjectId: SubjectId,
  topics: Topic[],
  attempts: AttemptRecord[]
): Array<{
  topicId: string;
  topicName: string;
  attemptsCount: number;
  accuracyPct: number;
  attemptedQuestions: number;
}> {
  const subjectTopics = topics.filter((t) => t.subjectId === subjectId);
  return subjectTopics.map((topic) => {
    const matching = attempts.filter(
      (a) => a.subjectId === subjectId && a.topicId === topic.id
    );
    const total = matching.reduce((acc, a) => acc + a.total, 0);
    const correct = matching.reduce((acc, a) => acc + a.correct, 0);
    return {
      topicId: topic.id,
      topicName: topic.name,
      attemptsCount: matching.length,
      attemptedQuestions: total,
      accuracyPct: total > 0 ? Math.round((correct / total) * 100) : 0,
    };
  });
}

export const BULK_COLUMNS = [
  'question_id',
  'subject',
  'topic',
  'subtopic',
  'question_text',
  'option_A',
  'option_B',
  'option_C',
  'option_D',
  'correct_answer',
  'explanation',
  'examination_year',
  'source_type',
  'source_reference',
  'difficulty',
  'image_url',
  'status',
] as const;

export function normalizeSubjectId(raw: string): SubjectId | null {
  const s = raw.trim().toLowerCase();
  if (s === 'biology' || s === 'bio') return 'biology';
  if (s === 'chemistry' || s === 'chem') return 'chemistry';
  if (s === 'physics' || s === 'phy') return 'physics';
  if (s === 'english' || s === 'english language' || s === 'eng') return 'english';
  if (s === 'mathematics' || s === 'maths' || s === 'math') return 'mathematics';
  return null;
}

export interface BulkTopicCandidate {
  id: string;
  name: string;
  subtopics?: string[];
}

export interface BulkTargetOverride {
  subjectId: SubjectId;
  topicId?: string;
  topicName?: string;
  allowedTopics?: BulkTopicCandidate[];
  sourceType?: SourceType;
}

function normalizeTopicKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TOPIC_STOPWORDS = new Set([
  'and',
  'of',
  'in',
  'the',
  'for',
  'to',
  'a',
  'an',
  'on',
  'with',
]);

function topicTokens(raw: string): string[] {
  return normalizeTopicKey(raw)
    .split(' ')
    .filter((w) => w.length >= 3 && !TOPIC_STOPWORDS.has(w));
}

export function matchTopicCandidate(
  rawTopic: string,
  candidates: BulkTopicCandidate[]
): BulkTopicCandidate | null {
  const cleaned = normalizeTopicKey(rawTopic);
  if (!cleaned || candidates.length === 0) return null;

  // 1. Exact ID or case-insensitive name match
  const exact = candidates.find(
    (c) =>
      c.id.toLowerCase() === rawTopic.trim().toLowerCase() ||
      normalizeTopicKey(c.name) === cleaned
  );
  if (exact) return exact;

  // 2. Clean substring match (unique only)
  const subMatches = candidates.filter((c) => {
    const nc = normalizeTopicKey(c.name);
    return nc.includes(cleaned) || cleaned.includes(nc);
  });
  if (subMatches.length === 1) return subMatches[0];

  // 3. Unique highest keyword overlap across topic name & subtopics
  const inputTokens = topicTokens(rawTopic);
  if (inputTokens.length === 0) return null;
  let bestScore = 0;
  let bestMatches: BulkTopicCandidate[] = [];

  for (const c of candidates) {
    const nameTokens = new Set(topicTokens(c.name));
    const subTokens = new Set((c.subtopics || []).flatMap((s) => topicTokens(s)));
    let score = 0;
    for (const tok of inputTokens) {
      if (nameTokens.has(tok)) {
        score += 3;
      } else if (
        Array.from(nameTokens).some((nt) => nt.startsWith(tok) || tok.startsWith(nt))
      ) {
        score += 2;
      } else if (subTokens.has(tok)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestMatches = [c];
    } else if (score === bestScore && score > 0) {
      bestMatches.push(c);
    }
  }

  return bestScore >= 2 && bestMatches.length === 1 ? bestMatches[0] : null;
}

export function validateBulkRows(
  rows: Array<Record<string, unknown>>,
  existingTexts: Set<string>,
  topics: Topic[],
  override?: BulkTargetOverride
): BulkValidationResult {
  const validQuestions: Question[] = [];
  const failedRows: Array<{ rowNumber: number; questionId: string; reason: string }> = [];
  const seenInFile = new Set<string>();
  let duplicateCount = 0;

  const allowedTopics =
    override?.allowedTopics && override.allowedTopics.length > 0
      ? override.allowedTopics
      : override?.topicId && override?.topicName
      ? [{ id: override.topicId, name: override.topicName }]
      : null;

  rows.forEach((row, index) => {
    const rowNumber = index + 2; // row 1 is header
    const qId = String(row.question_id || `bulk-${Date.now()}-${index}`).trim();
    const rawSubjectStr = String(row.subject || '').trim();
    const parsedRowSubject = rawSubjectStr ? normalizeSubjectId(rawSubjectStr) : null;
    let subjectId: SubjectId | null = parsedRowSubject;
    let topicName = String(row.topic || '').trim();
    const rawSubtopic = String(row.subtopic || '').trim();
    const text = String(row.question_text || '').trim();
    const optA = String(row.option_A || '').trim();
    const optB = String(row.option_B || '').trim();
    const optC = String(row.option_C || '').trim();
    const optD = String(row.option_D || '').trim();
    const correct = String(row.correct_answer || '').trim().toUpperCase() as OptionKey;
    const explanation = String(row.explanation || '').trim();
    const rawYear = String(row.examination_year || '').trim();
    const rawSourceInput = String(row.source_type || '').trim().toLowerCase();
    const rawSource = (override?.sourceType || rawSourceInput || 'past_verified') as SourceType;
    const sourceRef = String(row.source_reference || '').trim();
    const rawDiff = String(row.difficulty || 'medium').trim().toLowerCase() as DifficultyLevel;
    const rawStatus = String(row.status || 'draft').trim().toLowerCase() as QuestionStatus;
    const imageUrl = String(row.image_url || '').trim();

    let resolvedTopicId: string | null = null;

    if (override) {
      if (rawSubjectStr && parsedRowSubject && parsedRowSubject !== override.subjectId) {
        failedRows.push({
          rowNumber,
          questionId: qId,
          reason: `Subject mismatch: row says "${rawSubjectStr}", but you selected ${override.subjectId}`,
        });
        return;
      }
      subjectId = override.subjectId;

      if (allowedTopics && allowedTopics.length === 1) {
        resolvedTopicId = allowedTopics[0].id;
        topicName = allowedTopics[0].name;
      } else if (allowedTopics && allowedTopics.length > 1) {
        const lookupText = topicName || rawSubtopic;
        const matched = lookupText ? matchTopicCandidate(lookupText, allowedTopics) : null;
        if (!matched) {
          failedRows.push({
            rowNumber,
            questionId: qId,
            reason: lookupText
              ? `Topic "${lookupText}" does not match any of your ${allowedTopics.length} selected topics`
              : `Missing topic column (required to sort into your ${allowedTopics.length} selected topics)`,
          });
          return;
        }
        resolvedTopicId = matched.id;
        topicName = matched.name;
      }
    }

    const subtopic = rawSubtopic || topicName;

    if (!subjectId) {
      failedRows.push({
        rowNumber,
        questionId: qId,
        reason: 'Invalid subject (must be Biology, Chemistry, Physics, English Language, or Mathematics)',
      });
      return;
    }
    if (!topicName) {
      failedRows.push({ rowNumber, questionId: qId, reason: 'Missing topic name' });
      return;
    }
    if (!text) {
      failedRows.push({ rowNumber, questionId: qId, reason: 'Missing question_text' });
      return;
    }
    if (!optA || !optB || !optC || !optD) {
      failedRows.push({ rowNumber, questionId: qId, reason: 'All four options (A–D) are required' });
      return;
    }
    if (!['A', 'B', 'C', 'D'].includes(correct)) {
      failedRows.push({ rowNumber, questionId: qId, reason: 'correct_answer must be A, B, C, or D' });
      return;
    }
    if (!explanation) {
      failedRows.push({ rowNumber, questionId: qId, reason: 'Missing explanation' });
      return;
    }
    if (!['past_verified', 'demo_sample', 'ai_possible'].includes(rawSource)) {
      failedRows.push({
        rowNumber,
        questionId: qId,
        reason: 'source_type must be past_verified, demo_sample, or ai_possible',
      });
      return;
    }

    const dedupeKey = `${subjectId}::${text.toLowerCase()}`;
    if (existingTexts.has(dedupeKey) || seenInFile.has(dedupeKey)) {
      duplicateCount += 1;
      failedRows.push({ rowNumber, questionId: qId, reason: 'Duplicate question detected' });
      return;
    }
    seenInFile.add(dedupeKey);

    const matchedTopic = resolvedTopicId
      ? topics.find((t) => t.id === resolvedTopicId)
      : matchTopicCandidate(
          topicName,
          topics.filter((t) => t.subjectId === subjectId)
        );
    const topicId =
      resolvedTopicId ||
      (matchedTopic
        ? matchedTopic.id
        : `${subjectId}-${topicName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`);

    const examYear = rawYear && /^\d{4}$/.test(rawYear) ? Number(rawYear) : null;
    const difficulty: DifficultyLevel = ['easy', 'medium', 'hard'].includes(rawDiff)
      ? rawDiff
      : 'medium';
    const status: QuestionStatus = ['draft', 'approved', 'rejected'].includes(rawStatus)
      ? rawStatus
      : 'draft';

    validQuestions.push({
      id: qId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80),
      subjectId,
      topicId,
      subtopic: subtopic.slice(0, 120),
      text,
      options: { A: optA, B: optB, C: optC, D: optD },
      correctAnswer: correct,
      explanation,
      examYear,
      sourceType: rawSource,
      sourceReference: sourceRef,
      difficulty,
      ...(imageUrl &&
      (/^(https?:\/\/|\/api\/|data:image\/(png|jpe?g|webp|gif);base64,)/i.test(imageUrl))
        ? { imageUrl }
        : {}),
      status,
      isFree: false,
      createdAt: Date.now(),
    });
  });

  return {
    totalDetected: rows.length,
    validQuestions,
    failedRows,
    duplicateCount,
  };
}

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D'];

export function hasLetterDependentOption(options: Record<OptionKey, string>): boolean {
  const combined = OPTION_KEYS.map((k) => String(options[k] || '').trim()).join(' | ');
  if (/\b(all|none|both|neither)\s+(of\s+)?(the\s+)?(above|below|these|those|them|options)\b/i.test(combined)) {
    return true;
  }
  if (/\b(both|neither|either)\s+[abcd]\s*(and|or|nor|&|,)\s*[abcd]\b/i.test(combined)) {
    return true;
  }
  if (/\boptions?\s+[abcd]\s*(and|or|&|,)\s*[abcd]\b/i.test(combined)) {
    return true;
  }
  if (/^\s*([abcd])\s*(and|&|or)\s*([abcd])(\s+only)?\.?\s*$/i.test(combined)) {
    return true;
  }
  for (const k of OPTION_KEYS) {
    const val = String(options[k] || '').trim();
    if (/^\s*(all|none|both|neither)\s+(above|below|of them|of these|of the above|of the below)\b/i.test(val)) {
      return true;
    }
    if (/^\s*([abcd])\s*(,|&|and|or)\s*([abcd])(\s*(,|&|and|or)\s*([abcd]))?(\s+only)?\.?\s*$/i.test(val)) {
      return true;
    }
    if (/^\s*(only|except)\s+(option\s+)?[abcd]\b/i.test(val)) {
      return true;
    }
  }
  return false;
}

function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function shuffleQuestionOptionsBalanced(questions: Question[]): {
  questions: Question[];
  shuffledCount: number;
  skippedCount: number;
  distribution: Record<OptionKey, number>;
} {
  const eligibleIndices: number[] = [];
  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    if (
      q &&
      q.options &&
      OPTION_KEYS.every((k) => String(q.options[k] || '').trim().length > 0) &&
      OPTION_KEYS.includes(q.correctAnswer) &&
      !hasLetterDependentOption(q.options)
    ) {
      eligibleIndices.push(i);
    }
  }

  // Build an evenly balanced, shuffled pool of target slots across A, B, C, D
  const targetSlots: OptionKey[] = [];
  while (targetSlots.length < eligibleIndices.length) {
    const block = fisherYatesShuffle(OPTION_KEYS);
    for (const k of block) {
      if (targetSlots.length < eligibleIndices.length) {
        targetSlots.push(k);
      }
    }
  }
  const shuffledTargets = fisherYatesShuffle(targetSlots);

  const slotByIndex = new Map<number, OptionKey>();
  eligibleIndices.forEach((qIdx, pos) => {
    slotByIndex.set(qIdx, shuffledTargets[pos]);
  });

  let shuffledCount = 0;
  let skippedCount = 0;
  const distribution: Record<OptionKey, number> = { A: 0, B: 0, C: 0, D: 0 };

  const out = questions.map((q, idx) => {
    const targetKey = slotByIndex.get(idx);
    if (!targetKey) {
      skippedCount += 1;
      if (q && OPTION_KEYS.includes(q.correctAnswer)) {
        distribution[q.correctAnswer] += 1;
      }
      return q;
    }

    const correctKey = q.correctAnswer;
    const correctText = q.options[correctKey];
    const distractors = fisherYatesShuffle(
      OPTION_KEYS.filter((k) => k !== correctKey).map((k) => q.options[k])
    );

    const nextOptions: Record<OptionKey, string> = { A: '', B: '', C: '', D: '' };
    let dIdx = 0;
    for (const k of OPTION_KEYS) {
      if (k === targetKey) {
        nextOptions[k] = correctText;
      } else {
        nextOptions[k] = distractors[dIdx];
        dIdx += 1;
      }
    }

    // Keep placeholder explanations in sync with the new answer letter
    let nextExplanation = q.explanation;
    if (
      typeof nextExplanation === 'string' &&
      /^Correct answer is\s+[ABCD]\b/i.test(nextExplanation.trim())
    ) {
      nextExplanation = nextExplanation.replace(
        /^(\s*Correct answer is\s+)[ABCD](\b)/i,
        `$1${targetKey}$2`
      );
    }

    shuffledCount += 1;
    distribution[targetKey] += 1;

    return {
      ...q,
      options: nextOptions,
      correctAnswer: targetKey,
      explanation: nextExplanation,
    };
  });

  return {
    questions: out,
    shuffledCount,
    skippedCount,
    distribution,
  };
}

