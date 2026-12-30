import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Lock,
  Play,
  Sparkles,
  Unlock,
} from 'lucide-react';
import {
  AttemptRecord,
  Entitlement,
  Question,
  SubjectId,
  SubjectMeta,
  Topic,
} from '../types';
import {
  AI_POSSIBLE_DISCLAIMER,
  computeSubjectStats,
  computeTopicMastery,
  formatAccessDetail,
  formatNaira,
  isEntitlementActive,
  isJambNovelQuestion,
} from '../utils/topicEdgeLogic';
import { MathText } from './MathText';

interface SubjectDetailViewProps {
  subject: SubjectMeta;
  topics: Topic[];
  questions: Question[];
  attempts: AttemptRecord[];
  entitlements: Entitlement[];
  isAdmin: boolean;
  onBack: () => void;
  onStartTopicPractice: (subjectId: SubjectId, topicId: string, subtopic?: string) => void;
  onStartPossiblePractice: (subjectId: SubjectId) => void;
  onStartCbt: (subjectId: SubjectId) => void;
  onUnlockSubject: (subjectId: SubjectId) => void;
  onOpenLearning?: (subjectId: SubjectId) => void;
  onOpenQAStudy?: (subjectId: SubjectId, topicId?: string | null) => void;
}

export function SubjectDetailView({
  subject,
  topics,
  questions,
  attempts,
  entitlements,
  isAdmin,
  onBack,
  onStartTopicPractice,
  onStartPossiblePractice,
  onStartCbt,
  onUnlockSubject,
  onOpenLearning,
  onOpenQAStudy,
}: SubjectDetailViewProps) {
  const [tab, setTab] = useState<'topics' | 'novel' | 'possible'>('topics');
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const now = Date.now();

  const subjectTopics = topics
    .filter((t) => t.subjectId === subject.id)
    .sort((a, b) => a.order - b.order);
  const stats = computeSubjectStats(subject.id, questions, subject.targetQuestions);
  const masteryList = computeTopicMastery(subject.id, topics, attempts);
  const ent =
    entitlements.find((e) => e.subjectId === subject.id && isEntitlementActive(e, now)) ||
    entitlements.find((e) => e.subjectId === subject.id);
  const isUnlocked = isAdmin || isEntitlementActive(ent, now);

  const novelQuestions = questions.filter(
    (q) => q.subjectId === subject.id && isJambNovelQuestion(q) && q.status === 'approved'
  );
  const possibleQuestions = questions.filter(
    (q) =>
      q.subjectId === subject.id &&
      q.sourceType === 'ai_possible' &&
      !isJambNovelQuestion(q) &&
      q.status === 'approved'
  );

  const selectedTopic = subjectTopics.find((t) => t.id === selectedTopicId) || null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#475569] hover:text-[#0B1F3A]"
      >
        <ArrowLeft className="h-4 w-4" />
        All Subjects
      </button>

      {/* Header Banner */}
      <div className="mt-4 rounded-2xl border border-[#CBD5E1] bg-white p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="rounded-md px-2.5 py-1 text-xs font-bold text-white"
                style={{ backgroundColor: subject.accentHex }}
              >
                {subject.name}
              </span>
              {isUnlocked ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-300 px-2.5 py-1 text-xs font-bold text-emerald-700">
                  <Unlock className="h-3.5 w-3.5" />
                  {isAdmin ? 'Open · Admin Full Access' : `Open · Purchased until ${new Date(ent!.expiresAt).toLocaleDateString()}`}
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-300 px-2.5 py-1 text-xs font-bold text-amber-900">
                    <Lock className="h-3.5 w-3.5" />
                    Locked
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF9C3] border border-[#FDE047] px-2.5 py-1 text-xs font-bold text-[#854D0E]">
                    20 Free Starter Questions
                  </span>
                </>
              )}
            </div>
            <h1 className="mt-3 font-display text-3xl font-bold text-[#0B1F3A]">
              {subject.name} — CBT &amp; Topic Practice
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[#475569]">{subject.description}</p>

            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs font-mono text-[#334155] tabular-nums">
              <span>
                Verified Past: <strong>{stats.verifiedPastCount}</strong> / {subject.targetQuestions.toLocaleString()}
              </span>
              <span>
                Sample Demo: <strong>{stats.demoSampleCount}</strong>
              </span>
              {subject.id === 'english' && (
                <span className="text-[#0B1F3A]">
                  JAMB Novel: <strong>{stats.jambNovelCount}</strong>
                </span>
              )}
              <span>
                Possible Practice: <strong>{stats.possibleCount}</strong>
              </span>
              <span>
                Syllabus Topics: <strong>{subjectTopics.length}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            {onOpenLearning && (
              <button
                type="button"
                onClick={() => onOpenLearning(subject.id)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1F3A] hover:border-[#0B1F3A] whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4 text-[#D4A017]" />
                Read Textbook
              </button>
            )}
            {onOpenQAStudy && (
              <button
                type="button"
                onClick={() => onOpenQAStudy(subject.id, null)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#1E3A5F] bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-[#FDE047] hover:bg-[#132E54] whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4" />
                Study Q&amp;A (No Timer)
              </button>
            )}
            <button
              type="button"
              onClick={() => onStartCbt(subject.id)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#0B1F3A] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1F3A] hover:bg-[#F6F8FB] whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              Start {subject.shortName} CBT
            </button>
            {!isUnlocked && (
              <button
                type="button"
                onClick={() => onUnlockSubject(subject.id)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#D4A017] px-5 py-2.5 text-sm font-bold text-[#0B1F3A] hover:bg-[#EAB308]"
              >
                <Lock className="h-4 w-4" />
                Unlock 4-Subject Pack ({formatNaira(2000)})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap border-b border-[#CBD5E1] gap-6">
        <button
          type="button"
          onClick={() => setTab('topics')}
          className={`pb-3 text-sm font-bold border-b-2 transition ${
            tab === 'topics'
              ? 'border-[#0B1F3A] text-[#0B1F3A]'
              : 'border-transparent text-[#64748B] hover:text-[#0B1F3A]'
          }`}
        >
          Syllabus Topics ({subjectTopics.length})
        </button>
        {subject.id === 'english' && (
          <button
            type="button"
            onClick={() => setTab('novel')}
            className={`inline-flex items-center gap-1.5 pb-3 text-sm font-bold border-b-2 transition ${
              tab === 'novel'
                ? 'border-[#0B1F3A] text-[#0B1F3A]'
                : 'border-transparent text-[#64748B] hover:text-[#0B1F3A]'
            }`}
          >
            <BookOpen className="h-4 w-4 text-[#D4A017]" />
            JAMB Novel ({novelQuestions.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('possible')}
          className={`inline-flex items-center gap-1.5 pb-3 text-sm font-bold border-b-2 transition ${
            tab === 'possible'
              ? 'border-[#0B1F3A] text-[#0B1F3A]'
              : 'border-transparent text-[#64748B] hover:text-[#0B1F3A]'
          }`}
        >
          <Sparkles className="h-4 w-4 text-[#D4A017]" />
          Possible JAMB Questions ({possibleQuestions.length})
        </button>
      </div>

      {tab === 'novel' && subject.id === 'english' ? (
        <div className="mt-6 space-y-4">
          <div className="rounded-2xl border border-[#D4A017]/60 bg-white p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded bg-[#0B1F3A] px-2.5 py-0.5 text-[11px] font-bold text-[#FDE047] mb-2">
                  <BookOpen className="h-3.5 w-3.5" />
                  JAMB Novel Questions
                </div>
                <h2 className="font-display text-xl font-bold text-[#0B1F3A]">
                  Use of English — JAMB Novel ({novelQuestions.length} Questions)
                </h2>
                <p className="mt-1 text-sm text-[#475569]">
                  Practise chapter questions, vocabulary, synonyms, and comprehension strictly from
                  the recommended JAMB novel — separate from Possible Practice.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5 shrink-0">
                {onOpenQAStudy && (
                  <button
                    type="button"
                    onClick={() => onOpenQAStudy('english', 'eng-novel')}
                    disabled={novelQuestions.length === 0}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#0B1F3A] bg-white px-4 py-2.5 text-sm font-bold text-[#0B1F3A] hover:bg-[#F6F8FB] disabled:opacity-40"
                  >
                    <BookOpen className="h-4 w-4 text-[#D4A017]" />
                    Study Novel Q&amp;A
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onStartTopicPractice('english', 'eng-novel')}
                  disabled={novelQuestions.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-40"
                >
                  <Play className="h-4 w-4" />
                  Start JAMB Novel CBT
                </button>
              </div>
            </div>
          </div>

          {novelQuestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-10 text-center text-sm text-[#64748B]">
              No JAMB Novel questions published yet. Generate chapter questions inside Admin Dashboard → JAMB Novels.
            </div>
          ) : (() => {
            const chapterCounts = new Map<string, number>();
            for (const q of novelQuestions) {
              const label = (q.subtopic || 'General').trim();
              chapterCounts.set(label, (chapterCounts.get(label) || 0) + 1);
            }
            const sortedChapters = Array.from(chapterCounts.entries()).sort((a, b) =>
              a[0].localeCompare(b[0], undefined, { numeric: true })
            );
            return (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {sortedChapters.map(([chapterLabel, count]) => (
                  <div
                    key={chapterLabel}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#CBD5E1] bg-white p-4"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-[#0B1F3A]">
                        {chapterLabel}
                      </div>
                      <div className="text-xs font-mono text-[#64748B] tabular-nums">
                        {count} JAMB Novel {count === 1 ? 'Q' : 'Qs'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartTopicPractice('english', 'eng-novel', chapterLabel)}
                      className="shrink-0 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
                    >
                      Practise
                    </button>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      ) : tab === 'topics' ? (
        <div className="mt-6 space-y-5">
          {!isUnlocked && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-[#D4A017]/60 bg-[#FEFCE8] px-5 py-4">
              <div>
                <div className="text-sm font-bold text-[#0B1F3A]">
                  Pick any 4 JAMB subjects for {formatNaira(2000)} flat
                </div>
                <p className="mt-0.5 text-xs text-[#475569]">
                  No per-subject fee. Pay <strong>{formatNaira(2000)} once</strong> to unlock all{' '}
                  topics across your <strong>4 chosen subjects</strong> (including {subject.name}) for{' '}
                  <strong>{formatAccessDetail(subject.accessDays)}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUnlockSubject(subject.id)}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
              >
                <Lock className="h-3.5 w-3.5" />
                Pick 4 Subjects ({formatNaira(2000)})
              </button>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <div className={`${selectedTopic ? 'lg:col-span-7' : 'lg:col-span-12'} grid gap-4 ${selectedTopic ? 'sm:grid-cols-1' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
              {subjectTopics.map((topic) => {
                const qList = questions.filter(
                  (q) =>
                    q.subjectId === subject.id &&
                    q.status === 'approved' &&
                    (topic.id === 'eng-novel'
                      ? isJambNovelQuestion(q)
                      : q.topicId === topic.id &&
                        q.sourceType !== 'ai_possible' &&
                        !isJambNovelQuestion(q))
                );
                const mastery = masteryList.find((m) => m.topicId === topic.id);
                const accessible = isUnlocked || topic.isFree;

                return (
                  <div
                    key={topic.id}
                    onClick={() => setSelectedTopicId(topic.id)}
                    className={`flex flex-col cursor-pointer rounded-xl border bg-white p-5 transition ${
                      selectedTopicId === topic.id
                        ? 'border-[#0B1F3A] ring-2 ring-[#0B1F3A]/10'
                        : 'border-[#CBD5E1] hover:border-[#0B1F3A]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs text-[#64748B]">
                        Topic {String(topic.order).padStart(2, '0')}
                      </span>
                      {topic.isFree ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> Free
                        </span>
                      ) : isUnlocked ? (
                        <span className="inline-flex items-center gap-1 rounded bg-[#EEF2F7] px-2 py-0.5 text-[11px] font-bold text-[#0B1F3A]">
                          Unlocked
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          <Lock className="h-3 w-3" /> Locked
                        </span>
                      )}
                    </div>

                    <h3 className="mt-2 font-display text-lg font-bold text-[#0B1F3A]">
                      {topic.name}
                    </h3>
                    <p className="mt-1 flex-1 text-xs leading-relaxed text-[#475569]">
                      {topic.description}
                    </p>

                    <div className="mt-3 flex items-center justify-between text-xs text-[#64748B] font-mono tabular-nums">
                      <span>{qList.length} loaded Qs</span>
                      <span>
                        {mastery && mastery.attemptsCount > 0
                          ? `Mastery: ${mastery.accuracyPct}%`
                          : `${topic.subtopics.length} subtopics`}
                      </span>
                    </div>

                    <div className="mt-4 flex gap-2">
                      {accessible ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onStartTopicPractice(subject.id, topic.id);
                            }}
                            disabled={qList.length === 0}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#132E54] disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            {qList.length > 0 ? (
                              <>
                                Practise CBT <ArrowRight className="h-3.5 w-3.5" />
                              </>
                            ) : (
                              'Awaiting Verified Qs'
                            )}
                          </button>
                          {onOpenQAStudy && qList.length > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenQAStudy(subject.id, topic.id);
                              }}
                              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#CBD5E1] bg-[#EEF2F7] px-3 py-2 text-xs font-bold text-[#0B1F3A] hover:border-[#0B1F3A] whitespace-nowrap"
                            >
                              Q&amp;A
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUnlockSubject(subject.id);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#334155] hover:border-[#0B1F3A] hover:text-[#0B1F3A]"
                        >
                          <Lock className="h-3.5 w-3.5 text-[#D4A017]" />
                          Included in Full {subject.shortName} Access
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

          {/* Topic Detail Side Drawer */}
          {selectedTopic && (
            <aside className="lg:col-span-5">
              <div className="sticky top-20 rounded-2xl border border-[#CBD5E1] bg-white p-6">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#64748B]">
                    <BookOpen className="h-4 w-4 text-[#D4A017]" /> Topic Details
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedTopicId(null)}
                    className="text-xs font-semibold text-[#64748B] hover:text-[#0B1F3A]"
                  >
                    Close
                  </button>
                </div>
                <h2 className="mt-2 font-display text-2xl font-bold text-[#0B1F3A]">
                  {selectedTopic.name}
                </h2>
                <p className="mt-1.5 text-sm text-[#475569]">{selectedTopic.description}</p>

                {selectedTopic.studyNotes && (
                  <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F6F8FB] p-4 text-xs leading-relaxed text-[#334155]">
                    <div className="font-bold text-[#0B1F3A] mb-1">Key Revision Notes</div>
                    <MathText text={selectedTopic.studyNotes} />
                  </div>
                )}

                <h3 className="mt-5 text-xs font-bold uppercase tracking-wider text-[#64748B]">
                  Subtopics
                </h3>
                <ul className="mt-2 space-y-2">
                  {selectedTopic.subtopics.map((sub) => {
                    const count = questions.filter(
                      (q) =>
                        q.subjectId === subject.id &&
                        q.topicId === selectedTopic.id &&
                        q.subtopic.toLowerCase() === sub.toLowerCase() &&
                        q.status === 'approved' &&
                        (selectedTopic.id === 'eng-novel' || q.sourceType !== 'ai_possible')
                    ).length;
                    const accessible = isUnlocked || selectedTopic.isFree;
                    return (
                      <li
                        key={sub}
                        className="flex items-center justify-between rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs"
                      >
                        <span className="font-semibold text-[#0B1F3A]">{sub}</span>
                        {accessible && count > 0 ? (
                          <button
                            type="button"
                            onClick={() => onStartTopicPractice(subject.id, selectedTopic.id, sub)}
                            className="font-bold text-[#1D4ED8] hover:underline"
                          >
                            Practise ({count})
                          </button>
                        ) : (
                          <span className="font-mono text-[#94A3B8]">{count} Qs</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </aside>
          )}
          </div>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <strong className="font-bold">Important Notice: </strong>
            {AI_POSSIBLE_DISCLAIMER}
          </div>

          {!isUnlocked && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-[#D4A017]/60 bg-[#FEFCE8] px-5 py-4">
              <div>
                <div className="text-sm font-bold text-[#0B1F3A]">
                  {stats.possibleFreeCount} Free Preview · Full {subject.name} Possible Bank Included in Your Subject Plan
                </div>
                <p className="mt-0.5 text-xs text-[#475569]">
                  Free students can preview <strong>{stats.possibleFreeCount}</strong> AI possible questions in {subject.name}.
                  Paying <strong>{formatNaira(2000)} once</strong> for your 4 chosen JAMB subjects unlocks{' '}
                  <strong>all {stats.possibleCount} loaded</strong> (scaling to <strong>{stats.possibleTarget}</strong>) {subject.name}{' '}
                  possible questions plus all {subjectTopics.length} syllabus topics for {formatAccessDetail(subject.accessDays)}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUnlockSubject(subject.id)}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
              >
                <Lock className="h-3.5 w-3.5" />
                Pick 4 Subjects ({formatNaira(2000)})
              </button>
            </div>
          )}

          {possibleQuestions.length === 0 ? (
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-10 text-center text-sm text-[#64748B]">
              No approved AI-predicted practice questions are published for {subject.name} yet.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono mb-1.5">
                      <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-sans font-bold text-emerald-700">
                        {stats.possibleFreeCount} Free Preview
                      </span>
                      <span className={`rounded border px-2 py-0.5 font-sans font-bold ${isUnlocked ? 'bg-[#EEF2F7] border-[#CBD5E1] text-[#0B1F3A]' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                        {isUnlocked ? `${stats.possibleLockedCount} Unlocked` : `${stats.possibleLockedCount} Locked`}
                      </span>
                      <span className="text-[#64748B]">
                        Loaded: {stats.possibleCount} / {stats.possibleTarget} Target
                      </span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#0B1F3A]">
                      {subject.name} Possible Practice Set
                    </h2>
                    <p className="mt-1 text-sm text-[#475569]">
                      {isUnlocked
                        ? `Full access active — practise all ${stats.possibleCount} approved ${subject.name} possible questions.`
                        : `Try the ${stats.possibleFreeCount} free preview questions now, or unlock ${subject.name} once to access every locked possible question for this subject.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartPossiblePractice(subject.id)}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#132E54]"
                  >
                    {isUnlocked
                      ? `Start All (${stats.possibleCount})`
                      : `Try Free Preview (${stats.possibleFreeCount})`}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {!isUnlocked && stats.possibleLockedCount > 0 && (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-[#475569]">
                    <span className="font-bold text-[#0B1F3A]">
                      {stats.possibleLockedCount} additional {subject.name} possible questions are locked
                    </span>{' '}
                    ({Math.max(0, stats.possibleTarget - stats.possibleCount)} more planned toward the {stats.possibleTarget}-question bank).
                    Unlocking {subject.name} unlocks only {subject.name}—not other subjects.
                  </div>
                  <button
                    type="button"
                    onClick={() => onUnlockSubject(subject.id)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#FEF9C3]"
                  >
                    <Lock className="h-3.5 w-3.5 text-[#D4A017]" />
                    Included in Full {subject.shortName} Access
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
