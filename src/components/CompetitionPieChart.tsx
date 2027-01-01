import { useMemo } from 'react';
import { Award, BarChart3, Crown, Medal, Trophy, Users } from 'lucide-react';
import {
  type CompetitionAnalyticsThresholds,
  DEFAULT_COMPETITION_THRESHOLDS,
  computeCompetitionAnalytics,
  formatMmSs,
  formatSubjectShort,
  sortLeaderboardEntries,
} from '../utils/competitionLogic';
import type { CompetitionEntry, SubjectId } from '../types';

interface CompetitionPieChartProps {
  entries: Array<{
    uid?: string;
    studentName?: string;
    studentPhotoUrl?: string;
    selectedSubjects?: SubjectId[];
    scoreOver400: number;
    timeUsedSec?: number;
    submittedAt?: number;
  }>;
  thresholds?: CompetitionAnalyticsThresholds;
  roundLabel?: string;
  currentUserUid?: string;
}

interface SliceSpec {
  label: string;
  count: number;
  pct: number;
  color: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  rangeText: string;
}

const POSITION_META: Array<{
  rank: number;
  label: string;
  shortLabel: string;
  cardClass: string;
  badgeClass: string;
  scoreClass: string;
}> = [
  {
    rank: 1,
    label: '1st Position · Winner',
    shortLabel: '1st',
    cardClass: 'border-amber-300 bg-gradient-to-br from-amber-50 to-yellow-50/70',
    badgeClass: 'bg-amber-400 text-slate-950',
    scoreClass: 'text-amber-800',
  },
  {
    rank: 2,
    label: '2nd Position',
    shortLabel: '2nd',
    cardClass: 'border-slate-300 bg-gradient-to-br from-slate-50 to-slate-100/80',
    badgeClass: 'bg-slate-300 text-slate-900',
    scoreClass: 'text-slate-800',
  },
  {
    rank: 3,
    label: '3rd Position',
    shortLabel: '3rd',
    cardClass: 'border-orange-300 bg-gradient-to-br from-orange-50 to-amber-50/60',
    badgeClass: 'bg-orange-300 text-orange-950',
    scoreClass: 'text-orange-900',
  },
  {
    rank: 4,
    label: '4th Position',
    shortLabel: '4th',
    cardClass: 'border-slate-200 bg-slate-50/70',
    badgeClass: 'bg-white text-slate-700 border border-slate-300',
    scoreClass: 'text-slate-900',
  },
  {
    rank: 5,
    label: '5th Position',
    shortLabel: '5th',
    cardClass: 'border-slate-200 bg-slate-50/70',
    badgeClass: 'bg-white text-slate-700 border border-slate-300',
    scoreClass: 'text-slate-900',
  },
  {
    rank: 6,
    label: '6th Position',
    shortLabel: '6th',
    cardClass: 'border-slate-200 bg-slate-50/70',
    badgeClass: 'bg-white text-slate-700 border border-slate-300',
    scoreClass: 'text-slate-900',
  },
];

function getInitials(name?: string): string {
  const parts = String(name || 'S').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'ST';
}

export function CompetitionPieChart({
  entries,
  thresholds = DEFAULT_COMPETITION_THRESHOLDS,
  roundLabel,
  currentUserUid,
}: CompetitionPieChartProps) {
  const stats = useMemo(
    () => computeCompetitionAnalytics(entries, thresholds),
    [entries, thresholds]
  );

  // Live ranked Top 6 (score desc -> fastest time -> earliest submission)
  const topSix = useMemo(() => {
    const normalized: CompetitionEntry[] = entries.map((e, idx) => ({
      uid: e.uid || `entry-${idx}`,
      studentName: e.studentName || 'Student',
      studentPhotoUrl: e.studentPhotoUrl,
      phoneMasked: 'Hidden',
      selectedSubjects: Array.isArray(e.selectedSubjects) ? e.selectedSubjects : [],
      scoreOver400: Number(e.scoreOver400 || 0),
      correct: 0,
      wrong: 0,
      unanswered: 0,
      total: 100,
      timeUsedSec: Number(e.timeUsedSec ?? 0),
      subjectScores: {},
      submittedAt: Number(e.submittedAt ?? idx),
    }));
    return sortLeaderboardEntries(normalized).slice(0, 6);
  }, [entries]);

  const slices: SliceSpec[] = [
    {
      label: 'Passed',
      count: stats.passedCount,
      pct: stats.passedPct,
      color: '#059669',
      bgClass: 'bg-emerald-50',
      textClass: 'text-emerald-900',
      borderClass: 'border-emerald-200',
      rangeText: `${stats.passedMinPct}% and above`,
    },
    {
      label: 'Average',
      count: stats.averageCount,
      pct: stats.averagePct,
      color: '#D4A017',
      bgClass: 'bg-amber-50',
      textClass: 'text-amber-900',
      borderClass: 'border-amber-200',
      rangeText: `${stats.averageMinPct}% – ${(stats.passedMinPct - 0.1).toFixed(1)}%`,
    },
    {
      label: 'Failed',
      count: stats.failedCount,
      pct: stats.failedPct,
      color: '#DC2626',
      bgClass: 'bg-red-50',
      textClass: 'text-red-900',
      borderClass: 'border-red-200',
      rangeText: `Below ${stats.averageMinPct}%`,
    },
  ];

  // Build crisp SVG donut arc paths
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  return (
    <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-sm space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
            <BarChart3 className="h-3.5 w-3.5" />
            Live Competition Analysis
          </div>
          <h3 className="mt-0.5 font-display text-lg font-bold text-[#0B1F3A]">
            Overall Performance &amp; Live Rankings (1st – 6th)
          </h3>
          <p className="text-xs text-[#64748B]">
            {roundLabel ? `${roundLabel} · ` : ''}
            Updates live as contestants submit — higher scores automatically move up.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0B1F3A] tabular-nums">
          <Users className="h-3.5 w-3.5 text-[#D4A017]" />
          {stats.total} Participant{stats.total === 1 ? '' : 's'}
        </span>
      </div>

      {/* ASPECT 1: Live Top Scorers (1st Winner – 6th Position) */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" />
            <h4 className="text-sm font-extrabold text-[#0B1F3A]">
              Top Scorers · 1st Winner to 6th Position
            </h4>
          </div>
          <span className="text-[11px] font-semibold text-[#64748B]">
            Ranked by score, then fastest time
          </span>
        </div>

        {/* Podium: 1st, 2nd, 3rd */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {POSITION_META.slice(0, 3).map((meta, idx) => {
            const player = topSix[idx] || null;
            const isMe = Boolean(player && currentUserUid && player.uid === currentUserUid);
            return (
              <div
                key={meta.rank}
                className={`rounded-xl border p-3 transition ${
                  player ? meta.cardClass : 'border-dashed border-slate-300 bg-white/80'
                } ${isMe ? 'ring-2 ring-emerald-500' : ''}`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold ${meta.badgeClass}`}
                  >
                    {meta.rank === 1 ? (
                      <Crown className="h-3 w-3" />
                    ) : (
                      <Medal className="h-3 w-3" />
                    )}
                    {meta.label}
                  </span>
                  {isMe && (
                    <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                      You
                    </span>
                  )}
                </div>

                {player ? (
                  <div className="mt-2.5 flex items-center gap-2.5">
                    {player.studentPhotoUrl ? (
                      <img
                        src={player.studentPhotoUrl}
                        alt={player.studentName}
                        loading="lazy"
                        decoding="async"
                        className="h-9 w-9 shrink-0 rounded-full border border-white object-cover shadow-sm"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-amber-300">
                        {getInitials(player.studentName)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-extrabold text-slate-900">
                        {player.studentName}
                      </div>
                      <div className="text-[10px] font-medium text-slate-600 truncate">
                        {formatMmSs(player.timeUsedSec)}
                        {player.selectedSubjects.length > 0
                          ? ` · ${player.selectedSubjects.map((s) => formatSubjectShort(s)).join('/')}`
                          : ''}
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <div className={`text-sm font-black ${meta.scoreClass}`}>
                        {player.scoreOver400}
                      </div>
                      <div className="text-[9px] font-semibold text-slate-500">/ 400</div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 text-[11px] font-medium text-slate-400">
                    Waiting for {meta.shortLabel} place contestant…
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Positions 4th, 5th, 6th */}
        <div className="mt-2.5 space-y-1.5">
          {POSITION_META.slice(3, 6).map((meta, offset) => {
            const player = topSix[offset + 3] || null;
            const isMe = Boolean(player && currentUserUid && player.uid === currentUserUid);
            return (
              <div
                key={meta.rank}
                className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition ${
                  player ? meta.cardClass : 'border-dashed border-slate-200 bg-white/70'
                } ${isMe ? 'ring-2 ring-emerald-500' : ''}`}
              >
                <span
                  className={`flex h-6 w-12 shrink-0 items-center justify-center rounded-md text-[10px] font-extrabold ${meta.badgeClass}`}
                >
                  {meta.shortLabel}
                </span>
                {player ? (
                  <>
                    {player.studentPhotoUrl ? (
                      <img
                        src={player.studentPhotoUrl}
                        alt={player.studentName}
                        loading="lazy"
                        decoding="async"
                        className="h-7 w-7 shrink-0 rounded-full border border-white object-cover"
                      />
                    ) : (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-amber-300">
                        {getInitials(player.studentName)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-bold text-slate-900">
                          {player.studentName}
                        </span>
                        {isMe && (
                          <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                            You
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {formatMmSs(player.timeUsedSec)}
                        {player.selectedSubjects.length > 0
                          ? ` · ${player.selectedSubjects.map((s) => formatSubjectShort(s)).join(' · ')}`
                          : ''}
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <span className="text-sm font-black text-slate-900">
                        {player.scoreOver400}
                      </span>
                      <span className="ml-0.5 text-[10px] font-semibold text-slate-500">/400</span>
                    </div>
                  </>
                ) : (
                  <span className="text-[11px] font-medium text-slate-400">
                    Waiting for {meta.label.toLowerCase()}…
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ASPECT 2: Overall Performance Pie Chart Distribution */}
      <div className="border-t border-slate-200 pt-5">
        <div className="mb-3 flex items-center gap-2">
          <Award className="h-4 w-4 text-emerald-600" />
          <h4 className="text-sm font-extrabold text-[#0B1F3A]">
            Overall Score Distribution (Pie Chart)
          </h4>
        </div>

        {stats.total === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center">
            <Award className="mx-auto h-7 w-7 text-[#94A3B8]" />
            <p className="mt-2 text-sm font-semibold text-[#0B1F3A]">
              No competition submissions yet
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Once the first student submits, they immediately appear as <strong>1st Position</strong> above and this pie chart updates live with Passed, Average, and Failed percentages.
            </p>
          </div>
        ) : (
          <div className="grid items-center gap-6 md:grid-cols-12">
            {/* SVG Donut / Pie Chart */}
            <div className="flex flex-col items-center justify-center md:col-span-5">
              <div className="relative h-48 w-48">
                <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90" role="img" aria-label="Competition performance pie chart showing Passed, Average, and Failed percentages">
                  <circle
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="26"
                  />
                  {slices.map((s) => {
                    if (s.pct <= 0) return null;
                    const dash = (s.pct / 100) * circumference;
                    const offset = runningOffset;
                    runningOffset += dash;
                    return (
                      <circle
                        key={s.label}
                        cx="80"
                        cy="80"
                        r={radius}
                        fill="none"
                        stroke={s.color}
                        strokeWidth="26"
                        strokeDasharray={`${dash} ${circumference - dash}`}
                        strokeDashoffset={-offset}
                      >
                        <title>
                          {s.label}: {s.count} student{s.count === 1 ? '' : 's'} ({s.pct}%)
                        </title>
                      </circle>
                    );
                  })}
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                    Pass Rate
                  </span>
                  <span className="font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                    {stats.passedPct}%
                  </span>
                  <span className="text-[10px] font-medium text-[#64748B]">
                    Avg {stats.averageScoreOver400}/400
                  </span>
                </div>
              </div>
            </div>

            {/* Category Breakdown */}
            <div className="space-y-3 md:col-span-7">
              {slices.map((s) => (
                <div
                  key={s.label}
                  className={`rounded-xl border p-3.5 ${s.bgClass} ${s.borderClass}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: s.color }}
                      />
                      <div>
                        <div className={`text-sm font-bold ${s.textClass}`}>{s.label}</div>
                        <div className="text-[11px] text-[#475569]">{s.rangeText}</div>
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className={`text-lg font-extrabold ${s.textClass}`}>{s.pct}%</div>
                      <div className="text-[11px] font-semibold text-[#475569]">
                        {s.count} student{s.count === 1 ? '' : 's'}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/80">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, s.pct)}%`, backgroundColor: s.color }}
                    />
                  </div>
                </div>
              ))}

              <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">Highest</div>
                  <div className="font-mono text-sm font-extrabold text-[#0B1F3A] tabular-nums">
                    {stats.highestScoreOver400}/400
                  </div>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">Average</div>
                  <div className="font-mono text-sm font-extrabold text-[#0B1F3A] tabular-nums">
                    {stats.averageScoreOver400}/400
                  </div>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">Lowest</div>
                  <div className="font-mono text-sm font-extrabold text-[#0B1F3A] tabular-nums">
                    {stats.lowestScoreOver400}/400
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
