import {
  ArrowRight,
  Atom,
  BookOpen,
  Calculator,
  CheckCircle2,
  FlaskConical,
  Leaf,
  Lock,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Unlock,
} from 'lucide-react';
import { AppPage, Entitlement, Question, SubjectId, SubjectMeta, Topic } from '../types';
import {
  BANK_DETAILS,
  computeSubjectStats,
  formatNaira,
  isEntitlementActive,
} from '../utils/topicEdgeLogic';
import { WhatsAppButton } from './WhatsAppButton';

interface HomePageProps {
  subjects: SubjectMeta[];
  topics: Topic[];
  questions: Question[];
  entitlements: Entitlement[];
  onSelectSubject: (subjectId: SubjectId) => void;
  onOpenLearning?: (subjectId?: SubjectId) => void;
  onOpenQAStudy?: (subjectId: SubjectId) => void;
  onNavigate: (page: AppPage) => void;
  onStartPayment: (subjectId: SubjectId) => void;
}

const SUBJECT_ICONS: Record<SubjectId, typeof Leaf> = {
  biology: Leaf,
  chemistry: FlaskConical,
  physics: Atom,
  english: BookOpen,
  mathematics: Calculator,
};

export function HomePage({
  subjects,
  topics,
  questions,
  entitlements,
  onSelectSubject,
  onOpenLearning,
  onOpenQAStudy,
  onNavigate,
  onStartPayment,
}: HomePageProps) {
  const now = Date.now();
  const totalVerified = subjects.reduce(
    (sum, s) => sum + computeSubjectStats(s.id, questions, s.targetQuestions).verifiedPastCount,
    0
  );
  const totalDemo = subjects.reduce(
    (sum, s) => sum + computeSubjectStats(s.id, questions, s.targetQuestions).demoSampleCount,
    0
  );

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-[#E2E8F0] bg-[#0B1F3A] text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_20%,rgba(212,160,23,0.18),transparent_48%),radial-gradient(circle_at_10%_90%,rgba(59,130,246,0.14),transparent_40%)]" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-22">
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 border border-[#D4A017]/50 bg-[#D4A017]/10 px-3 py-1 text-xs font-semibold tracking-wide text-[#FDE047] rounded-md">
                <Target className="h-3.5 w-3.5" />
                Built for Nigerian JAMB Science Students
              </div>
              <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
                Master Every Topic.
                <br />
                Practise Every Question.
                <br />
                <span className="text-[#FDE047]">Prepare to Excel.</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#CBD5E1] sm:text-lg">
                Stop flipping randomly through examination years. TopicEdge UTME organises
                Biology, Chemistry, Physics, English Language, and Mathematics strictly by
                official JAMB syllabus topic and subtopic—with explanations, built-in scientific
                calculator, and CBT simulation.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => (onOpenLearning ? onOpenLearning() : onNavigate('learning'))}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#D4A017] px-6 py-3.5 text-sm font-bold text-[#0B1F3A] transition hover:bg-[#EAB308]"
                >
                  Start Subject Learning
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('cbt')}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/5 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10"
                >
                  CBT &amp; Topic Practice
                </button>
              </div>

              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-[#CBD5E1]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#FDE047]" />
                  20 free starter questions per subject
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#FDE047]" />
                  4-Subject JAMB Pack: {formatNaira(BANK_DETAILS.defaultPriceNaira)} / UTME Season
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#FDE047]" />
                  Honest question-bank tracking
                </span>
              </div>
            </div>

            {/* Right Structured Hierarchy Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-white/15 bg-white p-6 text-[#0B1F3A] shadow-2xl">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                      How TopicEdge Works
                    </p>
                    <h2 className="mt-0.5 font-display text-lg font-bold text-[#0B1F3A]">
                      Syllabus-First Learning Path
                    </h2>
                  </div>
                  <span className="rounded-md bg-[#FEF9C3] px-2.5 py-1 text-xs font-bold text-[#854D0E]">
                    5 Subjects
                  </span>
                </div>

                <ol className="mt-5 space-y-3">
                  {[
                    {
                      step: '01',
                      title: 'Choose Subject',
                      desc: 'Biology, Chemistry, Physics, English, or Maths.',
                      action: () => {
                        const el = document.getElementById('subjects-grid');
                        if (el) el.scrollIntoView({ behavior: 'smooth' });
                        else onNavigate('subjects');
                      },
                    },
                    {
                      step: '02',
                      title: 'Select Topic & Subtopic',
                      desc: 'Drill Genetics, Electrolysis, Indices, or Concord.',
                      action: () => onSelectSubject('biology'),
                    },
                    {
                      step: '03',
                      title: 'Practise & Calculate',
                      desc: 'Instant explanations + side-by-side scientific calculator.',
                      action: () => onNavigate('practice'),
                    },
                    {
                      step: '04',
                      title: 'Track Topic Mastery',
                      desc: 'Spot weak topics and retry missed questions immediately.',
                      action: () => onNavigate('dashboard'),
                    },
                  ].map((item) => (
                    <li key={item.step}>
                      <button
                        type="button"
                        onClick={item.action}
                        className="group flex w-full items-center gap-3 rounded-xl border border-[#E2E8F0] bg-[#F6F8FB] p-3 text-left transition hover:border-[#0B1F3A] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4A017]"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#0B1F3A] text-xs font-bold tabular-nums text-[#FDE047]">
                          {item.step}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-[#0B1F3A]">{item.title}</div>
                          <div className="text-xs text-[#475569]">{item.desc}</div>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-[#94A3B8] transition group-hover:translate-x-0.5 group-hover:text-[#0B1F3A]" />
                      </button>
                    </li>
                  ))}
                </ol>

                <div className="mt-5 rounded-xl bg-[#EEF2F7] px-4 py-3 text-xs text-[#334155]">
                  <div className="font-bold text-[#0B1F3A] tracking-tight">Live Question Bank Transparency</div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-medium tabular-nums text-[#1E293B]">
                    <span>Verified Past: <strong className="font-bold text-[#0B1F3A]">{totalVerified.toLocaleString()}</strong></span>
                    <span>Sample Demo: <strong className="font-bold text-[#0B1F3A]">{totalDemo.toLocaleString()}</strong></span>
                    <span>Target: <strong className="font-bold text-[#0B1F3A]">10,000</strong></span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5 Subjects Grid */}
      <section id="subjects-grid" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
              Five Core Science Subjects
            </p>
            <h2 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#0B1F3A]">
              Choose Your UTME Subject
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-[#475569]">
              Every subject maintains a separate bank targeting 2,000 authentic verified past
              questions. Counts below always reflect actual loaded items—never inflated targets.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('subjects')}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0B1F3A] hover:text-[#B45309] whitespace-nowrap"
          >
            Compare All Subjects
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((subject) => {
            const Icon = SUBJECT_ICONS[subject.id];
            const stats = computeSubjectStats(subject.id, questions, subject.targetQuestions);
            const topicCount = topics.filter((t) => t.subjectId === subject.id).length;
            const ent =
              entitlements.find((e) => e.subjectId === subject.id && isEntitlementActive(e, now)) ||
              entitlements.find((e) => e.subjectId === subject.id);
            const unlocked = isEntitlementActive(ent, now);
            const pctVerified = Math.min(
              100,
              Math.round((stats.verifiedPastCount / subject.targetQuestions) * 100)
            );

            return (
              <div
                key={subject.id}
                className="group flex flex-col rounded-2xl border border-[#CBD5E1] bg-white p-6 transition hover:border-[#0B1F3A] hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: subject.accentHex }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  {unlocked ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-300 px-2.5 py-1 text-xs font-bold text-emerald-700">
                      <Unlock className="h-3.5 w-3.5" /> Open · Purchased
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-300 px-2.5 py-1 text-xs font-bold text-amber-900 tabular-nums">
                      <Lock className="h-3.5 w-3.5" /> Locked · {formatNaira(BANK_DETAILS.defaultPriceNaira)} Pack
                    </span>
                  )}
                </div>

                <h3 className="mt-4 font-display text-xl font-bold text-[#0B1F3A]">
                  {subject.name}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#475569] flex-1">
                  {subject.description}
                </p>

                <div className="mt-5 rounded-xl bg-[#F6F8FB] p-3 text-xs space-y-1.5 border border-[#E2E8F0]">
                  <div className="flex items-center justify-between font-medium tabular-nums">
                    <span className="text-[#475569]">Verified Past Questions</span>
                    <span className="font-bold text-[#0B1F3A] tracking-tight">
                      {stats.verifiedPastCount.toLocaleString()} / {subject.targetQuestions.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#E2E8F0] overflow-hidden">
                    <div
                      className="h-full bg-[#D4A017] transition-all"
                      style={{ width: `${pctVerified}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#64748B]">
                    <span>{topicCount} syllabus topics</span>
                    <span>
                      {stats.demoSampleCount} Sample Demo · {stats.freeCount} Free
                      {subject.id === 'english' && stats.jambNovelCount > 0 && (
                        <>
                          {' '}· <strong className="text-[#0B1F3A]">{stats.jambNovelCount} JAMB Novel</strong>
                        </>
                      )}
                    </span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLearning ? onOpenLearning(subject.id) : onNavigate('learning')
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B1F3A] px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-[#132E54] whitespace-nowrap"
                  >
                    <BookOpen className="h-4 w-4 text-[#FDE047]" />
                    Learn
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSubject(subject.id)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm font-semibold text-[#0B1F3A] transition hover:border-[#0B1F3A] hover:bg-[#F6F8FB] whitespace-nowrap"
                    title={`Practise ${subject.name} topics and CBT`}
                  >
                    Practise
                  </button>
                  {onOpenQAStudy && (
                    <button
                      type="button"
                      onClick={() => onOpenQAStudy(subject.id)}
                      className={`inline-flex items-center justify-center gap-1 rounded-xl border border-[#CBD5E1] bg-[#EEF2F7] px-3 py-2.5 text-sm font-semibold text-[#0B1F3A] transition hover:border-[#0B1F3A] hover:bg-[#E2E8F0] whitespace-nowrap ${
                        unlocked ? 'col-span-2' : ''
                      }`}
                      title={`Read ${subject.name} questions & answers together without a timer`}
                    >
                      Study Q&amp;A
                    </button>
                  )}
                  {!unlocked && (
                    <button
                      type="button"
                      onClick={() => onStartPayment(subject.id)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#D4A017] bg-[#FEF9C3] px-3 py-2.5 text-sm font-bold text-[#0B1F3A] transition hover:bg-[#FDE047] whitespace-nowrap"
                      title={`Unlock full ${subject.name} access`}
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Unlock Pack
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Summary Card */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#0B1F3A] bg-[#0B1F3A] p-6 text-white">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[#D4A017] px-2.5 py-1 text-xs font-bold text-[#0B1F3A]">
                <Sparkles className="h-3.5 w-3.5" /> Honest Preparation
              </span>
              <h3 className="mt-4 font-display text-xl font-bold text-white">
                Need Help Choosing or Paying?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
                Pick your 4 JAMB subjects for a single {formatNaira(BANK_DETAILS.defaultPriceNaira)}{' '}
                transfer via Union Bank, upload your screenshot, and our administrator unlocks all
                4 subjects live after verification.
              </p>
              <div className="mt-4 rounded-xl border border-white/15 bg-white/5 p-3 text-xs font-medium tabular-nums space-y-1 text-[#E2E8F0]">
                <div>Bank: {BANK_DETAILS.bankName}</div>
                <div>Account: {BANK_DETAILS.accountNumber}</div>
                <div className="truncate">Name: {BANK_DETAILS.accountName}</div>
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => onNavigate('payment-instructions')}
                className="w-full rounded-lg bg-[#D4A017] py-2.5 text-sm font-bold text-[#0B1F3A] hover:bg-[#EAB308]"
              >
                View Payment Instructions
              </button>
              <WhatsAppButton
                label={`Support: ${BANK_DETAILS.whatsappDisplay}`}
                className="w-full"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Why Students Switch */}
      <section className="border-y border-[#E2E8F0] bg-[#F6F8FB] py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold text-[#0B1F3A]">
              Designed Around How You Actually Score Higher
            </h2>
            <p className="mt-2 text-sm text-[#475569]">
              Focused mastery of weak syllabus areas beats blind repetition every time.
            </p>
          </div>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: TrendingUp,
                title: 'Topic Mastery & Weak-Area Alerts',
                desc: 'Track accuracy per topic across Biology, Chemistry, Physics, English, and Maths. Retry missed questions with one click.',
              },
              {
                icon: Calculator,
                title: 'Built-in Scientific Calculator',
                desc: 'Use trig, logs, powers, roots, fractions, and memory functions right beside the question without blocking text or options.',
              },
              {
                icon: ShieldCheck,
                title: 'Zero Fake Past Questions',
                desc: 'Sample starter questions are clearly labelled, and AI-predicted practice questions live in a separate reviewable section.',
              },
            ].map((feat) => (
              <div key={feat.title} className="rounded-2xl border border-[#CBD5E1] bg-white p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0B1F3A] text-[#FDE047]">
                  <feat.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-[#0B1F3A]">
                  {feat.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#475569]">{feat.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
