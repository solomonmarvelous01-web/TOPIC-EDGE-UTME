import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { JambNovel, JambNovelChapter, JambNovelChapterMeta, JambNovelStatus, Question } from '../types';
import { optimizeImageForUpload } from '../utils/imageOptimize';
import { getAuthIdToken } from '../lib/firebase';
import { isSupabaseConfigured, supabaseGetValidAccessToken } from '../lib/supabase';
import {
  JAMB_NOVELS_SUPABASE_SQL,
  deleteChapterFromCloud,
  deleteNovelFromCloud,
  healNovelToCloudIfNeeded,
  loadAllLocalOrCloudChaptersForNovel,
  loadMergedNovels,
  loadNovelChapterContent,
  removeLocalChapter,
  removeLocalNovel,
  saveLocalChapter,
  saveLocalNovel,
  syncChapterToCloud,
  syncChaptersBatchToCloud,
  syncNovelToCloud,
} from '../lib/novelsStore';

interface DetectedJambNovel {
  title: string;
  author: string;
  examYear: string;
  publisher?: string;
  isCurrent: boolean;
  estimatedChapters: number;
  description: string;
  themes?: string[];
  characters?: string[];
  chapterTitles: string[];
  statusNote?: string;
}

interface SplitChapterPreview {
  chapterNumber: number;
  title: string;
  content: string;
  wordCount: number;
}

interface AdminNovelsManagerProps {
  getAdminAuthHeaders?: (tokenOverride?: string) => Promise<Record<string, string>>;
  promptAdminUnlock?: (onSuccess: (token: string) => void | Promise<void>, message?: string) => void;
  questions?: Question[];
  onBulkImportQuestions?: (list: Question[]) => void;
  onNovelsChanged?: () => void;
  onOpenNovel?: (novel: JambNovel, autoPlayFromStart?: boolean) => void;
  onClose?: () => void;
}

function fileToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(blob);
  });
}

export function AdminNovelsManager({
  getAdminAuthHeaders,
  promptAdminUnlock,
  questions = [],
  onBulkImportQuestions,
  onNovelsChanged,
  onOpenNovel,
  onClose,
}: AdminNovelsManagerProps) {
  const [novels, setNovels] = useState<JambNovel[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedNovelId, setSelectedNovelId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [showSqlPanel, setShowSqlPanel] = useState(false);
  const [cloudStats, setCloudStats] = useState<{
    firestoreNovels: number;
    firestoreChapters: number;
    supabaseNovels: number;
    supabaseChapters: number;
    supabaseTableMissing: boolean;
    supabaseError?: string;
  }>({
    firestoreNovels: 0,
    firestoreChapters: 0,
    supabaseNovels: 0,
    supabaseChapters: 0,
    supabaseTableMissing: false,
    supabaseError: undefined,
  });

  // Novel form state (create or edit)
  const [novelFormOpen, setNovelFormOpen] = useState(false);
  const [editingNovelId, setEditingNovelId] = useState<string | null>(null);
  const [novelTitle, setNovelTitle] = useState('');
  const [novelAuthor, setNovelAuthor] = useState('');
  const [novelYear, setNovelYear] = useState('');
  const [novelDesc, setNovelDesc] = useState('');
  const [novelStatus, setNovelStatus] = useState<JambNovelStatus>('published');
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('');
  const [coverDataUrl, setCoverDataUrl] = useState<string | null>(null);
  const [clearCoverFlag, setClearCoverFlag] = useState(false);
  const [savingNovel, setSavingNovel] = useState(false);
  const [confirmDeleteNovelId, setConfirmDeleteNovelId] = useState<string | null>(null);

  // Chapter form state
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [chNumber, setChNumber] = useState<number>(1);
  const [chTitle, setChTitle] = useState('');
  const [chSummary, setChSummary] = useState('');
  const [chContent, setChContent] = useState('');
  const [chSourceName, setChSourceName] = useState('');
  const [chStatus, setChStatus] = useState<JambNovelStatus>('published');
  const [appendMode, setAppendMode] = useState(true);
  const [parsingFile, setParsingFile] = useState(false);
  const [savingChapter, setSavingChapter] = useState(false);
  const [loadingChapterId, setLoadingChapterId] = useState<string | null>(null);
  const [confirmDeleteChapterId, setConfirmDeleteChapterId] = useState<string | null>(null);

  // AI Detect Latest JAMB Novel state
  const [detectingLatest, setDetectingLatest] = useState(false);
  const [detectPanelOpen, setDetectPanelOpen] = useState(false);
  const [detectedNovels, setDetectedNovels] = useState<DetectedJambNovel[]>([]);
  const [detectedNote, setDetectedNote] = useState('');
  const [detectedSources, setDetectedSources] = useState<Array<{ url: string; title?: string }>>([]);
  const [detectedElapsedMs, setDetectedElapsedMs] = useState<number>(0);
  const [addingDetectedTitle, setAddingDetectedTitle] = useState<string | null>(null);

  // Complete Novel Verbatim Auto-Split state
  const [splittingBook, setSplittingBook] = useState(false);
  const [splitPreview, setSplitPreview] = useState<SplitChapterPreview[]>([]);
  const [splitSourceName, setSplitSourceName] = useState('');
  const [splitTotalWords, setSplitTotalWords] = useState(0);
  const [splitUsedAi, setSplitUsedAi] = useState(false);
  const [splitReplaceAll, setSplitReplaceAll] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [showPasteFullBook, setShowPasteFullBook] = useState(false);
  const [fullBookPasteText, setFullBookPasteText] = useState('');

  // AI Novel Question Generation (50+/chapter & 500+/whole novel)
  const [genPerChapterTarget, setGenPerChapterTarget] = useState<number>(50);
  const [genWholeNovelMin, setGenWholeNovelMin] = useState<number>(500);
  const [genFocusMix, setGenFocusMix] = useState<'balanced' | 'vocabulary' | 'comprehension'>(
    'balanced'
  );
  const [genAutoApprove, setGenAutoApprove] = useState<boolean>(true);
  const [genMode, setGenMode] = useState<'turbo-10s' | 'ai-only'>('turbo-10s');
  const [generatingQs, setGeneratingQs] = useState<boolean>(false);
  const [generatingChapterId, setGeneratingChapterId] = useState<string | null>(null);
  const [genProgress, setGenProgress] = useState<{
    label: string;
    done: number;
    target: number;
    saved: number;
    aiCount?: number;
    vocabCount?: number;
    elapsedMs?: number;
  } | null>(null);
  const genAbortRef = useRef<boolean>(false);
  const genFetchAbortRef = useRef<AbortController | null>(null);

  const chapterFileInputRef = useRef<HTMLInputElement | null>(null);
  const chapterCameraInputRef = useRef<HTMLInputElement | null>(null);
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const fullBookFileInputRef = useRef<HTMLInputElement | null>(null);

  const resolveHeaders = useCallback(
    async (tokenOverride?: string): Promise<Record<string, string>> => {
      if (getAdminAuthHeaders) {
        return getAdminAuthHeaders(tokenOverride);
      }
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const fbToken = await getAuthIdToken();
      if (fbToken) {
        headers.Authorization = `Bearer ${fbToken}`;
      }
      const sbToken = isSupabaseConfigured ? await supabaseGetValidAccessToken() : null;
      if (sbToken) {
        headers['x-supabase-token'] = sbToken;
        if (!headers.Authorization) headers.Authorization = `Bearer ${sbToken}`;
      }
      if (tokenOverride) {
        headers['x-admin-pin-token'] = tokenOverride;
      }
      return headers;
    },
    [getAdminAuthHeaders]
  );

  const loadNovels = useCallback(
    async (tokenOverride?: string) => {
      setLoading(true);
      try {
        const headers = await resolveHeaders(tokenOverride);
        const {
          novels: list,
          cloudCount,
          cloudChapterCount,
          supabaseCount,
          supabaseChapterCount,
          supabaseTableMissing,
          supabaseError,
        } = await loadMergedNovels({
          includeDrafts: true,
          headers,
        });
        setNovels(list);
        setCloudStats({
          firestoreNovels: cloudCount,
          firestoreChapters: cloudChapterCount,
          supabaseNovels: supabaseCount,
          supabaseChapters: supabaseChapterCount,
          supabaseTableMissing,
          supabaseError,
        });
        if (supabaseTableMissing || supabaseError) {
          setShowSqlPanel(true);
        }
        setSelectedNovelId((prev) => {
          if (prev && list.some((n) => n.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
        const totalChapters = list.reduce(
          (sum, n) => sum + (Array.isArray(n.chapters) ? n.chapters.length : 0),
          0
        );
        const needsFirestoreHeal =
          list.length > 0 && (cloudCount < list.length || cloudChapterCount < totalChapters);
        const needsSupabaseHeal =
          isSupabaseConfigured &&
          !supabaseTableMissing &&
          list.length > 0 &&
          (supabaseCount < list.length || supabaseChapterCount < totalChapters);

        // Auto-heal any novel or partial chapter saved locally or on server disk into permanent cloud storage
        if (needsFirestoreHeal || needsSupabaseHeal) {
          let anyMissing = supabaseTableMissing;
          let syncedAny = false;
          for (const n of list) {
            const healRes = await healNovelToCloudIfNeeded(n, headers);
            if (healRes.supabaseTableMissing) anyMissing = true;
            if (healRes.ok) syncedAny = true;
          }
          if (syncedAny || anyMissing) {
            const refreshed = await loadMergedNovels({ includeDrafts: true, headers });
            setCloudStats({
              firestoreNovels: refreshed.cloudCount,
              firestoreChapters: refreshed.cloudChapterCount,
              supabaseNovels: refreshed.supabaseCount,
              supabaseChapters: refreshed.supabaseChapterCount,
              supabaseTableMissing: refreshed.supabaseTableMissing || anyMissing,
              supabaseError: refreshed.supabaseError,
            });
          }
        }
      } catch {
        setErrorMsg('Could not load JAMB Novels right now.');
      } finally {
        setLoading(false);
      }
    },
    [resolveHeaders]
  );

  const handleSyncAllToCloud = async () => {
    setErrorMsg('');
    setStatusMsg('');
    if (novels.length === 0) {
      setErrorMsg('No JAMB novels found in this browser yet to sync.');
      return;
    }
    setSyncingCloud(true);
    try {
      const headers = await resolveHeaders();
      let fsOkCount = 0;
      let sbOkCount = 0;
      let totalChaptersPushed = 0;
      let missingTable = false;
      let lastCloudError: string | undefined;
      for (const n of novels) {
        const res = await healNovelToCloudIfNeeded(n, headers);
        if (res.firestoreOk) fsOkCount += 1;
        if (res.supabaseOk) sbOkCount += 1;
        if (res.supabaseTableMissing) missingTable = true;
        if (res.error && !lastCloudError) lastCloudError = res.error;
        totalChaptersPushed += res.chaptersSynced;
      }
      const refreshed = await loadMergedNovels({ includeDrafts: true, headers });
      setNovels(refreshed.novels);
      const effectiveError = lastCloudError || refreshed.supabaseError;
      setCloudStats({
        firestoreNovels: refreshed.cloudCount,
        firestoreChapters: refreshed.cloudChapterCount,
        supabaseNovels: refreshed.supabaseCount,
        supabaseChapters: refreshed.supabaseChapterCount,
        supabaseTableMissing: refreshed.supabaseTableMissing || missingTable,
        supabaseError: effectiveError,
      });
      if (missingTable || effectiveError) {
        setShowSqlPanel(true);
      }
      if (sbOkCount === 0 && fsOkCount === 0) {
        setErrorMsg(
          missingTable
            ? 'Run the Supabase SQL snippet below once, then click Sync All to Cloud again.'
            : effectiveError
            ? `Cloud sync error: ${effectiveError}`
            : 'Could not reach cloud storage. Sign in as Admin and verify your internet connection.'
        );
      } else {
        const targets: string[] = [];
        if (sbOkCount > 0) targets.push(`Supabase (${sbOkCount}/${novels.length})`);
        if (fsOkCount > 0) targets.push(`Firebase (${fsOkCount}/${novels.length})`);
        setStatusMsg(
          `Synced ${novels.length} novel${novels.length === 1 ? '' : 's'} and ${totalChaptersPushed} chapter${
            totalChaptersPushed === 1 ? '' : 's'
          } to ${targets.join(' & ')}!${
            missingTable
              ? ' (Run the SQL below once to enable Supabase Cloud too.)'
              : ' Refresh your live website on Chrome to see them.'
          }`
        );
      }
      onNovelsChanged?.();
    } catch {
      setErrorMsg('Sync failed due to a network issue. Please try again.');
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleCopyNovelsSql = async () => {
    try {
      await navigator.clipboard.writeText(JAMB_NOVELS_SUPABASE_SQL);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 2500);
    } catch {
      setErrorMsg('Could not copy automatically. Select the SQL code box and copy manually.');
    }
  };

  useEffect(() => {
    void loadNovels();
  }, [loadNovels]);

  const selectedNovel = useMemo(
    () => novels.find((n) => n.id === selectedNovelId) || null,
    [novels, selectedNovelId]
  );

  const resetChapterForm = useCallback((novel?: JambNovel | null) => {
    const nextNum =
      novel && novel.chapters.length > 0
        ? Math.max(...novel.chapters.map((c) => c.chapterNumber)) + 1
        : 1;
    setEditingChapterId(null);
    setChNumber(nextNum);
    setChTitle(`Chapter ${nextNum}`);
    setChSummary('');
    setChContent('');
    setChSourceName('');
    setChStatus('published');
  }, []);

  useEffect(() => {
    if (!editingChapterId && selectedNovel) {
      const nextNum =
        selectedNovel.chapters.length > 0
          ? Math.max(...selectedNovel.chapters.map((c) => c.chapterNumber)) + 1
          : 1;
      setChNumber(nextNum);
      if (!chContent.trim()) {
        setChTitle(`Chapter ${nextNum}`);
      }
    }
  }, [selectedNovel, editingChapterId, chContent]);

  const openCreateNovel = () => {
    setErrorMsg('');
    setStatusMsg('');
    setEditingNovelId(null);
    setNovelTitle('');
    setNovelAuthor('');
    setNovelYear('');
    setNovelDesc('');
    setNovelStatus('published');
    setCoverPreviewUrl('');
    setCoverDataUrl(null);
    setClearCoverFlag(false);
    setNovelFormOpen(true);
  };

  const openEditNovel = (novel: JambNovel) => {
    setErrorMsg('');
    setStatusMsg('');
    setEditingNovelId(novel.id);
    setNovelTitle(novel.title);
    setNovelAuthor(novel.author);
    setNovelYear(novel.examYear);
    setNovelDesc(novel.description);
    setNovelStatus(novel.status);
    setCoverPreviewUrl(novel.coverUrl || '');
    setCoverDataUrl(null);
    setClearCoverFlag(false);
    setNovelFormOpen(true);
  };

  const handleCoverPicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    try {
      const opt = await optimizeImageForUpload(file, {
        maxDimension: 520,
        quality: 0.72,
        skipBelowBytes: 90_000,
      });
      const dataUrl = await fileToDataUrl(opt.blob);
      setCoverDataUrl(dataUrl);
      setCoverPreviewUrl(dataUrl);
      setClearCoverFlag(false);
    } catch {
      setErrorMsg('Could not read that cover image. Please try a JPG, PNG, or WebP photo.');
    }
  };

  const handleSaveNovel = async (tokenOverride?: string) => {
    setErrorMsg('');
    setStatusMsg('');
    if (novelTitle.trim().length < 2) {
      setErrorMsg('Please enter the title of the JAMB novel.');
      return;
    }
    setSavingNovel(true);
    try {
      const headers = await resolveHeaders(tokenOverride);
      const resp = await fetch('/api/admin/novels', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: editingNovelId || undefined,
          title: novelTitle.trim(),
          author: novelAuthor.trim(),
          examYear: novelYear.trim(),
          description: novelDesc.trim(),
          status: novelStatus,
          coverDataUrl: coverDataUrl || undefined,
          clearCover: clearCoverFlag,
        }),
      }).catch(() => null);
      const data = resp ? await resp.json().catch(() => ({})) : {};
      if (resp && (resp.status === 401 || resp.status === 403) && promptAdminUnlock) {
        promptAdminUnlock(
          (tok) => handleSaveNovel(tok),
          'Confirm your Admin password once to save this JAMB novel.'
        );
        return;
      }
      const now = Date.now();
      const existingNovel = editingNovelId ? novels.find((n) => n.id === editingNovelId) : undefined;
      const serverSaved = resp && resp.ok && data.novel ? (data.novel as JambNovel) : null;
      const fallbackId =
        editingNovelId ||
        `novel-${novelTitle
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 40) || 'book'}-${now.toString(36)}`;
      // Preserve compact cover dataUrl directly for permanent Firestore + local persistence across restarts
      const saved: JambNovel = serverSaved
        ? {
            ...serverSaved,
            coverUrl:
              coverDataUrl && coverDataUrl.length <= 145_000
                ? coverDataUrl
                : clearCoverFlag
                ? ''
                : serverSaved.coverUrl || coverPreviewUrl || '',
          }
        : {
            id: fallbackId,
            title: novelTitle.trim(),
            author: novelAuthor.trim(),
            examYear: novelYear.trim(),
            description: novelDesc.trim(),
            status: novelStatus,
            coverUrl:
              coverDataUrl && coverDataUrl.length <= 145_000
                ? coverDataUrl
                : clearCoverFlag
                ? ''
                : existingNovel?.coverUrl || '',
            chapters: existingNovel?.chapters || [],
            createdAt: existingNovel?.createdAt || now,
            updatedAt: now,
          };
      await saveLocalNovel(saved);
      const cloudRes = await syncNovelToCloud(saved);
      if (cloudRes.supabaseTableMissing) {
        setCloudStats((prev) => ({ ...prev, supabaseTableMissing: true }));
      }
      setNovels((prev) => {
        const idx = prev.findIndex((n) => n.id === saved.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = saved;
          return next;
        }
        return [saved, ...prev];
      });
      setSelectedNovelId(saved.id);
      setNovelFormOpen(false);
      setStatusMsg(
        `${editingNovelId ? `Updated "${saved.title}".` : `Added "${saved.title}"! Now upload or snap chapters below.`}${
          cloudRes.ok
            ? ` Synced permanently to ${[
                cloudRes.supabaseOk ? 'Supabase' : '',
                cloudRes.firestoreOk ? 'Firebase' : '',
              ]
                .filter(Boolean)
                .join(' & ')}.`
            : ' Saved locally — click Sync All to Cloud once connected.'
        }`
      );
      onNovelsChanged?.();
    } catch {
      setErrorMsg('Network issue while saving the novel. Please try again.');
    } finally {
      setSavingNovel(false);
    }
  };

  const handleDeleteNovel = async (novelId: string, tokenOverride?: string) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const headers = await resolveHeaders(tokenOverride);
      const resp = await fetch(`/api/admin/novels/${encodeURIComponent(novelId)}`, {
        method: 'DELETE',
        headers,
      }).catch(() => null);
      if (resp && (resp.status === 401 || resp.status === 403) && promptAdminUnlock) {
        promptAdminUnlock((tok) => handleDeleteNovel(novelId, tok));
        return;
      }
      const targetNovel = novels.find((n) => n.id === novelId);
      const chapterIds = (targetNovel?.chapters || []).map((c) => c.id);
      await removeLocalNovel(novelId);
      await deleteNovelFromCloud(novelId, chapterIds);
      setNovels((prev) => {
        const next = prev.filter((n) => n.id !== novelId);
        if (selectedNovelId === novelId) {
          setSelectedNovelId(next[0]?.id ?? null);
        }
        return next;
      });
      setConfirmDeleteNovelId(null);
      setStatusMsg('Novel deleted.');
      onNovelsChanged?.();
    } catch {
      setErrorMsg('Network issue while deleting the novel.');
    }
  };

  const handleEditChapter = async (meta: JambNovelChapterMeta, tokenOverride?: string) => {
    setErrorMsg('');
    setLoadingChapterId(meta.id);
    try {
      const headers = await resolveHeaders(tokenOverride);
      const loaded = await loadNovelChapterContent(meta.novelId, meta.id, headers);
      if (!loaded) {
        setErrorMsg('Could not load chapter text.');
        return;
      }
      setEditingChapterId(meta.id);
      setChNumber(meta.chapterNumber);
      setChTitle(meta.title);
      setChSummary(meta.summary || '');
      setChContent(String(loaded.content || ''));
      setChSourceName(meta.sourceFileName || '');
      setChStatus(meta.status);
    } catch {
      setErrorMsg('Could not load chapter text right now.');
    } finally {
      setLoadingChapterId(null);
    }
  };

  const handleChapterFileUpload = async (
    file: File,
    tokenOverride?: string
  ) => {
    setErrorMsg('');
    setStatusMsg('');
    setParsingFile(true);
    try {
      const isImg =
        (file.type || '').toLowerCase().startsWith('image/') ||
        /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name);
      let blob: Blob = file;
      let mime = file.type || undefined;
      if (isImg && file.size > 500_000) {
        const opt = await optimizeImageForUpload(file, {
          maxDimension: 1800,
          quality: 0.85,
          skipBelowBytes: 500_000,
        });
        blob = opt.blob;
        mime = opt.contentType || mime;
      }
      const dataUrl = await fileToDataUrl(blob);
      const headers = await resolveHeaders(tokenOverride);
      const resp = await fetch('/api/admin/parse-chapter', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          dataUrl,
          fileName: file.name,
          mimeType: mime,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if ((resp.status === 401 || resp.status === 403) && promptAdminUnlock) {
          promptAdminUnlock(
            (tok) => handleChapterFileUpload(file, tok),
            'Confirm your Admin password once to read this chapter file.'
          );
          return;
        }
        setErrorMsg(data.error || 'Could not read text from this file.');
        return;
      }
      const extracted = String(data.text || '').trim();
      if (!extracted) {
        setErrorMsg('No readable text found in that file.');
        return;
      }
      setChContent((prev) =>
        appendMode && prev.trim() ? `${prev.trim()}\n\n${extracted}` : extracted
      );
      setChSourceName((prev) =>
        appendMode && prev ? `${prev}, ${file.name}` : file.name
      );
      setStatusMsg(
        `Read ${data.wordCount || extracted.split(/\s+/).length} words from "${file.name}"${
          data.usedAi ? ' with AI OCR' : ' instantly'
        }${appendMode ? ' and added to chapter text' : ''}. Review and click Save Chapter!`
      );
    } catch {
      setErrorMsg('Network error while reading that file. Please try again.');
    } finally {
      setParsingFile(false);
    }
  };

  const handleSaveChapter = async (tokenOverride?: string) => {
    if (!selectedNovel) return;
    setErrorMsg('');
    setStatusMsg('');
    if (chContent.trim().length < 10) {
      setErrorMsg('Please upload a PDF/photo or type/paste the chapter text first.');
      return;
    }
    setSavingChapter(true);
    try {
      const headers = await resolveHeaders(tokenOverride);
      const resp = await fetch(
        `/api/admin/novels/${encodeURIComponent(selectedNovel.id)}/chapters`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            id: editingChapterId || undefined,
            chapterNumber: chNumber,
            title: chTitle.trim() || `Chapter ${chNumber}`,
            summary: chSummary.trim(),
            content: chContent.trim(),
            sourceFileName: chSourceName.trim(),
            status: chStatus,
          }),
        }
      ).catch(() => null);
      const data = resp ? await resp.json().catch(() => ({})) : {};
      if (resp && (resp.status === 401 || resp.status === 403) && promptAdminUnlock) {
        promptAdminUnlock((tok) => handleSaveChapter(tok));
        return;
      }
      const now = Date.now();
      const wordCount = chContent.trim().split(/\s+/).filter(Boolean).length;
      let updatedNovel: JambNovel;
      let fullCh: JambNovelChapter;
      if (resp && resp.ok && data.novel) {
        const serverNovel = data.novel as JambNovel;
        updatedNovel = {
          ...serverNovel,
          coverUrl: selectedNovel.coverUrl || serverNovel.coverUrl || '',
        };
        const savedMeta =
          updatedNovel.chapters.find((c) =>
            editingChapterId ? c.id === editingChapterId : c.chapterNumber === chNumber
          ) || updatedNovel.chapters[updatedNovel.chapters.length - 1];
        fullCh = {
          ...(savedMeta || {
            id: editingChapterId || `ch-${chNumber}-${now.toString(36)}`,
            novelId: selectedNovel.id,
            chapterNumber: chNumber,
            title: chTitle.trim() || `Chapter ${chNumber}`,
            summary: chSummary.trim(),
            wordCount,
            sourceFileName: chSourceName.trim() || undefined,
            status: chStatus,
            createdAt: now,
            updatedAt: now,
          }),
          content: chContent.trim(),
        };
      } else {
        // Resilient Firestore + IndexedDB save when server disk does not yet have the novel stub (e.g., restart / Vercel)
        const existingMeta = selectedNovel.chapters.find((c) =>
          editingChapterId ? c.id === editingChapterId : c.chapterNumber === chNumber
        );
        const chapterMeta: JambNovelChapterMeta = {
          id: existingMeta?.id || editingChapterId || `ch-${chNumber}-${now.toString(36)}`,
          novelId: selectedNovel.id,
          chapterNumber: chNumber,
          title: chTitle.trim() || `Chapter ${chNumber}`,
          summary: chSummary.trim(),
          wordCount,
          sourceFileName: chSourceName.trim() || existingMeta?.sourceFileName,
          status: chStatus,
          createdAt: existingMeta?.createdAt || now,
          updatedAt: now,
        };
        const nextChapters = [
          ...selectedNovel.chapters.filter((c) => c.id !== chapterMeta.id),
          chapterMeta,
        ].sort((a, b) => a.chapterNumber - b.chapterNumber);
        updatedNovel = {
          ...selectedNovel,
          chapters: nextChapters,
          updatedAt: now,
        };
        fullCh = { ...chapterMeta, content: chContent.trim() };
      }
      await saveLocalNovel(updatedNovel);
      await saveLocalChapter(fullCh);
      const cloudRes = await syncChapterToCloud(fullCh, updatedNovel);
      if (cloudRes.supabaseTableMissing) {
        setCloudStats((prev) => ({ ...prev, supabaseTableMissing: true }));
      }
      const syncedCloud = cloudRes.ok;
      setNovels((prev) => prev.map((n) => (n.id === updatedNovel.id ? updatedNovel : n)));
      setStatusMsg(
        `${
          editingChapterId
            ? `Updated Chapter ${chNumber} of "${updatedNovel.title}".`
            : `Saved Chapter ${chNumber} of "${updatedNovel.title}"!`
        }${
          syncedCloud
            ? ` Synced permanently to ${[
                cloudRes.supabaseOk ? 'Supabase' : '',
                cloudRes.firestoreOk ? 'Firebase' : '',
              ]
                .filter(Boolean)
                .join(' & ')}.`
            : ''
        }`
      );
      resetChapterForm(updatedNovel);
      onNovelsChanged?.();
    } catch {
      setErrorMsg('Network error while saving this chapter.');
    } finally {
      setSavingChapter(false);
    }
  };

  const handleDeleteChapter = async (meta: JambNovelChapterMeta, tokenOverride?: string) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const headers = await resolveHeaders(tokenOverride);
      const resp = await fetch(
        `/api/admin/novels/${encodeURIComponent(meta.novelId)}/chapters/${encodeURIComponent(meta.id)}`,
        { method: 'DELETE', headers }
      ).catch(() => null);
      const data = resp ? await resp.json().catch(() => ({})) : {};
      if (resp && (resp.status === 401 || resp.status === 403) && promptAdminUnlock) {
        promptAdminUnlock((tok) => handleDeleteChapter(meta, tok));
        return;
      }
      const prevNovel = novels.find((n) => n.id === meta.novelId);
      const serverNovel = resp && resp.ok && data.novel ? (data.novel as JambNovel) : null;
      const updatedNovel: JambNovel = serverNovel
        ? {
            ...serverNovel,
            coverUrl: prevNovel?.coverUrl || serverNovel.coverUrl || '',
          }
        : {
            ...(prevNovel || {
              id: meta.novelId,
              title: 'JAMB Novel',
              author: '',
              examYear: '',
              description: '',
              coverUrl: '',
              status: 'published',
              chapters: [],
              createdAt: Date.now(),
              updatedAt: Date.now(),
            }),
            chapters: (prevNovel?.chapters || []).filter((c) => c.id !== meta.id),
            updatedAt: Date.now(),
          };
      await removeLocalChapter(meta.novelId, meta.id);
      await saveLocalNovel(updatedNovel);
      await deleteChapterFromCloud(meta.novelId, meta.id, updatedNovel);
      setNovels((prev) => prev.map((n) => (n.id === updatedNovel.id ? updatedNovel : n)));
      if (editingChapterId === meta.id) {
        resetChapterForm(updatedNovel);
      }
      setConfirmDeleteChapterId(null);
      setStatusMsg(`Deleted Chapter ${meta.chapterNumber}.`);
      onNovelsChanged?.();
    } catch {
      setErrorMsg('Network error while deleting chapter.');
    }
  };

  const handleDetectLatestNovel = async (tokenOverride?: string) => {
    setErrorMsg('');
    setStatusMsg('');
    setDetectingLatest(true);
    setDetectPanelOpen(true);
    setDetectedElapsedMs(0);
    try {
      const headers = await resolveHeaders(tokenOverride);
      const resp = await fetch('/api/admin/novels/detect-latest', {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(19_500),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if ((resp.status === 401 || resp.status === 403) && promptAdminUnlock) {
          promptAdminUnlock(
            (tok) => handleDetectLatestNovel(tok),
            'Confirm your Admin password once to search for the latest JAMB novel.'
          );
          return;
        }
        setErrorMsg(data.error || 'Could not detect the latest JAMB novel right now.');
        return;
      }
      const list = Array.isArray(data.novels) ? (data.novels as DetectedJambNovel[]) : [];
      const elapsed = Number(data.elapsedMs) || 0;
      setDetectedNovels(list);
      setDetectedNote(String(data.note || ''));
      setDetectedSources(Array.isArray(data.sources) ? data.sources : []);
      setDetectedElapsedMs(elapsed);
      if (list.length > 0) {
        const secs = elapsed > 0 ? ` in ${(elapsed / 1000).toFixed(1)}s` : '';
        setStatusMsg(
          `Found ${list.length} official JAMB novel${list.length === 1 ? '' : 's'}${secs} with full verified details.`
        );
      }
    } catch {
      setErrorMsg('Search timed out or had a network issue. Please tap AI Detect Latest Novel to try again.');
    } finally {
      setDetectingLatest(false);
    }
  };

  const handleAddDetectedNovel = async (item: DetectedJambNovel, tokenOverride?: string) => {
    const existing = novels.find(
      (n) => n.title.trim().toLowerCase() === item.title.trim().toLowerCase()
    );
    if (existing) {
      setSelectedNovelId(existing.id);
      resetChapterForm(existing);
      setDetectPanelOpen(false);
      setStatusMsg(`Opened "${existing.title}". Upload the complete PDF/TXT below to split all chapters verbatim.`);
      return;
    }
    setErrorMsg('');
    setStatusMsg('');
    setAddingDetectedTitle(item.title);
    try {
      const headers = await resolveHeaders(tokenOverride);
      const resp = await fetch('/api/admin/novels', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: item.title,
          author: item.author,
          examYear: item.examYear,
          description: item.description,
          status: 'published',
        }),
      }).catch(() => null);
      const data = resp ? await resp.json().catch(() => ({})) : {};
      if (resp && (resp.status === 401 || resp.status === 403) && promptAdminUnlock) {
        promptAdminUnlock(
          (tok) => handleAddDetectedNovel(item, tok),
          'Confirm your Admin password once to add this detected JAMB novel.'
        );
        return;
      }
      const now = Date.now();
      const saved: JambNovel =
        resp && resp.ok && data.novel
          ? (data.novel as JambNovel)
          : {
              id: `novel-${item.title
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '')
                .slice(0, 40) || 'book'}-${now.toString(36)}`,
              title: item.title,
              author: item.author || '',
              examYear: item.examYear || '',
              description: item.description || '',
              coverUrl: '',
              status: 'published',
              chapters: [],
              createdAt: now,
              updatedAt: now,
            };
      await saveLocalNovel(saved);
      const addCloudRes = await syncNovelToCloud(saved);
      if (addCloudRes.supabaseTableMissing) {
        setCloudStats((prev) => ({ ...prev, supabaseTableMissing: true }));
      }
      setNovels((prev) => [saved, ...prev]);
      setSelectedNovelId(saved.id);
      resetChapterForm(saved);
      setDetectPanelOpen(false);
      setStatusMsg(
        `Added "${saved.title}"! Upload its complete PDF/TXT below to split Chapter 1 to the end verbatim, and add a front cover photo via Edit anytime.`
      );
      onNovelsChanged?.();
    } catch {
      setErrorMsg('Network issue while adding this novel.');
    } finally {
      setAddingDetectedTitle(null);
    }
  };

  const handleSplitCompleteBook = async (
    payload: { file?: File; rawText?: string },
    tokenOverride?: string
  ) => {
    setErrorMsg('');
    setStatusMsg('');
    setSplittingBook(true);
    try {
      const body: Record<string, unknown> = {};
      if (payload.file) {
        const dataUrl = await fileToDataUrl(payload.file);
        body.dataUrl = dataUrl;
        body.fileName = payload.file.name;
        body.mimeType = payload.file.type || undefined;
      } else if (payload.rawText && payload.rawText.trim().length >= 30) {
        body.rawText = payload.rawText;
        body.fileName = 'Pasted Complete Novel';
      } else {
        setErrorMsg('Please select a PDF/TXT file or paste the full novel text first.');
        setSplittingBook(false);
        return;
      }
      const headers = await resolveHeaders(tokenOverride);
      const resp = await fetch('/api/admin/novels/split-complete', {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if ((resp.status === 401 || resp.status === 403) && promptAdminUnlock) {
          promptAdminUnlock(
            (tok) => handleSplitCompleteBook(payload, tok),
            'Confirm your Admin password once to split this complete novel.'
          );
          return;
        }
        setErrorMsg(data.error || 'Could not split chapters from that file.');
        return;
      }
      const chapters = Array.isArray(data.chapters) ? (data.chapters as SplitChapterPreview[]) : [];
      if (chapters.length === 0) {
        setErrorMsg('No chapter text was found in that upload.');
        return;
      }
      setSplitPreview(chapters);
      setSplitSourceName(String(data.sourceFileName || payload.file?.name || 'Complete Novel'));
      setSplitTotalWords(Number(data.totalWords) || chapters.reduce((a, c) => a + c.wordCount, 0));
      setSplitUsedAi(Boolean(data.usedAiOcr || data.usedAiSplit));
      setShowPasteFullBook(false);
      setStatusMsg(
        `Detected ${chapters.length} verbatim chapter${chapters.length === 1 ? '' : 's'} (${(
          Number(data.totalWords) || 0
        ).toLocaleString()} words) — zero words removed or altered. Click "Save All Chapters" below!`
      );
    } catch {
      setErrorMsg('Network issue while reading the complete novel file.');
    } finally {
      setSplittingBook(false);
    }
  };

  const handleSaveAllSplitChapters = async (tokenOverride?: string) => {
    if (!selectedNovel || splitPreview.length === 0) return;
    setErrorMsg('');
    setStatusMsg('');
    setSavingBatch(true);
    try {
      const headers = await resolveHeaders(tokenOverride);
      const resp = await fetch(
        `/api/admin/novels/${encodeURIComponent(selectedNovel.id)}/chapters/batch`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            chapters: splitPreview.map((ch) => ({
              chapterNumber: ch.chapterNumber,
              title: ch.title,
              content: ch.content,
              status: 'published',
            })),
            sourceFileName: splitSourceName,
            replaceAll: splitReplaceAll,
          }),
        }
      ).catch(() => null);
      const data = resp ? await resp.json().catch(() => ({})) : {};
      if (resp && (resp.status === 401 || resp.status === 403) && promptAdminUnlock) {
        promptAdminUnlock(
          (tok) => handleSaveAllSplitChapters(tok),
          'Confirm your Admin password once to save all chapters.'
        );
        return;
      }
      const now = Date.now();
      let updatedNovel: JambNovel;
      const fullChaptersToPersist: JambNovelChapter[] = [];
      if (resp && resp.ok && data.novel) {
        const serverNovel = data.novel as JambNovel;
        updatedNovel = {
          ...serverNovel,
          coverUrl: selectedNovel.coverUrl || serverNovel.coverUrl || '',
        };
        for (const preview of splitPreview) {
          const meta = updatedNovel.chapters.find((c) => c.chapterNumber === preview.chapterNumber);
          if (!meta) continue;
          const fullCh: JambNovelChapter = { ...meta, content: preview.content };
          fullChaptersToPersist.push(fullCh);
          await saveLocalChapter(fullCh);
        }
      } else {
        // Resilient direct save to IndexedDB + permanent Firestore if server disk reset or running on Vercel
        const baseChapters = splitReplaceAll ? [] : [...selectedNovel.chapters];
        const byNum = new Map<number, JambNovelChapterMeta>();
        for (const existingMeta of baseChapters) byNum.set(existingMeta.chapterNumber, existingMeta);
        for (let i = 0; i < splitPreview.length; i++) {
          const preview = splitPreview[i];
          const prevMeta = byNum.get(preview.chapterNumber);
          const meta: JambNovelChapterMeta = {
            id: prevMeta?.id || `ch-${preview.chapterNumber}-${(now + i).toString(36)}`,
            novelId: selectedNovel.id,
            chapterNumber: preview.chapterNumber,
            title: preview.title || `Chapter ${preview.chapterNumber}`,
            summary: prevMeta?.summary || '',
            wordCount: preview.wordCount || preview.content.trim().split(/\s+/).filter(Boolean).length,
            sourceFileName: splitSourceName || prevMeta?.sourceFileName,
            status: 'published',
            createdAt: prevMeta?.createdAt || now + i,
            updatedAt: now + i,
          };
          byNum.set(meta.chapterNumber, meta);
          const fullCh: JambNovelChapter = { ...meta, content: preview.content };
          fullChaptersToPersist.push(fullCh);
          await saveLocalChapter(fullCh);
        }
        updatedNovel = {
          ...selectedNovel,
          chapters: Array.from(byNum.values()).sort((a, b) => a.chapterNumber - b.chapterNumber),
          updatedAt: now,
        };
      }
      await saveLocalNovel(updatedNovel);
      const cloudRes = await syncChaptersBatchToCloud(fullChaptersToPersist, updatedNovel);
      if (cloudRes.supabaseTableMissing) {
        setCloudStats((prev) => ({ ...prev, supabaseTableMissing: true }));
      }
      setNovels((prev) => prev.map((n) => (n.id === updatedNovel.id ? updatedNovel : n)));
      const savedCount = Number(data.savedCount) || splitPreview.length;
      setSplitPreview([]);
      setSplitSourceName('');
      setSplitTotalWords(0);
      setSplitReplaceAll(false);
      setFullBookPasteText('');
      resetChapterForm(updatedNovel);
      setStatusMsg(
        `Saved all ${savedCount} chapters of "${updatedNovel.title}" verbatim${
          cloudRes.ok
            ? ` & synced permanently to ${[
                cloudRes.supabaseOk ? 'Supabase' : '',
                cloudRes.firestoreOk ? 'Firebase' : '',
              ]
                .filter(Boolean)
                .join(' & ')}!`
            : ' (saved locally in this browser — run Sync All to Cloud so they appear on the live website).'
        } Students can now read or play Chapter 1 through Chapter ${updatedNovel.chapters.length}.`
      );
      onNovelsChanged?.();
    } catch {
      setErrorMsg('Network issue while saving all chapters.');
    } finally {
      setSavingBatch(false);
    }
  };

  // Counts existing CBT/Q&A questions linked to the selected novel (topicId === 'eng-novel')
  const novelQuestionCounts = useMemo(() => {
    const byChapter = new Map<string, number>();
    let total = 0;
    if (!selectedNovel) return { total, byChapter };
    const prefix = `${selectedNovel.title.trim().toLowerCase()} · ch.`;
    for (const q of questions) {
      if (q.topicId !== 'eng-novel') continue;
      const sub = (q.subtopic || '').trim().toLowerCase();
      if (!sub.startsWith(prefix)) continue;
      total += 1;
      const numMatch = sub.match(/ch\.\s*(\d+)/i);
      if (numMatch) {
        const key = numMatch[1];
        byChapter.set(key, (byChapter.get(key) || 0) + 1);
      }
    }
    return { total, byChapter };
  }, [questions, selectedNovel]);

  const runTurboStream = async (params: {
    novel: JambNovel;
    chapterIds?: string[];
    minTotal: number;
    perChapter: number;
    existingStems: string[];
    labelPrefix: string;
    tokenOverride?: string;
    onAuthRetry: (tok: string) => void;
  }) => {
    const {
      novel,
      chapterIds,
      minTotal,
      perChapter,
      existingStems,
      labelPrefix,
      tokenOverride,
      onAuthRetry,
    } = params;

    setErrorMsg('');
    setStatusMsg('');
    genAbortRef.current = false;
    const controller = new AbortController();
    genFetchAbortRef.current = controller;
    setGeneratingQs(true);

    const startedAt = Date.now();
    const overallEstimate = Math.max(
      minTotal,
      (chapterIds ? chapterIds.length : novel.chapters.length) * perChapter
    );
    setGenProgress({
      label: `${labelPrefix}…`,
      done: 0,
      target: overallEstimate,
      saved: 0,
      aiCount: 0,
      vocabCount: 0,
      elapsedMs: 0,
    });

    const timerId = window.setInterval(() => {
      setGenProgress((prev) =>
        prev ? { ...prev, elapsedMs: Date.now() - startedAt } : prev
      );
    }, 150);

    const collected: Question[] = [];
    let finalAiCount = 0;
    let finalVocabCount = 0;
    let finalRateLimited = false;
    let streamError = '';
    let haltedAuth = false;

    try {
      const headers = await resolveHeaders(tokenOverride);
      // Include chapter texts from Firestore/IndexedDB so 500+ Q generation always works even after server restarts or on Vercel
      const loadedFull = await loadAllLocalOrCloudChaptersForNovel(novel, headers);
      const chaptersPayload = loadedFull
        .filter((c) => !chapterIds || chapterIds.includes(c.id))
        .map((c) => ({
          id: c.id,
          chapterNumber: c.chapterNumber,
          title: c.title,
          content: c.content,
        }));
      const resp = await fetch(
        `/api/admin/novels/${encodeURIComponent(novel.id)}/generate-all-turbo`,
        {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            mode: genMode,
            minTotal,
            perChapter,
            chapterIds,
            novelTitle: novel.title,
            chaptersPayload,
            focusMix: genFocusMix,
            autoApprove: genAutoApprove,
            existingStems: existingStems.slice(-800),
          }),
        }
      );

      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        if ((resp.status === 401 || resp.status === 403) && promptAdminUnlock) {
          haltedAuth = true;
        } else {
          streamError = errData.error || 'Could not generate novel questions right now.';
        }
      } else if (resp.body) {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            try {
              const evt = JSON.parse(line) as {
                type?: string;
                source?: 'ai' | 'vocab';
                target?: number;
                questions?: Question[];
                totalSaved?: number;
                aiCount?: number;
                vocabCount?: number;
                chapterNumber?: number;
                rateLimited?: boolean;
                elapsedMs?: number;
              };
              if (evt.type === 'meta' && evt.target) {
                setGenProgress((prev) =>
                  prev ? { ...prev, target: evt.target || prev.target } : prev
                );
              } else if (evt.type === 'batch' && Array.isArray(evt.questions)) {
                collected.push(...evt.questions);
                finalAiCount = evt.aiCount ?? finalAiCount;
                finalVocabCount = evt.vocabCount ?? finalVocabCount;
                setGenProgress({
                  label:
                    evt.source === 'ai'
                      ? `AI comprehension batch arrived${evt.chapterNumber ? ` (Ch. ${evt.chapterNumber})` : ''}…`
                      : `Loaded chapter vocabulary, synonyms & cloze…`,
                  done: collected.length,
                  target: Math.max(overallEstimate, collected.length),
                  saved: collected.length,
                  aiCount: finalAiCount,
                  vocabCount: finalVocabCount,
                  elapsedMs: evt.elapsedMs ?? Date.now() - startedAt,
                });
              } else if (evt.type === 'done') {
                finalAiCount = evt.aiCount ?? finalAiCount;
                finalVocabCount = evt.vocabCount ?? finalVocabCount;
                finalRateLimited = Boolean(evt.rateLimited);
              }
            } catch {
              // ignore malformed chunk line
            }
          }
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        streamError = 'Connection interrupted during generation. Any received questions were saved.';
      }
    } finally {
      window.clearInterval(timerId);
      genFetchAbortRef.current = null;
      setGeneratingQs(false);
      setGeneratingChapterId(null);
      setGenProgress(null);
    }

    if (haltedAuth && promptAdminUnlock) {
      promptAdminUnlock(
        onAuthRetry,
        'Confirm your Admin password once to generate JAMB novel questions.'
      );
      return;
    }

    const totalElapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    if (collected.length > 0) {
      // Single atomic bulk save into React state + Supabase + Firestore (ultra-fast, no UI lag!)
      onBulkImportQuestions?.(collected);
      const breakdown =
        finalAiCount > 0 && finalVocabCount > 0
          ? ` (${finalAiCount.toLocaleString()} AI comprehension + ${finalVocabCount.toLocaleString()} chapter vocabulary, synonyms, antonyms & cloze)`
          : finalAiCount > 0
          ? ` (${finalAiCount.toLocaleString()} AI-generated)`
          : ` (${finalVocabCount.toLocaleString()} grounded chapter vocabulary, synonyms, antonyms & cloze)`;
      const rateNote = finalRateLimited
        ? ' AI hit a momentary rate limit, so the instant grounded engine filled the balance cleanly.'
        : '';
      setStatusMsg(
        `Generated & saved ${collected.length.toLocaleString()} JAMB Novel question${
          collected.length === 1 ? '' : 's'
        } in ${totalElapsedSec}s${breakdown}.${rateNote} Live now under English → JAMB Novel in CBT & Q&A Study Mode!`
      );
    } else if (streamError) {
      setErrorMsg(streamError);
    } else if (finalRateLimited) {
      setErrorMsg(
        'AI rate limit reached right now. Switch to Turbo (<10s) mode for instant 500+ grounded questions!'
      );
    }
  };

  const handleGenerateForSingleChapter = async (
    chapter: JambNovelChapterMeta,
    tokenOverride?: string
  ) => {
    if (!selectedNovel) return;
    if (!onBulkImportQuestions) {
      setErrorMsg(
        'To save generated questions directly into CBT & Study Q&A Mode, open Admin Dashboard → JAMB Novels.'
      );
      return;
    }
    setGeneratingChapterId(chapter.id);
    const target = Math.max(20, Math.min(120, Math.round(genPerChapterTarget) || 50));
    const existingStems = questions
      .filter(
        (q) =>
          q.topicId === 'eng-novel' &&
          (q.subtopic || '')
            .toLowerCase()
            .startsWith(`${selectedNovel.title.trim().toLowerCase()} · ch. ${chapter.chapterNumber}`)
      )
      .map((q) => q.text);

    await runTurboStream({
      novel: selectedNovel,
      chapterIds: [chapter.id],
      minTotal: target,
      perChapter: target,
      existingStems,
      labelPrefix: `Generating ${target}+ questions for Chapter ${chapter.chapterNumber}`,
      tokenOverride,
      onAuthRetry: (tok) => void handleGenerateForSingleChapter(chapter, tok),
    });
  };

  const handleGenerateWholeNovel = async (tokenOverride?: string) => {
    if (!selectedNovel || selectedNovel.chapters.length === 0) return;
    if (!onBulkImportQuestions) {
      setErrorMsg(
        'To save generated questions directly into CBT & Study Q&A Mode, open Admin Dashboard → JAMB Novels.'
      );
      return;
    }
    setGeneratingChapterId('ALL');
    const orderedCount = selectedNovel.chapters.length;
    const minTotal = Math.max(50, Math.round(genWholeNovelMin) || 500);
    const perChapter = Math.max(50, Math.ceil(minTotal / orderedCount));
    const existingStems = questions
      .filter(
        (q) =>
          q.topicId === 'eng-novel' &&
          (q.subtopic || '')
            .toLowerCase()
            .startsWith(`${selectedNovel.title.trim().toLowerCase()} · ch.`)
      )
      .map((q) => q.text);

    await runTurboStream({
      novel: selectedNovel,
      minTotal,
      perChapter,
      existingStems,
      labelPrefix:
        genMode === 'turbo-10s'
          ? `Turbo (<10s) generating ${Math.max(minTotal, orderedCount * perChapter)}+ Qs across ${orderedCount} chapters`
          : `Parallel AI generating ${Math.max(minTotal, orderedCount * perChapter)}+ Qs across ${orderedCount} chapters`,
      tokenOverride,
      onAuthRetry: (tok) => void handleGenerateWholeNovel(tok),
    });
  };

  const currentWordCount = chContent.trim()
    ? chContent.trim().split(/\s+/).filter(Boolean).length
    : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#CBD5E1] bg-white p-5">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0B1F3A] flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[#D4A017]" />
            JAMB Recommended Novels &amp; Story Books
          </h2>
          <p className="mt-1 text-xs text-[#475569]">
            Add released JAMB novels with their front cover photo, then upload or snap each chapter one by one (PDF, photo, or TXT).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={detectingLatest}
            onClick={() => void handleDetectLatestNovel()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A017] bg-[#FFFBEB] px-3.5 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#FEF3C7] disabled:opacity-60"
          >
            {detectingLatest ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#B45309]" />
            ) : (
              <Sparkles className="h-4 w-4 text-[#B45309]" />
            )}
            {detectingLatest ? 'Detecting…' : 'AI Detect Latest Novel'}
          </button>
          <button
            type="button"
            onClick={openCreateNovel}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
          >
            <Plus className="h-4 w-4" />
            Add New Novel
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#CBD5E1] bg-white p-2 text-[#475569] hover:bg-[#F1F5F9]"
              aria-label="Close novel manager"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Live Website Cloud Sync Strip */}
      <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#334155]">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#0B1F3A]">
              <Cloud className="h-4 w-4 text-[#0B1F3A]" />
              Live Website Sync
            </span>
            <span className="rounded bg-white border border-[#CBD5E1] px-2 py-0.5 font-semibold">
              Here: {novels.length} novel{novels.length === 1 ? '' : 's'} ·{' '}
              {novels.reduce((s, n) => s + (n.chapters?.length || 0), 0)} ch
            </span>
            <span className="rounded bg-white border border-[#CBD5E1] px-2 py-0.5 font-semibold">
              Firebase: {cloudStats.firestoreNovels} novel{cloudStats.firestoreNovels === 1 ? '' : 's'} ·{' '}
              {cloudStats.firestoreChapters} ch
            </span>
            {isSupabaseConfigured && (
              <span
                className={`rounded border px-2 py-0.5 font-semibold ${
                  cloudStats.supabaseTableMissing
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-[#CBD5E1] bg-white text-[#334155]'
                }`}
              >
                Supabase:{' '}
                {cloudStats.supabaseTableMissing
                  ? 'SQL setup needed'
                  : `${cloudStats.supabaseNovels} novel${cloudStats.supabaseNovels === 1 ? '' : 's'} · ${cloudStats.supabaseChapters} ch`}
              </span>
            )}
          </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSqlPanel((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#F1F5F9]"
              >
                <Copy className="h-3.5 w-3.5" />
                {showSqlPanel ? 'Hide SQL' : 'Supabase SQL'}
              </button>
              <button
                type="button"
                disabled={syncingCloud || novels.length === 0}
                onClick={() => void handleSyncAllToCloud()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
              >
                {syncingCloud ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Cloud className="h-3.5 w-3.5" />
                )}
                {syncingCloud ? 'Syncing…' : 'Sync All to Cloud'}
              </button>
            </div>
        </div>

        {cloudStats.supabaseError && !cloudStats.supabaseTableMissing && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-800">
            Supabase notice: {cloudStats.supabaseError}
          </div>
        )}

        {(showSqlPanel || (isSupabaseConfigured && cloudStats.supabaseTableMissing)) && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-amber-900">
                Paste this SQL into Supabase → SQL Editor → Run once so every novel &amp; chapter shows live on your GitHub/Chrome website, then click <strong>Sync All to Cloud</strong>.
              </p>
              <button
                type="button"
                onClick={() => void handleCopyNovelsSql()}
                className="inline-flex items-center gap-1 rounded bg-[#0B1F3A] px-2.5 py-1 text-[11px] font-bold text-[#FDE047] hover:bg-[#132E54]"
              >
                {sqlCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {sqlCopied ? 'Copied!' : 'Copy SQL'}
              </button>
            </div>
            <pre className="max-h-36 overflow-auto rounded bg-[#071529] p-2.5 text-[10px] leading-relaxed text-[#E2E8F0]">
              {JAMB_NOVELS_SUPABASE_SQL}
            </pre>
          </div>
        )}
      </div>

      {/* AI Detect Latest Official JAMB Novel Results Panel */}
      {detectPanelOpen && (
        <div className="rounded-2xl border border-[#D4A017]/60 bg-[#FFFDF4] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-[#B45309]" />
                Latest Official JAMB UTME Recommended Novel(s)
              </h3>
              <p className="mt-0.5 text-[11px] text-[#475569]">
                Live web search detection. Add any novel below, then upload your complete official PDF/TXT so every chapter is preserved verbatim (zero edits or omissions).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDetectPanelOpen(false)}
              className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:bg-[#F1F5F9]"
              aria-label="Close AI detection panel"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {detectingLatest ? (
            <div className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 py-6 text-xs font-semibold text-[#475569]">
              <Loader2 className="h-4 w-4 animate-spin text-[#B45309]" />
              Checking the latest official JAMB UTME reading text online…
            </div>
          ) : detectedNovels.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-5 text-xs text-[#475569]">
              No novels detected yet. Click <strong>AI Detect Latest Novel</strong> again to retry.
            </div>
          ) : (
            <div className="space-y-3">
              {detectedNote && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FDE68A] bg-[#FEF9C3] px-3 py-2 text-xs font-semibold text-[#713F12]">
                  <span>{detectedNote}</span>
                  {detectedElapsedMs > 0 && (
                    <span className="rounded bg-[#0B1F3A] px-2 py-0.5 text-[10px] font-bold text-[#FDE047] whitespace-nowrap">
                      {(detectedElapsedMs / 1000).toFixed(1)}s live search
                    </span>
                  )}
                </div>
              )}
              <div className="grid gap-4 md:grid-cols-2">
                {detectedNovels.map((item) => {
                  const alreadyExists = novels.some(
                    (n) => n.title.trim().toLowerCase() === item.title.trim().toLowerCase()
                  );
                  const isAdding = addingDetectedTitle === item.title;
                  return (
                    <div
                      key={`${item.title}-${item.examYear}`}
                      className={`flex flex-col justify-between rounded-xl border p-4 bg-white ${
                        item.isCurrent ? 'border-[#D4A017] ring-1 ring-[#D4A017]/30' : 'border-[#CBD5E1]'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                              item.isCurrent
                                ? 'bg-[#0B1F3A] text-[#FDE047]'
                                : 'bg-[#EEF2F7] text-[#334155]'
                            }`}
                          >
                            {item.isCurrent ? 'Latest / Current' : 'Recent Edition'}
                          </span>
                          {item.examYear && (
                            <span className="rounded bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-[#334155]">
                              {item.examYear}
                            </span>
                          )}
                          {item.estimatedChapters > 0 && (
                            <span className="rounded bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-[#0B1F3A]">
                              {item.estimatedChapters} chapters
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="font-display text-base font-bold text-[#0B1F3A]">
                            {item.title}
                          </div>
                          {item.author && (
                            <div className="text-xs font-semibold text-[#334155]">
                              Author: {item.author}
                            </div>
                          )}
                          {item.publisher && (
                            <div className="text-[11px] text-[#64748B]">
                              Publisher: {item.publisher}
                            </div>
                          )}
                        </div>
                        {item.description && (
                          <p className="text-xs leading-relaxed text-[#334155]">
                            {item.description}
                          </p>
                        )}
                        {item.statusNote && (
                          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] text-[#334155]">
                            <strong>Official Status:</strong> {item.statusNote}
                          </div>
                        )}
                        {item.themes && item.themes.length > 0 && (
                          <div className="text-[11px] text-[#334155]">
                            <strong className="text-[#0B1F3A]">Key Themes:</strong>{' '}
                            {item.themes.join(', ')}
                          </div>
                        )}
                        {item.characters && item.characters.length > 0 && (
                          <div className="text-[11px] text-[#334155]">
                            <strong className="text-[#0B1F3A]">Main Characters:</strong>{' '}
                            {item.characters.join(', ')}
                          </div>
                        )}
                        {item.chapterTitles.length > 0 && (
                          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-[11px] text-[#334155]">
                            <strong className="block mb-1 text-[#0B1F3A]">
                              Verified Chapter Outline ({item.chapterTitles.length}):
                            </strong>
                            <ol className="list-decimal list-inside space-y-0.5">
                              {item.chapterTitles.map((ct, idx) => (
                                <li key={`${ct}-${idx}`}>{ct}</li>
                              ))}
                            </ol>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={isAdding}
                        onClick={() => void handleAddDetectedNovel(item)}
                        className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-60"
                      >
                        {isAdding ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        {alreadyExists ? 'Open Existing Novel' : 'Add This Novel'}
                      </button>
                    </div>
                  );
                })}
              </div>
              {detectedSources.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-[#64748B]">
                  <span className="font-semibold">Verified Sources:</span>
                  {detectedSources.slice(0, 6).map((src) => (
                    <a
                      key={src.url}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-0.5 font-medium text-[#0B1F3A] hover:border-[#0B1F3A]"
                    >
                      <span className="max-w-[240px] truncate">{src.title || src.url}</span>
                      <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800">
          {errorMsg}
        </div>
      )}

      {novelFormOpen && (
        <div className="rounded-2xl border border-[#D4A017]/50 bg-[#FFFDF4] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
              {editingNovelId ? 'Edit Novel Details & Cover' : 'Create New JAMB Novel'}
            </h3>
            <button
              type="button"
              onClick={() => setNovelFormOpen(false)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#475569]"
            >
              Cancel
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-[180px_1fr]">
            {/* Front Cover Uploader */}
            <div className="space-y-2">
              <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border-2 border-dashed border-[#CBD5E1] bg-[#0B1F3A] flex flex-col items-center justify-center text-center">
                {coverPreviewUrl ? (
                  <img
                    src={coverPreviewUrl}
                    alt="Novel front cover preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="p-3 text-white/80">
                    <ImageIcon className="mx-auto h-8 w-8 text-[#FDE047]" />
                    <div className="mt-2 text-[11px] font-semibold">Front Cover Photo</div>
                    <div className="text-[10px] text-white/60">Snap or upload book cover</div>
                  </div>
                )}
              </div>
              <input
                ref={coverFileInputRef}
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={handleCoverPicked}
              />
              <button
                type="button"
                onClick={() => coverFileInputRef.current?.click()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#0B1F3A] bg-white px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
              >
                <Upload className="h-3.5 w-3.5" />
                {coverPreviewUrl ? 'Change Cover' : 'Upload Cover'}
              </button>
              {coverPreviewUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setCoverPreviewUrl('');
                    setCoverDataUrl(null);
                    setClearCoverFlag(true);
                  }}
                  className="w-full text-[11px] font-semibold text-red-600 hover:underline"
                >
                  Remove Cover
                </button>
              )}
            </div>

            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-[#475569]">
                    Novel Title *
                  </label>
                  <input
                    value={novelTitle}
                    onChange={(e) => setNovelTitle(e.target.value)}
                    placeholder="e.g. The Lekki Headmaster"
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-[#475569]">
                    Author
                  </label>
                  <input
                    value={novelAuthor}
                    onChange={(e) => setNovelAuthor(e.target.value)}
                    placeholder="e.g. Kabir Alabi Garba"
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A]"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-[#475569]">
                    JAMB Edition / Year
                  </label>
                  <input
                    value={novelYear}
                    onChange={(e) => setNovelYear(e.target.value)}
                    placeholder="e.g. 2025 / 2026 UTME"
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-[#475569]">
                    Visibility
                  </label>
                  <select
                    value={novelStatus}
                    onChange={(e) => setNovelStatus(e.target.value as JambNovelStatus)}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-semibold text-[#0F172A]"
                  >
                    <option value="published">Published (Visible under Subject Learning)</option>
                    <option value="draft">Draft (Hidden from students)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase text-[#475569]">
                  Short Description / Summary
                </label>
                <textarea
                  rows={3}
                  value={novelDesc}
                  onChange={(e) => setNovelDesc(e.target.value)}
                  placeholder="Brief overview of what students will learn from this novel..."
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingNovel}
                  onClick={() => void handleSaveNovel()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-60"
                >
                  {savingNovel && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingNovelId ? 'Save Novel Changes' : 'Create Novel & Add Chapters'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#CBD5E1] bg-white p-10 text-xs font-semibold text-[#475569]">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading JAMB Novels…
        </div>
      ) : novels.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-10 text-center space-y-3">
          <BookOpen className="mx-auto h-8 w-8 text-[#64748B]" />
          <div className="text-sm font-bold text-[#0B1F3A]">No JAMB Novels added yet</div>
          <p className="text-xs text-[#64748B]">
            Click <strong>Add New Novel</strong> above to upload a book cover photo and start adding chapters.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
          {/* Novels Shelf List */}
          <div className="space-y-2.5">
            {novels.map((novel) => {
              const active = novel.id === selectedNovel?.id;
              return (
                <div
                  key={novel.id}
                  onClick={() => {
                    setSelectedNovelId(novel.id);
                    resetChapterForm(novel);
                    setSplitPreview([]);
                    setSplitSourceName('');
                    setSplitTotalWords(0);
                  }}
                  className={`cursor-pointer rounded-xl border p-3 transition ${
                    active
                      ? 'border-[#0B1F3A] bg-[#EEF2F7] shadow-sm'
                      : 'border-[#CBD5E1] bg-white hover:border-[#94A3B8]'
                  }`}
                >
                  <div className="flex gap-3">
                    <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-[#0B1F3A] flex items-center justify-center">
                      {novel.coverUrl ? (
                        <img
                          src={novel.coverUrl}
                          alt={novel.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <BookOpen className="h-5 w-5 text-[#FDE047]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-[#0B1F3A]">
                        {novel.title}
                      </div>
                      {novel.author && (
                        <div className="truncate text-[11px] text-[#475569]">{novel.author}</div>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                        <span className="rounded bg-white border border-[#CBD5E1] px-1.5 py-0.5 text-[#0B1F3A]">
                          {novel.chapters.length} ch.
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 ${
                            novel.status === 'published'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {novel.status}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditNovel(novel);
                          }}
                          className="text-[11px] font-bold text-[#0B1F3A] hover:underline inline-flex items-center gap-1"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        {confirmDeleteNovelId === novel.id ? (
                          <span
                            className="inline-flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => void handleDeleteNovel(novel.id)}
                              className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteNovelId(null)}
                              className="text-[10px] font-semibold text-[#475569]"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteNovelId(novel.id);
                            }}
                            className="text-[11px] font-bold text-red-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected Novel Chapter-by-Chapter Manager */}
          {selectedNovel && (
            <div className="space-y-4">
              {/* Upload Complete Novel — Verbatim Auto-Split into Ch. 1, Ch. 2, Ch. 3... */}
              <div className="rounded-2xl border border-[#D4A017]/60 bg-[#FFFDF4] p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                      <Layers className="h-4 w-4 text-[#B45309]" />
                      Upload Complete Novel (Auto-Split Chapters Verbatim)
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[#475569]">
                      Upload one full PDF or TXT file (or paste the full text) for <strong>{selectedNovel.title}</strong>. Every chapter (Chapter 1, 2, 3… to the end) is separated automatically — <strong>no words removed, changed, or added</strong>.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fullBookFileInputRef}
                      type="file"
                      accept="application/pdf,text/plain,.txt,.md"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleSplitCompleteBook({ file: f });
                      }}
                    />
                    <button
                      type="button"
                      disabled={splittingBook || savingBatch}
                      onClick={() => fullBookFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-60"
                    >
                      {splittingBook ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      {splittingBook ? 'Splitting chapters…' : 'Upload Complete PDF / TXT'}
                    </button>
                    <button
                      type="button"
                      disabled={splittingBook || savingBatch}
                      onClick={() => setShowPasteFullBook((v) => !v)}
                      className="rounded-lg border border-[#0B1F3A] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7] disabled:opacity-60"
                    >
                      {showPasteFullBook ? 'Hide Paste Box' : 'Paste Full Text'}
                    </button>
                  </div>
                </div>

                {showPasteFullBook && (
                  <div className="space-y-2 rounded-xl border border-[#CBD5E1] bg-white p-3">
                    <textarea
                      rows={6}
                      value={fullBookPasteText}
                      onChange={(e) => setFullBookPasteText(e.target.value)}
                      placeholder="Paste the complete novel text here (including Chapter 1, Chapter 2, Chapter 3… headings)…"
                      className="w-full rounded-lg border border-[#CBD5E1] p-2.5 text-xs leading-relaxed text-[#0F172A]"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={splittingBook || fullBookPasteText.trim().length < 30}
                        onClick={() => void handleSplitCompleteBook({ rawText: fullBookPasteText })}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-1.5 text-xs font-bold text-[#FDE047] disabled:opacity-50"
                      >
                        {splittingBook && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Auto-Split Verbatim
                      </button>
                    </div>
                  </div>
                )}

                {splitPreview.length > 0 && (
                  <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#0B1F3A]">
                          Ready to Save: {splitPreview.length} Chapter{splitPreview.length === 1 ? '' : 's'} ({splitTotalWords.toLocaleString()} words verbatim)
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          Source: {splitSourceName}
                          {splitUsedAi ? ' · AI-assisted boundary detection' : ' · Exact instant split'}
                        </div>
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#334155] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={splitReplaceAll}
                          onChange={(e) => setSplitReplaceAll(e.target.checked)}
                          className="accent-[#0B1F3A]"
                        />
                        Replace existing chapters
                      </label>
                    </div>

                    <div className="max-h-56 overflow-y-auto divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0]">
                      {splitPreview.map((ch, idx) => (
                        <div
                          key={`${ch.chapterNumber}-${idx}`}
                          className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs"
                        >
                          <span className="rounded bg-[#0B1F3A] px-2 py-0.5 text-[10px] font-bold text-[#FDE047] shrink-0">
                            Ch. {ch.chapterNumber}
                          </span>
                          <input
                            value={ch.title}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSplitPreview((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, title: val } : item))
                              );
                            }}
                            className="min-w-0 flex-1 rounded border border-[#E2E8F0] px-2 py-1 text-xs font-semibold text-[#0B1F3A]"
                          />
                          <span className="text-[11px] text-[#64748B] shrink-0">
                            {ch.wordCount.toLocaleString()} words
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSplitPreview([]);
                          setSplitSourceName('');
                          setSplitTotalWords(0);
                        }}
                        className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-bold text-[#475569] hover:bg-[#F1F5F9]"
                      >
                        Cancel Preview
                      </button>
                      <button
                        type="button"
                        disabled={savingBatch}
                        onClick={() => void handleSaveAllSplitChapters()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {savingBatch ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Save All {splitPreview.length} Chapters Now
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Chapter Editor / Uploader */}
              <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                      {editingChapterId
                        ? `Editing Chapter ${chNumber} — ${selectedNovel.title}`
                        : `Add Chapter to "${selectedNovel.title}"`}
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Upload a PDF, snap book pages with your camera, or paste the chapter text.
                    </p>
                  </div>
                  {editingChapterId && (
                    <button
                      type="button"
                      onClick={() => resetChapterForm(selectedNovel)}
                      className="rounded-lg border border-[#CBD5E1] px-2.5 py-1 text-xs font-bold text-[#0B1F3A]"
                    >
                      + New Chapter
                    </button>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-[110px_1fr_150px]">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#475569]">
                      Chapter #
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={chNumber}
                      onChange={(e) => setChNumber(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-bold text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#475569]">
                      Chapter Title
                    </label>
                    <input
                      value={chTitle}
                      onChange={(e) => setChTitle(e.target.value)}
                      placeholder="e.g. Dusk"
                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#475569]">
                      Status
                    </label>
                    <select
                      value={chStatus}
                      onChange={(e) => setChStatus(e.target.value as JambNovelStatus)}
                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-bold text-[#0F172A]"
                    >
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                    </select>
                  </div>
                </div>

                {/* Upload PDF / Photo / Camera Snap Bar */}
                <div className="rounded-xl border-2 border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-3">
                  <input
                    ref={chapterFileInputRef}
                    type="file"
                    accept="application/pdf,image/jpeg,image/jpg,image/png,image/webp,image/gif,text/plain,.txt,.md"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleChapterFileUpload(f);
                    }}
                  />
                  <input
                    ref={chapterCameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleChapterFileUpload(f);
                    }}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={parsingFile}
                      onClick={() => chapterFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-60"
                    >
                      {parsingFile ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FileText className="h-3.5 w-3.5" />
                      )}
                      {parsingFile ? 'Reading page…' : 'Upload PDF / Image / TXT'}
                    </button>
                    <button
                      type="button"
                      disabled={parsingFile}
                      onClick={() => chapterCameraInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B1F3A] bg-white px-3.5 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7] disabled:opacity-60"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Snap Book Page
                    </button>
                    <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#334155] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={appendMode}
                        onChange={(e) => setAppendMode(e.target.checked)}
                        className="accent-[#0B1F3A]"
                      />
                      Add next page below existing text
                    </label>
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    For a multi-page chapter photo set, snap or upload page 1, then page 2, page 3… each page is read and joined into this chapter automatically.
                  </p>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <label className="font-bold text-[#475569]">Chapter Text *</label>
                    <span className="font-semibold text-[#64748B]">
                      {currentWordCount.toLocaleString()} words · ~
                      {Math.max(1, Math.round(currentWordCount / 220))} min read
                    </span>
                  </div>
                  <textarea
                    rows={10}
                    value={chContent}
                    onChange={(e) => setChContent(e.target.value)}
                    placeholder="Uploaded PDF or snapped photo text appears here — or type/paste the chapter directly..."
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm leading-relaxed text-[#0F172A]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#475569]">
                    Short Chapter Summary (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={chSummary}
                    onChange={(e) => setChSummary(e.target.value)}
                    placeholder="Key takeaway or brief summary shown at the top of the chapter..."
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {chContent && (
                    <button
                      type="button"
                      onClick={() => setChContent('')}
                      className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-bold text-[#475569] hover:bg-[#F1F5F9]"
                    >
                      Clear Text
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={savingChapter || parsingFile}
                    onClick={() => void handleSaveChapter()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingChapter && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {editingChapterId ? 'Save Chapter Changes' : `Save Chapter ${chNumber}`}
                  </button>
                </div>
              </div>

              {/* Saved Chapters List + AI 50+/ch & 500+ Whole-Novel Question Generator */}
              <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                      Saved Chapters ({selectedNovel.chapters.length})
                    </h3>
                    <span className="rounded bg-[#EEF2F7] border border-[#CBD5E1] px-2 py-0.5 text-[10px] font-bold text-[#0B1F3A]">
                      {novelQuestionCounts.total.toLocaleString()} CBT / Q&amp;A Qs saved
                    </span>
                  </div>
                  {selectedNovel.chapters.length > 0 && onOpenNovel && (
                    <button
                      type="button"
                      onClick={() => onOpenNovel(selectedNovel, true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Play Ch. 1 → End
                    </button>
                  )}
                </div>

                {/* Whole-Novel & Per-Chapter AI Question Generator Bar */}
                {selectedNovel.chapters.length > 0 && (
                  <div className="rounded-xl border border-[#D4A017]/60 bg-[#FFFDF4] p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
                          <Sparkles className="h-4 w-4 text-[#B45309]" />
                          AI Generate JAMB Novel Questions (CBT + Study Q&amp;A Mode)
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#475569]">
                          Creates story comprehension, characters, themes, literary devices, <strong>synonyms, antonyms &amp; contextual meanings of challenging words</strong> from each chapter — complete with clear explanations. Saved under <strong>English → JAMB Novel</strong>.
                        </p>
                      </div>
                      {generatingQs ? (
                        <button
                          type="button"
                          onClick={() => {
                            genAbortRef.current = true;
                            genFetchAbortRef.current?.abort();
                          }}
                          className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700"
                        >
                          Stop (Keep Saved)
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleGenerateWholeNovel()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {genMode === 'turbo-10s'
                            ? `Turbo Generate (${Math.max(genWholeNovelMin, selectedNovel.chapters.length * 50)}+ Qs · <10s)`
                            : `Parallel AI Generate (${Math.max(genWholeNovelMin, selectedNovel.chapters.length * 50)}+ Qs)`}
                        </button>
                      )}
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-4 text-xs">
                      <label className="space-y-1">
                        <span className="block text-[10px] font-bold uppercase text-[#475569]">
                          Speed Mode
                        </span>
                        <select
                          disabled={generatingQs}
                          value={genMode}
                          onChange={(e) =>
                            setGenMode(e.target.value as 'turbo-10s' | 'ai-only')
                          }
                          className="w-full rounded-lg border border-[#D4A017] bg-[#FFFBEB] px-2.5 py-1.5 text-xs font-bold text-[#0B1F3A]"
                        >
                          <option value="turbo-10s">Turbo (&lt;10s · AI + Vocab)</option>
                          <option value="ai-only">Pure AI Parallel</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10px] font-bold uppercase text-[#475569]">
                          Per Chapter Target
                        </span>
                        <select
                          disabled={generatingQs}
                          value={genPerChapterTarget}
                          onChange={(e) => setGenPerChapterTarget(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0B1F3A]"
                        >
                          <option value={50}>50 questions / chapter</option>
                          <option value={60}>60 questions / chapter</option>
                          <option value={75}>75 questions / chapter</option>
                          <option value={100}>100 questions / chapter</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10px] font-bold uppercase text-[#475569]">
                          Whole-Novel Minimum
                        </span>
                        <select
                          disabled={generatingQs}
                          value={genWholeNovelMin}
                          onChange={(e) => setGenWholeNovelMin(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0B1F3A]"
                        >
                          <option value={500}>500+ questions total</option>
                          <option value={600}>600+ questions total</option>
                          <option value={750}>750+ questions total</option>
                          <option value={1000}>1,000+ questions total</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10px] font-bold uppercase text-[#475569]">
                          Question Mix
                        </span>
                        <select
                          disabled={generatingQs}
                          value={genFocusMix}
                          onChange={(e) =>
                            setGenFocusMix(
                              e.target.value as 'balanced' | 'vocabulary' | 'comprehension'
                            )
                          }
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0B1F3A]"
                        >
                          <option value="balanced">Balanced (Story + Synonyms/Vocab)</option>
                          <option value="vocabulary">Vocabulary, Synonyms &amp; Antonyms</option>
                          <option value="comprehension">Story &amp; Character Comprehension</option>
                        </select>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#334155]">
                      <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={genAutoApprove}
                          disabled={generatingQs}
                          onChange={(e) => setGenAutoApprove(e.target.checked)}
                          className="accent-[#0B1F3A]"
                        />
                        Approve immediately for students in CBT, Practice &amp; Q&amp;A Study Mode
                      </label>
                      {!onBulkImportQuestions && (
                        <span className="font-semibold text-[#B45309]">
                          Open Admin Dashboard → JAMB Novels to save directly to the live question bank.
                        </span>
                      )}
                    </div>

                    {genProgress && (
                      <div className="space-y-1.5 rounded-lg border border-[#FDE68A] bg-white p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#0B1F3A]">
                          <span className="inline-flex items-center gap-1.5">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B45309]" />
                            {genProgress.label}
                          </span>
                          <span className="tabular-nums">
                            {genProgress.saved.toLocaleString()} / {genProgress.target.toLocaleString()} ·{' '}
                            {((genProgress.elapsedMs || 0) / 1000).toFixed(1)}s
                          </span>
                        </div>
                        {(Boolean(genProgress.aiCount) || Boolean(genProgress.vocabCount)) && (
                          <div className="text-[10px] font-semibold text-[#475569]">
                            {genProgress.aiCount || 0} AI comprehension · {genProgress.vocabCount || 0}{' '}
                            chapter vocabulary, synonyms, antonyms &amp; cloze
                          </div>
                        )}
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                          <div
                            className="h-full rounded-full bg-[#D4A017] transition-all"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round((genProgress.saved / Math.max(1, genProgress.target)) * 100)
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {selectedNovel.chapters.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    No chapters uploaded yet for "{selectedNovel.title}". Upload Chapter 1 above!
                  </p>
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {selectedNovel.chapters.map((ch) => {
                      const chQCount = novelQuestionCounts.byChapter.get(String(ch.chapterNumber)) || 0;
                      const isGenThis = generatingQs && generatingChapterId === ch.id;
                      return (
                        <div
                          key={ch.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-[#0B1F3A] px-2 py-0.5 text-[11px] font-bold text-[#FDE047]">
                                Ch. {ch.chapterNumber}
                              </span>
                              <span className="text-sm font-bold text-[#0B1F3A] truncate">
                                {ch.title}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  ch.status === 'published'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {ch.status}
                              </span>
                              {chQCount > 0 && (
                                <span className="rounded bg-[#EEF2F7] border border-[#CBD5E1] px-1.5 py-0.5 text-[10px] font-bold text-[#0B1F3A]">
                                  {chQCount} Qs
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#64748B]">
                              {ch.wordCount.toLocaleString()} words
                              {ch.sourceFileName ? ` · Source: ${ch.sourceFileName}` : ''}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={generatingQs}
                              onClick={() => void handleGenerateForSingleChapter(ch)}
                              className="inline-flex items-center gap-1 rounded border border-[#D4A017] bg-[#FFFBEB] px-2.5 py-1 text-xs font-bold text-[#0B1F3A] hover:bg-[#FEF3C7] disabled:opacity-50"
                            >
                              {isGenThis ? (
                                <Loader2 className="h-3 w-3 animate-spin text-[#B45309]" />
                              ) : (
                                <Sparkles className="h-3 w-3 text-[#B45309]" />
                              )}
                              {isGenThis ? 'Generating…' : `AI ${genPerChapterTarget} Qs`}
                            </button>
                            <button
                              type="button"
                              disabled={loadingChapterId === ch.id}
                              onClick={() => void handleEditChapter(ch)}
                              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2.5 py-1 text-xs font-bold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                            >
                              {loadingChapterId === ch.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Pencil className="h-3 w-3" />
                              )}
                            Edit
                          </button>
                          {confirmDeleteChapterId === ch.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleDeleteChapter(ch)}
                                className="rounded bg-red-600 px-2 py-1 text-xs font-bold text-white"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteChapterId(null)}
                                className="text-xs font-semibold text-[#475569]"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteChapterId(ch.id)}
                              className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-xs font-bold text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3 w-3" /> Delete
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
          )}
        </div>
      )}
    </div>
  );
}
