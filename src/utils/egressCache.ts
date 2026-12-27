/**
 * Lightweight client-side TTL cache, in-flight request deduplicator, and
 * exponential backoff helper designed to drastically cut redundant Supabase
 * egress without changing database schemas or risking stale admin updates.
 */

export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  updatedAt: number;
}

export class TtlCache<T> {
  private map = new Map<string, CacheEntry<T>>();
  private readonly defaultTtlMs: number;
  private readonly maxEntries: number;

  constructor(defaultTtlMs: number, maxEntries = 50) {
    this.defaultTtlMs = defaultTtlMs;
    this.maxEntries = maxEntries;
  }

  get(key: string): T | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (Date.now() >= entry.expiresAt) {
      this.map.delete(key);
      return undefined;
    }
    return entry.value;
  }

  getEntry(key: string): CacheEntry<T> | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (Date.now() >= entry.expiresAt) {
      this.map.delete(key);
      return undefined;
    }
    return entry;
  }

  set(key: string, value: T, ttlMs = this.defaultTtlMs): void {
    const now = Date.now();
    if (this.map.size >= this.maxEntries && !this.map.has(key)) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) this.map.delete(oldestKey);
    }
    this.map.set(key, {
      value,
      updatedAt: now,
      expiresAt: now + Math.max(1000, ttlMs),
    });
  }

  invalidate(key: string): void {
    this.map.delete(key);
  }

  invalidatePrefix(prefix: string): void {
    for (const k of this.map.keys()) {
      if (k.startsWith(prefix)) this.map.delete(k);
    }
  }

  clear(): void {
    this.map.clear();
  }
}

const inFlightRequests = new Map<string, Promise<unknown>>();

/**
 * Ensures concurrent identical requests share a single network call.
 */
export function dedupeInFlight<T>(key: string, factory: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = factory().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

export interface BackoffState {
  failures: number;
  nextAllowedAt: number;
}

export function createBackoffState(): BackoffState {
  return { failures: 0, nextAllowedAt: 0 };
}

export function canAttemptAfterBackoff(state: BackoffState): boolean {
  return Date.now() >= state.nextAllowedAt;
}

export function recordBackoffFailure(
  state: BackoffState,
  baseDelayMs = 5_000,
  maxDelayMs = 120_000
): number {
  state.failures += 1;
  const delay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, Math.min(state.failures - 1, 5)));
  state.nextAllowedAt = Date.now() + delay;
  return delay;
}

export function recordBackoffSuccess(state: BackoffState): void {
  state.failures = 0;
  state.nextAllowedAt = 0;
}

/**
 * Safe debouncer for realtime postgres_changes callbacks so bulk admin
 * imports/approvals trigger a single refresh instead of 50 rapid pulls.
 */
export function createDebouncedCallback(fn: () => void, delayMs = 600): {
  schedule: () => void;
  cancel: () => void;
} {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    schedule: () => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn();
      }, delayMs);
    },
    cancel: () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
