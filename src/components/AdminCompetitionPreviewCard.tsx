import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { CompetitionQuestion, CompetitionRound, Question } from '../types';
import {
  COMPETITION_ENGLISH_COUNT,
  COMPETITION_ENGLISH_NOVEL_COUNT,
  COMPETITION_ENGLISH_VERIFIED_COUNT,
  COMPETITION_NO_REPEAT_WEEKS,
  buildAutoWeeklyCompetitionRound,
  getSaturdayRoundId,
  getSaturdayWindowStatus,
  isRoundForCurrentSaturday,
} from '../utils/competitionLogic';
import { saveCompetitionRound, subscribeCompetitionRounds } from '../lib/firebase';
import { CompetitionQuestionReview } from './CompetitionQuestionReview';

interface AdminCompetitionPreviewCardProps {
  questions: Question[];
  hasCompetitionGroup: boolean;
  isCreatingGroup: boolean;
  onCreateGroup?: () => Promise<void>;
  onOpenCompetitionHub?: () => void;
  onBanner?: (msg: string) => void;
}

export function AdminCompetitionPreviewCard({
  questions,
  hasCompetitionGroup,
  isCreatingGroup,
  onCreateGroup,
  onOpenCompetitionHub,
  onBanner,
}: AdminCompetitionPreviewCardProps) {
  const [rounds, setRounds] = useState<CompetitionRound[]>([]);
  const [roundsLoaded, setRoundsLoaded] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const autoSavedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const unsub = subscribeCompetitionRounds((list) => {
      setRounds(list);
      setRoundsLoaded(true);
    });
    return () => unsub();
  }, []);

  const saturdayWindow = useMemo(() => getSaturdayWindowStatus(Date.now()), []);
  const currentSatId = useMemo(
    () => getSaturdayRoundId(saturdayWindow.opensAtMs),
    [saturdayWindow.opensAtMs]
  );

  const recentRoundQuestionIds = useMemo(() => {
    const pastRounds = rounds
      .filter((r) => r.id !== currentSatId && !isRoundForCurrentSaturday(r, saturdayWindow.opensAtMs))
      .sort((a, b) => b.startsAt - a.startsAt)
      .slice(0, COMPETITION_NO_REPEAT_WEEKS);
    const ids = new Set<string>();
    for (const r of pastRounds) {
      for (const q of r.subjectPool) ids.add(q.id);
    }
    return Array.from(ids);
  }, [rounds, currentSatId, saturdayWindow.opensAtMs]);

  const preparedRound = useMemo(
    () => buildAutoWeeklyCompetitionRound(questions, saturdayWindow.opensAtMs, recentRoundQuestionIds),
    [questions, saturdayWindow.opensAtMs, recentRoundQuestionIds]
  );

  const publishedThisWeek = useMemo(
    () =>
      rounds.find((r) => r.id === currentSatId) ||
      rounds.find((r) => isRoundForCurrentSaturday(r, saturdayWindow.opensAtMs)) ||
      null,
    [rounds, currentSatId, saturdayWindow.opensAtMs]
  );

  const activeRound = publishedThisWeek || preparedRound;
  const isAutoPreparedOnly = Boolean(activeRound && !publishedThisWeek);

  // Automatic zero-click upload: once rounds finish loading, save this Saturday's
  // verified pool to Firestore automatically so the owner never has to click a button!
  useEffect(() => {
    if (!roundsLoaded || !preparedRound || publishedThisWeek) return;
    if (preparedRound.subjectPool.length === 0) return;
    if (autoSavedRef.current.has(preparedRound.id)) return;
    autoSavedRef.current.add(preparedRound.id);

    setSaving(true);
    void saveCompetitionRound({
      id: preparedRound.id,
      title: preparedRound.title,
      weekLabel: preparedRound.weekLabel,
      status: 'active',
      durationMinutes: preparedRound.durationMinutes,
      totalQuestions: preparedRound.totalQuestions,
      englishCount: preparedRound.englishCount || COMPETITION_ENGLISH_COUNT,
      prizeNaira: preparedRound.prizeNaira,
      startsAt: preparedRound.startsAt,
      endsAt: preparedRound.endsAt,
      subjectPool: preparedRound.subjectPool,
    }).then((res) => {
      setSaving(false);
      if (res.ok) {
        setStatusNote(
          `Automatically prepared & uploaded ${preparedRound.subjectPool.length} verified questions for ${preparedRound.weekLabel}.`
        );
      }
    });
  }, [roundsLoaded, preparedRound, publishedThisWeek]);

  const handleSaveUpdatedPool = async (
    updatedPool: CompetitionQuestion[],
    message?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!activeRound) return { ok: false, error: 'No active round yet.' };
    setSaving(true);
    const res = await saveCompetitionRound({
      id: activeRound.id,
      title: activeRound.title,
      weekLabel: activeRound.weekLabel,
      status: activeRound.status,
      durationMinutes: activeRound.durationMinutes,
      totalQuestions: activeRound.totalQuestions,
      englishCount: activeRound.englishCount,
      prizeNaira: activeRound.prizeNaira,
      startsAt: activeRound.startsAt,
      endsAt: activeRound.endsAt,
      subjectPool: updatedPool,
    });
    setSaving(false);
    if (res.ok && message) {
      setStatusNote(message);
      onBanner?.(message);
    }
    return res;
  };

  return (
    <div className="rounded-2xl border-2 border-amber-400 bg-gradient-to-r from-[#0B1F3A] via-[#132E54] to-[#0B1F3A] p-5 text-white space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-400/60 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              {hasCompetitionGroup ? '3★ Official · Competition Live' : 'Weekly Competition Setup'}
            </span>
            {activeRound && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                {publishedThisWeek
                  ? `Auto-Uploaded · ${activeRound.weekLabel}`
                  : `Auto-Prepared · ${activeRound.weekLabel}`}
              </span>
            )}
          </div>
          <h2 className="font-display text-xl font-extrabold">
            TopicEdge Competition — Weekly Saturday Contest (₦200 Airtime)
          </h2>
          <p className="text-xs text-slate-200 leading-relaxed">
            Questions upload <strong>automatically every week</strong> with zero manual button clicking —{' '}
            <strong>4 subjects per contestant (100 Qs)</strong>: English ({COMPETITION_ENGLISH_VERIFIED_COUNT} Verified JAMB +{' '}
            {COMPETITION_ENGLISH_NOVEL_COUNT} <em>Wounds to Wings</em> novel) + 3 other chosen subjects (20 Verified each), rotating fresh for 4+ weeks with strictly 1 attempt per student.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeRound && (
            <button
              type="button"
              onClick={() => setShowReview((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                showReview
                  ? 'bg-sky-300 text-[#0B1F3A]'
                  : 'bg-sky-500 text-white hover:bg-sky-400'
              }`}
            >
              {saving ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              {showReview
                ? 'Hide Pre-Day Review'
                : `Review Questions (${activeRound.subjectPool.length})`}
            </button>
          )}
          {!hasCompetitionGroup && onCreateGroup && (
            <button
              type="button"
              disabled={isCreatingGroup}
              onClick={() => void onCreateGroup()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-[#0B1F3A] hover:bg-amber-300 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {isCreatingGroup ? 'Creating…' : 'Create Competition Group'}
            </button>
          )}
          {hasCompetitionGroup && onOpenCompetitionHub && (
            <button
              type="button"
              onClick={onOpenCompetitionHub}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-[#0B1F3A] hover:bg-amber-300"
            >
              Open Competition Hub <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {statusNote && (
        <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200">
          {statusNote}
        </div>
      )}

      {showReview && activeRound && (
        <CompetitionQuestionReview
          round={activeRound}
          allQuestions={questions}
          isAutoPrepared={isAutoPreparedOnly}
          onSaveUpdatedPool={handleSaveUpdatedPool}
        />
      )}
    </div>
  );
}
