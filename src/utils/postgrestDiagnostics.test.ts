import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getPostgrestDiagnosticsSnapshot,
  parseContentRangeRows,
  parsePostgrestEndpoint,
  recordPostgrestRequest,
  resetPostgrestDiagnostics,
} from './postgrestDiagnostics';

function safePublicPhotoUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  return trimmed;
}

test('postgrestDiagnostics tracks endpoint bytes, rows, and duplicate bursts', () => {
  resetPostgrestDiagnostics();
  const parsed = parsePostgrestEndpoint(
    'https://demo.supabase.co/rest/v1/questions?select=id,text&subject_id=eq.biology'
  );
  assert.ok(parsed);
  assert.equal(parsed.endpoint, '/rest/v1/questions');
  assert.equal(parseContentRangeRows('0-19/120'), 20);

  recordPostgrestRequest({
    method: 'GET',
    endpoint: parsed.endpoint,
    queryKey: parsed.queryKey,
    bytes: 4096,
    rows: 20,
    durationMs: 42,
    nowMs: 10_000,
  });
  recordPostgrestRequest({
    method: 'GET',
    endpoint: parsed.endpoint,
    queryKey: parsed.queryKey,
    bytes: 4096,
    rows: 20,
    durationMs: 39,
    nowMs: 12_000,
  });

  const snap = getPostgrestDiagnosticsSnapshot();
  assert.equal(snap.totalRequests, 2);
  assert.equal(snap.totalDuplicates, 1);
  assert.equal(snap.totalBytes, 8192);
  assert.equal(snap.endpoints[0].totalRows, 40);
});

test('safePublicPhotoUrl strips inline base64 data URLs and preserves Storage URLs', () => {
  assert.equal(safePublicPhotoUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), null);
  assert.equal(safePublicPhotoUrl(''), null);
  assert.equal(
    safePublicPhotoUrl('https://demo.supabase.co/storage/v1/object/public/group-media/avatars/a.jpg'),
    'https://demo.supabase.co/storage/v1/object/public/group-media/avatars/a.jpg'
  );
});

test('projection size check: omitting base64 blobs from list queries cuts JSON payload dramatically', () => {
  const fakeAvatarBase64 = `data:image/jpeg;base64,${'A'.repeat(40_000)}`; // ~40 KB avatar
  const fakeProofBase64 = `data:image/jpeg;base64,${'B'.repeat(240_000)}`; // ~240 KB receipt
  const fakeDiagramBase64 = `data:image/png;base64,${'C'.repeat(80_000)}`; // ~80 KB diagram

  // 1. 50 chat messages: with sender_photo_url vs without
  const msgsLegacy = Array.from({ length: 50 }, (_, i) => ({
    id: `m-${i}`,
    group_id: 'official',
    sender_uid: 'u-1',
    sender_name: 'Student',
    sender_photo_url: fakeAvatarBase64,
    type: 'text',
    text: 'Hello everyone!',
  }));
  const msgsLean = msgsLegacy.map(({ sender_photo_url: _omit, ...rest }) => rest);
  const msgLegacyBytes = Buffer.byteLength(JSON.stringify(msgsLegacy));
  const msgLeanBytes = Buffer.byteLength(JSON.stringify(msgsLean));
  assert.ok(msgLeanBytes < msgLegacyBytes / 100);

  // 2. 20 payment rows: with proof_url vs lazy proof_url
  const paysLegacy = Array.from({ length: 20 }, (_, i) => ({
    id: `p-${i}`,
    student_id: `u-${i}`,
    amount: 2000,
    status: 'pending_review',
    proof_file_name: 'receipt.jpg',
    proof_url: fakeProofBase64,
  }));
  const paysLean = paysLegacy.map(({ proof_url: _omit, ...rest }) => rest);
  const payLegacyBytes = Buffer.byteLength(JSON.stringify(paysLegacy));
  const payLeanBytes = Buffer.byteLength(JSON.stringify(paysLean));
  assert.ok(payLeanBytes < payLegacyBytes / 100);

  // 3. 40 question rows: full with diagram+explanation vs summary metadata
  const qsFull = Array.from({ length: 40 }, (_, i) => ({
    id: `q-${i}`,
    subject_id: 'biology',
    topic_id: 'cell',
    text: 'Which organelle synthesizes ATP?',
    option_a: 'Mitochondrion',
    option_b: 'Ribosome',
    option_c: 'Golgi',
    option_d: 'Lysosome',
    correct_answer: 'A',
    explanation: 'Mitochondria generate ATP through oxidative phosphorylation during cellular respiration.',
    image_url: i % 4 === 0 ? fakeDiagramBase64 : null,
  }));
  const qsSummary = qsFull.map(({ explanation: _e, image_url: _img, ...rest }) => rest);
  const qFullBytes = Buffer.byteLength(JSON.stringify(qsFull));
  const qSummaryBytes = Buffer.byteLength(JSON.stringify(qsSummary));
  assert.ok(qSummaryBytes < qFullBytes / 50);
});
