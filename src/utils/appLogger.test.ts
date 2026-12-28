import assert from 'node:assert/strict';
import test from 'node:test';
import { appLogger, resetAppLoggerDedupe, sanitizeLogMessage } from './appLogger';

test('sanitizeLogMessage redacts JWTs, bearer tokens, emails, and base64 URLs', () => {
  const sample =
    'Failed for student@example.com with Bearer secret_token_123 and eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc123def and data:image/png;base64,AAAA';
  const clean = sanitizeLogMessage(sample);
  assert.ok(!clean.includes('student@example.com'));
  assert.ok(!clean.includes('secret_token_123'));
  assert.ok(!clean.includes('eyJhbGciOi'));
  assert.ok(!clean.includes('AAAA'));
  assert.ok(clean.includes('[redacted-email]'));
  assert.ok(clean.includes('Bearer [redacted]'));
  assert.ok(clean.includes('[redacted-jwt]'));
  assert.ok(clean.includes('[redacted-data-url]'));
});

test('appLogger suppresses duplicate warnings within 30s and re-emits after window', () => {
  resetAppLoggerDedupe();
  const origWarn = console.warn;
  let emitted = 0;
  console.warn = () => {
    emitted += 1;
  };
  try {
    assert.equal(appLogger.warn('supabase', 'timeout', 1_000), true);
    assert.equal(appLogger.warn('supabase', 'timeout', 5_000), false);
    assert.equal(appLogger.warn('supabase', 'timeout', 29_999), false);
    assert.equal(appLogger.warn('supabase', 'timeout', 32_000), true);
    assert.equal(emitted, 2);
  } finally {
    console.warn = origWarn;
  }
});
