/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Component, ErrorInfo, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteUser, onAuthStateChanged } from 'firebase/auth';
import {
  AppNotification,
  AppPage,
  AttemptRecord,
  AuditLogEntry,
  Entitlement,
  PaymentRecord,
  PlatformSettings,
  Question,
  ReferralRecord,
  StudyGroup,
  SubjectId,
  SubjectMeta,
  Topic,
  UserProfile,
} from './types';
import { INITIAL_SUBJECTS, INITIAL_TOPICS } from './data/syllabus';
import {
  INITIAL_PASSAGES,
  INITIAL_POSSIBLE_QUESTIONS,
  INITIAL_QUESTIONS,
} from './data/questions';
import {
  BANK_DETAILS,
  MAX_BUNDLE_SUBJECTS,
  buildBundleNarration,
  calculateBundleTotal,
  formatAccessDetail,
  getPaymentSubjectIds,
  isEntitlementActive,
} from './utils/topicEdgeLogic';
import {
  ADMIN_EMAIL,
  adminDeleteCloudPayment,
  adminDeleteStudyGroup,
  adminGrantManualEntitlementCloud,
  adminMarkReferralPaid,
  adminMarkReferralSubscribed,
  adminResetAllPaymentsAndUnlocks,
  adminReviewStudyGroup,
  adminUpdateCloudPaymentStatus,
  auth,
  autoJoinOfficialGroupsCloud,
  batchDeleteCloudQuestions,
  batchSaveCloudQuestions,
  checkIsAdminCloud,
  createOfficialCompetitionGroup,
  createOfficialInteractionGroup,
  createOfficialStudyGroup,
  deleteCloudQuestion,
  ensureCloudUserProfile,
  fetchCloudQuestionsForSync,
  fetchCloudReferrals,
  fetchCloudStudentData,
  findCloudUserIdsByEmail,
  formatFirebaseAuthError,
  isBootstrappedAdminEmail,
  joinStudyGroup,
  leaveStudyGroup,
  makeStudentCode,
  registerWithEmailPassword,
  saveCloudAttempt,
  saveCloudPayment,
  saveCloudQuestion,
  saveCloudReferral,
  setStudyGroupPostMode,
  signInWithEmailPassword,
  signInWithGoogle,
  signOutUser,
  subscribeAdminPayments,
  subscribeStudentEntitlements,
  subscribeStudentPayments,
  subscribeStudyGroups,
  testConnection,
  updateCloudPaymentProof,
  updateCloudUserPhoto,
  updateCloudUserProfile,
  updateGroupMemberStatus,
} from './lib/firebase';
import {
  type PendingJoinRequest,
  type SupabaseLiveSession,
  getSupabaseConfigError,
  isSupabaseConfigured,
  subscribeSupabaseAllPendingGroupMembers,
  subscribeSupabaseEntitlements,
  subscribeSupabaseLiveSessions,
  subscribeSupabasePayments,
  subscribeSupabaseQuestions,
  subscribeSupabaseStudyGroups,
  subscribeSupabaseUsersRealtime,
  supabase,
  supabaseAddGroupMember,
  supabaseAutoJoinOfficialGroups,
  supabaseDeleteAccount,
  supabaseDeleteAllPayments,
  supabaseDeleteNonAiQuestions,
  supabaseDeletePayment,
  supabaseDeleteQuestion,
  supabaseDeleteQuestionsBatch,
  supabaseDeleteStudyGroup,
  supabaseFetchAllQuestions,
  supabaseFetchEntitlements,
  supabaseFetchPayments,
  supabaseLoginUser,
  supabaseRegisterUser,
  supabaseReviewStudyGroup,
  supabaseSaveStudentAttempt,
  supabaseSetStudyGroupPostMode,
  supabaseSignInWithGoogleAdmin,
  supabaseSignOutOAuth,
  supabaseUpdateGroupMemberStatus,
  supabaseUpdatePaymentStatus,
  supabaseUpdateUserProfile,
  supabaseUpsertEntitlementsBatch,
  supabaseUpsertPayment,
  supabaseUpsertQuestion,
  supabaseUpsertQuestionsBatch,
  supabaseApproveQuestionsBatch,
  supabaseUploadStorageFile,
} from './lib/supabase';
import { isValidPhoneNumber } from './utils/jambReadiness';
import { appLogger } from './utils/appLogger';
import { Navbar, Footer } from './components/NavbarFooter';
import { HomePage } from './components/HomePage';
import { QAStudyView } from './components/QAStudyView';
import { SubjectDetailView } from './components/SubjectDetailView';
import { SubjectLearningView } from './components/SubjectLearningView';
import { PracticeWorkspace } from './components/PracticeWorkspace';
import { FullMockExam } from './components/FullMockExam';
import { PaymentFlow } from './components/PaymentFlow';
import { StudentDashboard } from './components/StudentDashboard';
import { StudyChatPage } from './components/StudyChatPage';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminPinGate } from './components/AdminPinGate';
import {
  AuthPage,
  ProfileSettingsPage,
  StaticInfoPage,
} from './components/InfoAndAuthPages';
import { WhatsAppButton } from './components/WhatsAppButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const STORAGE_KEY = 'topicedge_utme_state_v1';
const PENDING_REF_KEY = 'topicedge_pending_ref';
const PENDING_INVITE_KEY = 'topicedge_pending_invite';
const ADMIN_SESSION_STORAGE_KEY = 'topicedge_admin_session_token_v1';

function readSavedAdminSessionToken(): string | null {
  try {
    const val = sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    return val && val.includes('.') ? val : null;
  } catch {
    return null;
  }
}

function saveAdminSessionToken(token: string | null): void {
  try {
    if (token) {
      sessionStorage.setItem(ADMIN_SESSION_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function requestServerAdminSession(payload: {
  email?: string;
  password?: string;
  bearerToken?: string;
}): Promise<string | null> {
  try {
    const resp = await fetch('/api/admin/issue-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(payload.bearerToken ? { Authorization: `Bearer ${payload.bearerToken}` } : {}),
      },
      body: JSON.stringify({
        ...(payload.email ? { email: payload.email } : {}),
        ...(payload.password ? { password: payload.password } : {}),
      }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json().catch(() => ({}))) as { token?: string };
    return typeof data.token === 'string' && data.token.includes('.') ? data.token : null;
  } catch {
    return null;
  }
}

interface PendingInvite {
  groupId: string;
  invUid?: string;
  invName?: string;
}

function readAndStoreInitialInvite(): PendingInvite | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const groupId = (params.get('group') || '').trim();
    if (groupId) {
      const invite: PendingInvite = {
        groupId,
        invUid: (params.get('invUid') || '').trim() || undefined,
        invName: (params.get('invName') || '').trim() || undefined,
      };
      sessionStorage.setItem(PENDING_INVITE_KEY, JSON.stringify(invite));
      return invite;
    }
    const saved = sessionStorage.getItem(PENDING_INVITE_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as Partial<PendingInvite>;
    return parsed?.groupId ? { groupId: parsed.groupId, invUid: parsed.invUid, invName: parsed.invName } : null;
  } catch {
    return null;
  }
}

function readInitialPendingRef(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = (params.get('ref') || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
    if (fromUrl) {
      localStorage.setItem(PENDING_REF_KEY, fromUrl);
      return fromUrl;
    }
    return (localStorage.getItem(PENDING_REF_KEY) || '').trim().toUpperCase().slice(0, 24);
  } catch {
    return '';
  }
}

interface PersistedState {
  subjects: SubjectMeta[];
  topics: Topic[];
  questions: Question[];
  payments: PaymentRecord[];
  entitlements: Entitlement[];
  attempts: AttemptRecord[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  settings: PlatformSettings;
  localUser: UserProfile | null;
}

let notifIdCounter = 0;

function createNotificationId(now: number): string {
  notifIdCounter += 1;
  return `notif-${now}-${notifIdCounter}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeUniqueNotifications(list: AppNotification[]): AppNotification[] {
  const seenIds = new Set<string>();
  const seenFingerprints = new Set<string>();
  const result: AppNotification[] = [];

  for (const n of list) {
    if (!n || typeof n !== 'object') continue;
    const fingerprint = `${n.studentId}|${n.title}|${n.message}|${n.createdAt}`;
    if (seenFingerprints.has(fingerprint)) continue;
    seenFingerprints.add(fingerprint);

    const baseId = n.id || `notif-${n.createdAt || Date.now()}`;
    let nextId = baseId;
    if (seenIds.has(nextId)) {
      let suffix = 2;
      while (seenIds.has(`${baseId}-${suffix}`)) {
        suffix += 1;
      }
      nextId = `${baseId}-${suffix}`;
    }
    seenIds.add(nextId);
    result.push(nextId === n.id ? n : { ...n, id: nextId });
  }

  return result;
}

function loadLocalState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      return {
        subjects:
          parsed.subjects?.length === 5
            ? parsed.subjects.map((s) =>
                s.accessDays === 30 ? { ...s, accessDays: 365 } : s
              )
            : INITIAL_SUBJECTS,
        topics: (() => {
          if (!parsed.topics?.length) return INITIAL_TOPICS;
          const bioDefaults = INITIAL_TOPICS.filter((t) => t.subjectId === 'biology');
          const bioDefaultIds = new Set(bioDefaults.map((t) => t.id));
          const otherTopics = parsed.topics.filter((t) => t.subjectId !== 'biology');
          const customBioTopics = parsed.topics.filter(
            (t) => t.subjectId === 'biology' && !bioDefaultIds.has(t.id)
          );
          const merged = [...bioDefaults, ...customBioTopics, ...otherTopics];
          const novelDefault = INITIAL_TOPICS.find((t) => t.id === 'eng-novel');
          if (novelDefault && !merged.some((t) => t.id === 'eng-novel')) {
            merged.push(novelDefault);
          }
          return merged;
        })(),
        questions: (() => {
          const seed = [...INITIAL_QUESTIONS, ...INITIAL_POSSIBLE_QUESTIONS];
          const RESET_FLAG = 'topicedge_cleared_non_ai_v1';
          let shouldRunOneTimeClear = false;
          try {
            if (!localStorage.getItem(RESET_FLAG)) {
              shouldRunOneTimeClear = true;
              localStorage.setItem(RESET_FLAG, '1');
            }
          } catch {
            // ignore storage errors
          }
          const sourceList = parsed.questions?.length
            ? shouldRunOneTimeClear
              ? parsed.questions.filter((q) => q.sourceType === 'ai_possible')
              : parsed.questions
            : [];
          if (!sourceList.length) return seed;
          const existingIds = new Set(sourceList.map((q) => q.id));
          const missing = seed.filter((q) => !existingIds.has(q.id));
          return [...sourceList, ...missing];
        })(),
        payments: parsed.payments || [],
        entitlements: parsed.entitlements || [],
        attempts: parsed.attempts || [],
        notifications: normalizeUniqueNotifications(parsed.notifications || []),
        auditLogs: parsed.auditLogs || [],
        settings: parsed.settings || {
          allowCalculatorInStrictCbt: false,
          defaultPriceNaira: BANK_DETAILS.defaultPriceNaira,
          defaultAccessDays: BANK_DETAILS.defaultAccessDays,
        },
        localUser: parsed.localUser || null,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    subjects: INITIAL_SUBJECTS,
    topics: INITIAL_TOPICS,
    questions: [...INITIAL_QUESTIONS, ...INITIAL_POSSIBLE_QUESTIONS],
    payments: [],
    entitlements: [],
    attempts: [],
    notifications: [],
    auditLogs: [],
    settings: {
      allowCalculatorInStrictCbt: false,
      defaultPriceNaira: BANK_DETAILS.defaultPriceNaira,
      defaultAccessDays: BANK_DETAILS.defaultAccessDays,
    },
    localUser: null,
  };
}

class StudyChatErrorBoundary extends Component<
  {
    children: ReactNode;
    onBackToAdmin?: () => void;
    onGoHome: () => void;
  },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode; onBackToAdmin?: () => void; onGoHome: () => void }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error opening Study Chat.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('StudyChatErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-xl px-4 py-16">
          <div className="rounded-2xl border border-amber-300 bg-white p-6 text-center shadow-sm space-y-4">
            <h2 className="font-display text-xl font-extrabold text-[#0B1F3A]">
              Study Chat Needed a Refresh
            </h2>
            <p className="text-sm text-[#475569]">
              Something interrupted Study Chat while loading. Tap below to reload it cleanly.
            </p>
            {this.state.message && (
              <p className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 font-mono text-[11px] text-[#64748B] break-words">
                {this.state.message}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
              >
                Reload Study Chat
              </button>
              {this.props.onBackToAdmin && (
                <button
                  type="button"
                  onClick={this.props.onBackToAdmin}
                  className="rounded-xl border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#F1F5F9]"
                >
                  Back to Admin Console
                </button>
              )}
              <button
                type="button"
                onClick={this.props.onGoHome}
                className="rounded-xl border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-bold text-[#475569] hover:bg-[#F8FAFC]"
              >
                Go Home
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const initial = useMemo(() => loadLocalState(), []);
  const initialInvite = useMemo(() => readAndStoreInitialInvite(), []);
  const [page, setPage] = useState<AppPage>(() => {
    if (initialInvite?.groupId) {
      return initial.localUser ? 'chat' : 'register';
    }
    return 'home';
  });
  const [selectedSubjectId, setSelectedSubjectId] = useState<SubjectId>('biology');
  const [learningSubjectId, setLearningSubjectId] = useState<SubjectId | null>(null);
  const [initialChatGroupId, setInitialChatGroupId] = useState<string | null>(
    () => (initial.localUser && initialInvite?.groupId ? initialInvite.groupId : null)
  );
  const [practiceTopicId, setPracticeTopicId] = useState<string | null>(null);
  const [practiceSubtopic, setPracticeSubtopic] = useState<string | null>(null);
  const [retryIds, setRetryIds] = useState<string[] | null>(null);

  const [subjects, setSubjects] = useState<SubjectMeta[]>(initial.subjects);
  const [topics, setTopics] = useState<Topic[]>(initial.topics);
  const [questions, setQuestions] = useState<Question[]>(initial.questions);
  const [payments, setPayments] = useState<PaymentRecord[]>(initial.payments);
  const [entitlements, setEntitlements] = useState<Entitlement[]>(initial.entitlements);
  const [attempts, setAttempts] = useState<AttemptRecord[]>(initial.attempts);
  const [notifications, setNotifications] = useState<AppNotification[]>(initial.notifications);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(initial.auditLogs);
  const [settings, setSettings] = useState<PlatformSettings>(initial.settings);

  const [user, setUser] = useState<UserProfile | null>(initial.localUser);
  const userRef = useRef<UserProfile | null>(initial.localUser);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  const [cloudUsers, setCloudUsers] = useState<UserProfile[]>([]);
  const [sbAdminUsers, setSbAdminUsers] = useState<UserProfile[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [studyGroups, setStudyGroups] = useState<StudyGroup[]>([]);
  const [sbAdminGroups, setSbAdminGroups] = useState<StudyGroup[]>([]);
  const [pendingJoinRequests, setPendingJoinRequests] = useState<PendingJoinRequest[]>([]);
  const deletedPaymentIdsRef = useRef<Set<string>>(
    (() => {
      try {
        const raw = localStorage.getItem('topicedge_deleted_payments_v1');
        const arr = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []);
      } catch {
        return new Set<string>();
      }
    })()
  );
  const persistDeletedPaymentId = useCallback((id: string) => {
    deletedPaymentIdsRef.current.add(id);
    try {
      const keep = Array.from(deletedPaymentIdsRef.current).slice(-200);
      localStorage.setItem('topicedge_deleted_payments_v1', JSON.stringify(keep));
    } catch {
      // ignore storage quota errors
    }
  }, []);
  const mergePaymentLists = useCallback((prev: PaymentRecord[], incoming: PaymentRecord[]): PaymentRecord[] => {
    const deleted = deletedPaymentIdsRef.current;
    const isFinalStatus = (s: PaymentRecord['status']) => s === 'approved' || s === 'rejected';
    const tsOf = (p: PaymentRecord) =>
      Math.max(p.reviewedAt || 0, p.submittedAt || 0, p.createdAt || 0);
    const byId = new Map<string, PaymentRecord>();
    for (const p of prev) {
      if (!deleted.has(p.id)) byId.set(p.id, p);
    }
    for (const p of incoming) {
      if (deleted.has(p.id)) continue;
      const existing = byId.get(p.id);
      if (!existing) {
        byId.set(p.id, p);
        continue;
      }
      const existingTs = tsOf(existing);
      const nextTs = tsOf(p);
      if (nextTs > existingTs) {
        byId.set(p.id, p);
      } else if (nextTs === existingTs) {
        if (isFinalStatus(p.status) && !isFinalStatus(existing.status)) {
          byId.set(p.id, p);
        } else if (isFinalStatus(p.status) === isFinalStatus(existing.status)) {
          byId.set(p.id, p);
        }
      }
    }
    return Array.from(byId.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, []);
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteAccountBusy, setDeleteAccountBusy] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState('');
  const [supabaseLiveSessions, setSupabaseLiveSessions] = useState<SupabaseLiveSession[]>([]);
  const [pendingRefCode, setPendingRefCode] = useState<string>(() => readInitialPendingRef());
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminPinToken, setAdminPinTokenState] = useState<string | null>(() =>
    readSavedAdminSessionToken()
  );
  const setAdminPinToken = useCallback((next: string | null) => {
    saveAdminSessionToken(next);
    setAdminPinTokenState(next);
  }, []);
  const [adminPinSource, setAdminPinSource] = useState<'env' | 'saved'>('saved');
  const [isCloudSignedIn, setIsCloudSignedIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(() =>
    initialInvite?.groupId && !initial.localUser
      ? `You were invited${initialInvite.invName ? ` by ${initialInvite.invName}` : ''} to join a TopicEdge study group! Create your account below to send your join request right away.`
      : null
  );
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const syncToastTimerRef = useRef<number | null>(null);

  const showSyncToast = useCallback((msg: string) => {
    setSyncNotice(msg);
    if (syncToastTimerRef.current) window.clearTimeout(syncToastTimerRef.current);
    syncToastTimerRef.current = window.setTimeout(() => {
      setSyncNotice(null);
    }, 4500);
  }, []);

  // Persist local state — including non-admin student offline snapshot so purchased subjects stay unlocked offline!
  // Admin privileges are NEVER cached offline and always require live verified Auth + PIN.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const offlineStudent =
          user && user.role !== 'admin' ? user : null;
        const payload: PersistedState = {
          subjects,
          topics,
          questions,
          payments,
          entitlements,
          attempts,
          notifications,
          auditLogs,
          settings,
          localUser: offlineStudent,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // ignore quota errors
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    subjects,
    topics,
    questions,
    payments,
    entitlements,
    attempts,
    notifications,
    auditLogs,
    settings,
    user,
    isCloudSignedIn,
  ]);

  // Sync helper: pulls latest profile, purchased unlocks, payments, and approved CBT questions + short explanations
  const syncCloudSession = useCallback(
    async (
      fbUser: { uid: string; email: string | null; displayName: string | null; emailVerified: boolean },
      announce = false
    ) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return;
      }
      try {
        const storedRef = (() => {
          try {
            return (localStorage.getItem(PENDING_REF_KEY) || '').trim().toUpperCase().slice(0, 24);
          } catch {
            return '';
          }
        })();
        const profile = await ensureCloudUserProfile({
          uid: fbUser.uid,
          email: fbUser.email || '',
          fullName: fbUser.displayName || 'TopicEdge Student',
          emailVerified: fbUser.emailVerified,
          referredByCode: storedRef || undefined,
        });
        const adminOk = isBootstrappedAdminEmail(fbUser.email, fbUser.emailVerified);
        setIsAdmin(adminOk);
        if (!adminOk) setAdminPinToken(null);
        setUser({ ...profile, role: adminOk ? 'admin' : 'student' });

        // If user already has a valid phone number & referral code, record referral right away
        const effectiveRef = (profile.referredByCode || storedRef || '').trim().toUpperCase();
        if (
          !adminOk &&
          effectiveRef &&
          effectiveRef !== profile.studentCode &&
          isValidPhoneNumber(profile.whatsapp)
        ) {
          saveCloudReferral({
            referrerCode: effectiveRef,
            referredUid: fbUser.uid,
            referredName: profile.fullName,
            referredEmail: profile.email,
            referredPhone: profile.whatsapp,
          }).catch(() => {});
          try {
            localStorage.removeItem(PENDING_REF_KEY);
          } catch {
            // ignore
          }
          setPendingRefCode('');
        }

        const cloud = await fetchCloudStudentData(fbUser.uid, adminOk);
        const nowTs = Date.now();
        if (adminOk) {
          setPayments(cloud.payments);
          setEntitlements(cloud.entitlements);
          if (cloud.auditLogs.length > 0) setAuditLogs(cloud.auditLogs);
          if (cloud.users.length > 0) setCloudUsers(cloud.users);
        } else {
          setPayments(cloud.payments);
          setEntitlements(cloud.entitlements);
          setAuditLogs([]);
          setCloudUsers([]);
        }
        const liveReferrals = await fetchCloudReferrals(fbUser.uid, profile.studentCode, adminOk);
        setReferrals(liveReferrals);

        const activeSubjectIds = cloud.entitlements
          .filter((e) => (adminOk || e.studentId === fbUser.uid) && isEntitlementActive(e, nowTs))
          .map((e) => e.subjectId);

        const syncedQs = await fetchCloudQuestionsForSync(activeSubjectIds, adminOk);
        if (syncedQs.length > 0) {
          setQuestions((prev) => {
            const byId = new Map<string, Question>();
            for (const q of prev) byId.set(q.id, q);
            for (const q of syncedQs) byId.set(q.id, q);
            return Array.from(byId.values());
          });
        }

        if (announce) {
          const unlockedCount = new Set(activeSubjectIds).size;
          showSyncToast(
            unlockedCount > 0
              ? `Synced — ${unlockedCount} unlocked subject${unlockedCount === 1 ? '' : 's'} & latest questions saved offline.`
              : 'Synced — latest updates saved for offline use.'
          );
        }
      } catch (err) {
        // Offline or temporary network issue: preserve the already-saved offline session & purchases!
        appLogger.warn('app:cloud-sync', err);
      }
    },
    [showSyncToast]
  );

  // Firebase Auth listener & automatic online sync
  useEffect(() => {
    testConnection().catch(() => {});
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setIsCloudSignedIn(false);
        const activeUser = userRef.current;
        const hasActiveSupabaseOwner =
          isSupabaseConfigured &&
          Boolean(activeUser?.email) &&
          activeUser!.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
        if (!hasActiveSupabaseOwner) {
          setIsAdmin(false);
          setAdminPinToken(null);
          setCloudUsers([]);
          setAuditLogs([]);
        }
        // Keep a previously cached non-admin student snapshot intact when offline
        // so students keep their purchased unlocks & synced CBT questions while data is off.
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          return;
        }
        return;
      }
      const activeUser = userRef.current;
      if (
        isSupabaseConfigured &&
        activeUser &&
        fbUser.email &&
        activeUser.email.toLowerCase() !== fbUser.email.toLowerCase()
      ) {
        // Stale Firebase session in browser storage does not match the active Supabase account — clear it quietly
        await signOutUser().catch(() => {});
        setIsCloudSignedIn(false);
        return;
      }
      setIsCloudSignedIn(true);
      await syncCloudSession(fbUser, true);
    });

    const handleBackOnline = () => {
      const fbUser = auth.currentUser;
      if (fbUser) {
        void syncCloudSession(fbUser, true);
      } else {
        // Even before login, pull latest free preview questions when back online
        fetchCloudQuestionsForSync([], false)
          .then((qs) => {
            if (qs.length === 0) return;
            setQuestions((prev) => {
              const byId = new Map<string, Question>();
              for (const q of prev) byId.set(q.id, q);
              for (const q of qs) byId.set(q.id, q);
              return Array.from(byId.values());
            });
          })
          .catch(() => {});
      }
    };

    window.addEventListener('online', handleBackOnline);
    return () => {
      unsub();
      window.removeEventListener('online', handleBackOnline);
      if (syncToastTimerRef.current) window.clearTimeout(syncToastTimerRef.current);
    };
  }, [syncCloudSession]);

  // Real-time live listeners:
  // - Student: entitlements & payments update IMMEDIATELY the second Admin approves!
  // - Admin: newly submitted student payments appear IMMEDIATELY with no refresh!
  const prevUnlockedCountRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isCloudSignedIn || !user) return;

    if (isAdmin) {
      const unsubAdminPay = subscribeAdminPayments((livePayments) => {
        setPayments((prev) => mergePaymentLists(prev, livePayments));
      });
      return () => unsubAdminPay();
    }

    prevUnlockedCountRef.current = null;
    const unsubEnts = subscribeStudentEntitlements(user.uid, (liveEnts) => {
      setEntitlements((prev) => {
        const other = prev.filter((e) => e.studentId !== user.uid);
        return [...liveEnts, ...other];
      });
      const activeIds = Array.from(
        new Set(
          liveEnts
            .filter((e) => isEntitlementActive(e, Date.now()))
            .map((e) => e.subjectId)
        )
      );
      if (
        prevUnlockedCountRef.current !== null &&
        activeIds.length > prevUnlockedCountRef.current
      ) {
        showSyncToast(
          `Unlocked live! ${activeIds.length} subject${activeIds.length === 1 ? '' : 's'} now open on your account.`
        );
      }
      prevUnlockedCountRef.current = activeIds.length;

      if (activeIds.length > 0 && typeof navigator !== 'undefined' && navigator.onLine) {
        fetchCloudQuestionsForSync(activeIds, false)
          .then((qs) => {
            if (qs.length === 0) return;
            setQuestions((prev) => {
              const byId = new Map<string, Question>();
              for (const q of prev) byId.set(q.id, q);
              for (const q of qs) byId.set(q.id, q);
              return Array.from(byId.values());
            });
          })
          .catch(() => {});
      }
    });

    const unsubPay = subscribeStudentPayments(user.uid, (livePayments) => {
      setPayments((prev) => mergePaymentLists(prev, livePayments));
    });

    return () => {
      unsubEnts();
      unsubPay();
    };
  }, [isCloudSignedIn, user?.uid, isAdmin, showSyncToast, mergePaymentLists]);

  // Real-time Supabase payments & entitlements sync (instant proof visibility + instant 4-subject unlock across devices!)
  const prevSbUnlockedRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isSupabaseConfigured || !user) return;
    if (isAdmin) {
      const unsubSbAdminPay = subscribeSupabasePayments((sbPayments) => {
        if (sbPayments.length === 0) return;
        setPayments((prev) => mergePaymentLists(prev, sbPayments));
      });
      return () => unsubSbAdminPay();
    }

    prevSbUnlockedRef.current = null;
    const unsubSbPay = subscribeSupabasePayments((sbPayments) => {
      if (sbPayments.length === 0) return;
      setPayments((prev) => mergePaymentLists(prev, sbPayments));
    }, user.uid, user.email);

    const unsubSbEnts = subscribeSupabaseEntitlements((sbEnts) => {
      if (sbEnts.length === 0) {
        prevSbUnlockedRef.current = 0;
        return;
      }
      setEntitlements((prev) => {
        const byId = new Map<string, Entitlement>();
        for (const e of prev) byId.set(e.id, e);
        for (const e of sbEnts) byId.set(e.id, e);
        return Array.from(byId.values());
      });
      const activeIds = Array.from(
        new Set(
          sbEnts
            .filter((e) => isEntitlementActive(e, Date.now()))
            .map((e) => e.subjectId)
        )
      );
      if (
        prevSbUnlockedRef.current !== null &&
        activeIds.length > prevSbUnlockedRef.current
      ) {
        showSyncToast(
          `Unlocked live! ${activeIds.length} subject${activeIds.length === 1 ? '' : 's'} now open on your account.`
        );
        // Pull only newly updated/unlocked questions (incremental delta sync)
        void Promise.all([
          supabaseFetchAllQuestions({ deltaOnly: true }),
          isCloudSignedIn ? fetchCloudQuestionsForSync(activeIds, false) : Promise.resolve([] as Question[]),
        ])
          .then(([sbQs, fbQs]) => {
            const combined = [...fbQs, ...sbQs];
            if (combined.length === 0) return;
            setQuestions((prev) => {
              const byId = new Map<string, Question>();
              for (const q of prev) byId.set(q.id, q);
              for (const q of combined) byId.set(q.id, q);
              return Array.from(byId.values());
            });
          })
          .catch(() => {});
      }
      prevSbUnlockedRef.current = activeIds.length;
    }, user.uid);

    return () => {
      unsubSbPay();
      unsubSbEnts();
    };
  }, [user?.uid, user?.email, isAdmin, showSyncToast]);

  // Live pending member join requests for Admin Portal (Realtime + 2s polling)
  useEffect(() => {
    if (!isSupabaseConfigured || !isAdmin) {
      setPendingJoinRequests([]);
      return;
    }
    return subscribeSupabaseAllPendingGroupMembers(setPendingJoinRequests);
  }, [isAdmin]);

  // Live Supabase registered users count & profiles for Admin (Supabase Realtime + fallback refresh)
  useEffect(() => {
    if (!isSupabaseConfigured || !isAdmin) {
      setSbAdminUsers([]);
      return;
    }
    return subscribeSupabaseUsersRealtime(setSbAdminUsers);
  }, [isAdmin]);

  // Auto-consume pending group invite link once a student finishes creating/logging into their account
  useEffect(() => {
    if (!user) return;
    let invite: PendingInvite | null = null;
    try {
      const raw = sessionStorage.getItem(PENDING_INVITE_KEY);
      if (raw) invite = JSON.parse(raw) as PendingInvite;
    } catch {
      return;
    }
    if (!invite?.groupId) return;
    try {
      sessionStorage.removeItem(PENDING_INVITE_KEY);
    } catch {
      // ignore
    }
    const targetGroupId = invite.groupId;
    const invUid = invite.invUid;
    const invName = invite.invName;
    void (async () => {
      if (isSupabaseConfigured) {
        await supabaseAddGroupMember({
          groupId: targetGroupId,
          uid: user.uid,
          name: isAdmin ? 'TopicEdge UTME' : user.fullName || 'Student',
          email: user.email || '',
          photoUrl: user.photoUrl,
          role: isAdmin ? 'host' : 'member',
          status: isAdmin ? 'approved' : 'pending',
        });
      }
      if (isCloudSignedIn) {
        await joinStudyGroup({
          groupId: targetGroupId,
          user,
          asHost: isAdmin,
          approveDirectly: isAdmin,
          invitedBy: invUid ? { uid: invUid, name: invName || 'Member' } : undefined,
        }).catch(() => {});
      }
      setInitialChatGroupId(targetGroupId);
      setPage('chat');
      showSyncToast(
        isAdmin
          ? 'Opened invited study group.'
          : 'Join request sent! Admin/host will accept you shortly.'
      );
    })();
  }, [user, isAdmin, isCloudSignedIn, showSyncToast]);

  // Auto-enroll every registered/signed-in student into ALL 3 official platforms immediately:
  // TopicEdge UTME (Announcements), TopicEdge Competition (Saturday Contest), TopicEdge Interaction (Open Talk)
  const autoJoinedUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user?.uid) {
      autoJoinedUidRef.current = null;
      return;
    }
    const key = `${user.uid}:${isCloudSignedIn ? 'fb' : 'sb'}`;
    if (autoJoinedUidRef.current === key) return;
    autoJoinedUidRef.current = key;
    if (isSupabaseConfigured) {
      void supabaseAutoJoinOfficialGroups(user, isAdmin);
    }
    if (isCloudSignedIn) {
      void autoJoinOfficialGroupsCloud(user, isAdmin);
    }
  }, [user, isAdmin, isCloudSignedIn]);

  // Subscribe to study groups + Supabase live_sessions for Admin console reflection
  useEffect(() => {
    if (!isCloudSignedIn || !isAdmin || !user?.uid) {
      setStudyGroups([]);
      return;
    }
    const unsub = subscribeStudyGroups({
      uid: user.uid,
      isAdmin: true,
      onUpdate: setStudyGroups,
    });
    return () => unsub();
  }, [isCloudSignedIn, isAdmin, user?.uid]);

  useEffect(() => {
    if (!isSupabaseConfigured || !isAdmin) {
      setSupabaseLiveSessions([]);
      setSbAdminGroups([]);
      return;
    }
    const unsubLive = subscribeSupabaseLiveSessions(setSupabaseLiveSessions);
    const unsubGroups = subscribeSupabaseStudyGroups({
      isAdmin: true,
      onUpdate: setSbAdminGroups,
    });
    return () => {
      unsubLive();
      unsubGroups();
    };
  }, [isAdmin]);

  const adminStudyGroups = useMemo<StudyGroup[]>(() => {
    const combinedById = new Map<string, StudyGroup>();
    for (const g of studyGroups) combinedById.set(g.id, g);
    for (const g of sbAdminGroups) {
      const prev = combinedById.get(g.id);
      if (!prev || (g.updatedAt || 0) >= (prev.updatedAt || 0)) {
        combinedById.set(g.id, g);
      }
    }
    const combinedList = Array.from(combinedById.values());
    if (supabaseLiveSessions.length === 0) return combinedList;
    const liveByGroup = new Map(supabaseLiveSessions.map((s) => [s.groupId, s]));
    const existingIds = new Set<string>();
    const merged = combinedList.map((g) => {
      existingIds.add(g.id);
      const live = liveByGroup.get(g.id);
      if (!live) return g;
      return {
        ...g,
        isLive: true,
        liveTitle: live.title || g.liveTitle,
        liveHostUid: live.hostUid || g.liveHostUid,
        liveHostName: live.hostName || g.liveHostName,
        liveHostPhotoUrl: live.hostPhotoUrl || g.liveHostPhotoUrl,
        liveStartedAt: live.startedAt || g.liveStartedAt,
      };
    });
    for (const live of supabaseLiveSessions) {
      if (existingIds.has(live.groupId)) continue;
      merged.unshift({
        id: live.groupId,
        name: live.groupName || 'TopicEdge Live Session',
        subject: 'all',
        description: live.title || 'Live Voice Study Session',
        reason: 'Live study session broadcast',
        plannedMembers: live.maxListeners || 200,
        creatorUid: live.hostUid,
        creatorName: live.hostName || 'TopicEdge UTME',
        creatorPhotoUrl: live.hostPhotoUrl,
        status: 'approved',
        isOfficial: true,
        isLive: true,
        liveTitle: live.title || 'Live Voice Study Session',
        liveHostUid: live.hostUid,
        liveHostName: live.hostName || 'TopicEdge UTME',
        liveHostPhotoUrl: live.hostPhotoUrl,
        maxListeners: live.maxListeners || 200,
        liveStartedAt: live.startedAt,
        createdAt: live.startedAt,
        updatedAt: live.updatedAt,
      });
    }
    return merged;
  }, [studyGroups, supabaseLiveSessions]);

  const navigate = (nextPage: AppPage) => {
    setAuthError(null);
    if (nextPage !== 'login') setAuthSuccess(null);
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Defer questions sync until the user enters a learning/practice/exam/admin view
  // so homepage/auth visitors download 0 bytes from public.questions.
  const questionsSyncActivatedRef = useRef(false);
  const needsQuestionsNow =
    isAdmin ||
    page === 'dashboard' ||
    page === 'qa-study' ||
    page === 'subject-detail' ||
    page === 'practice' ||
    page === 'cbt' ||
    page === 'possible' ||
    page === 'ai-practice' ||
    page === 'full-mock' ||
    page === 'chat' ||
    page === 'admin';
  if (needsQuestionsNow) {
    questionsSyncActivatedRef.current = true;
  }
  const questionsSyncActive = questionsSyncActivatedRef.current;

  useEffect(() => {
    if (!isSupabaseConfigured || !questionsSyncActive) return;
    let cancelled = false;
    const mergeRows = (rows: Question[]) => {
      if (cancelled || rows.length === 0) return;
      setQuestions((prev) => {
        const byId = new Map<string, Question>();
        for (const q of prev) byId.set(q.id, q);
        for (const q of rows) byId.set(q.id, q);
        return Array.from(byId.values());
      });
    };
    const removeDeletedRow = (deletedId: string) => {
      if (cancelled || !deletedId) return;
      setQuestions((prev) => prev.filter((q) => q.id !== deletedId));
    };
    const unsub = subscribeSupabaseQuestions(mergeRows, removeDeletedRow);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [questionsSyncActive]);

  const effectiveStudentEntitlements = useMemo(() => {
    const now = Date.now();
    const userEmail = (user?.email || '').trim().toLowerCase();
    const relevant = entitlements.filter(
      (e) => !user || e.studentId === user.uid || isAdmin
    );
    const activeBySubject = new Map<SubjectId, Entitlement>();
    const others: Entitlement[] = [];
    for (const e of relevant) {
      if (isEntitlementActive(e, now)) {
        const prev = activeBySubject.get(e.subjectId);
        if (!prev || e.expiresAt > prev.expiresAt) {
          activeBySubject.set(e.subjectId, e);
        }
      } else {
        others.push(e);
      }
    }
    // Guarantee every approved payment matching the student's UID or email unlocks its subjects right away
    for (const p of payments) {
      if (p.status !== 'approved') continue;
      const matchesUser =
        isAdmin ||
        !user ||
        p.studentId === user.uid ||
        (Boolean(userEmail) && (p.studentEmail || '').trim().toLowerCase() === userEmail);
      if (!matchesUser) continue;
      const approvedAt = p.reviewedAt || p.submittedAt || p.createdAt || now;
      for (const sid of getPaymentSubjectIds(p)) {
        const subjectMeta = subjects.find((s) => s.id === sid);
        const days = subjectMeta?.accessDays || BANK_DETAILS.defaultAccessDays;
        const expiresAt = approvedAt + days * 24 * 60 * 60 * 1000;
        if (expiresAt <= now) continue;
        const existing = activeBySubject.get(sid);
        if (!existing || expiresAt > existing.expiresAt) {
          activeBySubject.set(sid, {
            id: `${user?.uid || p.studentId}_${sid}`,
            studentId: user?.uid || p.studentId,
            subjectId: sid,
            paymentId: p.id,
            approvedBy: p.reviewedBy || 'admin',
            approvedAt,
            expiresAt,
            active: true,
          });
        }
      }
    }
    return [...Array.from(activeBySubject.values()), ...others];
  }, [entitlements, payments, subjects, user, isAdmin]);

  const unlockedSubjectIds = useMemo(() => {
    const set = new Set<SubjectId>();
    const now = Date.now();
    effectiveStudentEntitlements.forEach((e) => {
      if (isEntitlementActive(e, now)) {
        set.add(e.subjectId);
      }
    });
    return set;
  }, [effectiveStudentEntitlements]);

  const [refreshingQuestions, setRefreshingQuestions] = useState(false);
  const lastQuestionsSyncRef = useRef<number>(0);

  const refreshCloudQuestions = useCallback(
    async (force = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const nowTs = Date.now();
      // Respect 5-minute TTL cache so tab switches & page hops never re-download the whole bank
      if (!force && nowTs - lastQuestionsSyncRef.current < 5 * 60_000) return;
      lastQuestionsSyncRef.current = nowTs;
      setRefreshingQuestions(true);
      try {
        const activeIds = Array.from(unlockedSubjectIds);
        const [fbQs, sbQs] = await Promise.all([
          fetchCloudQuestionsForSync(activeIds, isAdmin),
          isSupabaseConfigured
            ? supabaseFetchAllQuestions(force ? { force: true } : { deltaOnly: true })
            : Promise.resolve([] as Question[]),
        ]);
        const syncedQs = [...fbQs, ...sbQs];
        if (syncedQs.length > 0) {
          setQuestions((prev) => {
            const byId = new Map<string, Question>();
            for (const q of prev) byId.set(q.id, q);
            for (const q of syncedQs) byId.set(q.id, q);
            return Array.from(byId.values());
          });
          if (force) {
            const approvedTotal = syncedQs.filter((q) => q.status === 'approved').length;
            showSyncToast(`Synced latest questions (${approvedTotal} approved available).`);
          }
        }
      } catch (err) {
        appLogger.warn('app:questions-refresh', err);
      } finally {
        setRefreshingQuestions(false);
      }
    },
    [unlockedSubjectIds, isAdmin, showSyncToast]
  );

  // Pull newly uploaded/approved questions (via cached/delta sync) when entering practice or exam views
  useEffect(() => {
    if (
      page === 'qa-study' ||
      page === 'subject-detail' ||
      page === 'practice' ||
      page === 'cbt' ||
      page === 'possible' ||
      page === 'ai-practice' ||
      page === 'full-mock' ||
      page === 'chat' ||
      page === 'admin'
    ) {
      void refreshCloudQuestions(false);
    }
  }, [page, refreshCloudQuestions]);

  const studentPayments = useMemo(() => {
    if (isAdmin) return payments;
    if (!user) return [];
    const userEmail = (user.email || '').trim().toLowerCase();
    return payments.filter(
      (p) =>
        p.studentId === user.uid ||
        (Boolean(userEmail) && (p.studentEmail || '').trim().toLowerCase() === userEmail)
    );
  }, [payments, user, isAdmin]);

  const handleGoogleSignIn = async (forAdmin = false) => {
    setAuthError(null);
    try {
      const cred = await signInWithGoogle();
      const adminOk = await checkIsAdminCloud(
        cred.user.uid,
        cred.user.email,
        cred.user.emailVerified
      );
      if (forAdmin && !adminOk) {
        await signOutUser().catch(() => {});
        setUser(null);
        setIsAdmin(false);
        setAdminPinToken(null);
        setCloudUsers([]);
        setAuditLogs([]);
        setPayments([]);
        setEntitlements([]);
        setAuthError('Access denied. This account is not authorized to open the administrator area.');
        return;
      }
      navigate(adminOk && forAdmin ? 'admin' : 'dashboard');
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    }
  };

  const handleEmailRegister = async (data: {
    fullName: string;
    email: string;
    whatsapp: string;
    password: string;
  }) => {
    setAuthError(null);
    setAuthSuccess(null);
    const cleanedRef = (pendingRefCode || '').trim().toUpperCase();
    const validRef = cleanedRef || undefined;

    if (isSupabaseConfigured) {
      const sbRes = await supabaseRegisterUser({
        fullName: data.fullName,
        email: data.email,
        whatsapp: data.whatsapp,
        password: data.password,
        referredByCode: validRef,
      });
      if (!sbRes.ok) {
        setAuthError(sbRes.error || 'Could not create your account. Please try again.');
        return;
      }
      if (validRef) {
        try {
          localStorage.removeItem(PENDING_REF_KEY);
        } catch {
          // ignore
        }
        setPendingRefCode('');
      }
      setAuthSuccess(
        'Account created successfully! Please log in with your email/phone and password.'
      );
      setPage('login');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Fallback when Supabase environment variables are not yet configured
    try {
      const cred = await registerWithEmailPassword({
        fullName: data.fullName,
        email: data.email,
        password: data.password,
      });
      const code = makeStudentCode(cred.user.uid);
      const refCode = validRef && validRef !== code ? validRef : undefined;
      await updateCloudUserProfile(cred.user.uid, data.fullName, data.whatsapp, refCode).catch(() => {});
      if (refCode) {
        await saveCloudReferral({
          referrerCode: refCode,
          referredUid: cred.user.uid,
          referredName: data.fullName,
          referredEmail: data.email,
          referredPhone: data.whatsapp,
        }).catch(() => {});
      }
      await signOutUser().catch(() => {});
      setUser(null);
      setIsAdmin(false);
      setIsCloudSignedIn(false);
      setAuthSuccess(
        'Account created successfully! Please log in with your email and password.'
      );
      setPage('login');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    }
  };

  const handleEmailLogin = async (data: { email: string; password: string }) => {
    setAuthError(null);
    setAuthSuccess(null);
    const identifier = data.email.trim();

    if (isSupabaseConfigured) {
      const sbRes = await supabaseLoginUser({
        identifier,
        password: data.password,
      });
      if (!sbRes.ok || !sbRes.user) {
        setAuthError(sbRes.error || 'Invalid email/phone or password.');
        return;
      }
      const isOwner = sbRes.user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
      await signOutUser().catch(() => {});
      setUser(isOwner ? { ...sbRes.user, role: 'admin' } : { ...sbRes.user, role: 'student' });
      setIsAdmin(isOwner);
      setIsCloudSignedIn(false);
      if (isOwner) {
        const tok = await requestServerAdminSession({
          email: sbRes.user.email.toLowerCase(),
          password: data.password,
        });
        if (tok) setAdminPinToken(tok);
      }
      showSyncToast(`Welcome back, ${sbRes.user.fullName}!`);
      navigate('dashboard');
      return;
    }

    if (!identifier.includes('@')) {
      setAuthError(
        'Phone-number login activates as soon as SUPABASEURL and SUPABASEKEY are added. Please log in with your email address for now.'
      );
      return;
    }

    try {
      await signInWithEmailPassword(identifier, data.password);
      navigate('dashboard');
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    }
  };

  const handleAdminLogin = async (data: { email: string; password: string }) => {
    setAuthError(null);
    setAuthSuccess(null);
    const cleanedEmail = data.email.trim().toLowerCase();

    // Strict owner-only gate: reject every non-administrator email immediately
    if (cleanedEmail !== ADMIN_EMAIL.toLowerCase()) {
      setAuthError('Access Denied: Reserved for platform administrator only.');
      return;
    }

    if (!isSupabaseConfigured) {
      // Inside environments without Supabase env vars (e.g. AI Studio preview),
      // use Firebase Email/Password auth while still enforcing the strict owner-only email gate.
      try {
        const cred = await signInWithEmailPassword(cleanedEmail, data.password);
        const adminOk = await checkIsAdminCloud(
          cred.user.uid,
          cred.user.email,
          cred.user.emailVerified
        );
        if (!adminOk) {
          await signOutUser().catch(() => {});
          setAuthError(
            cred.user.emailVerified
              ? 'Access Denied: Reserved for platform administrator only.'
              : 'This Firebase administrator account email is not verified yet. Sign in using "Continue with Google" below with solomonmarvelous01@gmail.com to open the Admin Dashboard.'
          );
          return;
        }
        setIsCloudSignedIn(true);
        await syncCloudSession(cred.user, false);
        showSyncToast('Signed in as Platform Administrator.');
        navigate('admin');
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err) || getSupabaseConfigError());
      }
      return;
    }

    const sbRes = await supabaseLoginUser({
      identifier: cleanedEmail,
      password: data.password,
    });

    if (!sbRes.ok || !sbRes.user) {
      const errMsg = String(sbRes.error || '');
      if (errMsg.toLowerCase().includes('no account found')) {
        setAuthError(
          `No account found for ${ADMIN_EMAIL} yet. First create your account on the Sign-Up page using ${ADMIN_EMAIL} and your chosen password, then log in here.`
        );
      } else {
        setAuthError(errMsg || 'Incorrect administrator email or password.');
      }
      return;
    }

    if (sbRes.user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      setAuthError('Access Denied: Reserved for platform administrator only.');
      return;
    }

    await signOutUser().catch(() => {});
    setUser({ ...sbRes.user, role: 'admin' });
    setIsAdmin(true);
    setIsCloudSignedIn(false);
    const issued = await requestServerAdminSession({
      email: cleanedEmail,
      password: data.password,
    });
    setAdminPinToken(issued);
    showSyncToast('Signed in as Platform Administrator.');
    navigate('admin');
  };

  // Google Sign-In strictly for the Administrator Login screen:
  // Uses Supabase OAuth on Vercel (when configured), and seamlessly falls back to Firebase popup inside AI Studio preview.
  const handleSupabaseAdminGoogleSignIn = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    if (!isSupabaseConfigured) {
      await handleGoogleSignIn(true);
      return;
    }
    try {
      sessionStorage.setItem('topicedge_admin_oauth_pending', '1');
    } catch {
      // ignore storage issues
    }
    const res = await supabaseSignInWithGoogleAdmin();
    if (!res.ok) {
      try {
        sessionStorage.removeItem('topicedge_admin_oauth_pending');
      } catch {
        // ignore
      }
      const raw = String(res.error || '');
      if (/provider|unsupported|not enabled|oauth/i.test(raw)) {
        setAuthError(
          `Google sign-in is not enabled in Supabase yet. Please sign in directly using your administrator email (${ADMIN_EMAIL}) and password above.`
        );
      } else {
        setAuthError(
          raw ||
            `Could not start Google sign-in. Please use your administrator email (${ADMIN_EMAIL}) and password above.`
        );
      }
    }
  };

  // Handle Supabase Google OAuth redirect callback and enforce strict owner-only access
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    const sb = supabase;
    let active = true;

    const processOAuthSession = async (
      session: {
        user?: {
          id: string;
          email?: string;
          email_confirmed_at?: string | null;
          app_metadata?: { provider?: string };
          user_metadata?: { full_name?: string; name?: string; avatar_url?: string; picture?: string };
        } | null;
      } | null
    ) => {
      if (!active || !session?.user) return;
      const email = String(session.user.email || '').trim().toLowerCase();
      const pendingAdmin = (() => {
        try {
          return sessionStorage.getItem('topicedge_admin_oauth_pending') === '1';
        } catch {
          return false;
        }
      })();
      const hasOAuthHash =
        typeof window !== 'undefined' &&
        (window.location.hash.includes('access_token=') ||
          window.location.search.includes('code='));

      const isGoogleProvider = session.user.app_metadata?.provider === 'google';
      // Do NOT hijack normal email/password student Supabase Auth sessions as admin OAuth callbacks
      if (!isGoogleProvider && !pendingAdmin && !hasOAuthHash) {
        return;
      }

      // Clean OAuth fragment/query from URL after Supabase reads it
      if (hasOAuthHash && typeof window !== 'undefined') {
        try {
          window.history.replaceState({}, document.title, window.location.pathname);
        } catch {
          // ignore
        }
      }

      if (email !== ADMIN_EMAIL.toLowerCase()) {
        // Strictly reject any non-owner email coming from Google OAuth
        try {
          sessionStorage.removeItem('topicedge_admin_oauth_pending');
        } catch {
          // ignore
        }
        await supabaseSignOutOAuth();
        if (!active) return;
        setUser(null);
        setIsAdmin(false);
        setAdminPinToken(null);
        setAuthError('Access Denied: Reserved for platform administrator only.');
        setPage('admin-login');
        return;
      }

      // Verified owner email (solomonmarvelous01@gmail.com)
      try {
        sessionStorage.removeItem('topicedge_admin_oauth_pending');
      } catch {
        // ignore
      }
      const meta = session.user.user_metadata || {};
      const ownerProfile: UserProfile = {
        uid: session.user.id,
        studentCode: 'TE-ADMIN',
        fullName: meta.full_name || meta.name || 'TopicEdge UTME',
        email,
        whatsapp: '',
        photoUrl: meta.avatar_url || meta.picture || undefined,
        role: 'admin',
        createdAt: Date.now(),
      };
      setUser(ownerProfile);
      setIsAdmin(true);
      setIsCloudSignedIn(false);
      setAdminPinToken(null);
      setAuthError(null);
      if (pendingAdmin || hasOAuthHash) {
        showSyncToast('Signed in as Platform Administrator.');
        setPage('admin');
      }
    };

    void sb.auth.getSession().then(({ data }) => {
      void processOAuthSession(data.session);
    });

    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
        void processOAuthSession(session);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [showSyncToast]);

  const handleSignOut = async () => {
    await signOutUser().catch(() => {});
    if (isSupabaseConfigured) {
      await supabaseSignOutOAuth();
    }
    try {
      sessionStorage.removeItem('topicedge_admin_oauth_pending');
    } catch {
      // ignore
    }
    setUser(null);
    setIsAdmin(false);
    setAdminPinToken(null);
    setCloudUsers([]);
    setReferrals([]);
    setAuditLogs([]);
    setPayments([]);
    setEntitlements([]);
    setAuthError(null);
    setAuthSuccess(null);
    navigate('home');
  };

  const handleCreatePaymentIntent = async (
    subjectSelection: SubjectId | SubjectId[]
  ): Promise<PaymentRecord> => {
    const rawList = Array.isArray(subjectSelection) ? subjectSelection : [subjectSelection];
    const pickedIds = Array.from(new Set(rawList)).slice(0, MAX_BUNDLE_SUBJECTS);
    const finalIds: SubjectId[] = pickedIds.length > 0 ? pickedIds : [subjects[0].id];
    const primaryId = finalIds[0];
    const pickedMeta = finalIds.map((id) => subjects.find((s) => s.id === id)).filter(Boolean) as SubjectMeta[];
    const totalAmount = calculateBundleTotal(finalIds, subjects);
    const now = Date.now();
    const record: PaymentRecord = {
      id: `pay-${now}-${Math.floor(Math.random() * 1000)}`,
      studentId: user?.uid || 'guest',
      studentCode: user?.studentCode || 'TE-GUEST',
      studentName: user?.fullName || 'Student',
      studentEmail: user?.email || '',
      studentWhatsapp: user?.whatsapp || '',
      subjectId: primaryId,
      subjectIds: finalIds,
      amount: totalAmount,
      senderAccountName: '',
      transactionRef: '',
      narration: buildBundleNarration(
        pickedMeta.map((s) => s.shortName),
        user?.studentCode || 'TE-GUEST'
      ),
      status: 'awaiting_payment',
      createdAt: now,
      expiresAt: now + BANK_DETAILS.paymentWindowMinutes * 60 * 1000,
    };
    setPayments((prev) => [record, ...prev]);
    if (isSupabaseConfigured && user) {
      void supabaseUpsertPayment(record);
    }
    if (isCloudSignedIn && user) {
      await saveCloudPayment(record).catch((err) => {
        appLogger.warn('app:payment-intent', err);
      });
    }
    return record;
  };

  const handleSubmitProof = async (params: {
    paymentId: string;
    senderAccountName: string;
    studentEmail: string;
    transactionRef: string;
    narration: string;
    studentWhatsapp: string;
    proofUrl: string;
    proofFileName: string;
  }) => {
    const existingRecord = payments.find((p) => p.id === params.paymentId);
    const nowTs = Date.now();
    const updatedRecord: PaymentRecord = existingRecord
      ? {
          ...existingRecord,
          senderAccountName: params.senderAccountName,
          studentEmail: params.studentEmail,
          transactionRef: params.transactionRef,
          narration: params.narration,
          studentWhatsapp: params.studentWhatsapp,
          proofUrl: params.proofUrl,
          proofFileName: params.proofFileName,
          status: 'proof_submitted',
          submittedAt: nowTs,
        }
      : {
          id: params.paymentId,
          studentId: user?.uid || 'guest',
          studentCode: user?.studentCode || 'TE-GUEST',
          studentName: user?.fullName || params.senderAccountName || 'Student',
          studentEmail: params.studentEmail,
          studentWhatsapp: params.studentWhatsapp,
          subjectId: selectedSubjectId,
          subjectIds: [selectedSubjectId],
          amount: 0,
          senderAccountName: params.senderAccountName,
          transactionRef: params.transactionRef,
          narration: params.narration,
          proofUrl: params.proofUrl,
          proofFileName: params.proofFileName,
          status: 'proof_submitted',
          createdAt: nowTs,
          expiresAt: nowTs + BANK_DETAILS.paymentWindowMinutes * 60 * 1000,
          submittedAt: nowTs,
        };
    setPayments((prev) =>
      prev.some((p) => p.id === params.paymentId)
        ? prev.map((p) => (p.id === params.paymentId ? updatedRecord : p))
        : [updatedRecord, ...prev]
    );
    if (isSupabaseConfigured) {
      const sbRes = await supabaseUpsertPayment(updatedRecord);
      if (!sbRes.ok) {
        showSyncToast(`Payment proof saved locally; cloud sync pending: ${sbRes.error || 'check Supabase SQL.'}`);
      } else {
        showSyncToast('Payment proof sent to Admin! Your subjects unlock immediately upon approval.');
      }
    }
    if (isCloudSignedIn) {
      await updateCloudPaymentProof({
        paymentId: params.paymentId,
        payment: existingRecord,
        senderAccountName: params.senderAccountName,
        studentEmail: params.studentEmail,
        studentWhatsapp: params.studentWhatsapp,
        transactionRef: params.transactionRef,
        narration: params.narration,
        proofUrl: params.proofUrl,
        proofFileName: params.proofFileName,
      });
    }
  };

  const handleAdminUpdatePayment = async (
    payment: PaymentRecord,
    status: 'approved' | 'rejected',
    reason?: string
  ): Promise<{ ok: boolean; message?: string }> => {
    const subj = subjects.find((s) => s.id === payment.subjectId) || subjects[0];
    const now = Date.now();
    setPayments((prev) =>
      prev.map((p) =>
        p.id === payment.id
          ? { ...p, status, rejectionReason: reason, reviewedAt: now, reviewedBy: user?.email }
          : p
      )
    );

    const targetIds = getPaymentSubjectIds(payment);
    const targetNames = targetIds
      .map((sid) => subjects.find((s) => s.id === sid)?.name || sid)
      .join(', ');

    // Resolve matching verified Google UIDs from local list AND direct Firestore query
    // so even with 500+ registered students, approvals ALWAYS hit the real signed-in account.
    const targetStudentIds = new Set<string>([payment.studentId]);
    const payEmail = (payment.studentEmail || '').trim().toLowerCase();
    if (payEmail) {
      cloudUsers.forEach((cu) => {
        if ((cu.email || '').trim().toLowerCase() === payEmail && cu.uid) {
          targetStudentIds.add(cu.uid);
        }
      });
      if (isCloudSignedIn && isAdmin) {
        const directMatches = await findCloudUserIdsByEmail(payEmail);
        directMatches.forEach((uid) => targetStudentIds.add(uid));
      }
    }
    const resolvedUids = Array.from(targetStudentIds);

    if (status === 'approved') {
      const newEnts: Entitlement[] = [];
      for (const targetUid of resolvedUids) {
        for (const sid of targetIds) {
          const sMeta = subjects.find((s) => s.id === sid) || subj;
          newEnts.push({
            id: `${targetUid}_${sid}`,
            studentId: targetUid,
            subjectId: sid,
            paymentId: payment.id,
            approvedBy: user?.email || 'admin',
            approvedAt: now,
            expiresAt: now + sMeta.accessDays * 24 * 60 * 60 * 1000,
            active: true,
          });
        }
      }
      setEntitlements((prev) => {
        const newIds = new Set(newEnts.map((e) => e.id));
        return [...newEnts, ...prev.filter((e) => !newIds.has(e.id))];
      });
      const newNotif: AppNotification = {
        id: createNotificationId(now),
        studentId: payment.studentId,
        title:
          targetIds.length > 1
            ? `${targetIds.length} Subjects Unlocked!`
            : `${targetNames} Unlocked!`,
        message: `Your payment was approved. Full access to ${targetNames} is active for ${formatAccessDetail(subj.accessDays)}.`,
        createdAt: now,
        read: false,
      };
      setNotifications((prev) => normalizeUniqueNotifications([newNotif, ...prev]));
    } else {
      const newNotif: AppNotification = {
        id: createNotificationId(now),
        studentId: payment.studentId,
        title: `Payment Rejected — ${targetNames}`,
        message: reason || 'Please review your receipt and re-submit payment proof.',
        createdAt: now,
        read: false,
      };
      setNotifications((prev) => normalizeUniqueNotifications([newNotif, ...prev]));
    }

    setAuditLogs((prev) => [
      {
        id: `log-${now}`,
        actorEmail: user?.email || 'admin',
        action: `payment_${status}`,
        targetId: payment.id,
        note: reason || `${targetNames} (${payment.studentName})`,
        createdAt: now,
      },
      ...prev,
    ]);

    const updatedPaymentRecord: PaymentRecord = {
      ...payment,
      status,
      rejectionReason: reason,
      reviewedAt: now,
      reviewedBy: user?.email,
    };

    let supabaseOk = false;
    let supabaseError = '';
    if (isSupabaseConfigured) {
      const payRes = await supabaseUpdatePaymentStatus({
        payment: updatedPaymentRecord,
        status,
        rejectionReason: reason,
        reviewedAt: now,
        reviewedBy: user?.email || 'admin',
      });
      supabaseOk = payRes.ok;
      if (!payRes.ok) supabaseError = payRes.error || '';
      if (status === 'approved') {
        const entPayloads: Entitlement[] = [];
        for (const targetUid of resolvedUids) {
          for (const sid of targetIds) {
            const sMeta = subjects.find((s) => s.id === sid) || subj;
            entPayloads.push({
              id: `${targetUid}_${sid}`,
              studentId: targetUid,
              subjectId: sid,
              paymentId: payment.id,
              approvedBy: user?.email || 'admin',
              approvedAt: now,
              expiresAt: now + sMeta.accessDays * 24 * 60 * 60 * 1000,
              active: true,
            });
          }
        }
        if (entPayloads.length > 0) {
          const entRes = await supabaseUpsertEntitlementsBatch(entPayloads);
          if (!entRes.ok) {
            supabaseOk = false;
            supabaseError = entRes.error || supabaseError;
          }
        }
      }
    }

    if (isCloudSignedIn && isAdmin) {
      const result = await adminUpdateCloudPaymentStatus({
        payment,
        status,
        rejectionReason: reason,
        actorEmail: user?.email || 'admin',
        accessDays: subj.accessDays,
        targetStudentIds: resolvedUids,
      });
      if (status === 'approved') {
        // Automatically mark any referral linked to this student as eligible for ₦100 airtime
        for (const uid of resolvedUids) {
          const matchingRef = referrals.find((r) => r.referredUid === uid || r.id === uid);
          const studentRec = cloudUsers.find((u) => u.uid === uid);
          const refCode = (matchingRef?.referrerCode || studentRec?.referredByCode || '').trim().toUpperCase();
          if (refCode || matchingRef) {
            const inviter = cloudUsers.find(
              (u) => (u.studentCode || '').trim().toUpperCase() === refCode
            );
            void adminMarkReferralSubscribed({
              referredUid: uid,
              referrerUid: inviter?.uid,
              referrerName: inviter?.fullName,
              referrerPhone: inviter?.whatsapp,
            });
            setReferrals((prev) =>
              prev.map((r) =>
                r.referredUid === uid && r.airtimeStatus !== 'paid'
                  ? {
                      ...r,
                      subscribed: true,
                      airtimeStatus: 'eligible',
                      subscribedAt: now,
                      referrerUid: inviter?.uid || r.referrerUid,
                      referrerName: inviter?.fullName || r.referrerName,
                      referrerPhone: inviter?.whatsapp || r.referrerPhone,
                    }
                  : r
              )
            );
          }
        }
        if (result.entitlementsCreated > 0 || supabaseOk) {
          const msg = `Saved online — unlocked ${targetIds.length} subject${targetIds.length === 1 ? '' : 's'} live for ${payment.studentName}.`;
          showSyncToast(msg);
          return { ok: true, message: msg };
        }
        const errMsg =
          supabaseError ||
          result.error ||
          `Cloud unlock could not finish. Please check connection and click Re-sync / Renew.`;
        showSyncToast(errMsg);
        return { ok: false, message: errMsg };
      }
      if (result.error && !supabaseOk) {
        showSyncToast(result.error);
        return { ok: false, message: result.error };
      }
    } else if (isSupabaseConfigured) {
      if (status === 'approved') {
        if (supabaseOk) {
          const msg = `Unlocked ${targetIds.length} subject${targetIds.length === 1 ? '' : 's'} live for ${payment.studentName}!`;
          showSyncToast(msg);
          return { ok: true, message: msg };
        }
        const errMsg = supabaseError || 'Could not sync unlock to Supabase. Check SQL setup.';
        showSyncToast(errMsg);
        return { ok: false, message: errMsg };
      }
      if (!supabaseOk && supabaseError) {
        showSyncToast(supabaseError);
        return { ok: false, message: supabaseError };
      }
    }
    return { ok: true };
  };

  const handleConfirmDeleteAccount = async () => {
    if (!user || isAdmin) return;
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteAccountError('Please type DELETE to permanently remove your account.');
      return;
    }
    setDeleteAccountBusy(true);
    setDeleteAccountError('');
    try {
      if (isSupabaseConfigured) {
        const res = await supabaseDeleteAccount(user.uid, user.email || '');
        if (!res.ok) {
          setDeleteAccountError(res.error || 'Could not delete your account right now.');
          setDeleteAccountBusy(false);
          return;
        }
      }
      if (isCloudSignedIn && auth.currentUser) {
        await deleteUser(auth.currentUser).catch(() => {
          // If Firebase requires recent login, still sign out cleanly after Supabase deletion
        });
      }
      await handleSignOut();
      try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(PENDING_REF_KEY);
        sessionStorage.removeItem(PENDING_INVITE_KEY);
      } catch {
        // ignore storage errors
      }
      setShowDeleteAccountModal(false);
      setDeleteConfirmText('');
      showSyncToast('Your TopicEdge account has been permanently deleted.');
    } catch (err) {
      setDeleteAccountError(
        err instanceof Error ? err.message : 'Could not delete your account. Please try again.'
      );
    } finally {
      setDeleteAccountBusy(false);
    }
  };

  const currentSubject = subjects.find((s) => s.id === selectedSubjectId) || subjects[0];
  const allStudents = useMemo(() => {
    const byKey = new Map<string, UserProfile>();
    const add = (u: UserProfile) => {
      const key = (u.email || '').trim().toLowerCase() || u.uid;
      if (!key) return;
      if (!byKey.has(key)) byKey.set(key, u);
    };
    sbAdminUsers.forEach(add);
    cloudUsers.forEach(add);
    if (user) add(user);
    return Array.from(byKey.values());
  }, [cloudUsers, sbAdminUsers, user]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FB] text-[#0B1F3A]">
      <Navbar
        currentPage={page}
        user={user}
        isAdmin={isAdmin}
        onNavigate={navigate}
        onSignOut={handleSignOut}
      />

      <main className="flex-1">
        {(page === 'home' || page === 'subjects') && (
          <HomePage
            subjects={subjects}
            topics={topics}
            questions={questions}
            entitlements={effectiveStudentEntitlements}
            onSelectSubject={(id) => {
              setSelectedSubjectId(id);
              navigate('subject-detail');
            }}
            onOpenLearning={(id) => {
              setLearningSubjectId(id || null);
              navigate('learning');
            }}
            onOpenQAStudy={(id) => {
              setSelectedSubjectId(id);
              setPracticeTopicId(null);
              navigate('qa-study');
            }}
            onNavigate={navigate}
            onStartPayment={(id) => {
              setSelectedSubjectId(id);
              navigate('payment-instructions');
            }}
          />
        )}

        {page === 'learning' && (
          <SubjectLearningView
            subjects={subjects}
            topics={topics}
            entitlements={effectiveStudentEntitlements}
            questions={questions}
            onBulkImportQuestions={(list) => {
              const now = Date.now();
              const stamped = list.map((q, i) => ({
                ...q,
                createdAt: q.createdAt || now + i,
              }));
              setQuestions((prev) => {
                const ids = new Set(stamped.map((l) => l.id));
                return [...stamped, ...prev.filter((x) => !ids.has(x.id))];
              });
              if (isSupabaseConfigured && stamped.length > 0) {
                void supabaseUpsertQuestionsBatch(stamped).then((res) => {
                  if (res.ok) {
                    showSyncToast(
                      `Saved ${res.count} novel question${res.count === 1 ? '' : 's'} live for all students!`
                    );
                  }
                });
              }
              if (isCloudSignedIn && isAdmin && stamped.length > 0) {
                batchSaveCloudQuestions(stamped).catch(() => {});
              }
            }}
            isAdmin={isAdmin}
            initialSubjectId={learningSubjectId}
            onUnlockSubject={(sid) => {
              setSelectedSubjectId(sid);
              navigate('payment-instructions');
            }}
            onOpenPracticeForTopic={(sid, tid) => {
              setSelectedSubjectId(sid);
              setPracticeTopicId(tid);
              setPracticeSubtopic(null);
              setRetryIds(null);
              navigate('practice');
            }}
            onOpenQAForTopic={(sid, tid) => {
              setSelectedSubjectId(sid);
              setPracticeTopicId(tid || null);
              navigate('qa-study');
            }}
            onOpenCbtHub={(sid) => {
              if (sid) {
                setSelectedSubjectId(sid);
                navigate('subject-detail');
              } else {
                navigate('subjects');
              }
            }}
          />
        )}

        {page === 'qa-study' && (
          <QAStudyView
            subjects={subjects}
            topics={topics}
            passages={INITIAL_PASSAGES}
            questions={questions}
            entitlements={effectiveStudentEntitlements}
            isAdmin={isAdmin}
            initialSubjectId={selectedSubjectId}
            initialTopicId={practiceTopicId}
            onUnlockSubject={(sid) => {
              setSelectedSubjectId(sid);
              navigate('payment-instructions');
            }}
            onOpenLearning={(sid) => {
              setLearningSubjectId(sid);
              navigate('learning');
            }}
            onOpenCbtPractice={(sid, tid) => {
              setSelectedSubjectId(sid);
              setPracticeTopicId(tid || null);
              setPracticeSubtopic(null);
              setRetryIds(null);
              navigate(tid ? 'practice' : 'cbt');
            }}
            onRefreshQuestions={() => void refreshCloudQuestions(true)}
            refreshingQuestions={refreshingQuestions}
            onBack={() => navigate('subjects')}
          />
        )}

        {(page === 'subject-detail' || page === 'topic-detail') && (
          <SubjectDetailView
            subject={currentSubject}
            topics={topics}
            questions={questions}
            attempts={attempts}
            entitlements={effectiveStudentEntitlements}
            isAdmin={isAdmin}
            onBack={() => navigate('subjects')}
            onOpenLearning={(sid) => {
              setLearningSubjectId(sid);
              navigate('learning');
            }}
            onOpenQAStudy={(sid, tid) => {
              setSelectedSubjectId(sid);
              setPracticeTopicId(tid || null);
              navigate('qa-study');
            }}
            onStartTopicPractice={(sid, tid, sub) => {
              setSelectedSubjectId(sid);
              setPracticeTopicId(tid);
              setPracticeSubtopic(sub || null);
              setRetryIds(null);
              navigate('practice');
            }}
            onStartPossiblePractice={(sid) => {
              setSelectedSubjectId(sid);
              setPracticeTopicId(null);
              setPracticeSubtopic(null);
              setRetryIds(null);
              navigate('possible');
            }}
            onStartCbt={(sid) => {
              setSelectedSubjectId(sid);
              setPracticeTopicId(null);
              setPracticeSubtopic(null);
              setRetryIds(null);
              navigate('cbt');
            }}
            onUnlockSubject={(sid) => {
              setSelectedSubjectId(sid);
              navigate('payment-instructions');
            }}
          />
        )}

        {(page === 'practice' || page === 'cbt' || page === 'possible' || page === 'ai-practice') && (
          <PracticeWorkspace
            mode={page === 'cbt' ? 'cbt' : page === 'possible' || page === 'ai-practice' ? 'possible' : 'topic'}
            subjects={subjects}
            topics={topics}
            passages={INITIAL_PASSAGES}
            questions={questions}
            initialSubjectId={selectedSubjectId}
            initialTopicId={practiceTopicId}
            initialSubtopic={practiceSubtopic}
            retryQuestionIds={retryIds}
            studentId={user?.uid || 'guest'}
            settings={settings}
            unlockedSubjectIds={unlockedSubjectIds}
            isAdmin={isAdmin}
            onSaveAttempt={(att) => {
              setAttempts((prev) => [att, ...prev]);
              if (isCloudSignedIn && user) {
                saveCloudAttempt(att).catch(() => {});
              }
              if (isSupabaseConfigured && user) {
                void supabaseSaveStudentAttempt({
                  id: att.id,
                  studentId: user.uid,
                  subjectId: att.subjectId,
                  topicId: att.topicId,
                  mode: att.mode,
                  total: att.total,
                  correct: att.correct,
                  incorrect: att.incorrect,
                  unanswered: att.unanswered,
                  percentage: att.percentage,
                  timeUsedSec: att.timeUsedSec,
                  answers: att.answers,
                });
              }
            }}
            onExit={() => navigate('subject-detail')}
            onUnlockSubject={(sid) => {
              setSelectedSubjectId(sid);
              navigate('payment-instructions');
            }}
          />
        )}

        {page === 'full-mock' && (
          <FullMockExam
            subjects={subjects}
            questions={questions}
            studentId={user?.uid || 'guest'}
            unlockedSubjectIds={unlockedSubjectIds}
            isAdmin={isAdmin}
            onSaveAttempt={(att) => {
              setAttempts((prev) => [att, ...prev]);
              if (isCloudSignedIn && user) {
                saveCloudAttempt(att).catch(() => {});
              }
              if (isSupabaseConfigured && user) {
                void supabaseSaveStudentAttempt({
                  id: att.id,
                  studentId: user.uid,
                  subjectId: att.subjectId,
                  topicId: att.topicId,
                  mode: att.mode,
                  total: att.total,
                  correct: att.correct,
                  incorrect: att.incorrect,
                  unanswered: att.unanswered,
                  percentage: att.percentage,
                  timeUsedSec: att.timeUsedSec,
                  answers: att.answers,
                });
              }
            }}
            onExit={() => navigate('dashboard')}
            onUnlockSubject={(sid) => {
              setSelectedSubjectId(sid);
              navigate('payment-instructions');
            }}
          />
        )}

        {(page === 'payment-instructions' || page === 'submit-proof' || page === 'payment-history') && (
          <PaymentFlow
            mode={
              page === 'submit-proof'
                ? 'submit-proof'
                : page === 'payment-history'
                ? 'history'
                : 'instructions'
            }
            subjects={subjects}
            selectedSubjectId={selectedSubjectId}
            unlockedSubjectIds={Array.from(unlockedSubjectIds)}
            onSelectSubject={setSelectedSubjectId}
            user={user}
            isCloudSignedIn={isCloudSignedIn}
            payments={studentPayments}
            onCreatePaymentIntent={handleCreatePaymentIntent}
            onSubmitProof={handleSubmitProof}
            onNavigateMode={(m) =>
              navigate(
                m === 'submit-proof'
                  ? 'submit-proof'
                  : m === 'history'
                  ? 'payment-history'
                  : 'payment-instructions'
              )
            }
            onRequireLogin={() => navigate('login')}
            onOpenSubject={(id) => {
              setSelectedSubjectId(id);
              navigate('subject-detail');
            }}
            onGoToDashboard={() => navigate('dashboard')}
          />
        )}

        {(page === 'dashboard' || page === 'performance' || page === 'purchased') && (
          <StudentDashboard
            user={user}
            subjects={subjects}
            topics={topics}
            attempts={attempts}
            entitlements={effectiveStudentEntitlements}
            notifications={notifications.filter(
              (n) => !user || n.studentId === user.uid || isAdmin
            )}
            referrals={referrals}
            onRefreshAccess={async () => {
              if (isSupabaseConfigured && user) {
                const [sbPays, sbEnts] = await Promise.all([
                  supabaseFetchPayments(user.uid, user.email),
                  supabaseFetchEntitlements(user.uid),
                ]);
                if (sbPays.length > 0) {
                  setPayments((prev) => {
                    const byId = new Map<string, PaymentRecord>();
                    for (const p of prev) byId.set(p.id, p);
                    for (const p of sbPays) byId.set(p.id, p);
                    return Array.from(byId.values()).sort(
                      (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
                    );
                  });
                }
                if (sbEnts.length > 0) {
                  setEntitlements((prev) => {
                    const byId = new Map<string, Entitlement>();
                    for (const e of prev) byId.set(e.id, e);
                    for (const e of sbEnts) byId.set(e.id, e);
                    return Array.from(byId.values());
                  });
                }
                await refreshCloudQuestions(true);
                return;
              }
              const fbUser = auth.currentUser;
              if (fbUser) {
                await syncCloudSession(fbUser, true);
              } else {
                await refreshCloudQuestions(true);
              }
            }}
            onNavigate={navigate}
            onSelectSubject={(id) => {
              setSelectedSubjectId(id);
              navigate('subject-detail');
            }}
            onRetryWrong={(sid, ids) => {
              setSelectedSubjectId(sid);
              setRetryIds(ids);
              setPracticeTopicId(null);
              navigate('practice');
            }}
            onUnlockSubject={(id) => {
              setSelectedSubjectId(id);
              navigate('payment-instructions');
            }}
            onOpenQAStudy={(id) => {
              setSelectedSubjectId(id);
              setPracticeTopicId(null);
              navigate('qa-study');
            }}
            onMarkNotificationsRead={() =>
              setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
            }
            onUpdatePhoto={async (photoUrl) => {
              if (!user) return;
              let finalUrl = photoUrl;
              if (isSupabaseConfigured && photoUrl && photoUrl.startsWith('data:image/')) {
                try {
                  const res = await fetch(photoUrl);
                  const blob = await res.blob();
                  const up = await supabaseUploadStorageFile({
                    bucket: 'group-media',
                    file: blob,
                    fileName: `avatar-${user.uid}.jpg`,
                    folder: `avatars/${user.uid}`,
                    contentType: blob.type || 'image/jpeg',
                  });
                  if (up.ok && up.url) {
                    finalUrl = up.url;
                  }
                } catch {
                  // keep compressed data URL fallback if Storage upload fails
                }
              }
              setUser((prev) => (prev ? { ...prev, photoUrl: finalUrl } : prev));
              if (isCloudSignedIn) {
                await updateCloudUserPhoto(user.uid, finalUrl);
              }
              showSyncToast(finalUrl ? 'Profile picture updated!' : 'Profile picture removed.');
            }}
          />
        )}

        {page === 'chat' && (
          <StudyChatErrorBoundary
            onBackToAdmin={isAdmin ? () => navigate('admin') : undefined}
            onGoHome={() => navigate('home')}
          >
            <StudyChatPage
              user={user}
              isAdmin={isAdmin}
              isCloudSignedIn={isCloudSignedIn}
              initialGroupId={initialChatGroupId}
              allQuestions={questions}
              cloudUsers={allStudents}
              unlockedSubjectIds={unlockedSubjectIds}
              onRequireLogin={() => navigate('login')}
              onGoPractice={() => navigate('subjects')}
              onGoPricing={() => navigate('payment-instructions')}
              onGoAdmin={isAdmin ? () => navigate('admin') : undefined}
            />
          </StudyChatErrorBoundary>
        )}

        {(page === 'register' || page === 'login' || page === 'admin-login') && (
          <AuthPage
            mode={page}
            referralCode={page === 'register' ? pendingRefCode || undefined : undefined}
            errorMsg={authError}
            successMsg={page === 'login' || page === 'register' ? authSuccess : null}
            onGoogleSignIn={handleSupabaseAdminGoogleSignIn}
            onEmailRegister={handleEmailRegister}
            onEmailLogin={handleEmailLogin}
            onAdminLogin={handleAdminLogin}
            onNavigate={navigate}
          />
        )}

        {page === 'profile' && (
          <ProfileSettingsPage
            user={user}
            onNavigate={navigate}
            onUpdateProfile={(fullName, whatsapp) => {
              if (!user) return;
              setUser({ ...user, fullName, whatsapp });
              if (isSupabaseConfigured) {
                void supabaseUpdateUserProfile({ uid: user.uid, fullName, whatsapp });
              }
              if (isCloudSignedIn) {
                updateCloudUserProfile(user.uid, fullName, whatsapp).catch(() => {});
              }
            }}
          />
        )}

        {(page === 'about' || page === 'support' || page === 'privacy' || page === 'terms') && (
          <StaticInfoPage page={page} />
        )}

        {page === 'admin' &&
          (!isAdmin || !user || user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase() ? (
            <AuthPage
              mode="admin-login"
              errorMsg={authError || undefined}
              onGoogleSignIn={handleSupabaseAdminGoogleSignIn}
              onEmailRegister={handleEmailRegister}
              onEmailLogin={handleEmailLogin}
              onAdminLogin={handleAdminLogin}
              onNavigate={navigate}
            />
          ) : isCloudSignedIn && !adminPinToken ? (
            <AdminPinGate
              onUnlocked={(token, src) => {
                setAdminPinToken(token);
                setAdminPinSource(src);
              }}
              onSignOut={handleSignOut}
              onGoHome={() => navigate('home')}
            />
          ) : (
            <AdminDashboard
              actorEmail={user?.email || ADMIN_EMAIL}
              adminPinToken={adminPinToken || undefined}
              adminPinSource={adminPinSource}
              onPinTokenUpdated={(nextToken) => setAdminPinToken(nextToken)}
              onLockConsole={() => setAdminPinToken(null)}
              subjects={subjects}
              topics={topics}
              questions={questions}
              payments={payments}
              entitlements={entitlements}
              students={allStudents}
              auditLogs={auditLogs}
              referrals={referrals}
              studyGroups={adminStudyGroups}
              pendingJoinRequests={pendingJoinRequests}
              onAcceptJoinRequest={async (req) => {
                setPendingJoinRequests((prev) => prev.filter((r) => r.id !== req.id));
                if (isSupabaseConfigured) {
                  const res = await supabaseUpdateGroupMemberStatus(req.groupId, req.uid, 'approved');
                  if (!res.ok) {
                    showSyncToast(res.error || 'Could not accept join request.');
                    return;
                  }
                }
                if (isCloudSignedIn) {
                  await updateGroupMemberStatus({
                    groupId: req.groupId,
                    memberUid: req.uid,
                    status: 'approved',
                  }).catch(() => {});
                }
                showSyncToast(`Accepted ${req.name} into the group!`);
              }}
              onDeclineJoinRequest={async (req) => {
                setPendingJoinRequests((prev) => prev.filter((r) => r.id !== req.id));
                if (isSupabaseConfigured) {
                  await supabaseUpdateGroupMemberStatus(req.groupId, req.uid, 'removed');
                }
                if (isCloudSignedIn) {
                  await leaveStudyGroup(req.groupId, req.uid).catch(() => {});
                }
                showSyncToast(`Declined ${req.name}'s join request.`);
              }}
              settings={settings}
              onUpdatePayment={handleAdminUpdatePayment}
              onReviewStudyGroup={async (groupId, status, rejectionReason) => {
                let sbOk = false;
                let fbOk = false;
                let lastErr = '';
                if (isSupabaseConfigured) {
                  const sbRes = await supabaseReviewStudyGroup({ groupId, status });
                  sbOk = sbRes.ok;
                  if (!sbRes.ok && sbRes.error) lastErr = sbRes.error;
                }
                if (isCloudSignedIn) {
                  const fbRes = await adminReviewStudyGroup({ groupId, status, rejectionReason });
                  fbOk = fbRes.ok;
                  if (!fbRes.ok && fbRes.error && !lastErr) lastErr = fbRes.error;
                }
                if (sbOk || fbOk) {
                  const patch = (g: StudyGroup) =>
                    g.id === groupId
                      ? {
                          ...g,
                          status,
                          updatedAt: Date.now(),
                          rejectionReason: status === 'rejected' ? rejectionReason : undefined,
                        }
                      : g;
                  setStudyGroups((prev) => prev.map(patch));
                  setSbAdminGroups((prev) => prev.map(patch));
                  return { ok: true };
                }
                return { ok: false, error: lastErr || 'Could not update study group status.' };
              }}
              onDeleteStudyGroup={async (groupId) => {
                let sbOk = false;
                let fbOk = false;
                let lastErr = '';
                if (isSupabaseConfigured) {
                  const sbRes = await supabaseDeleteStudyGroup(groupId);
                  sbOk = sbRes.ok;
                  if (!sbRes.ok && sbRes.error) lastErr = sbRes.error;
                }
                if (isCloudSignedIn) {
                  const fbRes = await adminDeleteStudyGroup(groupId);
                  fbOk = fbRes.ok;
                  if (!fbRes.ok && fbRes.error && !lastErr) lastErr = fbRes.error;
                }
                if (sbOk || fbOk) {
                  setStudyGroups((prev) => prev.filter((g) => g.id !== groupId));
                  setSbAdminGroups((prev) => prev.filter((g) => g.id !== groupId));
                  return { ok: true };
                }
                return { ok: false, error: lastErr || 'Could not delete study group.' };
              }}
              onCreateOfficialGroup={async () => {
                if (!user) return { ok: false, error: 'Please sign in as admin first.' };
                const res = await createOfficialStudyGroup({
                  owner: user,
                  postMode: 'announcements',
                });
                return res;
              }}
              onCreateCompetitionGroup={async () => {
                if (!user) return { ok: false, error: 'Please sign in as admin first.' };
                const res = await createOfficialCompetitionGroup({
                  owner: user,
                  postMode: 'open',
                });
                return res;
              }}
              onCreateInteractionGroup={async () => {
                if (!user) return { ok: false, error: 'Please sign in as admin first.' };
                const res = await createOfficialInteractionGroup({
                  owner: user,
                  postMode: 'open',
                });
                return res;
              }}
              onToggleGroupPostMode={async (groupId, postMode) => {
                let sbOk = false;
                let fbOk = false;
                let lastErr = '';
                if (isSupabaseConfigured) {
                  const sbRes = await supabaseSetStudyGroupPostMode({ groupId, postMode });
                  sbOk = sbRes.ok;
                  if (!sbRes.ok && sbRes.error) lastErr = sbRes.error;
                }
                if (isCloudSignedIn) {
                  const fbRes = await setStudyGroupPostMode({ groupId, postMode });
                  fbOk = fbRes.ok;
                  if (!fbRes.ok && fbRes.error && !lastErr) lastErr = fbRes.error;
                }
                if (sbOk || fbOk) {
                  const patch = (g: StudyGroup) => (g.id === groupId ? { ...g, postMode } : g);
                  setStudyGroups((prev) => prev.map(patch));
                  setSbAdminGroups((prev) => prev.map(patch));
                  return { ok: true };
                }
                return { ok: false, error: lastErr || 'Could not update group post mode.' };
              }}
              onOpenStudyGroup={(groupId) => {
                setInitialChatGroupId(groupId);
                navigate('chat');
              }}
              onMarkReferralPaid={async (ref) => {
                if (isCloudSignedIn && isAdmin) {
                  const res = await adminMarkReferralPaid({
                    referralId: ref.id,
                    actorEmail: user?.email || 'admin',
                    referrerUid: ref.referrerUid,
                    referrerName: ref.referrerName,
                    referrerPhone: ref.referrerPhone,
                    note: `Sent ₦100 airtime to ${ref.referrerName || ref.referrerCode} (${ref.referrerPhone || 'no phone'}) for inviting ${ref.referredName}`,
                  });
                  if (!res.ok) {
                    showSyncToast(res.error || 'Could not update referral status online.');
                    return { ok: false, message: res.error };
                  }
                }
                const now = Date.now();
                setReferrals((prev) =>
                  prev.map((r) =>
                    r.id === ref.id
                      ? {
                          ...r,
                          subscribed: true,
                          airtimeStatus: 'paid',
                          paidAt: now,
                          referrerUid: ref.referrerUid || r.referrerUid,
                          referrerName: ref.referrerName || r.referrerName,
                          referrerPhone: ref.referrerPhone || r.referrerPhone,
                        }
                      : r
                  )
                );
                const msg = `Marked ₦100 airtime sent to ${ref.referrerName || ref.referrerCode}.`;
                showSyncToast(msg);
                return { ok: true, message: msg };
              }}
              onDeletePayment={async (payment) => {
                let sbOk = !isSupabaseConfigured;
                let sbErr = '';
                if (isSupabaseConfigured) {
                  const sbRes = await supabaseDeletePayment(payment.id);
                  sbOk = sbRes.ok;
                  if (!sbRes.ok) sbErr = sbRes.error || 'Could not delete payment in Supabase.';
                }
                let fbOk = !(isCloudSignedIn && isAdmin);
                let fbErr = '';
                if (isCloudSignedIn && isAdmin) {
                  const res = await adminDeleteCloudPayment({
                    paymentId: payment.id,
                    actorEmail: user?.email || 'admin',
                    note: `Deleted payment record (${payment.studentName} · ${payment.status})`,
                  });
                  fbOk = res.ok;
                  if (!res.ok) fbErr = res.error || 'Could not delete payment in cloud.';
                }
                if (!sbOk && !fbOk) {
                  const msg = sbErr || fbErr || 'Could not delete payment record online.';
                  showSyncToast(msg);
                  return { ok: false, message: msg };
                }
                persistDeletedPaymentId(payment.id);
                setPayments((prev) => prev.filter((p) => p.id !== payment.id));
                const now = Date.now();
                setAuditLogs((prev) => [
                  {
                    id: `log-${now}`,
                    actorEmail: user?.email || 'admin',
                    action: 'payment_deleted',
                    targetId: payment.id,
                    note: `Deleted payment record (${payment.studentName} · ${payment.status})`,
                    createdAt: now,
                  },
                  ...prev,
                ]);
                showSyncToast('Payment record deleted permanently.');
                return { ok: true };
              }}
              onResetAllPayments={async (includeEntitlements) => {
                let cloudMsg = '';
                if (isSupabaseConfigured) {
                  const sbRes = await supabaseDeleteAllPayments(includeEntitlements);
                  if (!sbRes.ok) {
                    const msg = sbRes.error || 'Could not clear payments in Supabase.';
                    showSyncToast(msg);
                    return { ok: false, message: msg };
                  }
                }
                if (isCloudSignedIn && isAdmin) {
                  const res = await adminResetAllPaymentsAndUnlocks({
                    actorEmail: user?.email || 'admin',
                    includeEntitlements,
                  });
                  if (res.error) {
                    showSyncToast(res.error);
                    return { ok: false, message: res.error };
                  }
                  cloudMsg = `Cleared ${res.paymentsDeleted} payment${res.paymentsDeleted === 1 ? '' : 's'}${
                    includeEntitlements
                      ? ` and ${res.entitlementsDeleted} test unlock${res.entitlementsDeleted === 1 ? '' : 's'}`
                      : ''
                  } from cloud.`;
                }
                payments.forEach((p) => persistDeletedPaymentId(p.id));
                setPayments([]);
                if (includeEntitlements) {
                  setEntitlements([]);
                }
                const now = Date.now();
                setAuditLogs((prev) => [
                  {
                    id: `log-${now}`,
                    actorEmail: user?.email || 'admin',
                    action: includeEntitlements ? 'payments_and_unlocks_reset' : 'payments_reset',
                    targetId: 'all',
                    note: cloudMsg || 'Cleared local payment records to start fresh.',
                    createdAt: now,
                  },
                  ...prev,
                ]);
                const finalMsg =
                  cloudMsg || 'All payment records cleared. Revenue is now ₦0 — ready to start fresh.';
                showSyncToast(finalMsg);
                return { ok: true, message: finalMsg };
              }}
              onUpsertQuestion={(q) => {
                setQuestions((prev) => [q, ...prev.filter((x) => x.id !== q.id)]);
                if (isSupabaseConfigured) {
                  void supabaseUpsertQuestion(q).then((res) => {
                    if (res.ok) {
                      showSyncToast('Question saved live — visible to all students.');
                    } else {
                      showSyncToast(
                        `Could not save to cloud database: ${res.error || 'Check Supabase setup.'}`
                      );
                    }
                  });
                }
                if (isCloudSignedIn && isAdmin) {
                  saveCloudQuestion(q)
                    .then(() => {
                      if (!isSupabaseConfigured) {
                        showSyncToast('Question saved online — now visible to paid students.');
                      }
                    })
                    .catch(() => {
                      if (!isSupabaseConfigured) {
                        showSyncToast('Could not save this question online. Check connection and re-save.');
                      }
                    });
                }
              }}
              onDeleteQuestion={(id) => {
                setQuestions((prev) => prev.filter((x) => x.id !== id));
                if (isSupabaseConfigured) {
                  void supabaseDeleteQuestion(id).then((res) => {
                    if (!res.ok) {
                      showSyncToast('Could not delete question from cloud database. Please retry.');
                    }
                  });
                }
                if (isCloudSignedIn && isAdmin) {
                  deleteCloudQuestion(id).catch(() => {});
                }
              }}
              onDeleteQuestionsBatch={(ids) => {
                const idSet = new Set(ids);
                setQuestions((prev) => prev.filter((x) => !idSet.has(x.id)));
                if (isSupabaseConfigured) {
                  void supabaseDeleteQuestionsBatch(ids).then((res) => {
                    if (!res.ok) {
                      showSyncToast('Could not delete all selected questions from cloud database.');
                    }
                  });
                }
                if (isCloudSignedIn && isAdmin) {
                  batchDeleteCloudQuestions(ids)
                    .then((deleted) => {
                      if (deleted > 0) {
                        showSyncToast(`Deleted ${deleted} question${deleted === 1 ? '' : 's'} from online database.`);
                      }
                    })
                    .catch(() => {
                      showSyncToast('Could not finish deleting all questions online. Please try again.');
                    });
                }
              }}
              onClearNonAiQuestions={async () => {
                const nonAiIds = questions
                  .filter((q) => q.sourceType !== 'ai_possible')
                  .map((q) => q.id);
                const keptAiCount = questions.filter((q) => q.sourceType === 'ai_possible').length;
                setQuestions((prev) => prev.filter((q) => q.sourceType === 'ai_possible'));

                const errors: string[] = [];
                if (isSupabaseConfigured) {
                  const sbRes = await supabaseDeleteNonAiQuestions();
                  if (!sbRes.ok) {
                    errors.push(sbRes.error || 'Could not clear Supabase questions table.');
                  }
                }
                if (isCloudSignedIn && isAdmin && nonAiIds.length > 0) {
                  try {
                    await batchDeleteCloudQuestions(nonAiIds);
                  } catch {
                    errors.push('Could not finish deleting all old questions from Firestore.');
                  }
                }
                if (errors.length > 0) {
                  const msg = `Cleared locally (kept ${keptAiCount} AI questions), but cloud warning: ${errors.join(' ')}`;
                  showSyncToast(msg);
                  return { ok: false, message: msg, deletedCount: nonAiIds.length, keptAiCount };
                }
                const msg = `Deleted ${nonAiIds.length.toLocaleString()} non-AI question${
                  nonAiIds.length === 1 ? '' : 's'
                }. Kept all ${keptAiCount} AI Possible Practice question${
                  keptAiCount === 1 ? '' : 's'
                } safe — you are ready to start fresh!`;
                showSyncToast(msg);
                return { ok: true, message: msg, deletedCount: nonAiIds.length, keptAiCount };
              }}
              onApproveQuestionsBatch={async (ids) => {
                const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
                const idSet = new Set(uniqueIds);
                let approvedList: Question[] = [];
                setQuestions((prev) => {
                  approvedList = prev
                    .filter((q) => idSet.has(q.id))
                    .map((q) => ({ ...q, status: 'approved' as const }));
                  return prev.map((q) => (idSet.has(q.id) ? { ...q, status: 'approved' } : q));
                });
                if (uniqueIds.length === 0) {
                  return { ok: false, count: 0, message: 'No matching draft questions found to approve.' };
                }
                let sbOk = false;
                let sbCount = 0;
                let fbOk = false;
                const errors: string[] = [];
                if (isSupabaseConfigured) {
                  const res = await supabaseApproveQuestionsBatch(uniqueIds, approvedList);
                  if (res.ok) {
                    sbOk = true;
                    sbCount = res.count;
                  } else {
                    errors.push(res.error || 'Could not sync approved questions to Supabase.');
                  }
                }
                if (isCloudSignedIn && isAdmin && approvedList.length > 0) {
                  try {
                    await batchSaveCloudQuestions(approvedList);
                    fbOk = true;
                  } catch {
                    if (!isSupabaseConfigured) {
                      errors.push('Could not sync approved questions to Firestore.');
                    }
                  }
                }
                const finalCount = sbOk ? Math.max(sbCount, approvedList.length) : approvedList.length || uniqueIds.length;
                if (errors.length > 0 && !sbOk && !fbOk) {
                  const errMsg = `Approved locally, but cloud sync failed: ${errors.join(' ')}`;
                  showSyncToast(errMsg);
                  return { ok: false, count: finalCount, message: errMsg };
                }
                const msg =
                  sbOk || fbOk
                    ? `Approved ALL ${finalCount} question${
                        finalCount === 1 ? '' : 's'
                      } live in the database for all students!`
                    : `Approved ${finalCount} question${
                        finalCount === 1 ? '' : 's'
                      } in this browser!`;
                showSyncToast(msg);
                return { ok: true, count: finalCount, message: msg };
              }}
              onUpdateQuestionsBatch={(updatedList) => {
                if (updatedList.length === 0) return;
                const map = new Map(updatedList.map((u) => [u.id, u]));
                setQuestions((prev) => prev.map((q) => map.get(q.id) ?? q));
                if (isSupabaseConfigured) {
                  void supabaseUpsertQuestionsBatch(updatedList).then((res) => {
                    if (!res.ok) {
                      showSyncToast(`Could not sync updates: ${res.error || 'Cloud error.'}`);
                    }
                  });
                }
                if (isCloudSignedIn && isAdmin) {
                  batchSaveCloudQuestions(updatedList).catch(() => {
                    showSyncToast('Could not sync question updates online.');
                  });
                }
              }}
              onBulkImport={(list) => {
                const now = Date.now();
                const stamped = list.map((q, i) => ({
                  ...q,
                  createdAt: q.createdAt || now + i,
                }));
                setQuestions((prev) => {
                  const ids = new Set(stamped.map((l) => l.id));
                  return [...stamped, ...prev.filter((x) => !ids.has(x.id))];
                });
                if (isSupabaseConfigured && stamped.length > 0) {
                  void supabaseUpsertQuestionsBatch(stamped).then((res) => {
                    if (res.ok) {
                      showSyncToast(
                        `Saved ${res.count} uploaded question${res.count === 1 ? '' : 's'} live for all students & website!`
                      );
                    } else {
                      showSyncToast(
                        `Upload sync failed: ${res.error || 'Check Supabase questions table.'}`
                      );
                    }
                  });
                }
                if (isCloudSignedIn && isAdmin && stamped.length > 0) {
                  batchSaveCloudQuestions(stamped)
                    .then(() => {
                      if (!isSupabaseConfigured) {
                        showSyncToast(
                          `Saved ${stamped.length} uploaded question${stamped.length === 1 ? '' : 's'} online!`
                        );
                      }
                    })
                    .catch(() => {
                      if (!isSupabaseConfigured) {
                        showSyncToast(
                          'Uploaded locally, but online sync had an error. Keep data on and re-save.'
                        );
                      }
                    });
                }
                if (!isSupabaseConfigured && !(isCloudSignedIn && isAdmin) && stamped.length > 0) {
                  showSyncToast(
                    `Saved ${stamped.length} question${stamped.length === 1 ? '' : 's'} in this browser. Connect Supabase or sign in with Google to sync live to the website.`
                  );
                }
              }}
              onSyncAllQuestions={async () => {
                if (questions.length === 0) {
                  const msg = 'No questions loaded to sync yet.';
                  showSyncToast(msg);
                  return { ok: false, message: msg };
                }
                if (isSupabaseConfigured) {
                  showSyncToast(`Syncing ${questions.length.toLocaleString()} questions live to cloud...`);
                  const res = await supabaseUpsertQuestionsBatch(questions);
                  if (res.ok) {
                    const msg = `Synced all ${res.count.toLocaleString()} questions live to Supabase — visible on every student device!`;
                    showSyncToast(msg);
                    return { ok: true, message: msg };
                  }
                  const errMsg = `Cloud sync failed: ${res.error || 'Check Supabase questions table.'}`;
                  showSyncToast(errMsg);
                  return { ok: false, message: errMsg };
                }
                if (isCloudSignedIn && isAdmin) {
                  try {
                    await batchSaveCloudQuestions(questions);
                    const msg = `Synced ${questions.length.toLocaleString()} questions online to Firebase.`;
                    showSyncToast(msg);
                    return { ok: true, message: msg };
                  } catch {
                    const errMsg = 'Could not sync all questions online. Check connection and retry.';
                    showSyncToast(errMsg);
                    return { ok: false, message: errMsg };
                  }
                }
                const msg = 'Connect Supabase in Secrets to sync questions across AI Studio and your live website.';
                showSyncToast(msg);
                return { ok: false, message: msg };
              }}
              onUpsertTopic={(t) =>
                setTopics((prev) => [t, ...prev.filter((x) => x.id !== t.id)])
              }
              onUpdateSubject={(s) =>
                setSubjects((prev) => prev.map((x) => (x.id === s.id ? s : x)))
              }
              onUpdateSettings={setSettings}
              onGrantManualEntitlement={(studentId, subjectId, note) => {
                const subj = subjects.find((s) => s.id === subjectId) || subjects[0];
                const targetStudent = allStudents.find((s) => s.uid === studentId);
                const now = Date.now();
                const ent: Entitlement = {
                  id: `${studentId}_${subjectId}`,
                  studentId,
                  subjectId,
                  paymentId: 'manual-admin-grant',
                  approvedBy: user?.email || 'admin',
                  approvedAt: now,
                  expiresAt: now + subj.accessDays * 24 * 60 * 60 * 1000,
                  active: true,
                };
                setEntitlements((prev) => [ent, ...prev.filter((x) => x.id !== ent.id)]);
                const newNotif: AppNotification = {
                  id: createNotificationId(now),
                  studentId,
                  title: `${subj.name} Unlocked!`,
                  message: `Administrator unlocked full access to ${subj.name} for ${formatAccessDetail(subj.accessDays)}.`,
                  createdAt: now,
                  read: false,
                };
                setNotifications((prev) => normalizeUniqueNotifications([newNotif, ...prev]));
                setAuditLogs((prev) => [
                  {
                    id: `log-${now}`,
                    actorEmail: user?.email || 'admin',
                    action: 'manual_subject_unlock',
                    targetId: ent.id,
                    note: note || `Manual unlock: ${subj.name} for ${targetStudent?.fullName || studentId}`,
                    createdAt: now,
                  },
                  ...prev,
                ]);
                if (isCloudSignedIn && isAdmin) {
                  adminGrantManualEntitlementCloud({
                    studentId,
                    studentName: targetStudent?.fullName,
                    subjectId,
                    actorEmail: user?.email || 'admin',
                    accessDays: subj.accessDays,
                    note,
                  }).catch(() => {});
                }
              }}
            />
          ))}
      </main>

      <Footer
        onNavigate={navigate}
        canDeleteAccount={Boolean(user && !isAdmin)}
        onRequestDeleteAccount={() => {
          setDeleteConfirmText('');
          setDeleteAccountError('');
          setShowDeleteAccountModal(true);
        }}
      />

      {/* Delete Account Confirmation Modal (opened only from the bottom Footer near Terms & Conditions) */}
      {showDeleteAccountModal && user && !isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          onClick={() => !deleteAccountBusy && setShowDeleteAccountModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h2 className="font-display text-xl font-extrabold text-red-700">
                Delete Your Account
              </h2>
              <p className="mt-1.5 text-xs text-[#475569] leading-relaxed">
                This will permanently delete your TopicEdge UTME account (<strong>{user.email}</strong>), group memberships, and saved access records. This action cannot be undone.
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#0B1F3A]">
                Type <span className="font-mono text-red-700">DELETE</span> to confirm
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => {
                  setDeleteConfirmText(e.target.value);
                  setDeleteAccountError('');
                }}
                placeholder="Type DELETE"
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2.5 text-sm text-[#0B1F3A] focus:border-red-500 focus:outline-none"
              />
            </div>
            {deleteAccountError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
                {deleteAccountError}
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleteAccountBusy}
                onClick={() => setShowDeleteAccountModal(false)}
                className="rounded-xl border border-[#CBD5E1] px-4 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#F8FAFC] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteAccountBusy || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                onClick={() => void handleConfirmDeleteAccount()}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-45"
              >
                {deleteAccountBusy ? 'Deleting…' : 'Permanently Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
      {syncNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-40 rounded-xl border border-emerald-400/50 bg-[#0B1F3A] px-4 py-2.5 text-xs font-semibold text-white shadow-xl"
        >
          {syncNotice}
        </div>
      )}
      <OfflineIndicator />
      {page !== 'practice' &&
        page !== 'cbt' &&
        page !== 'possible' &&
        page !== 'ai-practice' &&
        page !== 'full-mock' && <WhatsAppButton variant="floating" />}
    </div>
  );
}
