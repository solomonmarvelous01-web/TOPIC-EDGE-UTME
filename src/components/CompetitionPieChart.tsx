import { useMemo } from 'react';
import { Award, BarChart3, Users } from 'lucide-react';
import {
  type CompetitionAnalyticsThresholds,
  DEFAULT_COMPETITION_THRESHOLDS,
  computeCompetitionAnalytics,
} from '../utils/competitionLogic';

interface CompetitionPieChartProps {
  entries: Array<{ scoreOver400: number; submittedAt?: number; studentName?: string }>;
  thresholds?: CompetitionAnalyticsThresholds;
  roundLabel?: string;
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

export function CompetitionPieChart({
  entries,
  thresholds = DEFAULT_COMPETITION_THRESHOLDS,
  roundLabel,
}: CompetitionPieChartProps) {
  const stats = useMemo(
    () => computeCompetitionAnalytics(entries, thresholds),
    [entries, thresholds]
  );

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
    <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
            <BarChart3 className="h-3.5 w-3.5" />
            Live Competition Analytics
          </div>
          <h3 className="mt-0.5 font-display text-lg font-bold text-[#0B1F3A]">
            Overall Performance Distribution
          </h3>
          <p className="text-xs text-[#64748B]">
            {roundLabel ? `${roundLabel} · ` : ''}
            Calculated directly from submitted Saturday competition scores.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0B1F3A] tabular-nums">
          <Users className="h-3.5 w-3.5 text-[#D4A017]" />
          {stats.total} Participant{stats.total === 1 ? '' : 's'}
        </span>
      </div>

      {stats.total === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center">
          <Award className="mx-auto h-8 w-8 text-[#94A3B8]" />
          <p className="mt-2 text-sm font-semibold text-[#0B1F3A]">
            No competition submissions yet
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Once students submit their Saturday competition attempt, this pie chart updates
            automatically with exact Passed, Average, and Failed percentages.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid items-center gap-6 md:grid-cols-12">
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
  );
}
