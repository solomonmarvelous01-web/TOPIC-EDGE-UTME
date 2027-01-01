import { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Gift,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  LockOpen,
  Maximize2,
  Megaphone,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Radio,
  RotateCw,
  Search,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Users,
  Wand2,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AuditLogEntry,
  BulkValidationResult,
  DifficultyLevel,
  Entitlement,
  OptionKey,
  PaymentRecord,
  PlatformSettings,
  Question,
  QuestionStatus,
  ReferralRecord,
  SourceType,
  StudyGroup,
  SubjectId,
  SubjectMeta,
  Topic,
  UserProfile,
} from '../types';
import {
  isSupabaseConfigured,
  supabaseFetchActivityLogs,
  supabaseFetchAllAttemptsForAdmin,
  supabaseFetchAllCompetitionScores,
  supabaseFetchAllQuestions,
  supabaseFetchCompetitionThresholds,
  supabaseFetchPaymentProofUrl,
  supabaseGetValidAccessToken,
  supabaseLogActivity,
  supabaseSaveCompetitionThresholds,
  supabaseUploadStorageFile,
  type PendingJoinRequest,
  type SupabaseActivityLog,
  type SupabaseAttemptSummary,
  type SupabaseCompetitionEntry,
} from '../lib/supabase';
import { AdminCompetitionPreviewCard } from './AdminCompetitionPreviewCard';
import { optimizeImageForUpload } from '../utils/imageOptimize';
import {
  BANK_DETAILS,
  BULK_COLUMNS,
  computeSubjectStats,
  formatAccessDetail,
  formatAccessLabel,
  formatNaira,
  getPaymentSubjectIds,
  isEntitlementActive,
  shuffleQuestionOptionsBalanced,
  validateBulkRows,
} from '../utils/topicEdgeLogic';
import { getAuthIdToken } from '../lib/firebase';
import {
  downloadQuestionsPdf,
  downloadTemplatePdf,
  parsePastedQuestions,
} from '../utils/pdfQuestionTools';
import {
  buildQuestionDedupeKey,
  parsePlainQuestionsFast,
} from '../utils/fastQuestionParser';
import { getPublicSourceReference, isPlaceholderExplanation } from '../utils/explanationUtils';
import {
  UploadDateBucket,
  formatUploadDateInfo,
  getDiagramMissingReason,
  isDiagramMissing,
} from '../utils/diagramDetection';
import { compressQuestionImage } from '../utils/imageCompress';
import { MathText } from './MathText';
import { QuestionEditModal } from './QuestionEditModal';
import { AdminNovelsManager } from './AdminNovelsManager';

interface AdminDashboardProps {
  actorEmail: string;
  adminPinToken?: string;
  adminPinSource?: 'env' | 'saved';
  onPinTokenUpdated?: (token: string) => void;
  onLockConsole?: () => void;
  subjects: SubjectMeta[];
  topics: Topic[];
  questions: Question[];
  payments: PaymentRecord[];
  entitlements: Entitlement[];
  students: UserProfile[];
  auditLogs: AuditLogEntry[];
  referrals?: ReferralRecord[];
  studyGroups?: StudyGroup[];
  pendingJoinRequests?: PendingJoinRequest[];
  onAcceptJoinRequest?: (req: PendingJoinRequest) => Promise<void> | void;
  onDeclineJoinRequest?: (req: PendingJoinRequest) => Promise<void> | void;
  settings: PlatformSettings;
  onUpdatePayment: (
    payment: PaymentRecord,
    status: 'approved' | 'rejected',
    reason?: string
  ) => void | Promise<{ ok: boolean; message?: string } | void>;
  onDeletePayment?: (
    payment: PaymentRecord
  ) => Promise<{ ok: boolean; message?: string }>;
  onResetAllPayments?: (
    includeEntitlements: boolean
  ) => Promise<{ ok: boolean; message?: string }>;
  onMarkReferralPaid?: (
    ref: ReferralRecord
  ) => Promise<{ ok: boolean; message?: string }>;
  onReviewStudyGroup?: (
    groupId: string,
    status: 'approved' | 'rejected',
    rejectionReason?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteStudyGroup?: (
    groupId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onCreateOfficialGroup?: () => Promise<{ ok: boolean; id?: string; error?: string }>;
  onCreateCompetitionGroup?: () => Promise<{ ok: boolean; id?: string; error?: string }>;
  onCreateInteractionGroup?: () => Promise<{ ok: boolean; id?: string; error?: string }>;
  onToggleGroupPostMode?: (
    groupId: string,
    postMode: 'announcements' | 'open'
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenStudyGroup?: (groupId: string) => void;
  onUpsertQuestion: (q: Question) => void;
  onDeleteQuestion: (id: string) => void;
  onDeleteQuestionsBatch?: (ids: string[]) => void;
  onClearNonAiQuestions?: () => Promise<{
    ok: boolean;
    message: string;
    deletedCount: number;
    keptAiCount: number;
  }>;
  onApproveQuestionsBatch?: (
    ids: string[]
  ) => Promise<{ ok: boolean; count: number; message?: string }> | void;
  onUpdateQuestionsBatch?: (updated: Question[]) => void;
  onBulkImport: (questions: Question[]) => void;
  onSyncAllQuestions?: () => Promise<{ ok: boolean; message: string }>;
  onUpsertTopic: (t: Topic) => void;
  onUpdateSubject: (s: SubjectMeta) => void;
  onUpdateSettings: (next: PlatformSettings) => void;
  onGrantManualEntitlement: (studentId: string, subjectId: SubjectId, note?: string) => void;
}

type AdminTab = 'overview' | 'students' | 'payments' | 'referrals' | 'groups' | 'topics' | 'questions' | 'bulk' | 'novels' | 'ai' | 'settings';
type PaymentFilter = 'all' | 'pending' | 'approved' | 'unpaid' | 'closed';

type UploadedFileRecord = {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  fileType: 'pdf' | 'image' | 'text' | 'spreadsheet' | 'other';
  questionCount: number;
  subjectId?: SubjectId;
  status?: 'draft' | 'approved';
  uploadedAt: number;
  note?: string;
  source: 'local' | 'cloud';
};

const UPLOADED_FILES_STORAGE_KEY = 'topicedge_uploaded_files_v1';

const formatFileSize = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
};

const inferFileType = (name: string): UploadedFileRecord['fileType'] => {
  const lower = (name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (/\.(png|jpe?g|webp|gif|bmp)$/.test(lower)) return 'image';
  if (/\.(csv|xlsx?|tsv)$/.test(lower)) return 'spreadsheet';
  if (lower.endsWith('.txt')) return 'text';
  return 'other';
};

const parseSizeFromNote = (note: string): number => {
  const m = note.match(/Size:\s*([\d.]+)\s*(B|KB|MB|GB)/i);
  if (!m) return 0;
  const val = Number(m[1]);
  if (!Number.isFinite(val) || val <= 0) return 0;
  const unit = m[2].toUpperCase();
  if (unit === 'B') return Math.round(val);
  if (unit === 'KB') return Math.round(val * 1024);
  if (unit === 'MB') return Math.round(val * 1024 * 1024);
  if (unit === 'GB') return Math.round(val * 1024 * 1024 * 1024);
  return 0;
};

const parseQuestionCountFromNote = (note: string): number => {
  const m = note.match(/(?:saved|imported)\s+(\d+)\s+/i);
  return m ? Number(m[1]) || 0 : 0;
};

export function AdminDashboard({
  actorEmail,
  adminPinToken,
  adminPinSource = 'saved',
  onPinTokenUpdated,
  onLockConsole,
  subjects,
  topics,
  questions,
  payments,
  entitlements,
  students,
  auditLogs,
  referrals = [],
  studyGroups = [],
  pendingJoinRequests = [],
  onAcceptJoinRequest,
  onDeclineJoinRequest,
  settings,
  onUpdatePayment,
  onDeletePayment,
  onResetAllPayments,
  onMarkReferralPaid,
  onReviewStudyGroup,
  onDeleteStudyGroup,
  onCreateOfficialGroup,
  onCreateCompetitionGroup,
  onCreateInteractionGroup,
  onToggleGroupPostMode,
  onOpenStudyGroup,
  onUpsertQuestion,
  onDeleteQuestion,
  onDeleteQuestionsBatch,
  onClearNonAiQuestions,
  onApproveQuestionsBatch,
  onUpdateQuestionsBatch,
  onBulkImport,
  onSyncAllQuestions,
  onUpsertTopic,
  onUpdateSubject,
  onUpdateSettings,
  onGrantManualEntitlement,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [groupFilter, setGroupFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [groupBusyId, setGroupBusyId] = useState<string | null>(null);
  const [rejectGroupId, setRejectGroupId] = useState<string | null>(null);
  const [rejectGroupReason, setRejectGroupReason] = useState('');
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<string | null>(null);
  const [proofModal, setProofModal] = useState<PaymentRecord | null>(null);
  const [fullReceiptView, setFullReceiptView] = useState<PaymentRecord | null>(null);
  const [receiptZoom, setReceiptZoom] = useState(1);
  const [receiptRotate, setReceiptRotate] = useState(0);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectTarget, setRejectTarget] = useState<PaymentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PaymentRecord | null>(null);
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetIncludeUnlocks, setResetIncludeUnlocks] = useState(true);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [payFilter, setPayFilter] = useState<PaymentFilter>('all');
  const [paySearch, setPaySearch] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [curPin, setCurPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [approvingPaymentId, setApprovingPaymentId] = useState<string | null>(null);

  useEffect(() => {
    if (!fullReceiptView && !proofModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (fullReceiptView) {
        setFullReceiptView(null);
      } else if (proofModal) {
        setProofModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullReceiptView, proofModal]);

  const buildReceiptBaseName = (p: PaymentRecord) => {
    const cleanName = (p.studentName || 'student')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    const cleanRef = (p.narration || p.id || '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    return `TopicEdge_Receipt_${cleanName}_${cleanRef}`.replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  };

  const getReceiptExtension = (url: string) => {
    const lower = url.toLowerCase();
    if (lower.includes('.png') || lower.startsWith('data:image/png')) return 'png';
    return 'jpg';
  };

  const getReceiptDownloadHref = (p: PaymentRecord) => {
    const url = p.proofUrl || '';
    if (!url) return '';
    if (url.startsWith('/api/payments/proof/')) {
      const sep = url.includes('?') ? '&' : '?';
      return `${url}${sep}download=1&name=${encodeURIComponent(buildReceiptBaseName(p))}`;
    }
    return url;
  };

  const [loadingProofId, setLoadingProofId] = useState<string | null>(null);

  const ensurePaymentProof = async (p: PaymentRecord): Promise<PaymentRecord> => {
    if (p.proofUrl || !isSupabaseConfigured) return p;
    setLoadingProofId(p.id);
    try {
      const url = await supabaseFetchPaymentProofUrl(p.id);
      return url ? { ...p, proofUrl: url } : p;
    } finally {
      setLoadingProofId((prev) => (prev === p.id ? null : prev));
    }
  };

  const handleSaveReceipt = async (p: PaymentRecord) => {
    const hydrated = await ensurePaymentProof(p);
    const url = hydrated.proofUrl || '';
    if (!url) return;
    const ext = getReceiptExtension(url);
    const filename = `${buildReceiptBaseName(hydrated)}.${ext}`;
    const downloadHref = getReceiptDownloadHref(hydrated);

    if (url.startsWith('/api/payments/proof/')) {
      const link = document.createElement('a');
      link.href = downloadHref;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }

    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
    } catch {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  };

  const openFullReceipt = (p: PaymentRecord) => {
    setReceiptZoom(1);
    setReceiptRotate(0);
    setFullReceiptView(p);
    if (!p.proofUrl && isSupabaseConfigured) {
      void ensurePaymentProof(p).then((hydrated) => {
        if (hydrated.proofUrl) {
          setFullReceiptView((cur) => (cur && cur.id === p.id ? hydrated : cur));
        }
      });
    }
  };

  const openProofDetails = (p: PaymentRecord) => {
    setProofModal(p);
    if (!p.proofUrl && isSupabaseConfigured) {
      void ensurePaymentProof(p).then((hydrated) => {
        if (hydrated.proofUrl) {
          setProofModal((cur) => (cur && cur.id === p.id ? hydrated : cur));
        }
      });
    }
  };
  const [actionBanner, setActionBanner] = useState('');
  const [manualStudentId, setManualStudentId] = useState('');
  const [manualSubjectId, setManualSubjectId] = useState<SubjectId>('biology');
  const [manualNote, setManualNote] = useState('');

  // Question filter & form
  const [qFilterSubj, setQFilterSubj] = useState<SubjectId | 'all'>('all');
  const [qFilterTopic, setQFilterTopic] = useState<string>('all');
  const [qFilterSource, setQFilterSource] = useState<SourceType | 'all'>('all');
  const [qFilterStatus, setQFilterStatus] = useState<QuestionStatus | 'all'>('all');
  const [qFilterDate, setQFilterDate] = useState<UploadDateBucket | 'all'>('all');
  const [qFilterDiagram, setQFilterDiagram] = useState<'all' | 'missing' | 'added'>('all');
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);
  const [confirmDeleteBatch, setConfirmDeleteBatch] = useState<'selected' | 'shown' | null>(null);
  const [diagramModalQ, setDiagramModalQ] = useState<Question | null>(null);
  const [confirmDeleteDiagramId, setConfirmDeleteDiagramId] = useState<string | null>(null);
  const [scanningDiagramsBusy, setScanningDiagramsBusy] = useState(false);
  const [scanningDiagramsProgress, setScanningDiagramsProgress] = useState('');
  const [scanningDiagramsElapsedSec, setScanningDiagramsElapsedSec] = useState(0);
  const [qShowAll, setQShowAll] = useState(false);
  const [qPage, setQPage] = useState(0);
  const Q_PAGE_SIZE = 40;
  const [confirmDeleteDrafts, setConfirmDeleteDrafts] = useState(false);
  const [confirmApproveDrafts, setConfirmApproveDrafts] = useState(false);
  const [approveAllScope, setApproveAllScope] = useState<'filtered' | 'all'>('filtered');
  const [approvingDraftsBusy, setApprovingDraftsBusy] = useState(false);
  const [confirmClearNonAi, setConfirmClearNonAi] = useState(false);
  const [clearingNonAiBusy, setClearingNonAiBusy] = useState(false);
  const [generatingExpBusy, setGeneratingExpBusy] = useState(false);
  const [generatingExpProgress, setGeneratingExpProgress] = useState('');
  const [singleExpBusyId, setSingleExpBusyId] = useState<string | null>(null);
  const questionsRef = useRef<Question[]>(questions);
  questionsRef.current = questions;
  const deletedQIdsRef = useRef<Set<string>>(new Set());
  const [qActionMsg, setQActionMsg] = useState('');
  const [qFormOpen, setQFormOpen] = useState(false);
  const [exportPanelOpen, setExportPanelOpen] = useState(false);
  const [editingQ, setEditingQ] = useState<Question | null>(null);
  const [qForm, setQForm] = useState({
    subjectId: 'biology' as SubjectId,
    topicId: 'bio-cell',
    subtopic: '',
    text: '',
    optA: '',
    optB: '',
    optC: '',
    optD: '',
    correctAnswer: 'A' as OptionKey,
    explanation: '',
    examYear: '',
    sourceType: 'past_verified' as SourceType,
    sourceReference: '',
    difficulty: 'medium' as DifficultyLevel,
    status: 'approved' as QuestionStatus,
    isFree: false,
    imageUrl: '',
  });

  // Bulk upload state
  const [bulkMode, setBulkMode] = useState<'topic' | 'ai-sort' | 'mixed'>('topic');
  const [bulkSubj, setBulkSubj] = useState<SubjectId>('biology');
  const [bulkTopicIds, setBulkTopicIds] = useState<string[]>(['bio-cell']);
  const [bulkSourceType, setBulkSourceType] = useState<SourceType>('past_verified');
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkResult, setBulkResult] = useState<BulkValidationResult | null>(null);
  const [bulkImportAsDraft, setBulkImportAsDraft] = useState(true);
  const [bulkAiVerifyAnswers, setBulkAiVerifyAnswers] = useState(true);
  const [bulkShuffleOptions, setBulkShuffleOptions] = useState(true);
  const [bulkMsg, setBulkMsg] = useState('');
  const [bulkError, setBulkError] = useState('');
  const [bulkInputTab, setBulkInputTab] = useState<'pdf' | 'paste' | 'sheet'>('pdf');
  const [bulkPasteText, setBulkPasteText] = useState('');
  const [bulkPdfBusy, setBulkPdfBusy] = useState(false);
  const [bulkPdfElapsedSec, setBulkPdfElapsedSec] = useState(0);
  const [bulkPdfProgress, setBulkPdfProgress] = useState('');
  const [selectedPdfFile, setSelectedPdfFile] = useState<File | null>(null);
  const [pdfDragActive, setPdfDragActive] = useState(false);
  const [pdfStorageNotice, setPdfStorageNotice] = useState('');
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [aiSortingBusy, setAiSortingBusy] = useState(false);
  const [aiSortProgress, setAiSortProgress] = useState('');
  const [aiVerifyingAnswersBusy, setAiVerifyingAnswersBusy] = useState(false);
  const [aiVerifyProgress, setAiVerifyProgress] = useState('');
  const verifiedBulkQIdsRef = useRef<Set<string>>(new Set());
  const [showBulkValidPreview, setShowBulkValidPreview] = useState(false);
  const [payingReferralId, setPayingReferralId] = useState<string | null>(null);
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const pendingAdminRetryRef = useRef<((token: string) => Promise<void> | void) | null>(null);

  // Live Admin System Monitoring & Student Management state
  const [activityLogs, setActivityLogs] = useState<SupabaseActivityLog[]>([]);
  const [allAttempts, setAllAttempts] = useState<SupabaseAttemptSummary[]>([]);
  const [allCompScores, setAllCompScores] = useState<Array<SupabaseCompetitionEntry & { roundId: string }>>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentProfile, setSelectedStudentProfile] = useState<UserProfile | null>(null);

  // Uploaded files history (name + exact byte size), persisted locally and merged with Supabase activity logs
  const bulkFileMetaRef = useRef<{ name: string; size: number } | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileRecord[]>(() => {
    try {
      const raw = window.localStorage.getItem(UPLOADED_FILES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as UploadedFileRecord[]).slice(0, 150) : [];
    } catch {
      return [];
    }
  });

  const recordUploadedFile = (entry: Omit<UploadedFileRecord, 'id' | 'source'>) => {
    const rec: UploadedFileRecord = {
      ...entry,
      id: `uf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      source: 'local',
    };
    setUploadedFiles((prev) => {
      const next = [rec, ...prev].slice(0, 150);
      try {
        window.localStorage.setItem(UPLOADED_FILES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const removeUploadedFile = (id: string) => {
    setUploadedFiles((prev) => {
      const next = prev.filter((item) => item.id !== id);
      try {
        window.localStorage.setItem(UPLOADED_FILES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const allUploadedFiles = useMemo<UploadedFileRecord[]>(() => {
    const localKeys = new Set(
      uploadedFiles.map(
        (f) => `${f.fileName.toLowerCase()}::${Math.floor(f.uploadedAt / 120_000)}`
      )
    );
    const cloudEntries: UploadedFileRecord[] = activityLogs
      .filter(
        (l) =>
          l.action === 'pdf_questions_extracted' ||
          l.action === 'bulk_file_uploaded'
      )
      .filter((l) => {
        const name = (l.targetId || '').trim();
        if (!name) return false;
        const key = `${name.toLowerCase()}::${Math.floor(l.createdAt / 120_000)}`;
        return !localKeys.has(key);
      })
      .map((l) => {
        const fileName = (l.targetId || 'Uploaded file').trim();
        return {
          id: `cloud-${l.id}`,
          fileName,
          fileSizeBytes: parseSizeFromNote(l.note || ''),
          fileType: inferFileType(fileName),
          questionCount: parseQuestionCountFromNote(l.note || ''),
          uploadedAt: l.createdAt,
          note: l.note,
          source: 'cloud' as const,
        };
      });
    return [...uploadedFiles, ...cloudEntries].sort((a, b) => b.uploadedAt - a.uploadedAt);
  }, [uploadedFiles, activityLogs]);

  const totalUploadedBytes = useMemo(
    () => allUploadedFiles.reduce((sum, f) => sum + (f.fileSizeBytes || 0), 0),
    [allUploadedFiles]
  );

  // Export Questions Backup state
  const [exportScope, setExportScope] = useState<'all' | 'subject' | 'topic'>('all');
  const [exportSubject, setExportSubject] = useState<SubjectId>('biology');
  const [exportTopicId, setExportTopicId] = useState<string>('');
  const [exportFormat, setExportFormat] = useState<'json' | 'csv'>('csv');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportNotice, setExportNotice] = useState('');

  // Competition Pie Chart Thresholds state
  const [compPassedMin, setCompPassedMin] = useState(60);
  const [compAvgMin, setCompAvgMin] = useState(40);
  const [compThresholdMsg, setCompThresholdMsg] = useState('');
  const [compThresholdBusy, setCompThresholdBusy] = useState(false);

  // Load real-time monitoring logs, CBT attempts, competition scores, and thresholds
  // Only poll when actively viewing Overview (60s cadence instead of 10s) to save Supabase egress.
  useEffect(() => {
    if (!isSupabaseConfigured || tab !== 'overview') return;
    let cancelled = false;
    const loadMonitoring = () => {
      if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
      void Promise.all([
        supabaseFetchActivityLogs(50),
        supabaseFetchAllAttemptsForAdmin(300),
        supabaseFetchAllCompetitionScores(300),
        supabaseFetchCompetitionThresholds(),
      ]).then(([logs, atts, comp, thresh]) => {
        if (cancelled) return;
        setActivityLogs(logs);
        setAllAttempts(atts);
        setAllCompScores(comp);
        setCompPassedMin(thresh.passedMinPct);
        setCompAvgMin(thresh.averageMinPct);
      });
    };
    loadMonitoring();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadMonitoring();
    }, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [tab]);

  // Prevent browser from accidentally opening a dropped PDF outside our dropzone when on Bulk Upload tab
  useEffect(() => {
    if (tab !== 'bulk') return;
    const preventOpen = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener('dragover', preventOpen);
    window.addEventListener('drop', preventOpen);
    return () => {
      window.removeEventListener('dragover', preventOpen);
      window.removeEventListener('drop', preventOpen);
    };
  }, [tab]);

  // AI generator state
  const [aiSubj, setAiSubj] = useState<SubjectId>('biology');
  const [aiTopic, setAiTopic] = useState('Life & Cellular Organization');
  const [aiSubtopic, setAiSubtopic] = useState('');
  const [aiDiff, setAiDiff] = useState<DifficultyLevel>('medium');
  const [aiCount, setAiCount] = useState(5);
  const [aiMarkFree, setAiMarkFree] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState('');

  // Topic form
  const [topicName, setTopicName] = useState('');
  const [topicSubj, setTopicSubj] = useState<SubjectId>('biology');
  const [topicDesc, setTopicDesc] = useState('');
  const [topicSubtopics, setTopicSubtopics] = useState('');

  const revenue = useMemo(
    () => payments.filter((p) => p.status === 'approved').reduce((acc, p) => acc + p.amount, 0),
    [payments]
  );
  const pendingPayments = payments.filter((p) =>
    ['proof_submitted', 'under_review'].includes(p.status)
  );
  const approvedPayments = payments.filter((p) => p.status === 'approved');
  const unpaidPayments = payments.filter((p) => p.status === 'awaiting_payment');
  const closedPayments = payments.filter((p) => ['rejected', 'expired'].includes(p.status));
  const nowMs = Date.now();
  const activeUnlockedCount = entitlements.filter((e) => isEntitlementActive(e, nowMs)).length;
  const studentAccounts = useMemo(
    () =>
      students.filter(
        (s) => s.role !== 'admin' && (s.email || '').toLowerCase() !== 'solomonmarvelous01@gmail.com'
      ),
    [students]
  );
  const totalPaidStudents = useMemo(() => {
    const paidKeys = new Set<string>();
    const emailByUid = new Map<string, string>();
    studentAccounts.forEach((s) => {
      if (s.uid && s.email) emailByUid.set(s.uid, s.email.trim().toLowerCase());
    });
    approvedPayments.forEach((p) => {
      const em = (p.studentEmail || '').trim().toLowerCase() || emailByUid.get(p.studentId);
      paidKeys.add(em || p.studentId);
    });
    entitlements.forEach((e) => {
      if (!isEntitlementActive(e, nowMs)) return;
      const em = emailByUid.get(e.studentId);
      paidKeys.add(em || e.studentId);
    });
    return paidKeys.size;
  }, [approvedPayments, entitlements, nowMs, studentAccounts]);
  const totalRegisteredCount = Math.max(studentAccounts.length, totalPaidStudents);
  const leftToPayCount = Math.max(0, totalRegisteredCount - totalPaidStudents);
  const draftQuestions = questions.filter((q) => q.status === 'draft');
  const verifiedTotal = questions.filter((q) => q.sourceType === 'past_verified' && q.status === 'approved').length;
  const aiPossibleTotal = questions.filter((q) => q.sourceType === 'ai_possible' && q.status === 'approved').length;
  const demoTotal = questions.filter((q) => q.sourceType === 'demo_sample' && q.status === 'approved').length;

  const filteredPayments = useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (payFilter === 'pending' && !['proof_submitted', 'under_review'].includes(p.status)) {
        return false;
      }
      if (payFilter === 'approved' && p.status !== 'approved') return false;
      if (payFilter === 'unpaid' && p.status !== 'awaiting_payment') return false;
      if (payFilter === 'closed' && !['rejected', 'expired'].includes(p.status)) return false;
      if (!q) return true;
      return [
        p.studentName,
        p.studentEmail,
        p.studentCode,
        p.studentWhatsapp,
        p.senderAccountName,
        p.narration,
        p.transactionRef,
        p.subjectId,
        ...(p.subjectIds || []),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [payments, payFilter, paySearch]);

  const copyText = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(''), 1800);
  };

  const getSubjectName = (id: SubjectId) =>
    subjects.find((s) => s.id === id)?.name || id;

  const getPaymentSubjectsLabel = (p: PaymentRecord) =>
    getPaymentSubjectIds(p)
      .map((id) => getSubjectName(id))
      .join(', ');

  const getStudentEntitlement = (studentId: string, subjectId: SubjectId) =>
    entitlements.find((e) => e.studentId === studentId && e.subjectId === subjectId);

  const buildStudentWhatsAppUrl = (p: PaymentRecord) => {
    const digits = (p.studentWhatsapp || '').replace(/[^\d]/g, '');
    if (!digits) return null;
    const intl = digits.startsWith('0') ? `234${digits.slice(1)}` : digits;
    const msg = `Hello ${p.studentName}, regarding your TopicEdge UTME payment for ${getPaymentSubjectsLabel(
      p
    )} (Ref: ${p.narration}).`;
    return `https://wa.me/${intl}?text=${encodeURIComponent(msg)}`;
  };

  const triggerApprovePayment = async (p: PaymentRecord) => {
    setApprovingPaymentId(p.id);
    const pIds = getPaymentSubjectIds(p);
    const subjLabel = getPaymentSubjectsLabel(p);
    const days = subjects.find((s) => s.id === p.subjectId)?.accessDays || 365;
    try {
      const res = await onUpdatePayment(p, 'approved');
      if (res && res.ok === false) {
        setActionBanner(
          res.message ||
            `Could not confirm online unlock for ${p.studentName}. Please check your internet connection and click Re-sync / Renew.`
        );
      } else {
        setActionBanner(
          pIds.length > 1
            ? `Unlocked live! All ${pIds.length} subjects (${subjLabel}) are now open for ${p.studentName} for ${formatAccessDetail(days)}.`
            : `Unlocked live! ${p.studentName}'s ${subjLabel} access is now open for ${formatAccessDetail(days)}.`
        );
      }
    } catch {
      setActionBanner(
        `Connection interrupted while unlocking ${p.studentName}. Please tap Re-sync / Renew once your network returns.`
      );
    } finally {
      setApprovingPaymentId(null);
    }
  };

  const handleManualUnlockSubmit = () => {
    if (!manualStudentId) return;
    const st = students.find((s) => s.uid === manualStudentId);
    const subj = subjects.find((s) => s.id === manualSubjectId);
    if (!st || !subj) return;
    onGrantManualEntitlement(
      st.uid,
      subj.id,
      manualNote.trim() || `Verified manually via Payments tab (${subj.name})`
    );
    setActionBanner(
      `Unlocked! ${st.fullName} now has full ${subj.name} access for ${formatAccessDetail(subj.accessDays)}.`
    );
    setManualNote('');
  };

  const nowForDates = Date.now();
  const baseScopedQuestions = questions.filter((q) => {
    if (qFilterSubj !== 'all' && q.subjectId !== qFilterSubj) return false;
    if (qFilterTopic !== 'all' && q.topicId !== qFilterTopic) return false;
    if (qFilterSource !== 'all' && q.sourceType !== qFilterSource) return false;
    if (qFilterStatus !== 'all' && q.status !== qFilterStatus) return false;
    if (qFilterDate !== 'all') {
      const info = formatUploadDateInfo(q.createdAt, nowForDates);
      if (info.bucket !== qFilterDate) return false;
    }
    return true;
  });

  const missingDiagramInScopeCount = baseScopedQuestions.filter((q) => isDiagramMissing(q)).length;
  const diagramAddedInScopeCount = baseScopedQuestions.filter((q) => Boolean(q.imageUrl?.trim())).length;

  const filteredQuestions = baseScopedQuestions
    .filter((q) => {
      if (qFilterDiagram === 'missing') return isDiagramMissing(q);
      if (qFilterDiagram === 'added') return Boolean(q.imageUrl?.trim());
      return true;
    })
    .sort((a, b) => {
      if (qFilterDiagram === 'added') {
        return (b.diagramAddedAt || b.createdAt || 0) - (a.diagramAddedAt || a.createdAt || 0);
      }
      return (b.createdAt || 0) - (a.createdAt || 0);
    });

  const topicNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of topics) map.set(t.id, t.name);
    return map;
  }, [topics]);

  const filteredIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const q of filteredQuestions) set.add(q.id);
    return set;
  }, [filteredQuestions]);

  const selectedQIdSet = useMemo(() => new Set(selectedQIds), [selectedQIds]);

  useEffect(() => {
    setQPage(0);
  }, [qFilterSubj, qFilterTopic, qFilterSource, qFilterStatus, qFilterDate, qFilterDiagram]);

  const filteredDraftIds = filteredQuestions
    .filter((q) => q.status !== 'approved')
    .map((q) => q.id);
  const allUnapprovedIds = questions
    .filter((q) => q.status !== 'approved')
    .map((q) => q.id);
  const filteredMissingExpQs = filteredQuestions.filter((q) =>
    isPlaceholderExplanation(q.explanation)
  );
  const selectedVisibleIds = selectedQIds.filter((id) => filteredIdSet.has(id));

  const qTotalPages = Math.max(1, Math.ceil(filteredQuestions.length / Q_PAGE_SIZE));
  const safeQPage = Math.min(qPage, qTotalPages - 1);
  const visibleQuestionsStart = qShowAll ? 0 : safeQPage * Q_PAGE_SIZE;
  const visibleQuestions = qShowAll
    ? filteredQuestions
    : filteredQuestions.slice(visibleQuestionsStart, visibleQuestionsStart + Q_PAGE_SIZE);

  const toggleSelectQ = (id: string) => {
    setSelectedQIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    setConfirmDeleteBatch(null);
  };

  const getAdminAuthHeaders = async (
    tokenOverride?: string
  ): Promise<Record<string, string>> => {
    const fbToken = await getAuthIdToken();
    const sbToken = isSupabaseConfigured ? await supabaseGetValidAccessToken() : null;
    const effectiveSessionToken = tokenOverride || adminPinToken || '';
    const primaryToken = fbToken || sbToken;
    return {
      'Content-Type': 'application/json',
      ...(primaryToken ? { Authorization: `Bearer ${primaryToken}` } : {}),
      ...(sbToken ? { 'x-supabase-token': sbToken } : {}),
      ...(effectiveSessionToken
        ? {
            'x-admin-pin-token': effectiveSessionToken,
            'x-admin-session-token': effectiveSessionToken,
          }
        : {}),
    };
  };

  const promptAdminUnlock = (
    retryFn: (token: string) => Promise<void> | void,
    initialMsg?: string
  ) => {
    pendingAdminRetryRef.current = retryFn;
    setUnlockPassword('');
    setUnlockError(initialMsg || '');
    setUnlockModalOpen(true);
  };

  const handleConfirmAdminUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const pwd = unlockPassword;
    if (!pwd) {
      setUnlockError('Enter your administrator password to continue.');
      return;
    }
    setUnlockBusy(true);
    setUnlockError('');
    try {
      const resp = await fetch('/api/admin/issue-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: (actorEmail || 'solomonmarvelous01@gmail.com').trim().toLowerCase(),
          password: pwd,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!resp.ok || !data.token) {
        setUnlockError(
          data.error || 'Could not confirm your administrator password. Please check and try again.'
        );
        return;
      }
      const nextToken = data.token;
      try {
        sessionStorage.setItem('topicedge_admin_session_token_v1', nextToken);
      } catch {
        // ignore storage errors
      }
      onPinTokenUpdated?.(nextToken);
      setUnlockModalOpen(false);
      setUnlockPassword('');
      const retry = pendingAdminRetryRef.current;
      pendingAdminRetryRef.current = null;
      if (retry) {
        void retry(nextToken);
      }
    } catch {
      setUnlockError('Could not reach the server. Check your internet connection and try again.');
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleScanMissingDiagrams = async (tokenOverride?: string) => {
    const targets = baseScopedQuestions.filter((q) => !q.imageUrl?.trim());
    if (targets.length === 0) {
      setQActionMsg('All questions in this filter already have an image attached.');
      return;
    }
    const scanStartedAt = Date.now();
    setScanningDiagramsBusy(true);
    setScanningDiagramsElapsedSec(0);
    setScanningDiagramsProgress(`0 / ${targets.length}`);
    setQActionMsg('');
    const timerId = window.setInterval(() => {
      setScanningDiagramsElapsedSec(Math.floor((Date.now() - scanStartedAt) / 1000));
    }, 500);
    let flaggedCount = 0;
    let scannedCount = 0;
    let authRequired = false;
    let fatalError = '';

    try {
      const headers = await getAdminAuthHeaders(tokenOverride);
      const CHUNK = 80;
      const MIN_BATCH_INTERVAL_MS = 4300;
      const chunks: Question[][] = [];
      for (let i = 0; i < targets.length; i += CHUNK) {
        chunks.push(targets.slice(i, i + CHUNK));
      }

      let lastRequestAt = 0;
      for (let cIdx = 0; cIdx < chunks.length && !authRequired && !fatalError; cIdx++) {
        const chunk = chunks[cIdx];
        let attempt = 0;
        let done = false;

        while (!done && !authRequired && !fatalError) {
          const waitGap = MIN_BATCH_INTERVAL_MS - (Date.now() - lastRequestAt);
          if (lastRequestAt > 0 && waitGap > 0) {
            setScanningDiagramsProgress(
              `${Math.min(scannedCount, targets.length)} / ${targets.length} (pacing…)`
            );
            await new Promise((r) => window.setTimeout(r, waitGap));
          }
          lastRequestAt = Date.now();
          const controller = new AbortController();
          const abortTimer = window.setTimeout(() => controller.abort(), 30_000);
          try {
            const resp = await fetch('/api/admin/scan-missing-diagrams', {
              method: 'POST',
              headers,
              signal: controller.signal,
              body: JSON.stringify({
                questions: chunk.map((q) => ({
                  id: q.id,
                  subjectId: q.subjectId,
                  text: q.text,
                  optionsText: `A:${q.options.A}|B:${q.options.B}|C:${q.options.C}|D:${q.options.D}`,
                })),
              }),
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) {
              if (resp.status === 401 || resp.status === 403) {
                authRequired = true;
                break;
              }
              const retrySec = Number(data.retryAfterSec) || 0;
              if (resp.status === 429 && retrySec > 0 && retrySec <= 65 && attempt < 2) {
                attempt += 1;
                setScanningDiagramsProgress(
                  `${Math.min(scannedCount, targets.length)} / ${targets.length} (waiting ${retrySec}s…)`
                );
                await new Promise((r) => window.setTimeout(r, (retrySec + 1) * 1000));
                continue;
              }
              fatalError =
                data.error ||
                'Could not complete AI diagram scan right now. Please try again.';
              break;
            }
            const results = Array.isArray(data.results)
              ? (data.results as Array<{ id: string; diagramRequired: boolean; reason: string }>)
              : [];
            const byId = new Map(results.map((r) => [r.id, r]));
            const updates: Question[] = [];
            chunk.forEach((q) => {
              if (deletedQIdsRef.current.has(q.id)) return;
              const hit = byId.get(q.id);
              if (!hit) return;
              const latest = questionsRef.current.find((item) => item.id === q.id);
              if (!latest) return;
              if (hit.diagramRequired) flaggedCount += 1;
              updates.push({
                ...latest,
                diagramRequired: hit.diagramRequired,
                diagramNote: hit.diagramRequired ? hit.reason : undefined,
              });
            });
            if (updates.length > 0) {
              if (onUpdateQuestionsBatch) {
                onUpdateQuestionsBatch(updates);
              } else {
                updates.forEach((u) => onUpsertQuestion(u));
              }
            }
            scannedCount += chunk.length;
            setScanningDiagramsProgress(`${Math.min(scannedCount, targets.length)} / ${targets.length}`);
            done = true;
          } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') {
              fatalError = 'Scan timed out on a batch. Please try again on a smaller subject filter.';
            } else {
              fatalError = 'Network error while scanning for missing diagrams. Please try again.';
            }
            done = true;
          } finally {
            window.clearTimeout(abortTimer);
          }
        }
      }

      if (authRequired) {
        promptAdminUnlock(
          (tok) => handleScanMissingDiagrams(tok),
          'Confirm your Admin password once to run AI diagram scanning.'
        );
        return;
      }
      if (fatalError && scannedCount === 0) {
        setQActionMsg(fatalError);
        return;
      }

      const elapsedSec = ((Date.now() - scanStartedAt) / 1000).toFixed(1);
      if (flaggedCount > 0) {
        setQFilterDiagram('missing');
        setQActionMsg(
          `AI found ${flaggedCount} question${flaggedCount === 1 ? '' : 's'} needing a missing diagram in ${elapsedSec}s${
            fatalError ? ' (some batches skipped)' : ''
          }. Click any green badge to upload the diagram.`
        );
      } else {
        setQActionMsg(
          `AI scan complete in ${elapsedSec}s — no missing diagrams detected in ${scannedCount} question${
            scannedCount === 1 ? '' : 's'
          }!`
        );
      }
    } catch {
      setQActionMsg('Network error while scanning for missing diagrams. Please try again.');
    } finally {
      window.clearInterval(timerId);
      setScanningDiagramsBusy(false);
      setScanningDiagramsProgress('');
      setScanningDiagramsElapsedSec(0);
    }
  };

  const handleGenerateExplanationsForList = async (
    targets: Question[],
    singleId?: string,
    tokenOverride?: string,
    options?: { background?: boolean; onSingleResult?: (explanation: string) => void }
  ) => {
    if (targets.length === 0) return;
    if (singleId) {
      setSingleExpBusyId(singleId);
    } else {
      setGeneratingExpBusy(true);
      setGeneratingExpProgress(`0 / ${targets.length}`);
    }
    if (!options?.background) {
      setQActionMsg('');
    }

    try {
      const headers = await getAdminAuthHeaders(tokenOverride);
      const batchSize = 15;
      let totalUpdated = 0;

      for (let i = 0; i < targets.length; i += batchSize) {
        const chunk = targets.slice(i, i + batchSize);
        const resp = await fetch('/api/admin/generate-explanations', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            questions: chunk.map((q) => ({
              id: q.id,
              subjectId: q.subjectId,
              text: q.text,
              options: q.options,
              correctAnswer: q.correctAnswer,
            })),
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          if (resp.status === 401 || resp.status === 403) {
            if (options?.background) {
              setQActionMsg(
                `Questions saved! Click "Add Summary Explanations" to fill ${targets.length - totalUpdated} summary explanation(s).`
              );
              return;
            }
            promptAdminUnlock(
              (tok) => handleGenerateExplanationsForList(targets, singleId, tok, options),
              'Confirm your Admin password once to generate summary explanations.'
            );
            return;
          }
          setQActionMsg(
            data.error ||
              `Stopped after ${totalUpdated} summary explanation(s). Please try again.`
          );
          return;
        }
        const pairs = Array.isArray(data.explanations)
          ? (data.explanations as Array<{ id: string; explanation: string }>)
          : [];
        const expMap = new Map(pairs.map((p) => [p.id, p.explanation]));
        const updatedChunk: Question[] = [];
        for (const q of chunk) {
          if (deletedQIdsRef.current.has(q.id)) continue;
          const exp = expMap.get(q.id);
          if (exp) {
            // Merge onto the latest existing state so concurrent Approve/Edit/Delete actions are never reverted or resurrected.
            const latest = questionsRef.current.find((item) => item.id === q.id);
            if (!latest) continue;
            updatedChunk.push({ ...latest, explanation: exp });
            if (singleId && q.id === singleId) {
              options?.onSingleResult?.(exp);
            }
          }
        }
        if (updatedChunk.length > 0) {
          if (onUpdateQuestionsBatch) {
            onUpdateQuestionsBatch(updatedChunk);
          } else {
            updatedChunk.forEach((u) => onUpsertQuestion(u));
          }
          totalUpdated += updatedChunk.length;
        }
        if (!singleId) {
          setGeneratingExpProgress(`${Math.min(i + chunk.length, targets.length)} / ${targets.length}`);
        }
      }

      setQActionMsg(
        `Added summary explanation${totalUpdated === 1 ? '' : 's'} (with working where needed) to ${totalUpdated} question${totalUpdated === 1 ? '' : 's'}.`
      );
    } catch {
      setQActionMsg('Network error while generating summary explanations. Please try again.');
    } finally {
      if (singleId) {
        setSingleExpBusyId(null);
      } else {
        setGeneratingExpBusy(false);
        setGeneratingExpProgress('');
      }
    }
  };

  const bulkSubjectTopics = useMemo(
    () => topics.filter((t) => t.subjectId === bulkSubj).sort((a, b) => a.order - b.order),
    [topics, bulkSubj]
  );
  const selectedBulkTopics = useMemo(
    () => bulkSubjectTopics.filter((t) => bulkTopicIds.includes(t.id)),
    [bulkSubjectTopics, bulkTopicIds]
  );
  const toggleBulkTopic = (topicId: string) => {
    setBulkTopicIds((prev) =>
      prev.includes(topicId) ? prev.filter((id) => id !== topicId) : [...prev, topicId]
    );
    setBulkResult(null);
    setBulkMsg('');
    setBulkError('');
  };

  const bulkDestinationBreakdown = useMemo(() => {
    if (!bulkResult) return [];
    const counts = new Map<string, { subjectId: SubjectId; topicName: string; sourceType: SourceType; count: number }>();
    bulkResult.validQuestions.forEach((q) => {
      const matchedTopic = topics.find((t) => t.id === q.topicId);
      const topicName = matchedTopic?.name || q.topicId;
      const key = `${q.subjectId}::${topicName}::${q.sourceType}`;
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, {
          subjectId: q.subjectId,
          topicName,
          sourceType: q.sourceType,
          count: 1,
        });
      }
    });
    return Array.from(counts.values());
  }, [bulkResult, topics]);

  const downloadTemplate = (format: 'csv' | 'xlsx') => {
    const subjObj = subjects.find((s) => s.id === bulkSubj);
    const useSelected = bulkMode === 'topic' && selectedBulkTopics.length > 0;
    const targetSubjName = useSelected ? subjObj?.name || 'Biology' : 'Biology';
    const targetSource = bulkMode === 'topic' ? bulkSourceType : 'past_verified';

    const templateTopics = useSelected
      ? selectedBulkTopics
      : [
          {
            id: 'bio-cell',
            name: 'Life & Cellular Organization',
            subtopics: ['Cell Structure & Organelles'],
          },
        ];

    const sampleRows = templateTopics.map((tp, idx) => ({
      question_id: `${targetSubjName.slice(0, 3).toLowerCase()}-${String(idx + 1).padStart(3, '0')}`,
      subject: targetSubjName,
      topic: tp.name,
      subtopic: tp.subtopics[0] || tp.name,
      question_text: `Sample row for "${tp.name}" — replace with your question.`,
      option_A: 'Option A text',
      option_B: 'Option B text',
      option_C: 'Option C text',
      option_D: 'Option D text',
      correct_answer: 'B',
      explanation: 'Detailed explanation goes here.',
      examination_year: targetSource === 'past_verified' ? '2019' : '',
      source_type: targetSource,
      source_reference:
        targetSource === 'past_verified' ? 'Enter exact source reference' : 'Original practice item',
      difficulty: 'medium',
      image_url: '',
      status: 'draft',
    }));

    const ws = XLSX.utils.json_to_sheet(sampleRows, { header: [...BULK_COLUMNS] });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Questions');
    const slug = useSelected
      ? selectedBulkTopics.length === 1
        ? `${bulkSubj}_${selectedBulkTopics[0].name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
        : `${bulkSubj}_${selectedBulkTopics.length}-topics`
      : 'mixed_all-subjects';
    if (format === 'csv') {
      XLSX.writeFile(wb, `topicedge_${slug}_template.csv`, { bookType: 'csv' });
    } else {
      XLSX.writeFile(wb, `topicedge_${slug}_template.xlsx`);
    }
  };

  const downloadErrorReport = () => {
    if (!bulkResult || bulkResult.failedRows.length === 0) return;
    const ws = XLSX.utils.json_to_sheet(bulkResult.failedRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Errors');
    XLSX.writeFile(wb, 'topicedge_bulk_errors.csv', { bookType: 'csv' });
  };

  const runAiAutoSortTopics = async (
    targetQuestions: Question[],
    subjectId: SubjectId
  ): Promise<Question[]> => {
    const subjTopics = topics
      .filter((t) => t.subjectId === subjectId)
      .sort((a, b) => a.order - b.order);
    if (subjTopics.length === 0 || targetQuestions.length === 0) return targetQuestions;

    setAiSortingBusy(true);
    setBulkError('');
    const CHUNK = 25;
    const assignedMap = new Map<number, string>();
    let sortedCount = 0;

    try {
      const headers = await getAdminAuthHeaders();
      for (let start = 0; start < targetQuestions.length; start += CHUNK) {
        const end = Math.min(start + CHUNK, targetQuestions.length);
        setAiSortProgress(
          `AI is sorting questions ${start + 1}–${end} of ${targetQuestions.length} into ${getSubjectName(subjectId)} topics…`
        );
        const batch = targetQuestions.slice(start, end).map((q, offset) => ({
          index: start + offset,
          text: q.text,
          optionsText: `A: ${q.options.A} | B: ${q.options.B} | C: ${q.options.C} | D: ${q.options.D}`,
        }));

        const resp = await fetch('/api/admin/sort-question-topics', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            subjectId,
            topics: subjTopics.map((t) => ({
              id: t.id,
              name: t.name,
              subtopics: t.subtopics || [],
            })),
            questions: batch,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.error || 'Could not auto-sort topics right now.');
        }
        const assignments = Array.isArray(data.assignments) ? data.assignments : [];
        assignments.forEach((a: { index?: number; topicId?: string }) => {
          if (typeof a.index === 'number' && a.topicId) {
            assignedMap.set(a.index, a.topicId);
            sortedCount += 1;
          }
        });
      }

      const sortedQuestions = targetQuestions.map((q, idx) => {
        const newTopicId = assignedMap.get(idx);
        return newTopicId ? { ...q, topicId: newTopicId } : q;
      });
      setBulkResult((prev) => {
        if (!prev) return prev;
        const nextValid = prev.validQuestions.map((q, idx) => {
          const newTopicId = assignedMap.get(idx);
          return newTopicId ? { ...q, topicId: newTopicId } : q;
        });
        return { ...prev, validQuestions: nextValid };
      });
      setShowBulkValidPreview(true);
      setBulkMsg(
        `AI sorted ${sortedCount} of ${targetQuestions.length} question(s) into matching ${getSubjectName(subjectId)} topics. Review or adjust any topic below before confirming upload.`
      );
      return sortedQuestions;
    } catch (err) {
      setBulkError(
        err instanceof Error
          ? err.message
          : 'AI topic sorting failed. You can still pick topics manually below.'
      );
      return targetQuestions;
    } finally {
      setAiSortingBusy(false);
      setAiSortProgress('');
    }
  };

  const runAiVerifyBulkAnswers = async (
    targetQuestions: Question[],
    subjectFallback: SubjectId,
    tokenOverride?: string,
    opts?: {
      updatePreview?: boolean;
      force?: boolean;
      onAuthRetry?: (token: string) => Promise<void> | void;
    }
  ): Promise<{
    questions: Question[];
    verifiedCount: number;
    correctedCount: number;
    authRequired?: boolean;
    error?: string;
  }> => {
    if (targetQuestions.length === 0) {
      return { questions: targetQuestions, verifiedCount: 0, correctedCount: 0 };
    }
    const force = Boolean(opts?.force);
    const pendingIndices: number[] = [];
    targetQuestions.forEach((q, idx) => {
      if (force || !verifiedBulkQIdsRef.current.has(q.id)) {
        pendingIndices.push(idx);
      }
    });
    if (pendingIndices.length === 0) {
      return { questions: targetQuestions, verifiedCount: 0, correctedCount: 0 };
    }

    setAiVerifyingAnswersBusy(true);
    setBulkError('');
    const CHUNK = 25;
    const MIN_BATCH_INTERVAL_MS = 4300;
    const verdictMap = new Map<
      number,
      { correctAnswer: OptionKey; explanation: string }
    >();
    let verifiedCount = 0;

    try {
      const headers = await getAdminAuthHeaders(tokenOverride);
      let lastRequestAt = 0;
      for (let start = 0; start < pendingIndices.length; start += CHUNK) {
        const sliceIndices = pendingIndices.slice(start, start + CHUNK);
        const end = start + sliceIndices.length;
        const payloadItems = sliceIndices.map((qIdx) => {
          const q = targetQuestions[qIdx];
          return {
            index: qIdx,
            text: q.text,
            options: q.options,
          };
        });

        let attempt = 0;
        let data: Record<string, unknown> = {};
        while (true) {
          const waitGap = MIN_BATCH_INTERVAL_MS - (Date.now() - lastRequestAt);
          if (lastRequestAt > 0 && waitGap > 0) {
            setAiVerifyProgress(
              `AI checking answers: ${start} / ${pendingIndices.length} (pacing…)`
            );
            await new Promise((r) => window.setTimeout(r, waitGap));
          }
          setAiVerifyProgress(
            `AI checking answers: ${end} / ${pendingIndices.length}…`
          );
          lastRequestAt = Date.now();
          const resp = await fetch('/api/ai/verify-bulk-answers', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              subjectId: targetQuestions[sliceIndices[0]]?.subjectId || subjectFallback,
              items: payloadItems,
            }),
          });
          data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
          if (!resp.ok) {
            if (resp.status === 401 || resp.status === 403) {
              if (opts?.onAuthRetry) {
                promptAdminUnlock(
                  opts.onAuthRetry,
                  'Confirm your Admin password once to verify uploaded answers with AI.'
                );
              }
              return {
                questions: targetQuestions,
                verifiedCount,
                correctedCount: 0,
                authRequired: true,
                error: String(data.error || 'Admin confirmation required.'),
              };
            }
            const retrySec = Number(data.retryAfterSec) || 0;
            if (resp.status === 429 && retrySec > 0 && retrySec <= 65 && attempt < 2) {
              attempt += 1;
              setAiVerifyProgress(
                `Rate limit reached — waiting ${retrySec}s before retrying (${end} / ${pendingIndices.length})…`
              );
              await new Promise((r) => window.setTimeout(r, (retrySec + 1) * 1000));
              continue;
            }
            throw new Error(String(data.error || 'AI answer verification failed.'));
          }
          break;
        }

        const results = Array.isArray(data.results) ? data.results : [];
        results.forEach(
          (r: { index?: number; correctAnswer?: string; explanation?: string }) => {
            const letter = String(r?.correctAnswer || '').toUpperCase() as OptionKey;
            if (
              typeof r?.index === 'number' &&
              (['A', 'B', 'C', 'D'] as OptionKey[]).includes(letter)
            ) {
              verdictMap.set(r.index, {
                correctAnswer: letter,
                explanation: String(r.explanation || '').trim(),
              });
              verifiedCount += 1;
            }
          }
        );
      }

      let correctedCount = 0;
      const verifiedQuestions = targetQuestions.map((q, idx) => {
        const verdict = verdictMap.get(idx);
        if (!verdict) return q;
        verifiedBulkQIdsRef.current.add(q.id);
        const answerChanged = q.correctAnswer !== verdict.correctAnswer;
        if (answerChanged) correctedCount += 1;
        const shouldReplaceExp =
          Boolean(verdict.explanation) &&
          (answerChanged || isPlaceholderExplanation(q.explanation));
        return {
          ...q,
          correctAnswer: verdict.correctAnswer,
          explanation: shouldReplaceExp ? verdict.explanation : q.explanation,
        };
      });

      if (opts?.updatePreview) {
        const byId = new Map<string, Question>();
        verifiedQuestions.forEach((q) => byId.set(q.id, q));
        setBulkResult((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            validQuestions: prev.validQuestions.map((q) => byId.get(q.id) || q),
          };
        });
        setShowBulkValidPreview(true);
        setBulkMsg(
          `AI checked ${verifiedCount} of ${pendingIndices.length} answer(s)${
            correctedCount > 0
              ? ` and corrected ${correctedCount} wrong/missing key(s).`
              : ' — all uploaded answer keys matched.'
          } Review below or click Shuffle Answers (A–D) before confirming.`
        );
      }

      return {
        questions: verifiedQuestions,
        verifiedCount,
        correctedCount,
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'AI answer verification failed. Original answer keys were kept.';
      if (opts?.updatePreview) {
        setBulkError(msg);
      }
      return {
        questions: targetQuestions,
        verifiedCount,
        correctedCount: 0,
        error: msg,
      };
    } finally {
      setAiVerifyingAnswersBusy(false);
      setAiVerifyProgress('');
    }
  };

  const runParsedRowsValidation = (
    rows: Array<Record<string, unknown>>,
    sourceLabel: string
  ) => {
    const existingKeys = new Set(
      questions.map((q) => `${q.subjectId}::${q.text.trim().toLowerCase()}`)
    );
    const fallbackTopicName = bulkSubjectTopics[0]?.name || '';
    const normalizedRows =
      bulkMode === 'ai-sort'
        ? rows.map((r) => ({
            ...r,
            subject: getSubjectName(bulkSubj),
            topic: String(r.topic || '').trim() || fallbackTopicName,
            source_type: String(r.source_type || '').trim() || bulkSourceType,
          }))
        : rows;
    const override =
      bulkMode === 'topic' && selectedBulkTopics.length > 0
        ? {
            subjectId: bulkSubj,
            allowedTopics: selectedBulkTopics.map((t) => ({
              id: t.id,
              name: t.name,
              subtopics: t.subtopics,
            })),
            sourceType: bulkSourceType,
          }
        : bulkMode === 'ai-sort' && bulkSubjectTopics.length > 0
        ? {
            subjectId: bulkSubj,
            allowedTopics: bulkSubjectTopics.map((t) => ({
              id: t.id,
              name: t.name,
              subtopics: t.subtopics,
            })),
            sourceType: bulkSourceType,
          }
        : undefined;
    const res = validateBulkRows(normalizedRows, existingKeys, topics, override);
    setBulkResult(res);
    setBulkFileName(sourceLabel);
    if (res.totalDetected === 0) {
      setBulkError(
        'No questions were detected. Make sure each question is numbered (1., 2., 3.) with options A–D and an Answer line.'
      );
      return;
    }
    setShowBulkValidPreview(true);
    if (bulkMode === 'ai-sort' && res.validQuestions.length > 0) {
      void runAiAutoSortTopics(res.validQuestions, bulkSubj);
    }
  };

  const isSupportedUploadFile = (file: File): boolean => {
    const n = file.name.toLowerCase();
    const t = (file.type || '').toLowerCase();
    return (
      n.endsWith('.pdf') ||
      t === 'application/pdf' ||
      t.startsWith('image/') ||
      /\.(jpe?g|png|webp|gif|bmp)$/.test(n) ||
      t.startsWith('text/') ||
      n.endsWith('.txt') ||
      n.endsWith('.md')
    );
  };

  const handleSelectPdfFile = (file: File | null) => {
    setBulkMsg('');
    setBulkError('');
    setPdfStorageNotice('');
    setBulkResult(null);
    if (!file) {
      setSelectedPdfFile(null);
      setBulkFileName('');
      return;
    }
    if (!isSupportedUploadFile(file)) {
      setBulkError(
        'Please select a PDF, image (JPG, PNG, WebP, GIF, BMP), or TXT file — or switch to CSV / Excel.'
      );
      setSelectedPdfFile(null);
      setBulkFileName('');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setBulkError('That file is larger than 10 MB. Please split or compress it and try again.');
      setSelectedPdfFile(null);
      setBulkFileName('');
      return;
    }
    setSelectedPdfFile(file);
    setBulkFileName(file.name);
  };

  const handleBulkPdfFile = async (file: File | null, tokenOverride?: string) => {
    setBulkMsg('');
    setBulkError('');
    setPdfStorageNotice('');
    setBulkResult(null);
    setBulkFileName(file?.name || '');
    if (!file) return;
    if (bulkMode === 'topic' && selectedBulkTopics.length === 0) {
      setBulkError('Please select at least 1 topic in Step 1 before reading your file.');
      return;
    }
    if (!isSupportedUploadFile(file)) {
      setBulkError(
        'Please select a PDF, image (JPG, PNG, WebP, GIF, BMP), or TXT file — or switch to CSV / Excel.'
      );
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setBulkError('That file is larger than 10 MB. Please split or compress it and try again.');
      return;
    }
    const isImageFile =
      (file.type || '').toLowerCase().startsWith('image/') ||
      /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name);
    const uploadStartedAt = Date.now();
    setBulkPdfElapsedSec(0);
    setBulkPdfProgress('Opening file…');
    setBulkPdfBusy(true);
    const timerId = window.setInterval(() => {
      setBulkPdfElapsedSec(Math.floor((Date.now() - uploadStartedAt) / 1000));
    }, 500);
    try {
      // Resize oversized question-paper photos before upload while keeping small text crisp
      let uploadBlob: Blob = file;
      let uploadMime: string | undefined = file.type || undefined;
      if (isImageFile && file.size > 600_000) {
        const opt = await optimizeImageForUpload(file, {
          maxDimension: 1800,
          quality: 0.85,
          skipBelowBytes: 600_000,
        });
        uploadBlob = opt.blob;
        uploadMime = opt.contentType || uploadMime;
      }

      // Read file as base64 data URL and send straight to fast server parser
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read the selected file.'));
        reader.readAsDataURL(uploadBlob);
      });
      const headers = await getAdminAuthHeaders(tokenOverride);
      const subjName = getSubjectName(bulkSubj);
      const topicNamesPayload =
        bulkMode === 'topic' && selectedBulkTopics.length > 0
          ? selectedBulkTopics.map((t) => t.name)
          : bulkSubjectTopics.map((t) => t.name);

      const postParseApi = async (bodyPayload: Record<string, unknown>, timeoutMs = 42_000) => {
        const controller = new AbortController();
        const abortId = window.setTimeout(() => controller.abort(), timeoutMs);
        try {
          const resp = await fetch('/api/admin/parse-pdf', {
            method: 'POST',
            headers,
            signal: controller.signal,
            body: JSON.stringify(bodyPayload),
          });
          const payload = await resp.json().catch(() => ({}));
          return { resp, payload };
        } catch (fetchErr) {
          if (fetchErr instanceof Error && fetchErr.name === 'AbortError') {
            throw new Error(
              'Reading this batch took longer than expected. Please try again or split very large scanned PDFs.'
            );
          }
          throw fetchErr;
        } finally {
          window.clearTimeout(abortId);
        }
      };

      const requestFileParse = async (forceAi: boolean) =>
        postParseApi({
          dataUrl,
          fileName: file.name,
          mimeType: uploadMime,
          subjectId: bulkSubj,
          subjectName: subjName,
          topics: topicNamesPayload,
          forceAi,
        });

      // Fast path: let server parse digital PDFs instantly (<1s) or return chunk list / first media pass
      let { resp, payload: data } = await requestFileParse(isImageFile);
      if (!resp.ok) {
        if (resp.status === 401 || resp.status === 403) {
          promptAdminUnlock(
            (tok) => handleBulkPdfFile(file, tok),
            'Confirm your Admin password once so Bulk Upload can read your file right away.'
          );
          return;
        }
        const errMsg =
          data.error || 'Could not read this file right now. Please try again.';
        setBulkError(errMsg);
        if (isSupabaseConfigured) {
          void supabaseLogActivity({
            actorEmail,
            action: 'pdf_parse_error',
            targetId: file.name,
            note: errMsg,
            severity: 'error',
          });
        }
        return;
      }

      const defaultTopicName =
        bulkMode === 'topic' && selectedBulkTopics.length === 1
          ? selectedBulkTopics[0].name
          : bulkMode === 'ai-sort'
          ? bulkSubjectTopics[0]?.name || ''
          : '';

      const buildRowsFromAiQuestions = (
        aiQs: Array<Record<string, unknown>>
      ): Array<Record<string, unknown>> =>
        aiQs.map((q, idx) => {
          const ansRaw = String(q.correct_answer || q.correctAnswer || 'A')
            .trim()
            .toUpperCase();
          const ans = ['A', 'B', 'C', 'D'].includes(ansRaw.charAt(0)) ? ansRaw.charAt(0) : 'A';
          const topicName = String(q.topic || '').trim() || defaultTopicName;
          const qYear = String(q.year || q.examination_year || '')
            .replace(/[^0-9]/g, '')
            .slice(0, 4);
          const qNumRaw = String(q.questionNumber ?? q.question_number ?? '')
            .replace(/[^0-9]/g, '');
          const refParts: string[] = [];
          if (qYear) refParts.push(qYear);
          refParts.push(`No. ${qNumRaw || idx + 1}`);
          return {
            question_id: `${bulkSubj.slice(0, 3)}-up-${Date.now()}-${idx + 1}`,
            subject: subjName,
            topic: topicName,
            subtopic: topicName,
            question_text: String(q.question || q.question_text || '').trim(),
            option_A: String(q.option_a || q.optionA || '').trim(),
            option_B: String(q.option_b || q.optionB || '').trim(),
            option_C: String(q.option_c || q.optionC || '').trim(),
            option_D: String(q.option_d || q.optionD || '').trim(),
            correct_answer: ans,
            explanation:
              String(q.explanation || '').trim() ||
              `Correct answer is ${ans}. Review or edit this explanation anytime.`,
            examination_year: qYear,
            source_type: bulkSourceType,
            source_reference: refParts.join(' · '),
            difficulty: 'medium',
            status: bulkImportAsDraft ? 'draft' : 'approved',
          };
        });

      let finalRows: Array<Record<string, unknown>> = [];
      let usedAiExtraction = Boolean(data.usedAi);
      let totalPages = Number(data.totalPages) || 1;
      let expectedTotalHint = Number(data.expectedTotal) || 0;

      const mergeUniqueAiQuestions = (
        target: Array<Record<string, unknown>>,
        seen: Set<string>,
        incoming: Array<Record<string, unknown>>
      ): number => {
        let added = 0;
        for (const q of incoming) {
          const stem = String(q.question || q.question_text || '').trim();
          const optA = String(q.option_a || q.optionA || '').trim();
          const optB = String(q.option_b || q.optionB || '').trim();
          if (stem.length <= 3 || !optA || !optB) continue;
          const key = buildQuestionDedupeKey(stem, optA, optB);
          if (seen.has(key)) continue;
          seen.add(key);
          target.push(q);
          added += 1;
        }
        return added;
      };

      if (data.needsChunkedAi && Array.isArray(data.pendingChunks) && data.pendingChunks.length > 0) {
        usedAiExtraction = true;
        const pendingChunks = data.pendingChunks as string[];
        const mergedAiQs: Array<Record<string, unknown>> = [];
        const seenAiKeys = new Set<string>();
        if (Array.isArray(data.partialQuestions) && data.partialQuestions.length > 0) {
          mergeUniqueAiQuestions(
            mergedAiQs,
            seenAiKeys,
            data.partialQuestions as Array<Record<string, unknown>>
          );
        }

        const CHUNK_CONCURRENCY = 3;
        let completedChunks = 0;
        setBulkPdfProgress(
          `Reading batch 1/${pendingChunks.length}… ${mergedAiQs.length} questions found`
        );

        for (let i = 0; i < pendingChunks.length; i += CHUNK_CONCURRENCY) {
          const batch = pendingChunks.slice(i, i + CHUNK_CONCURRENCY);
          const batchResults = await Promise.allSettled(
            batch.map((chunk) =>
              postParseApi(
                {
                  mode: 'text-chunk',
                  textChunk: chunk,
                  subjectId: bulkSubj,
                  subjectName: subjName,
                  topics: topicNamesPayload,
                },
                38_000
              )
            )
          );
          batchResults.forEach((result, idx) => {
            completedChunks += 1;
            if (result.status === 'fulfilled' && result.value.resp.ok) {
              const chunkQs = Array.isArray(result.value.payload?.questions)
                ? (result.value.payload.questions as Array<Record<string, unknown>>)
                : [];
              mergeUniqueAiQuestions(mergedAiQs, seenAiKeys, chunkQs);
            } else {
              // Recover any locally parseable questions from this chunk so no section disappears
              const localRecovered = parsePlainQuestionsFast(batch[idx]);
              if (localRecovered.length > 0) {
                mergeUniqueAiQuestions(
                  mergedAiQs,
                  seenAiKeys,
                  localRecovered as unknown as Array<Record<string, unknown>>
                );
              }
            }
          });
          setBulkPdfProgress(
            `Read ${completedChunks}/${pendingChunks.length} sections · ${mergedAiQs.length} questions found…`
          );
        }

        expectedTotalHint = Math.max(expectedTotalHint, mergedAiQs.length);
        finalRows = buildRowsFromAiQuestions(mergedAiQs);
      } else if (Array.isArray(data.questions) && data.questions.length > 0) {
        const mergedAiQs: Array<Record<string, unknown>> = [];
        const seenAiKeys = new Set<string>();
        mergeUniqueAiQuestions(
          mergedAiQs,
          seenAiKeys,
          data.questions as Array<Record<string, unknown>>
        );

        // Automatically continue scanning multi-page scanned/image PDFs until ALL questions are extracted!
        if (Boolean(data.hasMore) && !isImageFile) {
          const MAX_MEDIA_PASSES = 24;
          let pass = 1;
          let keepGoing = true;
          while (keepGoing && pass < MAX_MEDIA_PASSES) {
            pass += 1;
            setBulkPdfProgress(
              `Scanning more pages (pass ${pass}) · ${mergedAiQs.length}${
                expectedTotalHint > mergedAiQs.length ? ` / ~${expectedTotalHint}` : ''
              } questions found…`
            );
            const skipNumbers = mergedAiQs
              .map((q) => Number(q.questionNumber ?? q.question_number ?? 0))
              .filter((n) => Number.isFinite(n) && n > 0)
              .slice(-200);
            const skipStems = mergedAiQs
              .slice(-12)
              .map((q) => String(q.question || q.question_text || '').trim().slice(0, 70))
              .filter(Boolean);
            try {
              const cont = await postParseApi(
                {
                  mode: 'continue-media',
                  dataUrl,
                  fileName: file.name,
                  mimeType: uploadMime,
                  subjectId: bulkSubj,
                  subjectName: subjName,
                  topics: topicNamesPayload,
                  afterCount: mergedAiQs.length,
                  knownExpected: expectedTotalHint,
                  skipNumbers,
                  skipStems,
                },
                42_000
              );
              if (!cont.resp.ok) break;
              const contPayload = cont.payload || {};
              const contQs = Array.isArray(contPayload.questions)
                ? (contPayload.questions as Array<Record<string, unknown>>)
                : [];
              const newlyAdded = mergeUniqueAiQuestions(mergedAiQs, seenAiKeys, contQs);
              if (Number(contPayload.expectedTotal) > expectedTotalHint) {
                expectedTotalHint = Number(contPayload.expectedTotal);
              }
              if (newlyAdded === 0) break;
              if (expectedTotalHint > 0 && mergedAiQs.length >= expectedTotalHint) break;
              keepGoing = Boolean(contPayload.hasMore);
            } catch {
              // Keep every question extracted so far rather than failing the whole upload
              break;
            }
          }
        }

        finalRows = buildRowsFromAiQuestions(mergedAiQs);
      } else {
        const parsed = parsePastedQuestions(String(data.text || ''), {
          subjectName: subjName,
          defaultTopicName,
          sourceType: bulkSourceType,
          idPrefix: bulkSubj.slice(0, 3),
        });
        if (parsed.length > 0) {
          finalRows = parsed as unknown as Array<Record<string, unknown>>;
        } else if (!usedAiExtraction) {
          // Plain text didn't match standard numbering and AI hasn't run yet — ask fast AI once
          setBulkPdfProgress('Reading layout with AI…');
          const retry = await requestFileParse(true);
          if (retry.resp.ok) {
            data = retry.payload;
            usedAiExtraction = true;
            totalPages = Number(data.totalPages) || totalPages;
            expectedTotalHint = Number(data.expectedTotal) || expectedTotalHint;
            if (Array.isArray(data.questions) && data.questions.length > 0) {
              finalRows = buildRowsFromAiQuestions(
                data.questions as Array<Record<string, unknown>>
              );
            } else {
              const reparsed = parsePastedQuestions(String(data.text || ''), {
                subjectName: subjName,
                defaultTopicName,
                sourceType: bulkSourceType,
                idPrefix: bulkSubj.slice(0, 3),
              });
              finalRows = reparsed as unknown as Array<Record<string, unknown>>;
            }
          } else {
            const errMsg =
              retry.payload?.error ||
              'Could not read questions from this file right now. Please try again.';
            setBulkError(errMsg);
            return;
          }
        }
      }

      if (finalRows.length === 0) {
        setBulkError(
          `Read "${file.name}", but could not find multiple-choice questions with options A–D.`
        );
        return;
      }

      // Validate rows synchronously so we can save extracted questions straight into Question Drafts
      const existingKeys = new Set(
        questions.map((q) => `${q.subjectId}::${q.text.trim().toLowerCase()}`)
      );
      const allowedPool =
        bulkMode === 'topic' && selectedBulkTopics.length > 0
          ? selectedBulkTopics
          : bulkSubjectTopics;
      const fallbackTopicName = allowedPool[0]?.name || bulkSubjectTopics[0]?.name || '';
      const normalizedRows =
        bulkMode === 'ai-sort' || (bulkMode === 'topic' && selectedBulkTopics.length > 0)
          ? finalRows.map((r) => {
              const rawTopic = String(r.topic || '').trim();
              const rawLower = rawTopic.toLowerCase();
              const exactTopic = rawTopic
                ? allowedPool.find((t) => t.name.trim().toLowerCase() === rawLower)
                : undefined;
              const partialTopic =
                !exactTopic && rawTopic
                  ? allowedPool.find((t) => {
                      const tn = t.name.trim().toLowerCase();
                      return tn.includes(rawLower) || rawLower.includes(tn);
                    })
                  : undefined;
              const safeTopic = exactTopic?.name || partialTopic?.name || fallbackTopicName;
              return {
                ...r,
                subject: subjName,
                topic: safeTopic,
                subtopic: String(r.subtopic || '').trim() || safeTopic,
                source_type: String(r.source_type || '').trim() || bulkSourceType,
              };
            })
          : finalRows;
      const override =
        bulkMode === 'topic' && selectedBulkTopics.length > 0
          ? {
              subjectId: bulkSubj,
              allowedTopics: selectedBulkTopics.map((t) => ({
                id: t.id,
                name: t.name,
                subtopics: t.subtopics,
              })),
              sourceType: bulkSourceType,
            }
          : bulkMode === 'ai-sort' && bulkSubjectTopics.length > 0
          ? {
              subjectId: bulkSubj,
              allowedTopics: bulkSubjectTopics.map((t) => ({
                id: t.id,
                name: t.name,
                subtopics: t.subtopics,
              })),
              sourceType: bulkSourceType,
            }
          : undefined;

      const validationRes = validateBulkRows(normalizedRows, existingKeys, topics, override);
      if (validationRes.validQuestions.length === 0) {
        setBulkResult(validationRes);
        setShowBulkValidPreview(true);
        setBulkError(
          validationRes.duplicateCount > 0 &&
          validationRes.failedRows.length === validationRes.duplicateCount
            ? `All ${validationRes.duplicateCount} question(s) in "${file.name}" are already in your Question Bank.`
            : `Found ${finalRows.length} row(s) in "${file.name}", but none passed validation yet. Check the details below.`
        );
        return;
      }

      let readyQuestions = validationRes.validQuestions;
      // Instant local keyword topic assignment when fast-path parsed without AI (0ms instead of blocking upload!)
      if (bulkMode === 'ai-sort' && !usedAiExtraction && bulkSubjectTopics.length > 0) {
        readyQuestions = readyQuestions.map((q) => {
          const hay = `${q.text} ${q.options.A} ${q.options.B} ${q.options.C} ${q.options.D}`.toLowerCase();
          let best = bulkSubjectTopics[0];
          let bestScore = 0;
          for (const tp of bulkSubjectTopics) {
            const kws = `${tp.name} ${(tp.subtopics || []).join(' ')}`
              .toLowerCase()
              .split(/[^a-z0-9]+/)
              .filter((w) => w.length >= 4);
            let score = 0;
            for (const kw of kws) {
              if (hay.includes(kw)) score += 1;
            }
            if (score > bestScore) {
              bestScore = score;
              best = tp;
            }
          }
          return { ...q, topicId: best.id, subtopic: best.name };
        });
      }

      const importTime = Date.now();
      const targetStatus: QuestionStatus = bulkImportAsDraft ? 'draft' : 'approved';
      const rawQuestionsToSave: Question[] = readyQuestions.map((q, idx) => ({
        ...q,
        status: targetStatus,
        createdAt: importTime + idx,
      }));
      let processedQuestions = rawQuestionsToSave;
      let verifyOutcome:
        | { verifiedCount: number; correctedCount: number; error?: string }
        | null = null;
      if (bulkAiVerifyAnswers) {
        setBulkPdfProgress(
          `AI verifying answers for ${rawQuestionsToSave.length} question(s)…`
        );
        const vRes = await runAiVerifyBulkAnswers(
          rawQuestionsToSave,
          bulkSubj,
          tokenOverride,
          { updatePreview: false, force: true }
        );
        processedQuestions = vRes.questions;
        verifyOutcome = {
          verifiedCount: vRes.verifiedCount,
          correctedCount: vRes.correctedCount,
          error: vRes.error,
        };
      }
      const shuffleOutcome = bulkShuffleOptions
        ? shuffleQuestionOptionsBalanced(processedQuestions)
        : null;
      const questionsToSave = shuffleOutcome ? shuffleOutcome.questions : processedQuestions;

      onBulkImport(questionsToSave);
      setSelectedPdfFile(null);
      setBulkFileName('');
      setBulkResult(null);
      setShowBulkValidPreview(false);
      const expectedTotal = Math.max(Number(data.expectedTotal) || 0, expectedTotalHint);
      const skippedCount = validationRes.failedRows.length;
      const destLabel = bulkImportAsDraft
        ? 'Question Drafts (review & click Approve All to publish live)'
        : 'Approved Questions (live immediately & counted in Verified Past)';
      const elapsedSec = ((Date.now() - uploadStartedAt) / 1000).toFixed(1);
      const notes: string[] = [`${elapsedSec}s`];
      if (usedAiExtraction) notes.push('Read with AI');
      else notes.push('Fast Parse');
      if (verifyOutcome) {
        if (verifyOutcome.error && verifyOutcome.verifiedCount === 0) {
          notes.push('AI answer check skipped (kept uploaded keys)');
        } else {
          notes.push(
            `AI checked ${verifyOutcome.verifiedCount} answer(s)${
              verifyOutcome.correctedCount > 0
                ? ` (${verifyOutcome.correctedCount} corrected)`
                : ''
            }`
          );
        }
      }
      if (shuffleOutcome && shuffleOutcome.shuffledCount > 0) {
        const d = shuffleOutcome.distribution;
        notes.push(`Answers shuffled A:${d.A} B:${d.B} C:${d.C} D:${d.D}`);
      }
      if (expectedTotal > questionsToSave.length + validationRes.duplicateCount) {
        notes.push(`file appears to have ~${expectedTotal} questions`);
      }
      if (validationRes.duplicateCount > 0) {
        notes.push(`${validationRes.duplicateCount} duplicate(s) skipped`);
      }
      if (skippedCount - validationRes.duplicateCount > 0) {
        notes.push(`${skippedCount - validationRes.duplicateCount} incomplete row(s) skipped`);
      }
      const noteSuffix = ` (${notes.join(' · ')})`;
      setBulkMsg(
        `Added ${questionsToSave.length} question(s) from "${file.name}" to ${destLabel}.${noteSuffix}`
      );
      setQFilterSubj(bulkSubj);
      setQFilterTopic('all');
      setQFilterSource(bulkSourceType);
      setQFilterDate('all');
      setQFilterDiagram('all');
      setQFilterStatus(targetStatus);
      setSelectedQIds([]);
      setQShowAll(false);
      setQPage(0);
      const missingSummaryTargets = questionsToSave.filter((q) =>
        isPlaceholderExplanation(q.explanation)
      );
      setQActionMsg(
        `Added ${questionsToSave.length} question(s) from "${file.name}" to ${
          targetStatus === 'draft' ? 'Question Drafts' : 'Approved (Live)'
        }.${noteSuffix}${
          missingSummaryTargets.length > 0
            ? ` Writing summary explanations for ${missingSummaryTargets.length} question(s) in the background…`
            : ''
        }`
      );
      setTab('questions');

      // Non-blocking background summary generation keeps file uploads under 10s.
      if (missingSummaryTargets.length > 0) {
        void handleGenerateExplanationsForList(missingSummaryTargets, undefined, tokenOverride, {
          background: true,
        });
      }

      recordUploadedFile({
        fileName: file.name,
        fileSizeBytes: file.size,
        fileType: inferFileType(file.name),
        questionCount: questionsToSave.length,
        subjectId: bulkSubj,
        status: targetStatus,
        uploadedAt: importTime,
        note: `${totalPages} page${totalPages === 1 ? '' : 's'} · ${
          usedAiExtraction ? 'AI read' : 'Fast parse'
        }`,
      });

      if (isSupabaseConfigured) {
        void supabaseLogActivity({
          actorEmail,
          action: 'pdf_questions_extracted',
          targetId: file.name,
          note: `Extracted & saved ${questionsToSave.length} ${targetStatus} questions from ${file.name} (${totalPages} page${
            totalPages === 1 ? '' : 's'
          }${usedAiExtraction ? ', AI mode' : ''}) · Size: ${formatFileSize(file.size)}.`,
        });
      }
    } catch (err) {
      setBulkError(
        err instanceof Error
          ? err.message
          : 'Could not process this file right now. Please try again.'
      );
      setBulkFileName('');
    } finally {
      window.clearInterval(timerId);
      setBulkPdfBusy(false);
      setBulkPdfElapsedSec(0);
      setBulkPdfProgress('');
    }
  };

  const handleParsePastedText = () => {
    setBulkMsg('');
    setBulkError('');
    setBulkResult(null);
    if (bulkMode === 'topic' && selectedBulkTopics.length === 0) {
      setBulkError('Please tick at least 1 topic in Step 1 before previewing your questions.');
      return;
    }
    if (!bulkPasteText.trim()) {
      setBulkError('Paste your questions into the box first.');
      return;
    }
    const subjName = getSubjectName(bulkSubj);
    const parsed = parsePastedQuestions(bulkPasteText, {
      subjectName: subjName,
      defaultTopicName:
        bulkMode === 'topic' && selectedBulkTopics.length === 1
          ? selectedBulkTopics[0].name
          : bulkMode === 'ai-sort'
          ? bulkSubjectTopics[0]?.name || ''
          : '',
      sourceType: bulkSourceType,
      idPrefix: bulkSubj.slice(0, 3),
    });
    if (parsed.length === 0) {
      setBulkError(
        'Could not detect any numbered questions with options A–D. Start each question with 1., 2., 3. and list A., B., C., D. followed by Answer: B.'
      );
      return;
    }
    runParsedRowsValidation(
      parsed as unknown as Array<Record<string, unknown>>,
      'Pasted Question Text'
    );
  };

  const handleExportSelectedPdf = () => {
    setBulkMsg('');
    setBulkError('');
    const pool = questions.filter((q) => {
      if (bulkMode === 'mixed') return true;
      if (q.subjectId !== bulkSubj) return false;
      if (bulkMode === 'topic' && selectedBulkTopics.length > 0 && !bulkTopicIds.includes(q.topicId)) {
        return false;
      }
      return true;
    });
    if (pool.length === 0) {
      setBulkError(
        'There are no saved questions in your selected topic(s) yet. Download the PDF Template instead to prepare new ones.'
      );
      return;
    }
    const title =
      bulkMode === 'mixed'
        ? 'All Subjects — Saved Question Bank'
        : selectedBulkTopics.length === 1
        ? `${getSubjectName(bulkSubj)} — ${selectedBulkTopics[0].name}`
        : `${getSubjectName(bulkSubj)} — ${selectedBulkTopics.length || 'All'} Topic(s)`;
    const slug =
      bulkMode === 'mixed'
        ? 'all_subjects_saved_questions'
        : `${bulkSubj}_saved_questions`;
    downloadQuestionsPdf({
      title,
      subtitle: `${pool.length} question(s) exported from TopicEdge UTME on ${new Date().toLocaleDateString()}`,
      questions: pool,
      topics,
      filenameSlug: slug,
    });
    setBulkMsg(`Downloaded ${pool.length} saved question(s) as a clean PDF booklet.`);
  };

  const handleBulkFile = async (file: File | null) => {
    setBulkMsg('');
    setBulkError('');
    setBulkResult(null);
    setBulkFileName(file?.name || '');
    if (!file) return;
    if (bulkMode === 'topic' && selectedBulkTopics.length === 0) {
      setBulkError('Please tick at least 1 topic in Step 1 before uploading your file.');
      setBulkFileName('');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      bulkFileMetaRef.current = { name: file.name, size: file.size };
      runParsedRowsValidation(rows, file.name);
    } catch {
      bulkFileMetaRef.current = null;
      setBulkError('Could not read file. Upload a valid .csv or .xlsx spreadsheet.');
    }
  };

  const removeBulkFailedRow = (targetIdx: number) => {
    setBulkResult((prev) => {
      if (!prev) return prev;
      const nextFailed = prev.failedRows.filter((_, idx) => idx !== targetIdx);
      return {
        ...prev,
        failedRows: nextFailed,
        totalDetected: Math.max(
          nextFailed.length + prev.validQuestions.length + prev.duplicateCount,
          0
        ),
      };
    });
  };

  const clearAllBulkFailedRows = () => {
    setBulkResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        failedRows: [],
        totalDetected: prev.validQuestions.length + prev.duplicateCount,
      };
    });
  };

  const removeBulkValidQuestion = (targetIdx: number) => {
    setBulkResult((prev) => {
      if (!prev) return prev;
      const nextValid = prev.validQuestions.filter((_, idx) => idx !== targetIdx);
      return {
        ...prev,
        validQuestions: nextValid,
        totalDetected: Math.max(
          prev.failedRows.length + nextValid.length + prev.duplicateCount,
          0
        ),
      };
    });
  };

  const clearBulkPreview = () => {
    setBulkResult(null);
    setBulkFileName('');
    bulkFileMetaRef.current = null;
    verifiedBulkQIdsRef.current.clear();
    setShowBulkValidPreview(false);
  };

  const handleConfirmBulkImport = async (tokenOverride?: string) => {
    if (!bulkResult || bulkResult.validQuestions.length === 0) return;
    const importTime = Date.now();
    const rawMapped = bulkResult.validQuestions.map((q, idx) => ({
      ...q,
      status: bulkImportAsDraft ? ('draft' as QuestionStatus) : q.status,
      createdAt: importTime + idx,
    }));
    let processedMapped = rawMapped;
    let verifyNote = '';
    if (bulkAiVerifyAnswers) {
      const vRes = await runAiVerifyBulkAnswers(rawMapped, bulkSubj, tokenOverride, {
        updatePreview: false,
        onAuthRetry: (tok) => handleConfirmBulkImport(tok),
      });
      if (vRes.authRequired) return;
      processedMapped = vRes.questions;
      if (vRes.verifiedCount > 0) {
        verifyNote = ` AI checked ${vRes.verifiedCount} answer(s)${
          vRes.correctedCount > 0 ? ` (${vRes.correctedCount} corrected)` : ''
        }.`;
      } else if (vRes.error) {
        verifyNote = ' AI answer check skipped (kept uploaded keys).';
      }
    }
    const shuffleOutcome = bulkShuffleOptions
      ? shuffleQuestionOptionsBalanced(processedMapped)
      : null;
    const mapped = shuffleOutcome ? shuffleOutcome.questions : processedMapped;
    onBulkImport(mapped);
    const meta = bulkFileMetaRef.current;
    if (meta && meta.name) {
      recordUploadedFile({
        fileName: meta.name,
        fileSizeBytes: meta.size,
        fileType: inferFileType(meta.name),
        questionCount: mapped.length,
        subjectId: bulkSubj,
        status: bulkImportAsDraft ? 'draft' : 'approved',
        uploadedAt: importTime,
        note: 'Spreadsheet import',
      });
      if (isSupabaseConfigured) {
        void supabaseLogActivity({
          actorEmail,
          action: 'bulk_file_uploaded',
          targetId: meta.name,
          note: `Imported ${mapped.length} ${bulkImportAsDraft ? 'draft' : 'approved'} questions from ${meta.name} · Size: ${formatFileSize(meta.size)}.`,
        });
      }
      bulkFileMetaRef.current = null;
    }
    const missingSummary = mapped.filter((q) => isPlaceholderExplanation(q.explanation));
    const summary =
      bulkMode === 'topic' && selectedBulkTopics.length === 1
        ? `${getSubjectName(bulkSubj)} → ${selectedBulkTopics[0].name}`
        : `${bulkDestinationBreakdown.length} topic group(s)`;
    const shuffleNote =
      shuffleOutcome && shuffleOutcome.shuffledCount > 0
        ? ` Answers shuffled & balanced (A:${shuffleOutcome.distribution.A} · B:${shuffleOutcome.distribution.B} · C:${shuffleOutcome.distribution.C} · D:${shuffleOutcome.distribution.D}).`
        : '';
    setBulkError('');
    setBulkMsg(
      `Imported ${mapped.length} questions into ${summary} (${bulkImportAsDraft ? 'saved as Draft for your review' : 'keeping row status'}).${verifyNote}${shuffleNote}${
        missingSummary.length > 0
          ? ` Writing summary explanations for ${missingSummary.length} question(s) in the background…`
          : ''
      }`
    );
    verifiedBulkQIdsRef.current.clear();
    setBulkResult(null);
    setBulkFileName('');
    setBulkPasteText('');
    setShowBulkValidPreview(false);
    if (missingSummary.length > 0) {
      void handleGenerateExplanationsForList(missingSummary, undefined, tokenOverride, {
        background: true,
      });
    }
  };

  const handleGenerateAi = async (tokenOverride?: string) => {
    setAiBusy(true);
    setAiMsg('');
    try {
      const headers = await getAdminAuthHeaders(tokenOverride);
      const res = await fetch('/api/ai/generate-questions', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          subjectId: aiSubj,
          topicName: aiTopic,
          subtopicName: aiSubtopic,
          difficulty: aiDiff,
          count: aiCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          promptAdminUnlock(
            (tok) => handleGenerateAi(tok),
            'Confirm your Admin password once to generate AI questions.'
          );
          return;
        }
        throw new Error(data.error || 'AI generation failed.');
      }
      const incoming = (data.questions || []).map((q: Record<string, unknown>) => {
        const matchedTopic = topics.find(
          (t) =>
            t.subjectId === aiSubj &&
            t.name.toLowerCase() === String(q.topicName || aiTopic).toLowerCase()
        );
        return {
          id: String(q.id),
          subjectId: aiSubj,
          topicId: matchedTopic?.id || `${aiSubj}-ai`,
          subtopic: String(q.subtopic || aiTopic),
          text: String(q.text || ''),
          options: q.options as Record<OptionKey, string>,
          correctAnswer: q.correctAnswer as OptionKey,
          explanation: String(q.explanation || ''),
          examYear: null,
          sourceType: 'ai_possible' as SourceType,
          sourceReference: String(q.sourceReference || 'AI-generated practice (Pending Review)'),
          difficulty: aiDiff,
          status: 'draft' as QuestionStatus,
          isFree: aiMarkFree,
          createdAt: Date.now(),
        };
      });
      onBulkImport(incoming);
      setAiMsg(`Generated ${incoming.length} original questions into the Draft Review Queue.`);
    } catch (err) {
      setAiMsg(err instanceof Error ? err.message : 'Generation error.');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2E8F0] pb-5">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded bg-[#0B1F3A] px-2.5 py-0.5 text-[11px] font-bold text-[#FDE047]">
            <ShieldCheck className="h-3.5 w-3.5" /> Administrator Console
          </span>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#0B1F3A]">
            TopicEdge UTME Operations
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <p className="text-xs text-[#64748B]">Signed in as {actorEmail}</p>
            {onLockConsole && (
              <button
                type="button"
                onClick={onLockConsole}
                className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#FEF9C3]"
                title="Re-lock the Admin Console with your 4-digit PIN"
              >
                <Lock className="h-3 w-3" /> Lock Console
              </button>
            )}
            {onSyncAllQuestions && (
              <button
                type="button"
                onClick={async () => {
                  await onSyncAllQuestions();
                }}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                title="Push all loaded questions live to every student device"
              >
                <CheckCircle2 className="h-3 w-3" /> Sync All Questions ({questions.length})
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'students', label: `Students (${totalRegisteredCount})` },
            {
              id: 'payments',
              label:
                pendingPayments.length > 0
                  ? `Payments (${pendingPayments.length} awaiting)`
                  : `Payments (${payments.length})`,
            },
            {
              id: 'referrals',
              label: (() => {
                const eligibleCount = referrals.filter((r) => r.airtimeStatus === 'eligible').length;
                return eligibleCount > 0
                  ? `Referrals & Airtime (${eligibleCount} owed)`
                  : `Referrals & Airtime (${referrals.length})`;
              })(),
            },
            {
              id: 'groups',
              label: (() => {
                const pendingGroups = studyGroups.filter((g) => g.status === 'pending').length;
                const totalPending = pendingGroups + pendingJoinRequests.length;
                return totalPending > 0
                  ? `Study Groups (${totalPending} pending)`
                  : `Study Groups (${studyGroups.length})`;
              })(),
            },
            { id: 'topics', label: 'Topics' },
            { id: 'questions', label: `Questions (${draftQuestions.length} draft)` },
            { id: 'bulk', label: 'Bulk Upload' },
            { id: 'novels', label: 'JAMB Novels' },
            { id: 'ai', label: 'AI Generator' },
            { id: 'settings', label: 'Students & Settings' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as AdminTab)}
              className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                tab === t.id
                  ? 'bg-[#0B1F3A] text-[#FDE047]'
                  : 'bg-white border border-[#CBD5E1] text-[#0B1F3A] hover:bg-[#F6F8FB]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="mt-6 space-y-6">
          {/* Live Student Registration & Payment Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border-2 border-[#0B1F3A] bg-[#0B1F3A] p-4 text-white">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FDE047]">
                Total Registered
              </div>
              <div className="mt-1 font-display text-3xl font-extrabold tabular-nums">
                {totalRegisteredCount}
              </div>
              <div className="mt-1 text-xs text-slate-200">
                All student accounts registered on TopicEdge UTME
              </div>
            </div>
            <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                Total Paid (Unlocked)
              </div>
              <div className="mt-1 font-display text-3xl font-extrabold text-emerald-950 tabular-nums">
                {totalPaidStudents}
              </div>
              <div className="mt-1 text-xs text-emerald-900">
                Students with verified payment &amp; unlocked questions
              </div>
            </div>
            <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                Left to Pay
              </div>
              <div className="mt-1 font-display text-3xl font-extrabold text-amber-950 tabular-nums">
                {leftToPayCount}
              </div>
              <div className="mt-1 text-xs text-amber-900">
                Registered students who have not paid yet
              </div>
            </div>
          </div>

          {/* General System Monitoring Metrics (Real Database Records) */}
          {(() => {
            const startOfToday = new Date();
            startOfToday.setHours(0, 0, 0, 0);
            const todayStartMs = startOfToday.getTime();
            const dayAgoMs = Date.now() - 24 * 60 * 60 * 1000;
            const todayRegs = studentAccounts.filter((s) => (s.createdAt || 0) >= todayStartMs);
            const last24hRegs = studentAccounts.filter((s) => (s.createdAt || 0) >= dayAgoMs);
            const activeStudentIds = new Set<string>([
              ...allAttempts.map((a) => a.studentId),
              ...payments.filter((p) => p.status === 'approved').map((p) => p.studentId),
              ...allCompScores.map((c) => c.uid),
            ]);
            const uniqueCompParticipants = new Set(allCompScores.map((c) => c.uid)).size;
            const errorLogs = activityLogs.filter((l) => l.severity === 'error');
            const recentRegs = [...studentAccounts]
              .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
              .slice(0, 12);

            return (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                  <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5">
                    <div className="text-[10px] font-bold uppercase text-[#64748B]">Active Students</div>
                    <div className="mt-1 font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                      {activeStudentIds.size}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                    <div className="text-[10px] font-bold uppercase text-emerald-900">Registered Today</div>
                    <div className="mt-1 font-display text-2xl font-extrabold text-emerald-950 tabular-nums">
                      {todayRegs.length}
                    </div>
                    <div className="text-[10px] text-emerald-800">{last24hRegs.length} in last 24h</div>
                  </div>
                  <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5">
                    <div className="text-[10px] font-bold uppercase text-[#64748B]">Questions Uploaded</div>
                    <div className="mt-1 font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                      {questions.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5">
                    <div className="text-[10px] font-bold uppercase text-[#64748B]">Subjects / Topics</div>
                    <div className="mt-1 font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                      {subjects.length} / {topics.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5">
                    <div className="text-[10px] font-bold uppercase text-[#64748B]">CBT Attempts</div>
                    <div className="mt-1 font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                      {allAttempts.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                    <div className="text-[10px] font-bold uppercase text-amber-900">Competition Players</div>
                    <div className="mt-1 font-display text-2xl font-extrabold text-amber-950 tabular-nums">
                      {uniqueCompParticipants}
                    </div>
                  </div>
                </div>

                {/* Live Recent Registrations Table with Exact Timestamps (updates in real time) */}
                <div className="rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-5 py-3.5 bg-[#F8FAFC]">
                    <div>
                      <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#0B1F3A]">
                        <Users className="h-4 w-4 text-[#D4A017]" />
                        Recent Student Registrations (Live)
                      </h3>
                      <p className="text-[11px] text-[#64748B]">
                        Exact date and time recorded to the second. Updates automatically as new students register.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('students')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
                    >
                      Manage All Students <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {recentRegs.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#64748B]">
                      No student registrations recorded yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#F8FAFC] text-[10px] font-bold uppercase text-[#64748B] border-b border-[#E2E8F0]">
                          <tr>
                            <th className="px-4 py-2.5">Student Name</th>
                            <th className="px-4 py-2.5">Email Address</th>
                            <th className="px-4 py-2.5">WhatsApp</th>
                            <th className="px-4 py-2.5">Exact Registration Time</th>
                            <th className="px-4 py-2.5 text-right">Profile</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {recentRegs.map((st) => (
                            <tr key={st.uid} className="hover:bg-[#F8FAFC]">
                              <td className="px-4 py-2.5 font-bold text-[#0B1F3A] whitespace-nowrap">
                                {st.fullName}
                              </td>
                              <td className="px-4 py-2.5 text-[#334155] whitespace-nowrap">
                                {st.email}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-[#334155] whitespace-nowrap">
                                {st.whatsapp || '—'}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-[#475569] whitespace-nowrap tabular-nums">
                                {st.createdAt
                                  ? new Date(st.createdAt).toLocaleString('en-NG', {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                      hour: 'numeric',
                                      minute: '2-digit',
                                      second: '2-digit',
                                      hour12: true,
                                    })
                                  : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => setSelectedStudentProfile(st)}
                                  className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                                >
                                  View
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Uploaded Files & Sizes Summary */}
                <div className="rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-5 py-3.5 bg-[#F8FAFC]">
                    <div>
                      <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#0B1F3A]">
                        <FileText className="h-4 w-4 text-[#D4A017]" />
                        Uploaded Files &amp; Sizes ({allUploadedFiles.length})
                      </h3>
                      <p className="text-[11px] text-[#64748B]">
                        {totalUploadedBytes > 0
                          ? `Total uploaded size: ${formatFileSize(totalUploadedBytes)}`
                          : 'Track every PDF, image, TXT, and spreadsheet file uploaded with its exact size.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('bulk')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                    >
                      Upload / View All <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                  {allUploadedFiles.length === 0 ? (
                    <div className="p-5 text-xs text-[#64748B]">
                      No files uploaded yet. Upload a PDF, photo, TXT, or CSV/XLSX sheet in Bulk Upload to see its size here.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                          <tr>
                            <th className="px-4 py-2.5">File Name</th>
                            <th className="px-4 py-2.5">Size</th>
                            <th className="px-4 py-2.5">Questions</th>
                            <th className="px-4 py-2.5">Subject</th>
                            <th className="px-4 py-2.5">Uploaded</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9]">
                          {allUploadedFiles.slice(0, 8).map((uf) => (
                            <tr key={uf.id} className="hover:bg-[#F8FAFC]">
                              <td className="px-4 py-2.5 font-semibold text-[#0B1F3A]">
                                <div className="flex items-center gap-2 max-w-[260px]">
                                  {uf.fileType === 'spreadsheet' ? (
                                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700" />
                                  ) : uf.fileType === 'image' ? (
                                    <ImageIcon className="h-4 w-4 shrink-0 text-sky-700" />
                                  ) : (
                                    <FileText className="h-4 w-4 shrink-0 text-[#D4A017]" />
                                  )}
                                  <span className="truncate" title={uf.fileName}>
                                    {uf.fileName}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-2.5 font-mono text-[11px] font-bold text-[#0B1F3A] tabular-nums">
                                {formatFileSize(uf.fileSizeBytes)}
                              </td>
                              <td className="px-4 py-2.5 tabular-nums text-[#334155]">
                                {uf.questionCount > 0 ? uf.questionCount : '—'}
                              </td>
                              <td className="px-4 py-2.5 capitalize text-[#475569]">
                                {uf.subjectId ? getSubjectName(uf.subjectId) : '—'}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                                {new Date(uf.uploadedAt).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Recent Activities & Errors Feed */}
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-[#CBD5E1] bg-white p-4">
                    <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#0B1F3A] mb-3">
                      <Activity className="h-4 w-4 text-emerald-700" />
                      Recent Platform Activity ({activityLogs.length + auditLogs.length})
                    </h3>
                    <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                      {activityLogs.length === 0 && auditLogs.length === 0 ? (
                        <p className="text-xs text-[#64748B]">No recent activities logged yet.</p>
                      ) : (
                        [
                          ...activityLogs.slice(0, 15).map((l) => ({
                            id: l.id,
                            title: l.action.replace(/_/g, ' '),
                            note: l.note,
                            at: l.createdAt,
                            severity: l.severity,
                          })),
                          ...auditLogs.slice(0, 10).map((a) => ({
                            id: a.id,
                            title: a.action,
                            note: a.note,
                            at: a.createdAt,
                            severity: 'info' as const,
                          })),
                        ]
                          .sort((a, b) => b.at - a.at)
                          .slice(0, 15)
                          .map((item) => (
                            <div
                              key={item.id}
                              className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold capitalize text-[#0B1F3A]">
                                  {item.title}
                                </span>
                                <span className="text-[10px] font-mono text-[#64748B] tabular-nums">
                                  {new Date(item.at).toLocaleTimeString([], {
                                    hour: 'numeric',
                                    minute: '2-digit',
                                    second: '2-digit',
                                  })}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-[#475569]">{item.note}</p>
                            </div>
                          ))
                      )}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#CBD5E1] bg-white p-4">
                    <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#0B1F3A] mb-3">
                      <AlertTriangle className="h-4 w-4 text-red-600" />
                      Database &amp; Upload Errors ({errorLogs.length})
                    </h3>
                    <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                      {errorLogs.length === 0 ? (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
                          No database or upload errors reported.
                        </div>
                      ) : (
                        errorLogs.map((e) => (
                          <div
                            key={e.id}
                            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
                          >
                            <div className="flex items-center justify-between gap-2 font-bold">
                              <span>{e.action.replace(/_/g, ' ')}</span>
                              <span className="font-mono text-[10px]">
                                {new Date(e.createdAt).toLocaleString()}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px]">{e.note}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Primary Clickable KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => {
                setPayFilter('pending');
                setTab('payments');
              }}
              className="text-left rounded-xl border border-amber-300 bg-amber-50/70 p-4 transition hover:border-amber-500"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase text-amber-900">
                  Paid — Waiting for Verification
                </span>
                <Clock className="h-4 w-4 text-amber-700" />
              </div>
              <div className="mt-1 font-display text-3xl font-extrabold text-[#0B1F3A] tabular-nums">
                {pendingPayments.length}
              </div>
              <div className="mt-1 text-xs text-amber-900/90">
                Students who submitted payment proof and are waiting for you to verify &amp; unlock.
              </div>
              <div className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#0B1F3A]">
                Open Payments to Approve <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setPayFilter('approved');
                setTab('payments');
              }}
              className="text-left rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 transition hover:border-emerald-400"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase text-emerald-900">
                  Approved Payments (Unlocked)
                </span>
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              </div>
              <div className="mt-1 font-display text-3xl font-extrabold text-[#0B1F3A] tabular-nums">
                {approvedPayments.length}
                <span className="ml-2 text-xs font-semibold text-emerald-800">
                  ({activeUnlockedCount} active access)
                </span>
              </div>
              <div className="mt-1 text-xs text-emerald-900/90">
                Verified revenue collected: <strong className="font-mono">{formatNaira(revenue)}</strong>
              </div>
              <div className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#0B1F3A]">
                View Approved Students <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setPayFilter('unpaid');
                setTab('payments');
              }}
              className="text-left rounded-xl border border-[#CBD5E1] bg-white p-4 transition hover:border-[#0B1F3A]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase text-[#475569]">
                  Started — Not Paid Yet
                </span>
                <LockOpen className="h-4 w-4 text-[#64748B]" />
              </div>
              <div className="mt-1 font-display text-3xl font-extrabold text-[#0B1F3A] tabular-nums">
                {unpaidPayments.length}
              </div>
              <div className="mt-1 text-xs text-[#475569]">
                Students who opened bank details but have not uploaded transfer proof yet.
              </div>
              <div className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#0B1F3A]">
                Check Pending Claims <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTab('settings')}
              className="text-left rounded-xl border border-[#CBD5E1] bg-white p-4 transition hover:border-[#0B1F3A]"
            >
              <div className="text-[11px] font-bold uppercase text-[#64748B]">
                Registered Students
              </div>
              <div className="mt-1 font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                {students.length}
              </div>
              <div className="mt-1 text-xs text-[#475569]">
                Total student accounts signed up on TopicEdge UTME.
              </div>
            </button>

            <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 space-y-2">
              <div className="text-[11px] font-bold uppercase text-[#64748B]">
                Question Bank Loaded (Live)
              </div>
              <div className="font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                {verifiedTotal.toLocaleString()}{' '}
                <span className="text-xs font-semibold text-emerald-700">verified past</span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setQFilterSubj('all');
                    setQFilterTopic('all');
                    setQFilterDate('all');
                    setQFilterDiagram('all');
                    setQFilterSource('past_verified');
                    setQFilterStatus('approved');
                    setTab('questions');
                  }}
                  className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-emerald-900 hover:bg-emerald-100"
                >
                  Verified Past: {verifiedTotal.toLocaleString()}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQFilterSubj('all');
                    setQFilterTopic('all');
                    setQFilterDate('all');
                    setQFilterDiagram('all');
                    setQFilterSource('ai_possible');
                    setQFilterStatus('all');
                    setTab('questions');
                  }}
                  className="rounded-md border border-indigo-300 bg-indigo-50 px-2 py-0.5 text-indigo-900 hover:bg-indigo-100"
                >
                  AI Generated: {aiPossibleTotal.toLocaleString()}
                </button>
                {demoTotal > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setQFilterSubj('all');
                      setQFilterTopic('all');
                      setQFilterDate('all');
                      setQFilterDiagram('all');
                      setQFilterSource('demo_sample');
                      setQFilterStatus('all');
                      setTab('questions');
                    }}
                    className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-900 hover:bg-amber-100"
                  >
                    Demo: {demoTotal.toLocaleString()}
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setQFilterSubj('all');
                setQFilterTopic('all');
                setQFilterSource('all');
                setQFilterDate('all');
                setQFilterDiagram('all');
                setQFilterStatus('draft');
                setSelectedQIds([]);
                setQShowAll(true);
                setTab('questions');
              }}
              className="text-left rounded-xl border border-sky-200 bg-sky-50/70 p-4 transition hover:border-sky-400"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase text-sky-900">
                  Questions Awaiting Review
                </span>
                <HelpCircle className="h-4 w-4 text-sky-700" />
              </div>
              <div className="mt-1 font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                {draftQuestions.length}
              </div>
              <div className="mt-1 text-xs text-sky-900/90">
                Uploaded or AI-generated <strong>draft questions</strong> hidden from students until you approve them.
              </div>
            </button>
          </div>

          {/* Plain-English Explainer: What "Awaiting Review" Means */}
          <div className="rounded-2xl border border-[#CBD5E1] bg-[#F8FAFC] p-5">
            <h2 className="font-display text-base font-bold text-[#0B1F3A]">
              What does &ldquo;Awaiting Review&rdquo; mean?
            </h2>
            <div className="mt-3 grid gap-3 md:grid-cols-2 text-xs text-[#334155]">
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 space-y-1">
                <div className="font-bold text-[#0B1F3A]">
                  1. Payments Waiting for Verification ({pendingPayments.length})
                </div>
                <p>
                  These are students who transferred money to your Union Bank account (
                  <strong className="font-mono">{BANK_DETAILS.accountNumber}</strong>) and clicked
                  submit. Check your bank alert, then open the <strong>Payments</strong> tab and
                  click <strong>Approve &amp; Unlock</strong> to open their subject immediately.
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 space-y-1">
                <div className="font-bold text-[#0B1F3A]">
                  2. Draft Questions Awaiting Review ({draftQuestions.length})
                </div>
                <p>
                  These are new questions from <strong>Bulk Upload</strong> or the{' '}
                  <strong>AI Generator</strong> sitting in your private draft queue. Students
                  cannot see them until you check the answers inside{' '}
                  <strong>Questions → Draft</strong> and click <strong>Approve</strong>.
                </p>
              </div>
            </div>
          </div>

          {/* Quick Pending Payments Preview right on Overview */}
          {pendingPayments.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-white overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-5 py-3">
                <div className="font-display text-sm font-bold text-[#0B1F3A]">
                  New Payments Waiting for You to Verify &amp; Open ({pendingPayments.length})
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPayFilter('pending');
                    setTab('payments');
                  }}
                  className="rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-[#FDE047]"
                >
                  Open Full Payments Queue
                </button>
              </div>
              <div className="divide-y divide-[#E2E8F0]">
                {pendingPayments.slice(0, 3).map((p) => (
                  <div key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 text-xs">
                    <div>
                      <div className="font-bold text-[#0B1F3A]">
                        {p.studentName} · <span>{getPaymentSubjectsLabel(p)}</span> ({formatNaira(p.amount)})
                      </div>
                      <div className="text-[#475569]">
                        Sender: <strong>{p.senderAccountName || 'Not entered'}</strong> · Ref:{' '}
                        <span className="font-mono">{p.narration}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {(p.proofUrl || p.proofFileName) && (
                        <button
                          type="button"
                          onClick={() => openFullReceipt(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                        >
                          <Eye className="h-3.5 w-3.5" /> View Receipt
                        </button>
                      )}
                      {(p.proofUrl || p.proofFileName) && (
                        <button
                          type="button"
                          onClick={() => void handleSaveReceipt(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                        >
                          <Download className="h-3.5 w-3.5" /> Save
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPayFilter('pending');
                          setTab('payments');
                        }}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
                      >
                        Verify &amp; Unlock
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="border-b border-[#E2E8F0] px-5 py-3.5 font-display text-base font-bold text-[#0B1F3A]">
              Per-Subject Question Bank Progress (Target: 2,000 Authentic Questions Each)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F6F8FB] text-xs uppercase text-[#475569]">
                  <tr>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3">Verified Past</th>
                    <th className="px-4 py-3">Sample Demo</th>
                    <th className="px-4 py-3">AI Possible (Target 200)</th>
                    <th className="px-4 py-3">Draft Review</th>
                    <th className="px-4 py-3">Remaining to 2,000</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                  {subjects.map((s) => {
                    const st = computeSubjectStats(s.id, questions, s.targetQuestions);
                    return (
                      <tr key={s.id}>
                        <td className="px-4 py-3 font-sans font-bold text-[#0B1F3A]">{s.name}</td>
                        <td className="px-4 py-3 font-bold text-emerald-700">{st.verifiedPastCount}</td>
                        <td className="px-4 py-3 text-sky-700">{st.demoSampleCount}</td>
                        <td className="px-4 py-3 text-amber-700">
                          {st.possibleCount} / {st.possibleTarget}
                          <span className="ml-1.5 text-[10px] text-[#64748B]">
                            ({st.possibleFreeCount} free · {st.possibleLockedCount} locked)
                          </span>
                          {s.id === 'english' && st.jambNovelCount > 0 && (
                            <div className="mt-0.5 text-[10px] font-sans font-bold text-[#0B1F3A]">
                              + {st.jambNovelCount.toLocaleString()} JAMB Novel
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">{st.pendingReviewCount}</td>
                        <td className="px-4 py-3 text-[#475569]">{st.remainingToTarget.toLocaleString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* PAYMENTS */}
      {tab === 'payments' && (
        <div className="mt-6 space-y-5">
          {actionBanner && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                {actionBanner}
              </span>
              <button
                type="button"
                onClick={() => setActionBanner('')}
                className="text-emerald-800 hover:text-emerald-950"
                aria-label="Dismiss message"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* How & Where to Open Subject Access Guide */}
          <div className="rounded-2xl border border-[#CBD5E1] bg-[#0B1F3A] p-5 text-white">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#FDE047]">
                  How to Verify a Transfer &amp; Unlock a Student&rsquo;s Subject
                </h2>
                <p className="mt-1 text-xs text-slate-200">
                  Receiving Account: <strong>{BANK_DETAILS.bankName}</strong> ·{' '}
                  <strong className="font-mono">{BANK_DETAILS.accountNumber}</strong> ·{' '}
                  {BANK_DETAILS.accountName}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="rounded-xl bg-white/10 px-4 py-2.5 text-right">
                  <div className="text-[10px] font-bold uppercase text-slate-300">Verified Revenue</div>
                  <div className="font-display text-xl font-extrabold text-[#FDE047] tabular-nums">
                    {formatNaira(revenue)}
                  </div>
                </div>
                {onResetAllPayments && (payments.length > 0 || activeUnlockedCount > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setResetConfirmText('');
                      setResetIncludeUnlocks(true);
                      setResetModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-300/60 bg-red-600/20 px-3.5 py-2.5 text-xs font-bold text-red-100 hover:bg-red-600/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Reset Test Records
                  </button>
                )}
              </div>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-3 text-xs">
              <div className="rounded-xl bg-white/10 p-3">
                <div className="font-bold text-[#FDE047]">Step 1: Confirm Bank Alert</div>
                <div className="mt-0.5 text-slate-200">
                  Match the student&rsquo;s <strong>Sender Account Name</strong> and{' '}
                  <strong>Narration</strong> below against your Union Bank alert.
                </div>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <div className="font-bold text-[#FDE047]">Step 2: Click &ldquo;Approve &amp; Unlock&rdquo;</div>
                <div className="mt-0.5 text-slate-200">
                  Press the green button on the student&rsquo;s payment card below (or use Quick
                  Manual Unlock if they sent proof only on WhatsApp).
                </div>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <div className="font-bold text-[#FDE047]">Step 3: Instant UTME Season Access</div>
                <div className="mt-0.5 text-slate-200">
                  Every selected subject&rsquo;s topics and AI Possible Questions open immediately on
                  their account for one UTME Season (12 months, non-renewing).
                </div>
              </div>
            </div>
          </div>

          {/* Clickable Payment Status Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { id: 'all', label: 'All Records', count: payments.length, tone: 'border-[#CBD5E1] bg-white text-[#0B1F3A]' },
              {
                id: 'pending',
                label: 'Awaiting Verification',
                count: pendingPayments.length,
                tone: 'border-amber-300 bg-amber-50 text-amber-900',
              },
              {
                id: 'approved',
                label: 'Approved (Unlocked)',
                count: approvedPayments.length,
                tone: 'border-emerald-200 bg-emerald-50 text-emerald-900',
              },
              {
                id: 'unpaid',
                label: 'Started / Not Paid',
                count: unpaidPayments.length,
                tone: 'border-slate-200 bg-slate-50 text-slate-800',
              },
              {
                id: 'closed',
                label: 'Rejected / Expired',
                count: closedPayments.length,
                tone: 'border-red-200 bg-red-50 text-red-800',
              },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPayFilter(item.id as PaymentFilter)}
                className={`rounded-xl border p-3.5 text-left transition ${item.tone} ${
                  payFilter === item.id ? 'ring-2 ring-[#0B1F3A]' : 'hover:opacity-90'
                }`}
              >
                <div className="text-[11px] font-bold uppercase">{item.label}</div>
                <div className="mt-1 font-display text-2xl font-extrabold tabular-nums">
                  {item.count}
                </div>
              </button>
            ))}
          </div>

          {/* Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
              <input
                type="text"
                value={paySearch}
                onChange={(e) => setPaySearch(e.target.value)}
                placeholder="Search by student name, email, code, sender name, ref, or subject..."
                className="w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-3 py-2 text-xs text-[#0B1F3A]"
              />
            </div>
            <div className="text-xs font-semibold text-[#64748B]">
              Showing {filteredPayments.length} of {payments.length} payment records
            </div>
          </div>

          {/* Payment Cards */}
          {filteredPayments.length === 0 ? (
            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-10 text-center text-sm text-[#64748B]">
              {payments.length === 0
                ? 'No student payment records yet. When students click Unlock on a subject, their details and transfer proof will appear here.'
                : 'No payment records match this filter/search.'}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPayments.map((p) => {
                const pIds = getPaymentSubjectIds(p);
                const subjLabel = getPaymentSubjectsLabel(p);
                const subjShortAction = pIds.length > 1 ? `${pIds.length} Subjects` : subjLabel;
                const ent = getStudentEntitlement(p.studentId, pIds[0]);
                const isOpen = pIds.every((id) => isEntitlementActive(getStudentEntitlement(p.studentId, id), nowMs));
                const waUrl = buildStudentWhatsAppUrl(p);
                const statusBadge =
                  p.status === 'approved'
                    ? isOpen
                      ? { label: 'Approved · Access Open', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' }
                      : { label: 'Approved · Needs Re-sync', cls: 'bg-amber-100 text-amber-900 border-amber-300' }
                    : p.status === 'proof_submitted' || p.status === 'under_review'
                    ? { label: 'Awaiting Verification', cls: 'bg-amber-100 text-amber-900 border-amber-300' }
                    : p.status === 'awaiting_payment'
                    ? { label: 'SEEN', cls: 'bg-amber-300 text-[#0B1F3A] border-amber-400 font-extrabold' }
                    : p.status === 'rejected'
                    ? { label: 'Rejected', cls: 'bg-red-100 text-red-800 border-red-200' }
                    : { label: 'Expired', cls: 'bg-slate-200 text-slate-700 border-slate-300' };

                return (
                  <div
                    key={p.id}
                    className={`rounded-2xl border bg-white p-4 sm:p-5 space-y-3 ${
                      p.status === 'proof_submitted' || p.status === 'under_review'
                        ? 'border-amber-300 ring-1 ring-amber-200'
                        : 'border-[#CBD5E1]'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-base font-bold text-[#0B1F3A]">
                            {p.studentName}
                          </span>
                          <span className="rounded bg-[#EEF2F7] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0B1F3A]">
                            {p.studentCode || 'NO CODE'}
                          </span>
                          <span className={`rounded border px-2 py-0.5 text-[11px] font-bold ${statusBadge.cls}`}>
                            {statusBadge.label}
                          </span>
                          {pIds.length > 1 && (
                            <span className="rounded bg-[#FEF9C3] px-2 py-0.5 text-[11px] font-bold text-[#0B1F3A]">
                              {pIds.length}-Subject Bundle
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569]">
                          <span>{p.studentEmail}</span>
                          {p.studentWhatsapp && (
                            <span className="font-mono">WhatsApp: {p.studentWhatsapp}</span>
                          )}
                          <span>
                            {p.submittedAt ? 'Submitted' : 'Started'}:{' '}
                            {new Date(p.submittedAt || p.createdAt).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 md:text-right shrink-0">
                        <div>
                          <div className="text-xs font-bold uppercase text-[#64748B]">
                            {pIds.length > 1 ? 'Subjects to Unlock' : 'Subject to Unlock'}
                          </div>
                          <div className="font-display text-sm sm:text-base font-extrabold text-[#0B1F3A]">
                            {subjLabel} · <span className="font-mono">{formatNaira(p.amount)}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Verification Details Grid */}
                    <div className="grid gap-2.5 sm:grid-cols-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                      <div>
                        <div className="text-[10px] font-bold uppercase text-[#64748B]">
                          Sender Bank Account Name
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-bold text-[#0B1F3A]">
                          <span className="truncate">{p.senderAccountName || 'Not submitted yet'}</span>
                          {p.senderAccountName && (
                            <button
                              type="button"
                              onClick={() => copyText(p.senderAccountName, `${p.id}-sender`)}
                              className="shrink-0 text-[#475569] hover:text-[#0B1F3A]"
                              title="Copy sender name"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {copiedKey === `${p.id}-sender` && (
                            <span className="text-[10px] text-emerald-700">Copied</span>
                          )}
                        </div>
                      </div>

                      <div>
                        <div className="text-[10px] font-bold uppercase text-[#64748B]">
                          Payment Narration / Ref
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono font-semibold text-[#0B1F3A]">
                          <span className="truncate">{p.narration || '—'}</span>
                          {p.narration && (
                            <button
                              type="button"
                              onClick={() => copyText(p.narration, `${p.id}-ref`)}
                              className="shrink-0 text-[#475569] hover:text-[#0B1F3A]"
                              title="Copy narration"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {copiedKey === `${p.id}-ref` && (
                            <span className="text-[10px] font-sans text-emerald-700">Copied</span>
                          )}
                        </div>
                      </div>

                      <div>
                        <div className="text-[10px] font-bold uppercase text-[#64748B]">
                          Transaction ID &amp; Receipt
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[#0B1F3A]">
                            {p.transactionRef || 'No Ref ID'}
                          </span>
                          {p.proofUrl || p.proofFileName ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {p.proofUrl ? (
                                <button
                                  type="button"
                                  onClick={() => openFullReceipt(p)}
                                  className="group relative h-10 w-10 shrink-0 overflow-hidden rounded-md border border-[#CBD5E1] bg-white hover:border-[#0B1F3A]"
                                  title="Click to open clear full-size receipt"
                                >
                                  <img
                                    src={p.proofUrl}
                                    alt={`Receipt from ${p.studentName}`}
                                    loading="lazy"
                                    decoding="async"
                                    className="h-full w-full object-cover transition group-hover:scale-105"
                                  />
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => openFullReceipt(p)}
                                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                              >
                                <Maximize2 className="h-3 w-3" />{' '}
                                {loadingProofId === p.id ? 'Loading...' : 'Clear View'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openProofDetails(p)}
                                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                              >
                                <Eye className="h-3 w-3" /> Details
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveReceipt(p)}
                                className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                              >
                                <Download className="h-3 w-3" /> Save
                              </button>
                            </div>
                          ) : (
                            <span className="text-[#94A3B8]">No screenshot</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {p.rejectionReason && p.status === 'rejected' && (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                        <strong>Rejection note:</strong> {p.rejectionReason}
                      </div>
                    )}
                    {(p.studentId === 'guest' || p.studentId.startsWith('local-')) && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                        <strong>Note:</strong> This payment was created before the student signed
                        in with Google. If it matches their Google email, Re-sync automatically
                        unlocks their Google account too — or click <strong>All 5</strong> beside
                        their name in Students.
                      </div>
                    )}

                    {/* Action Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {isOpen && ent && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-semibold text-emerald-800">
                            <LockOpen className="h-3.5 w-3.5" />
                            Unlocked until {new Date(ent.expiresAt).toLocaleDateString()}
                          </span>
                        )}
                        {p.reviewedBy && (
                          <span className="text-[11px] text-[#64748B]">
                            Reviewed by {p.reviewedBy}
                            {p.reviewedAt ? ` · ${new Date(p.reviewedAt).toLocaleString()}` : ''}
                          </span>
                        )}
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3.5 w-3.5" /> WhatsApp Student
                          </a>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {p.status === 'approved' ? (
                          <>
                            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Approved
                            </span>
                            <button
                              type="button"
                              disabled={approvingPaymentId === p.id}
                              onClick={() => void triggerApprovePayment(p)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
                            >
                              {approvingPaymentId === p.id
                                ? 'Syncing...'
                                : isOpen
                                ? `Re-sync / Renew ${subjShortAction}`
                                : `Unlock ${subjShortAction}`}
                            </button>
                          </>
                        ) : p.status === 'rejected' ? (
                          <>
                            <span className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white">
                              <XCircle className="h-3.5 w-3.5" /> Rejected
                            </span>
                            <button
                              type="button"
                              disabled={approvingPaymentId === p.id}
                              onClick={() => void triggerApprovePayment(p)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />{' '}
                              {approvingPaymentId === p.id ? 'Unlocking...' : 'Approve Instead'}
                            </button>
                          </>
                        ) : p.status === 'awaiting_payment' ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-300 px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wide text-[#0B1F3A]">
                            SEEN
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={approvingPaymentId === p.id}
                              onClick={() => void triggerApprovePayment(p)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />{' '}
                              {approvingPaymentId === p.id
                                ? 'Unlocking...'
                                : `Approve & Unlock ${subjShortAction}`}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(p);
                                setRejectReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700"
                            >
                              <XCircle className="h-3.5 w-3.5" /> Reject
                            </button>
                          </>
                        )}
                        {onDeletePayment && (
                          <button
                            type="button"
                            disabled={deletingPaymentId === p.id}
                            onClick={() => setDeleteTarget(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
                            title="Delete this payment record"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Direct Manual Unlock Card (for WhatsApp / direct transfers) */}
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 space-y-3">
            <div>
              <h3 className="inline-flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
                <LockOpen className="h-4 w-4 text-emerald-700" />
                Manual Unlock (If Student Sent Proof on WhatsApp)
              </h3>
              <p className="mt-0.5 text-xs text-[#475569]">
                Pick a registered student and the subject they paid for to unlock it immediately
                for 1 UTME Season (non-renewing).
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              <select
                value={manualStudentId}
                onChange={(e) => setManualStudentId(e.target.value)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A]"
              >
                <option value="">Select student...</option>
                {students.map((st) => (
                  <option key={st.uid} value={st.uid}>
                    {st.fullName} ({st.email})
                  </option>
                ))}
              </select>
              <select
                value={manualSubjectId}
                onChange={(e) => setManualSubjectId(e.target.value as SubjectId)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A]"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} ({formatAccessLabel(sub.accessDays)})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={manualNote}
                onChange={(e) => setManualNote(e.target.value)}
                placeholder="Optional note / transfer ref"
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0B1F3A]"
              />
              <button
                type="button"
                disabled={!manualStudentId}
                onClick={handleManualUnlockSubmit}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] disabled:opacity-40"
              >
                <LockOpen className="h-3.5 w-3.5" /> Unlock {getSubjectName(manualSubjectId)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOPICS */}
      {tab === 'topics' && (
        <div className="mt-6 space-y-6">
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5">
            <h2 className="font-display text-lg font-bold text-[#0B1F3A]">Add Syllabus Topic</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <select
                value={topicSubj}
                onChange={(e) => setTopicSubj(e.target.value as SubjectId)}
                className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <input
                placeholder="Topic name"
                value={topicName}
                onChange={(e) => setTopicName(e.target.value)}
                className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
              />
              <input
                placeholder="Description"
                value={topicDesc}
                onChange={(e) => setTopicDesc(e.target.value)}
                className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
              />
              <input
                placeholder="Subtopics (comma separated)"
                value={topicSubtopics}
                onChange={(e) => setTopicSubtopics(e.target.value)}
                className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (!topicName.trim()) return;
                onUpsertTopic({
                  id: `${topicSubj}-${topicName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
                  subjectId: topicSubj,
                  name: topicName.trim(),
                  description: topicDesc.trim() || 'Official UTME syllabus topic.',
                  subtopics: topicSubtopics
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                  order: topics.filter((t) => t.subjectId === topicSubj).length + 1,
                  isFree: false,
                });
                setTopicName('');
                setTopicDesc('');
                setTopicSubtopics('');
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047]"
            >
              <Plus className="h-3.5 w-3.5" /> Add Topic
            </button>
          </div>

          <div className="rounded-2xl border border-[#CBD5E1] bg-white overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F6F8FB] text-xs uppercase text-[#475569]">
                <tr>
                  <th className="px-4 py-2.5">Subject</th>
                  <th className="px-4 py-2.5">Topic</th>
                  <th className="px-4 py-2.5">Subtopics</th>
                  <th className="px-4 py-2.5">Free Starter Toggle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {topics.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-2.5 capitalize text-xs font-semibold text-[#64748B]">
                      {t.subjectId}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-[#0B1F3A]">{t.name}</td>
                    <td className="px-4 py-2.5 text-xs text-[#475569]">{t.subtopics.length}</td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => onUpsertTopic({ ...t, isFree: !t.isFree })}
                        className={`rounded px-2.5 py-1 text-xs font-bold border ${
                          t.isFree
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        {t.isFree ? 'Free Starter' : 'Paid'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* STUDENTS MANAGEMENT TAB */}
      {tab === 'students' && (() => {
        const q = studentSearch.trim().toLowerCase();
        const filteredStudents = [...studentAccounts]
          .filter((s) =>
            !q
              ? true
              : s.fullName.toLowerCase().includes(q) ||
                s.email.toLowerCase().includes(q) ||
                (s.whatsapp || '').toLowerCase().includes(q) ||
                (s.studentCode || '').toLowerCase().includes(q)
          )
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        return (
          <div className="mt-6 space-y-4">
            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                    Registered Students ({filteredStudents.length})
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Search students by name, email, WhatsApp number, or ID. Inspect practice attempts,
                    competition scores, and unlocked subjects.
                  </p>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search name, email, or phone..."
                    className="w-full rounded-lg border border-[#CBD5E1] py-2 pl-9 pr-3 text-xs focus:border-[#0B1F3A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[10px] font-bold uppercase text-[#64748B] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Email &amp; WhatsApp</th>
                      <th className="px-4 py-3">Registered On</th>
                      <th className="px-4 py-3">Unlocked</th>
                      <th className="px-4 py-3">Attempts / Comp</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredStudents.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[#64748B]">
                          No matching students found.
                        </td>
                      </tr>
                    ) : (
                      filteredStudents.map((st) => {
                        const stEmail = (st.email || '').trim().toLowerCase();
                        const unlocked = entitlements.filter(
                          (e) =>
                            isEntitlementActive(e, Date.now()) &&
                            (e.studentId === st.uid ||
                              (Boolean(stEmail) &&
                                studentAccounts.some(
                                  (acc) =>
                                    acc.uid === e.studentId &&
                                    (acc.email || '').trim().toLowerCase() === stEmail
                                )))
                        );
                        const hasApprovedPayment = approvedPayments.some(
                          (p) =>
                            p.studentId === st.uid ||
                            (Boolean(stEmail) &&
                              (p.studentEmail || '').trim().toLowerCase() === stEmail)
                        );
                        const isApprovedOrPaid = unlocked.length > 0 || hasApprovedPayment;
                        const stAttempts = allAttempts.filter((a) => a.studentId === st.uid);
                        const stComps = allCompScores.filter((c) => c.uid === st.uid);
                        return (
                          <tr key={st.uid} className="hover:bg-[#F8FAFC]">
                            <td className="px-4 py-3">
                              <div className="font-bold text-[#0B1F3A]">{st.fullName}</div>
                              <div className="font-mono text-[10px] text-[#64748B]">
                                {st.studentCode}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="text-[#334155]">{st.email}</div>
                              <div className="font-mono text-[11px] text-[#64748B]">
                                {st.whatsapp || '—'}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-[#475569] whitespace-nowrap tabular-nums">
                              {st.createdAt
                                ? new Date(st.createdAt).toLocaleString('en-NG', {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                    hour: 'numeric',
                                    minute: '2-digit',
                                    second: '2-digit',
                                    hour12: true,
                                  })
                                : '—'}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                  isApprovedOrPaid
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : 'bg-amber-100 text-amber-900'
                                }`}
                              >
                                {isApprovedOrPaid
                                  ? unlocked.length > 0
                                    ? `Approved · ${unlocked.length} Subject${unlocked.length === 1 ? '' : 's'}`
                                    : 'Approved'
                                  : 'Unpaid'}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-[#334155]">
                              {stAttempts.length} CBT · {stComps.length} Comp
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => setSelectedStudentProfile(st)}
                                className="rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-[11px] font-bold text-[#FDE047] hover:bg-[#132E54]"
                              >
                                View Profile
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* QUESTIONS */}
      {tab === 'questions' && (
        <div className="mt-6 space-y-4">
          {/* Separate Source Category Tabs + Status Tabs */}
          {(() => {
            const scopedBySubj = questions.filter(
              (q) => qFilterSubj === 'all' || q.subjectId === qFilterSubj
            );
            const verifiedSrcCnt = scopedBySubj.filter((q) => q.sourceType === 'past_verified').length;
            const aiSrcCnt = scopedBySubj.filter((q) => q.sourceType === 'ai_possible').length;
            const demoSrcCnt = scopedBySubj.filter((q) => q.sourceType === 'demo_sample').length;

            const sourceTabsList: Array<{
              key: SourceType | 'all';
              label: string;
              sub: string;
              count: number;
              activeCls: string;
              idleCls: string;
            }> = [
              {
                key: 'all',
                label: 'All Questions',
                sub: 'Everything combined',
                count: scopedBySubj.length,
                activeCls: 'border-[#0B1F3A] bg-[#0B1F3A] text-[#FDE047] shadow-sm',
                idleCls: 'border-[#CBD5E1] bg-white text-[#0B1F3A] hover:bg-[#F8FAFC]',
              },
              {
                key: 'past_verified',
                label: 'Verified Past Questions',
                sub: 'Your uploaded past exams',
                count: verifiedSrcCnt,
                activeCls: 'border-emerald-700 bg-emerald-600 text-white shadow-sm',
                idleCls: 'border-emerald-300 bg-emerald-50/70 text-emerald-950 hover:bg-emerald-100',
              },
              {
                key: 'ai_possible',
                label: 'AI Generated',
                sub: 'AI possible practice set',
                count: aiSrcCnt,
                activeCls: 'border-indigo-700 bg-indigo-600 text-white shadow-sm',
                idleCls: 'border-indigo-300 bg-indigo-50/70 text-indigo-950 hover:bg-indigo-100',
              },
              {
                key: 'demo_sample',
                label: 'Demo / Sample',
                sub: 'Sample test items',
                count: demoSrcCnt,
                activeCls: 'border-amber-600 bg-amber-500 text-[#0B1F3A] shadow-sm',
                idleCls: 'border-amber-300 bg-amber-50/70 text-amber-950 hover:bg-amber-100',
              },
            ];

            const scopedBySubjAndSource = scopedBySubj.filter(
              (q) => qFilterSource === 'all' || q.sourceType === qFilterSource
            );
            const allCnt = scopedBySubjAndSource.length;
            const draftCnt = scopedBySubjAndSource.filter((q) => q.status === 'draft').length;
            const approvedCnt = scopedBySubjAndSource.filter((q) => q.status === 'approved').length;
            const rejectedCnt = scopedBySubjAndSource.filter((q) => q.status === 'rejected').length;
            const tabsList: Array<{ key: QuestionStatus | 'all'; label: string; count: number; cls: string }> = [
              { key: 'all', label: 'All Statuses', count: allCnt, cls: 'bg-[#0B1F3A] text-[#FDE047]' },
              { key: 'draft', label: 'Question Drafts', count: draftCnt, cls: 'bg-amber-500 text-[#0B1F3A]' },
              { key: 'approved', label: 'Approved (Live)', count: approvedCnt, cls: 'bg-emerald-600 text-white' },
              { key: 'rejected', label: 'Rejected', count: rejectedCnt, cls: 'bg-red-600 text-white' },
            ];
            return (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {sourceTabsList.map((src) => {
                    const active = qFilterSource === src.key;
                    return (
                      <button
                        key={src.key}
                        type="button"
                        onClick={() => {
                          setQFilterSource(src.key);
                          setSelectedQIds([]);
                          setConfirmDeleteBatch(null);
                          setConfirmDeleteDrafts(false);
                          setConfirmApproveDrafts(false);
                        }}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition ${
                          active ? src.activeCls : src.idleCls
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-extrabold">{src.label}</div>
                          <div
                            className={`truncate text-[10px] font-medium ${
                              active ? 'opacity-85' : 'text-[#64748B]'
                            }`}
                          >
                            {src.sub}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums ${
                            active ? 'bg-black/15 text-current' : 'bg-white text-[#0B1F3A] border border-black/10'
                          }`}
                        >
                          {src.count.toLocaleString()}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CBD5E1] bg-white p-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {tabsList.map((st) => {
                      const active = qFilterStatus === st.key;
                      return (
                        <button
                          key={st.key}
                          type="button"
                          onClick={() => {
                            setQFilterStatus(st.key);
                            setSelectedQIds([]);
                            setConfirmDeleteBatch(null);
                            setConfirmDeleteDrafts(false);
                            setConfirmApproveDrafts(false);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            active
                              ? st.cls
                              : 'bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]'
                          }`}
                        >
                          <span>{st.label}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                              active ? 'bg-black/15 text-current' : 'bg-white text-[#0B1F3A]'
                            }`}
                          >
                            {st.count.toLocaleString()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                <button
                  type="button"
                  onClick={() => setExportPanelOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                >
                  <Database className="h-3.5 w-3.5 text-[#D4A017]" />
                  {exportPanelOpen ? 'Hide Export' : 'Export / Back Up'}
                </button>
                </div>
              </div>
            );
          })()}

          {/* Admin Question Bank Export & Backup (Collapsible so questions stay right at the top) */}
          {exportPanelOpen && (
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#0B1F3A]">
                  <Database className="h-4 w-4 text-[#D4A017]" />
                  Export &amp; Back Up Question Bank (Supabase Cloud)
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  Export all questions, a single subject, or a single topic in CSV or JSON format,
                  including options A–D, answers, explanations, metadata, and image references.
                </p>
              </div>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <select
                value={exportScope}
                onChange={(e) => setExportScope(e.target.value as 'all' | 'subject' | 'topic')}
                className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold"
              >
                <option value="all">All Questions</option>
                <option value="subject">Single Subject</option>
                <option value="topic">Single Topic</option>
              </select>
              {exportScope !== 'all' && (
                <select
                  value={exportSubject}
                  onChange={(e) => {
                    const nextSubj = e.target.value as SubjectId;
                    setExportSubject(nextSubj);
                    const firstT = topics.find((t) => t.subjectId === nextSubj);
                    setExportTopicId(firstT?.id || '');
                  }}
                  className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              {exportScope === 'topic' && (
                <select
                  value={exportTopicId}
                  onChange={(e) => setExportTopicId(e.target.value)}
                  className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold"
                >
                  {topics
                    .filter((t) => t.subjectId === exportSubject)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              )}
              <select
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as 'json' | 'csv')}
                className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold"
              >
                <option value="csv">CSV Spreadsheet</option>
                <option value="json">JSON Backup</option>
              </select>
              <button
                type="button"
                disabled={exportBusy}
                onClick={async () => {
                  setExportBusy(true);
                  setExportNotice('');
                  try {
                    const sourceList = isSupabaseConfigured
                      ? await supabaseFetchAllQuestions()
                      : questions;
                    const pool = sourceList.length > 0 ? sourceList : questions;
                    const filtered = pool.filter((q) => {
                      if (exportScope === 'subject') return q.subjectId === exportSubject;
                      if (exportScope === 'topic')
                        return (
                          q.subjectId === exportSubject &&
                          (!exportTopicId || q.topicId === exportTopicId)
                        );
                      return true;
                    });
                    if (filtered.length === 0) {
                      setExportNotice('No questions found for that selection.');
                      return;
                    }
                    const stamp = new Date().toISOString().slice(0, 10);
                    const fileSlug = `TopicEdge_${exportScope}_${stamp}`;
                    if (exportFormat === 'json') {
                      const blob = new Blob([JSON.stringify(filtered, null, 2)], {
                        type: 'application/json',
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${fileSlug}.json`;
                      a.click();
                      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
                    } else {
                      const headers = [
                        'id',
                        'subjectId',
                        'topicId',
                        'subtopic',
                        'text',
                        'optionA',
                        'optionB',
                        'optionC',
                        'optionD',
                        'correctAnswer',
                        'explanation',
                        'examYear',
                        'sourceType',
                        'difficulty',
                        'status',
                        'imageUrl',
                        'createdAt',
                      ];
                      const esc = (v: unknown) =>
                        `"${String(v ?? '').replace(/"/g, '""')}"`;
                      const rows = filtered.map((q) =>
                        [
                          q.id,
                          q.subjectId,
                          q.topicId,
                          q.subtopic,
                          q.text,
                          q.options?.A || '',
                          q.options?.B || '',
                          q.options?.C || '',
                          q.options?.D || '',
                          q.correctAnswer,
                          q.explanation,
                          q.examYear ?? '',
                          q.sourceType,
                          q.difficulty,
                          q.status,
                          q.imageUrl || '',
                          q.createdAt ? new Date(q.createdAt).toISOString() : '',
                        ]
                          .map(esc)
                          .join(',')
                      );
                      const csv = [headers.join(','), ...rows].join('\n');
                      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${fileSlug}.csv`;
                      a.click();
                      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
                    }
                    setExportNotice(
                      `Exported ${filtered.length} question(s) as ${exportFormat.toUpperCase()} (${fileSlug}.${exportFormat}).`
                    );
                  } catch {
                    setExportNotice('Could not export questions right now. Please try again.');
                  } finally {
                    setExportBusy(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
              >
                {exportBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Export Questions
              </button>
            </div>
            {exportNotice && (
              <div className="text-xs font-semibold text-emerald-800">{exportNotice}</div>
            )}
          </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <select
                value={qFilterSubj}
                onChange={(e) => {
                  setQFilterSubj(e.target.value as SubjectId | 'all');
                  setQFilterTopic('all');
                  setSelectedQIds([]);
                  setConfirmDeleteBatch(null);
                  setConfirmDeleteDrafts(false);
                  setConfirmApproveDrafts(false);
                }}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="all">All Subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={qFilterTopic}
                onChange={(e) => {
                  setQFilterTopic(e.target.value);
                  setSelectedQIds([]);
                  setConfirmDeleteBatch(null);
                  setConfirmDeleteDrafts(false);
                  setConfirmApproveDrafts(false);
                }}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold max-w-[240px]"
              >
                <option value="all">All Topics</option>
                {topics
                  .filter((t) => qFilterSubj === 'all' || t.subjectId === qFilterSubj)
                  .sort((a, b) => a.order - b.order)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {qFilterSubj === 'all' ? `${getSubjectName(t.subjectId)} · ` : ''}
                      {t.order}. {t.name}
                    </option>
                  ))}
              </select>
              <select
                value={qFilterStatus}
                onChange={(e) => {
                  setQFilterStatus(e.target.value as QuestionStatus | 'all');
                  setSelectedQIds([]);
                  setConfirmDeleteBatch(null);
                  setConfirmDeleteDrafts(false);
                  setConfirmApproveDrafts(false);
                }}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="all">All Statuses</option>
                <option value="draft">Draft (Awaiting Review)</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
              <select
                value={qFilterDate}
                onChange={(e) => {
                  setQFilterDate(e.target.value as UploadDateBucket | 'all');
                  setSelectedQIds([]);
                  setConfirmDeleteBatch(null);
                  setConfirmDeleteDrafts(false);
                  setConfirmApproveDrafts(false);
                }}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold"
                aria-label="Filter by upload date"
              >
                <option value="all">All Upload Dates</option>
                <option value="today">Uploaded Today</option>
                <option value="yesterday">Uploaded Yesterday</option>
                <option value="week">Last 7 Days</option>
                <option value="earlier">Earlier</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setQFilterDiagram((v) => (v === 'missing' ? 'all' : 'missing'));
                  setSelectedQIds([]);
                  setConfirmDeleteBatch(null);
                }}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold transition ${
                  qFilterDiagram === 'missing'
                    ? 'border-emerald-700 bg-emerald-600 text-white shadow-sm'
                    : 'border-emerald-400 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    qFilterDiagram === 'missing' ? 'bg-[#FDE047]' : 'bg-emerald-500 animate-pulse'
                  }`}
                />
                Diagram Required · Not Added ({missingDiagramInScopeCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setQFilterDiagram((v) => (v === 'added' ? 'all' : 'added'));
                  setSelectedQIds([]);
                  setConfirmDeleteBatch(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition ${
                  qFilterDiagram === 'added'
                    ? 'border-teal-700 bg-teal-600 text-white shadow-sm'
                    : 'border-teal-300 bg-teal-50 text-teal-900 hover:bg-teal-100'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Diagram Added ({diagramAddedInScopeCount})
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={scanningDiagramsBusy}
                onClick={() => void handleScanMissingDiagrams()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500 bg-white px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60"
              >
                <Wand2 className={`h-3.5 w-3.5 ${scanningDiagramsBusy ? 'animate-pulse' : ''}`} />
                {scanningDiagramsBusy
                  ? `Scanning… ${scanningDiagramsElapsedSec > 0 ? `${scanningDiagramsElapsedSec}s · ` : ''}${scanningDiagramsProgress}`
                  : 'AI Scan Missing Diagrams'}
              </button>
              {filteredQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const subjLabel =
                      qFilterSubj === 'all' ? 'All Subjects' : getSubjectName(qFilterSubj);
                    const statusLabel =
                      qFilterStatus === 'all' ? 'All Statuses' : qFilterStatus;
                    downloadQuestionsPdf({
                      title: `${subjLabel} — Question Bank`,
                      subtitle: `${filteredQuestions.length} question(s) · Filter: ${statusLabel} · Exported ${new Date().toLocaleDateString()}`,
                      questions: filteredQuestions,
                      topics,
                      filenameSlug: `${qFilterSubj}_${qFilterStatus}_questions`,
                    });
                    setQActionMsg(`Downloaded ${filteredQuestions.length} question(s) as PDF.`);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#F6F8FB]"
                >
                  <FileText className="h-3.5 w-3.5" /> Download PDF
                </button>
              )}
              {filteredMissingExpQs.length > 0 && (
                <button
                  type="button"
                  disabled={generatingExpBusy}
                  onClick={() => void handleGenerateExplanationsForList(filteredMissingExpQs)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-[#EEF2F7] px-3 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#E2E8F0] disabled:opacity-60"
                >
                  <Sparkles className={`h-3.5 w-3.5 ${generatingExpBusy ? 'animate-pulse' : ''}`} />
                  {generatingExpBusy
                    ? `Writing summaries… ${generatingExpProgress}`
                    : `Add ${filteredMissingExpQs.length} Summary Explanation${filteredMissingExpQs.length === 1 ? '' : 's'}`}
                </button>
              )}
              {filteredDraftIds.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteBatch(null);
                      setConfirmDeleteDrafts(false);
                      setApproveAllScope('filtered');
                      setConfirmApproveDrafts(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400 bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve {filteredDraftIds.length} Draft
                    {filteredDraftIds.length === 1 ? '' : 's'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteBatch(null);
                      setConfirmApproveDrafts(false);
                      setConfirmDeleteDrafts(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete {filteredDraftIds.length} Draft
                    {filteredDraftIds.length === 1 ? '' : 's'}
                  </button>
                </>
              )}
              {allUnapprovedIds.length > filteredDraftIds.length && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteBatch(null);
                    setConfirmDeleteDrafts(false);
                    setApproveAllScope('all');
                    setConfirmApproveDrafts(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                  title="Approve every unapproved question across all subjects, topics, and filters"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve ALL {allUnapprovedIds.length} Unapproved
                </button>
              )}
              {onClearNonAiQuestions &&
                questions.some((q) => q.sourceType !== 'ai_possible') && (
                  <button
                    type="button"
                    disabled={clearingNonAiBusy}
                    onClick={() => {
                      setConfirmDeleteBatch(null);
                      setConfirmApproveDrafts(false);
                      setConfirmDeleteDrafts(false);
                      setConfirmClearNonAi(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete All Non-AI (
                    {questions.filter((q) => q.sourceType !== 'ai_possible').length.toLocaleString()})
                  </button>
                )}
              <button
                type="button"
                onClick={() => setQFormOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047]"
              >
                <Plus className="h-3.5 w-3.5" /> Add Individual Question
              </button>
            </div>
          </div>

          {confirmClearNonAi && onClearNonAiQuestions && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-950">
              <span>
                Start fresh? This permanently deletes all{' '}
                <strong>
                  {questions.filter((q) => q.sourceType !== 'ai_possible').length.toLocaleString()}
                </strong>{' '}
                uploaded/past/sample questions from this browser and cloud database. All{' '}
                <strong className="text-emerald-800">
                  {questions.filter((q) => q.sourceType === 'ai_possible').length.toLocaleString()} AI
                  Possible Practice
                </strong>{' '}
                questions will be <strong>kept safe</strong>.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={clearingNonAiBusy}
                  onClick={() => setConfirmClearNonAi(false)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 font-bold text-[#0B1F3A]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={clearingNonAiBusy}
                  onClick={async () => {
                    setClearingNonAiBusy(true);
                    try {
                      const res = await onClearNonAiQuestions();
                      setQActionMsg(res.message);
                      setConfirmClearNonAi(false);
                    } finally {
                      setClearingNonAiBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {clearingNonAiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  {clearingNonAiBusy ? 'Deleting...' : 'Yes, Delete & Keep AI'}
                </button>
              </div>
            </div>
          )}

          {/* Selection & Delete Bar (works even AFTER questions are Approved!) */}
          {filteredQuestions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedVisibleIds.length === filteredQuestions.length) {
                      setSelectedQIds([]);
                    } else {
                      setSelectedQIds(filteredQuestions.map((q) => q.id));
                    }
                    setConfirmDeleteBatch(null);
                  }}
                  className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                >
                  {selectedVisibleIds.length === filteredQuestions.length
                    ? 'Clear Selection'
                    : `Select All Shown (${filteredQuestions.length})`}
                </button>
                {selectedVisibleIds.length > 0 && (
                  <span className="font-semibold text-[#334155]">
                    {selectedVisibleIds.length} selected
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedVisibleIds.length > 0 && (
                  <>
                    {(() => {
                      const selectedUnapprovedIds = filteredQuestions
                        .filter((q) => selectedVisibleIds.includes(q.id) && q.status !== 'approved')
                        .map((q) => q.id);
                      if (selectedUnapprovedIds.length === 0) return null;
                      return (
                        <button
                          type="button"
                          disabled={approvingDraftsBusy}
                          onClick={async () => {
                            setApprovingDraftsBusy(true);
                            try {
                              if (onApproveQuestionsBatch) {
                                const res = await onApproveQuestionsBatch(selectedUnapprovedIds);
                                if (res && res.message) {
                                  setQActionMsg(res.message);
                                } else {
                                  setQActionMsg(
                                    `Approved ${selectedUnapprovedIds.length} question(s) live for students!`
                                  );
                                }
                              } else {
                                const idSet = new Set(selectedUnapprovedIds);
                                questions
                                  .filter((q) => idSet.has(q.id))
                                  .forEach((q) => onUpsertQuestion({ ...q, status: 'approved' }));
                                setQActionMsg(
                                  `Approved ${selectedUnapprovedIds.length} question(s) live for students!`
                                );
                              }
                              setSelectedQIds([]);
                            } finally {
                              setApprovingDraftsBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {approvingDraftsBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Approve Selected ({selectedUnapprovedIds.length})
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteDrafts(false);
                        setConfirmApproveDrafts(false);
                        setConfirmDeleteBatch('selected');
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-red-600 px-3 py-1 font-bold text-white hover:bg-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete Selected ({selectedVisibleIds.length})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteDrafts(false);
                    setConfirmApproveDrafts(false);
                    setConfirmDeleteBatch('shown');
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-3 py-1 font-bold text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete All Shown ({filteredQuestions.length})
                </button>
              </div>
            </div>
          )}

          {confirmDeleteBatch && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-950">
              <span>
                Permanently delete{' '}
                <strong>
                  {confirmDeleteBatch === 'selected'
                    ? selectedVisibleIds.length
                    : filteredQuestions.length}
                </strong>{' '}
                question
                {(confirmDeleteBatch === 'selected'
                  ? selectedVisibleIds.length
                  : filteredQuestions.length) === 1
                  ? ''
                  : 's'}{' '}
                (including any <strong>approved</strong> questions shown) from both this app and the
                online database? This cannot be undone.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteBatch(null)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 font-bold text-[#0B1F3A]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ids =
                      confirmDeleteBatch === 'selected'
                        ? [...selectedVisibleIds]
                        : filteredQuestions.map((q) => q.id);
                    if (ids.length === 0) return;
                    for (const id of ids) deletedQIdsRef.current.add(id);
                    if (onDeleteQuestionsBatch) {
                      onDeleteQuestionsBatch(ids);
                    } else {
                      ids.forEach((id) => onDeleteQuestion(id));
                    }
                    setSelectedQIds([]);
                    setConfirmDeleteBatch(null);
                    setQActionMsg(
                      `Deleted ${ids.length} question${ids.length === 1 ? '' : 's'} from the system and online database. You can upload fresh questions anytime.`
                    );
                  }}
                  className="rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white hover:bg-red-700"
                >
                  Yes, Delete Permanently
                </button>
              </div>
            </div>
          )}

          {confirmApproveDrafts &&
            (approveAllScope === 'all' ? allUnapprovedIds.length > 0 : filteredDraftIds.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-950">
              <span>
                {approveAllScope === 'all' ? (
                  <>
                    Approve <strong>ALL {allUnapprovedIds.length}</strong> unapproved question
                    {allUnapprovedIds.length === 1 ? '' : 's'} across every subject, topic, and
                    filter so they appear immediately for students in CBT &amp; Past Questions?
                  </>
                ) : (
                  <>
                    Approve all <strong>{filteredDraftIds.length}</strong> draft question
                    {filteredDraftIds.length === 1 ? '' : 's'} matching your current filter so
                    they appear immediately for students in CBT &amp; Past Questions?
                  </>
                )}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmApproveDrafts(false)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 font-bold text-[#0B1F3A]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={approvingDraftsBusy}
                  onClick={async () => {
                    const ids =
                      approveAllScope === 'all' ? [...allUnapprovedIds] : [...filteredDraftIds];
                    setApprovingDraftsBusy(true);
                    try {
                      let msg = `Approved ${ids.length} question(s)! Now showing your Approved (Live) questions below.`;
                      if (onApproveQuestionsBatch) {
                        const res = await onApproveQuestionsBatch(ids);
                        if (res && res.message) {
                          msg = `${res.message} Showing your Approved (Live) questions below.`;
                        }
                      } else {
                        const idSet = new Set(ids);
                        questions
                          .filter((q) => idSet.has(q.id))
                          .forEach((q) => onUpsertQuestion({ ...q, status: 'approved' }));
                      }
                      setConfirmApproveDrafts(false);
                      setSelectedQIds([]);
                      if (approveAllScope === 'all') {
                        setQFilterSubj('all');
                        setQFilterTopic('all');
                        setQFilterSource('all');
                        setQFilterDate('all');
                        setQFilterDiagram('all');
                      }
                      setQFilterStatus('approved');
                      setQShowAll(false);
                      setQPage(0);
                      setQActionMsg(msg);
                    } finally {
                      setApprovingDraftsBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {approvingDraftsBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  {approvingDraftsBusy
                    ? `Approving ${approveAllScope === 'all' ? allUnapprovedIds.length : filteredDraftIds.length}...`
                    : `Yes, Approve All ${approveAllScope === 'all' ? allUnapprovedIds.length : filteredDraftIds.length}`}
                </button>
              </div>
            </div>
          )}

          {confirmDeleteDrafts && filteredDraftIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900">
              <span>
                Permanently delete <strong>{filteredDraftIds.length}</strong> draft question
                {filteredDraftIds.length === 1 ? '' : 's'} matching your current filter from the
                system and online database? This cannot be undone.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteDrafts(false)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 font-bold text-[#0B1F3A]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ids = [...filteredDraftIds];
                    for (const id of ids) deletedQIdsRef.current.add(id);
                    if (onDeleteQuestionsBatch) {
                      onDeleteQuestionsBatch(ids);
                    } else {
                      ids.forEach((id) => onDeleteQuestion(id));
                    }
                    setConfirmDeleteDrafts(false);
                    setQActionMsg(`Permanently deleted ${ids.length} draft question(s).`);
                  }}
                  className="rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white hover:bg-red-700"
                >
                  Yes, Delete Permanently
                </button>
              </div>
            </div>
          )}

          {qActionMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
              {qActionMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
            <span>
              Showing{' '}
              <strong>
                {filteredQuestions.length === 0
                  ? 0
                  : `${visibleQuestionsStart + 1}–${visibleQuestionsStart + visibleQuestions.length}`}
              </strong>{' '}
              of <strong>{filteredQuestions.length}</strong> question
              {filteredQuestions.length === 1 ? '' : 's'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {!qShowAll && qTotalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeQPage === 0}
                    onClick={() => setQPage((p) => Math.max(0, p - 1))}
                    className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#F1F5F9] disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span className="text-[11px] font-semibold">
                    Page {safeQPage + 1} / {qTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeQPage >= qTotalPages - 1}
                    onClick={() => setQPage((p) => Math.min(qTotalPages - 1, p + 1))}
                    className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#F1F5F9] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
              {filteredQuestions.length > Q_PAGE_SIZE && (
                <button
                  type="button"
                  onClick={() => setQShowAll((v) => !v)}
                  className="font-bold text-[#0B1F3A] underline"
                >
                  {qShowAll ? `Paginate (${Q_PAGE_SIZE}/page)` : `Show all ${filteredQuestions.length}`}
                </button>
              )}
            </div>
          </div>

          {qFormOpen && (
            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 space-y-3">
              <div className="grid gap-3 sm:grid-cols-4">
                <select
                  value={qForm.subjectId}
                  onChange={(e) => {
                    const sid = e.target.value as SubjectId;
                    const firstTopic = topics.find((t) => t.subjectId === sid);
                    setQForm((f) => ({ ...f, subjectId: sid, topicId: firstTopic?.id || '' }));
                  }}
                  className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={qForm.topicId}
                  onChange={(e) => setQForm((f) => ({ ...f, topicId: e.target.value }))}
                  className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                >
                  {topics
                    .filter((t) => t.subjectId === qForm.subjectId)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
                <select
                  value={qForm.sourceType}
                  onChange={(e) => setQForm((f) => ({ ...f, sourceType: e.target.value as SourceType }))}
                  className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                >
                  <option value="past_verified">Verified Past Question</option>
                  <option value="demo_sample">Sample Demo Question</option>
                  <option value="ai_possible">AI Possible Practice</option>
                </select>
                <input
                  placeholder="Exam Year (optional)"
                  value={qForm.examYear}
                  onChange={(e) => setQForm((f) => ({ ...f, examYear: e.target.value }))}
                  className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Question text (supports LaTeX like $x^2 + 1$)"
                value={qForm.text}
                onChange={(e) => setQForm((f) => ({ ...f, text: e.target.value }))}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
              />
              <div className="grid gap-2 sm:grid-cols-4">
                {(['A', 'B', 'C', 'D'] as OptionKey[]).map((k) => (
                  <input
                    key={k}
                    placeholder={`Option ${k}`}
                    value={qForm[`opt${k}` as 'optA' | 'optB' | 'optC' | 'optD']}
                    onChange={(e) =>
                      setQForm((f) => ({ ...f, [`opt${k}`]: e.target.value }))
                    }
                    className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                  />
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-4">
                <select
                  value={qForm.correctAnswer}
                  onChange={(e) => setQForm((f) => ({ ...f, correctAnswer: e.target.value as OptionKey }))}
                  className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                >
                  {['A', 'B', 'C', 'D'].map((k) => (
                    <option key={k} value={k}>
                      Correct Answer: {k}
                    </option>
                  ))}
                </select>
                <select
                  value={qForm.status}
                  onChange={(e) => setQForm((f) => ({ ...f, status: e.target.value as QuestionStatus }))}
                  className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold"
                >
                  <option value="approved">Save as Approved (Live)</option>
                  <option value="draft">Save as Draft (Review)</option>
                </select>
                <input
                  placeholder="Source Reference"
                  value={qForm.sourceReference}
                  onChange={(e) => setQForm((f) => ({ ...f, sourceReference: e.target.value }))}
                  className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <label className="inline-flex items-center gap-2 text-xs font-semibold px-2">
                  <input
                    type="checkbox"
                    checked={qForm.isFree}
                    onChange={(e) => setQForm((f) => ({ ...f, isFree: e.target.checked }))}
                  />
                  Mark as Free Question
                </label>
              </div>
              <textarea
                rows={2}
                placeholder="Step-by-step explanation"
                value={qForm.explanation}
                onChange={(e) => setQForm((f) => ({ ...f, explanation: e.target.value }))}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]">
                  <ImageIcon className="h-3.5 w-3.5 text-[#D4A017]" />
                  {qForm.imageUrl ? 'Replace Diagram / Image' : 'Attach Diagram / Image (Optional)'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      try {
                        const dataUrl = await compressQuestionImage(f);
                        setQForm((prev) => ({ ...prev, imageUrl: dataUrl }));
                        setQActionMsg('Image attached to form — click Save Question to store it.');
                      } catch (err) {
                        setQActionMsg(
                          err instanceof Error ? err.message : 'Could not load that image.'
                        );
                      }
                    }}
                  />
                </label>
                {qForm.imageUrl && (
                  <div className="flex items-center gap-2">
                    <img
                      src={qForm.imageUrl}
                      alt="Preview"
                      loading="lazy"
                      decoding="async"
                      className="h-12 w-12 rounded border border-[#CBD5E1] bg-white object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setQForm((prev) => ({ ...prev, imageUrl: '' }))}
                      className="text-xs font-bold text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!qForm.text.trim() || !qForm.explanation.trim()) return;
                  onUpsertQuestion({
                    id: `q-${Date.now()}`,
                    subjectId: qForm.subjectId,
                    topicId: qForm.topicId,
                    subtopic: qForm.subtopic || 'General',
                    text: qForm.text.trim(),
                    options: { A: qForm.optA, B: qForm.optB, C: qForm.optC, D: qForm.optD },
                    correctAnswer: qForm.correctAnswer,
                    explanation: qForm.explanation.trim(),
                    examYear: /^\d{4}$/.test(qForm.examYear) ? Number(qForm.examYear) : null,
                    sourceType: qForm.sourceType,
                    sourceReference: qForm.sourceReference.trim(),
                    difficulty: qForm.difficulty,
                    ...(qForm.imageUrl
                      ? { imageUrl: qForm.imageUrl, diagramAddedAt: Date.now(), diagramRequired: false }
                      : {}),
                    status: qForm.status,
                    isFree: qForm.isFree,
                    createdAt: Date.now(),
                  });
                  setQForm((prev) => ({
                    ...prev,
                    text: '',
                    optA: '',
                    optB: '',
                    optC: '',
                    optD: '',
                    explanation: '',
                    sourceReference: '',
                    imageUrl: '',
                  }));
                  setQFormOpen(false);
                }}
                className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047]"
              >
                Save Question
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            {visibleQuestions.map((q, idx) => {
              const displayIdx = visibleQuestionsStart + idx;
              const topicLabel = topicNameById.get(q.topicId) || q.topicId;
              const uploadInfo = formatUploadDateInfo(q.createdAt, nowForDates);
              const needsDiagram = isDiagramMissing(q);
              const missingReason = needsDiagram ? getDiagramMissingReason(q) : '';
              const isSelected = selectedQIdSet.has(q.id);
              return (
                <div
                  key={q.id}
                  className={`flex flex-col sm:flex-row sm:items-start justify-between gap-3 rounded-xl border border-l-4 p-4 transition ${
                    q.topicId === 'eng-novel'
                      ? 'border-l-[#D4A017]'
                      : q.sourceType === 'past_verified'
                      ? 'border-l-emerald-500'
                      : q.sourceType === 'ai_possible'
                      ? 'border-l-indigo-500'
                      : 'border-l-amber-400'
                  } ${
                    isSelected
                      ? 'border-red-400 bg-red-50/40'
                      : needsDiagram
                      ? 'border-emerald-400 bg-emerald-50/35'
                      : 'border-[#CBD5E1] bg-white'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      aria-label={`Select question ${displayIdx + 1}`}
                      checked={isSelected}
                      onChange={() => toggleSelectQ(q.id)}
                      className="mt-1 h-4 w-4 shrink-0 accent-[#0B1F3A] cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        <span className="rounded bg-[#0B1F3A] px-2 py-0.5 font-mono text-[#FDE047]">
                          #{displayIdx + 1}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
                            uploadInfo.bucket === 'today'
                              ? 'bg-sky-100 text-sky-900 border border-sky-300'
                              : uploadInfo.bucket === 'yesterday'
                              ? 'bg-amber-50 text-amber-900 border border-amber-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          <Calendar className="h-3 w-3" />
                          {uploadInfo.label}
                        </span>
                        {q.examYear && (
                          <span className="rounded border border-amber-300 bg-amber-100 px-2 py-0.5 font-mono text-amber-950">
                            Year: {q.examYear}
                          </span>
                        )}
                        {getPublicSourceReference(q.sourceReference) && (
                          <span className="rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[#334155]">
                            {getPublicSourceReference(q.sourceReference)}
                          </span>
                        )}
                        <span className="capitalize rounded bg-[#EEF2F7] px-2 py-0.5 text-[#0B1F3A]">
                          {q.subjectId}
                        </span>
                        <span className="rounded bg-[#F1F5F9] px-2 py-0.5 text-[#334155]">
                          {topicLabel}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 font-extrabold ${
                            q.topicId === 'eng-novel'
                              ? 'border-[#0B1F3A] bg-[#0B1F3A] text-[#FDE047]'
                              : q.sourceType === 'past_verified'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : q.sourceType === 'ai_possible'
                              ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                              : 'border-amber-300 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {q.topicId === 'eng-novel'
                            ? 'JAMB Novel'
                            : q.sourceType === 'past_verified'
                            ? 'Verified Past Question'
                            : q.sourceType === 'ai_possible'
                            ? 'AI Generated'
                            : 'Demo / Sample'}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 ${
                            q.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700'
                              : q.status === 'draft'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {q.status}
                        </span>
                        {q.imageUrl?.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteDiagramId(null);
                              setDiagramModalQ(q);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-teal-400 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-900 hover:bg-teal-100 transition"
                            title="Click to preview, replace, or delete this diagram"
                          >
                            <CheckCircle2 className="h-3 w-3 text-teal-700" />
                            {q.diagramAddedAt
                              ? `Diagram Added · ${formatUploadDateInfo(q.diagramAddedAt, nowForDates).shortLabel} ${formatUploadDateInfo(q.diagramAddedAt, nowForDates).timeText}`
                              : 'Diagram Attached'}
                          </button>
                        )}
                        {needsDiagram && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteDiagramId(null);
                              setDiagramModalQ(q);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500 bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-950 hover:bg-emerald-200 transition"
                            title="Click to inspect question, year, topic and upload missing diagram"
                          >
                            <span className="h-2 w-2 rounded-full bg-emerald-600 animate-pulse" />
                            Diagram Required · Not Added
                          </button>
                        )}
                      </div>
                      {needsDiagram && missingReason && (
                        <div className="mt-1 text-[11px] font-semibold text-emerald-800">
                          {missingReason}{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteDiagramId(null);
                              setDiagramModalQ(q);
                            }}
                            className="underline font-bold text-emerald-950"
                          >
                            View &amp; Upload Diagram
                          </button>
                        </div>
                      )}
                      <div className="mt-2 text-sm font-semibold leading-snug text-[#0B1F3A]">
                        <MathText text={q.text} />
                      </div>
                      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                        {(['A', 'B', 'C', 'D'] as OptionKey[]).map((optKey) => {
                          const isCorrect = q.correctAnswer === optKey;
                          const optText = q.options?.[optKey] || '';
                          return (
                            <div
                              key={optKey}
                              className={`flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                                isCorrect
                                  ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-950'
                                  : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]'
                              }`}
                            >
                              <span
                                className={`shrink-0 font-mono font-bold ${
                                  isCorrect ? 'text-emerald-700' : 'text-[#64748B]'
                                }`}
                              >
                                {optKey}.
                              </span>
                              <span className="min-w-0 break-words">
                                {optText ? <MathText text={optText} /> : <em className="text-[#94A3B8]">Empty</em>}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      {q.imageUrl && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteDiagramId(null);
                              setDiagramModalQ(q);
                            }}
                            className="group relative overflow-hidden rounded-lg border border-[#CBD5E1] bg-white p-1 hover:border-teal-500 transition"
                            title="Click to view, replace, or delete diagram"
                          >
                            <img
                              src={q.imageUrl}
                              alt={`Diagram for question ${idx + 1}`}
                              loading="lazy"
                              decoding="async"
                              className="max-h-36 max-w-full object-contain"
                            />
                            <span className="mt-1 block text-center text-[10px] font-bold text-teal-800 group-hover:underline">
                              Click to View / Change
                            </span>
                          </button>
                          {confirmDeleteDiagramId === q.id ? (
                            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1.5">
                              <span className="text-[10px] font-bold text-red-900">Delete diagram?</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const updated = { ...q };
                                  delete updated.imageUrl;
                                  delete updated.diagramAddedAt;
                                  onUpsertQuestion(updated);
                                  setConfirmDeleteDiagramId(null);
                                  setQActionMsg('Diagram deleted. You can upload a replacement anytime.');
                                }}
                                className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-red-700"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteDiagramId(null)}
                                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-100"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteDiagramId(null);
                                  setDiagramModalQ(q);
                                }}
                                className="rounded border border-teal-300 bg-teal-50 px-2.5 py-1 text-[10px] font-bold text-teal-900 hover:bg-teal-100"
                              >
                                View / Change
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteDiagramId(q.id)}
                                className="rounded border border-red-200 px-2.5 py-1 text-[10px] font-bold text-red-600 hover:bg-red-50"
                              >
                                Delete Diagram
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                      <div className="mt-2 text-xs leading-relaxed text-[#475569]">
                        <span className="font-bold text-[#0B1F3A]">Answer {q.correctAnswer}: </span>
                        {isPlaceholderExplanation(q.explanation) ? (
                          <span className="italic text-amber-700">
                            No summary explanation added yet.
                          </span>
                        ) : (
                          <MathText text={q.explanation} />
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]">
                      <ImageIcon className="h-3.5 w-3.5 text-[#D4A017]" />
                      {q.imageUrl ? 'Change Img' : 'Add Image'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f) return;
                          try {
                            const dataUrl = await compressQuestionImage(f);
                            onUpsertQuestion({
                              ...q,
                              imageUrl: dataUrl,
                              diagramAddedAt: Date.now(),
                              diagramRequired: false,
                              diagramNote: undefined,
                            });
                            setQActionMsg(
                              'Diagram added and saved! Check the "Diagram Added" filter anytime to see your latest diagrams.'
                            );
                          } catch (err) {
                            setQActionMsg(
                              err instanceof Error ? err.message : 'Could not attach image.'
                            );
                          }
                        }}
                      />
                    </label>
                    {isPlaceholderExplanation(q.explanation) && (
                      <button
                        type="button"
                        disabled={singleExpBusyId === q.id || generatingExpBusy}
                        onClick={() => void handleGenerateExplanationsForList([q], q.id)}
                        className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-[#EEF2F7] px-2.5 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#E2E8F0] disabled:opacity-60"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {singleExpBusyId === q.id ? 'Writing…' : 'Add Summary'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingQ(q)}
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                    {q.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpsertQuestion({ ...q, status: 'approved' });
                          if (qFilterStatus === 'draft' && filteredDraftIds.length <= 1) {
                            setQFilterStatus('approved');
                            setQActionMsg(
                              'Approved! Now showing your Approved (Live) questions.'
                            );
                          } else {
                            setQActionMsg('Question approved and live for students!');
                          }
                        }}
                        className="rounded bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        Approve
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        deletedQIdsRef.current.add(q.id);
                        onDeleteQuestion(q.id);
                        setSelectedQIds((prev) =>
                          prev.includes(q.id) ? prev.filter((id) => id !== q.id) : prev
                        );
                        setQActionMsg('Deleted 1 question.');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50"
                      aria-label="Delete question"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </div>
              );
            })}
            {!qShowAll && qTotalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={safeQPage === 0}
                  onClick={() => setQPage((p) => Math.max(0, p - 1))}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#F1F5F9] disabled:opacity-40"
                >
                  Previous Page
                </button>
                <span className="text-xs font-semibold text-[#475569]">
                  Page {safeQPage + 1} of {qTotalPages}
                </span>
                <button
                  type="button"
                  disabled={safeQPage >= qTotalPages - 1}
                  onClick={() => setQPage((p) => Math.min(qTotalPages - 1, p + 1))}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#F1F5F9] disabled:opacity-40"
                >
                  Next Page
                </button>
              </div>
            )}
            {filteredQuestions.length === 0 && (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center space-y-3">
                <div className="text-xs font-semibold text-[#475569]">
                  {qFilterStatus === 'draft'
                    ? 'No draft questions match this filter right now.'
                    : 'No questions match the selected filters.'}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {qFilterStatus !== 'approved' &&
                    questions.some((q) => q.status === 'approved') && (
                      <button
                        type="button"
                        onClick={() => {
                          setQFilterTopic('all');
                          setQFilterDate('all');
                          setQFilterDiagram('all');
                          setQFilterStatus('approved');
                        }}
                        className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        View Approved Questions
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => {
                      setQFilterSubj('all');
                      setQFilterTopic('all');
                      setQFilterSource('all');
                      setQFilterDate('all');
                      setQFilterDiagram('all');
                      setQFilterStatus('all');
                    }}
                    className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                  >
                    Show All Questions ({questions.length.toLocaleString()})
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* BULK UPLOAD */}
      {tab === 'bulk' && (
        <div className="mt-6 space-y-5">
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="inline-flex items-center gap-2 font-display text-xl font-bold text-[#0B1F3A]">
                  <FileSpreadsheet className="h-5 w-5 text-[#15803D]" />
                  Upload Questions (CSV / Excel XLSX)
                </h2>
                <p className="mt-1 text-xs text-[#475569]">
                  Tick <strong>one topic or several topics</strong> (e.g., 3 Biology topics at once)
                  and upload one file — every question is sorted automatically into its matching
                  topic.
                </p>
              </div>
              <div className="inline-flex flex-wrap rounded-lg border border-[#CBD5E1] bg-[#F6F8FB] p-1 text-xs font-bold shrink-0 gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setBulkMode('topic');
                    setBulkResult(null);
                    setBulkMsg('');
                    setBulkError('');
                  }}
                  className={`rounded-md px-3 py-1.5 transition ${
                    bulkMode === 'topic' ? 'bg-[#0B1F3A] text-[#FDE047]' : 'text-[#475569]'
                  }`}
                >
                  Select Topics
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkMode('ai-sort');
                    setBulkResult(null);
                    setBulkMsg('');
                    setBulkError('');
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 transition ${
                    bulkMode === 'ai-sort'
                      ? 'bg-[#0B1F3A] text-[#FDE047]'
                      : 'text-[#475569]'
                  }`}
                >
                  <Wand2 className="h-3.5 w-3.5" /> AI Auto-Sort Topics
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkMode('mixed');
                    setBulkResult(null);
                    setBulkMsg('');
                    setBulkError('');
                  }}
                  className={`rounded-md px-3 py-1.5 transition ${
                    bulkMode === 'mixed' ? 'bg-[#0B1F3A] text-[#FDE047]' : 'text-[#475569]'
                  }`}
                >
                  Mixed Bulk File
                </button>
              </div>
            </div>

            {bulkMode === 'topic' ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-4">
                <div className="text-xs font-bold text-emerald-950">
                  Step 1: Choose Subject, Question Type &amp; Click Every Topic Included in Your File
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#475569] mb-1">
                      Subject
                    </label>
                    <select
                      value={bulkSubj}
                      onChange={(e) => {
                        const sid = e.target.value as SubjectId;
                        setBulkSubj(sid);
                        const first = topics
                          .filter((t) => t.subjectId === sid)
                          .sort((a, b) => a.order - b.order)[0];
                        setBulkTopicIds(first ? [first.id] : []);
                        setBulkResult(null);
                        setBulkMsg('');
                      }}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A]"
                    >
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#475569] mb-1">
                      Question Type
                    </label>
                    <select
                      value={bulkSourceType}
                      onChange={(e) => {
                        setBulkSourceType(e.target.value as SourceType);
                        setBulkResult(null);
                        setBulkMsg('');
                      }}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A]"
                    >
                      <option value="past_verified">Verified JAMB Past Questions</option>
                      <option value="ai_possible">AI Possible Questions</option>
                      <option value="demo_sample">Sample Demo Questions</option>
                    </select>
                  </div>
                </div>

                {/* Clickable multi-topic selector grid */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase text-[#475569]">
                      Click Topics to Include ({selectedBulkTopics.length} of{' '}
                      {bulkSubjectTopics.length} selected)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setBulkTopicIds(bulkSubjectTopics.map((t) => t.id));
                          setBulkResult(null);
                          setBulkMsg('');
                        }}
                        className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBulkTopicIds([]);
                          setBulkResult(null);
                          setBulkMsg('');
                        }}
                        className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#475569] hover:bg-[#F1F5F9]"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-72 overflow-y-auto pr-1">
                    {bulkSubjectTopics.map((t) => {
                      const active = bulkTopicIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => toggleBulkTopic(t.id)}
                          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                            active
                              ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white shadow-sm'
                              : 'border-[#CBD5E1] bg-white text-[#0B1F3A] hover:border-[#0B1F3A]/50 hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${
                              active
                                ? 'border-[#FDE047] bg-[#FDE047] text-[#0B1F3A]'
                                : 'border-[#94A3B8] bg-white text-transparent'
                            }`}
                          >
                            ✓
                          </span>
                          <span className="leading-snug font-semibold">
                            {t.order}. {t.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <p className="text-[11px] text-emerald-900">
                  {selectedBulkTopics.length === 0 ? (
                    <strong>Tick at least 1 topic above before uploading your file.</strong>
                  ) : selectedBulkTopics.length === 1 ? (
                    <>
                      Every row you upload will be placed strictly under{' '}
                      <strong>
                        {getSubjectName(bulkSubj)} → {selectedBulkTopics[0].name}
                      </strong>
                      .
                    </>
                  ) : (
                    <>
                      Your bulk file will automatically sort each row by its{' '}
                      <strong>topic</strong> column into your{' '}
                      <strong>{selectedBulkTopics.length} selected {getSubjectName(bulkSubj)} topics</strong>
                      : {selectedBulkTopics.map((t) => t.name).join(' · ')}. Rows belonging to any
                      other subject or unselected topic will be flagged before saving.
                    </>
                  )}
                </p>
              </div>
            ) : bulkMode === 'ai-sort' ? (
              <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#0B1F3A]">
                  <Wand2 className="h-4 w-4 text-[#D4A017]" />
                  <span>
                    Step 1: AI Auto-Sort Mode — Just pick the Subject &amp; upload your mixed questions!
                  </span>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#475569] mb-1">
                      Subject to Sort Into
                    </label>
                    <select
                      value={bulkSubj}
                      onChange={(e) => {
                        const sid = e.target.value as SubjectId;
                        setBulkSubj(sid);
                        const first = topics
                          .filter((t) => t.subjectId === sid)
                          .sort((a, b) => a.order - b.order)[0];
                        setBulkTopicIds(first ? [first.id] : []);
                        setBulkResult(null);
                        setBulkMsg('');
                      }}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A]"
                    >
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#475569] mb-1">
                      Question Type
                    </label>
                    <select
                      value={bulkSourceType}
                      onChange={(e) => {
                        setBulkSourceType(e.target.value as SourceType);
                        setBulkResult(null);
                        setBulkMsg('');
                      }}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A]"
                    >
                      <option value="past_verified">Verified JAMB Past Questions</option>
                      <option value="ai_possible">AI Possible Questions</option>
                      <option value="demo_sample">Sample Demo Questions</option>
                    </select>
                  </div>
                </div>
                <p className="text-[11px] text-[#334155] leading-relaxed">
                  You do <strong>not</strong> need to tick any topics. Upload a mixed PDF, pasted text, or spreadsheet for{' '}
                  <strong>{getSubjectName(bulkSubj)}</strong> — AI will read every question and sort it into the best-matching topic among all{' '}
                  <strong>{bulkSubjectTopics.length} {getSubjectName(bulkSubj)} syllabus topics</strong> automatically. You can review or change any question&apos;s topic before saving.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950">
                <strong>Mixed Bulk Mode:</strong> Each row in your file must fill in the{' '}
                <strong>subject</strong> and <strong>topic</strong> columns. The uploader reads
                every row and separates Biology, Chemistry, Physics, English Language, and
                Mathematics automatically — and you will see the full breakdown before confirming.
              </div>
            )}

            <div className="space-y-2.5">
              <div className="text-xs font-bold text-[#0B1F3A]">
                Step 2: Download a clean PDF format (no spreadsheet stress)
                {bulkMode === 'topic' && selectedBulkTopics.length === 1
                  ? ` — ready for ${getSubjectName(bulkSubj)} → ${selectedBulkTopics[0].name}`
                  : bulkMode === 'topic' && selectedBulkTopics.length > 1
                  ? ` — ready for your ${selectedBulkTopics.length} selected topics`
                  : ''}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBulkError('');
                    setBulkMsg('');
                    const tplTopics =
                      bulkMode === 'topic' && selectedBulkTopics.length > 0
                        ? selectedBulkTopics
                        : bulkSubjectTopics.slice(0, 3);
                    downloadTemplatePdf({
                      subjectName: getSubjectName(bulkSubj),
                      subjectId: bulkSubj,
                      topics: tplTopics,
                    });
                    setBulkMsg(
                      `Downloaded a ready-to-use PDF template with ${tplTopics.length} topic section(s).`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-xs font-bold text-[#FDE047] hover:bg-[#132C4E]"
                >
                  <FileText className="h-4 w-4" /> Download PDF Template
                </button>
                <button
                  type="button"
                  onClick={handleExportSelectedPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B1F3A] bg-white px-3.5 py-2.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#F6F8FB]"
                >
                  <Download className="h-3.5 w-3.5" /> Export Saved Questions (PDF)
                </button>
                <span className="hidden sm:inline text-[11px] text-[#94A3B8] px-1">or</span>
                <button
                  type="button"
                  onClick={() => downloadTemplate('csv')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 py-2 text-[11px] font-semibold text-[#64748B] hover:bg-[#F6F8FB]"
                >
                  <Download className="h-3 w-3" /> CSV Template
                </button>
                <button
                  type="button"
                  onClick={() => downloadTemplate('xlsx')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 py-2 text-[11px] font-semibold text-[#64748B] hover:bg-[#F6F8FB]"
                >
                  <Download className="h-3 w-3" /> Excel Template
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-bold text-[#0B1F3A]">
                Step 3: Upload your questions in the easiest way for you
              </div>

              <div className="inline-flex flex-wrap gap-1.5 rounded-xl bg-[#F1F5F9] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setBulkInputTab('pdf');
                    setBulkError('');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                    bulkInputTab === 'pdf'
                      ? 'bg-[#0B1F3A] text-[#FDE047] shadow-sm'
                      : 'text-[#475569] hover:text-[#0B1F3A]'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" /> Upload PDF / Image
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkInputTab('paste');
                    setBulkError('');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                    bulkInputTab === 'paste'
                      ? 'bg-[#0B1F3A] text-[#FDE047] shadow-sm'
                      : 'text-[#475569] hover:text-[#0B1F3A]'
                  }`}
                >
                  <Copy className="h-3.5 w-3.5" /> Paste Questions
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkInputTab('sheet');
                    setBulkError('');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                    bulkInputTab === 'sheet'
                      ? 'bg-[#0B1F3A] text-[#FDE047] shadow-sm'
                      : 'text-[#475569] hover:text-[#0B1F3A]'
                  }`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> CSV / Excel
                </button>
              </div>

              {bulkInputTab === 'pdf' && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setPdfDragActive(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setPdfDragActive(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setPdfDragActive(false);
                    const dropped = e.dataTransfer.files?.[0] || null;
                    handleSelectPdfFile(dropped);
                  }}
                  className={`space-y-3 rounded-xl border-2 border-dashed p-5 transition ${
                    pdfDragActive
                      ? 'border-[#D4A017] bg-[#FFFDF5]'
                      : 'border-[#CBD5E1] bg-[#F8FAFC]'
                  }`}
                >
                  <input
                    ref={pdfInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.bmp,.txt,application/pdf,image/*,text/plain"
                    disabled={bulkPdfBusy}
                    onChange={(e) => {
                      const picked = e.target.files?.[0] || null;
                      handleSelectPdfFile(picked);
                      e.target.value = '';
                    }}
                    className="sr-only"
                  />

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={bulkPdfBusy}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        pdfInputRef.current?.click();
                      }}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#0B1F3A] bg-white px-4 py-3 text-xs font-bold text-[#0B1F3A] shadow-sm hover:bg-[#EEF2F7] disabled:opacity-60"
                    >
                      <Upload className="h-4 w-4 text-[#D4A017]" />
                      {selectedPdfFile ? 'Change File' : 'Select PDF or Image Sheet'}
                    </button>
                    <span className="text-[11px] font-medium text-[#64748B]">
                      or drag &amp; drop a PDF, phone photo (JPG/PNG/WebP), or TXT file here (up to 10 MB)
                    </span>
                  </div>

                  {selectedPdfFile && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="h-5 w-5 shrink-0 text-emerald-700" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-emerald-950">
                            {selectedPdfFile.name}
                          </div>
                          <div className="text-[11px] font-semibold text-emerald-800">
                            Ready to read &amp; add to Question Drafts · {formatFileSize(selectedPdfFile.size)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={bulkPdfBusy}
                          onClick={() => handleSelectPdfFile(null)}
                          className="rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          disabled={bulkPdfBusy}
                          onClick={() => void handleBulkPdfFile(selectedPdfFile)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
                        >
                          {bulkPdfBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          {bulkPdfBusy
                            ? bulkPdfProgress ||
                              `Reading File... ${bulkPdfElapsedSec > 0 ? `${bulkPdfElapsedSec}s` : ''}`
                            : 'Upload & Read Questions'}
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-[#64748B]">
                    Reads typed PDFs, scanned PDFs, question sheet photos (JPG, PNG, WebP, GIF, BMP), and TXT files using AI. Extracted questions are automatically numbered and placed inside <strong>Question Drafts</strong> for your quick review before publishing.
                  </p>
                </div>
              )}

              {bulkInputTab === 'paste' && (
                <div className="space-y-2.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4">
                  <textarea
                    rows={8}
                    value={bulkPasteText}
                    onChange={(e) => setBulkPasteText(e.target.value)}
                    placeholder={`Topic: ${selectedBulkTopics[0]?.name || 'Life & Cellular Organization'}\n1. Which organelle is responsible for producing ATP in a cell?\nA. Ribosome\nB. Mitochondrion\nC. Lysosome\nD. Golgi body\nAnswer: B\nExplanation: The mitochondrion carries out cellular respiration to generate ATP.`}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white p-3 font-mono text-xs text-[#0F172A] focus:border-[#0B1F3A] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#64748B]">
                      Paste straight from WhatsApp, Word, notes, or any PDF — no formatting tables required.
                    </span>
                    <button
                      type="button"
                      onClick={handleParsePastedText}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132C4E]"
                    >
                      <Eye className="h-3.5 w-3.5" /> Preview Pasted Questions
                    </button>
                  </div>
                </div>
              )}

              {bulkInputTab === 'sheet' && (
                <div className="space-y-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[#0B1F3A] bg-white px-4 py-3 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]">
                    <Upload className="h-4 w-4" />
                    {bulkFileName ? `Selected: ${bulkFileName}` : 'Choose .CSV or .XLSX File'}
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={(e) => {
                        handleBulkFile(e.target.files?.[0] || null);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                  <p className="text-[11px] text-[#64748B]">
                    Supported columns: {BULK_COLUMNS.join(', ')}
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#334155]">
                  <input
                    type="checkbox"
                    checked={bulkImportAsDraft}
                    onChange={(e) => setBulkImportAsDraft(e.target.checked)}
                  />
                  Import all valid rows as Draft for administrator review
                </label>
                <label className="flex items-start gap-2 text-xs font-semibold text-[#0B1F3A]">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={bulkAiVerifyAnswers}
                    onChange={(e) => setBulkAiVerifyAnswers(e.target.checked)}
                  />
                  <span>
                    Verify &amp; pick the right answer (A–D) with AI on upload
                    <span className="block text-[11px] font-normal text-[#64748B]">
                      AI solves each uploaded question first to fix any wrong or missing answer keys and add a short explanation — right before options are shuffled.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-xs font-semibold text-[#0B1F3A]">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={bulkShuffleOptions}
                    onChange={(e) => setBulkShuffleOptions(e.target.checked)}
                  />
                  <span>
                    Shuffle &amp; balance all answer options (A, B, C, D) automatically on upload
                    <span className="block text-[11px] font-normal text-[#64748B]">
                      Even if all uploaded answers are on the same letter (e.g., all A), options are redistributed evenly across A–D. Questions like &ldquo;All/None of the above&rdquo; or &ldquo;Both A and B&rdquo; are kept intact.
                    </span>
                  </span>
                </label>
              </div>
            </div>

            {bulkError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{bulkError}</span>
              </div>
            )}

            {bulkMsg && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs font-bold text-emerald-800">
                <span>{bulkMsg}</span>
                {bulkMsg.startsWith('Imported ') && (
                  <button
                    type="button"
                    onClick={() => {
                      setQFilterSubj(bulkSubj);
                      setQFilterTopic('all');
                      setQFilterSource(bulkSourceType);
                      setQFilterDate('all');
                      setQFilterDiagram('all');
                      setQFilterStatus(bulkImportAsDraft ? 'draft' : 'all');
                      setTab('questions');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800"
                  >
                    View Uploaded Questions Now <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {aiSortingBusy && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-[#0B1F3A]">
                <Wand2 className="h-4 w-4 animate-pulse text-[#D4A017]" />
                <span>{aiSortProgress || 'AI is sorting questions into matching topics…'}</span>
              </div>
            )}

            {aiVerifyingAnswersBusy && (
              <div className="flex items-center gap-2 rounded-lg border border-sky-300 bg-sky-50 p-3 text-xs font-bold text-[#0B1F3A]">
                <Sparkles className="h-4 w-4 animate-pulse text-sky-600" />
                <span>{aiVerifyProgress || 'AI is checking and picking the right answers (A–D)…'}</span>
              </div>
            )}

            {bulkResult && (
              <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                    <div>Detected: <strong>{bulkResult.totalDetected}</strong></div>
                    <div className="text-emerald-700">Valid: <strong>{bulkResult.validQuestions.length}</strong></div>
                    <div className="text-red-700">Failed: <strong>{bulkResult.failedRows.length}</strong></div>
                    <div className="text-amber-700">Duplicates: <strong>{bulkResult.duplicateCount}</strong></div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {bulkResult.validQuestions.length > 0 && (
                      <button
                        type="button"
                        disabled={aiVerifyingAnswersBusy}
                        onClick={() =>
                          void runAiVerifyBulkAnswers(
                            bulkResult.validQuestions,
                            bulkSubj,
                            undefined,
                            {
                              updatePreview: true,
                              force: true,
                              onAuthRetry: (tok) => {
                                void runAiVerifyBulkAnswers(
                                  bulkResult.validQuestions,
                                  bulkSubj,
                                  tok,
                                  { updatePreview: true, force: true }
                                );
                              },
                            }
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-sky-100 disabled:opacity-50"
                      >
                        <Sparkles className={`h-3.5 w-3.5 text-sky-600 ${aiVerifyingAnswersBusy ? 'animate-pulse' : ''}`} />
                        {aiVerifyingAnswersBusy ? 'AI Checking…' : 'Verify Answers with AI'}
                      </button>
                    )}
                    {bulkResult.validQuestions.length > 0 && (
                      <button
                        type="button"
                        disabled={aiVerifyingAnswersBusy}
                        onClick={() => {
                          setBulkResult((prev) => {
                            if (!prev) return prev;
                            const res = shuffleQuestionOptionsBalanced(prev.validQuestions);
                            return { ...prev, validQuestions: res.questions };
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A017] bg-[#FFFBEB] px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#FEF3C7] disabled:opacity-50"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        Shuffle Answers (A–D)
                      </button>
                    )}
                    {bulkResult.validQuestions.length > 0 && bulkMode !== 'mixed' && (
                      <button
                        type="button"
                        disabled={aiSortingBusy}
                        onClick={() => void runAiAutoSortTopics(bulkResult.validQuestions, bulkSubj)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
                      >
                        <Wand2 className="h-3.5 w-3.5" />
                        {aiSortingBusy ? 'AI Sorting…' : 'AI Auto-Sort Topics Now'}
                      </button>
                    )}
                  </div>
                </div>
                {bulkResult.validQuestions.length > 0 && (() => {
                  const counts = { A: 0, B: 0, C: 0, D: 0 };
                  bulkResult.validQuestions.forEach((q) => {
                    if (q.correctAnswer in counts) counts[q.correctAnswer] += 1;
                  });
                  return (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#334155]">
                      <span className="font-sans font-semibold text-[#64748B]">Answer spread:</span>
                      <span className="rounded bg-white border border-[#CBD5E1] px-2 py-0.5 font-bold">A: {counts.A}</span>
                      <span className="rounded bg-white border border-[#CBD5E1] px-2 py-0.5 font-bold">B: {counts.B}</span>
                      <span className="rounded bg-white border border-[#CBD5E1] px-2 py-0.5 font-bold">C: {counts.C}</span>
                      <span className="rounded bg-white border border-[#CBD5E1] px-2 py-0.5 font-bold">D: {counts.D}</span>
                    </div>
                  );
                })()}

                {/* Subject & Topic Destination Breakdown */}
                {bulkDestinationBreakdown.length > 0 && (
                  <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
                    <div className="bg-[#EEF2F7] px-3 py-2 text-[11px] font-bold uppercase text-[#0B1F3A]">
                      Where These Questions Will Be Saved (Check Before Confirming)
                    </div>
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E2E8F0] text-[#64748B]">
                        <tr>
                          <th className="px-3 py-2">Subject</th>
                          <th className="px-3 py-2">Topic</th>
                          <th className="px-3 py-2">Type</th>
                          <th className="px-3 py-2 text-right">Questions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {bulkDestinationBreakdown.map((row) => (
                          <tr key={`${row.subjectId}-${row.topicName}-${row.sourceType}`}>
                            <td className="px-3 py-2 font-bold text-[#0B1F3A]">
                              {getSubjectName(row.subjectId)}
                            </td>
                            <td className="px-3 py-2 font-medium text-[#334155]">
                              {row.topicName}
                            </td>
                            <td className="px-3 py-2 text-[#64748B]">{row.sourceType}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">
                              {row.count}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Failed Rows Inline Summary (clickable to remove individually or all at once) */}
                {bulkResult.failedRows.length > 0 && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2 text-xs text-red-900">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold">
                        Rows with errors / skipped ({bulkResult.failedRows.length}) — click Remove to clear any row:
                      </div>
                      <button
                        type="button"
                        onClick={clearAllBulkFailedRows}
                        className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3 w-3" /> Remove All Errors
                      </button>
                    </div>
                    <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                      {bulkResult.failedRows.map((f, idx) => (
                        <div
                          key={`${f.rowNumber}-${f.questionId}-${idx}`}
                          className="flex items-start justify-between gap-2 rounded-md border border-red-200/80 bg-white px-2.5 py-2"
                        >
                          <div className="font-mono text-[11px] text-red-900 leading-snug">
                            <strong>Row {f.rowNumber}</strong> ({f.questionId}): {f.reason}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeBulkFailedRow(idx)}
                            title="Remove this error row"
                            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-red-50 px-2 py-1 text-[11px] font-bold text-red-700 hover:bg-red-600 hover:text-white transition"
                          >
                            <X className="h-3 w-3" /> Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Optional Valid Questions Preview (remove individual questions before confirming) */}
                {bulkResult.validQuestions.length > 0 && (
                  <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowBulkValidPreview((v) => !v)}
                      className="flex w-full items-center justify-between bg-[#F1F5F9] px-3 py-2 text-left text-[11px] font-bold text-[#0B1F3A] hover:bg-[#E2E8F0] transition"
                    >
                      <span>
                        Review / Remove Valid Questions Before Saving ({bulkResult.validQuestions.length})
                      </span>
                      <span className="text-[#475569]">
                        {showBulkValidPreview ? 'Hide List ▲' : 'Show List ▼'}
                      </span>
                    </button>
                    {showBulkValidPreview && (
                      <div className="max-h-96 overflow-y-auto divide-y divide-[#E2E8F0]">
                        {bulkResult.validQuestions.map((q, idx) => {
                          const subjTopics = topics
                            .filter((t) => t.subjectId === q.subjectId)
                            .sort((a, b) => a.order - b.order);
                          return (
                            <div
                              key={`${q.id}-${idx}`}
                              className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 px-3 py-2.5 text-xs"
                            >
                              <div className="space-y-1.5 min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold text-[#64748B]">
                                  <select
                                    aria-label={`Topic for question ${idx + 1}`}
                                    value={q.topicId}
                                    onChange={(e) => {
                                      const nextTopicId = e.target.value;
                                      setBulkResult((prev) => {
                                        if (!prev) return prev;
                                        const nextValid = prev.validQuestions.map((item, i) =>
                                          i === idx ? { ...item, topicId: nextTopicId } : item
                                        );
                                        return { ...prev, validQuestions: nextValid };
                                      });
                                    }}
                                    className="max-w-[260px] rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 text-[11px] font-bold text-[#0B1F3A] focus:outline-none focus:ring-1 focus:ring-[#D4A017]"
                                  >
                                    {subjTopics.map((tp) => (
                                      <option key={tp.id} value={tp.id}>
                                        {tp.order}. {tp.name}
                                      </option>
                                    ))}
                                  </select>
                                  <span className="font-mono">Ans: {q.correctAnswer}</span>
                                </div>
                                <div className="text-[#0F172A] leading-snug">
                                  <strong className="mr-1">{idx + 1}.</strong>
                                  {q.text}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeBulkValidQuestion(idx)}
                                title="Remove this question from the upload"
                                className="inline-flex shrink-0 items-center gap-1 self-start rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-bold text-red-700 hover:bg-red-600 hover:text-white transition"
                              >
                                <Trash2 className="h-3 w-3" /> Remove
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {bulkResult.validQuestions.length === 0 && bulkResult.failedRows.length === 0 && (
                  <div className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-xs text-[#475569]">
                    All rows have been removed from this preview. Upload or paste a new set of questions when you are ready.
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkResult.validQuestions.length === 0 || aiVerifyingAnswersBusy}
                    onClick={() => void handleConfirmBulkImport()}
                    className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] disabled:opacity-40"
                  >
                    {aiVerifyingAnswersBusy
                      ? aiVerifyProgress || 'AI Verifying Answers…'
                      : `Confirm Upload (${bulkResult.validQuestions.length} Valid)`}
                  </button>
                  {bulkResult.failedRows.length > 0 && (
                    <button
                      type="button"
                      onClick={downloadErrorReport}
                      className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                    >
                      Download Error Report (CSV)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={clearBulkPreview}
                    className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#475569] hover:bg-[#F1F5F9]"
                  >
                    Discard Preview
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Uploaded Files & Sizes History */}
          <div className="rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
              <div>
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#0B1F3A]">
                  <Database className="h-4 w-4 text-[#D4A017]" />
                  Uploaded Files History ({allUploadedFiles.length})
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  {allUploadedFiles.length === 0
                    ? 'Every uploaded PDF, image, TXT, CSV, or XLSX file will be listed here with its exact file size.'
                    : `Showing ${allUploadedFiles.length} uploaded file${allUploadedFiles.length === 1 ? '' : 's'} · Total size: ${formatFileSize(totalUploadedBytes)}`}
                </p>
              </div>
              {totalUploadedBytes > 0 && (
                <span className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1 font-mono text-xs font-bold text-[#0B1F3A] tabular-nums">
                  {formatFileSize(totalUploadedBytes)}
                </span>
              )}
            </div>
            {allUploadedFiles.length === 0 ? (
              <div className="p-5 text-xs text-[#64748B]">
                No uploaded files recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    <tr>
                      <th className="px-4 py-2.5">File Name</th>
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5">Size</th>
                      <th className="px-4 py-2.5">Questions</th>
                      <th className="px-4 py-2.5">Subject / Status</th>
                      <th className="px-4 py-2.5">Uploaded</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {allUploadedFiles.map((uf) => (
                      <tr key={uf.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-2.5 font-semibold text-[#0B1F3A]">
                          <div className="flex items-center gap-2 max-w-[280px]">
                            {uf.fileType === 'spreadsheet' ? (
                              <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700" />
                            ) : uf.fileType === 'image' ? (
                              <ImageIcon className="h-4 w-4 shrink-0 text-sky-700" />
                            ) : (
                              <FileText className="h-4 w-4 shrink-0 text-[#D4A017]" />
                            )}
                            <span className="truncate" title={uf.fileName}>
                              {uf.fileName}
                            </span>
                          </div>
                          {uf.note && (
                            <div className="mt-0.5 truncate max-w-[280px] text-[10px] text-[#64748B]">
                              {uf.note}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 uppercase text-[10px] font-bold text-[#475569]">
                          {uf.fileType}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] font-bold text-[#0B1F3A] tabular-nums whitespace-nowrap">
                          {formatFileSize(uf.fileSizeBytes)}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums text-[#334155]">
                          {uf.questionCount > 0 ? uf.questionCount : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-[11px] text-[#475569]">
                          <div>{uf.subjectId ? getSubjectName(uf.subjectId) : '—'}</div>
                          {uf.status && (
                            <div
                              className={`text-[10px] font-bold uppercase ${
                                uf.status === 'approved' ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {uf.status}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                          {new Date(uf.uploadedAt).toLocaleString([], {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {uf.source === 'local' ? (
                            <button
                              type="button"
                              onClick={() => removeUploadedFile(uf.id)}
                              className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-bold text-red-700 hover:bg-red-100"
                              title="Remove from upload history (does not delete saved questions)"
                            >
                              <Trash2 className="h-3 w-3" /> Clear
                            </button>
                          ) : (
                            <span className="text-[10px] text-[#94A3B8]">Synced</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'novels' && (
        <div className="mt-6">
          <AdminNovelsManager
            getAdminAuthHeaders={getAdminAuthHeaders}
            promptAdminUnlock={promptAdminUnlock}
            questions={questions}
            onBulkImportQuestions={onBulkImport}
          />
        </div>
      )}

      {/* AI POSSIBLE QUESTION GENERATOR */}
      {tab === 'ai' && (
        <div className="mt-6 rounded-2xl border border-[#CBD5E1] bg-white p-6 space-y-4 max-w-2xl">
          <h2 className="inline-flex items-center gap-2 font-display text-xl font-bold text-[#0B1F3A]">
            <Sparkles className="h-5 w-5 text-[#D4A017]" />
            Generate Possible JAMB Practice Questions
          </h2>
          <p className="text-xs text-[#475569]">
            Uses server-side Gemini API to generate original, syllabus-aligned practice items
            placed strictly into the <strong>Draft Review Queue</strong> (never labelled as past
            questions).
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={aiSubj}
              onChange={(e) => {
                const sid = e.target.value as SubjectId;
                setAiSubj(sid);
                const first = topics.find((t) => t.subjectId === sid);
                if (first) setAiTopic(first.name);
              }}
              className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <input
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder="Topic name"
              className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
            />
            <input
              value={aiSubtopic}
              onChange={(e) => setAiSubtopic(e.target.value)}
              placeholder="Subtopic (optional)"
              className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <select
                value={aiDiff}
                onChange={(e) => setAiDiff(e.target.value as DifficultyLevel)}
                className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
              <select
                value={aiCount}
                onChange={(e) => setAiCount(Number(e.target.value))}
                className="w-20 rounded-lg border border-[#CBD5E1] px-2 py-2 text-sm"
              >
                {[1, 2, 3, 5, 8, 10].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#334155]">
            <input
              type="checkbox"
              checked={aiMarkFree}
              onChange={(e) => setAiMarkFree(e.target.checked)}
            />
            Make generated questions free preview (leave unchecked so only 2 stay free and the rest lock behind subject payment)
          </label>
          <button
            type="button"
            disabled={aiBusy}
            onClick={() => void handleGenerateAi()}
            className="rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-bold text-[#FDE047] disabled:opacity-50"
          >
            {aiBusy ? 'Generating...' : 'Generate into Draft Queue'}
          </button>
          {aiMsg && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs font-semibold text-sky-900">
              {aiMsg}
            </div>
          )}
        </div>
      )}

      {/* REFERRALS & ₦100 AIRTIME */}
      {tab === 'referrals' && (() => {
        const totalInvites = referrals.length;
        const waitingCount = referrals.filter((r) => !r.subscribed && r.airtimeStatus === 'waiting').length;
        const eligibleCount = referrals.filter((r) => r.airtimeStatus === 'eligible').length;
        const paidCount = referrals.filter((r) => r.airtimeStatus === 'paid').length;
        return (
          <div className="mt-6 space-y-5">
            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="inline-flex items-center gap-2 font-display text-xl font-bold text-[#0B1F3A]">
                    <Gift className="h-5 w-5 text-[#D4A017]" />
                    Student Referrals &amp; ₦100 Airtime Rewards
                  </h2>
                  <p className="mt-1 text-xs text-[#475569]">
                    When a student invites a friend using their personal referral link and the friend subscribes to the ₦2,000 4-subject pack, the inviter earns <strong>₦100 airtime</strong>.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div className="text-[11px] font-bold uppercase text-[#64748B]">Total Invites</div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                    {totalInvites}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-[11px] font-bold uppercase text-slate-600">Awaiting Payment</div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-slate-800 tabular-nums">
                    {waitingCount}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
                  <div className="text-[11px] font-bold uppercase text-amber-900">₦100 Airtime Owed</div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-amber-950 tabular-nums">
                    {eligibleCount}
                    <span className="ml-1.5 text-xs font-mono font-bold text-amber-800">
                      ({formatNaira(eligibleCount * 100)})
                    </span>
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <div className="text-[11px] font-bold uppercase text-emerald-900">Airtime Sent</div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-emerald-950 tabular-nums">
                    {paidCount}
                    <span className="ml-1.5 text-xs font-mono font-bold text-emerald-800">
                      ({formatNaira(paidCount * 100)})
                    </span>
                  </div>
                </div>
              </div>

              {referrals.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center text-xs text-[#64748B]">
                  No referrals recorded yet. As students share their invite links from the Student Dashboard, every new registration and phone number will appear here automatically.
                </div>
              ) : (
                <div className="space-y-3">
                  {referrals.map((ref) => {
                    const inviterStudent = students.find(
                      (s) =>
                        (s.studentCode || '').trim().toUpperCase() ===
                        (ref.referrerCode || '').trim().toUpperCase()
                    );
                    const inviterName = ref.referrerName || inviterStudent?.fullName || `Code ${ref.referrerCode}`;
                    const inviterPhone = ref.referrerPhone || inviterStudent?.whatsapp || 'Not added yet';
                    const inviterWaDigits = inviterPhone.replace(/\D/g, '');
                    const inviteeWaDigits = (ref.referredPhone || '').replace(/\D/g, '');
                    const statusBadge =
                      ref.airtimeStatus === 'paid'
                        ? { cls: 'bg-emerald-100 text-emerald-900 border-emerald-300', label: '₦100 Airtime Sent' }
                        : ref.airtimeStatus === 'eligible'
                        ? { cls: 'bg-amber-100 text-amber-950 border-amber-300', label: 'Subscribed · Send ₦100' }
                        : { cls: 'bg-slate-100 text-slate-700 border-slate-300', label: 'Waiting for Subscription' };
                    return (
                      <div
                        key={ref.id}
                        className="rounded-xl border border-[#CBD5E1] bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                      >
                        <div className="grid gap-3 sm:grid-cols-2 flex-1 text-xs">
                          <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3 space-y-1">
                            <div className="text-[10px] font-bold uppercase text-[#64748B]">
                              Inviter (Earns ₦100 Airtime)
                            </div>
                            <div className="font-bold text-[#0B1F3A]">{inviterName}</div>
                            <div className="font-mono text-[11px] text-[#475569]">
                              Code: <strong>{ref.referrerCode}</strong>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <span className="inline-flex items-center gap-1 font-mono font-bold text-[#0B1F3A]">
                                <Phone className="h-3 w-3 text-[#15803D]" /> {inviterPhone}
                              </span>
                              {inviterWaDigits.length >= 10 && (
                                <button
                                  type="button"
                                  onClick={() => copyText(`inviter-${ref.id}`, inviterPhone)}
                                  className="rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#0B1F3A]"
                                >
                                  {copiedKey === `inviter-${ref.id}` ? 'Copied' : 'Copy'}
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3 space-y-1">
                            <div className="text-[10px] font-bold uppercase text-[#64748B]">
                              Invited Student (New Registration)
                            </div>
                            <div className="font-bold text-[#0B1F3A]">{ref.referredName || 'Student'}</div>
                            <div className="text-[11px] text-[#475569] break-all">{ref.referredEmail}</div>
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <span className="inline-flex items-center gap-1 font-mono font-bold text-[#0B1F3A]">
                                <Phone className="h-3 w-3 text-sky-700" /> {ref.referredPhone || 'Missing'}
                              </span>
                              {inviteeWaDigits.length >= 10 && (
                                <a
                                  href={`https://wa.me/${inviteeWaDigits.startsWith('0') ? `234${inviteeWaDigits.slice(1)}` : inviteeWaDigits}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
                                >
                                  <MessageCircle className="h-3 w-3" /> WhatsApp
                                </a>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-2 shrink-0">
                          <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${statusBadge.cls}`}>
                            {statusBadge.label}
                          </span>
                          <span className="text-[10px] text-[#64748B]">
                            Joined {new Date(ref.createdAt).toLocaleDateString()}
                          </span>
                          {ref.airtimeStatus !== 'paid' && onMarkReferralPaid && (
                            <button
                              type="button"
                              disabled={payingReferralId === ref.id}
                              onClick={async () => {
                                setPayingReferralId(ref.id);
                                const res = await onMarkReferralPaid({
                                  ...ref,
                                  referrerUid: ref.referrerUid || inviterStudent?.uid,
                                  referrerName: inviterName,
                                  referrerPhone: inviterPhone === 'Not added yet' ? '' : inviterPhone,
                                });
                                setPayingReferralId(null);
                                if (res.message) setActionBanner(res.message);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-[#FDE047] hover:bg-[#132C4E] disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {payingReferralId === ref.id ? 'Saving…' : 'Mark ₦100 Airtime Sent'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* STUDY GROUPS VERIFICATION */}
      {tab === 'groups' && (() => {
        const pendingCount = studyGroups.filter((g) => g.status === 'pending').length;
        const approvedCount = studyGroups.filter((g) => g.status === 'approved').length;
        const rejectedCount = studyGroups.filter((g) => g.status === 'rejected').length;
        const liveCount = studyGroups.filter((g) => g.isLive).length;
        const filteredGroups = studyGroups.filter((g) =>
          groupFilter === 'all' ? true : g.status === groupFilter
        );
        const subjectLabel = (sid: string) =>
          sid === 'all'
            ? 'All Science Subjects'
            : subjects.find((s) => s.id === sid)?.name || sid;
        const officialGroup = studyGroups.find(
          (g) => g.id === 'official-topicedge-utme'
        );
        const competitionGroup = studyGroups.find(
          (g) => g.id === 'official-topicedge-competition'
        );
        const interactionGroup = studyGroups.find(
          (g) => g.id === 'official-topicedge-interaction'
        );

        return (
          <div className="mt-6 space-y-5">
            {/* Official TopicEdge UTME Owner Hub Card */}
            <div className="rounded-2xl border-2 border-[#D4A017] bg-[#0B1F3A] p-5 text-white space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#D4A017]/20 border border-[#D4A017]/60 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FDE047]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {officialGroup ? 'Official Verified · Active' : 'Owner Hub Setup'}
                  </div>
                  <h2 className="font-display text-xl font-extrabold">
                    TopicEdge UTME — Official Verified Group
                  </h2>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {officialGroup
                      ? 'Your official app-owner group is pinned at the top of Study Chat with a permanent Verified badge. Keep it on Announcements Only so only you post updates (zero spam), or switch to Open Q&A whenever you want student replies.'
                      : 'Create your official verified group named "TopicEdge UTME". It is permanently verified right away (no 200-member wait) and defaults to Announcements Only so you do not have to run daily lesson classes.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!officialGroup && onCreateOfficialGroup && (
                    <button
                      type="button"
                      disabled={groupBusyId === 'official-create'}
                      onClick={async () => {
                        setGroupBusyId('official-create');
                        const res = await onCreateOfficialGroup();
                        setGroupBusyId(null);
                        if (res.ok) {
                          setActionBanner('Official Verified "TopicEdge UTME" group created and pinned at the top of Study Chat.');
                        } else {
                          setActionBanner(res.error || 'Could not create official group.');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4A017] px-4 py-2.5 text-xs font-extrabold text-[#0B1F3A] hover:bg-[#FDE047] disabled:opacity-50"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      {groupBusyId === 'official-create' ? 'Creating…' : 'Create Official Group'}
                    </button>
                  )}

                  {officialGroup && onToggleGroupPostMode && (
                    <button
                      type="button"
                      disabled={groupBusyId === officialGroup.id}
                      onClick={async () => {
                        const nextMode =
                          officialGroup.postMode === 'announcements' ? 'open' : 'announcements';
                        setGroupBusyId(officialGroup.id);
                        const res = await onToggleGroupPostMode(officialGroup.id, nextMode);
                        setGroupBusyId(null);
                        if (res.ok) {
                          setActionBanner(
                            nextMode === 'announcements'
                              ? '"TopicEdge UTME" is now set to Announcements Only (only you can post).'
                              : '"TopicEdge UTME" is now set to Open Q&A (Pure English Only).'
                          );
                        } else {
                          setActionBanner(res.error || 'Could not change posting mode.');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-50"
                    >
                      <Megaphone className="h-3.5 w-3.5 text-[#FDE047]" />
                      {officialGroup.postMode === 'announcements'
                        ? 'Mode: Announcements Only'
                        : 'Mode: Open Q&A'}
                    </button>
                  )}

                  {officialGroup && onOpenStudyGroup && (
                    <button
                      type="button"
                      onClick={() => onOpenStudyGroup(officialGroup.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4A017] px-4 py-2.5 text-xs font-extrabold text-[#0B1F3A] hover:bg-[#FDE047]"
                    >
                      Open Group <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-[11px]">
                <div className="rounded-xl border border-white/15 bg-white/5 p-3">
                  <div className="font-bold text-[#FDE047]">App &amp; Question Drops</div>
                  <div className="mt-0.5 text-slate-200">Alert students when new past questions, diagrams, or mock sets go live.</div>
                </div>
                <div className="rounded-xl border border-white/15 bg-white/5 p-3">
                  <div className="font-bold text-[#FDE047]">Exam &amp; Mock Reminders</div>
                  <div className="mt-0.5 text-slate-200">Share JAMB date updates, study checklists, and weekend Full Mock reminders.</div>
                </div>
                <div className="rounded-xl border border-white/15 bg-white/5 p-3">
                  <div className="font-bold text-[#FDE047]">Payments &amp; Referrals</div>
                  <div className="mt-0.5 text-slate-200">Explain unlock steps, ₦100 airtime referral rules, and general support notices.</div>
                </div>
                <div className="rounded-xl border border-white/15 bg-white/5 p-3">
                  <div className="font-bold text-[#FDE047]">Quick Voice Updates</div>
                  <div className="mt-0.5 text-slate-200">Drop short 30-second voice notes or host occasional Q&amp;A check-ins — no full classes needed.</div>
                </div>
              </div>
            </div>

            {/* Official TopicEdge Competition Weekly Hub & Pre-Day Question Review */}
            <AdminCompetitionPreviewCard
              questions={questions}
              hasCompetitionGroup={Boolean(competitionGroup)}
              isCreatingGroup={groupBusyId === 'competition-create'}
              onCreateGroup={
                onCreateCompetitionGroup
                  ? async () => {
                      setGroupBusyId('competition-create');
                      const res = await onCreateCompetitionGroup();
                      setGroupBusyId(null);
                      if (res.ok) {
                        setActionBanner(
                          'Official Verified "TopicEdge Competition" group created and pinned at the top of Study Chat!'
                        );
                      } else {
                        setActionBanner(
                          res.error || 'Could not create TopicEdge Competition group.'
                        );
                      }
                    }
                  : undefined
              }
              onOpenCompetitionHub={
                competitionGroup && onOpenStudyGroup
                  ? () => onOpenStudyGroup(competitionGroup.id)
                  : undefined
              }
              onBanner={(msg) => setActionBanner(msg)}
            />

            {/* Official TopicEdge Interaction Open Lounge Card */}
            <div className="rounded-2xl border-2 border-emerald-500 bg-gradient-to-r from-[#064E3B] via-[#065F46] to-[#0B1F3A] p-5 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 border border-emerald-300/60 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                  <MessageCircle className="h-3.5 w-3.5" />
                  {interactionGroup ? '3★ Official · Open Lounge Live' : 'Community Interaction Setup'}
                </div>
                <h2 className="font-display text-xl font-extrabold">
                  TopicEdge Interaction — Open Talk for Every Student
                </h2>
                <p className="text-xs text-emerald-50 leading-relaxed">
                  {interactionGroup
                    ? 'Your third official 3-star channel is live! Every student who registers joins all 3 platforms automatically (TopicEdge UTME for announcements, TopicEdge Competition for Saturday contests, and TopicEdge Interaction to meet and talk with students from different schools).'
                    : 'Launch your dedicated official 3-star "TopicEdge Interaction" lounge so every registered student from different schools joins automatically to chat freely, share study tips, voice notes, photos, and PDF books.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!interactionGroup && onCreateInteractionGroup && (
                  <button
                    type="button"
                    disabled={groupBusyId === 'interaction-create'}
                    onClick={async () => {
                      setGroupBusyId('interaction-create');
                      const res = await onCreateInteractionGroup();
                      setGroupBusyId(null);
                      if (res.ok) {
                        setActionBanner('Official Verified "TopicEdge Interaction" lounge created and pinned in Study Chat!');
                      } else {
                        setActionBanner(res.error || 'Could not create TopicEdge Interaction group.');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-extrabold text-[#0B1F3A] hover:bg-emerald-300 disabled:opacity-50"
                  >
                    <MessageCircle className="h-4 w-4" />
                    {groupBusyId === 'interaction-create' ? 'Creating…' : 'Create Interaction Lounge'}
                  </button>
                )}
                {interactionGroup && onOpenStudyGroup && (
                  <button
                    type="button"
                    onClick={() => onOpenStudyGroup(interactionGroup.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-extrabold text-[#0B1F3A] hover:bg-emerald-300"
                  >
                    Open Interaction Lounge <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Live Pending Member Join Requests (Instant Admin Accept / Decline) */}
            {pendingJoinRequests.length > 0 && (
              <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50/70 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="inline-flex items-center gap-2 font-display text-lg font-extrabold text-[#0B1F3A]">
                      <Users className="h-5 w-5 text-emerald-700" />
                      Pending Member Join Requests
                      <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-extrabold text-white">
                        {pendingJoinRequests.length}
                      </span>
                    </h2>
                    <p className="mt-0.5 text-xs text-emerald-950/80">
                      New students requesting to join your study groups appear here instantly. Accept to let them start chatting right away.
                    </p>
                  </div>
                </div>
                <div className="grid gap-2.5 md:grid-cols-2">
                  {pendingJoinRequests.map((req) => {
                    const matchedGroup = studyGroups.find((g) => g.id === req.groupId);
                    const groupLabel =
                      matchedGroup?.name ||
                      (req.groupId.includes('competition')
                        ? 'TopicEdge Competition'
                        : req.groupId.includes('official')
                        ? 'TopicEdge UTME'
                        : req.groupId);
                    const busy = groupBusyId === `join-${req.id}`;
                    return (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white p-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-extrabold text-[#0B1F3A]">
                            {req.name}
                          </div>
                          {req.email && (
                            <div className="truncate text-[11px] text-[#475569]">
                              {req.email}
                            </div>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-semibold text-emerald-800">
                            <span className="rounded-md bg-emerald-100 px-1.5 py-0.5">
                              {groupLabel}
                            </span>
                            <span className="text-[#64748B]">
                              {new Date(req.joinedAt).toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              if (!onAcceptJoinRequest) return;
                              setGroupBusyId(`join-${req.id}`);
                              await onAcceptJoinRequest(req);
                              setGroupBusyId(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              if (!onDeclineJoinRequest) return;
                              setGroupBusyId(`join-${req.id}`);
                              await onDeclineJoinRequest(req);
                              setGroupBusyId(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Decline
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="inline-flex items-center gap-2 font-display text-xl font-bold text-[#0B1F3A]">
                    <Users className="h-5 w-5 text-[#D4A017]" />
                    Study Groups Verification
                  </h2>
                  <p className="mt-1 text-xs text-[#475569]">
                    Every student-requested study group requires your approval before opening. Stars are awarded <strong>automatically</strong> by member count (no manual approval needed): <strong>1★ at 200+</strong>, <strong>2★ at 500+</strong>, and <strong>3★ at 2,000+</strong>. Your official <strong>TopicEdge UTME</strong> account always carries <strong>3★</strong> and hides your personal name and email.
                  </p>
                </div>
                {liveCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-red-50 px-3 py-1 text-xs font-bold text-red-800">
                    <Radio className="h-3.5 w-3.5 animate-pulse" />
                    {liveCount} Live Voice Lesson{liveCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => setGroupFilter('all')}
                  className={`text-left rounded-xl border p-4 transition ${
                    groupFilter === 'all'
                      ? 'border-[#0B1F3A] bg-[#F1F5F9]'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#94A3B8]'
                  }`}
                >
                  <div className="text-[11px] font-bold uppercase text-[#64748B]">All Requests</div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                    {studyGroups.length}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setGroupFilter('pending')}
                  className={`text-left rounded-xl border p-4 transition ${
                    groupFilter === 'pending'
                      ? 'border-amber-500 bg-amber-100/70'
                      : 'border-amber-300 bg-amber-50 hover:border-amber-500'
                  }`}
                >
                  <div className="text-[11px] font-bold uppercase text-amber-900">Pending Review</div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-amber-950 tabular-nums">
                    {pendingCount}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setGroupFilter('approved')}
                  className={`text-left rounded-xl border p-4 transition ${
                    groupFilter === 'approved'
                      ? 'border-emerald-500 bg-emerald-100/70'
                      : 'border-emerald-200 bg-emerald-50 hover:border-emerald-500'
                  }`}
                >
                  <div className="text-[11px] font-bold uppercase text-emerald-900">Verified &amp; Live</div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-emerald-950 tabular-nums">
                    {approvedCount}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setGroupFilter('rejected')}
                  className={`text-left rounded-xl border p-4 transition ${
                    groupFilter === 'rejected'
                      ? 'border-red-500 bg-red-100/70'
                      : 'border-red-200 bg-red-50 hover:border-red-400'
                  }`}
                >
                  <div className="text-[11px] font-bold uppercase text-red-900">Rejected</div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-red-950 tabular-nums">
                    {rejectedCount}
                  </div>
                </button>
              </div>

              {filteredGroups.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center text-xs text-[#64748B]">
                  {groupFilter === 'all'
                    ? 'No study group requests submitted yet. When students apply from Study Chat, their requests will appear here for verification.'
                    : `No ${groupFilter} study groups found.`}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredGroups.map((g) => {
                    const isOfficialRow = Boolean(
                      g.isOfficial ||
                        g.id === 'official-topicedge-utme' ||
                        g.id === 'official-topicedge-competition'
                    );
                    const creator = students.find((s) => s.uid === g.creatorUid);
                    const creatorDisplayName = isOfficialRow ? 'TopicEdge UTME' : g.creatorName;
                    const creatorEmail = isOfficialRow
                      ? 'Hidden (Official Brand Account)'
                      : creator?.email || 'Lookup unavailable';
                    const creatorPhone = isOfficialRow
                      ? 'Official Channel'
                      : creator?.whatsapp || 'Not provided';
                    const waDigits = isOfficialRow ? '' : creatorPhone.replace(/\D/g, '');
                    const isRejecting = rejectGroupId === g.id;
                    const isConfirmingDelete = confirmDeleteGroupId === g.id;
                    const badgeClass =
                      g.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                        : g.status === 'rejected'
                        ? 'bg-red-100 text-red-900 border-red-300'
                        : 'bg-amber-100 text-amber-950 border-amber-300';

                    return (
                      <div
                        key={g.id}
                        className="rounded-xl border border-[#CBD5E1] bg-white p-4 space-y-3"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                          <div className="space-y-2 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                                {g.name}
                              </h3>
                              {isOfficialRow ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-[#D4A017] bg-[#0B1F3A] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#FDE047]">
                                  <span className="inline-flex items-center gap-0.5">
                                    <Star className="h-2.5 w-2.5 fill-current" />
                                    <Star className="h-2.5 w-2.5 fill-current" />
                                    <Star className="h-2.5 w-2.5 fill-current" />
                                  </span>
                                  Official Verified
                                </span>
                              ) : (
                                <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${badgeClass}`}>
                                  {g.status === 'approved' ? 'Accepted' : g.status}
                                </span>
                              )}
                              {g.postMode === 'announcements' && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                                  <Megaphone className="h-3 w-3" /> Announcements Only
                                </span>
                              )}
                              <span className="rounded-full bg-[#EEF2F7] px-2.5 py-0.5 text-[10px] font-bold text-[#0B1F3A]">
                                {subjectLabel(g.subject)}
                              </span>
                            </div>

                            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#334155] space-y-1">
                              <div className="text-[10px] font-bold uppercase text-[#64748B]">
                                Reason for Creating Group
                              </div>
                              <p className="leading-relaxed whitespace-pre-wrap">{g.reason}</p>
                            </div>

                            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                              <div className="rounded-lg border border-[#E2E8F0] px-3 py-2">
                                <div className="text-[10px] font-bold uppercase text-[#64748B]">Creator</div>
                                <div className="font-bold text-[#0B1F3A] truncate">{creatorDisplayName}</div>
                                <div className="text-[11px] text-[#475569] break-all">{creatorEmail}</div>
                              </div>
                              <div className="rounded-lg border border-[#E2E8F0] px-3 py-2">
                                <div className="text-[10px] font-bold uppercase text-[#64748B]">Phone / WhatsApp</div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                  <span className="inline-flex items-center gap-1 font-mono font-bold text-[#0B1F3A]">
                                    <Phone className="h-3 w-3 text-[#15803D]" /> {creatorPhone}
                                  </span>
                                  {waDigits.length >= 10 && (
                                    <a
                                      href={`https://wa.me/${waDigits.startsWith('0') ? `234${waDigits.slice(1)}` : waDigits}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
                                    >
                                      <MessageCircle className="h-3 w-3" /> WhatsApp
                                    </a>
                                  )}
                                </div>
                              </div>
                              <div className="rounded-lg border border-[#E2E8F0] px-3 py-2">
                                <div className="text-[10px] font-bold uppercase text-[#64748B]">Group Size</div>
                                <div className="font-bold text-[#0B1F3A]">
                                  Planned: <span className="font-mono">{g.plannedMembers}</span> members
                                </div>
                                <div className="text-[11px] text-[#475569]">
                                  Voice cap: <span className="font-mono">{g.maxListeners || 200}</span> · Requested {new Date(g.createdAt).toLocaleDateString()}
                                </div>
                              </div>
                            </div>

                            {g.status === 'rejected' && g.rejectionReason && (
                              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                                <strong>Rejection Reason:</strong> {g.rejectionReason}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap lg:flex-col items-stretch gap-2 shrink-0 lg:w-44">
                            {g.status !== 'approved' && onReviewStudyGroup && (
                              <button
                                type="button"
                                disabled={groupBusyId === g.id}
                                onClick={async () => {
                                  setGroupBusyId(g.id);
                                  const res = await onReviewStudyGroup(g.id, 'approved');
                                  setGroupBusyId(null);
                                  if (res.ok) {
                                    setActionBanner(`Verified "${g.name}". It is now visible to students in Study Chat.`);
                                  } else {
                                    setActionBanner(res.error || 'Could not approve study group.');
                                  }
                                }}
                                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {groupBusyId === g.id ? 'Saving…' : 'Approve (Verify)'}
                              </button>
                            )}

                            {g.status !== 'rejected' && onReviewStudyGroup && !isRejecting && (
                              <button
                                type="button"
                                disabled={groupBusyId === g.id}
                                onClick={() => {
                                  setRejectGroupId(g.id);
                                  setRejectGroupReason('');
                                  setConfirmDeleteGroupId(null);
                                }}
                                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                              >
                                <XCircle className="h-3.5 w-3.5" /> Reject
                              </button>
                            )}

                            {onDeleteStudyGroup && !isConfirmingDelete && (
                              <button
                                type="button"
                                disabled={groupBusyId === g.id}
                                onClick={() => {
                                  setConfirmDeleteGroupId(g.id);
                                  setRejectGroupId(null);
                                }}
                                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-bold text-[#475569] hover:bg-slate-100 hover:text-red-700 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Delete
                              </button>
                            )}

                            {onDeleteStudyGroup && isConfirmingDelete && (
                              <div className="rounded-lg border border-red-300 bg-red-50 p-2 space-y-2 text-[11px] text-red-900">
                                <div className="font-bold">Delete this group permanently?</div>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    disabled={groupBusyId === g.id}
                                    onClick={async () => {
                                      setGroupBusyId(g.id);
                                      const res = await onDeleteStudyGroup(g.id);
                                      setGroupBusyId(null);
                                      setConfirmDeleteGroupId(null);
                                      if (res.ok) {
                                        setActionBanner(`Deleted study group "${g.name}".`);
                                      } else {
                                        setActionBanner(res.error || 'Could not delete group.');
                                      }
                                    }}
                                    className="flex-1 rounded bg-red-600 px-2 py-1 font-bold text-white hover:bg-red-700 disabled:opacity-50"
                                  >
                                    {groupBusyId === g.id ? 'Deleting…' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteGroupId(null)}
                                    className="flex-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 font-bold text-[#334155]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {isRejecting && onReviewStudyGroup && (
                          <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
                            <label className="block text-xs font-bold text-red-950">
                              Reason for rejecting &ldquo;{g.name}&rdquo;
                            </label>
                            <textarea
                              rows={2}
                              value={rejectGroupReason}
                              onChange={(e) => setRejectGroupReason(e.target.value)}
                              placeholder="e.g. Please explain your study schedule and confirm how you will gather 50+ science students."
                              className="w-full rounded-lg border border-red-300 bg-white p-2 text-xs focus:outline-none focus:ring-2 focus:ring-red-400"
                            />
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={groupBusyId === g.id}
                                onClick={async () => {
                                  setGroupBusyId(g.id);
                                  const reason =
                                    rejectGroupReason.trim() ||
                                    'Please provide a clearer study plan and confirm 50+ planned members.';
                                  const res = await onReviewStudyGroup(g.id, 'rejected', reason);
                                  setGroupBusyId(null);
                                  setRejectGroupId(null);
                                  setRejectGroupReason('');
                                  if (res.ok) {
                                    setActionBanner(`Rejected "${g.name}" with feedback.`);
                                  } else {
                                    setActionBanner(res.error || 'Could not reject group.');
                                  }
                                }}
                                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                {groupBusyId === g.id ? 'Saving…' : 'Confirm Rejection'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectGroupId(null);
                                  setRejectGroupReason('');
                                }}
                                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-bold text-[#334155]"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* SETTINGS & STUDENTS */}
      {tab === 'settings' && (
        <div className="mt-6 space-y-6">
          {/* Competition Performance Pie Chart Score Boundaries */}
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6 space-y-4">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0B1F3A]">
              <BarChart3 className="h-5 w-5 text-[#D4A017]" />
              Competition Analytics Boundaries (Pie Chart)
            </h2>
            <p className="text-xs text-[#64748B]">
              Configure the percentage cutoffs used to classify Saturday competition scores as
              <strong> Passed</strong>, <strong>Average</strong>, or <strong>Failed</strong> on the
              student-visible performance pie chart.
            </p>
            <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
              <div>
                <label className="block text-xs font-bold text-[#475569] mb-1">
                  Passed Minimum (%)
                </label>
                <input
                  type="number"
                  min={20}
                  max={100}
                  value={compPassedMin}
                  onChange={(e) => setCompPassedMin(Number(e.target.value) || 60)}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#475569] mb-1">
                  Average Minimum (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={Math.max(10, compPassedMin - 1)}
                  value={compAvgMin}
                  onChange={(e) => setCompAvgMin(Number(e.target.value) || 40)}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
              <button
                type="button"
                disabled={compThresholdBusy}
                onClick={async () => {
                  const safePassed = Math.max(20, Math.min(100, compPassedMin));
                  const safeAvg = Math.max(0, Math.min(safePassed - 1, compAvgMin));
                  setCompThresholdBusy(true);
                  setCompThresholdMsg('');
                  const res = await supabaseSaveCompetitionThresholds({
                    passedMinPct: safePassed,
                    averageMinPct: safeAvg,
                  });
                  setCompThresholdBusy(false);
                  if (res.ok) {
                    setCompPassedMin(safePassed);
                    setCompAvgMin(safeAvg);
                    setCompThresholdMsg(
                      `Saved! Passed ≥ ${safePassed}%, Average ${safeAvg}%–${(safePassed - 0.1).toFixed(1)}%, Failed < ${safeAvg}%.`
                    );
                  } else {
                    setCompThresholdMsg(
                      res.error || 'Could not save boundaries. Ensure platform_settings SQL migration has been run.'
                    );
                  }
                }}
                className="rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
              >
                {compThresholdBusy ? 'Saving...' : 'Save Pie Chart Thresholds'}
              </button>
            </div>
            {compThresholdMsg && (
              <p className="text-xs font-semibold text-emerald-800">{compThresholdMsg}</p>
            )}
          </div>

          {/* 4-Digit Admin PIN Security */}
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0B1F3A]">
                <KeyRound className="h-5 w-5 text-[#D4A017]" />
                4-Digit Admin PIN Security
              </h2>
              {onLockConsole && (
                <button
                  type="button"
                  onClick={onLockConsole}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                >
                  <Lock className="h-3.5 w-3.5" /> Lock Now
                </button>
              )}
            </div>
            {adminPinSource === 'env' ? (
              <p className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
                Your 4-digit Admin PIN is currently managed via <strong>ADMIN_PIN</strong> in{' '}
                <strong>Settings → Secrets</strong>. Update it there anytime to change your PIN.
              </p>
            ) : (
              <form
                className="grid gap-3 sm:grid-cols-4 sm:items-end"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPinMsg(null);
                  if (!/^\d{4}$/.test(curPin) || !/^\d{4}$/.test(newPin)) {
                    setPinMsg({ type: 'err', text: 'Enter exactly 4 numbers for both PIN fields.' });
                    return;
                  }
                  if (newPin !== confirmNewPin) {
                    setPinMsg({ type: 'err', text: 'New PIN and confirmation do not match.' });
                    return;
                  }
                  setPinBusy(true);
                  try {
                    const idToken = await getAuthIdToken();
                    const res = await fetch('/api/admin/pin/change', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
                        ...(adminPinToken ? { 'x-admin-pin-token': adminPinToken } : {}),
                      },
                      body: JSON.stringify({ currentPin: curPin, newPin }),
                    });
                    const data = (await res.json()) as { token?: string; error?: string };
                    if (!res.ok) throw new Error(data.error || 'Could not change PIN.');
                    if (data.token && onPinTokenUpdated) onPinTokenUpdated(data.token);
                    setCurPin('');
                    setNewPin('');
                    setConfirmNewPin('');
                    setPinMsg({ type: 'ok', text: 'Your 4-digit Admin PIN has been updated.' });
                  } catch (err) {
                    setPinMsg({
                      type: 'err',
                      text: err instanceof Error ? err.message : 'PIN update failed.',
                    });
                  } finally {
                    setPinBusy(false);
                  }
                }}
              >
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#64748B]">
                    Current PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={curPin}
                    onChange={(e) => setCurPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-center font-mono text-sm tracking-[0.35em]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#64748B]">
                    New 4-Digit PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-center font-mono text-sm tracking-[0.35em]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#64748B]">
                    Confirm New PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={confirmNewPin}
                    onChange={(e) => setConfirmNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-center font-mono text-sm tracking-[0.35em]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={pinBusy}
                  className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
                >
                  {pinBusy ? 'Saving...' : 'Update PIN'}
                </button>
              </form>
            )}
            {pinMsg && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  pinMsg.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-red-200 bg-red-50 text-red-800'
                }`}
              >
                {pinMsg.text}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
              CBT & Pricing Settings
            </h2>
            <label className="inline-flex items-center gap-2.5 text-sm font-medium text-[#334155]">
              <input
                type="checkbox"
                checked={settings.allowCalculatorInStrictCbt}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    allowCalculatorInStrictCbt: e.target.checked,
                  })
                }
              />
              Allow scientific calculator inside Strict JAMB CBT mode (disabled by default)
            </label>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 pt-2">
              {subjects.map((s) => (
                <div key={s.id} className="rounded-xl border border-[#E2E8F0] p-3.5 space-y-2">
                  <div className="font-bold text-sm text-[#0B1F3A]">{s.name}</div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={s.priceNaira}
                      onChange={(e) =>
                        onUpdateSubject({ ...s, priceNaira: Math.max(0, Number(e.target.value)) })
                      }
                      className="w-24 rounded border border-[#CBD5E1] px-2 py-1 text-xs font-mono"
                      aria-label={`${s.name} price`}
                    />
                    <input
                      type="number"
                      value={s.accessDays}
                      onChange={(e) =>
                        onUpdateSubject({ ...s, accessDays: Math.max(1, Number(e.target.value)) })
                      }
                      className="w-20 rounded border border-[#CBD5E1] px-2 py-1 text-xs font-mono"
                      aria-label={`${s.name} access days`}
                    />
                    <span className="self-center text-[11px] text-[#64748B]">days</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#CBD5E1] bg-white overflow-x-auto">
            <div className="border-b border-[#E2E8F0] px-5 py-3.5 font-display text-base font-bold text-[#0B1F3A]">
              Registered Students ({students.length})
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F8FB] uppercase text-[#475569]">
                <tr>
                  <th className="px-4 py-2.5">Student</th>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Unlocked</th>
                  <th className="px-4 py-2.5">Manual Grant</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {students.map((st) => {
                  const unlocked = entitlements
                    .filter((e) => e.studentId === st.uid && e.active)
                    .map((e) => e.subjectId)
                    .join(', ');
                  return (
                    <tr key={st.uid}>
                      <td className="px-4 py-2.5 font-semibold text-[#0B1F3A]">
                        {st.fullName}
                        <div className="font-normal text-[#64748B]">{st.email}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono">{st.studentCode}</td>
                      <td className="px-4 py-2.5 capitalize">{unlocked || 'Free only'}</td>
                      <td className="px-4 py-2.5 flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            subjects.forEach((sub) =>
                              onGrantManualEntitlement(
                                st.uid,
                                sub.id,
                                `Unlocked all 5 subjects for ${st.fullName}`
                              )
                            );
                            setActionBanner(
                              `Unlocked all ${subjects.length} subjects for ${st.fullName}!`
                            );
                          }}
                          className="rounded border border-emerald-400 bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-700"
                        >
                          All 5
                        </button>
                        {subjects.map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => onGrantManualEntitlement(st.uid, sub.id)}
                            className="rounded border border-[#CBD5E1] px-2 py-0.5 text-[10px] font-bold hover:bg-[#FEF9C3]"
                          >
                            +{sub.shortName.slice(0, 4)}
                          </button>
                        ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5">
            <h3 className="font-display text-base font-bold text-[#0B1F3A] mb-3">
              Admin Audit Log
            </h3>
            <div className="space-y-1.5 text-xs font-mono text-[#334155]">
              {auditLogs.slice(0, 10).map((log) => (
                <div key={log.id} className="rounded bg-[#F8FAFC] px-3 py-1.5 border border-[#E2E8F0]">
                  [{new Date(log.createdAt).toLocaleString()}] {log.actorEmail} — {log.action} ({log.targetId}) {log.note}
                </div>
              ))}
              {auditLogs.length === 0 && <div className="text-[#94A3B8]">No audit entries yet.</div>}
            </div>
          </div>
        </div>
      )}

      {/* Proof Preview Modal */}
      {proofModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setProofModal(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
                Payment Proof — {proofModal.studentName}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {proofModal.proofUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() => openFullReceipt(proofModal)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                    >
                      <Maximize2 className="h-3.5 w-3.5" /> Full Clear View
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveReceipt(proofModal)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-[#FDE047] hover:bg-[#132C50]"
                    >
                      <Download className="h-3.5 w-3.5" /> Save Receipt
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setProofModal(null)}
                  className="rounded-lg p-1 text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0B1F3A]"
                  aria-label="Close proof preview"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Subject &amp; Amount</div>
                <div className="font-bold text-[#0B1F3A]">
                  {getPaymentSubjectsLabel(proofModal)} · {formatNaira(proofModal.amount)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Sender Name</div>
                <div className="font-bold text-[#0B1F3A]">{proofModal.senderAccountName || '—'}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Account Email</div>
                <div className="font-semibold text-[#0B1F3A] break-all">{proofModal.studentEmail || '—'}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Narration / Reference</div>
                <div className="font-mono text-[#0B1F3A] break-all">{proofModal.narration || '—'}</div>
              </div>
            </div>
            {proofModal.proofUrl ? (
              <button
                type="button"
                onClick={() => openFullReceipt(proofModal)}
                className="group relative block w-full overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#0F172A]/5 p-2 text-center hover:border-[#0B1F3A]"
                title="Click to inspect full-size receipt with zoom and rotate"
              >
                <img
                  src={proofModal.proofUrl}
                  alt="Student bank transfer screenshot"
                  decoding="async"
                  className="mx-auto max-h-[60vh] w-auto max-w-full rounded-lg object-contain"
                />
                <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#0B1F3A] px-3 py-1 text-[11px] font-bold text-white opacity-95 group-hover:opacity-100">
                  <ZoomIn className="h-3.5 w-3.5" /> Click receipt image to zoom &amp; view clearly
                </span>
              </button>
            ) : loadingProofId === proofModal.id ? (
              <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs font-semibold text-[#475569]">
                Loading receipt screenshot...
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
                No receipt screenshot attached to this payment record.
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {proofModal.status === 'approved' ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approved
                </span>
              ) : proofModal.status === 'rejected' ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white">
                    <XCircle className="h-3.5 w-3.5" /> Rejected
                  </span>
                  <button
                    type="button"
                    disabled={approvingPaymentId === proofModal.id}
                    onClick={() => {
                      const target = proofModal;
                      setProofModal(null);
                      void triggerApprovePayment(target);
                    }}
                    className="rounded-lg border border-emerald-400 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                  >
                    {approvingPaymentId === proofModal.id ? 'Unlocking...' : 'Approve Instead'}
                  </button>
                </>
              ) : proofModal.status === 'awaiting_payment' ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-300 px-4 py-2 text-xs font-extrabold uppercase tracking-wide text-[#0B1F3A]">
                  SEEN
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = proofModal;
                      setProofModal(null);
                      setRejectTarget(target);
                      setRejectReason('');
                    }}
                    className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={approvingPaymentId === proofModal.id}
                    onClick={() => {
                      const target = proofModal;
                      setProofModal(null);
                      void triggerApprovePayment(target);
                    }}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {approvingPaymentId === proofModal.id
                      ? 'Unlocking...'
                      : `Approve & Unlock ${
                          getPaymentSubjectIds(proofModal).length > 1
                            ? `${getPaymentSubjectIds(proofModal).length} Subjects`
                            : getSubjectName(proofModal.subjectId)
                        }`}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Clear Receipt Lightbox (Zoom, Rotate & Save) */}
      {fullReceiptView && fullReceiptView.proofUrl && (
        <div
          className="fixed inset-0 z-[60] flex flex-col bg-[#020617]/95 text-white"
          onClick={() => setFullReceiptView(null)}
        >
          {/* Top toolbar */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-[#0B1F3A]/95 px-4 py-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="truncate font-display text-sm sm:text-base font-bold text-white">
                {fullReceiptView.studentName} · {formatNaira(fullReceiptView.amount)}
              </div>
              <div className="truncate text-[11px] text-slate-300">
                {getPaymentSubjectsLabel(fullReceiptView)} · Sender:{' '}
                <span className="font-semibold text-white">{fullReceiptView.senderAccountName || '—'}</span>
                {fullReceiptView.narration ? ` · ${fullReceiptView.narration}` : ''}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setReceiptZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-bold hover:bg-white/20"
                title="Zoom out"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setReceiptZoom(1);
                  setReceiptRotate(0);
                }}
                className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-bold tabular-nums hover:bg-white/20"
                title="Reset zoom and rotation"
              >
                {Math.round(receiptZoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setReceiptZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-bold hover:bg-white/20"
                title="Zoom in"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setReceiptRotate((r) => (r + 90) % 360)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-bold hover:bg-white/20"
                title="Rotate 90 degrees"
              >
                <RotateCw className="h-4 w-4" />
                <span className="hidden sm:inline">Rotate</span>
              </button>
              <button
                type="button"
                onClick={() => handleSaveReceipt(fullReceiptView)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FDE047] px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#FEF08A]"
              >
                <Download className="h-4 w-4" /> Save Image
              </button>
              <button
                type="button"
                onClick={() => setFullReceiptView(null)}
                className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-white/10 p-1.5 hover:bg-white/20"
                aria-label="Close full receipt view"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Scrollable high-resolution image canvas */}
          <div
            className="flex-1 overflow-auto p-4 sm:p-6"
            onClick={() => setFullReceiptView(null)}
          >
            <div className="flex min-h-full min-w-full items-center justify-center">
              <img
                src={fullReceiptView.proofUrl}
                alt={`Clear receipt screenshot from ${fullReceiptView.studentName}`}
                decoding="async"
                onClick={(e) => {
                  e.stopPropagation();
                  setReceiptZoom((z) => (z < 1.5 ? 2 : 1));
                }}
                style={{
                  width: receiptRotate % 180 === 0 && receiptZoom !== 1 ? `${Math.round(receiptZoom * 100)}%` : undefined,
                  maxWidth: receiptRotate % 180 === 0 && receiptZoom > 1 ? 'none' : '100%',
                  maxHeight: receiptZoom <= 1 && receiptRotate % 180 === 0 ? '82vh' : 'none',
                  transform: receiptRotate !== 0 || (receiptRotate % 180 !== 0 && receiptZoom !== 1)
                    ? `${receiptRotate % 180 !== 0 ? `scale(${receiptZoom}) ` : ''}rotate(${receiptRotate}deg)`
                    : undefined,
                  transformOrigin: 'center center',
                }}
                className={`m-auto rounded-lg bg-white shadow-2xl transition-all duration-150 ${
                  receiptZoom < 1.5 ? 'cursor-zoom-in' : 'cursor-zoom-out'
                }`}
              />
            </div>
          </div>

          {/* Quick verify footer */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 bg-[#0B1F3A]/95 px-4 py-2.5 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-slate-300">
              Account Email:{' '}
              <strong className="text-white">{fullReceiptView.studentEmail || '—'}</strong> · Tap the image to toggle 2× zoom · Press Esc to close
            </div>
            <div className="flex items-center gap-2">
              {fullReceiptView.status === 'awaiting_payment' ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-300 px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wide text-[#0B1F3A]">
                  SEEN
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = fullReceiptView;
                      setFullReceiptView(null);
                      setProofModal(null);
                      setRejectTarget(target);
                      setRejectReason('');
                    }}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                  >
                    {fullReceiptView.status === 'rejected' ? 'Rejected' : 'Reject'}
                  </button>
                  <button
                    type="button"
                    disabled={approvingPaymentId === fullReceiptView.id}
                    onClick={() => {
                      const target = fullReceiptView;
                      setFullReceiptView(null);
                      setProofModal(null);
                      void triggerApprovePayment(target);
                    }}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {approvingPaymentId === fullReceiptView.id
                      ? 'Unlocking...'
                      : fullReceiptView.status === 'approved'
                      ? 'Approved · Re-sync'
                      : 'Approve & Unlock'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 space-y-3">
            <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
              Reject Payment
            </h3>
            <textarea
              rows={3}
              placeholder="Enter clear reason (e.g. amount mismatch, unclear screenshot, transfer not received)"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] p-2.5 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = rejectTarget;
                  const reasonText = rejectReason.trim() || 'Transfer could not be verified.';
                  setRejectTarget(null);
                  const res = await onUpdatePayment(target, 'rejected', reasonText);
                  if (res && res.ok === false) {
                    setActionBanner(
                      res.message || `Could not save rejection for ${target.studentName}. Please try again.`
                    );
                  } else {
                    setActionBanner(`Rejected payment from ${target.studentName}.`);
                  }
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Single Payment Record Modal */}
      {deleteTarget && onDeletePayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 space-y-3">
            <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
              Delete Payment Record?
            </h3>
            <p className="text-xs leading-relaxed text-[#475569]">
              This will permanently remove{' '}
              <strong>{deleteTarget.studentName}</strong>&rsquo;s{' '}
              <span className="font-mono">{formatNaira(deleteTarget.amount)}</span> ({deleteTarget.status})
              record from your payment history and revenue total.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold text-[#0B1F3A]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingPaymentId === deleteTarget.id}
                onClick={async () => {
                  const target = deleteTarget;
                  setDeletingPaymentId(target.id);
                  const res = await onDeletePayment(target);
                  setDeletingPaymentId(null);
                  setDeleteTarget(null);
                  setActionBanner(
                    res.ok
                      ? `Deleted payment record for ${target.studentName}.`
                      : res.message || 'Could not delete payment record.'
                  );
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deletingPaymentId === deleteTarget.id ? 'Deleting...' : 'Delete Record'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset All Test Payments & Revenue Modal */}
      {resetModalOpen && onResetAllPayments && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
                Reset All Test Payments &amp; Revenue
              </h3>
              <p className="text-xs leading-relaxed text-[#475569]">
                This wipes all <strong className="text-[#0B1F3A]">{payments.length}</strong> payment
                records (approved, rejected, pending, and unpaid) and resets Verified Revenue back to{' '}
                <strong className="font-mono text-[#0B1F3A]">₦0</strong> so you can start completely
                fresh. Your questions, topics, and student accounts are <strong>NOT</strong> deleted.
              </p>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                checked={resetIncludeUnlocks}
                onChange={(e) => setResetIncludeUnlocks(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#0B1F3A]"
              />
              <span>
                <strong>Also clear all {activeUnlockedCount} active test subject unlocks</strong>{' '}
                (recommended so you can re-test approving &amp; unlocking from scratch).
              </span>
            </label>

            <div className="space-y-1.5">
              <label
                htmlFor="reset-confirm-input"
                className="block text-xs font-bold text-[#0B1F3A]"
              >
                Type <span className="font-mono text-red-700">RESET</span> to confirm:
              </label>
              <input
                id="reset-confirm-input"
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="Type RESET"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setResetModalOpen(false)}
                className="rounded-lg border border-[#CBD5E1] px-3.5 py-2 text-xs font-semibold text-[#0B1F3A]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetBusy || resetConfirmText.trim().toUpperCase() !== 'RESET'}
                onClick={async () => {
                  setResetBusy(true);
                  const res = await onResetAllPayments(resetIncludeUnlocks);
                  setResetBusy(false);
                  setResetModalOpen(false);
                  setResetConfirmText('');
                  setPayFilter('all');
                  setActionBanner(
                    res.ok
                      ? res.message || 'All test payment records cleared. Revenue is now ₦0.'
                      : res.message || 'Could not reset records right now.'
                  );
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {resetBusy ? 'Clearing...' : 'Confirm Fresh Reset'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Diagram View / Replace / Delete / Missing Upload Modal */}
      {editingQ && (
        <QuestionEditModal
          question={editingQ}
          subjects={subjects}
          topics={topics}
          singleExpBusyId={singleExpBusyId}
          onClose={() => setEditingQ(null)}
          onSave={(updated) => {
            onUpsertQuestion(updated);
            setEditingQ(null);
            setQActionMsg('Saved question updates!');
          }}
          onAutoWriteSummary={(draft, onResult) => {
            void handleGenerateExplanationsForList([draft], draft.id, undefined, {
              onSingleResult: onResult,
            });
          }}
        />
      )}

      {diagramModalQ && (() => {
        const hasExistingDiagram = Boolean(diagramModalQ.imageUrl?.trim());
        const modalTopic = topics.find((t) => t.id === diagramModalQ.topicId)?.name || diagramModalQ.topicId;
        const modalDate = formatUploadDateInfo(diagramModalQ.createdAt, nowForDates);
        const modalDiagramDate = diagramModalQ.diagramAddedAt
          ? formatUploadDateInfo(diagramModalQ.diagramAddedAt, nowForDates)
          : null;
        const modalReason = hasExistingDiagram ? '' : getDiagramMissingReason(diagramModalQ);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/65 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="diagram-modal-title"
          >
            <div
              className={`my-auto w-full max-w-xl rounded-2xl border bg-white p-5 sm:p-6 shadow-2xl space-y-4 ${
                hasExistingDiagram ? 'border-teal-400' : 'border-emerald-400'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  {hasExistingDiagram ? (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-400 bg-teal-50 px-2.5 py-0.5 text-[11px] font-extrabold text-teal-900">
                      <CheckCircle2 className="h-3.5 w-3.5 text-teal-700" />
                      {modalDiagramDate
                        ? `Diagram Added · ${modalDiagramDate.shortLabel} ${modalDiagramDate.timeText}`
                        : 'Diagram Attached'}
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500 bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-950">
                      <span className="h-2 w-2 rounded-full bg-emerald-600" />
                      Diagram Required · Not Added Yet
                    </div>
                  )}
                  <h3 id="diagram-modal-title" className="font-display text-lg font-extrabold text-[#0B1F3A]">
                    {hasExistingDiagram ? 'Review, Replace or Delete Diagram' : 'Missing Diagram Question Details'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteDiagramId(null);
                    setDiagramModalQ(null);
                  }}
                  className="rounded-lg border border-[#CBD5E1] p-1.5 text-[#475569] hover:bg-[#F1F5F9]"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">Subject</div>
                  <div className="font-bold capitalize text-[#0B1F3A]">{diagramModalQ.subjectId}</div>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">Exam Year</div>
                  <div className="font-mono font-bold text-amber-900">
                    {diagramModalQ.examYear ?? 'Not specified'}
                  </div>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 sm:col-span-2">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">Uploaded</div>
                  <div className="font-semibold text-[#0B1F3A]">{modalDate.label}</div>
                </div>
              </div>

              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Topic</div>
                <div className="font-bold text-[#0B1F3A]">{modalTopic}</div>
              </div>

              {hasExistingDiagram && diagramModalQ.imageUrl && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3 text-center">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-teal-800">
                    Current Uploaded Diagram
                  </div>
                  <img
                    src={diagramModalQ.imageUrl}
                    alt="Current question diagram"
                    decoding="async"
                    className="mx-auto max-h-64 w-auto max-w-full rounded-lg border border-[#CBD5E1] bg-white object-contain p-1.5"
                  />
                </div>
              )}

              {modalReason && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                  {modalReason}
                </div>
              )}

              <div className="space-y-2 rounded-xl border border-[#CBD5E1] bg-white p-4">
                <div className="text-sm font-semibold text-[#0B1F3A] leading-relaxed">
                  <MathText text={diagramModalQ.text} />
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2 text-xs pt-1">
                  {(['A', 'B', 'C', 'D'] as OptionKey[]).map((optKey) => (
                    <div
                      key={optKey}
                      className={`rounded-md border px-2.5 py-1.5 ${
                        diagramModalQ.correctAnswer === optKey
                          ? 'border-emerald-300 bg-emerald-50 font-bold text-emerald-950'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]'
                      }`}
                    >
                      <span className="font-mono font-bold mr-1.5">{optKey}.</span>
                      <MathText text={diagramModalQ.options[optKey]} />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {hasExistingDiagram ? (
                  confirmDeleteDiagramId === diagramModalQ.id ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5">
                      <span className="text-xs font-bold text-red-900">Delete this diagram?</span>
                      <button
                        type="button"
                        onClick={() => {
                          const updated = { ...diagramModalQ };
                          delete updated.imageUrl;
                          delete updated.diagramAddedAt;
                          onUpsertQuestion(updated);
                          setConfirmDeleteDiagramId(null);
                          setDiagramModalQ(updated);
                          setQActionMsg('Diagram deleted. Upload a new diagram below if needed.');
                        }}
                        className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-red-700"
                      >
                        Yes, Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDiagramId(null)}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteDiagramId(diagramModalQ.id)}
                      className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                    >
                      Delete Diagram
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onUpsertQuestion({
                        ...diagramModalQ,
                        diagramRequired: false,
                        diagramNote: undefined,
                      });
                      setDiagramModalQ(null);
                      setQActionMsg('Dismissed missing-diagram flag for this question.');
                    }}
                    className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-bold text-[#475569] hover:bg-[#F1F5F9]"
                  >
                    No Diagram Needed (Dismiss)
                  </button>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700">
                    <ImageIcon className="h-4 w-4" />
                    {hasExistingDiagram ? 'Replace / Change Diagram' : 'Upload Diagram Image'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        try {
                          const dataUrl = await compressQuestionImage(f);
                          const updated: Question = {
                            ...diagramModalQ,
                            imageUrl: dataUrl,
                            diagramAddedAt: Date.now(),
                            diagramRequired: false,
                            diagramNote: undefined,
                          };
                          onUpsertQuestion(updated);
                          setConfirmDeleteDiagramId(null);
                          setDiagramModalQ(updated);
                          setQActionMsg(
                            hasExistingDiagram
                              ? 'Diagram replaced and saved! Updated immediately for students.'
                              : 'Diagram uploaded and saved! It now appears under "Diagram Added" and for students.'
                          );
                        } catch (err) {
                          setQActionMsg(
                            err instanceof Error ? err.message : 'Could not attach image.'
                          );
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Student Profile & Performance Modal */}
      {selectedStudentProfile && (() => {
        const st = selectedStudentProfile;
        const stUnlocks = entitlements.filter((e) => e.studentId === st.uid && e.active);
        const stAttempts = allAttempts.filter((a) => a.studentId === st.uid);
        const stComps = allCompScores.filter((c) => c.uid === st.uid);
        const avgAcc = stAttempts.length
          ? Math.round(stAttempts.reduce((sum, a) => sum + a.percentage, 0) / stAttempts.length)
          : 0;
        const regStr = st.createdAt
          ? new Date(st.createdAt).toLocaleString('en-NG', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: true,
            })
          : '—';

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/65 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            onClick={() => setSelectedStudentProfile(null)}
          >
            <div
              className="my-auto w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-2xl space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#B48A10]">
                    Student Profile
                  </span>
                  <h3 className="font-display text-xl font-extrabold text-[#0B1F3A]">
                    {st.fullName || 'Student'}
                  </h3>
                  <p className="text-xs text-[#64748B]">{st.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStudentProfile(null)}
                  className="rounded-lg border border-[#CBD5E1] p-1.5 text-[#475569] hover:bg-[#F1F5F9]"
                  aria-label="Close student profile"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">Student Code</div>
                  <div className="mt-0.5 font-mono font-bold text-[#0B1F3A]">{st.studentCode || '—'}</div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">WhatsApp</div>
                  <div className="mt-0.5 font-mono font-semibold text-[#0B1F3A]">
                    {st.whatsapp || '—'}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 sm:col-span-2">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">Registered At</div>
                  <div className="mt-0.5 font-semibold text-[#0B1F3A]">{regStr}</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold text-[#0B1F3A]">
                    Unlocked Subjects ({stUnlocks.length}/{subjects.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      subjects.forEach((sub) =>
                        onGrantManualEntitlement(
                          st.uid,
                          sub.id,
                          `Unlocked all ${subjects.length} subjects for ${st.fullName}`
                        )
                      );
                      setActionBanner(`Unlocked all ${subjects.length} subjects for ${st.fullName}.`);
                    }}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                  >
                    Grant All 5 Subjects
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {subjects.map((sub) => {
                    const isUnlocked = stUnlocks.some((e) => e.subjectId === sub.id);
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          if (!isUnlocked) {
                            onGrantManualEntitlement(st.uid, sub.id, `Manual grant for ${st.fullName}`);
                            setActionBanner(`Unlocked ${sub.name} for ${st.fullName}.`);
                          }
                        }}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${
                          isUnlocked
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : 'border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#FEF9C3]'
                        }`}
                      >
                        {isUnlocked ? '✓ ' : '+ '}
                        {sub.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-display text-sm font-bold text-[#0B1F3A]">
                  CBT &amp; Practice Attempts ({stAttempts.length} · Avg {avgAcc}%)
                </h4>
                {stAttempts.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs text-[#64748B]">
                    No practice or CBT attempts recorded yet for this student.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto rounded-xl border border-[#E2E8F0]">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-[#F6F8FB] uppercase text-[#475569]">
                        <tr>
                          <th className="px-3 py-2">Subject</th>
                          <th className="px-3 py-2">Mode</th>
                          <th className="px-3 py-2">Score</th>
                          <th className="px-3 py-2">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {stAttempts.slice(0, 20).map((att) => (
                          <tr key={att.id}>
                            <td className="px-3 py-2 font-semibold capitalize text-[#0B1F3A]">
                              {att.subjectId}
                            </td>
                            <td className="px-3 py-2 uppercase text-[#64748B]">{att.mode}</td>
                            <td className="px-3 py-2 font-mono font-bold text-[#0B1F3A]">
                              {att.correct}/{att.total} ({Math.round(att.percentage)}%)
                            </td>
                            <td className="px-3 py-2 text-[#64748B]">
                              {new Date(att.createdAt).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h4 className="font-display text-sm font-bold text-[#0B1F3A]">
                  Weekly Competition Records ({stComps.length})
                </h4>
                {stComps.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs text-[#64748B]">
                    No Saturday competition submissions recorded yet for this student.
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-[#E2E8F0]">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-[#F6F8FB] uppercase text-[#475569]">
                        <tr>
                          <th className="px-3 py-2">Round</th>
                          <th className="px-3 py-2">Score</th>
                          <th className="px-3 py-2">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {stComps.slice(0, 15).map((comp, idx) => (
                          <tr key={`${comp.roundId}-${idx}`}>
                            <td className="px-3 py-2 font-mono text-[#0B1F3A]">{comp.roundId}</td>
                            <td className="px-3 py-2 font-mono font-bold text-[#0B1F3A]">
                              {comp.scoreOver400}/400 ({comp.correct}/{comp.total})
                            </td>
                            <td className="px-3 py-2 font-mono text-[#64748B]">
                              {Math.floor((comp.timeUsedSec || 0) / 60)}m {(comp.timeUsedSec || 0) % 60}s
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="flex justify-end border-t border-[#E2E8F0] pt-3">
                <button
                  type="button"
                  onClick={() => setSelectedStudentProfile(null)}
                  className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
                >
                  Close Profile
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {unlockModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleConfirmAdminUnlock}
            className="w-full max-w-sm rounded-2xl bg-white p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded bg-[#0B1F3A] px-2 py-0.5 text-[10px] font-bold text-[#FDE047]">
                <Lock className="h-3 w-3" /> Quick Admin Verification
              </div>
              <h3 className="font-display text-lg font-extrabold text-[#0B1F3A]">
                Confirm Admin Password
              </h3>
              <p className="text-xs text-[#475569]">
                Confirm once for <strong>{actorEmail}</strong> to unlock Bulk Upload and AI tools for 7 days.
              </p>
            </div>
            <input
              type="password"
              autoFocus
              value={unlockPassword}
              onChange={(e) => setUnlockPassword(e.target.value)}
              placeholder="Enter administrator password"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0B1F3A] focus:outline-none"
            />
            {unlockError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {unlockError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={unlockBusy}
                onClick={() => {
                  setUnlockModalOpen(false);
                  pendingAdminRetryRef.current = null;
                }}
                className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold text-[#475569]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={unlockBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-60"
              >
                {unlockBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {unlockBusy ? 'Verifying...' : 'Confirm & Continue'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
