import { Question } from '../types';

const CACHE_KEY = 'topicedge_explanations_cache_v1';
const MAX_CACHED_ENTRIES = 500;

let memoryCache: Record<string, string> | null = null;
const inflightRequests = new Map<string, Promise<string>>();

function readStorageCache(): Record<string, string> {
  if (memoryCache) return memoryCache;
  const loaded: Record<string, string> = {};
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof v === 'string' && v.trim()) {
              loaded[k] = v.trim();
            }
          }
        }
      }
    }
  } catch {
    // Ignore storage access or parse errors
  }
  memoryCache = loaded;
  return loaded;
}

function persistStorageCache(cache: Record<string, string>) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const entries = Object.entries(cache);
    const trimmed =
      entries.length > MAX_CACHED_ENTRIES
        ? Object.fromEntries(entries.slice(entries.length - MAX_CACHED_ENTRIES))
        : cache;
    memoryCache = trimmed;
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore quota errors
  }
}

export function loadAllCachedExplanations(): Record<string, string> {
  return { ...readStorageCache() };
}

export function getCachedExplanation(questionId: string): string | null {
  const cache = readStorageCache();
  return cache[questionId] || null;
}

export function saveCachedExplanation(questionId: string, explanation: string) {
  const trimmed = explanation.trim();
  if (!questionId || !trimmed) return;
  const cache = readStorageCache();
  cache[questionId] = trimmed;
  persistStorageCache(cache);
}

export function saveCachedExplanations(map: Record<string, string>) {
  const entries = Object.entries(map).filter(([k, v]) => Boolean(k) && Boolean(v?.trim()));
  if (entries.length === 0) return;
  const cache = readStorageCache();
  for (const [k, v] of entries) {
    cache[k] = v.trim();
  }
  persistStorageCache(cache);
}

export async function warmExplanationCacheFromServer(
  questionIds: string[]
): Promise<Record<string, string>> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return {};
  const cache = readStorageCache();
  const missing = Array.from(new Set(questionIds.filter((id) => id && !cache[id]))).slice(0, 60);
  if (missing.length === 0) return {};

  try {
    const resp = await fetch('/api/ai/explain-cache', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionIds: missing }),
    });
    if (!resp.ok) return {};
    const data = (await resp.json().catch(() => ({}))) as {
      explanations?: Record<string, string>;
    };
    const found = data.explanations && typeof data.explanations === 'object' ? data.explanations : {};
    if (Object.keys(found).length > 0) {
      saveCachedExplanations(found);
    }
    return found;
  } catch {
    return {};
  }
}

export async function fetchShortExplanation(q: Question): Promise<string> {
  const existing = getCachedExplanation(q.id);
  if (existing) return existing;

  const inflight = inflightRequests.get(q.id);
  if (inflight) return inflight;

  const reqPromise = (async () => {
    const resp = await fetch('/api/ai/explain-question', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        questionId: q.id,
        subjectId: q.subjectId,
        text: q.text,
        options: q.options,
        correctAnswer: q.correctAnswer,
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      explanation?: string;
      error?: string;
    };
    if (!resp.ok || !data?.explanation) {
      throw new Error(data?.error || 'Could not load the short reason right now.');
    }
    const text = String(data.explanation).trim();
    saveCachedExplanation(q.id, text);
    return text;
  })();

  inflightRequests.set(q.id, reqPromise);
  try {
    return await reqPromise;
  } finally {
    inflightRequests.delete(q.id);
  }
}
