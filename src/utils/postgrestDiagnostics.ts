/**
 * Development-only PostgREST egress diagnostics.
 * Tracks table/endpoint, method, approximate row count, response byte size,
 * latency, and duplicate requests (identical method+path+query within 5s).
 * Never stores auth tokens, request headers, emails, or row payloads.
 */

export interface PostgrestStatEntry {
  key: string;
  method: string;
  endpoint: string;
  requests: number;
  duplicates: number;
  totalBytes: number;
  maxBytes: number;
  totalRows: number;
  totalMs: number;
}

export interface PostgrestDiagnosticsSnapshot {
  totalRequests: number;
  totalDuplicates: number;
  totalBytes: number;
  totalMB: number;
  endpoints: PostgrestStatEntry[];
}

const DUPLICATE_WINDOW_MS = 5_000;
const statsByKey = new Map<string, PostgrestStatEntry>();
const lastSeenByKey = new Map<string, number>();

export function parsePostgrestEndpoint(rawUrl: string): { endpoint: string; queryKey: string } | null {
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    if (!parsed.pathname.includes('/rest/v1/')) return null;
    const afterRest = parsed.pathname.split('/rest/v1/')[1] || '';
    const endpoint = afterRest.split('?')[0] || 'unknown';
    // Strip volatile timestamp cursors only for endpoint grouping, keep full query for duplicate detection
    return {
      endpoint: `/rest/v1/${endpoint}`,
      queryKey: `${parsed.pathname}${parsed.search}`,
    };
  } catch {
    return null;
  }
}

export function parseContentRangeRows(header: string | null): number {
  if (!header) return 0;
  // Format: "0-24/120" or "0-0/*" or "*/0"
  const m = header.match(/(\d+)-(\d+)\//);
  if (m) {
    const start = Number(m[1]);
    const end = Number(m[2]);
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
      return end - start + 1;
    }
  }
  return 0;
}

export function recordPostgrestRequest(entry: {
  method: string;
  endpoint: string;
  queryKey: string;
  bytes: number;
  rows: number;
  durationMs: number;
  nowMs?: number;
}): void {
  const now = entry.nowMs ?? Date.now();
  const dedupeKey = `${entry.method} ${entry.queryKey}`;
  const prevSeen = lastSeenByKey.get(dedupeKey) ?? 0;
  const isDuplicate = prevSeen > 0 && now - prevSeen <= DUPLICATE_WINDOW_MS;
  lastSeenByKey.set(dedupeKey, now);

  // Bound map size in long dev sessions
  if (lastSeenByKey.size > 400) {
    const cutoff = now - DUPLICATE_WINDOW_MS * 2;
    for (const [k, ts] of lastSeenByKey.entries()) {
      if (ts < cutoff) lastSeenByKey.delete(k);
    }
  }

  const statKey = `${entry.method} ${entry.endpoint}`;
  const existing = statsByKey.get(statKey);
  if (existing) {
    existing.requests += 1;
    if (isDuplicate) existing.duplicates += 1;
    existing.totalBytes += entry.bytes;
    if (entry.bytes > existing.maxBytes) existing.maxBytes = entry.bytes;
    existing.totalRows += entry.rows;
    existing.totalMs += entry.durationMs;
  } else {
    statsByKey.set(statKey, {
      key: statKey,
      method: entry.method,
      endpoint: entry.endpoint,
      requests: 1,
      duplicates: isDuplicate ? 1 : 0,
      totalBytes: entry.bytes,
      maxBytes: entry.bytes,
      totalRows: entry.rows,
      totalMs: entry.durationMs,
    });
  }
}

export function getPostgrestDiagnosticsSnapshot(): PostgrestDiagnosticsSnapshot {
  const endpoints = Array.from(statsByKey.values()).sort((a, b) => b.totalBytes - a.totalBytes);
  let totalRequests = 0;
  let totalDuplicates = 0;
  let totalBytes = 0;
  for (const e of endpoints) {
    totalRequests += e.requests;
    totalDuplicates += e.duplicates;
    totalBytes += e.totalBytes;
  }
  return {
    totalRequests,
    totalDuplicates,
    totalBytes,
    totalMB: Number((totalBytes / (1024 * 1024)).toFixed(3)),
    endpoints,
  };
}

export function resetPostgrestDiagnostics(): void {
  statsByKey.clear();
  lastSeenByKey.clear();
}

export function createTrackedPostgrestFetch(
  baseFetch: typeof fetch,
  enabled: boolean
): typeof fetch {
  if (!enabled) return baseFetch;

  if (typeof window !== 'undefined') {
    const w = window as unknown as Record<string, unknown>;
    w.__TOPICEDGE_POSTGREST_DIAG__ = {
      snapshot: getPostgrestDiagnosticsSnapshot,
      reset: resetPostgrestDiagnostics,
      table: () => getPostgrestDiagnosticsSnapshot().endpoints,
    };
  }

  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const parsed = parsePostgrestEndpoint(rawUrl);
    if (!parsed) {
      return baseFetch(input, init);
    }

    const method = (
      init?.method ||
      (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET')
    ).toUpperCase();
    const startMs = Date.now();
    const res = await baseFetch(input, init);
    const durationMs = Math.max(0, Date.now() - startMs);

    try {
      const contentLength = Number(res.headers.get('content-length') || 0);
      const headerRows = parseContentRangeRows(res.headers.get('content-range'));
      let bytes = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 0;
      let rows = headerRows;

      if (bytes === 0 || rows === 0) {
        // Clone only in dev diagnostics to measure exact JSON byte length without consuming body
        const clone = res.clone();
        const text = await clone.text();
        if (bytes === 0) {
          bytes = new TextEncoder().encode(text).byteLength;
        }
        if (rows === 0 && text.startsWith('[')) {
          try {
            const arr = JSON.parse(text);
            if (Array.isArray(arr)) rows = arr.length;
          } catch {
            // ignore non-JSON responses
          }
        }
      }

      recordPostgrestRequest({
        method,
        endpoint: parsed.endpoint,
        queryKey: parsed.queryKey,
        bytes,
        rows,
        durationMs,
      });
    } catch {
      // Never break app requests due to diagnostics measurement
    }

    return res;
  };
}
