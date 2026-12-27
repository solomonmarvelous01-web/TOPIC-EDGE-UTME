import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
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
  COMPETITION_OTHER_SUBJECT_COUNT,
  COMPETITION_PRIZE_NAIRA,
  COMPETITION_QUESTION_SECONDS,
  COMPETITION_TOTAL_QUESTIONS,
  buildWeeklyQuizQuestions,
  formatCompetitionWeekLabel,
  formatMmSs,
  formatSubjectFull,
  formatSubjectShort,
  getNextSaturdayTimestamp,
  getSaturdayWindowStatus,
  getSubjectQuestionAllocation,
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
  supabaseSubmitCompetitionScore,
  supabaseUpdateWinnerPhone,
  type SupabaseCompetitionEntry,
} from '../lib/supabase';
import { isValidPhoneNumber, normalizePhoneNumber } from '../utils/jambReadiness';
import { CompetitionPieChart } from './CompetitionPieChart';

interface CompetitionPanelProps {
  user: UserProfile | null;
  isAdmin: boolean;
  isCloudSignedIn: boolean;
  rounds: CompetitionRound[];
  allQuestions: Question[];
  cloudUsers?: UserProfile[];
  onRequireSignIn?: () => void;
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
  onRequireSignIn,
}: CompetitionPanelProps) {
  const activeRound = useMemo(() => {
    if (rounds.length === 0) return null;
    return rounds.find((r) => r.status === 'active') || rounds[0];
  }, [rounds]);

  // Latest crowned winner across rounds (for spotlight card)
  const latestWinnerRound = useMemo(() => {
    return rounds.find((r) => r.winner && r.winner.uid) || null;
  }, [rounds]);

  const [selectedRoundId, setSelectedRoundId] = useState<string>('');
  useEffect(() => {
    if (activeRound && (!selectedRoundId || !rounds.some((r) => r.id === selectedRoundId))) {
      setSelectedRoundId(activeRound.id);
    }
  }, [activeRound, rounds, selectedRoundId]);

  const currentRound = useMemo(
    () => rounds.find((r) => r.id === selectedRoundId) || activeRound,
    [rounds, selectedRoundId, activeRound]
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

  // Live 1-second countdown tick for Saturday 12:00 AM – 11:59 PM WAT window (zero Firestore polling!)
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(t);
  }, []);
  const saturdayWindow = useMemo(() => getSaturdayWindowStatus(nowMs), [nowMs]);

  // Subject selection state (pick 4 of 5, English default & highlighted for 25 Qs)
  const [selectedSubjects, setSelectedSubjects] = useState<SubjectId[]>([
    'english',
    'biology',
    'chemistry',
    'physics',
  ]);
  const allocation = useMemo(
    () => getSubjectQuestionAllocation(selectedSubjects),
    [selectedSubjects]
  );

  const toggleSubject = (sid: SubjectId) => {
    setSelectedSubjects((prev) => {
      if (prev.includes(sid)) {
        if (prev.length <= 1) return prev;
        return prev.filter((s) => s !== sid);
      }
      if (prev.length >= 4) {
        // Keep English if already chosen; replace last non-English subject
        const next = [...prev];
        const replaceIdx = next[next.length - 1] === 'english' ? next.length - 2 : next.length - 1;
        next[Math.max(0, replaceIdx)] = sid;
        return normalizeCompetitionSubjects(next);
      }
      return normalizeCompetitionSubjects([...prev, sid]);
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

  const startCompetition = () => {
    if (!user || (!isCloudSignedIn && !isSupabaseConfigured)) {
      onRequireSignIn?.();
      return;
    }
    if (!currentRound) return;
    if (!saturdayWindow.isOpen && !isAdmin) {
      setSubmitError(
        `The weekly competition is strictly open every Saturday from 12:00 AM to 11:59 PM WAT. Opens in ${saturdayWindow.countdownLabel}.`
      );
      return;
    }
    if (selectedSubjects.length !== 4) return;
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

  const handlePublishNewRound = async () => {
    if (!isAdmin || adminBusy) return;
    setAdminBusy(true);
    setAdminError('');
    setAdminStatusMsg('Generating 3 tough AI questions per subject (15 total)...');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setAdminError('Please sign in again as the TopicEdge UTME owner.');
        setAdminBusy(false);
        setAdminStatusMsg('');
        return;
      }

      const aiRes = await fetch('/api/competition/generate-tough-questions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      const aiData = (await aiRes.json()) as {
        questions?: CompetitionQuestion[];
        error?: string;
      };
      if (!aiRes.ok || !Array.isArray(aiData.questions)) {
        throw new Error(aiData.error || 'Could not generate tough AI questions.');
      }

      setAdminStatusMsg('Mixing with verified past questions and publishing round...');

      // Build canonical pool: 40 English + 20 each for Bio/Chem/Phys/Math (100 Qs per student)
      const targetPerSubject: Record<SubjectId, number> = {
        english: COMPETITION_ENGLISH_COUNT,
        biology: COMPETITION_OTHER_SUBJECT_COUNT,
        chemistry: COMPETITION_OTHER_SUBJECT_COUNT,
        physics: COMPETITION_OTHER_SUBJECT_COUNT,
        mathematics: COMPETITION_OTHER_SUBJECT_COUNT,
      };
      const pool: CompetitionQuestion[] = [];

      for (const subj of ALL_COMPETITION_SUBJECTS) {
        const aiForSubj = aiData.questions.filter((q) => q.subjectId === subj).slice(0, 3);
        const needPast = Math.max(0, targetPerSubject[subj] - aiForSubj.length);

        const approvedPast = allQuestions.filter(
          (q) =>
            q.subjectId === subj &&
            q.status === 'approved' &&
            q.sourceType === 'past_verified' &&
            !q.imageUrl // Keep round document compact and under Firestore 1 MB limit
        );
        const fallbackApproved = allQuestions.filter(
          (q) => q.subjectId === subj && q.status === 'approved' && !q.imageUrl
        );
        const sourceCandidates = approvedPast.length >= needPast ? approvedPast : fallbackApproved;

        // Shuffle deterministically per new round so each week gets fresh questions
        const shuffled = [...sourceCandidates].sort(() => Math.random() - 0.5);
        const pickedPast: CompetitionQuestion[] = shuffled.slice(0, needPast).map((q) => ({
          id: q.id,
          subjectId: q.subjectId,
          text: q.text,
          options: { ...q.options },
          correctAnswer: q.correctAnswer,
          explanation: q.explanation || '',
          sourceType: 'past_verified',
          examYear: q.examYear,
        }));

        pool.push(...aiForSubj, ...pickedPast);
      }

      const nextSat = getNextSaturdayTimestamp();
      const roundId = `comp-${Date.now()}`;
      const weekLabel = formatCompetitionWeekLabel(nextSat);
      const saveRes = await saveCompetitionRound({
        id: roundId,
        title: roundTitleInput.trim() || 'Saturday UTME Challenge',
        weekLabel,
        status: 'active',
        durationMinutes: COMPETITION_DURATION_MINUTES,
        totalQuestions: COMPETITION_TOTAL_QUESTIONS,
        englishCount: COMPETITION_ENGLISH_COUNT,
        prizeNaira: COMPETITION_PRIZE_NAIRA,
        startsAt: Date.now(),
        endsAt: nextSat + 14 * 60 * 60 * 1000,
        subjectPool: pool,
      });

      if (!saveRes.ok) {
        throw new Error(saveRes.error || 'Failed to save weekly round.');
      }

      setSelectedRoundId(roundId);
      setAdminStatusMsg(`Published! ${pool.length} shared questions are now live.`);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Could not publish competition round.');
      setAdminStatusMsg('');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleCrownWinner = async (targetRound: CompetitionRound, leader: CompetitionEntry) => {
    if (!isAdmin || adminBusy) return;
    setAdminBusy(true);
    setAdminError('');
    setAdminStatusMsg(`Synthesizing Nigerian male AI congratulatory voice note for ${leader.studentName}...`);
    try {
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
              {q.sourceType === 'ai_tough' ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                  <Sparkles className="h-3 w-3" />
                  Tough Challenge
                </span>
              ) : (
                <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  Verified Past {q.examYear ? `(${q.examYear})` : ''}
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
            Creates a shared Saturday round with <strong>3 tough AI questions per subject</strong> + verified past questions (100 Qs: English 40 + 3×20 · 66m 40s · 40s per Q · /400).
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
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Publish New Round
            </button>
          </div>

          {currentRound && (
            <div className="mt-3 flex flex-wrap gap-2">
              {currentRound.status !== 'active' && (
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
              {currentRound.status === 'active' && !topLeader && (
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
            Next Saturday Competition Coming Soon
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            100 questions (English 40 + 3×20) in 66m 40s · 40s per question · Scored /400 · ₦200 airtime for #1!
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
              <div className="flex items-center gap-2">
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

          {myEntry ? (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  Completed · Rank #{myRank || 1}
                </div>
                <span className="text-base font-black text-slate-900">
                  {myEntry.scoreOver400} / 400
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-700">
                <span>
                  {myEntry.correct}/{myEntry.total} correct
                </span>
                <span>Time: {formatMmSs(myEntry.timeUsedSec)}</span>
                <span>
                  {myEntry.selectedSubjects.map((s) => formatSubjectShort(s)).join(' · ')}
                </span>
              </div>
            </div>
          ) : currentRound.status === 'active' ? (
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800">
                  Pick 4 subjects ({selectedSubjects.length}/4)
                </span>
                <span className="text-[11px] text-slate-500">English = 40 · Others = 20 each</span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                {ALL_COMPETITION_SUBJECTS.map((sid) => {
                  const chosen = selectedSubjects.includes(sid);
                  const qty = allocation[sid] ?? 0;
                  return (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => toggleSubject(sid)}
                      className={`rounded-xl border px-3 py-2 text-left transition ${
                        chosen
                          ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <div className="text-xs font-bold capitalize">{sid}</div>
                      <div
                        className={`text-[10px] font-medium ${
                          chosen ? 'text-amber-300' : 'text-slate-500'
                        }`}
                      >
                        {chosen ? `${qty} Qs` : 'Tap to pick'}
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={selectedSubjects.length !== 4 || (!saturdayWindow.isOpen && !isAdmin)}
                onClick={startCompetition}
                className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-300 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600"
              >
                {!saturdayWindow.isOpen && !isAdmin ? (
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
      />

      {/* Round Switcher (only shown when multiple weeks exist) */}
      {rounds.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500">Past weeks:</span>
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
              {r.weekLabel.split(',')[0] || r.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
