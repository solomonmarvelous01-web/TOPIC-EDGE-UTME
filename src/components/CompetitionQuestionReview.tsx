import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Edit3,
  Loader2,
  RefreshCw,
  Save,
  Search,
  X,
} from 'lucide-react';
import type {
  CompetitionQuestion,
  CompetitionRound,
  OptionKey,
  Question,
  SubjectId,
} from '../types';
import {
  ALL_COMPETITION_SUBJECTS,
  formatSubjectFull,
  formatSubjectShort,
} from '../utils/competitionLogic';
import { isJambNovelQuestion } from '../utils/topicEdgeLogic';
import { isSupabaseConfigured, supabaseUpsertQuestion } from '../lib/supabase';

interface CompetitionQuestionReviewProps {
  round: CompetitionRound;
  allQuestions: Question[];
  isAutoPrepared: boolean;
  onSaveUpdatedPool: (
    updatedPool: CompetitionQuestion[],
    message?: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D'];

export function CompetitionQuestionReview({
  round,
  allQuestions,
  isAutoPrepared,
  onSaveUpdatedPool,
}: CompetitionQuestionReviewProps) {
  const [subjectTab, setSubjectTab] = useState<'all' | SubjectId>('all');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editOptions, setEditOptions] = useState<Record<OptionKey, string>>({
    A: '',
    B: '',
    C: '',
    D: '',
  });
  const [editCorrect, setEditCorrect] = useState<OptionKey>('A');
  const [editExplanation, setEditExplanation] = useState('');
  const [syncToBank, setSyncToBank] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const counts = useMemo(() => {
    const bySubj: Record<SubjectId, number> = {
      english: 0,
      biology: 0,
      chemistry: 0,
      physics: 0,
      mathematics: 0,
    };
    let engNovel = 0;
    let engVerified = 0;
    for (const q of round.subjectPool) {
      bySubj[q.subjectId] = (bySubj[q.subjectId] || 0) + 1;
      if (q.subjectId === 'english') {
        if (q.sourceType === 'jamb_novel') engNovel += 1;
        else engVerified += 1;
      }
    }
    return { bySubj, engNovel, engVerified, total: round.subjectPool.length };
  }, [round.subjectPool]);

  const filteredQuestions = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return round.subjectPool.filter((q) => {
      if (subjectTab !== 'all' && q.subjectId !== subjectTab) return false;
      if (!needle) return true;
      const hay = `${q.text} ${q.options.A} ${q.options.B} ${q.options.C} ${q.options.D} ${q.examYear || ''} ${q.explanation || ''}`.toLowerCase();
      return hay.includes(needle);
    });
  }, [round.subjectPool, subjectTab, search]);

  const startEdit = (q: CompetitionQuestion) => {
    setEditingId(q.id);
    setEditText(q.text);
    setEditOptions({ ...q.options });
    setEditCorrect(q.correctAnswer);
    setEditExplanation(q.explanation || '');
    setSyncToBank(isSupabaseConfigured);
    setFeedback(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setFeedback(null);
  };

  const handleSaveEdit = async (original: CompetitionQuestion) => {
    const cleanText = editText.trim();
    if (cleanText.length < 5) {
      setFeedback({ kind: 'err', text: 'Question text cannot be empty.' });
      return;
    }
    setBusyId(original.id);
    setFeedback(null);
    const updatedQ: CompetitionQuestion = {
      ...original,
      text: cleanText,
      options: {
        A: editOptions.A.trim(),
        B: editOptions.B.trim(),
        C: editOptions.C.trim(),
        D: editOptions.D.trim(),
      },
      correctAnswer: editCorrect,
      explanation: editExplanation.trim(),
    };

    const nextPool = round.subjectPool.map((item) =>
      item.id === original.id ? updatedQ : item
    );

    const res = await onSaveUpdatedPool(
      nextPool,
      `Saved correction to ${formatSubjectFull(original.subjectId)} question and locked the pool for ${round.weekLabel}.`
    );

    if (res.ok && syncToBank && isSupabaseConfigured) {
      const bankMatch = allQuestions.find((bq) => bq.id === original.id);
      if (bankMatch) {
        await supabaseUpsertQuestion({
          ...bankMatch,
          text: updatedQ.text,
          options: updatedQ.options,
          correctAnswer: updatedQ.correctAnswer,
          explanation: updatedQ.explanation,
        }).catch(() => {});
      }
    }

    setBusyId(null);
    if (res.ok) {
      setEditingId(null);
      setFeedback({
        kind: 'ok',
        text: syncToBank && isSupabaseConfigured
          ? 'Saved to this Saturday’s competition & updated in the main question bank.'
          : 'Saved correction to this Saturday’s competition.',
      });
    } else {
      setFeedback({ kind: 'err', text: res.error || 'Could not save correction.' });
    }
  };

  const handleSwapQuestion = async (original: CompetitionQuestion) => {
    setBusyId(original.id);
    setFeedback(null);
    const usedIds = new Set(round.subjectPool.map((q) => q.id));
    const wantsNovel = original.subjectId === 'english' && original.sourceType === 'jamb_novel';

    const candidates = allQuestions.filter((q) => {
      if (q.status !== 'approved' || q.subjectId !== original.subjectId) return false;
      if (usedIds.has(q.id)) return false;
      if (original.subjectId === 'english') {
        const isNov = isJambNovelQuestion(q);
        return wantsNovel ? isNov : !isNov && q.sourceType === 'past_verified';
      }
      return q.sourceType === 'past_verified';
    });

    if (candidates.length === 0) {
      setBusyId(null);
      setFeedback({
        kind: 'err',
        text: wantsNovel
          ? 'No other unused Wounds to Wings novel questions found in your bank.'
          : `No other unused verified ${formatSubjectFull(original.subjectId)} questions found in your bank.`,
      });
      return;
    }

    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    const replacement: CompetitionQuestion = {
      id: pick.id,
      subjectId: pick.subjectId,
      text: pick.text,
      options: { ...pick.options },
      correctAnswer: pick.correctAnswer,
      explanation: pick.explanation || '',
      sourceType: wantsNovel ? 'jamb_novel' : 'past_verified',
      examYear: pick.examYear,
    };

    const nextPool = round.subjectPool.map((item) =>
      item.id === original.id ? replacement : item
    );
    const res = await onSaveUpdatedPool(
      nextPool,
      `Swapped a ${formatSubjectFull(original.subjectId)} question and locked the updated pool.`
    );
    setBusyId(null);
    if (res.ok) {
      setFeedback({
        kind: 'ok',
        text: `Swapped in a fresh verified ${formatSubjectFull(original.subjectId)} question.`,
      });
    } else {
      setFeedback({ kind: 'err', text: res.error || 'Could not swap question.' });
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-white/15 bg-slate-800/90 p-3.5 text-slate-100">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
            <BookOpen className="h-3.5 w-3.5" />
            Pre-Competition Review &amp; Corrections ({counts.total} Questions)
          </div>
          <p className="mt-0.5 text-[11px] text-slate-300">
            Inspect every question before Saturday ({round.weekLabel}) — English:{' '}
            <strong>{counts.engVerified} Verified</strong> +{' '}
            <strong>{counts.engNovel} Wounds to Wings</strong> · Sciences/Math: 100% Verified JAMB.
            {isAutoPrepared ? ' Any edit or swap automatically locks this week’s pool.' : ''}
          </p>
        </div>
      </div>

      {/* Subject filter tabs */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSubjectTab('all')}
          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
            subjectTab === 'all'
              ? 'bg-amber-400 text-slate-950'
              : 'bg-white/10 text-slate-200 hover:bg-white/20'
          }`}
        >
          All ({counts.total})
        </button>
        {ALL_COMPETITION_SUBJECTS.map((sid) => (
          <button
            key={sid}
            type="button"
            onClick={() => setSubjectTab(sid)}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold capitalize transition ${
              subjectTab === sid
                ? 'bg-amber-400 text-slate-950'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            {sid === 'english'
              ? `English (${counts.engVerified}+${counts.engNovel})`
              : `${sid} (${counts.bySubj[sid]})`}
          </button>
        ))}
      </div>

      {/* Search bar */}
      <div className="relative mt-2.5">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search question text, option, or year..."
          className="w-full rounded-lg border border-white/15 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
        />
      </div>

      {feedback && (
        <div
          className={`mt-2.5 rounded-lg px-3 py-2 text-[11px] font-semibold ${
            feedback.kind === 'ok'
              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
              : 'bg-red-500/20 text-red-200 border border-red-400/30'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Question list */}
      <div className="mt-3 max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
        {filteredQuestions.length === 0 ? (
          <p className="rounded-lg bg-slate-900/70 p-4 text-center text-xs text-slate-400">
            No questions match this filter.
          </p>
        ) : (
          filteredQuestions.map((q, idx) => {
            const isEditing = editingId === q.id;
            const isBusy = busyId === q.id;
            return (
              <div
                key={q.id}
                className="rounded-xl border border-white/10 bg-slate-900/90 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                      #{idx + 1} · {formatSubjectShort(q.subjectId)}
                    </span>
                    {q.sourceType === 'jamb_novel' ? (
                      <span className="rounded bg-violet-500/25 px-1.5 py-0.5 text-[10px] font-bold text-violet-200">
                        Wounds to Wings Novel
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                        Verified JAMB {q.examYear ? `(${q.examYear})` : ''}
                      </span>
                    )}
                    <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                      Ans: {q.correctAnswer}
                    </span>
                  </div>
                  {!isEditing && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => startEdit(q)}
                        className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[10px] font-bold text-white hover:bg-white/20 disabled:opacity-50"
                      >
                        <Edit3 className="h-3 w-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSwapQuestion(q)}
                        className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[10px] font-bold text-amber-300 hover:bg-white/20 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        Swap
                      </button>
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="mt-2.5 space-y-2">
                    <textarea
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      rows={3}
                      className="w-full rounded-lg border border-white/20 bg-slate-950 p-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {OPTION_KEYS.map((key) => (
                        <div key={key} className="flex items-center gap-1.5">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-bold ${
                              editCorrect === key
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-white/10 text-slate-300'
                            }`}
                          >
                            {key}
                          </span>
                          <input
                            type="text"
                            value={editOptions[key]}
                            onChange={(e) =>
                              setEditOptions((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            className="flex-1 rounded-md border border-white/20 bg-slate-950 px-2 py-1 text-xs text-white focus:border-amber-400 focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                        Correct answer:
                        <select
                          value={editCorrect}
                          onChange={(e) => setEditCorrect(e.target.value as OptionKey)}
                          className="rounded-md border border-white/20 bg-slate-950 px-2 py-1 text-xs font-bold text-emerald-300 focus:border-amber-400 focus:outline-none"
                        >
                          {OPTION_KEYS.map((key) => (
                            <option key={key} value={key}>
                              Option {key}
                            </option>
                          ))}
                        </select>
                      </label>
                      {isSupabaseConfigured && (
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                          <input
                            type="checkbox"
                            checked={syncToBank}
                            onChange={(e) => setSyncToBank(e.target.checked)}
                            className="rounded border-white/30"
                          />
                          Also update main question bank
                        </label>
                      )}
                    </div>
                    <textarea
                      value={editExplanation}
                      onChange={(e) => setEditExplanation(e.target.value)}
                      rows={2}
                      placeholder="Short explanation (optional)"
                      className="w-full rounded-lg border border-white/20 bg-slate-950 p-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveEdit(q)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        Save Correction
                      </button>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/20"
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2">
                    <p className="leading-relaxed text-slate-100">{q.text}</p>
                    <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                      {OPTION_KEYS.map((key) => {
                        const isRight = q.correctAnswer === key;
                        return (
                          <div
                            key={key}
                            className={`flex items-start gap-1.5 rounded-md px-2 py-1 text-[11px] ${
                              isRight
                                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 font-semibold'
                                : 'bg-white/5 text-slate-300'
                            }`}
                          >
                            <span className="font-bold shrink-0">{key}.</span>
                            <span className="flex-1">{q.options[key]}</span>
                            {isRight && (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-300 mt-0.5" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {q.explanation && (
                      <p className="mt-1.5 rounded-md bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-300">
                        <strong className="text-slate-200">Explanation:</strong> {q.explanation}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
