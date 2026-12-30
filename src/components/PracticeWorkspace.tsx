import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  RotateCcw,
  Shuffle,
  XCircle,
} from 'lucide-react';
import {
  AttemptRecord,
  OptionKey,
  Passage,
  PlatformSettings,
  Question,
  SubjectId,
  SubjectMeta,
  Topic,
} from '../types';
import { AI_POSSIBLE_DISCLAIMER, isJambNovelQuestion } from '../utils/topicEdgeLogic';
import { getPublicSourceReference, isPlaceholderExplanation } from '../utils/explanationUtils';
import {
  fetchShortExplanation,
  loadAllCachedExplanations,
  warmExplanationCacheFromServer,
} from '../utils/explanationCache';
import { MathText } from './MathText';
import { ScientificCalculator } from './ScientificCalculator';

interface PracticeWorkspaceProps {
  mode: 'topic' | 'cbt' | 'possible';
  subjects: SubjectMeta[];
  topics: Topic[];
  passages: Passage[];
  questions: Question[];
  initialSubjectId: SubjectId;
  initialTopicId?: string | null;
  initialSubtopic?: string | null;
  retryQuestionIds?: string[] | null;
  studentId: string;
  settings: PlatformSettings;
  onSaveAttempt: (attempt: AttemptRecord) => void;
  onExit: () => void;
  onUnlockSubject: (subjectId: SubjectId) => void;
  unlockedSubjectIds: Set<SubjectId>;
  isAdmin: boolean;
}

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D'];

export function PracticeWorkspace({
  mode,
  subjects,
  topics,
  passages,
  questions,
  initialSubjectId,
  initialTopicId = null,
  initialSubtopic = null,
  retryQuestionIds = null,
  studentId,
  settings,
  onSaveAttempt,
  onExit,
  onUnlockSubject,
  unlockedSubjectIds,
  isAdmin,
}: PracticeWorkspaceProps) {
  const [subjectId, setSubjectId] = useState<SubjectId>(initialSubjectId);
  const [topicId, setTopicId] = useState<string>(initialTopicId || 'all');
  const [subtopicFilter, setSubtopicFilter] = useState<string>(initialSubtopic || 'all');
  const [questionCount, setQuestionCount] = useState<number>(0); // 0 = All Available
  const [shuffleOn, setShuffleOn] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('topicedge_cbt_shuffle');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [shuffleNotice, setShuffleNotice] = useState(false);
  const [strictCbt, setStrictCbt] = useState(false);
  const [cbtMinutes, setCbtMinutes] = useState(15);

  const [started, setStarted] = useState(Boolean(initialTopicId || retryQuestionIds?.length));
  const [sessionQs, setSessionQs] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, OptionKey>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timeLeftSec, setTimeLeftSec] = useState(cbtMinutes * 60);
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>(() =>
    loadAllCachedExplanations()
  );
  const [explainingId, setExplainingId] = useState<string | null>(null);
  const [explainErrors, setExplainErrors] = useState<Record<string, string>>({});

  const currentSubject = subjects.find((s) => s.id === subjectId) || subjects[0];
  const isUnlocked = isAdmin || unlockedSubjectIds.has(subjectId);
  const subjectTopics = topics
    .filter((t) => t.subjectId === subjectId)
    .sort((a, b) => a.order - b.order);

  const availablePool = useMemo(() => {
    if (retryQuestionIds && retryQuestionIds.length > 0) {
      const idSet = new Set(retryQuestionIds);
      return questions.filter((q) => idSet.has(q.id));
    }
    return questions.filter((q) => {
      if (q.subjectId !== subjectId || q.status !== 'approved') return false;
      if (mode === 'possible' && (q.sourceType !== 'ai_possible' || isJambNovelQuestion(q))) {
        return false;
      }
      if (!isUnlocked && !q.isFree) return false;
      if (topicId !== 'all' && q.topicId !== topicId) return false;
      if (subtopicFilter !== 'all' && q.subtopic.toLowerCase() !== subtopicFilter.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [questions, subjectId, mode, isUnlocked, topicId, subtopicFilter, retryQuestionIds]);

  const toggleShufflePreference = (next: boolean) => {
    setShuffleOn(next);
    try {
      window.localStorage.setItem('topicedge_cbt_shuffle', String(next));
    } catch {
      // ignore storage errors
    }
  };

  const shuffleArray = <T,>(items: T[]): T[] => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const buildSession = (pool: Question[], forceShuffle?: boolean) => {
    const shouldShuffle = forceShuffle ?? shuffleOn;
    const arr = shouldShuffle ? shuffleArray(pool) : [...pool];
    return questionCount > 0 ? arr.slice(0, questionCount) : arr;
  };

  const handleShuffleActiveSession = () => {
    if (sessionQs.length <= 1) return;
    // Keep every saved answer intact (answers are keyed by question.id).
    const remixed = shuffleArray(sessionQs);
    // Guarantee the visible order actually changes when possible
    if (remixed.length > 1 && remixed[0].id === sessionQs[0].id) {
      [remixed[0], remixed[1]] = [remixed[1], remixed[0]];
    }
    setSessionQs(remixed);
    setCurrentIndex(0);
    setShuffleNotice(true);
    window.setTimeout(() => setShuffleNotice(false), 2000);
  };

  // Auto-start when navigated directly into a topic or retry queue
  useEffect(() => {
    if (started && sessionQs.length === 0 && availablePool.length > 0) {
      setSessionQs(buildSession(availablePool));
      setTimeLeftSec(cbtMinutes * 60);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, availablePool.length]);

  // Timer
  useEffect(() => {
    if (!started || submitted || sessionQs.length === 0) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      if (mode === 'cbt') {
        setTimeLeftSec((prev) => {
          if (prev <= 1) {
            window.clearInterval(id);
            handleFinalize(true);
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, submitted, sessionQs.length, mode]);

  const handleStart = (forceShuffle?: boolean) => {
    const list = buildSession(availablePool, forceShuffle);
    setSessionQs(list);
    setCurrentIndex(0);
    setAnswers({});
    setFlagged({});
    setRevealed({});
    setSubmitted(false);
    setElapsedSec(0);
    setTimeLeftSec(cbtMinutes * 60);
    setStarted(true);
  };

  const handleFinalize = (auto = false) => {
    if (submitted) return;
    setShowConfirmSubmit(false);
    setSubmitted(true);
    if (auto) {
      setTimeLeftSec(0);
    }
    let correct = 0;
    let incorrect = 0;
    let unanswered = 0;
    const wrongQuestionIds: string[] = [];

    sessionQs.forEach((q) => {
      const picked = answers[q.id];
      if (!picked) {
        unanswered += 1;
        wrongQuestionIds.push(q.id);
      } else if (picked === q.correctAnswer) {
        correct += 1;
      } else {
        incorrect += 1;
        wrongQuestionIds.push(q.id);
      }
    });

    const total = sessionQs.length || 1;
    const percentage = Math.round((correct / total) * 100);
    onSaveAttempt({
      id: `att-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      studentId,
      subjectId,
      topicId: mode === 'cbt' ? 'cbt-mixed' : mode === 'possible' ? 'possible' : topicId,
      mode,
      total: sessionQs.length,
      correct,
      incorrect,
      unanswered,
      percentage,
      timeUsedSec: elapsedSec,
      answers,
      wrongQuestionIds,
      createdAt: Date.now(),
    });
  };

  const calculatorAllowed = !(mode === 'cbt' && strictCbt && !settings.allowCalculatorInStrictCbt);
  const currentQ = sessionQs[currentIndex];
  const currentPassage = currentQ?.passageId
    ? passages.find((p) => p.id === currentQ.passageId)
    : undefined;
  const activeTopicObj = subjectTopics.find((t) => t.id === topicId);
  const isExplanationVisible = Boolean(
    currentQ && (submitted || (mode !== 'cbt' && revealed[currentQ.id]))
  );

  useEffect(() => {
    if (sessionQs.length === 0) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const idsToWarm = sessionQs
      .filter((q) => isPlaceholderExplanation(q.explanation) && !aiExplanations[q.id])
      .map((q) => q.id);
    if (idsToWarm.length === 0) return;
    let active = true;
    void warmExplanationCacheFromServer(idsToWarm).then((found) => {
      if (active && Object.keys(found).length > 0) {
        setAiExplanations((prev) => ({ ...prev, ...found }));
      }
    });
    return () => {
      active = false;
    };
  }, [sessionQs]);

  const requestShortExplanation = async (q: Question) => {
    if (aiExplanations[q.id]) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setExplainErrors((prev) => ({
        ...prev,
        [q.id]: 'You are offline. Saved explanations display normally; new ones load when data returns.',
      }));
      return;
    }
    setExplainingId(q.id);
    setExplainErrors((prev) => {
      const next = { ...prev };
      delete next[q.id];
      return next;
    });
    try {
      const explanation = await fetchShortExplanation(q);
      setAiExplanations((prev) => ({ ...prev, [q.id]: explanation }));
    } catch (err) {
      setExplainErrors((prev) => ({
        ...prev,
        [q.id]:
          err instanceof Error
            ? err.message
            : 'Network issue loading the short reason. Tap Try Again.',
      }));
    } finally {
      setExplainingId((prev) => (prev === q.id ? null : prev));
    }
  };

  useEffect(() => {
    if (!isExplanationVisible || !currentQ) return;
    if (!isPlaceholderExplanation(currentQ.explanation)) return;
    if (aiExplanations[currentQ.id] || explainErrors[currentQ.id]) return;
    if (explainingId === currentQ.id) return;
    void requestShortExplanation(currentQ);
  }, [isExplanationVisible, currentQ, aiExplanations, explainErrors, explainingId]);

  useEffect(() => {
    if (!isExplanationVisible || sessionQs.length === 0) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const nextCandidates = sessionQs
      .slice(currentIndex + 1, currentIndex + 3)
      .filter((q) => isPlaceholderExplanation(q.explanation) && !aiExplanations[q.id]);
    if (nextCandidates.length === 0) return;
    let active = true;
    for (const q of nextCandidates) {
      void fetchShortExplanation(q)
        .then((explanation) => {
          if (active) {
            setAiExplanations((prev) => (prev[q.id] ? prev : { ...prev, [q.id]: explanation }));
          }
        })
        .catch(() => {
          // Silent prefetch failure; user can still tap Retry if needed
        });
    }
    return () => {
      active = false;
    };
  }, [isExplanationVisible, currentIndex, sessionQs]);

  const fmtTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Setup Screen
  if (!started) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#475569] hover:text-[#0B1F3A]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <div className="mt-4 rounded-2xl border border-[#CBD5E1] bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
                {topicId === 'eng-novel'
                  ? mode === 'cbt'
                    ? 'JAMB Novel CBT Exam'
                    : 'JAMB Novel Practice'
                  : mode === 'cbt'
                  ? 'JAMB CBT Exam Simulation'
                  : mode === 'possible'
                  ? 'Possible JAMB Practice'
                  : 'Topic-Based Practice'}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1F3A] sm:text-3xl">
                Configure Your Session
              </h1>
            </div>
            {!isUnlocked && (
              <button
                type="button"
                onClick={() => onUnlockSubject(subjectId)}
                className="rounded-lg border border-[#D4A017] bg-[#FEF9C3] px-3.5 py-2 text-xs font-bold text-[#854D0E] hover:bg-[#FEF08A]"
              >
                Unlock All {currentSubject.shortName} Topics
              </button>
            )}
          </div>

          {mode === 'possible' && (
            <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-medium text-amber-950">
              {AI_POSSIBLE_DISCLAIMER}
            </div>
          )}

          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                Subject
              </label>
              <select
                value={subjectId}
                onChange={(e) => {
                  setSubjectId(e.target.value as SubjectId);
                  setTopicId('all');
                  setSubtopicFilter('all');
                }}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm font-medium text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {mode !== 'possible' && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Topic
                </label>
                <select
                  value={topicId}
                  onChange={(e) => {
                    setTopicId(e.target.value);
                    setSubtopicFilter('all');
                  }}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm font-medium text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
                >
                  <option value="all">All Accessible Topics ({isUnlocked ? 'Full' : '2 Free Starter'})</option>
                  {subjectTopics.map((t) => (
                    <option key={t.id} value={t.id} disabled={!isUnlocked && !t.isFree}>
                      {t.name} {!isUnlocked && !t.isFree ? '(Locked)' : t.isFree ? '(Free)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeTopicObj && (() => {
              const dynamicSubs =
                activeTopicObj.id === 'eng-novel'
                  ? Array.from(
                      new Set([
                        ...questions
                          .filter(
                            (q) =>
                              q.subjectId === subjectId &&
                              q.topicId === 'eng-novel' &&
                              q.status === 'approved' &&
                              q.subtopic?.trim()
                          )
                          .map((q) => q.subtopic.trim()),
                        ...activeTopicObj.subtopics,
                      ])
                    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
                  : activeTopicObj.subtopics;
              return (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                    {activeTopicObj.id === 'eng-novel' ? 'Novel Chapter (Optional)' : 'Subtopic (Optional)'}
                  </label>
                  <select
                    value={subtopicFilter}
                    onChange={(e) => setSubtopicFilter(e.target.value)}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm font-medium text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
                  >
                    <option value="all">
                      {activeTopicObj.id === 'eng-novel' ? 'All Novel Chapters' : 'All Subtopics'}
                    </option>
                    {dynamicSubs.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })()}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                Number of Questions
              </label>
              <select
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm font-medium text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
              >
                <option value={0}>All Available ({availablePool.length})</option>
                {[10, 20, 30, 40, 50, 60].map((n) => (
                  <option key={n} value={n}>
                    {n} Questions
                  </option>
                ))}
              </select>
            </div>

            {mode === 'cbt' && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Exam Timer (Minutes)
                </label>
                <select
                  value={cbtMinutes}
                  onChange={(e) => setCbtMinutes(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm font-medium text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
                >
                  {[5, 10, 15, 20, 30, 45, 60].map((m) => (
                    <option key={m} value={m}>
                      {m} Minutes
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label
              className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition ${
                shuffleOn
                  ? 'border-[#0B1F3A] bg-[#EEF2F7]'
                  : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8]'
              }`}
            >
              <input
                type="checkbox"
                checked={shuffleOn}
                onChange={(e) => toggleShufflePreference(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#0B1F3A]"
              />
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0B1F3A]">
                  <Shuffle className="h-4 w-4 text-[#D4A017]" />
                  Shuffle Questions
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                      shuffleOn
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {shuffleOn ? 'On' : 'Off'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#475569]">
                  Randomly mixes your question order so every practice feels fresh.
                </p>
              </div>
            </label>
            {mode === 'cbt' && (
              <label
                className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition ${
                  strictCbt
                    ? 'border-[#0B1F3A] bg-[#EEF2F7]'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={strictCbt}
                  onChange={(e) => setStrictCbt(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#0B1F3A]"
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#0B1F3A]">
                    Strict JAMB CBT Mode
                  </div>
                  <p className="mt-0.5 text-xs text-[#475569]">
                    Calculator disabled by default for real exam conditions.
                  </p>
                </div>
              </label>
            )}
          </div>

          <div className="mt-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-[#E2E8F0] pt-5">
            <div className="text-sm text-[#475569]">
              Available matching questions:{' '}
              <strong className="font-mono text-[#0B1F3A] tabular-nums">
                {availablePool.length}
              </strong>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  toggleShufflePreference(true);
                  handleStart(true);
                }}
                disabled={availablePool.length <= 1}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D4A017] bg-[#FFFBEB] px-4 py-3 text-sm font-bold text-[#0B1F3A] transition hover:bg-[#FEF3C7] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Shuffle className="h-4 w-4 text-[#B45309]" />
                Shuffle &amp; Start
              </button>
              <button
                type="button"
                onClick={() => handleStart()}
                disabled={availablePool.length === 0}
                className="rounded-lg bg-[#0B1F3A] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#132E54] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {mode === 'cbt' ? 'Begin CBT Exam' : 'Start Practice'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Empty guard
  if (!currentQ) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-8">
          <AlertCircle className="mx-auto h-8 w-8 text-[#D4A017]" />
          <h2 className="mt-3 font-display text-xl font-bold text-[#0B1F3A]">
            No Questions Available for This Filter
          </h2>
          <p className="mt-2 text-sm text-[#475569]">
            Unlock this subject or choose one of the two free starter topics to practise right now.
          </p>
          <button
            type="button"
            onClick={onExit}
            className="mt-5 rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Back to Subject
          </button>
        </div>
      </div>
    );
  }

  const pickedAnswer = answers[currentQ.id];
  const showExplanation = submitted || (mode !== 'cbt' && revealed[currentQ.id]);
  const answeredCount = Object.keys(answers).length;
  const correctTotal = sessionQs.filter((q) => answers[q.id] === q.correctAnswer).length;
  const wrongIds = sessionQs.filter((q) => answers[q.id] !== q.correctAnswer).map((q) => q.id);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Top Session Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#CBD5E1] bg-white px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#475569] hover:bg-[#F6F8FB] hover:text-[#0B1F3A]"
            aria-label="Exit session"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold text-[#0B1F3A] truncate">
                {currentSubject.name}
              </span>
              <span className="rounded bg-[#EEF2F7] px-2 py-0.5 text-[11px] font-semibold text-[#334155]">
                {topicId === 'eng-novel' || (currentQ && isJambNovelQuestion(currentQ))
                  ? mode === 'cbt'
                    ? 'JAMB Novel CBT'
                    : 'JAMB Novel'
                  : mode === 'cbt'
                  ? strictCbt
                    ? 'Strict CBT'
                    : 'CBT Mode'
                  : mode === 'possible'
                  ? 'Possible Qs'
                  : 'Topic Practice'}
              </span>
            </div>
            <div className="text-xs text-[#64748B] font-mono tabular-nums">
              Q {currentIndex + 1} / {sessionQs.length} · Answered {answeredCount}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-xs font-bold tabular-nums ${
              mode === 'cbt' && timeLeftSec < 120
                ? 'bg-red-50 text-red-700 border border-red-200'
                : 'bg-[#F6F8FB] text-[#0B1F3A] border border-[#E2E8F0]'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {mode === 'cbt' ? fmtTime(timeLeftSec) : fmtTime(elapsedSec)}
          </div>

          {sessionQs.length > 1 && (
            <button
              type="button"
              onClick={handleShuffleActiveSession}
              title="Mix / shuffle the question order (keeps your saved answers)"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                shuffleNotice
                  ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                  : 'border-[#CBD5E1] bg-white text-[#0B1F3A] hover:border-[#D4A017] hover:bg-[#FFFBEB]'
              }`}
            >
              <Shuffle className="h-3.5 w-3.5 text-[#B45309]" />
              <span className="hidden sm:inline">{shuffleNotice ? 'Shuffled!' : 'Shuffle'}</span>
            </button>
          )}

          {calculatorAllowed ? (
            <button
              type="button"
              onClick={() => setCalcOpen((v) => !v)}
              data-testid="toggle-calculator"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                calcOpen
                  ? 'border-[#0B1F3A] bg-[#0B1F3A] text-[#FDE047]'
                  : 'border-[#CBD5E1] bg-white text-[#0B1F3A] hover:bg-[#F6F8FB]'
              }`}
            >
              <Calculator className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{calcOpen ? 'Hide Calc' : 'Calculator'}</span>
            </button>
          ) : (
            <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-500">
              Calc Disabled (Strict CBT)
            </span>
          )}

          {!submitted && (
            <button
              type="button"
              onClick={() => setShowConfirmSubmit(true)}
              className="rounded-lg bg-[#D4A017] px-3.5 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#EAB308]"
            >
              Submit
            </button>
          )}
        </div>
      </div>

      {mode === 'possible' && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-950">
          {AI_POSSIBLE_DISCLAIMER}
        </div>
      )}

      {/* Results Banner */}
      {submitted && (
        <div className="mt-4 rounded-2xl border border-[#0B1F3A] bg-[#0B1F3A] p-6 text-white">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#FDE047]">
                Session Completed
              </p>
              <h2 className="mt-1 font-display text-3xl font-extrabold tabular-nums">
                {correctTotal} / {sessionQs.length} ({Math.round((correctTotal / sessionQs.length) * 100)}%)
              </h2>
              <p className="mt-1 text-xs text-[#CBD5E1]">
                Time used: {fmtTime(elapsedSec)} · Review every explanation below.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {wrongIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const retrySet = [...sessionQs.filter((q) => wrongIds.includes(q.id))];
                    if (shuffleOn) {
                      for (let i = retrySet.length - 1; i > 0; i -= 1) {
                        const j = Math.floor(Math.random() * (i + 1));
                        [retrySet[i], retrySet[j]] = [retrySet[j], retrySet[i]];
                      }
                    }
                    setSessionQs(retrySet);
                    setCurrentIndex(0);
                    setAnswers({});
                    setRevealed({});
                    setSubmitted(false);
                    setElapsedSec(0);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A017] px-4 py-2.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#EAB308]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Retry Wrong Questions ({wrongIds.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => handleStart(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#FDE047]/60 bg-[#FDE047]/15 px-4 py-2.5 text-xs font-bold text-[#FDE047] hover:bg-[#FDE047]/25"
              >
                <Shuffle className="h-3.5 w-3.5" />
                Shuffle &amp; Retake
              </button>
              <button
                type="button"
                onClick={() => handleStart()}
                className="rounded-lg border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20"
              >
                Restart Session
              </button>
              <button
                type="button"
                onClick={onExit}
                className="rounded-lg bg-white px-4 py-2.5 text-xs font-bold text-[#0B1F3A]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Split Workspace: Side-by-side on desktop so calculator NEVER covers question/options */}
      <div className="mt-5 grid gap-5 lg:grid-cols-12 items-start">
        <div className={calcOpen && calculatorAllowed ? 'lg:col-span-8 space-y-4' : 'lg:col-span-9 space-y-4'}>
          {/* Linked English Comprehension Passage */}
          {currentPassage && (
            <div className="rounded-2xl border border-[#CBD5E1] bg-[#F8FAFC] p-5">
              <div className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
                Shared Reading Passage
              </div>
              <h3 className="mt-1 font-display text-lg font-bold text-[#0B1F3A]">
                {currentPassage.title}
              </h3>
              <div className="mt-2.5 space-y-3 text-sm leading-relaxed text-[#334155] whitespace-pre-line">
                {currentPassage.body}
              </div>
            </div>
          )}

          {/* Question Card */}
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded bg-[#0B1F3A] px-2.5 py-0.5 font-mono font-bold text-[#FDE047]">
                  Question {currentIndex + 1} of {sessionQs.length}
                </span>
                {currentQ.examYear && (
                  <span className="rounded border border-amber-300 bg-amber-100 px-2.5 py-0.5 font-mono font-bold text-amber-950">
                    Year: {currentQ.examYear}
                  </span>
                )}
                {getPublicSourceReference(currentQ.sourceReference) && (
                  <span className="rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 font-mono font-semibold text-[#334155]">
                    {getPublicSourceReference(currentQ.sourceReference)}
                  </span>
                )}
                <span className="rounded bg-[#EEF2F7] px-2 py-0.5 font-semibold text-[#334155]">
                  {currentQ.subtopic}
                </span>
                <span
                  className={`rounded px-2 py-0.5 font-semibold border ${
                    isJambNovelQuestion(currentQ)
                      ? 'bg-[#0B1F3A] border-[#0B1F3A] text-[#FDE047]'
                      : currentQ.sourceType === 'past_verified'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : currentQ.sourceType === 'ai_possible'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-sky-50 border-sky-200 text-sky-800'
                  }`}
                >
                  {isJambNovelQuestion(currentQ)
                    ? 'JAMB Novel'
                    : currentQ.sourceType === 'past_verified'
                    ? 'Verified Past Question'
                    : currentQ.sourceType === 'ai_possible'
                    ? 'AI Predicted Practice'
                    : 'Sample Demo Question'}
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  setFlagged((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))
                }
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold ${
                  flagged[currentQ.id]
                    ? 'bg-amber-100 text-amber-900'
                    : 'text-[#64748B] hover:bg-[#F6F8FB]'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
                {flagged[currentQ.id] ? 'Flagged' : 'Flag'}
              </button>
            </div>

            <div className="mt-5 text-base sm:text-lg font-medium leading-relaxed text-[#0B1F3A]">
              <MathText text={currentQ.text} />
            </div>

            {currentQ.imageUrl && (
              <div className="mt-4 rounded-xl border border-[#CBD5E1] bg-white p-2 inline-block max-w-full">
                <img
                  src={currentQ.imageUrl}
                  alt="Question diagram"
                  loading="lazy"
                  decoding="async"
                  className="max-h-72 w-auto max-w-full rounded-lg object-contain bg-white"
                />
              </div>
            )}

            {/* Options */}
            <div className="mt-6 space-y-2.5">
              {OPTION_KEYS.map((key) => {
                const isSelected = pickedAnswer === key;
                const isCorrect = key === currentQ.correctAnswer;

                let stateClass =
                  'border-[#CBD5E1] bg-white text-[#0B1F3A] hover:border-[#0B1F3A] hover:bg-[#F8FAFC]';
                if (showExplanation) {
                  if (isCorrect) {
                    stateClass = 'border-emerald-500 bg-emerald-50 text-emerald-950';
                  } else if (isSelected && !isCorrect) {
                    stateClass = 'border-red-400 bg-red-50 text-red-950';
                  }
                } else if (isSelected) {
                  stateClass = 'border-[#0B1F3A] bg-[#EEF2F7] text-[#0B1F3A] ring-1 ring-[#0B1F3A]';
                }

                return (
                  <button
                    key={key}
                    type="button"
                    disabled={submitted}
                    onClick={() => {
                      setAnswers((prev) => ({ ...prev, [currentQ.id]: key }));
                    }}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${stateClass}`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold ${
                        showExplanation && isCorrect
                          ? 'bg-emerald-600 text-white'
                          : showExplanation && isSelected && !isCorrect
                          ? 'bg-red-600 text-white'
                          : isSelected
                          ? 'bg-[#0B1F3A] text-[#FDE047]'
                          : 'bg-[#F1F5F9] text-[#0B1F3A]'
                      }`}
                    >
                      {key}
                    </span>
                    <span className="mt-0.5 flex-1 text-sm sm:text-[15px] leading-snug">
                      <MathText text={currentQ.options[key]} />
                    </span>
                    {showExplanation && isCorrect && (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
                    )}
                    {showExplanation && isSelected && !isCorrect && (
                      <XCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Instant Check in Practice Mode */}
            {mode !== 'cbt' && !submitted && (
              <div className="mt-5 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() =>
                    setRevealed((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))
                  }
                  className="text-xs font-bold text-[#1D4ED8] hover:underline"
                >
                  {revealed[currentQ.id] ? 'Hide Answer & Explanation' : 'Check Answer & Explanation'}
                </button>
                {getPublicSourceReference(currentQ.sourceReference) && (
                  <span className="text-[11px] text-[#64748B]">
                    {getPublicSourceReference(currentQ.sourceReference)}
                  </span>
                )}
              </div>
            )}

            {/* Explanation Box */}
            {showExplanation && (
              <div className="mt-5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 text-sm leading-relaxed text-[#1E293B]">
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#0B1F3A] mb-1">
                  <span>
                    Question {currentIndex + 1} · Correct Answer: {currentQ.correctAnswer}
                  </span>
                  {(currentQ.examYear || getPublicSourceReference(currentQ.sourceReference)) && (
                    <span className="font-mono text-xs font-semibold text-[#475569]">
                      {[
                        currentQ.examYear ? `Year: ${currentQ.examYear}` : '',
                        getPublicSourceReference(currentQ.sourceReference) || '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  )}
                </div>
                {(() => {
                  const hasRealExp = !isPlaceholderExplanation(currentQ.explanation);
                  const textToShow = hasRealExp
                    ? currentQ.explanation
                    : aiExplanations[currentQ.id];
                  if (textToShow) {
                    return <MathText text={textToShow} />;
                  }
                  if (explainingId === currentQ.id) {
                    return (
                      <div className="text-xs font-medium text-[#475569] animate-pulse">
                        Writing short reason &amp; working…
                      </div>
                    );
                  }
                  if (explainErrors[currentQ.id]) {
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-red-700">
                        <span>{explainErrors[currentQ.id]}</span>
                        <button
                          type="button"
                          onClick={() => void requestShortExplanation(currentQ)}
                          className="rounded border border-red-300 bg-white px-2.5 py-1 font-bold text-red-700 hover:bg-red-50"
                        >
                          Try Again
                        </button>
                      </div>
                    );
                  }
                  return (
                    <button
                      type="button"
                      onClick={() => void requestShortExplanation(currentQ)}
                      className="text-xs font-bold text-[#1D4ED8] hover:underline"
                    >
                      Show short reason &amp; working
                    </button>
                  );
                })()}
              </div>
            )}

            {/* Prev / Next */}
            <div className="mt-6 flex items-center justify-between border-t border-[#E2E8F0] pt-4">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-semibold text-[#0B1F3A] hover:bg-[#F6F8FB] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>

              {currentIndex < sessionQs.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIndex((i) => Math.min(sessionQs.length - 1, i + 1))}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#132E54]"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : !submitted ? (
                <button
                  type="button"
                  onClick={() => setShowConfirmSubmit(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A017] px-5 py-2 text-sm font-bold text-[#0B1F3A] hover:bg-[#EAB308]"
                >
                  Finish & Mark
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onExit}
                  className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-semibold text-white"
                >
                  Exit Review
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Side Panel: Desktop Side-by-Side Calculator + Question Navigator */}
        <div className={calcOpen && calculatorAllowed ? 'lg:col-span-4 space-y-4' : 'lg:col-span-3 space-y-4'}>
          {calcOpen && calculatorAllowed && (
            <div className="hidden lg:block sticky top-20">
              <ScientificCalculator onClose={() => setCalcOpen(false)} />
            </div>
          )}

          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-[#64748B] mb-3">
              Question Palette
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {sessionQs.map((q, idx) => {
                const picked = answers[q.id];
                const isCurrent = idx === currentIndex;
                let cls = 'bg-[#F1F5F9] text-[#334155] border-[#E2E8F0]';
                if (submitted) {
                  cls =
                    picked === q.correctAnswer
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-red-500 text-white border-red-500';
                } else if (flagged[q.id]) {
                  cls = 'bg-amber-200 text-amber-950 border-amber-400';
                } else if (picked) {
                  cls = 'bg-[#0B1F3A] text-[#FDE047] border-[#0B1F3A]';
                }
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-8 rounded-md border font-mono text-xs font-bold transition ${cls} ${
                      isCurrent ? 'ring-2 ring-[#D4A017] ring-offset-1' : ''
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-[#64748B]">
              <span>Answered: {answeredCount}</span>
              <span>Left: {sessionQs.length - answeredCount}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Collapsible Calculator Drawer (preserves selected answers!) */}
      {calcOpen && calculatorAllowed && (
        <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden border-t border-[#CBD5E1] bg-white p-3 shadow-2xl max-h-[75vh] overflow-y-auto">
          <ScientificCalculator onClose={() => setCalcOpen(false)} />
        </div>
      )}

      {/* Confirmation Dialog */}
      {showConfirmSubmit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
              Submit Session?
            </h3>
            <p className="mt-2 text-sm text-[#475569]">
              You have answered <strong>{answeredCount}</strong> of{' '}
              <strong>{sessionQs.length}</strong> questions.
              {answeredCount < sessionQs.length &&
                ' Unanswered questions will be marked incorrect.'}
            </p>
            <div className="mt-5 flex gap-2.5 justify-end">
              <button
                type="button"
                onClick={() => setShowConfirmSubmit(false)}
                className="rounded-lg border border-[#CBD5E1] px-4 py-2 text-sm font-semibold text-[#0B1F3A]"
              >
                Keep Working
              </button>
              <button
                type="button"
                onClick={() => handleFinalize(false)}
                className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-bold text-[#FDE047]"
              >
                Confirm Submit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
