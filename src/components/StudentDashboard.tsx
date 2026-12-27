import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  BookOpen,
  Camera,
  CheckCircle2,
  Copy,
  Flame,
  Gift,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  RotateCcw,
  Target,
  Trash2,
  TrendingUp,
  Trophy,
  User,
} from 'lucide-react';
import {
  AppNotification,
  AppPage,
  AttemptRecord,
  Entitlement,
  ReferralRecord,
  SubjectId,
  SubjectMeta,
  Topic,
  UserProfile,
} from '../types';
import { computeTopicMastery, isEntitlementActive } from '../utils/topicEdgeLogic';
import {
  buildReferralShareUrl,
  buildReferralWhatsAppUrl,
  computeDailyStudyStreak,
  computeJambReadiness,
  TARGET_COURSE_PRESETS,
} from '../utils/jambReadiness';
import { compressProfileImage, getInitials } from '../utils/profileImage';

interface StudentDashboardProps {
  user: UserProfile | null;
  subjects: SubjectMeta[];
  topics: Topic[];
  attempts: AttemptRecord[];
  entitlements: Entitlement[];
  notifications: AppNotification[];
  referrals?: ReferralRecord[];
  onNavigate: (page: AppPage) => void;
  onSelectSubject: (id: SubjectId) => void;
  onRetryWrong: (subjectId: SubjectId, wrongIds: string[]) => void;
  onUnlockSubject: (id: SubjectId) => void;
  onMarkNotificationsRead: () => void;
  onRefreshAccess?: () => Promise<void>;
  onOpenQAStudy?: (subjectId: SubjectId) => void;
  onUpdatePhoto?: (photoUrl: string) => Promise<void>;
}

export function StudentDashboard({
  user,
  subjects,
  topics,
  attempts,
  entitlements,
  notifications,
  referrals = [],
  onNavigate,
  onSelectSubject,
  onRetryWrong,
  onUnlockSubject,
  onMarkNotificationsRead,
  onRefreshAccess,
  onOpenQAStudy,
  onUpdatePhoto,
}: StudentDashboardProps) {
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const TARGET_KEY = `topicedge_target_score_v1_${user?.uid || 'guest'}`;
  const [targetCourseId, setTargetCourseId] = useState<string>(() => {
    try {
      return window.localStorage.getItem(TARGET_KEY) || 'medicine';
    } catch {
      return 'medicine';
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(TARGET_KEY, targetCourseId);
    } catch {
      // Ignore storage errors
    }
  }, [TARGET_KEY, targetCourseId]);

  const selectedCourse =
    TARGET_COURSE_PRESETS.find((c) => c.id === targetCourseId) || TARGET_COURSE_PRESETS[0];

  const now = Date.now();
  const totalSessions = attempts.length;
  const totalQ = attempts.reduce((acc, a) => acc + a.total, 0);
  const totalCorrect = attempts.reduce((acc, a) => acc + a.correct, 0);
  const totalWrong = attempts.reduce((acc, a) => acc + a.incorrect + a.unanswered, 0);
  const avgPct = totalQ > 0 ? Math.round((totalCorrect / totalQ) * 100) : 0;
  const bestPct = attempts.reduce((best, a) => Math.max(best, a.percentage), 0);

  const readiness = useMemo(
    () =>
      computeJambReadiness({
        attempts,
        subjects,
        topics,
        targetScore: selectedCourse.targetScore,
      }),
    [attempts, subjects, topics, selectedCourse.targetScore]
  );

  const streak = useMemo(() => computeDailyStudyStreak(attempts, now), [attempts, now]);

  const inviteUrl = useMemo(() => {
    if (!user?.studentCode) return '';
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://topicedge.ng';
    return buildReferralShareUrl(origin, user.studentCode);
  }, [user?.studentCode]);

  const myReferrals = useMemo(() => {
    if (!user) return [];
    return referrals.filter(
      (r) =>
        r.referrerUid === user.uid ||
        (user.studentCode && r.referrerCode.toUpperCase() === user.studentCode.toUpperCase())
    );
  }, [referrals, user]);
  const eligibleBonusCount = myReferrals.filter((r) => r.airtimeStatus === 'eligible' || r.airtimeStatus === 'paid').length;
  const paidBonusNaira = myReferrals.filter((r) => r.airtimeStatus === 'paid').length * 100;

  const weakTopics: Array<{
    subjectId: SubjectId;
    subjectName: string;
    topicName: string;
    accuracyPct: number;
  }> = [];

  subjects.forEach((s) => {
    computeTopicMastery(s.id, topics, attempts)
      .filter((m) => m.attemptsCount > 0 && m.accuracyPct < 70)
      .forEach((m) =>
        weakTopics.push({
          subjectId: s.id,
          subjectName: s.name,
          topicName: m.topicName,
          accuracyPct: m.accuracyPct,
        })
      );
  });

  const latestWrongAttempt = attempts.find((a) => a.wrongQuestionIds.length > 0);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
              Student Workspace {user ? `· ${user.studentCode}` : ''}
            </p>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                streak.currentStreakDays > 0
                  ? 'bg-orange-100 text-orange-800 border border-orange-300'
                  : 'bg-slate-100 text-slate-600 border border-slate-200'
              }`}
            >
              <Flame className="h-3 w-3" />
              {streak.currentStreakDays > 0
                ? `${streak.currentStreakDays}-day streak`
                : 'Start streak today'}
            </span>
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold text-[#0B1F3A]">
            Welcome{user ? `, ${user.fullName.split(' ')[0]}` : ''}
          </h1>
          <p className="text-sm text-[#475569]">
            Track your /400 score, daily streak, unlocked subjects, and ₦100 airtime referrals.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {latestWrongAttempt && (
            <button
              type="button"
              onClick={() =>
                onRetryWrong(latestWrongAttempt.subjectId, latestWrongAttempt.wrongQuestionIds)
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A017] bg-[#FEF9C3] px-4 py-2.5 text-xs font-bold text-[#854D0E] hover:bg-[#FEF08A]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Missed Questions ({latestWrongAttempt.wrongQuestionIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('full-mock')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A017] px-4 py-2.5 text-xs font-bold text-[#071529] hover:bg-[#FDE047]"
          >
            <Trophy className="h-3.5 w-3.5" />
            Full 4-Subject Mock (/400)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('subjects')}
            className="rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
          >
            Start Practice
          </button>
        </div>
      </div>

      {/* Student Profile Card — Photo Upload & Account Details */}
      {user && (
        <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            {/* Profile Picture Upload Box */}
            <div className="flex items-center gap-4 shrink-0">
              <div className="relative group">
                <div className="h-24 w-24 sm:h-28 sm:w-28 overflow-hidden rounded-2xl border-2 border-[#0B1F3A]/15 bg-[#0B1F3A] flex items-center justify-center shadow-sm">
                  {user.photoUrl ? (
                    <img
                      src={user.photoUrl}
                      alt={user.fullName}
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="font-display text-3xl font-extrabold text-[#FDE047]">
                      {getInitials(user.fullName)}
                    </span>
                  )}
                </div>
                <label
                  className={`absolute -bottom-2 -right-2 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border-2 border-white bg-[#D4A017] text-[#0B1F3A] shadow-md transition hover:bg-[#EAB308] ${
                    photoBusy ? 'opacity-60 pointer-events-none' : ''
                  }`}
                  title="Upload or change profile picture"
                >
                  <Camera className="h-4 w-4" />
                  <input
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file || !onUpdatePhoto) return;
                      setPhotoBusy(true);
                      setPhotoMsg(null);
                      try {
                        const compressed = await compressProfileImage(file);
                        await onUpdatePhoto(compressed);
                        setPhotoMsg({ type: 'ok', text: 'Profile picture saved!' });
                      } catch (err) {
                        setPhotoMsg({
                          type: 'err',
                          text: err instanceof Error ? err.message : 'Could not upload photo.',
                        });
                      } finally {
                        setPhotoBusy(false);
                      }
                    }}
                  />
                </label>
              </div>
              <div className="sm:hidden min-w-0">
                <div className="font-display text-lg font-extrabold text-[#0B1F3A] truncate">
                  {user.fullName}
                </div>
                <div className="font-mono text-xs font-semibold text-[#B45309]">
                  {user.studentCode}
                </div>
              </div>
            </div>

            {/* Account Details Grid */}
            <div className="flex-1 min-w-0 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="hidden sm:block min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                    My Account Profile
                  </div>
                  <h2 className="font-display text-xl font-extrabold text-[#0B1F3A] truncate">
                    {user.fullName}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('chat')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Study Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('profile')}
                    className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                  >
                    Edit Details
                  </button>
                  {user.photoUrl && onUpdatePhoto && (
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={async () => {
                        setPhotoBusy(true);
                        setPhotoMsg(null);
                        try {
                          await onUpdatePhoto('');
                          setPhotoMsg({ type: 'ok', text: 'Photo removed.' });
                        } finally {
                          setPhotoBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      title="Remove profile picture"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#64748B]">
                    <User className="h-3 w-3 text-[#0B1F3A]" /> Full Name
                  </div>
                  <div className="mt-0.5 font-bold text-[#0B1F3A] truncate">{user.fullName}</div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#64748B]">
                    <Mail className="h-3 w-3 text-[#0B1F3A]" /> Email / Gmail
                  </div>
                  <div className="mt-0.5 font-bold text-[#0B1F3A] truncate" title={user.email}>
                    {user.email}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#64748B]">
                    <Phone className="h-3 w-3 text-[#0B1F3A]" /> Phone / Student ID
                  </div>
                  <div className="mt-0.5 font-mono font-bold text-[#0B1F3A] truncate">
                    {user.whatsapp || 'Not added'} · {user.studentCode}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-[#64748B]">
                  {photoBusy
                    ? 'Uploading your picture...'
                    : 'Tap the gold camera icon on your picture box to upload or change your photo.'}
                </span>
                {photoMsg && (
                  <span
                    className={`font-bold ${
                      photoMsg.type === 'ok' ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {photoMsg.text}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* JAMB 400-Score Readiness Tracker & Priority Focus Coach */}
      <section className="rounded-2xl border border-[#1E3A5F] bg-[#0B1F3A] p-5 sm:p-6 text-white shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FDE047]">
              <Target className="h-3.5 w-3.5" />
              JAMB UTME 400-Score Readiness Tracker
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums">
              {readiness.practicedSubjectsCount === 0 ? (
                <span>Ready to measure your /400 score</span>
              ) : readiness.practicedSubjectsCount === 4 ? (
                <span>
                  {readiness.estimatedScoreOutOf400}
                  <span className="text-lg font-semibold text-slate-300"> / 400 estimated</span>
                </span>
              ) : (
                <span>
                  {readiness.projectedFullScoreOutOf400}
                  <span className="text-lg font-semibold text-slate-300">
                    {' '}
                    / 400 pace ({readiness.practicedSubjectsCount} of 4 subjects tested)
                  </span>
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-300">
              {readiness.status === 'no_data'
                ? 'Complete any short Topic Practice or CBT session to unlock your real projected score out of 400.'
                : readiness.status === 'on_track'
                ? `You are ${Math.abs(readiness.gapToTarget)} pts above your ${selectedCourse.label} target (${selectedCourse.targetScore}/400). Keep defending your lead!`
                : `You are ${readiness.gapToTarget} pts away from your ${selectedCourse.label} target (${selectedCourse.targetScore}/400). Focus on the priority topics below.`}
            </p>
          </div>

          <div className="shrink-0 space-y-1.5">
            <label
              htmlFor="target-course-select"
              className="block text-[10px] font-bold uppercase tracking-wider text-slate-300"
            >
              My Target Course &amp; Score
            </label>
            <select
              id="target-course-select"
              value={selectedCourse.id}
              onChange={(e) => setTargetCourseId(e.target.value)}
              className="w-full sm:w-64 rounded-lg border border-[#2C4E7C] bg-[#132E54] px-3 py-2 text-xs font-bold text-[#FDE047] focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
            >
              {TARGET_COURSE_PRESETS.map((c) => (
                <option key={c.id} value={c.id} className="bg-[#0B1F3A] text-white">
                  {c.label} — {c.targetScore}/400
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1.5 text-[10px] text-slate-300">
              <span
                className={`rounded px-1.5 py-0.5 font-bold ${
                  selectedCourse.competitionLevel === 'Very High'
                    ? 'bg-red-500/25 text-red-200'
                    : selectedCourse.competitionLevel === 'High'
                    ? 'bg-amber-500/25 text-amber-200'
                    : 'bg-emerald-500/25 text-emerald-200'
                }`}
              >
                {selectedCourse.competitionLevel} Competition
              </span>
            </div>
          </div>
        </div>
        <p className="mt-2 text-[11px] text-slate-300/90 italic">
          {selectedCourse.competitionNote}
        </p>

        {/* Target Progress Bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300 mb-1">
            <span>Progress toward {selectedCourse.targetScore} / 400</span>
            <span className="font-mono text-[#FDE047] tabular-nums">{readiness.progressPct}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                readiness.status === 'on_track'
                  ? 'bg-emerald-400'
                  : readiness.status === 'close'
                  ? 'bg-[#FDE047]'
                  : 'bg-amber-400'
              }`}
              style={{ width: `${readiness.progressPct}%` }}
            />
          </div>
        </div>

        {/* 4-Subject /100 Breakdown */}
        <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {readiness.subjectRows.map((row) => (
            <div
              key={row.subjectId}
              className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5"
            >
              <div className="text-[11px] font-semibold text-slate-300 truncate">
                {row.subjectName}
              </div>
              <div className="mt-0.5 flex items-baseline justify-between">
                <span className="font-display text-xl font-extrabold text-white tabular-nums">
                  {row.hasAttempts ? `${row.projectedOutOf100}` : '—'}
                  <span className="text-xs font-medium text-slate-400">/100</span>
                </span>
                <span className="text-[10px] text-slate-400 tabular-nums">
                  {row.hasAttempts ? `${row.attemptedQuestions} Qs` : 'Not started'}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Priority Next Study Coach */}
        {readiness.priorityTopics.length > 0 && (
          <div className="mt-4 border-t border-white/10 pt-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#FDE047] mb-2">
              Your Top 3 Priority Focus Topics
            </div>
            <div className="grid gap-2.5 md:grid-cols-3">
              {readiness.priorityTopics.map((pt) => (
                <div
                  key={`${pt.subjectId}-${pt.topicId}`}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-white/15 bg-white/8 p-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase">
                      <span className="text-slate-300">{pt.subjectName}</span>
                      <span
                        className={
                          pt.reason === 'weak' ? 'text-amber-300 font-mono' : 'text-sky-300'
                        }
                      >
                        {pt.reason === 'weak' ? `${pt.accuracyPct}% acc` : 'Next up'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs font-bold text-white leading-snug">
                      {pt.topicName}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenQAStudy ? onOpenQAStudy(pt.subjectId) : onSelectSubject(pt.subjectId)
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#D4A017] px-2.5 py-1.5 text-[11px] font-bold text-[#071529] hover:bg-[#FDE047]"
                    >
                      <BookOpen className="h-3 w-3" /> Study Q&amp;A
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectSubject(pt.subjectId)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20"
                    >
                      Practise <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {[
          { label: 'Sessions', value: totalSessions },
          { label: 'Attempted', value: totalQ },
          { label: 'Correct', value: totalCorrect },
          { label: 'Wrong / Skip', value: totalWrong },
          { label: 'Avg Score', value: `${avgPct}%` },
          { label: 'Best Score', value: `${bestPct}%` },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-[#CBD5E1] bg-white p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              {k.label}
            </div>
            <div className="mt-1 font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
              {k.value}
            </div>
          </div>
        ))}
      </div>

      {/* Invite Friends — Earn ₦100 Airtime Study Bonus */}
      {user && (
        <section className="rounded-2xl border border-emerald-300 bg-gradient-to-r from-emerald-50 to-teal-50 p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                <Gift className="h-4 w-4" />
                Study-Group Referral Bonus · Earn ₦100 Airtime
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#0B1F3A]">
                Invite a classmate &amp; earn ₦100 airtime when they subscribe
              </h2>
              <p className="text-xs text-[#334155]">
                Share your personal link below. When your friend registers with their phone number
                and unlocks the <strong>₦2,000 4-subject pack</strong>, your phone number ({user.whatsapp || 'add in Profile'})
                is automatically flagged on our admin board for a <strong>₦100 airtime bonus</strong>!
              </p>
              <div className="pt-1 flex flex-wrap gap-3 text-xs font-bold text-[#0B1F3A]">
                <span>Invited: <strong className="font-mono">{myReferrals.length}</strong></span>
                <span>Qualified: <strong className="font-mono text-emerald-700">{eligibleBonusCount}</strong></span>
                <span>Airtime Sent: <strong className="font-mono text-emerald-700">₦{paidBonusNaira}</strong></span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (!inviteUrl) return;
                  navigator.clipboard?.writeText(inviteUrl).catch(() => {});
                  setCopiedInvite(true);
                  window.setTimeout(() => setCopiedInvite(false), 2000);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0B1F3A] bg-white px-4 py-2.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedInvite ? 'Link Copied!' : `Copy Invite Link (${user.studentCode})`}
              </button>
              <a
                href={buildReferralWhatsAppUrl(inviteUrl, user.fullName)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#15803D] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#166534]"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Share on WhatsApp
              </a>
            </div>
          </div>
        </section>
      )}

      {/* Notifications */}
      {notifications.length > 0 && (
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="inline-flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
              <Bell className="h-4 w-4 text-[#D4A017]" />
              Notifications {unreadCount > 0 ? `(${unreadCount} new)` : ''}
            </h2>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkNotificationsRead}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="space-y-2">
            {notifications.slice(0, 4).map((n) => (
              <div
                key={n.id}
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  n.read
                    ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
                    : 'border-[#D4A017]/60 bg-[#FEF9C3]/50 text-[#0B1F3A]'
                }`}
              >
                <div className="font-bold">{n.title}</div>
                <div className="mt-0.5">{n.message}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Topics to Improve */}
      {weakTopics.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <h2 className="inline-flex items-center gap-2 font-display text-base font-bold text-amber-950">
            <AlertCircle className="h-4 w-4 text-amber-700" />
            Topics You Need to Improve
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {weakTopics.map((wt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectSubject(wt.subjectId)}
                className="flex items-center justify-between rounded-xl border border-amber-200 bg-white px-4 py-3 text-left transition hover:border-amber-500"
              >
                <div>
                  <div className="text-xs font-bold text-[#64748B]">{wt.subjectName}</div>
                  <div className="text-sm font-bold text-[#0B1F3A]">{wt.topicName}</div>
                </div>
                <span className="font-mono text-sm font-extrabold text-amber-700 tabular-nums">
                  {wt.accuracyPct}%
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Subject Access Overview */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-xl font-bold text-[#0B1F3A]">
            My Subjects &amp; Access Status
          </h2>
          {onRefreshAccess && (
            <button
              type="button"
              onClick={() => void onRefreshAccess()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#F6F8FB]"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#D4A017]" />
              Refresh Access
            </button>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((subject) => {
            const ent =
              entitlements.find((e) => e.subjectId === subject.id && isEntitlementActive(e, now)) ||
              entitlements.find((e) => e.subjectId === subject.id);
            const active = isEntitlementActive(ent, now);
            const mastery = computeTopicMastery(subject.id, topics, attempts);
            const attemptedTopics = mastery.filter((m) => m.attemptsCount > 0);
            const avgMastery =
              attemptedTopics.length > 0
                ? Math.round(
                    attemptedTopics.reduce((sum, m) => sum + m.accuracyPct, 0) /
                      attemptedTopics.length
                  )
                : 0;

            return (
              <div
                key={subject.id}
                className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-lg font-bold text-[#0B1F3A]">
                    {subject.name}
                  </span>
                  {active ? (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                      <Lock className="h-3 w-3" /> Free Starter
                    </span>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-[#475569] mb-1">
                    <span className="inline-flex items-center gap-1">
                      <TrendingUp className="h-3.5 w-3.5" /> Mastery Average
                    </span>
                    <span className="font-mono font-bold tabular-nums">{avgMastery}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#E2E8F0] overflow-hidden">
                    <div
                      className="h-full bg-[#0B1F3A]"
                      style={{ width: `${avgMastery}%` }}
                    />
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectSubject(subject.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#0B1F3A] py-2 text-xs font-semibold text-white hover:bg-[#132E54]"
                  >
                    Practise <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  {!active && (
                    <button
                      type="button"
                      onClick={() => onUnlockSubject(subject.id)}
                      className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#FEF9C3]"
                    >
                      Unlock
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Activity */}
      <div className="rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden">
        <div className="border-b border-[#E2E8F0] px-5 py-3.5 font-display text-base font-bold text-[#0B1F3A]">
          Recent Practice History
        </div>
        {attempts.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            No sessions recorded yet. Start any free topic to begin tracking your progress.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F6F8FB] text-xs uppercase text-[#475569]">
                <tr>
                  <th className="px-4 py-2.5">Subject</th>
                  <th className="px-4 py-2.5">Mode</th>
                  <th className="px-4 py-2.5">Score</th>
                  <th className="px-4 py-2.5">Accuracy</th>
                  <th className="px-4 py-2.5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {attempts.slice(0, 8).map((a) => {
                  const s = subjects.find((x) => x.id === a.subjectId);
                  return (
                    <tr key={a.id}>
                      <td className="px-4 py-2.5 font-semibold text-[#0B1F3A]">{s?.name || a.subjectId}</td>
                      <td className="px-4 py-2.5 capitalize text-[#475569]">{a.mode}</td>
                      <td className="px-4 py-2.5 font-mono tabular-nums">
                        {a.correct} / {a.total}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-bold tabular-nums">{a.percentage}%</td>
                      <td className="px-4 py-2.5 text-xs text-[#64748B]">
                        {new Date(a.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
