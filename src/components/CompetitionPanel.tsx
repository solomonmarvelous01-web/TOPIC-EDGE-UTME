import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  Gift,
  Grid,
  Loader2,
  Lock,
  Pause,
  Phone,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
  Volume2,
} from 'lucide-react';
import type {
  CompetitionEntry,
  CompetitionQuestion,
  CompetitionRound,
  CompetitionWinner,
  OptionKey,
  Question,
  SubjectId,
  UserProfile,
} from '../types';
import { auth } from '../lib/firebase';
import { soundEngine } from '../lib/audio';
import {
  markCompetitionPrizePaid,
  saveCompetitionRound,
  submitCompetitionEntry,
  subscribeCompetitionEntries,
  updateCompetitionStatus,
  updateCompetitionWinner,
} from '../lib/firebase';
import {
  ALL_COMPETITION_SUBJECTS,
  COMPETITION_DURATION_MINUTES,
  COMPETITION_DURATION_SECONDS,
  COMPETITION_ENGLISH_COUNT,
  COMPETITION_ENGLISH_NOVEL_COUNT,
  COMPETITION_ENGLISH_VERIFIED_COUNT,
  COMPETITION_NO_REPEAT_WEEKS,
  COMPETITION_OTHER_SUBJECT_COUNT,
  COMPETITION_PRIZE_NAIRA,
  COMPETITION_QUESTION_SECONDS,
  COMPETITION_TOTAL_QUESTIONS,
  ELECTIVE_COMPETITION_SUBJECTS,
  buildAutoWeeklyCompetitionRound,
  buildDefaultCompetitionSubjects,
  buildWeeklyQuizQuestions,
  formatCompetitionWeekLabel,
  formatMmSs,
  formatSubjectFull,
  formatSubjectShort,
  getNextSaturdayTimestamp,
  getPreviousSaturdayRoundId,
  getSaturdayRoundId,
  getSaturdayWindowStatus,
  getSubjectQuestionAllocation,
  isCompetitionElectiveLocked,
  isRoundForCurrentSaturday,
  maskPhoneNumber,
  normalizeCompetitionSubjects,
  scoreCompetitionAttempt,
  shuffleQuestionsForStudent,
  sortLeaderboardEntries,
  type CompetitionScoreResult,
} from '../utils/competitionLogic';
import {
  DEFAULT_COMPETITION_THRESHOLDS,
  type CompetitionAnalyticsThresholds,
} from '../utils/competitionLogic';
import {
  isSupabaseConfigured,
  subscribeSupabaseCompetitionScores,
  supabaseFetchCompetitionThresholds,
  supabaseHasSubmittedCompetitionScore,
  supabaseSubmitCompetitionScore,
  supabaseUpdateWinnerPhone,
  type SupabaseCompetitionEntry,
} from '../lib/supabase';
import { isValidPhoneNumber, normalizePhoneNumber } from '../utils/jambReadiness';
import { isJambNovelQuestion } from '../utils/topicEdgeLogic';
import { CompetitionPieChart } from './CompetitionPieChart';
import { CompetitionQuestionReview } from './CompetitionQuestionReview';

interface CompetitionPanelProps {
  user: UserProfile | null;
  isAdmin: boolean;
  isCloudSignedIn: boolean;
  rounds: CompetitionRound[];
  allQuestions: Question[];
  cloudUsers?: UserProfile[];
  unlockedSubjectIds?: Set<SubjectId>;
  onRequireSignIn?: () => void;
  onGoPricing?: () => void;
}

function getInitials(name: string): string {
  const parts = String(name || 'S').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'ST';
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, targetMs - nowMs);
  const days = Math.floor(diff / (24 * 60 * 60 * 1000));
  const hours = Math.floor((diff % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  const mins = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000));
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  return `${hours}h ${mins}m`;
}

export function WinnerVoicePlayer({
  voiceUrl,
  durationSec,
  transcript,
  winnerName,
}: {
  voiceUrl?: string;
  durationSec?: number;
  transcript?: string;
  winnerName?: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const preferredVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const [playing, setPlaying] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [progress, setProgress] = useState(0);
  const [audioFailed, setAudioFailed] = useState(false);

  const fallbackText =
    transcript ||
    `Congratulations${winnerName ? `, ${winnerName}` : ''}! You are the TopicEdge UTME Weekly Champion! Well done and keep studying hard for JAMB success!`;

  // Pre-warm speech synthesis voices on mount so speaking starts instantaneously on click
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const pickVoice = () => {
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return;
      preferredVoiceRef.current =
        voices.find((v) => v.lang.toLowerCase() === 'en-ng') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en-gb')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
        voices[0];
    };
    pickVoice();
    window.speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', pickVoice);
      window.speechSynthesis.cancel();
    };
  }, []);

  const playSpokenInstant = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      soundEngine.playCash();
      setPlaying(false);
      setProgress(100);
      return;
    }
    try {
      const synth = window.speechSynthesis;
      if (synth.speaking || synth.pending) synth.cancel();
      const utter = new SpeechSynthesisUtterance(fallbackText);
      if (preferredVoiceRef.current) utter.voice = preferredVoiceRef.current;
      utter.rate = 1.0;
      utter.pitch = 1.0;
      utter.lang = preferredVoiceRef.current?.lang || 'en-NG';
      utter.onstart = () => {
        setPlaying(true);
        setProgress(20);
      };
      utter.onboundary = () => setProgress((p) => Math.min(92, p + 8));
      utter.onend = () => {
        setPlaying(false);
        setProgress(100);
      };
      utter.onerror = () => {
        setPlaying(false);
      };
      // Speak synchronously inside the click gesture for zero lag
      synth.speak(utter);
      setPlaying(true);
      setProgress(15);
    } catch {
      soundEngine.playCash();
      setPlaying(false);
    }
  };

  const togglePlay = () => {
    if (playing) {
      if (audioRef.current) audioRef.current.pause();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setPlaying(false);
      return;
    }
    // If real audio is already buffered, play it instantaneously; otherwise speak immediately!
    if (voiceUrl && !audioFailed && audioRef.current && audioRef.current.readyState >= 2) {
      audioRef.current.currentTime = 0;
      const playPromise = audioRef.current.play();
      setPlaying(true);
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          setAudioFailed(true);
          playSpokenInstant();
        });
      }
      return;
    }
    playSpokenInstant();
  };

  return (
    <div className="mt-3 rounded-xl border border-amber-300/60 bg-white/95 p-3 shadow-sm">
      {voiceUrl && !audioFailed && (
        <audio
          ref={audioRef}
          src={voiceUrl}
          preload="auto"
          onError={() => setAudioFailed(true)}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (el.duration && Number.isFinite(el.duration)) {
              setProgress(Math.min(100, Math.round((el.currentTime / el.duration) * 100)));
            }
          }}
          onEnded={() => {
            setPlaying(false);
            setProgress(100);
          }}
          onPause={() => setPlaying(false)}
          onPlay={() => setPlaying(true)}
        />
      )}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500 text-slate-950 shadow-sm transition hover:bg-amber-400 active:scale-95"
          aria-label={playing ? 'Pause winner congratulatory voice note' : 'Play winner congratulatory voice note'}
        >
          {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current pl-0.5" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Volume2 className="h-3.5 w-3.5 text-amber-600" />
              Champion Congratulatory Voice Note
            </span>
            <span className="shrink-0 text-[11px] font-medium text-slate-500">
              {durationSec ? formatMmSs(durationSec) : 'Play Voice'}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-amber-100">
            <div
              className="h-full rounded-full bg-amber-500 transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
      <div className="mt-2">
        <button
          type="button"
          onClick={() => setShowTranscript((v) => !v)}
          className="text-[11px] font-semibold text-amber-700 underline-offset-2 hover:underline"
        >
          {showTranscript ? 'Hide message text' : 'Read message text'}
        </button>
        {showTranscript && (
          <p className="mt-1.5 rounded-lg bg-amber-50 p-2.5 text-xs leading-relaxed text-slate-700">
            “{fallbackText}”
          </p>
        )}
      </div>
    </div>
  );
}

export function CompetitionPanel({
  user,
  isAdmin,
  isCloudSignedIn,
  rounds,
  allQuestions,
  cloudUsers = [],
  unlockedSubjectIds,
  onRequireSignIn,
  onGoPricing,
}: CompetitionPanelProps) {
  // Live 1-second countdown tick for Saturday 12:00 AM – 11:59 PM WAT window (zero Firestore polling!)
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(t);
  }, []);
  const saturdayWindow = useMemo(() => getSaturdayWindowStatus(nowMs), [nowMs]);
  const currentSatId = useMemo(() => getSaturdayRoundId(saturdayWindow.opensAtMs), [saturdayWindow.opensAtMs]);
  // Gather question IDs from the last 4 weeks of saved rounds (full month) so questions
  // never repeat within a month and continue advancing into unseen questions across the whole bank.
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

  // Auto-prepared, deterministically shuffled weekly round for THIS Saturday.
  // Deals disjoint weekly slices so Weeks 1–4+ (and beyond until the whole bank is used) never repeat.
  const preparedWeeklyRound = useMemo(
    () => buildAutoWeeklyCompetitionRound(allQuestions, saturdayWindow.opensAtMs, recentRoundQuestionIds),
    [allQuestions, saturdayWindow.opensAtMs, recentRoundQuestionIds]
  );

  // Prefer a manually published/saved round matching THIS exact Saturday ID first, then any active round in this week's window;
  // otherwise automatically serve preparedWeeklyRound so Competition is never blank.
  const publishedThisWeekRound = useMemo(
    () =>
      rounds.find((r) => r.id === currentSatId) ||
      rounds.find((r) => isRoundForCurrentSaturday(r, saturdayWindow.opensAtMs)) ||
      null,
    [rounds, currentSatId, saturdayWindow.opensAtMs]
  );

  const activeRound = publishedThisWeekRound || preparedWeeklyRound;

  // Automatic zero-click upload: when the owner opens the hub before/on Saturday and this
  // week's verified pool isn't in Firestore yet, save it automatically with no button click.
  const autoUploadedSatRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!isAdmin || !isCloudSignedIn || !preparedWeeklyRound || publishedThisWeekRound) return;
    if (preparedWeeklyRound.subjectPool.length === 0) return;
    if (autoUploadedSatRef.current.has(preparedWeeklyRound.id)) return;
    autoUploadedSatRef.current.add(preparedWeeklyRound.id);
    void saveCompetitionRound({
      id: preparedWeeklyRound.id,
      title: preparedWeeklyRound.title,
      weekLabel: preparedWeeklyRound.weekLabel,
      status: 'active',
      durationMinutes: preparedWeeklyRound.durationMinutes,
      totalQuestions: preparedWeeklyRound.totalQuestions,
      englishCount: preparedWeeklyRound.englishCount,
      prizeNaira: preparedWeeklyRound.prizeNaira,
      startsAt: preparedWeeklyRound.startsAt,
      endsAt: preparedWeeklyRound.endsAt,
      subjectPool: preparedWeeklyRound.subjectPool,
    });
  }, [isAdmin, isCloudSignedIn, preparedWeeklyRound, publishedThisWeekRound]);

  // Latest crowned winner across rounds (for spotlight card)
  const latestWinnerRound = useMemo(() => {
    return rounds.find((r) => r.winner && r.winner.uid) || null;
  }, [rounds]);

  const [selectedRoundId, setSelectedRoundId] = useState<string>('');
  useEffect(() => {
    if (!activeRound) return;
    const isKnownPast = Boolean(selectedRoundId && rounds.some((r) => r.id === selectedRoundId));
    if (!selectedRoundId || (!isKnownPast && selectedRoundId !== activeRound.id)) {
      setSelectedRoundId(activeRound.id);
    }
  }, [activeRound, rounds, selectedRoundId]);

  const currentRound = useMemo(() => {
    if (selectedRoundId) {
      if (activeRound && activeRound.id === selectedRoundId) return activeRound;
      const found = rounds.find((r) => r.id === selectedRoundId);
      if (found) return found;
    }
    return activeRound;
  }, [rounds, selectedRoundId, activeRound]);

  const isAutoPreparedRound = Boolean(
    currentRound && !rounds.some((r) => r.id === currentRound.id)
  );

  // Live leaderboard subscription (Supabase Realtime + Firestore combined)
  const [fbEntries, setFbEntries] = useState<CompetitionEntry[]>([]);
  const [sbEntries, setSbEntries] = useState<SupabaseCompetitionEntry[]>([]);
  useEffect(() => {
    if (!currentRound?.id || !isCloudSignedIn) {
      setFbEntries([]);
      return;
    }
    const unsub = subscribeCompetitionEntries(currentRound.id, (list) => {
      setFbEntries(list);
    });
    return () => unsub();
  }, [currentRound?.id, isCloudSignedIn]);

  useEffect(() => {
    if (!currentRound?.id || !isSupabaseConfigured) {
      setSbEntries([]);
      return;
    }
    const unsub = subscribeSupabaseCompetitionScores(currentRound.id, (list) => {
      setSbEntries(list);
    });
    return () => unsub();
  }, [currentRound?.id]);

  const entries = useMemo(() => {
    const byUid = new Map<string, SupabaseCompetitionEntry>();
    for (const e of fbEntries) byUid.set(e.uid, e);
    for (const e of sbEntries) byUid.set(e.uid, e);
    return sortLeaderboardEntries(Array.from(byUid.values()));
  }, [fbEntries, sbEntries]);

  const [thresholds, setThresholds] = useState<CompetitionAnalyticsThresholds>(
    DEFAULT_COMPETITION_THRESHOLDS
  );
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    void supabaseFetchCompetitionThresholds().then((t) => {
      if (!cancelled) setThresholds(t);
    });
    return () => {
      cancelled = true;
    };
  }, [currentRound?.id]);

  const myEntry = useMemo(
    () => (user ? entries.find((e) => e.uid === user.uid) || null : null),
    [entries, user]
  );

  // Strict one-attempt-per-round lock across localStorage + Supabase + Firestore
  const submitLockKey = currentRound?.id && user?.uid
    ? `topicedge_comp_submitted_${currentRound.id}_${user.uid}`
    : '';
  const [localSubmittedLock, setLocalSubmittedLock] = useState(false);
  const [checkingAttemptLock, setCheckingAttemptLock] = useState(false);

  useEffect(() => {
    if (!submitLockKey) {
      setLocalSubmittedLock(false);
      return;
    }
    try {
      setLocalSubmittedLock(window.localStorage.getItem(submitLockKey) === '1');
    } catch {
      setLocalSubmittedLock(false);
    }
  }, [submitLockKey]);

  useEffect(() => {
    if (myEntry && submitLockKey) {
      setLocalSubmittedLock(true);
      try {
        window.localStorage.setItem(submitLockKey, '1');
      } catch {
        // ignore storage restrictions
      }
    }
  }, [myEntry, submitLockKey]);

  const hasAlreadySubmitted = Boolean(myEntry || localSubmittedLock);

  const unlockedSet = useMemo(
    () => unlockedSubjectIds ?? new Set<SubjectId>(),
    [unlockedSubjectIds]
  );
  const paidElectiveCount = useMemo(
    () => ELECTIVE_COMPETITION_SUBJECTS.filter((s) => unlockedSet.has(s)).length,
    [unlockedSet]
  );
  const paidSubjectsKey = useMemo(
    () => Array.from(unlockedSet).sort().join(','),
    [unlockedSet]
  );

  // Subject selection state: English is ALWAYS general & locked ON (40 Qs); pick 3 of the remaining 4 (20 Qs each)
  const [selectedSubjects, setSelectedSubjects] = useState<SubjectId[]>(() =>
    buildDefaultCompetitionSubjects(unlockedSet, isAdmin)
  );
  const userTouchedSubjectsRef = useRef(false);
  const [subjectHint, setSubjectHint] = useState('');

  useEffect(() => {
    if (userTouchedSubjectsRef.current) return;
    setSelectedSubjects(buildDefaultCompetitionSubjects(unlockedSet, isAdmin));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paidSubjectsKey, isAdmin]);

  const allocation = useMemo(
    () => getSubjectQuestionAllocation(selectedSubjects),
    [selectedSubjects]
  );

  const toggleSubject = (sid: SubjectId) => {
    if (sid === 'english') {
      setSubjectHint('English Language is general and compulsory for every contestant (40 Qs).');
      return;
    }
    if (isCompetitionElectiveLocked(sid, unlockedSet, isAdmin)) {
      setSubjectHint(
        `${formatSubjectFull(sid)} is not in your paid subjects. Pick from your paid subjects or unlock more.`
      );
      return;
    }
    userTouchedSubjectsRef.current = true;
    setSubjectHint('');
    setSelectedSubjects((prev) => {
      const withEnglish = prev.includes('english') ? prev : ['english' as SubjectId, ...prev];
      if (withEnglish.includes(sid)) {
        // Keep English + at least 1 elective while student swaps subjects
        if (withEnglish.length <= 2) return normalizeCompetitionSubjects(withEnglish);
        return normalizeCompetitionSubjects(withEnglish.filter((s) => s !== sid));
      }
      if (withEnglish.length >= 4) {
        // Always keep English locked; replace the last non-English elective that isn't paid (if possible)
        const electives = withEnglish.filter((s) => s !== 'english');
        const unpaidIdx = electives.findIndex((s) => !unlockedSet.has(s));
        const replaceTarget = unpaidIdx >= 0 ? electives[unpaidIdx] : electives[electives.length - 1];
        const next = ['english' as SubjectId, ...electives.filter((s) => s !== replaceTarget), sid];
        return normalizeCompetitionSubjects(next);
      }
      return normalizeCompetitionSubjects([...withEnglish, sid]);
    });
  };

  // Quiz runner state
  const [quizActive, setQuizActive] = useState(false);
  const [quizQuestions, setQuizQuestions] = useState<CompetitionQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, OptionKey>>({});
  const [timeLeftSec, setTimeLeftSec] = useState(COMPETITION_DURATION_SECONDS);
  const [questionTimeLeft, setQuestionTimeLeft] = useState(COMPETITION_QUESTION_SECONDS);
  const [questionLocked, setQuestionLocked] = useState(false);
  const [startedAtMs, setStartedAtMs] = useState(0);
  const [showPalette, setShowPalette] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [lastResult, setLastResult] = useState<CompetitionScoreResult | null>(null);
  const autoSubmittedRef = useRef(false);

  const finishAndSubmitQuiz = async () => {
    if (!currentRound || !user || submitting) return;
    setSubmitting(true);
    setConfirmSubmitOpen(false);
    setSubmitError('');

    const timeUsedSec = Math.max(
      1,
      Math.min(
        COMPETITION_DURATION_SECONDS,
        Math.round((Date.now() - startedAtMs) / 1000)
      )
    );
    const scored = scoreCompetitionAttempt(
      quizQuestions,
      answers,
      selectedSubjects,
      timeUsedSec
    );
    setLastResult(scored);
    setQuizActive(false);

    const entryPayload: CompetitionEntry = {
      uid: user.uid,
      studentName: user.fullName || 'Student',
      studentPhotoUrl: user.photoUrl,
      phoneMasked: maskPhoneNumber(user.whatsapp || ''),
      selectedSubjects: normalizeCompetitionSubjects(selectedSubjects),
      scoreOver400: scored.scoreOver400,
      correct: scored.correct,
      wrong: scored.wrong,
      unanswered: scored.unanswered,
      total: scored.total,
      timeUsedSec: scored.timeUsedSec,
      subjectScores: scored.subjectScores,
      submittedAt: Date.now(),
    };

    let savedAny = false;
    let lastErr = '';

    if (isSupabaseConfigured) {
      const sbRes = await supabaseSubmitCompetitionScore({
        roundId: currentRound.id,
        entry: entryPayload,
        whatsapp: user.whatsapp || '',
      });
      if (sbRes.ok) {
        savedAny = true;
      } else {
        lastErr = sbRes.error || 'Could not save score to Supabase.';
      }
    }

    if (isCloudSignedIn) {
      const fbRes = await submitCompetitionEntry(currentRound.id, {
        uid: entryPayload.uid,
        studentName: entryPayload.studentName,
        studentPhotoUrl: entryPayload.studentPhotoUrl,
        phoneMasked: entryPayload.phoneMasked,
        selectedSubjects: entryPayload.selectedSubjects,
        scoreOver400: entryPayload.scoreOver400,
        correct: entryPayload.correct,
        wrong: entryPayload.wrong,
        unanswered: entryPayload.unanswered,
        total: entryPayload.total,
        timeUsedSec: entryPayload.timeUsedSec,
        subjectScores: entryPayload.subjectScores,
      });
      if (fbRes.ok) {
        savedAny = true;
      } else if (!savedAny) {
        lastErr = fbRes.error || 'Could not save your score to the leaderboard.';
      }
    }

    const scoreSaved = savedAny;
    if (scoreSaved && submitLockKey) {
      setLocalSubmittedLock(true);
      try {
        window.localStorage.setItem(submitLockKey, '1');
      } catch {
        // ignore storage errors
      }
    }

    setSubmitting(false);
    if (!savedAny) {
      setSubmitError(lastErr || 'Could not save your score to the leaderboard.');
    }
  };

  // Quiz countdown timer
  useEffect(() => {
    if (!quizActive) return;
    const timer = setInterval(() => {
      setTimeLeftSec((prev) => {
        if (prev <= 1) {
          if (!autoSubmittedRef.current) {
            autoSubmittedRef.current = true;
            void finishAndSubmitQuiz();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizActive, quizQuestions, answers, startedAtMs, currentRound, user]);

  // Per-question countdown lock (15s exact; locks options at 0s without auto-advancing!)
  useEffect(() => {
    if (!quizActive || questionLocked) return;
    const timer = setInterval(() => {
      setQuestionTimeLeft((prev) => {
        if (prev <= 1) {
          setQuestionLocked(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [quizActive, questionLocked, quizIndex]);

  const goToNextQuestion = () => {
    if (quizIndex >= quizQuestions.length - 1) return;
    setQuizIndex((i) => i + 1);
    setQuestionTimeLeft(COMPETITION_QUESTION_SECONDS);
    setQuestionLocked(false);
    setConfirmSubmitOpen(false);
  };

  const startCompetition = async () => {
    if (!user || (!isCloudSignedIn && !isSupabaseConfigured)) {
      onRequireSignIn?.();
      return;
    }
    if (!currentRound) return;
    if (hasAlreadySubmitted) {
      setSubmitError('You have already submitted for this weekly competition. Only one attempt is allowed — you cannot replay this round.');
      return;
    }
    if (!saturdayWindow.isOpen && !isAdmin) {
      setSubmitError(
        `The weekly competition is strictly open every Saturday from 12:00 AM to 11:59 PM WAT. Opens in ${saturdayWindow.countdownLabel}.`
      );
      return;
    }
    if (selectedSubjects.length !== 4) {
      setSubmitError('Please select 4 subjects total (English Language is included + choose 3 other subjects) to start.');
      return;
    }
    // Live server-side check so a student cannot replay from another tab, cleared cache, or second device
    if (isSupabaseConfigured) {
      setCheckingAttemptLock(true);
      const alreadyInDb = await supabaseHasSubmittedCompetitionScore(currentRound.id, user.uid);
      setCheckingAttemptLock(false);
      if (alreadyInDb) {
        setLocalSubmittedLock(true);
        try {
          if (submitLockKey) window.localStorage.setItem(submitLockKey, '1');
        } catch {
          // ignore
        }
        setSubmitError('You have already submitted for this weekly competition. Only one attempt is allowed — you cannot replay this round.');
        return;
      }
    }
    const built = buildWeeklyQuizQuestions(currentRound.subjectPool, selectedSubjects);
    if (built.length === 0) {
      setSubmitError('This round does not have questions loaded yet.');
      return;
    }
    // Randomize question order per student so everyone gets the same questions in a unique sequence
    const randomized = shuffleQuestionsForStudent(built, `${user.uid}:${currentRound.id}`);
    autoSubmittedRef.current = false;
    setQuizQuestions(randomized);
    setAnswers({});
    setQuizIndex(0);
    setLastResult(null);
    setSubmitError('');
    setShowPalette(false);
    setConfirmSubmitOpen(false);
    setTimeLeftSec(randomized.length * COMPETITION_QUESTION_SECONDS);
    setQuestionTimeLeft(COMPETITION_QUESTION_SECONDS);
    setQuestionLocked(false);
    setStartedAtMs(Date.now());
    setQuizActive(true);
  };

  // Winner-only phone claim state (only the crowned winner can submit; locked for everyone else)
  const [winnerPhoneInput, setWinnerPhoneInput] = useState('');
  const [winnerPhoneBusy, setWinnerPhoneBusy] = useState(false);
  const [winnerPhoneMsg, setWinnerPhoneMsg] = useState('');
  const [winnerPhoneErr, setWinnerPhoneErr] = useState('');

  // Owner Admin manager state
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminStatusMsg, setAdminStatusMsg] = useState('');
  const [adminError, setAdminError] = useState('');
  const [roundTitleInput, setRoundTitleInput] = useState('Saturday UTME Challenge');

  const getWinnerFullPhone = (winnerUid: string): string | null => {
    if (user && user.uid === winnerUid && user.whatsapp) return user.whatsapp;
    const sbMatch = sbEntries.find((e) => e.uid === winnerUid && e.whatsapp);
    if (isAdmin && sbMatch?.whatsapp) return sbMatch.whatsapp;
    if (isAdmin) {
      const match = cloudUsers.find((u) => u.uid === winnerUid);
      if (match?.whatsapp) return match.whatsapp;
    }
    return null;
  };

  const handleWinnerClaimPhone = async (targetRound: CompetitionRound) => {
    const winner = targetRound.winner;
    if (!winner || !user || user.uid !== winner.uid) return;
    const cleaned = normalizePhoneNumber(winnerPhoneInput);
    if (!isValidPhoneNumber(cleaned)) {
      setWinnerPhoneErr('Enter a valid Nigerian phone number (e.g. 08031234567).');
      return;
    }
    setWinnerPhoneErr('');
    setWinnerPhoneMsg('');
    setWinnerPhoneBusy(true);
    try {
      const masked = maskPhoneNumber(cleaned);
      if (isSupabaseConfigured) {
        await supabaseUpdateWinnerPhone({
          roundId: targetRound.id,
          userId: user.uid,
          whatsapp: cleaned,
        });
      }
      if (isCloudSignedIn && isAdmin) {
        await updateCompetitionWinner(targetRound.id, { ...winner, phoneMasked: masked }, false);
      }
      setWinnerPhoneMsg('Phone number saved! Only the TopicEdge owner sees your full number.');
      setWinnerPhoneInput('');
    } catch {
      setWinnerPhoneErr('Could not save phone number right now. Please try again.');
    } finally {
      setWinnerPhoneBusy(false);
    }
  };

  const [showAdminReview, setShowAdminReview] = useState(false);

  const handlePublishNewRound = async () => {
    if (!isAdmin || adminBusy) return;
    setAdminBusy(true);
    setAdminError('');
    setAdminStatusMsg('Shuffling 100% verified JAMB questions + Wounds to Wings novel (English 25+15)...');
    try {
      const salt = `reshuffle-${Date.now()}`;
      const prevUsedSet = new Set(recentRoundQuestionIds);
      const pool: CompetitionQuestion[] = [];
      const targetPerSubject: Record<SubjectId, number> = {
        english: COMPETITION_ENGLISH_COUNT,
        biology: COMPETITION_OTHER_SUBJECT_COUNT,
        chemistry: COMPETITION_OTHER_SUBJECT_COUNT,
        physics: COMPETITION_OTHER_SUBJECT_COUNT,
        mathematics: COMPETITION_OTHER_SUBJECT_COUNT,
      };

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

      for (const subj of ALL_COMPETITION_SUBJECTS) {
        const needed = targetPerSubject[subj];
        const approvedSubj = allQuestions.filter((q) => q.subjectId === subj && q.status === 'approved');
        if (subj === 'english') {
          const novelAll = approvedSubj.filter((q) => isJambNovelQuestion(q));
          const verifiedEng = approvedSubj.filter(
            (q) => !isJambNovelQuestion(q) && q.sourceType === 'past_verified'
          );
          const demoEng = approvedSubj.filter(
            (q) => !isJambNovelQuestion(q) && q.sourceType === 'demo_sample'
          );

          const pickedNovel = [
            ...shuffleQuestionsForStudent(novelAll.filter((q) => !prevUsedSet.has(q.id)).map((q) => toCompQ(q, 'jamb_novel')), `${currentSatId}:novel-f:${salt}`),
            ...shuffleQuestionsForStudent(novelAll.filter((q) => prevUsedSet.has(q.id)).map((q) => toCompQ(q, 'jamb_novel')), `${currentSatId}:novel-r:${salt}`),
          ].slice(0, COMPETITION_ENGLISH_NOVEL_COUNT);

          const verifiedNeed = Math.max(COMPETITION_ENGLISH_VERIFIED_COUNT, needed - pickedNovel.length);
          const pickedVerified = [
            ...shuffleQuestionsForStudent(verifiedEng.filter((q) => !q.imageUrl && !prevUsedSet.has(q.id)).map((q) => toCompQ(q, 'past_verified')), `${currentSatId}:eng-vf:${salt}`),
            ...shuffleQuestionsForStudent(verifiedEng.filter((q) => Boolean(q.imageUrl) && !prevUsedSet.has(q.id)).map((q) => toCompQ(q, 'past_verified')), `${currentSatId}:eng-vfi:${salt}`),
            ...shuffleQuestionsForStudent(verifiedEng.filter((q) => !q.imageUrl && prevUsedSet.has(q.id)).map((q) => toCompQ(q, 'past_verified')), `${currentSatId}:eng-vr:${salt}`),
            ...shuffleQuestionsForStudent(demoEng.map((q) => toCompQ(q, 'past_verified')), `${currentSatId}:eng-d:${salt}`),
          ].slice(0, verifiedNeed);

          pool.push(...pickedVerified, ...pickedNovel);
        } else {
          const verifiedSubj = approvedSubj.filter((q) => q.sourceType === 'past_verified');
          const demoSubj = approvedSubj.filter((q) => q.sourceType === 'demo_sample');
          const pickedPast = [
            ...shuffleQuestionsForStudent(verifiedSubj.filter((q) => !q.imageUrl && !prevUsedSet.has(q.id)).map((q) => toCompQ(q, 'past_verified')), `${currentSatId}:${subj}-vf:${salt}`),
            ...shuffleQuestionsForStudent(verifiedSubj.filter((q) => Boolean(q.imageUrl) && !prevUsedSet.has(q.id)).map((q) => toCompQ(q, 'past_verified')), `${currentSatId}:${subj}-vfi:${salt}`),
            ...shuffleQuestionsForStudent(verifiedSubj.filter((q) => !q.imageUrl && prevUsedSet.has(q.id)).map((q) => toCompQ(q, 'past_verified')), `${currentSatId}:${subj}-vr:${salt}`),
            ...shuffleQuestionsForStudent(demoSubj.map((q) => toCompQ(q, 'past_verified')), `${currentSatId}:${subj}-d:${salt}`),
          ].slice(0, needed);
          pool.push(...pickedPast);
        }
      }

      if (pool.length === 0) {
        throw new Error('No approved uploaded JAMB questions found yet. Sync or upload questions first.');
      }

      const nextSat = getNextSaturdayTimestamp(nowMs);
      const roundId = currentSatId;
      const weekLabel = formatCompetitionWeekLabel(nextSat);
      const engCount = Math.min(COMPETITION_ENGLISH_COUNT, pool.filter((q) => q.subjectId === 'english').length);
      const otherCounts = ELECTIVE_COMPETITION_SUBJECTS
        .map((s) => Math.min(COMPETITION_OTHER_SUBJECT_COUNT, pool.filter((q) => q.subjectId === s).length))
        .sort((a, b) => b - a);
      const totalQuestions = Math.max(1, engCount + (otherCounts[0] || 0) + (otherCounts[1] || 0) + (otherCounts[2] || 0));

      const saveRes = await saveCompetitionRound({
        id: roundId,
        title: roundTitleInput.trim() || 'Saturday UTME Challenge',
        weekLabel,
        status: 'active',
        durationMinutes: Math.ceil((totalQuestions * COMPETITION_QUESTION_SECONDS) / 60),
        totalQuestions,
        englishCount: engCount,
        prizeNaira: COMPETITION_PRIZE_NAIRA,
        startsAt: saturdayWindow.opensAtMs,
        endsAt: saturdayWindow.closesAtMs,
        subjectPool: pool,
      });

      if (!saveRes.ok) {
        throw new Error(saveRes.error || 'Failed to save weekly round.');
      }

      setSelectedRoundId(roundId);
      setShowAdminReview(true);
      setAdminStatusMsg(`Ready! ${pool.length} verified questions shuffled & locked for ${weekLabel}. Review every question below before Saturday!`);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Could not prepare verified competition round.');
      setAdminStatusMsg('');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleSavePreparedRound = async (targetRound: CompetitionRound) => {
    if (!isAdmin || adminBusy) return;
    setAdminBusy(true);
    setAdminError('');
    setAdminStatusMsg('Saving this week’s shuffled question pool for everyone...');
    const res = await saveCompetitionRound({
      id: targetRound.id,
      title: roundTitleInput.trim() || targetRound.title,
      weekLabel: targetRound.weekLabel,
      status: 'active',
      durationMinutes: targetRound.durationMinutes,
      totalQuestions: targetRound.totalQuestions,
      englishCount: targetRound.englishCount,
      prizeNaira: targetRound.prizeNaira,
      startsAt: targetRound.startsAt,
      endsAt: targetRound.endsAt,
      subjectPool: targetRound.subjectPool,
    });
    setAdminBusy(false);
    if (res.ok) {
      setSelectedRoundId(targetRound.id);
      setAdminStatusMsg(`Saved! ${targetRound.subjectPool.length} shared questions locked for ${targetRound.weekLabel}.`);
    } else {
      setAdminError(res.error || 'Could not save prepared round.');
      setAdminStatusMsg('');
    }
  };

  const handleCrownWinner = async (targetRound: CompetitionRound, leader: CompetitionEntry) => {
    if (!isAdmin || adminBusy) return;
    setAdminBusy(true);
    setAdminError('');
    setAdminStatusMsg(`Synthesizing Nigerian male AI congratulatory voice note for ${leader.studentName}...`);
    try {
      // Ensure an auto-prepared round exists in Firestore before updating its winner field
      if (!rounds.some((r) => r.id === targetRound.id)) {
        const initRes = await saveCompetitionRound({
          id: targetRound.id,
          title: targetRound.title,
          weekLabel: targetRound.weekLabel,
          status: 'active',
          durationMinutes: targetRound.durationMinutes,
          totalQuestions: targetRound.totalQuestions,
          englishCount: targetRound.englishCount,
          prizeNaira: targetRound.prizeNaira,
          startsAt: targetRound.startsAt,
          endsAt: targetRound.endsAt,
          subjectPool: targetRound.subjectPool,
        });
        if (!initRes.ok) {
          throw new Error(initRes.error || 'Could not initialize this week’s round before crowning.');
        }
      }
      const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);

      let voiceUrl: string | undefined;
      let voiceTranscript: string | undefined =
        `Congratulations, ${leader.studentName}! You finished #1 in the TopicEdge UTME ${targetRound.weekLabel} Saturday Competition with ${leader.scoreOver400} over 400! Keep working hard for your JAMB UTME victory!`;
      let voiceDurationSec: number | undefined;

      if (idToken) {
        try {
          const voiceRes = await fetch('/api/competition/winner-voice', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              winnerName: leader.studentName,
              weekLabel: targetRound.weekLabel,
            }),
          });
          if (voiceRes.ok) {
            const voiceData = (await voiceRes.json()) as {
              voiceUrl?: string;
              voiceTranscript?: string;
              voiceDurationSec?: number;
            };
            if (voiceData.voiceUrl) {
              voiceUrl = voiceData.voiceUrl;
              voiceTranscript = voiceData.voiceTranscript || voiceTranscript;
              voiceDurationSec = voiceData.voiceDurationSec;
            }
          }
        } catch {
          // Graceful fallback: crown winner with spoken browser congratulatory voice note
        }
      }

      const winner: CompetitionWinner = {
        uid: leader.uid,
        name: leader.studentName,
        photoUrl: leader.studentPhotoUrl,
        phoneMasked: leader.phoneMasked,
        scoreOver400: leader.scoreOver400,
        correct: leader.correct,
        total: leader.total,
        timeUsedSec: leader.timeUsedSec,
        voiceUrl,
        voiceTranscript,
        voiceDurationSec,
        airtimeStatus: 'pending',
        crownedAt: Date.now(),
      };

      const saveRes = await updateCompetitionWinner(targetRound.id, winner, true);
      if (!saveRes.ok) throw new Error(saveRes.error || 'Could not save winner.');
      setAdminStatusMsg(`${leader.studentName} crowned as Saturday Champion! Banner is now live.`);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Could not crown winner.');
      setAdminStatusMsg('');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleMarkPaid = async (round: CompetitionRound) => {
    if (!isAdmin || !round.winner || adminBusy) return;
    setAdminBusy(true);
    setAdminError('');
    const res = await markCompetitionPrizePaid(round.id, round.winner);
    setAdminBusy(false);
    if (res.ok) {
      setAdminStatusMsg(`₦${round.prizeNaira} airtime marked as PAID for ${round.winner.name}.`);
    } else {
      setAdminError(res.error || 'Could not mark airtime as paid.');
    }
  };

  // ---------------- QUIZ RUNNER VIEW ----------------
  if (quizActive && quizQuestions[quizIndex]) {
    const q = quizQuestions[quizIndex];
    const answeredCount = Object.keys(answers).length;
    const isLowTime = timeLeftSec <= 300;
    const selectedOpt = answers[q.id];

    return (
      <div className="space-y-4">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-900 px-3 py-2.5 text-white shadow-md">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-amber-300">
              {formatSubjectFull(q.subjectId)} · Q{quizIndex + 1}/{quizQuestions.length}
            </div>
            <div className="text-xs text-slate-300">{answeredCount} answered</div>
          </div>
          <div
            className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-sm font-bold ${
              isLowTime ? 'bg-red-500 text-white animate-pulse' : 'bg-white/15 text-amber-200'
            }`}
          >
            <Clock className="h-4 w-4" />
            {formatMmSs(timeLeftSec)}
          </div>
          <button
            type="button"
            onClick={() => setConfirmSubmitOpen(true)}
            className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
          >
            Submit
          </button>
        </div>

        {confirmSubmitOpen && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-slate-800 shadow-sm">
            <p className="font-semibold">
              Submit your competition attempt now? ({answeredCount} of {quizQuestions.length} answered)
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              You can only submit once per weekly round. Your score out of 400 will reflect live on the leaderboard.
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={finishAndSubmitQuiz}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Yes, Submit Now'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Keep Answering
              </button>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white">
                {formatSubjectShort(q.subjectId)}
              </span>
              {q.sourceType === 'jamb_novel' ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-violet-100 px-2.5 py-1 text-[11px] font-bold text-violet-800">
                  <BookOpen className="h-3 w-3" />
                  Wounds to Wings Novel
                </span>
              ) : q.sourceType === 'ai_tough' ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                  <Sparkles className="h-3 w-3" />
                  Challenge
                </span>
              ) : (
                <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  Verified JAMB {q.examYear ? `(${q.examYear})` : ''}
                </span>
              )}
            </div>
            <div
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-xs font-extrabold ${
                questionLocked
                  ? 'bg-red-600 text-white'
                  : questionTimeLeft <= 8
                  ? 'bg-red-100 text-red-700 animate-pulse'
                  : questionTimeLeft <= 15
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-100 text-slate-800'
              }`}
            >
              {questionLocked ? <Lock className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
              {questionLocked ? 'Locked' : `${questionTimeLeft}s`}
            </div>
          </div>

          {/* Shrinking per-question 40-second bar */}
          <div className="mb-3.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-1000 ease-linear ${
                questionLocked
                  ? 'bg-red-600'
                  : questionTimeLeft <= 8
                  ? 'bg-red-500'
                  : questionTimeLeft <= 15
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              }`}
              style={{
                width: `${Math.max(0, Math.min(100, (questionTimeLeft / COMPETITION_QUESTION_SECONDS) * 100))}%`,
              }}
            />
          </div>

          {questionLocked && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
              <Lock className="h-4 w-4 shrink-0" />
              <span>
                Time&apos;s up! This question is closed — tap{' '}
                <strong>{quizIndex < quizQuestions.length - 1 ? 'Next Question' : 'Finish & Submit'}</strong>{' '}
                to continue.
              </span>
            </div>
          )}

          <p className="text-[15px] font-medium leading-relaxed text-slate-900 sm:text-base">
            {q.text}
          </p>

          <div className="mt-4 space-y-2.5">
            {(['A', 'B', 'C', 'D'] as OptionKey[]).map((optKey) => {
              const chosen = selectedOpt === optKey;
              return (
                <button
                  key={optKey}
                  type="button"
                  disabled={questionLocked}
                  onClick={() => {
                    if (questionLocked) return;
                    setAnswers((prev) => ({
                      ...prev,
                      [q.id]: optKey,
                    }));
                  }}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition ${
                    chosen
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-400 hover:bg-white'
                  } ${questionLocked ? 'cursor-not-allowed opacity-60' : ''}`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                      chosen ? 'bg-amber-400 text-slate-950' : 'bg-white text-slate-700 border border-slate-300'
                    }`}
                  >
                    {optKey}
                  </span>
                  <span className="pt-0.5 leading-snug">{q.options[optKey]}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowPalette((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <Grid className="h-3.5 w-3.5" />
              Q{quizIndex + 1}/{quizQuestions.length}
            </button>
            <span className="hidden text-[11px] font-medium text-slate-500 sm:inline">
              No going back once you move on
            </span>
            {quizIndex < quizQuestions.length - 1 ? (
              <button
                type="button"
                onClick={goToNextQuestion}
                className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-extrabold transition ${
                  questionLocked
                    ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-500 animate-pulse'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                Next Question
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(true)}
                className={`rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300 ${
                  questionLocked ? 'ring-2 ring-amber-500 animate-pulse' : ''
                }`}
              >
                Finish &amp; Submit
              </button>
            )}
          </div>

          {showPalette && (
            <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-slate-500">
                Progress overview (locked — forward only)
              </div>
              <div className="grid grid-cols-10 gap-1.5">
                {quizQuestions.map((item, idx) => {
                  const isCurrent = idx === quizIndex;
                  const isDone = Boolean(answers[item.id]);
                  const isPastMissed = idx < quizIndex && !isDone;
                  return (
                    <div
                      key={item.id}
                      className={`flex h-7 items-center justify-center rounded-lg text-[10px] font-bold ${
                        isCurrent
                          ? 'bg-amber-400 text-slate-950 ring-2 ring-slate-900'
                          : isDone
                          ? 'bg-emerald-600 text-white'
                          : isPastMissed
                          ? 'bg-red-100 text-red-700'
                          : 'bg-white text-slate-400 border border-slate-200'
                      }`}
                    >
                      {idx + 1}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------------- MAIN COMPETITION HUB VIEW ----------------
  const spotlightWinner = latestWinnerRound?.winner || null;
  const spotlightFullPhone =
    spotlightWinner ? getWinnerFullPhone(spotlightWinner.uid) : null;
  const topLeader = entries[0] || null;
  const myRank = user ? entries.findIndex((e) => e.uid === user.uid) + 1 : 0;

  return (
    <div className="space-y-4 pb-6">
      {/* Winner Spotlight Card */}
      {spotlightWinner && latestWinnerRound && (
        <div className="overflow-hidden rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 via-yellow-50 to-orange-50 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-950">
              <Crown className="h-3.5 w-3.5" />
              Weekly Champion · ₦{latestWinnerRound.prizeNaira} Airtime
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                spotlightWinner.airtimeStatus === 'paid'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-200/80 text-amber-950'
              }`}
            >
              {spotlightWinner.airtimeStatus === 'paid'
                ? '₦200 Airtime Paid ✓'
                : 'Airtime Pending'}
            </span>
          </div>

          <div className="mt-3 flex items-center gap-3.5">
            {spotlightWinner.photoUrl ? (
              <img
                src={spotlightWinner.photoUrl}
                alt={spotlightWinner.name}
                loading="lazy"
                decoding="async"
                className="h-16 w-16 shrink-0 rounded-2xl border-2 border-amber-400 object-cover shadow-sm"
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-amber-400 bg-slate-900 text-lg font-extrabold text-amber-300 shadow-sm">
                {getInitials(spotlightWinner.name)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-lg font-extrabold text-slate-900">
                {spotlightWinner.name}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-700">
                <span className="text-amber-700">
                  {spotlightWinner.scoreOver400} / 400
                </span>
                <span>
                  {spotlightWinner.correct}/{spotlightWinner.total} correct
                </span>
                <span>{formatMmSs(spotlightWinner.timeUsedSec)}</span>
              </div>
              <div className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-900 border border-sky-300">
                <Phone className="h-3 w-3 text-sky-600" />
                {spotlightFullPhone ? (
                  <span>
                    {spotlightFullPhone}{' '}
                    <span className="text-[10px] font-semibold text-sky-700">
                      (Private: {isAdmin ? 'Admin' : 'You'})
                    </span>
                  </span>
                ) : (
                  <span>{spotlightWinner.phoneMasked || 'Hidden'}</span>
                )}
              </div>
              {/* Winner-only phone number entry — strictly locked for all other students */}
              {(!spotlightWinner.phoneMasked || spotlightWinner.phoneMasked === 'Hidden') && (
                <div className="mt-2.5 rounded-xl border border-sky-200 bg-sky-50/80 p-2.5">
                  {user && user.uid === spotlightWinner.uid ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleWinnerClaimPhone(latestWinnerRound);
                      }}
                      className="flex flex-col gap-2 sm:flex-row sm:items-center"
                    >
                      <input
                        type="tel"
                        value={winnerPhoneInput}
                        onChange={(e) => {
                          setWinnerPhoneInput(e.target.value);
                          if (winnerPhoneErr) setWinnerPhoneErr('');
                        }}
                        placeholder="Enter your phone number for ₦200 airtime"
                        className="flex-1 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-mono text-slate-900 focus:border-sky-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={winnerPhoneBusy}
                        className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-60"
                      >
                        {winnerPhoneBusy ? 'Saving…' : 'Enter Phone Number'}
                      </button>
                    </form>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                      <Lock className="h-3.5 w-3.5" />
                      Enter Phone Number (Only {spotlightWinner.name} can enter)
                    </div>
                  )}
                  {winnerPhoneErr && (
                    <p className="mt-1 text-[11px] font-semibold text-red-700">{winnerPhoneErr}</p>
                  )}
                  {winnerPhoneMsg && (
                    <p className="mt-1 text-[11px] font-semibold text-sky-800">{winnerPhoneMsg}</p>
                  )}
                </div>
              )}
            </div>
          </div>

          <WinnerVoicePlayer
            voiceUrl={spotlightWinner.voiceUrl}
            durationSec={spotlightWinner.voiceDurationSec}
            transcript={spotlightWinner.voiceTranscript}
            winnerName={spotlightWinner.name}
          />

          {isAdmin && (
            <div className="mt-3 flex flex-wrap gap-2">
              {spotlightWinner.airtimeStatus !== 'paid' && (
                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => handleMarkPaid(latestWinnerRound)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Mark ₦{latestWinnerRound.prizeNaira} Airtime Paid
                </button>
              )}
              <button
                type="button"
                disabled={adminBusy}
                onClick={() =>
                  handleCrownWinner(latestWinnerRound, {
                    uid: spotlightWinner.uid,
                    studentName: spotlightWinner.name,
                    studentPhotoUrl: spotlightWinner.photoUrl,
                    phoneMasked: spotlightWinner.phoneMasked,
                    selectedSubjects: [],
                    scoreOver400: spotlightWinner.scoreOver400,
                    correct: spotlightWinner.correct,
                    wrong: Math.max(0, spotlightWinner.total - spotlightWinner.correct),
                    unanswered: 0,
                    total: spotlightWinner.total,
                    timeUsedSec: spotlightWinner.timeUsedSec,
                    subjectScores: {},
                    submittedAt: spotlightWinner.crownedAt,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50 disabled:opacity-60"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {spotlightWinner.voiceUrl ? 'Regenerate Voice Note' : 'Generate AI Voice Note'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Owner-Only Competition Manager */}
      {isAdmin && (
        <div className="rounded-2xl border border-slate-300 bg-slate-900 p-4 text-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-400" />
              <span className="text-sm font-bold">TopicEdge Competition Manager</span>
            </div>
            <span className="rounded-md bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
              Owner Only
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            <strong>4 subjects per contestant</strong> · <strong>100% uploaded verified JAMB questions</strong> (zero AI): English (40 Qs:{' '}
            <strong>{COMPETITION_ENGLISH_VERIFIED_COUNT} Verified + {COMPETITION_ENGLISH_NOVEL_COUNT} Wounds to Wings Novel</strong>) + 3 other chosen subjects (<strong>20 Verified each</strong>) = <strong>100 Qs</strong> · Rotates fresh every week (no repeats for 4+ weeks) · 1 attempt only.
          </p>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={roundTitleInput}
              onChange={(e) => setRoundTitleInput(e.target.value)}
              placeholder="Round title (e.g., Saturday UTME Challenge)"
              maxLength={80}
              className="flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={adminBusy}
              onClick={handlePublishNewRound}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
            >
              {adminBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Reshuffle Verified Round
            </button>
          </div>

          {currentRound && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowAdminReview((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-extrabold transition ${
                  showAdminReview
                    ? 'bg-sky-400 text-slate-950'
                    : 'bg-sky-600 text-white hover:bg-sky-500'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                {showAdminReview
                  ? 'Hide Pre-Day Review'
                  : `Review & Edit All Questions (${currentRound.subjectPool.length})`}
              </button>
              {isAutoPreparedRound && (
                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => void handleSavePreparedRound(currentRound)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Lock This Week&apos;s Pool
                </button>
              )}
              {currentRound.status !== 'active' && !isAutoPreparedRound && (
                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => updateCompetitionStatus(currentRound.id, 'active')}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-500"
                >
                  Open Round Now
                </button>
              )}
              {currentRound.status === 'active' && topLeader && (
                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => handleCrownWinner(currentRound, topLeader)}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-amber-400"
                >
                  <Crown className="h-3.5 w-3.5" />
                  Close & Crown #1 ({topLeader.studentName})
                </button>
              )}
              {currentRound.status === 'active' && !topLeader && !isAutoPreparedRound && (
                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => updateCompetitionStatus(currentRound.id, 'closed')}
                  className="rounded-lg bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/25"
                >
                  Close Round
                </button>
              )}
            </div>
          )}

          {showAdminReview && currentRound && (
            <CompetitionQuestionReview
              round={currentRound}
              allQuestions={allQuestions}
              isAutoPrepared={isAutoPreparedRound}
              onSaveUpdatedPool={async (updatedPool, message) => {
                setAdminBusy(true);
                setAdminError('');
                const saveRes = await saveCompetitionRound({
                  id: currentRound.id,
                  title: roundTitleInput.trim() || currentRound.title,
                  weekLabel: currentRound.weekLabel,
                  status: currentRound.status,
                  durationMinutes: currentRound.durationMinutes,
                  totalQuestions: currentRound.totalQuestions,
                  englishCount: currentRound.englishCount,
                  prizeNaira: currentRound.prizeNaira,
                  startsAt: currentRound.startsAt,
                  endsAt: currentRound.endsAt,
                  subjectPool: updatedPool,
                });
                setAdminBusy(false);
                if (saveRes.ok) {
                  setSelectedRoundId(currentRound.id);
                  if (message) setAdminStatusMsg(message);
                } else {
                  setAdminError(saveRes.error || 'Could not save question update.');
                }
                return saveRes;
              }}
            />
          )}

          {adminStatusMsg && (
            <p className="mt-2 text-xs font-medium text-emerald-300">{adminStatusMsg}</p>
          )}
          {adminError && (
            <p className="mt-2 text-xs font-medium text-red-300">{adminError}</p>
          )}
        </div>
      )}

      {/* Active Result Banner after finishing */}
      {lastResult && (
        <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 shadow-sm">
          <div className="flex items-center gap-2 text-emerald-800">
            <Award className="h-5 w-5" />
            <span className="text-sm font-extrabold">Competition Submitted!</span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900">
              {lastResult.scoreOver400}
            </span>
            <span className="text-sm font-bold text-slate-500">/ 400</span>
            <span className="ml-auto text-xs font-semibold text-emerald-700">
              Time: {formatMmSs(lastResult.timeUsedSec)}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-xs font-medium text-slate-700">
            <span className="text-emerald-700">✓ {lastResult.correct} Correct</span>
            <span className="text-red-600">✗ {lastResult.wrong} Wrong</span>
            <span className="text-slate-500">{lastResult.unanswered} Unanswered</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Object.entries(lastResult.subjectScores).map(([sid, sc]) => (
              <div key={sid} className="rounded-xl bg-white p-2 text-center border border-emerald-200/80">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  {formatSubjectShort(sid as SubjectId)}
                </div>
                <div className="text-sm font-extrabold text-slate-900">
                  {sc?.correct ?? 0}/{sc?.total ?? 0}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {submitError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {submitError}
        </div>
      )}

      {/* Weekly Saturday 12:00 AM – 11:59 PM WAT Window Banner */}
      <div
        className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
          saturdayWindow.isOpen
            ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
            : 'border-amber-300 bg-amber-50 text-amber-950'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              saturdayWindow.isOpen ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white'
            }`}
          >
            {saturdayWindow.isOpen ? <Clock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold uppercase tracking-wider">
              {saturdayWindow.isOpen
                ? 'OPEN NOW · Closes Saturday 11:59 PM WAT'
                : 'Weekly Saturday Window · 12:00 AM – 11:59 PM WAT'}
            </div>
            <div className="text-xs font-medium opacity-85">
              {saturdayWindow.isOpen
                ? 'You can take this week’s competition before midnight (Nigeria time).'
                : 'Closed during the week so every student competes fairly every Saturday.'}
            </div>
          </div>
        </div>
        <div
          className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-extrabold tabular-nums ${
            saturdayWindow.isOpen
              ? 'bg-emerald-700 text-white'
              : 'bg-slate-900 text-amber-300'
          }`}
        >
          {saturdayWindow.isOpen ? 'Closes in ' : 'Opens in '}
          {saturdayWindow.countdownLabel}
        </div>
      </div>

      {/* Active Saturday Round Selector & Start Card */}
      {!currentRound ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <Trophy className="mx-auto h-10 w-10 text-amber-400" />
          <h3 className="mt-2 text-base font-extrabold text-slate-900">
            Preparing This Week&apos;s Questions
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            Syncing the shared approved question bank for Saturday&apos;s 4-subject challenge (English 40 + 3 other subjects × 20 = 100 Qs · 66m 40s · 40s per question · /400).
          </p>
          <p className="mt-2 text-xs font-bold text-amber-700 tabular-nums">
            {saturdayWindow.isOpen
              ? `Open now · Closes in ${saturdayWindow.countdownLabel}`
              : `Opens Saturday 12:00 AM WAT · ${saturdayWindow.countdownLabel}`}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    currentRound.status === 'active'
                      ? 'bg-emerald-500 animate-pulse'
                      : 'bg-slate-400'
                  }`}
                />
                <h3 className="text-base font-extrabold text-slate-900">
                  {currentRound.title}
                </h3>
                {isAutoPreparedRound && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    Auto-Prepared · Shared Weekly Set
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">{currentRound.weekLabel}</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900">
              <Gift className="h-3.5 w-3.5" />
              ₦{currentRound.prizeNaira} Weekly Prize
            </span>
          </div>

          <div className="mt-3 grid grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200/70">
              <div className="text-sm font-black text-slate-900">{currentRound.totalQuestions}</div>
              <div className="text-[10px] font-semibold text-slate-500">Questions</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200/70">
              <div className="text-sm font-black text-slate-900">
                {formatMmSs((currentRound.totalQuestions || 100) * COMPETITION_QUESTION_SECONDS)}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">Total Time</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200/70">
              <div className="text-sm font-black text-red-600">{COMPETITION_QUESTION_SECONDS}s</div>
              <div className="text-[10px] font-semibold text-slate-500">Per Q Lock</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200/70">
              <div className="text-sm font-black text-amber-600">/ 400</div>
              <div className="text-[10px] font-semibold text-slate-500">Live Rank</div>
            </div>
          </div>

          {hasAlreadySubmitted ? (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
                  <Lock className="h-4 w-4" />
                  Submitted · One Attempt Only {myRank ? `· Rank #${myRank}` : ''}
                </div>
                {myEntry && (
                  <span className="text-base font-black text-slate-900">
                    {myEntry.scoreOver400} / 400
                  </span>
                )}
              </div>
              {myEntry && (
                <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-700">
                  <span>
                    {myEntry.correct}/{myEntry.total} correct
                  </span>
                  <span>Time: {formatMmSs(myEntry.timeUsedSec)}</span>
                  <span>
                    {myEntry.selectedSubjects.map((s) => formatSubjectShort(s)).join(' · ')}
                  </span>
                </div>
              )}
              <p className="mt-1.5 text-[11px] font-semibold text-emerald-900">
                You have completed this Saturday&apos;s competition. Re-entry and replays are locked until next week.
              </p>
            </div>
          ) : currentRound.status === 'active' ? (
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                <span className="font-bold text-slate-800">
                  Select 4 subjects total ({selectedSubjects.length}/4) — English is included
                </span>
                <span className="text-[11px] text-slate-500">4 subjects · 100 Qs · Same weekly set for all</span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                {ALL_COMPETITION_SUBJECTS.map((sid) => {
                  const isEnglish = sid === 'english';
                  const chosen = isEnglish || selectedSubjects.includes(sid);
                  const qty = allocation[sid] ?? (isEnglish ? COMPETITION_ENGLISH_COUNT : COMPETITION_OTHER_SUBJECT_COUNT);
                  const isPaid = unlockedSet.has(sid);
                  const isLockedElective = isCompetitionElectiveLocked(sid, unlockedSet, isAdmin);
                  return (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => toggleSubject(sid)}
                      className={`rounded-xl border px-3 py-2 text-left transition ${
                        isEnglish
                          ? 'border-amber-500 bg-slate-900 text-white shadow-sm ring-1 ring-amber-400/70'
                          : chosen
                          ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                          : isLockedElective
                          ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold capitalize">{sid}</span>
                        {isEnglish ? (
                          <span className="rounded bg-amber-400/20 px-1 py-0.5 text-[9px] font-bold text-amber-300">
                            General
                          </span>
                        ) : isPaid && !isAdmin ? (
                          <span
                            className={`rounded px-1 py-0.5 text-[9px] font-bold ${
                              chosen ? 'bg-emerald-400/25 text-emerald-200' : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            Paid
                          </span>
                        ) : isLockedElective ? (
                          <Lock className="h-3 w-3 text-slate-400 shrink-0" />
                        ) : null}
                      </div>
                      <div
                        className={`mt-0.5 text-[10px] font-medium ${
                          chosen ? 'text-amber-300' : isLockedElective ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        {isEnglish
                          ? `Required · ${qty} Qs`
                          : chosen
                          ? `Selected · ${qty} Qs`
                          : isLockedElective
                          ? 'Not in paid pack'
                          : 'Tap to pick'}
                      </div>
                    </button>
                  );
                })}
              </div>
              {(subjectHint || (!isAdmin && paidElectiveCount > 0 && paidElectiveCount < 3)) && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 border border-slate-200/80">
                  <span>
                    {subjectHint ||
                      'Your paid subjects are pre-selected. Pick any remaining subject(s) to make 4 total with English.'}
                  </span>
                  {onGoPricing && !isAdmin && paidElectiveCount < 4 && (
                    <button
                      type="button"
                      onClick={onGoPricing}
                      className="shrink-0 font-bold text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                    >
                      Unlock subjects
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={checkingAttemptLock || selectedSubjects.length !== 4 || (!saturdayWindow.isOpen && !isAdmin)}
                onClick={() => void startCompetition()}
                className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-300 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600"
              >
                {checkingAttemptLock ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Checking eligibility...
                  </>
                ) : !saturdayWindow.isOpen && !isAdmin ? (
                  <>
                    <Lock className="h-4 w-4" />
                    <span className="tabular-nums">
                      Opens Saturday 12:00 AM WAT · {saturdayWindow.countdownLabel}
                    </span>
                  </>
                ) : user && (isCloudSignedIn || isSupabaseConfigured) ? (
                  <>
                    <Trophy className="h-4 w-4" />
                    {isAdmin && !saturdayWindow.isOpen
                      ? `Admin Preview (${formatMmSs((currentRound.totalQuestions || 100) * COMPETITION_QUESTION_SECONDS)})`
                      : `Start Competition (${formatMmSs((currentRound.totalQuestions || 100) * COMPETITION_QUESTION_SECONDS)})`}
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" />
                    Sign In to Compete
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center text-xs font-semibold text-slate-600">
              {currentRound.status === 'closed'
                ? 'This Saturday round is closed. Check the champion spotlight and live leaderboard below!'
                : `Starts in ${formatCountdown(currentRound.startsAt, nowMs)}`}
            </div>
          )}
        </div>
      )}

      {/* Live Leaderboard */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" />
            <h4 className="text-sm font-extrabold text-slate-900">Live Leaderboard</h4>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            {entries.length} {entries.length === 1 ? 'contestant' : 'contestants'}
          </span>
        </div>

        {entries.length === 0 ? (
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-5 text-center text-xs text-slate-500">
            No scores submitted yet for this round. Be the first to take the lead!
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {entries.map((entry, idx) => {
              const rank = idx + 1;
              const isMe = user?.uid === entry.uid;
              return (
                <div
                  key={entry.uid}
                  className={`flex items-center gap-3 rounded-xl border p-2.5 transition ${
                    rank === 1
                      ? 'border-amber-300 bg-amber-50/80'
                      : isMe
                      ? 'border-emerald-300 bg-emerald-50/70'
                      : 'border-slate-100 bg-slate-50/60'
                  }`}
                >
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black ${
                      rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : rank === 2
                        ? 'bg-slate-300 text-slate-900'
                        : rank === 3
                        ? 'bg-orange-200 text-orange-950'
                        : 'bg-white text-slate-600 border border-slate-200'
                    }`}
                  >
                    {rank === 1 ? <Crown className="h-3.5 w-3.5" /> : rank}
                  </div>
                  {entry.studentPhotoUrl ? (
                    <img
                      src={entry.studentPhotoUrl}
                      alt={entry.studentName}
                      loading="lazy"
                      decoding="async"
                      className="h-9 w-9 shrink-0 rounded-full object-cover border border-white shadow-sm"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-amber-300">
                      {getInitials(entry.studentName)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-slate-900">
                        {entry.studentName}
                      </span>
                      {isMe && (
                        <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                          You
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[10px] font-medium text-slate-500">
                      {entry.selectedSubjects.map((s) => formatSubjectShort(s)).join(' · ')} ·{' '}
                      {formatMmSs(entry.timeUsedSec)}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-black text-slate-900">
                      {entry.scoreOver400}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500">/ 400</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Competition Performance Pie Chart (Visible to ALL registered students) */}
      <CompetitionPieChart
        entries={entries}
        thresholds={thresholds}
        roundLabel={currentRound?.weekLabel || currentRound?.title}
        currentUserUid={user?.uid}
      />

      {/* Round Switcher (shown whenever past weeks exist or comparing against This Week) */}
      {(rounds.length > 1 || (rounds.length > 0 && activeRound && !rounds.some((r) => r.id === activeRound.id))) && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500">Weeks:</span>
          {activeRound && !rounds.some((r) => r.id === activeRound.id) && (
            <button
              key={activeRound.id}
              type="button"
              onClick={() => setSelectedRoundId(activeRound.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                currentRound?.id === activeRound.id
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white text-emerald-700 border border-emerald-300 hover:bg-emerald-50'
              }`}
            >
              This Week
            </button>
          )}
          {rounds.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedRoundId(r.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                currentRound?.id === r.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {r.id === activeRound?.id ? 'This Week' : r.weekLabel.split(',')[0] || r.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
