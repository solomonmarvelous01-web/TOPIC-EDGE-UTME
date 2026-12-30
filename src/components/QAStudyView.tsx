import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
  Search,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import {
  Entitlement,
  OptionKey,
  Passage,
  Question,
  SubjectId,
  SubjectMeta,
  Topic,
} from '../types';
import { getPublicSourceReference, isPlaceholderExplanation } from '../utils/explanationUtils';
import {
  fetchShortExplanation,
  loadAllCachedExplanations,
  warmExplanationCacheFromServer,
} from '../utils/explanationCache';
import { formatNaira, isEntitlementActive, isJambNovelQuestion } from '../utils/topicEdgeLogic';
import { useOnlineStatus } from '../hooks/usePWA';
import { MathText } from './MathText';

interface QAStudyViewProps {
  subjects: SubjectMeta[];
  topics: Topic[];
  passages: Passage[];
  questions: Question[];
  entitlements: Entitlement[];
  isAdmin: boolean;
  initialSubjectId: SubjectId;
  initialTopicId?: string | null;
  onUnlockSubject: (subjectId: SubjectId) => void;
  onOpenLearning: (subjectId: SubjectId) => void;
  onOpenCbtPractice: (subjectId: SubjectId, topicId?: string | null) => void;
  onRefreshQuestions?: () => void;
  refreshingQuestions?: boolean;
  onBack: () => void;
}

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D'];
const PAGE_STEP = 25;

type SourceFilter = 'all' | 'jamb_novel' | 'past_verified' | 'demo_sample' | 'ai_possible';

export function QAStudyView({
  subjects,
  topics,
  passages,
  questions,
  entitlements,
  isAdmin,
  initialSubjectId,
  initialTopicId = null,
  onUnlockSubject,
  onOpenLearning,
  onOpenCbtPractice,
  onRefreshQuestions,
  refreshingQuestions = false,
  onBack,
}: QAStudyViewProps) {
  const [subjectId, setSubjectId] = useState<SubjectId>(initialSubjectId);
  const [topicId, setTopicId] = useState<string>(initialTopicId || 'all');
  const [subtopicFilter, setSubtopicFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAnswersDefault, setShowAnswersDefault] = useState(true);
  const [shuffleSeed, setShuffleSeed] = useState<number>(0);
  const [toggledIds, setToggledIds] = useState<Record<string, boolean>>({});
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>(() =>
    loadAllCachedExplanations()
  );
  const [explainingIds, setExplainingIds] = useState<Record<string, boolean>>({});
  const [explainErrors, setExplainErrors] = useState<Record<string, string>>({});
  const isOnline = useOnlineStatus();

  const now = Date.now();
  const currentSubject = subjects.find((s) => s.id === subjectId) || subjects[0];
  const ent =
    entitlements.find((e) => e.subjectId === subjectId && isEntitlementActive(e, now)) ||
    entitlements.find((e) => e.subjectId === subjectId);
  const isUnlocked = isAdmin || isEntitlementActive(ent, now);

  const subjectTopics = useMemo(
    () => topics.filter((t) => t.subjectId === subjectId).sort((a, b) => a.order - b.order),
    [topics, subjectId]
  );

  const topicNameById = useMemo(() => {
    const map = new Map<string, string>();
    topics.forEach((t) => map.set(t.id, t.name));
    return map;
  }, [topics]);

  const passageById = useMemo(() => {
    const map = new Map<string, Passage>();
    passages.forEach((p) => map.set(p.id, p));
    return map;
  }, [passages]);

  const allApprovedForSubject = useMemo(
    () => questions.filter((q) => q.subjectId === subjectId && q.status === 'approved'),
    [questions, subjectId]
  );

  // Unpaid students ONLY see up to 10 sample demo questions (NEVER real past_verified questions)
  const accessiblePool = useMemo(() => {
    if (isUnlocked) return allApprovedForSubject;
    const demoOnly = allApprovedForSubject.filter((q) => q.sourceType === 'demo_sample');
    if (demoOnly.length > 0) return demoOnly.slice(0, 10);
    return allApprovedForSubject
      .filter((q) => q.isFree && q.sourceType !== 'past_verified' && q.sourceType !== 'ai_possible')
      .slice(0, 10);
  }, [allApprovedForSubject, isUnlocked]);

  const lockedHiddenCount = Math.max(0, allApprovedForSubject.length - accessiblePool.length);

  const novelSubtopics = useMemo(() => {
    if (subjectId !== 'english' || topicId !== 'eng-novel') return [];
    const counts = new Map<string, number>();
    for (const q of accessiblePool) {
      if (q.topicId !== 'eng-novel') continue;
      const key = (q.subtopic || 'General').trim();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  }, [accessiblePool, subjectId, topicId]);

  const filteredQuestions = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    const list = accessiblePool.filter((q) => {
      if (topicId !== 'all' && q.topicId !== topicId) return false;
      if (topicId === 'eng-novel' && subtopicFilter !== 'all' && (q.subtopic || 'General').trim() !== subtopicFilter) {
        return false;
      }
      if (sourceFilter === 'jamb_novel' && !isJambNovelQuestion(q)) return false;
      if (sourceFilter === 'ai_possible' && (q.sourceType !== 'ai_possible' || isJambNovelQuestion(q))) return false;
      if (
        sourceFilter !== 'all' &&
        sourceFilter !== 'jamb_novel' &&
        sourceFilter !== 'ai_possible' &&
        q.sourceType !== sourceFilter
      ) {
        return false;
      }
      if (qLower) {
        const hay = `${q.text} ${q.options.A} ${q.options.B} ${q.options.C} ${q.options.D} ${
          q.explanation
        } ${q.subtopic} ${q.examYear || ''} ${q.sourceReference || ''}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
    if (shuffleSeed === 0 || list.length <= 1) return list;
    // Fisher-Yates shuffle seeded by shuffleSeed so re-renders stay stable until clicked again
    const copy = [...list];
    let seed = shuffleSeed >>> 0;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(nextRand() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }, [accessiblePool, topicId, subtopicFilter, sourceFilter, searchQuery, shuffleSeed]);

  const visibleQuestions = filteredQuestions.slice(0, visibleCount);

  const countForTopic = (tid: string) =>
    accessiblePool.filter((q) => q.topicId === tid).length;

  const isAnswerShown = (qid: string) => {
    const flipped = Boolean(toggledIds[qid]);
    return showAnswersDefault ? !flipped : flipped;
  };

  const toggleSingleAnswer = (qid: string) => {
    setToggledIds((prev) => ({ ...prev, [qid]: !prev[qid] }));
  };

  const handleSubjectChange = (sid: SubjectId) => {
    setSubjectId(sid);
    setTopicId('all');
    setSubtopicFilter('all');
    setSourceFilter('all');
    setSearchQuery('');
    setVisibleCount(PAGE_STEP);
    setToggledIds({});
  };

  const handleSelectJambNovel = () => {
    setSubjectId('english');
    setTopicId('eng-novel');
    setSubtopicFilter('all');
    setSourceFilter('all');
    setSearchQuery('');
    setVisibleCount(PAGE_STEP);
    setToggledIds({});
  };

  const handleToggleGlobalAnswers = () => {
    setShowAnswersDefault((v) => !v);
    setToggledIds({});
  };

  const warmedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isOnline || visibleQuestions.length === 0) return;
    const idsToWarm = visibleQuestions
      .filter(
        (q) =>
          isPlaceholderExplanation(q.explanation) &&
          !aiExplanations[q.id] &&
          !warmedIdsRef.current.has(q.id)
      )
      .map((q) => q.id);
    if (idsToWarm.length === 0) return;
    idsToWarm.forEach((id) => warmedIdsRef.current.add(id));
    let active = true;
    void warmExplanationCacheFromServer(idsToWarm).then((found) => {
      if (active && Object.keys(found).length > 0) {
        setAiExplanations((prev) => ({ ...prev, ...found }));
      }
    });
    return () => {
      active = false;
    };
  }, [isOnline, visibleQuestions]);

  const handleFetchReason = async (q: Question) => {
    if (aiExplanations[q.id]) return;
    if (!isOnline) {
      setExplainErrors((prev) => ({
        ...prev,
        [q.id]: 'Turn on mobile data briefly to load a short explanation for this question.',
      }));
      return;
    }
    setExplainingIds((prev) => ({ ...prev, [q.id]: true }));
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
        [q.id]: err instanceof Error ? err.message : 'Could not load explanation.',
      }));
    } finally {
      setExplainingIds((prev) => {
        const next = { ...prev };
        delete next[q.id];
        return next;
      });
    }
  };

  const formatSourceLabel = (q: Question) => {
    if (isJambNovelQuestion(q)) return 'JAMB Novel';
    if (q.sourceType === 'past_verified') return 'Verified Past';
    if (q.sourceType === 'ai_possible') return 'Possible Practice';
    return 'Sample Demo';
  };

  return (
    <div className="min-h-screen bg-[#F6F8FB] pb-16">
      {/* Dark Navy Hero Header matching TopicEdge brand */}
      <section className="bg-[#0B1F3A] text-white border-b border-[#1E3A5F]">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#CBD5E1] hover:text-[#FDE047]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Subjects
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenLearning(subjectId)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#132E54] px-3 py-1.5 text-xs font-semibold text-[#F8FAFC] hover:border-[#D4A017]"
              >
                <BookOpen className="h-3.5 w-3.5 text-[#FDE047]" />
                Read Textbook
              </button>
              <button
                type="button"
                onClick={() => onOpenCbtPractice(subjectId, topicId === 'all' ? null : topicId)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A017] px-3.5 py-1.5 text-xs font-bold text-[#071529] hover:bg-[#EAB308]"
              >
                Switch to Timed CBT
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-md bg-[#132E54] border border-[#D4A017]/50 px-2.5 py-1 text-[11px] font-bold text-[#FDE047]">
                Untimed Study Mode · Questions &amp; Answers Together
              </div>
              <h1 className="mt-3 font-display text-2xl sm:text-3xl font-bold text-white">
                {currentSubject.name} — Q&amp;A Study
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-[#CBD5E1]">
                Read every approved question together with its correct answer and short explanation
                at your own pace — <strong className="text-white">no timer, no pressure</strong>.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-xs text-[#CBD5E1] font-mono tabular-nums">
                Showing <strong className="text-[#FDE047]">{filteredQuestions.length}</strong>{' '}
                {!isUnlocked && lockedHiddenCount > 0 ? 'demo ' : ''}
                {filteredQuestions.length === 1 ? 'question' : 'questions'}
              </div>
              {onRefreshQuestions && isOnline && (
                <button
                  type="button"
                  disabled={refreshingQuestions}
                  onClick={onRefreshQuestions}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#1E3A5F] bg-[#132E54] px-2.5 py-1.5 text-[11px] font-bold text-[#FDE047] hover:border-[#D4A017] disabled:opacity-60"
                  title="Check for newly uploaded questions"
                >
                  <RefreshCw className={`h-3 w-3 ${refreshingQuestions ? 'animate-spin' : ''}`} />
                  {refreshingQuestions ? 'Syncing…' : 'Refresh'}
                </button>
              )}
            </div>
          </div>

          {/* Subject Switcher + JAMB Novel Shortcut */}
          <div className="mt-5 flex flex-wrap gap-2">
            {subjects.map((subj) => {
              const active = subj.id === subjectId && topicId !== 'eng-novel';
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => handleSubjectChange(subj.id)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-bold transition whitespace-nowrap ${
                    active
                      ? 'bg-[#D4A017] text-[#071529]'
                      : 'border border-[#1E3A5F] bg-[#132E54]/80 text-[#E2E8F0] hover:border-[#D4A017]'
                  }`}
                >
                  {subj.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleSelectJambNovel}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition whitespace-nowrap ${
                subjectId === 'english' && topicId === 'eng-novel'
                  ? 'bg-[#FDE047] text-[#071529] ring-2 ring-[#D4A017]'
                  : 'border border-[#D4A017]/70 bg-[#132E54] text-[#FDE047] hover:bg-[#D4A017] hover:text-[#071529]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              JAMB Novel
            </button>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-5">
        {/* Unlock banner if subject is locked */}
        {!isUnlocked && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#D4A017]/60 bg-[#FEFCE8] px-5 py-4">
            <div className="text-xs text-[#334155]">
              <div className="font-bold text-[#0B1F3A] text-sm inline-flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-[#D4A017]" />
                Demo Preview Only ({accessiblePool.length} Sample Questions)
              </div>
              <p className="mt-0.5">
                Real verified past questions and full Q&amp;A study bank are locked.
                {lockedHiddenCount > 0 ? (
                  <>
                    {' '}Unlock <strong>{lockedHiddenCount}</strong> more {currentSubject.name} Q&amp;As with the 4-subject pack ({formatNaira(2000)} flat).
                  </>
                ) : (
                  <> Unlock full {currentSubject.name} access with the 4-subject pack ({formatNaira(2000)} flat).</>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUnlockSubject(subjectId)}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
            >
              <Lock className="h-3.5 w-3.5" />
              Unlock Full Access ({formatNaira(2000)})
            </button>
          </div>
        )}

        {/* Filters Toolbar */}
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 grid gap-3 md:grid-cols-12 items-end">
          <div className="md:col-span-4">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
              Topic Filter
            </label>
            <select
              value={topicId}
              onChange={(e) => {
                setTopicId(e.target.value);
                setSubtopicFilter('all');
                setVisibleCount(PAGE_STEP);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0B1F3A]"
            >
              <option value="all">
                All Topics ({accessiblePool.length})
              </option>
              {subjectTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  {String(t.order).padStart(2, '0')}. {t.name} ({countForTopic(t.id)})
                </option>
              ))}
            </select>
            {subjectId === 'english' && topicId === 'eng-novel' && novelSubtopics.length > 0 && (
              <select
                value={subtopicFilter}
                onChange={(e) => {
                  setSubtopicFilter(e.target.value);
                  setVisibleCount(PAGE_STEP);
                }}
                aria-label="Filter JAMB Novel chapter"
                className="mt-2 w-full rounded-lg border border-[#D4A017] bg-[#FFFDF4] px-3 py-1.5 text-xs font-semibold text-[#0B1F3A]"
              >
                <option value="all">
                  All Chapters ({novelSubtopics.reduce((acc, [, n]) => acc + n, 0)})
                </option>
                {novelSubtopics.map(([label, cnt]) => (
                  <option key={label} value={label}>
                    {label} ({cnt})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
              Question Type
            </label>
            <select
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value as SourceFilter);
                setVisibleCount(PAGE_STEP);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0B1F3A]"
            >
              <option value="all">{isUnlocked ? 'All Approved' : 'Demo Preview (10 max)'}</option>
              {subjectId === 'english' && (
                <option value="jamb_novel">JAMB Novel</option>
              )}
              <option value="demo_sample">Sample Demo</option>
              <option value="past_verified" disabled={!isUnlocked}>
                Verified Past{!isUnlocked ? ' (Locked)' : ''}
              </option>
              <option value="ai_possible" disabled={!isUnlocked}>
                Possible Practice{!isUnlocked ? ' (Locked)' : ''}
              </option>
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
              Search Question / Year
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#64748B]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleCount(PAGE_STEP);
                }}
                placeholder="e.g. mitosis or 1990"
                className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] pl-8 pr-3 py-2 text-xs text-[#0B1F3A] placeholder:text-[#94A3B8]"
              />
            </div>
          </div>

          <div className="md:col-span-3 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={handleToggleGlobalAnswers}
              className={`w-full inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition whitespace-nowrap ${
                showAnswersDefault
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-[#0B1F3A] bg-[#0B1F3A] text-white hover:bg-[#132E54]'
              }`}
            >
              {showAnswersDefault ? (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  Answers Shown (Tap to Hide)
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  Hidden — Tap to Show All
                </>
              )}
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={filteredQuestions.length <= 1}
                onClick={() => {
                  setShuffleSeed((prev) => {
                    const next = Date.now() ^ Math.floor(Math.random() * 1e9);
                    return next === prev ? prev + 1 : next || 1;
                  });
                  setVisibleCount(PAGE_STEP);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                  shuffleSeed > 0
                    ? 'border-[#D4A017] bg-[#FFFBEB] text-[#0B1F3A] hover:bg-[#FEF3C7]'
                    : 'border-[#CBD5E1] bg-white text-[#0B1F3A] hover:border-[#D4A017] hover:bg-[#FFFBEB]'
                }`}
              >
                <Shuffle className="h-3.5 w-3.5 text-[#B45309]" />
                {shuffleSeed > 0 ? 'Shuffle Again' : 'Shuffle Questions'}
              </button>
              {shuffleSeed > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShuffleSeed(0);
                    setVisibleCount(PAGE_STEP);
                  }}
                  title="Restore original question order"
                  className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] font-semibold text-[#475569] hover:bg-slate-100"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Question + Answer Cards */}
        {filteredQuestions.length === 0 ? (
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-10 text-center">
            <div className="font-display text-lg font-bold text-[#0B1F3A]">
              No matching questions found
            </div>
            <p className="mt-1 text-sm text-[#64748B]">
              Try selecting &ldquo;All Topics&rdquo;, clearing your search, or checking another
              subject.
            </p>
            {!isUnlocked && lockedHiddenCount > 0 && (
              <button
                type="button"
                onClick={() => onUnlockSubject(subjectId)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#D4A017] px-4 py-2 text-xs font-bold text-[#071529]"
              >
                <Lock className="h-3.5 w-3.5" />
                Unlock All {currentSubject.name} Q&amp;As
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {visibleQuestions.map((q, idx) => {
              const revealed = isAnswerShown(q.id);
              const topicName = topicNameById.get(q.topicId) || 'General Topic';
              const passage = q.passageId ? passageById.get(q.passageId) : undefined;
              const rawExp = (aiExplanations[q.id] || q.explanation || '').trim();
              const hasRealExp = !isPlaceholderExplanation(rawExp);

              return (
                <article
                  key={q.id}
                  className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-xs"
                >
                  {/* Card Meta Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="inline-flex items-center rounded-md bg-[#0B1F3A] px-2.5 py-1 font-mono font-bold text-[#FDE047] tabular-nums">
                        Q{idx + 1}
                      </span>
                      {(() => {
                        const cleanRef = getPublicSourceReference(q.sourceReference);
                        if (q.examYear) {
                          return (
                            <span className="rounded-md bg-[#EEF2F7] px-2 py-1 font-mono font-bold text-[#0B1F3A]">
                              {q.examYear}
                              {cleanRef ? ` · ${cleanRef}` : ''}
                            </span>
                          );
                        }
                        if (cleanRef) {
                          return (
                            <span className="rounded-md bg-[#EEF2F7] px-2 py-1 font-mono font-semibold text-[#334155]">
                              {cleanRef}
                            </span>
                          );
                        }
                        return null;
                      })()}
                      <span className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 font-semibold text-[#334155]">
                        {topicName}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-1 font-semibold ${
                          isJambNovelQuestion(q)
                            ? 'bg-[#0B1F3A] border-[#0B1F3A] text-[#FDE047]'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        {formatSourceLabel(q)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleSingleAnswer(q.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#F6F8FB]"
                    >
                      {revealed ? (
                        <>
                          <EyeOff className="h-3 w-3" /> Hide Answer
                        </>
                      ) : (
                        <>
                          <Eye className="h-3 w-3" /> Show Answer
                        </>
                      )}
                    </button>
                  </div>

                  {/* Comprehension Passage if attached */}
                  {passage && (
                    <details className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#334155]">
                      <summary className="cursor-pointer font-bold text-[#0B1F3A]">
                        Read Passage: {passage.title}
                      </summary>
                      <p className="mt-2 leading-relaxed whitespace-pre-line">{passage.body}</p>
                    </details>
                  )}

                  {/* Question Stem */}
                  <div className="mt-4 text-sm sm:text-base font-semibold leading-relaxed text-[#0B1F3A]">
                    <MathText text={q.text} />
                  </div>

                  {q.imageUrl && (
                    <div className="mt-3 rounded-xl border border-[#CBD5E1] bg-white p-2 inline-block max-w-full">
                      <img
                        src={q.imageUrl}
                        alt={`Diagram for question ${idx + 1}`}
                        loading="lazy"
                        decoding="async"
                        className="max-h-72 w-auto max-w-full rounded-lg bg-white object-contain"
                      />
                    </div>
                  )}

                  {/* Options A-D */}
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {OPTION_KEYS.map((key) => {
                      const isCorrect = key === q.correctAnswer;
                      const highlight = revealed && isCorrect;
                      return (
                        <div
                          key={key}
                          className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition ${
                            highlight
                              ? 'border-emerald-400 bg-emerald-50 text-emerald-950 font-semibold'
                              : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]'
                          }`}
                        >
                          <span
                            className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              highlight
                                ? 'bg-emerald-600 text-white'
                                : 'bg-white border border-[#CBD5E1] text-[#0B1F3A]'
                            }`}
                          >
                            {key}
                          </span>
                          <span className="flex-1 leading-snug">
                            <MathText text={q.options[key]} />
                          </span>
                          {highlight && (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Answer & Short Explanation Panel */}
                  {revealed && (
                    <div className="mt-4 rounded-xl border border-emerald-200 bg-[#F0FDF4] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          Correct Answer: Option {q.correctAnswer}
                        </div>
                        {!hasRealExp && (
                          <button
                            type="button"
                            disabled={Boolean(explainingIds[q.id])}
                            onClick={() => handleFetchReason(q)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0B1F3A] px-2.5 py-1 text-[11px] font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-60"
                          >
                            <Sparkles className="h-3 w-3" />
                            {explainingIds[q.id] ? 'Loading...' : 'Show Short Reason'}
                          </button>
                        )}
                      </div>
                      {hasRealExp ? (
                        <div className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[#1E293B]">
                          <strong className="text-emerald-900">Why: </strong>
                          <MathText text={rawExp} />
                        </div>
                      ) : explainErrors[q.id] ? (
                        <p className="mt-1.5 text-xs text-amber-800">{explainErrors[q.id]}</p>
                      ) : (
                        <p className="mt-1.5 text-xs text-[#475569]">
                          Tap <strong>Show Short Reason</strong> to load a quick step-by-step
                          explanation.
                        </p>
                      )}
                    </div>
                  )}
                </article>
              );
            })}

            {visibleCount < filteredQuestions.length && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_STEP)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-6 py-3 text-sm font-bold text-[#FDE047] hover:bg-[#132E54]"
                >
                  Load More Questions ({filteredQuestions.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
