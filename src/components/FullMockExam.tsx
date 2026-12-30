import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Lock,
  Play,
  RotateCcw,
  Shuffle,
  Trophy,
  Unlock,
} from 'lucide-react';
import {
  AttemptRecord,
  OptionKey,
  Question,
  SubjectId,
  SubjectMeta,
} from '../types';
import { MathText } from './MathText';
import { ScientificCalculator } from './ScientificCalculator';

interface FullMockExamProps {
  subjects: SubjectMeta[];
  questions: Question[];
  studentId: string;
  unlockedSubjectIds: Set<SubjectId>;
  isAdmin: boolean;
  onSaveAttempt: (attempt: AttemptRecord) => void;
  onExit: () => void;
  onUnlockSubject: (subjectId: SubjectId) => void;
}

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D'];
const TOTAL_MOCK_SECONDS = 120 * 60; // Official 2 hours

export function FullMockExam({
  subjects,
  questions,
  studentId,
  unlockedSubjectIds,
  isAdmin,
  onSaveAttempt,
  onExit,
  onUnlockSubject,
}: FullMockExamProps) {
  const [selectedIds, setSelectedIds] = useState<SubjectId[]>([
    'english',
    'biology',
    'chemistry',
    'physics',
  ]);
  const [started, setStarted] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [activeSubj, setActiveSubj] = useState<SubjectId>('english');
  const [activeIdx, setActiveIdx] = useState(0);
  const [timeLeftSec, setTimeLeftSec] = useState(TOTAL_MOCK_SECONDS);
  const [calcOpen, setCalcOpen] = useState(false);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [shuffleOn, setShuffleOn] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('topicedge_cbt_shuffle');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const [paperBySubject, setPaperBySubject] = useState<Record<string, Question[]>>({});
  const [answers, setAnswers] = useState<Record<string, OptionKey>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});

  const availableBySubject = useMemo(() => {
    const map: Record<string, Question[]> = {};
    for (const s of subjects) {
      const canAll = isAdmin || unlockedSubjectIds.has(s.id);
      map[s.id] = questions.filter(
        (q) => q.status === 'approved' && q.subjectId === s.id && (canAll || q.isFree)
      );
    }
    return map;
  }, [subjects, questions, isAdmin, unlockedSubjectIds]);

  const toggleOptionalSubject = (sid: SubjectId) => {
    if (sid === 'english') return; // Use of English is compulsory in JAMB
    setSelectedIds((prev) => {
      if (prev.includes(sid)) {
        return prev.filter((x) => x !== sid);
      }
      if (prev.length >= 4) {
        return [...prev.slice(0, 3), sid];
      }
      return [...prev, sid];
    });
  };

  const shuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const startMock = () => {
    if (selectedIds.length !== 4) return;
    const paper: Record<string, Question[]> = {};
    for (const sid of selectedIds) {
      const target = sid === 'english' ? 60 : 40; // Official JAMB distribution: 60 Eng + 40x3 = 180
      const base = availableBySubject[sid] || [];
      const pool = shuffleOn ? shuffle(base) : [...base];
      paper[sid] = pool.slice(0, target);
    }
    setPaperBySubject(paper);
    setAnswers({});
    setFlagged({});
    setActiveSubj(selectedIds[0]);
    setActiveIdx(0);
    setTimeLeftSec(TOTAL_MOCK_SECONDS);
    setSubmitted(false);
    setShowConfirmSubmit(false);
    setStarted(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const finishMock = () => {
    if (submitted) return;
    setSubmitted(true);
    setShowConfirmSubmit(false);
    const timeUsedTotal = TOTAL_MOCK_SECONDS - timeLeftSec;
    const now = Date.now();
    for (const sid of selectedIds) {
      const qs = paperBySubject[sid] || [];
      if (qs.length === 0) continue;
      let correct = 0;
      let incorrect = 0;
      let unanswered = 0;
      const wrongIds: string[] = [];
      const subjAnswers: Record<string, OptionKey> = {};
      for (const q of qs) {
        const pick = answers[q.id];
        if (!pick) {
          unanswered += 1;
          wrongIds.push(q.id);
        } else {
          subjAnswers[q.id] = pick;
          if (pick === q.correctAnswer) correct += 1;
          else {
            incorrect += 1;
            wrongIds.push(q.id);
          }
        }
      }
      onSaveAttempt({
        id: `mock-${sid}-${now}-${Math.floor(Math.random() * 1000)}`,
        studentId,
        subjectId: sid,
        topicId: 'full-mock',
        mode: 'cbt',
        total: qs.length,
        correct,
        incorrect,
        unanswered,
        percentage: Math.round((correct / qs.length) * 100),
        timeUsedSec: Math.round(timeUsedTotal / selectedIds.length),
        answers: subjAnswers,
        wrongQuestionIds: wrongIds,
        createdAt: now,
      });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!started || submitted) return;
    const id = window.setInterval(() => {
      setTimeLeftSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          finishMock();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [started, submitted]);

  const fmtTime = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${String(h)}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const getSubjName = (sid: SubjectId) => subjects.find((s) => s.id === sid)?.name || sid;

  // SETUP SCREEN
  if (!started) {
    const totalAvailable = selectedIds.reduce(
      (sum, sid) => sum + Math.min(sid === 'english' ? 60 : 40, (availableBySubject[sid] || []).length),
      0
    );
    const lockedCount = selectedIds.filter(
      (sid) => !isAdmin && !unlockedSubjectIds.has(sid)
    ).length;

    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0B1F3A]"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>

        <div className="rounded-2xl border border-[#1E3A5F] bg-[#0B1F3A] p-6 sm:p-8 text-white">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FDE047]">
            <Trophy className="h-3.5 w-3.5" /> Official-Style JAMB UTME Simulation
          </div>
          <h1 className="mt-1 font-display text-3xl font-extrabold">
            Full 4-Subject Mock Exam (/400)
          </h1>
          <p className="mt-2 text-sm text-slate-300 max-w-2xl">
            Experience real exam timing across 4 subjects (Use of English + 3 core subjects) in one
            2-hour sitting, with a scientific calculator, question grid, and instant scaled{' '}
            <strong>/400 score slip</strong> saved directly to your Readiness Tracker.
          </p>
        </div>

        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6 space-y-5">
          <div className="space-y-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                Choose Your 4-Subject Combination
              </h2>
              <p className="text-xs text-[#64748B]">
                Official JAMB distribution: <strong>English (60)</strong> + <strong>3 chosen subjects (40 each)</strong> = <strong>180 questions total</strong> in 2 hours.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {selectedIds.map((sid) => {
                const target = sid === 'english' ? 60 : 40;
                const open = isAdmin || unlockedSubjectIds.has(sid);
                return (
                  <div
                    key={sid}
                    className={`rounded-xl border px-3 py-2 ${
                      open
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : 'border-amber-200 bg-amber-50/70'
                    }`}
                  >
                    <div className="font-bold text-[#0B1F3A] truncate">{getSubjName(sid)}</div>
                    <div className="mt-0.5 flex items-center justify-between text-[11px]">
                      <span className="font-mono font-semibold text-[#334155]">{target} Qs</span>
                      <span className={open ? 'text-emerald-700 font-bold' : 'text-amber-800 font-bold'}>
                        {open ? 'Open' : 'Locked'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {subjects.map((s) => {
              const isEng = s.id === 'english';
              const picked = selectedIds.includes(s.id);
              const qCount = (availableBySubject[s.id] || []).length;
              const isLocked = !isAdmin && !unlockedSubjectIds.has(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={isEng}
                  onClick={() => toggleOptionalSubject(s.id)}
                  className={`rounded-xl border p-4 text-left transition ${
                    picked
                      ? 'border-[#0B1F3A] bg-[#EEF2F7] ring-2 ring-[#0B1F3A]/20'
                      : 'border-[#CBD5E1] bg-white hover:border-[#0B1F3A]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-[#0B1F3A]">{s.name}</span>
                    {picked && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-[#475569]">
                    <span>{qCount} accessible Qs ({isEng ? '60 target' : '40 target'})</span>
                    {isEng ? (
                      <span className="inline-flex items-center gap-1 font-bold text-[#B45309]">
                        {isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3 text-emerald-700" />}
                        Required
                      </span>
                    ) : isLocked ? (
                      <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                        <Lock className="h-3 w-3" /> Locked
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                        <Unlock className="h-3 w-3" /> Open
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs">
            <div className="space-y-0.5 text-[#334155]">
              <div>
                <strong>{totalAvailable} questions</strong> ready for this mock (scaled accurately
                to <strong>/100 per subject · /400 total</strong>) · Duration:{' '}
                <strong>2 hours (120 mins)</strong>.
              </div>
              {lockedCount > 0 && (
                <div className="text-amber-800">
                  {lockedCount} selected subject(s) are on free starter questions only.{' '}
                  <button
                    type="button"
                    onClick={() => onUnlockSubject(selectedIds[0])}
                    className="font-bold underline"
                  >
                    Unlock all 4 subjects (₦2,000)
                  </button>{' '}
                  for full question banks.
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A] cursor-pointer hover:border-[#D4A017]">
                <input
                  type="checkbox"
                  checked={shuffleOn}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setShuffleOn(next);
                    try {
                      window.localStorage.setItem('topicedge_cbt_shuffle', String(next));
                    } catch {
                      // ignore storage errors
                    }
                  }}
                  className="h-4 w-4 rounded border-[#CBD5E1] text-[#0B1F3A]"
                />
                <Shuffle className="h-3.5 w-3.5 text-[#B45309]" />
                Shuffle Questions
              </label>

              <button
                type="button"
                disabled={selectedIds.length !== 4 || totalAvailable === 0}
                onClick={startMock}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-6 py-3 text-sm font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
              >
                <Play className="h-4 w-4" /> Start 4-Subject Mock
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // RESULTS /400 SLIP
  if (submitted) {
    const breakdown = selectedIds.map((sid) => {
      const qs = paperBySubject[sid] || [];
      const correct = qs.filter((q) => answers[q.id] === q.correctAnswer).length;
      const scaled = qs.length > 0 ? Math.round((correct / qs.length) * 100) : 0;
      return { sid, name: getSubjName(sid), total: qs.length, correct, scaled };
    });
    const totalScore400 = breakdown.reduce((sum, b) => sum + b.scaled, 0);
    const timeUsedSec = TOTAL_MOCK_SECONDS - timeLeftSec;

    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
        <div className="rounded-2xl border border-[#1E3A5F] bg-[#0B1F3A] p-6 sm:p-8 text-white text-center space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-[#FDE047]">
            Mock Exam Result Slip · Saved to Dashboard
          </div>
          <div className="font-display text-5xl sm:text-6xl font-extrabold tabular-nums">
            {totalScore400}
            <span className="text-2xl text-slate-300 font-semibold"> / 400</span>
          </div>
          <p className="text-xs text-slate-300">
            Time used: {fmtTime(timeUsedSec)} · Your Readiness Tracker &amp; Weak-Topic Coach have
            been updated automatically.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {breakdown.map((b) => (
            <div
              key={b.sid}
              className="rounded-xl border border-[#CBD5E1] bg-white p-5 flex items-center justify-between"
            >
              <div>
                <div className="font-display text-base font-bold text-[#0B1F3A]">{b.name}</div>
                <div className="text-xs text-[#64748B]">
                  {b.correct} correct out of {b.total} questions
                </div>
              </div>
              <div className="text-right">
                <div className="font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                  {b.scaled}
                  <span className="text-xs font-semibold text-[#64748B]">/100</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-3 justify-center">
          <button
            type="button"
            onClick={startMock}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-5 py-2.5 text-sm font-bold text-[#0B1F3A] hover:bg-[#F6F8FB]"
          >
            <RotateCcw className="h-4 w-4" /> Retake Mock
          </button>
          <button
            type="button"
            onClick={onExit}
            className="rounded-xl bg-[#0B1F3A] px-6 py-2.5 text-sm font-bold text-[#FDE047] hover:bg-[#132E54]"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  // LIVE EXAM ROOM
  const activeQuestions = paperBySubject[activeSubj] || [];
  const currentQ = activeQuestions[activeIdx];
  const totalAnswered = selectedIds.reduce(
    (sum, sid) => sum + (paperBySubject[sid] || []).filter((q) => Boolean(answers[q.id])).length,
    0
  );
  const totalQuestionsAll = selectedIds.reduce(
    (sum, sid) => sum + (paperBySubject[sid] || []).length,
    0
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 space-y-4">
      {/* Top Sticky Exam Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1E3A5F] bg-[#0B1F3A] px-4 py-3 text-white">
        <div className="flex flex-wrap items-center gap-1.5">
          {selectedIds.map((sid) => {
            const qs = paperBySubject[sid] || [];
            const ansCount = qs.filter((q) => Boolean(answers[q.id])).length;
            const isAct = sid === activeSubj;
            return (
              <button
                key={sid}
                type="button"
                onClick={() => {
                  setActiveSubj(sid);
                  setActiveIdx(0);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  isAct
                    ? 'bg-[#D4A017] text-[#071529]'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {getSubjName(sid).split(' ')[0]} ({ansCount}/{qs.length})
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5">
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-sm font-extrabold tabular-nums ${
              timeLeftSec < 600 ? 'bg-red-600 text-white' : 'bg-white/10 text-[#FDE047]'
            }`}
          >
            <Clock className="h-4 w-4" />
            {fmtTime(timeLeftSec)}
          </div>
          <button
            type="button"
            onClick={() => setCalcOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
          >
            <Calculator className="h-4 w-4" /> Calc
          </button>
          <button
            type="button"
            onClick={() => setShowConfirmSubmit(true)}
            className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
          >
            Submit Exam
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
        {/* Question Area */}
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 space-y-5">
          {!currentQ ? (
            <div className="py-10 text-center text-sm text-[#64748B]">
              No approved questions are uploaded for {getSubjName(activeSubj)} yet. Switch to another
              subject tab above to continue.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <div className="text-xs font-bold text-[#0B1F3A]">
                  {getSubjName(activeSubj)} · Question {activeIdx + 1} of {activeQuestions.length}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setFlagged((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))
                  }
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                    flagged[currentQ.id]
                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                      : 'border border-[#CBD5E1] text-[#475569] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  {flagged[currentQ.id] ? 'Flagged' : 'Flag'}
                </button>
              </div>

              <div className="text-base font-semibold leading-relaxed text-[#0B1F3A]">
                <MathText text={currentQ.text} />
              </div>

              {currentQ.imageUrl && (
                <img
                  src={currentQ.imageUrl}
                  alt="Question diagram"
                  loading="lazy"
                  decoding="async"
                  className="max-h-72 w-auto max-w-full rounded-xl border border-[#CBD5E1] bg-white object-contain p-2"
                />
              )}

              <div className="space-y-2.5">
                {OPTION_KEYS.map((key) => {
                  const selected = answers[currentQ.id] === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setAnswers((prev) => ({ ...prev, [currentQ.id]: key }))}
                      className={`w-full flex items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                        selected
                          ? 'border-[#0B1F3A] bg-[#EEF2F7] text-[#0B1F3A] font-semibold'
                          : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          selected
                            ? 'bg-[#0B1F3A] text-[#FDE047]'
                            : 'bg-[#F1F5F9] text-[#0B1F3A]'
                        }`}
                      >
                        {key}
                      </span>
                      <span className="mt-0.5 flex-1">
                        <MathText text={currentQ.options[key]} />
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-4">
                <button
                  type="button"
                  disabled={activeIdx === 0}
                  onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] px-4 py-2 text-xs font-bold text-[#0B1F3A] disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </button>
                <button
                  type="button"
                  disabled={activeIdx >= activeQuestions.length - 1}
                  onClick={() => setActiveIdx((i) => Math.min(activeQuestions.length - 1, i + 1))}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] disabled:opacity-40"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Question Navigator Grid */}
        <aside className="rounded-2xl border border-[#CBD5E1] bg-white p-4 space-y-3 h-fit">
          <div className="text-xs font-bold uppercase text-[#475569]">
            {getSubjName(activeSubj).split(' ')[0]} Grid
          </div>
          <div className="grid grid-cols-5 gap-1.5 max-h-80 overflow-y-auto">
            {activeQuestions.map((q, idx) => {
              const isCurr = idx === activeIdx;
              const isAns = Boolean(answers[q.id]);
              const isFlag = Boolean(flagged[q.id]);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`h-8 rounded-md text-xs font-mono font-bold transition ${
                    isCurr
                      ? 'ring-2 ring-[#0B1F3A] bg-[#FEF9C3] text-[#0B1F3A]'
                      : isFlag
                      ? 'bg-amber-400 text-[#0B1F3A]'
                      : isAns
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#F1F5F9] text-[#475569]'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
          <div className="text-[11px] text-[#64748B] pt-2 border-t border-[#E2E8F0]">
            Overall answered: <strong className="text-[#0B1F3A]">{totalAnswered}</strong> /{' '}
            {totalQuestionsAll}
          </div>
        </aside>
      </div>

      {calcOpen && <ScientificCalculator onClose={() => setCalcOpen(false)} />}

      {showConfirmSubmit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 space-y-3">
            <h3 className="font-display text-lg font-bold text-[#0B1F3A]">Submit Full Mock Exam?</h3>
            <p className="text-xs text-[#475569]">
              You have answered <strong>{totalAnswered}</strong> out of{' '}
              <strong>{totalQuestionsAll}</strong> questions across your 4 subjects.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmSubmit(false)}
                className="rounded-lg border border-[#CBD5E1] px-4 py-2 text-xs font-semibold text-[#0B1F3A]"
              >
                Keep Working
              </button>
              <button
                type="button"
                onClick={finishMock}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Submit &amp; See /400 Score
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
