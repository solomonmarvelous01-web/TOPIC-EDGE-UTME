/**
 * Production-safe client logger with:
 * - dev-only debug/info output
 * - 30-second duplicate suppression for repeated warn/error bursts
 * - automatic redaction of tokens, emails, and inline base64 data URLs
 */

const DEDUPE_WINDOW_MS = 30_000;
const lastLoggedAt = new Map<string, number>();

export function sanitizeLogMessage(input: unknown): string {
  const raw =
    input instanceof Error
      ? input.message
      : typeof input === 'string'
        ? input
        : (() => {
            try {
              return JSON.stringify(input);
            } catch {
              return String(input);
            }
          })();

  return raw
    // Redact inline base64 payloads so large images/PDFs never flood logs
    .replace(/data:[a-zA-Z0-9/+.-]+;base64,[A-Za-z0-9+/=]+/g, '[redacted-data-url]')
    // Redact Bearer tokens / JWT-like strings
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g, '[redacted-jwt]')
    // Redact email addresses
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]')
    .slice(0, 320);
}

function shouldEmit(level: string, key: string, nowMs = Date.now()): boolean {
  const fullKey = `${level}:${key}`;
  const prev = lastLoggedAt.get(fullKey) ?? 0;
  if (prev > 0 && nowMs - prev < DEDUPE_WINDOW_MS) {
    return false;
  }
  lastLoggedAt.set(fullKey, nowMs);
  if (lastLoggedAt.size > 150) {
    const cutoff = nowMs - DEDUPE_WINDOW_MS * 2;
    for (const [k, ts] of lastLoggedAt.entries()) {
      if (ts < cutoff) lastLoggedAt.delete(k);
    }
  }
  return true;
}

export function resetAppLoggerDedupe(): void {
  lastLoggedAt.clear();
}

export const appLogger = {
  debug(scope: string, message: unknown): void {
    if (typeof import.meta !== 'undefined' && import.meta.env && !import.meta.env.DEV) return;
    console.debug(`[${scope}] ${sanitizeLogMessage(message)}`);
  },
  warn(scope: string, message: unknown, nowMs?: number): boolean {
    const clean = sanitizeLogMessage(message);
    if (!shouldEmit('warn', `${scope}:${clean}`, nowMs)) return false;
    console.warn(`[${scope}] ${clean}`);
    return true;
  },
  error(scope: string, message: unknown, nowMs?: number): boolean {
    const clean = sanitizeLogMessage(message);
    if (!shouldEmit('error', `${scope}:${clean}`, nowMs)) return false;
    console.error(`[${scope}] ${clean}`);
    return true;
  },
};
