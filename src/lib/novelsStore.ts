// Unified JAMB Novels persistence layer:
// 1. Supabase Cloud (public.jamb_novels & public.jamb_novel_chapters) — permanent live website truth across GitHub/Vercel/Chrome/phones
// 2. Firebase Firestore (/jamb_novels & /jamb_novels/{novelId}/chapters) — dual cloud mirror across restarts & devices
// 3. IndexedDB + localStorage — zero-data-loss local backup & instant loading offline
// 4. Express server API (/api/novels) — merged seamlessly so server disk and cloud stay in sync

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, isBootstrappedAdminEmail } from './firebase';
import {
  isSupabaseConfigured,
  supabaseDeleteJambNovel,
  supabaseDeleteJambNovelChapter,
  supabaseFetchJambNovelChapter,
  supabaseFetchJambNovels,
  supabaseUpsertJambNovel,
  supabaseUpsertJambNovelChapter,
  supabaseUpsertJambNovelChaptersBatch,
} from './supabase';
import { JambNovel, JambNovelChapter, JambNovelChapterMeta, JambNovelStatus } from '../types';

const LS_NOVELS_KEY = 'topicedge_jamb_novels_meta_v1';
const IDB_NAME = 'topicedge_jamb_novels_db';
const IDB_VERSION = 1;
const IDB_NOVELS_STORE = 'novels';
const IDB_CHAPTERS_STORE = 'chapters';

function sanitizeId(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  return cleaned || `id-${Date.now()}`;
}

function isFirestoreAdminSignedIn(): boolean {
  const u = auth.currentUser;
  return Boolean(u && isBootstrappedAdminEmail(u.email, u.emailVerified));
}

function openNovelsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_NOVELS_STORE)) {
          database.createObjectStore(IDB_NOVELS_STORE, { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains(IDB_CHAPTERS_STORE)) {
          database.createObjectStore(IDB_CHAPTERS_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function chapterKey(novelId: string, chapterId: string): string {
  return `${novelId}__${chapterId}`;
}

function readLocalNovelsLs(): JambNovel[] {
  try {
    const raw = localStorage.getItem(LS_NOVELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as JambNovel[]) : [];
  } catch {
    return [];
  }
}

function writeLocalNovelsLs(novels: JambNovel[]): void {
  try {
    localStorage.setItem(LS_NOVELS_KEY, JSON.stringify(novels));
  } catch {
    // If cover data URLs blow localStorage quota, store metadata without oversized covers
    try {
      const slim = novels.map((n) =>
        n.coverUrl && n.coverUrl.length > 25_000 ? { ...n, coverUrl: '' } : n
      );
      localStorage.setItem(LS_NOVELS_KEY, JSON.stringify(slim));
    } catch {
      // ignore quota failures — IndexedDB holds the full backup
    }
  }
}

async function readLocalNovelsIdb(): Promise<JambNovel[]> {
  const database = await openNovelsDb();
  if (!database) return [];
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_NOVELS_STORE, 'readonly');
      const store = tx.objectStore(IDB_NOVELS_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as JambNovel[]) : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveLocalNovelsCache(novels: JambNovel[]): Promise<void> {
  writeLocalNovelsLs(novels);
  const database = await openNovelsDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_NOVELS_STORE, 'readwrite');
      const store = tx.objectStore(IDB_NOVELS_STORE);
      store.clear();
      for (const n of novels) {
        store.put(n);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveLocalNovel(novel: JambNovel): Promise<void> {
  const existing = await readLocalNovelsCache();
  const next = [novel, ...existing.filter((n) => n.id !== novel.id)];
  await saveLocalNovelsCache(next);
}

export async function removeLocalNovel(novelId: string): Promise<void> {
  const existing = await readLocalNovelsCache();
  await saveLocalNovelsCache(existing.filter((n) => n.id !== novelId));
  const database = await openNovelsDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_CHAPTERS_STORE, 'readwrite');
      const store = tx.objectStore(IDB_CHAPTERS_STORE);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const prefix = `${novelId}__`;
        for (const k of req.result || []) {
          if (String(k).startsWith(prefix)) {
            store.delete(k);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveLocalChapter(chapter: JambNovelChapter): Promise<void> {
  const database = await openNovelsDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_CHAPTERS_STORE, 'readwrite');
      tx.objectStore(IDB_CHAPTERS_STORE).put({
        key: chapterKey(chapter.novelId, chapter.id),
        chapter,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function removeLocalChapter(novelId: string, chapterId: string): Promise<void> {
  const database = await openNovelsDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_CHAPTERS_STORE, 'readwrite');
      tx.objectStore(IDB_CHAPTERS_STORE).delete(chapterKey(novelId, chapterId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function readLocalChapter(
  novelId: string,
  chapterId: string
): Promise<JambNovelChapter | null> {
  const database = await openNovelsDb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_CHAPTERS_STORE, 'readonly');
      const req = tx.objectStore(IDB_CHAPTERS_STORE).get(chapterKey(novelId, chapterId));
      req.onsuccess = () => resolve(req.result?.chapter ? (req.result.chapter as JambNovelChapter) : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readLocalNovelsCache(): Promise<JambNovel[]> {
  const fromIdb = await readLocalNovelsIdb();
  const fromLs = readLocalNovelsLs();
  return mergeNovelLists([fromIdb, fromLs]);
}

function normalizeNovelForFirestore(novel: JambNovel): Record<string, unknown> {
  const id = sanitizeId(novel.id);
  const rawCover = String(novel.coverUrl || '');
  let safeCover = '';
  if (
    rawCover === '' ||
    (rawCover.length <= 150_000 && /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawCover)) ||
    (rawCover.length <= 200 && /^\/api\/novels\/cover\/[a-zA-Z0-9._-]+$/.test(rawCover)) ||
    (rawCover.length <= 500 && rawCover.startsWith('https://'))
  ) {
    safeCover = rawCover;
  }

  const chapters: JambNovelChapterMeta[] = (Array.isArray(novel.chapters) ? novel.chapters : [])
    .slice(0, 200)
    .map((c) => {
      const entry: JambNovelChapterMeta = {
        id: sanitizeId(c.id),
        novelId: id,
        chapterNumber: Math.max(1, Math.min(500, Math.round(Number(c.chapterNumber) || 1))),
        title: String(c.title || `Chapter ${c.chapterNumber || 1}`).trim().slice(0, 200),
        summary: String(c.summary || '').trim().slice(0, 1500),
        wordCount: Math.max(0, Math.min(500_000, Math.round(Number(c.wordCount) || 0))),
        status: c.status === 'draft' ? 'draft' : 'published',
        createdAt: Number(c.createdAt) || Date.now(),
        updatedAt: Number(c.updatedAt) || Date.now(),
      };
      if (c.sourceFileName) {
        entry.sourceFileName = String(c.sourceFileName).slice(0, 200);
      }
      return entry;
    });

  return {
    id,
    title: String(novel.title || 'Untitled Novel').trim().slice(0, 160),
    author: String(novel.author || '').trim().slice(0, 120),
    examYear: String(novel.examYear || '').trim().slice(0, 40),
    description: String(novel.description || '').trim().slice(0, 2000),
    coverUrl: safeCover,
    status: (novel.status === 'draft' ? 'draft' : 'published') as JambNovelStatus,
    chapters,
    createdAt: Number(novel.createdAt) || Date.now(),
    updatedAt: Number(novel.updatedAt) || Date.now(),
  };
}

function normalizeChapterForFirestore(chapter: JambNovelChapter): Record<string, unknown> {
  const novelId = sanitizeId(chapter.novelId);
  const id = sanitizeId(chapter.id);
  const out: Record<string, unknown> = {
    id,
    novelId,
    chapterNumber: Math.max(1, Math.min(500, Math.round(Number(chapter.chapterNumber) || 1))),
    title: String(chapter.title || `Chapter ${chapter.chapterNumber || 1}`).trim().slice(0, 200),
    summary: String(chapter.summary || '').trim().slice(0, 1500),
    wordCount: Math.max(0, Math.min(500_000, Math.round(Number(chapter.wordCount) || 0))),
    status: chapter.status === 'draft' ? 'draft' : 'published',
    content: String(chapter.content || '').slice(0, 900_000),
    createdAt: Number(chapter.createdAt) || Date.now(),
    updatedAt: Number(chapter.updatedAt) || Date.now(),
  };
  if (chapter.sourceFileName) {
    out.sourceFileName = String(chapter.sourceFileName).slice(0, 200);
  }
  return out;
}

export async function syncNovelToFirestore(novel: JambNovel): Promise<{ ok: boolean; error?: string }> {
  if (!isFirestoreAdminSignedIn()) return { ok: false, error: 'not-admin-firebase' };
  try {
    const clean = normalizeNovelForFirestore(novel);
    await setDoc(doc(db, 'jamb_novels', String(clean.id)), clean);
    return { ok: true };
  } catch (err) {
    console.warn('Firestore novel save failed:', err instanceof Error ? err.message : err);
    return { ok: false, error: err instanceof Error ? err.message : 'Firestore save error' };
  }
}

export async function syncChapterToFirestore(
  chapter: JambNovelChapter,
  updatedNovel: JambNovel
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirestoreAdminSignedIn()) return { ok: false, error: 'not-admin-firebase' };
  try {
    const cleanNovel = normalizeNovelForFirestore(updatedNovel);
    const cleanCh = normalizeChapterForFirestore(chapter);
    const batch = writeBatch(db);
    batch.set(doc(db, 'jamb_novels', String(cleanNovel.id)), cleanNovel);
    batch.set(
      doc(db, 'jamb_novels', String(cleanNovel.id), 'chapters', String(cleanCh.id)),
      cleanCh
    );
    await batch.commit();
    return { ok: true };
  } catch (err) {
    console.warn('Firestore chapter save failed:', err instanceof Error ? err.message : err);
    return { ok: false, error: err instanceof Error ? err.message : 'Firestore chapter save error' };
  }
}

export async function syncChaptersBatchToFirestore(
  chapters: JambNovelChapter[],
  updatedNovel: JambNovel
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirestoreAdminSignedIn()) return { ok: false, error: 'not-admin-firebase' };
  try {
    const cleanNovel = normalizeNovelForFirestore(updatedNovel);
    // Commit novel metadata first so Master Gate passes cleanly on subcollection writes
    await setDoc(doc(db, 'jamb_novels', String(cleanNovel.id)), cleanNovel);
    // Firestore batch supports up to 500 ops; chunk safely at 40 per batch to keep payload fast
    const CHUNK = 40;
    for (let i = 0; i < chapters.length; i += CHUNK) {
      const slice = chapters.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const ch of slice) {
        const cleanCh = normalizeChapterForFirestore(ch);
        batch.set(
          doc(db, 'jamb_novels', String(cleanNovel.id), 'chapters', String(cleanCh.id)),
          cleanCh
        );
      }
      await batch.commit();
    }
    return { ok: true };
  } catch (err) {
    console.warn('Firestore chapters batch save failed:', err instanceof Error ? err.message : err);
    return { ok: false, error: err instanceof Error ? err.message : 'Firestore batch error' };
  }
}

export async function deleteNovelFromFirestore(novelId: string, chapterIds: string[]): Promise<boolean> {
  if (!isFirestoreAdminSignedIn()) return false;
  try {
    const safeNovelId = sanitizeId(novelId);
    const batch = writeBatch(db);
    for (const cid of chapterIds) {
      batch.delete(doc(db, 'jamb_novels', safeNovelId, 'chapters', sanitizeId(cid)));
    }
    batch.delete(doc(db, 'jamb_novels', safeNovelId));
    await batch.commit();
    return true;
  } catch (err) {
    console.warn('Firestore novel delete failed:', err instanceof Error ? err.message : err);
    try {
      await deleteDoc(doc(db, 'jamb_novels', sanitizeId(novelId)));
      return true;
    } catch {
      return false;
    }
  }
}

export async function deleteChapterFromFirestore(
  novelId: string,
  chapterId: string,
  updatedNovel: JambNovel
): Promise<boolean> {
  if (!isFirestoreAdminSignedIn()) return false;
  try {
    const safeNovelId = sanitizeId(novelId);
    const cleanNovel = normalizeNovelForFirestore(updatedNovel);
    const batch = writeBatch(db);
    batch.delete(doc(db, 'jamb_novels', safeNovelId, 'chapters', sanitizeId(chapterId)));
    batch.set(doc(db, 'jamb_novels', safeNovelId), cleanNovel);
    await batch.commit();
    return true;
  } catch (err) {
    console.warn('Firestore chapter delete failed:', err instanceof Error ? err.message : err);
    return false;
  }
}

function isPortableCoverUrl(url?: string): boolean {
  const val = String(url || '').trim();
  return val.startsWith('data:image/') || val.startsWith('https://');
}

function mergeNovelLists(lists: JambNovel[][]): JambNovel[] {
  const byId = new Map<string, JambNovel>();
  for (const list of lists) {
    for (const n of list) {
      if (!n || !n.id) continue;
      const existing = byId.get(n.id);
      if (!existing) {
        byId.set(n.id, {
          ...n,
          chapters: Array.isArray(n.chapters)
            ? [...n.chapters].sort((a, b) => a.chapterNumber - b.chapterNumber)
            : [],
        });
        continue;
      }
      const existingCount = Array.isArray(existing.chapters) ? existing.chapters.length : 0;
      const nextCount = Array.isArray(n.chapters) ? n.chapters.length : 0;
      const chooseNext =
        nextCount > existingCount ||
        (nextCount === existingCount && (Number(n.updatedAt) || 0) >= (Number(existing.updatedAt) || 0));
      const winner = chooseNext ? n : existing;
      const loser = chooseNext ? existing : n;
      const bestCover = isPortableCoverUrl(winner.coverUrl)
        ? winner.coverUrl
        : isPortableCoverUrl(loser.coverUrl)
        ? loser.coverUrl
        : winner.coverUrl || loser.coverUrl || '';
      byId.set(n.id, {
        ...winner,
        coverUrl: bestCover,
        description: winner.description || loser.description || '',
        author: winner.author || loser.author || '',
        examYear: winner.examYear || loser.examYear || '',
        chapters: (Array.isArray(winner.chapters) ? [...winner.chapters] : []).sort(
          (a, b) => a.chapterNumber - b.chapterNumber
        ),
      });
    }
  }
  return Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function fetchNovelsFromFirestore(includeDrafts: boolean): Promise<JambNovel[]> {
  try {
    const colRef = collection(db, 'jamb_novels');
    const q = includeDrafts && isFirestoreAdminSignedIn()
      ? query(colRef)
      : query(colRef, where('status', '==', 'published'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as JambNovel;
      return {
        ...data,
        id: data.id || d.id,
        chapters: Array.isArray(data.chapters) ? data.chapters : [],
      };
    });
  } catch (err) {
    console.warn('Firestore novels fetch skipped:', err instanceof Error ? err.message : err);
    return [];
  }
}

export interface CloudNovelSyncResult {
  ok: boolean;
  firestoreOk: boolean;
  supabaseOk: boolean;
  supabaseTableMissing: boolean;
  error?: string;
}

export async function syncNovelToCloud(novel: JambNovel): Promise<CloudNovelSyncResult> {
  const [fsRes, sbRes] = await Promise.all([
    syncNovelToFirestore(novel),
    isSupabaseConfigured
      ? supabaseUpsertJambNovel(novel)
      : Promise.resolve({ ok: false, tableMissing: false, error: 'supabase-not-configured' }),
  ]);
  return {
    ok: fsRes.ok || sbRes.ok,
    firestoreOk: fsRes.ok,
    supabaseOk: sbRes.ok,
    supabaseTableMissing: Boolean(sbRes.tableMissing),
    error: !fsRes.ok && !sbRes.ok ? sbRes.error || fsRes.error : undefined,
  };
}

export async function syncChapterToCloud(
  chapter: JambNovelChapter,
  updatedNovel: JambNovel
): Promise<CloudNovelSyncResult> {
  const [fsRes, sbRes] = await Promise.all([
    syncChapterToFirestore(chapter, updatedNovel),
    isSupabaseConfigured
      ? supabaseUpsertJambNovelChapter(chapter, updatedNovel)
      : Promise.resolve({ ok: false, tableMissing: false, error: 'supabase-not-configured' }),
  ]);
  return {
    ok: fsRes.ok || sbRes.ok,
    firestoreOk: fsRes.ok,
    supabaseOk: sbRes.ok,
    supabaseTableMissing: Boolean(sbRes.tableMissing),
    error: !fsRes.ok && !sbRes.ok ? sbRes.error || fsRes.error : undefined,
  };
}

export async function syncChaptersBatchToCloud(
  chapters: JambNovelChapter[],
  updatedNovel: JambNovel
): Promise<CloudNovelSyncResult> {
  const [fsRes, sbRes] = await Promise.all([
    syncChaptersBatchToFirestore(chapters, updatedNovel),
    isSupabaseConfigured
      ? supabaseUpsertJambNovelChaptersBatch(chapters, updatedNovel)
      : Promise.resolve({ ok: false, tableMissing: false, error: 'supabase-not-configured' }),
  ]);
  return {
    ok: fsRes.ok || sbRes.ok,
    firestoreOk: fsRes.ok,
    supabaseOk: sbRes.ok,
    supabaseTableMissing: Boolean(sbRes.tableMissing),
    error: !fsRes.ok && !sbRes.ok ? sbRes.error || fsRes.error : undefined,
  };
}

export async function deleteNovelFromCloud(novelId: string, chapterIds: string[]): Promise<boolean> {
  const [fsOk, sbRes] = await Promise.all([
    deleteNovelFromFirestore(novelId, chapterIds),
    isSupabaseConfigured ? supabaseDeleteJambNovel(novelId) : Promise.resolve({ ok: false }),
  ]);
  return fsOk || sbRes.ok;
}

export async function deleteChapterFromCloud(
  novelId: string,
  chapterId: string,
  updatedNovel: JambNovel
): Promise<boolean> {
  const [fsOk, sbRes] = await Promise.all([
    deleteChapterFromFirestore(novelId, chapterId, updatedNovel),
    isSupabaseConfigured
      ? supabaseDeleteJambNovelChapter(novelId, chapterId, updatedNovel)
      : Promise.resolve({ ok: false }),
  ]);
  return fsOk || sbRes.ok;
}

export async function loadMergedNovels(options: {
  includeDrafts?: boolean;
  headers?: Record<string, string>;
}): Promise<{
  novels: JambNovel[];
  cloudCount: number;
  cloudChapterCount: number;
  supabaseCount: number;
  supabaseChapterCount: number;
  supabaseTableMissing: boolean;
  supabaseError?: string;
  serverCount: number;
  localCount: number;
}> {
  const includeDrafts = Boolean(options.includeDrafts);
  const url = includeDrafts ? '/api/novels?includeDrafts=1' : '/api/novels';

  const [localRes, cloudRes, supaRes, serverRes] = await Promise.allSettled([
    readLocalNovelsCache(),
    fetchNovelsFromFirestore(includeDrafts),
    isSupabaseConfigured
      ? supabaseFetchJambNovels(includeDrafts)
      : Promise.resolve({ novels: [] as JambNovel[], tableMissing: false, error: undefined }),
    fetch(url, options.headers ? { headers: options.headers } : undefined).then(async (r) => {
      if (!r.ok) return [] as JambNovel[];
      const data = await r.json().catch(() => ({}));
      return Array.isArray(data.novels) ? (data.novels as JambNovel[]) : [];
    }),
  ]);

  const localList = localRes.status === 'fulfilled' ? localRes.value : [];
  const cloudList = cloudRes.status === 'fulfilled' ? cloudRes.value : [];
  const supaData =
    supaRes.status === 'fulfilled'
      ? supaRes.value
      : { novels: [] as JambNovel[], tableMissing: false, error: undefined };
  const supaList = supaData.novels;
  const serverList = serverRes.status === 'fulfilled' ? serverRes.value : [];

  const merged = mergeNovelLists([supaList, cloudList, serverList, localList])
    .filter((n) => (includeDrafts ? true : n.status === 'published'))
    .map((n) =>
      includeDrafts
        ? n
        : {
            ...n,
            chapters: (n.chapters || []).filter((c) => c.status === 'published'),
          }
    );

  if (merged.length > 0) {
    void saveLocalNovelsCache(merged);
  }

  const countChapters = (arr: JambNovel[]) =>
    arr.reduce((sum, n) => sum + (Array.isArray(n.chapters) ? n.chapters.length : 0), 0);

  return {
    novels: merged,
    cloudCount: cloudList.length,
    cloudChapterCount: countChapters(cloudList),
    supabaseCount: supaList.length,
    supabaseChapterCount: countChapters(supaList),
    supabaseTableMissing: Boolean(supaData.tableMissing),
    supabaseError: supaData.error,
    serverCount: serverList.length,
    localCount: localList.length,
  };
}

export async function loadNovelChapterContent(
  novelId: string,
  chapterId: string,
  headers?: Record<string, string>
): Promise<JambNovelChapter | null> {
  // 1) Try local IndexedDB cache first (instant 0ms!)
  const local = await readLocalChapter(novelId, chapterId);
  if (local && local.content && local.content.trim().length > 0) {
    return local;
  }

  // 2) Try Supabase Cloud (works everywhere including GitHub/Vercel/Chrome!)
  if (isSupabaseConfigured) {
    try {
      const sbCh = await supabaseFetchJambNovelChapter(novelId, chapterId);
      if (sbCh && sbCh.content && sbCh.content.trim().length > 0) {
        void saveLocalChapter(sbCh);
        return sbCh;
      }
    } catch {
      // fall through to Firestore
    }
  }

  // 3) Try Firebase Firestore (permanent dual cloud source across restarts & devices!)
  try {
    const snap = await getDoc(doc(db, 'jamb_novels', sanitizeId(novelId), 'chapters', sanitizeId(chapterId)));
    if (snap.exists()) {
      const ch = snap.data() as JambNovelChapter;
      if (ch && typeof ch.content === 'string') {
        void saveLocalChapter(ch);
        return ch;
      }
    }
  } catch (err) {
    console.warn('Firestore chapter fetch skipped:', err instanceof Error ? err.message : err);
  }

  // 4) Fallback to Express server API
  try {
    const resp = await fetch(
      `/api/novels/${encodeURIComponent(novelId)}/chapters/${encodeURIComponent(chapterId)}`,
      headers ? { headers } : undefined
    );
    if (resp.ok) {
      const data = await resp.json().catch(() => ({}));
      if (data.chapter) {
        const ch = data.chapter as JambNovelChapter;
        void saveLocalChapter(ch);
        return ch;
      }
    }
  } catch {
    // ignore
  }

  return null;
}

export async function loadAllLocalOrCloudChaptersForNovel(
  novel: JambNovel,
  headers?: Record<string, string>
): Promise<JambNovelChapter[]> {
  const ordered = [...(novel.chapters || [])].sort((a, b) => a.chapterNumber - b.chapterNumber);
  const results = await Promise.all(
    ordered.map((meta) => loadNovelChapterContent(novel.id, meta.id, headers))
  );
  return results.filter((c): c is JambNovelChapter => Boolean(c && c.content && c.content.trim().length >= 20));
}

export async function healNovelToFirestoreIfNeeded(
  novel: JambNovel,
  headers?: Record<string, string>
): Promise<boolean> {
  const res = await healNovelToCloudIfNeeded(novel, headers);
  return res.ok;
}

export async function healNovelToCloudIfNeeded(
  novel: JambNovel,
  headers?: Record<string, string>
): Promise<CloudNovelSyncResult & { chaptersSynced: number }> {
  const chapters = await loadAllLocalOrCloudChaptersForNovel(novel, headers);
  if (chapters.length > 0) {
    const res = await syncChaptersBatchToCloud(chapters, novel);
    return { ...res, chaptersSynced: chapters.length };
  }
  const res = await syncNovelToCloud(novel);
  return { ...res, chaptersSynced: 0 };
}

export const JAMB_NOVELS_SUPABASE_SQL = `create table if not exists public.jamb_novels (
  id text primary key,
  title text not null,
  author text not null default '',
  exam_year text not null default '',
  description text not null default '',
  cover_url text not null default '',
  status text not null default 'published' check (status in ('draft', 'published')),
  chapters_json jsonb not null default '[]'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);
create index if not exists idx_jamb_novels_status_updated on public.jamb_novels (status, updated_at desc);

create table if not exists public.jamb_novel_chapters (
  id text primary key,
  novel_id text not null references public.jamb_novels(id) on delete cascade,
  chapter_number integer not null default 1 check (chapter_number >= 1 and chapter_number <= 500),
  title text not null default '',
  summary text not null default '',
  content text not null default '',
  word_count integer not null default 0,
  source_file_name text not null default '',
  status text not null default 'published' check (status in ('draft', 'published')),
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);
create index if not exists idx_jamb_novel_chapters_novel_num on public.jamb_novel_chapters (novel_id, chapter_number asc);

alter table public.jamb_novels enable row level security;
alter table public.jamb_novel_chapters enable row level security;
drop policy if exists "jamb_novels_open_all" on public.jamb_novels;
create policy "jamb_novels_open_all" on public.jamb_novels for all using (true) with check (true);
drop policy if exists "jamb_novel_chapters_open_all" on public.jamb_novel_chapters;
create policy "jamb_novel_chapters_open_all" on public.jamb_novel_chapters for all using (true) with check (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.jamb_novels to anon, authenticated;
grant select, insert, update, delete on public.jamb_novel_chapters to anon, authenticated;

do $$
begin
  begin
    alter publication supabase_realtime add table public.jamb_novels;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.jamb_novel_chapters;
  exception when duplicate_object then null;
  end;
end $$;

notify pgrst, 'reload schema';`;
