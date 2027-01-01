import 'dotenv/config';
import express, { Request, Response } from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { extractText } from 'unpdf';
import { WebSocketServer, WebSocket } from 'ws';
import { checkPureEnglishText } from './src/utils/englishModeration';
import { buildWinnerSpeechScript } from './src/utils/competitionLogic';
import {
  buildQuestionDedupeKey,
  detectHighestQuestionNumber,
  parsePlainQuestionsFast,
  parsePlainQuestionsFastDetailed,
  splitTextIntoQuestionChunks,
} from './src/utils/fastQuestionParser';
import {
  ChapterMarker,
  countWords,
  sliceTextByExactMarkers,
  splitNovelIntoChaptersVerbatim,
} from './src/utils/novelChapterSplitter';
import {
  InstantChapterInput,
  NovelQuestionItem,
  generateInstantNovelQuestions,
} from './src/utils/novelInstantQuestionEngine';

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const ROOT_DIR = process.cwd();
const PROOFS_DIR = path.resolve(ROOT_DIR, 'data', 'proofs');
const VOICE_DIR = path.resolve(ROOT_DIR, 'data', 'voice');
const NOVEL_COVERS_DIR = path.resolve(ROOT_DIR, 'data', 'novel_covers');
const NOVEL_CHAPTERS_DIR = path.resolve(ROOT_DIR, 'data', 'novel_chapters');
const NOVELS_META_FILE = path.resolve(ROOT_DIR, 'data', 'jamb_novels.json');

fs.mkdirSync(PROOFS_DIR, { recursive: true });
fs.mkdirSync(VOICE_DIR, { recursive: true });
fs.mkdirSync(NOVEL_COVERS_DIR, { recursive: true });
fs.mkdirSync(NOVEL_CHAPTERS_DIR, { recursive: true });

const OWNER_ADMIN_EMAIL = 'solomonmarvelous01@gmail.com';
let firebaseWebApiKey = '';
let firebaseProjectId = '';
let firebaseDatabaseId = '(default)';
try {
  const fbRaw = fs.readFileSync(path.resolve(ROOT_DIR, 'firebase-applet-config.json'), 'utf8');
  const fbCfg = JSON.parse(fbRaw) as {
    apiKey?: string;
    projectId?: string;
    firestoreDatabaseId?: string;
  };
  firebaseWebApiKey = String(fbCfg.apiKey || '');
  firebaseProjectId = String(fbCfg.projectId || '');
  firebaseDatabaseId = String(fbCfg.firestoreDatabaseId || '(default)');
} catch {
  firebaseWebApiKey = '';
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(rawToken: string): Promise<VerifiedFirebaseUser | null> {
  if (!firebaseWebApiKey) return null;
  const idToken = String(rawToken || '').trim();
  if (!idToken) return null;
  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) return null;
    const data = (await lookupRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId) return null;
    return {
      uid: String(u.localId),
      email: String(u.email || '').toLowerCase(),
      emailVerified: u.emailVerified === true,
    };
  } catch {
    return null;
  }
}

async function verifySignedInRequest(req: Request): Promise<VerifiedFirebaseUser | null> {
  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) return null;
  return verifyFirebaseIdToken(match[1]);
}

function readServerSupabaseEnv() {
  const url = String(
    process.env.SUPABASEURL ||
      process.env.VITESUPABASEURL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      ''
  )
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim()
    .replace(/\/+$/, '');
  const anonKey = String(
    process.env.SUPABASEKEY ||
      process.env.SUPABASEANONKEY ||
      process.env.VITESUPABASEANONKEY ||
      process.env.VITESUPABASEKEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ''
  )
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
  const normalizedUrl =
    url && !/^https?:\/\//i.test(url) && /^[a-z0-9-]+\.supabase\.co/i.test(url)
      ? `https://${url}`
      : url;
  return { url: normalizedUrl, anonKey };
}

async function verifySupabaseOwnerToken(rawToken: string): Promise<string | null> {
  const { url, anonKey } = readServerSupabaseEnv();
  if (!url || !anonKey || !rawToken) return null;
  try {
    const r = await fetch(`${url}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${rawToken}`,
      },
    });
    if (!r.ok) return null;
    const data = (await r.json()) as { email?: string; email_confirmed_at?: string };
    const email = String(data.email || '').toLowerCase();
    if (email === OWNER_ADMIN_EMAIL) {
      return email;
    }
    return null;
  } catch {
    return null;
  }
}

async function verifyOwnerAdminRequest(req: Request): Promise<string | null> {
  const u = await verifySignedInRequest(req);
  if (u && u.email === OWNER_ADMIN_EMAIL) {
    return u.email;
  }
  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (match?.[1]) {
    const sbOwner = await verifySupabaseOwnerToken(match[1]);
    if (sbOwner) return sbOwner;
  }
  const sbTokenHeader = String(req.headers['x-supabase-token'] || '').trim();
  if (sbTokenHeader) {
    const sbOwner = await verifySupabaseOwnerToken(sbTokenHeader);
    if (sbOwner) return sbOwner;
  }
  // If a valid HMAC-signed Admin session/PIN token was issued to the verified owner email,
  // allow owner-scoped operations like PDF/image parsing and AI tools.
  const pinToken = String(
    req.headers['x-admin-pin-token'] || req.headers['x-admin-session-token'] || ''
  ).trim();
  if (pinToken && verifyPinSessionToken(pinToken)) {
    return OWNER_ADMIN_EMAIL;
  }
  return null;
}

async function verifyGroupHostPermission(params: {
  groupId: string;
  idToken: string;
  user: VerifiedFirebaseUser;
}): Promise<boolean> {
  if (params.user.emailVerified && params.user.email === OWNER_ADMIN_EMAIL) {
    return true;
  }
  if (!firebaseProjectId || !/^[a-zA-Z0-9_-]+$/.test(params.groupId)) return false;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(firebaseDatabaseId)}/documents/study_groups/${encodeURIComponent(params.groupId)}`;
    const r = await fetch(url, {
      headers: { Authorization: `Bearer ${params.idToken}` },
    });
    if (!r.ok) return false;
    const doc = (await r.json()) as {
      fields?: {
        creatorUid?: { stringValue?: string };
        status?: { stringValue?: string };
      };
    };
    const creatorUid = doc.fields?.creatorUid?.stringValue || '';
    const status = doc.fields?.status?.stringValue || '';
    return status === 'approved' && creatorUid === params.user.uid;
  } catch {
    return false;
  }
}

async function verifyGroupAccessPermission(params: {
  groupId: string;
  idToken: string;
  user: VerifiedFirebaseUser;
}): Promise<boolean> {
  if (params.user.emailVerified && params.user.email === OWNER_ADMIN_EMAIL) {
    return true;
  }
  if (!firebaseProjectId || !/^[a-zA-Z0-9_-]+$/.test(params.groupId)) return false;
  try {
    const groupUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(firebaseDatabaseId)}/documents/study_groups/${encodeURIComponent(params.groupId)}`;
    const gr = await fetch(groupUrl, {
      headers: { Authorization: `Bearer ${params.idToken}` },
    });
    if (!gr.ok) return false;
    const gDoc = (await gr.json()) as {
      fields?: {
        creatorUid?: { stringValue?: string };
        status?: { stringValue?: string };
      };
    };
    if (gDoc.fields?.status?.stringValue !== 'approved') return false;
    if (gDoc.fields?.creatorUid?.stringValue === params.user.uid) return true;

    const memUrl = `${groupUrl}/members/${encodeURIComponent(params.user.uid)}`;
    const mr = await fetch(memUrl, {
      headers: { Authorization: `Bearer ${params.idToken}` },
    });
    if (!mr.ok) return false;
    const mDoc = (await mr.json()) as {
      fields?: { status?: { stringValue?: string } };
    };
    return mDoc.fields?.status?.stringValue === 'approved';
  } catch {
    return false;
  }
}

// 4-Digit Admin PIN security (scrypt hash + brute-force lockout + HMAC session token)
const ADMIN_PIN_FILE = path.resolve(ROOT_DIR, 'data', 'admin_pin.json');
const ADMIN_SESSION_SECRET_FILE = path.resolve(ROOT_DIR, 'data', 'admin_session.secret');
function loadOrCreateAdminSessionSecret(): string {
  if (process.env.ADMIN_SESSION_SECRET) return process.env.ADMIN_SESSION_SECRET;
  try {
    if (fs.existsSync(ADMIN_SESSION_SECRET_FILE)) {
      const saved = fs.readFileSync(ADMIN_SESSION_SECRET_FILE, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.mkdirSync(path.dirname(ADMIN_SESSION_SECRET_FILE), { recursive: true });
    fs.writeFileSync(ADMIN_SESSION_SECRET_FILE, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}
const ADMIN_SESSION_SECRET = loadOrCreateAdminSessionSecret();
const PIN_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours (in-memory only on client)
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 10 * 60 * 1000; // 10 minutes cooldown after 5 wrong tries

let pinFailedAttempts = 0;
let pinLockoutUntil = 0;

function isValidFourDigitPin(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{4}$/.test(pin);
}

function hashAdminPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyAdminPinHash(pin: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(pin, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyEnvPin(pin: string, envPin: string): boolean {
  const a = crypto.createHash('sha256').update(pin).digest();
  const b = crypto.createHash('sha256').update(envPin).digest();
  return crypto.timingSafeEqual(a, b);
}

function getStoredPinHash(): string | null {
  try {
    if (!fs.existsSync(ADMIN_PIN_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(ADMIN_PIN_FILE, 'utf8')) as { hash?: string };
    return typeof raw.hash === 'string' && raw.hash.startsWith('scrypt:') ? raw.hash : null;
  } catch {
    return null;
  }
}

function getPinSource(): 'env' | 'saved' | 'none' {
  const envPin = String(process.env.ADMIN_PIN || '').trim();
  if (isValidFourDigitPin(envPin)) return 'env';
  if (getStoredPinHash()) return 'saved';
  return 'none';
}

function checkPinMatch(pin: string): boolean {
  const envPin = String(process.env.ADMIN_PIN || '').trim();
  if (isValidFourDigitPin(envPin)) {
    return verifyEnvPin(pin, envPin);
  }
  const stored = getStoredPinHash();
  if (!stored) return false;
  return verifyAdminPinHash(pin, stored);
}

function getLockoutState() {
  const now = Date.now();
  if (pinLockoutUntil > 0 && now >= pinLockoutUntil) {
    pinLockoutUntil = 0;
    pinFailedAttempts = 0;
  }
  const lockedOut = pinLockoutUntil > now;
  const retryAfterSeconds = lockedOut ? Math.ceil((pinLockoutUntil - now) / 1000) : 0;
  const remainingAttempts = lockedOut ? 0 : Math.max(0, PIN_MAX_ATTEMPTS - pinFailedAttempts);
  return { lockedOut, retryAfterSeconds, remainingAttempts };
}

function issuePinSessionToken(
  email: string,
  ttlMs = PIN_SESSION_TTL_MS
): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + ttlMs;
  const payload = Buffer.from(
    JSON.stringify({ email: email.toLowerCase(), exp: expiresAt })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

const ADMIN_LONG_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function verifyPbkdf2HashNode(password: string, storedHash: string): boolean {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) return false;
  try {
    const derived = crypto.pbkdf2Sync(
      password,
      Buffer.from(saltHex, 'hex'),
      100_000,
      32,
      'sha256'
    );
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyPinSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      email?: string;
      exp?: number;
    };
    return Boolean(
      parsed &&
        parsed.email === OWNER_ADMIN_EMAIL &&
        typeof parsed.exp === 'number' &&
        parsed.exp > Date.now()
    );
  } catch {
    return false;
  }
}

const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// Dedicated v1beta client required for gemini-3.5-transcribe & gemini-3.8-flash-lite-tts
const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const geminiDailyExhaustedUntil = new Map<string, number>();

function getGeminiErrorText(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err;
  const e = err as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof e.message === 'string') parts.push(e.message);
  if (typeof e.body === 'string') parts.push(e.body);
  if (e.cause && typeof e.cause === 'object') {
    const c = e.cause as Record<string, unknown>;
    if (typeof c.message === 'string') parts.push(c.message);
  }
  return parts.join(' ');
}

function isGeminiRateLimitError(err: unknown): boolean {
  const e = err as Record<string, unknown> | null;
  const status = Number(e?.status ?? e?.statusCode ?? 0);
  if (status === 429) return true;
  const text = getGeminiErrorText(err);
  return /429|rate limit exceeded|too_many_requests|RESOURCE_EXHAUSTED/i.test(text);
}

function isGeminiDailyQuotaError(err: unknown): boolean {
  return /per day/i.test(getGeminiErrorText(err));
}

function parseGeminiRetryDelaySec(err: unknown): number {
  const text = getGeminiErrorText(err);
  const match = text.match(
    /retry in\s*(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i
  );
  if (match && (match[1] || match[2] || match[3])) {
    const hours = Number(match[1] || 0);
    const mins = Number(match[2] || 0);
    const secs = Number(match[3] || 0);
    const total = Math.ceil(hours * 3600 + mins * 60 + secs);
    if (total > 0) return total;
  }
  return isGeminiDailyQuotaError(err) ? 3600 : 15;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runGeminiWithQuotaGuard<T>(opts: {
  primaryModel: string;
  fallbackModel?: string;
  label: string;
  callModel: (modelName: string) => Promise<T>;
  maxInlineWaitSec?: number;
}): Promise<T> {
  const {
    primaryModel,
    fallbackModel,
    label,
    callModel,
    maxInlineWaitSec = 10,
  } = opts;
  const now = Date.now();
  const primaryBlocked = (geminiDailyExhaustedUntil.get(primaryModel) || 0) > now;
  const fallbackAllowed = Boolean(
    fallbackModel &&
      fallbackModel !== primaryModel &&
      (geminiDailyExhaustedUntil.get(fallbackModel) || 0) <= now
  );

  if (!primaryBlocked) {
    try {
      return await callModel(primaryModel);
    } catch (err) {
      if (isGeminiRateLimitError(err)) {
        const retrySec = parseGeminiRetryDelaySec(err);
        if (isGeminiDailyQuotaError(err)) {
          geminiDailyExhaustedUntil.set(
            primaryModel,
            Date.now() + Math.min(retrySec, 6 * 3600) * 1000
          );
          if (fallbackAllowed && fallbackModel) {
            console.warn(
              `${label}: ${primaryModel} daily quota exhausted; trying ${fallbackModel}`
            );
            return await callModel(fallbackModel);
          }
          throw err;
        }
        // Per-minute rate limit: retry the same high-quota model once if the wait is short.
        if (retrySec <= maxInlineWaitSec) {
          await sleepMs((retrySec + 1) * 1000);
          return await callModel(primaryModel);
        }
        // Do NOT burn gemini-helium's tiny 20/day quota for a temporary per-minute wait.
        throw err;
      }
      if (fallbackAllowed && fallbackModel) {
        console.warn(
          `${label}: ${primaryModel} failed, falling back to ${fallbackModel}`,
          getGeminiErrorText(err).slice(0, 180)
        );
        return await callModel(fallbackModel);
      }
      throw err;
    }
  }

  if (fallbackAllowed && fallbackModel) {
    return await callModel(fallbackModel);
  }

  const blockedUntil = geminiDailyExhaustedUntil.get(primaryModel) || Date.now() + 60_000;
  const waitSec = Math.max(1, Math.ceil((blockedUntil - Date.now()) / 1000));
  const rateErr = new Error(
    `429 Rate limit exceeded for model ${primaryModel} (daily quota reached). Please retry in ${waitSec}s.`
  ) as Error & { status?: number };
  rateErr.status = 429;
  throw rateErr;
}

function buildRateLimitResponse(err: unknown, featureName: string) {
  const daily = isGeminiDailyQuotaError(err);
  const retryAfterSec = Math.max(5, Math.min(parseGeminiRetryDelaySec(err), daily ? 86400 : 120));
  if (daily) {
    return {
      status: 429,
      retryAfterSec,
      error: `${featureName} hit today's Gemini Free Tier daily quota. Wait until quota resets or upgrade your API key tier in Settings > Secrets.`,
    };
  }
  return {
    status: 429,
    retryAfterSec,
    error: `${featureName} hit the Gemini per-minute limit. Please wait ${retryAfterSec}s before continuing.`,
  };
}

const ALLOWED_SUBJECTS = new Set([
  'biology',
  'chemistry',
  'physics',
  'english',
  'mathematics',
]);

function detectImageType(buffer: Buffer): { ext: 'jpg' | 'png'; mime: string } | null {
  if (buffer.length < 12) return null;
  // JPEG magic bytes FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG magic bytes 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  return null;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '20mb' }));

  // Authoritative server time for 30-minute payment countdowns
  app.get('/api/server-time', (_req: Request, res: Response) => {
    const now = Date.now();
    res.json({
      serverTimeMs: now,
      iso: new Date(now).toISOString(),
    });
  });

  // Upload payment screenshot (signed-in student required; JPG/JPEG/PNG validated by magic bytes)
  app.post('/api/payments/proof', async (req: Request, res: Response) => {
    const caller = await verifySignedInRequest(req);
    if (!caller) {
      res.status(401).json({ error: 'Please sign in before uploading a payment receipt.' });
      return;
    }
    try {
      const { paymentId, dataUrl } = req.body ?? {};
      if (
        typeof paymentId !== 'string' ||
        !/^[a-zA-Z0-9_-]{3,80}$/.test(paymentId)
      ) {
        res.status(400).json({ error: 'Invalid payment reference ID.' });
        return;
      }
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        res.status(400).json({ error: 'Please upload a valid JPG or PNG screenshot.' });
        return;
      }

      const match = dataUrl.match(/^data:image\/(jpeg|jpg|png);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({ error: 'Only JPG, JPEG, and PNG screenshots are allowed.' });
        return;
      }

      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 5 * 1024 * 1024) {
        res.status(413).json({ error: 'Screenshot must be 5 MB or smaller.' });
        return;
      }

      const detected = detectImageType(buffer);
      if (!detected) {
        res.status(400).json({ error: 'Uploaded file is not a valid JPG or PNG image.' });
        return;
      }

      const hash = crypto.randomBytes(6).toString('hex');
      const safeFilename = `${paymentId}_${hash}.${detected.ext}`;
      const targetPath = path.resolve(PROOFS_DIR, safeFilename);
      if (!targetPath.startsWith(PROOFS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid file destination.' });
        return;
      }

      fs.writeFileSync(targetPath, buffer);
      res.status(201).json({
        proofUrl: `/api/payments/proof/${safeFilename}`,
        fileName: safeFilename,
        mimeType: detected.mime,
        sizeBytes: buffer.length,
        uploadedAt: Date.now(),
      });
    } catch (err) {
      console.error('Proof upload error:', err);
      res.status(500).json({ error: 'Could not save payment screenshot.' });
    }
  });

  // Serve stored payment proof screenshot safely (supports ?download=1 for direct saving)
  app.get('/api/payments/proof/:filename', (req: Request, res: Response) => {
    const filename = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid proof filename.' });
      return;
    }
    const targetPath = path.resolve(PROOFS_DIR, filename);
    if (!targetPath.startsWith(PROOFS_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Proof screenshot not found.' });
      return;
    }
    const ext = filename.endsWith('.png') ? 'png' : 'jpg';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', ext === 'png' ? 'image/png' : 'image/jpeg');
    if (String(req.query.download || '') === '1') {
      const requestedRaw = String(req.query.name || '').replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 80);
      const baseName = requestedRaw ? requestedRaw.replace(/^_+|_+$/g, '') : `TopicEdge-Receipt-${filename.replace(/\.(jpg|png)$/i, '')}`;
      const downloadName = `${baseName || 'TopicEdge-Receipt'}.${ext}`;
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    }
    res.sendFile(targetPath);
  });

  // Admin 4-digit PIN endpoints (owner Google token required on every call)
  app.get('/api/admin/pin/status', async (req: Request, res: Response) => {
    const ownerEmail = await verifyOwnerAdminRequest(req);
    if (!ownerEmail) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const source = getPinSource();
    const lock = getLockoutState();
    res.json({
      configured: source !== 'none',
      source,
      ...lock,
    });
  });

  app.post('/api/admin/pin/setup', async (req: Request, res: Response) => {
    const ownerEmail = await verifyOwnerAdminRequest(req);
    if (!ownerEmail) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (getPinSource() !== 'none') {
      res.status(409).json({
        error: 'An Admin PIN is already configured. Please enter your current PIN to unlock.',
      });
      return;
    }
    const { pin } = req.body ?? {};
    if (!isValidFourDigitPin(pin)) {
      res.status(400).json({ error: 'PIN must be exactly 4 digits (0–9).' });
      return;
    }
    try {
      const hash = hashAdminPin(pin);
      fs.mkdirSync(path.dirname(ADMIN_PIN_FILE), { recursive: true });
      fs.writeFileSync(
        ADMIN_PIN_FILE,
        JSON.stringify({ hash, updatedAt: Date.now() }, null, 2),
        { mode: 0o600 }
      );
      pinFailedAttempts = 0;
      pinLockoutUntil = 0;
      const session = issuePinSessionToken(ownerEmail);
      res.status(201).json({ ok: true, ...session, source: 'saved' });
    } catch (err) {
      console.error('Admin PIN setup error:', err);
      res.status(500).json({ error: 'Could not save Admin PIN.' });
    }
  });

  app.post('/api/admin/pin/verify', async (req: Request, res: Response) => {
    const ownerEmail = await verifyOwnerAdminRequest(req);
    if (!ownerEmail) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const lock = getLockoutState();
    if (lock.lockedOut) {
      res.status(429).json({
        error: `Too many wrong attempts. Please wait ${Math.ceil(lock.retryAfterSeconds / 60)} minute(s) before trying again.`,
        ...lock,
      });
      return;
    }
    const source = getPinSource();
    if (source === 'none') {
      res.status(409).json({ error: 'No Admin PIN has been set yet.' });
      return;
    }
    const { pin } = req.body ?? {};
    if (!isValidFourDigitPin(pin)) {
      res.status(400).json({ error: 'Please enter a valid 4-digit PIN.' });
      return;
    }
    if (!checkPinMatch(pin)) {
      pinFailedAttempts += 1;
      if (pinFailedAttempts >= PIN_MAX_ATTEMPTS) {
        pinLockoutUntil = Date.now() + PIN_LOCKOUT_MS;
      }
      const nextLock = getLockoutState();
      res.status(401).json({
        error: nextLock.lockedOut
          ? 'Too many wrong attempts. Admin unlock is locked for 10 minutes.'
          : `Incorrect PIN. ${nextLock.remainingAttempts} attempt(s) left before a temporary lock.`,
        ...nextLock,
      });
      return;
    }
    pinFailedAttempts = 0;
    pinLockoutUntil = 0;
    const session = issuePinSessionToken(ownerEmail);
    res.json({ ok: true, ...session, source });
  });

  app.post('/api/admin/pin/change', async (req: Request, res: Response) => {
    const ownerEmail = await verifyOwnerAdminRequest(req);
    if (!ownerEmail) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const pinToken = String(req.headers['x-admin-pin-token'] || '');
    if (!verifyPinSessionToken(pinToken)) {
      res.status(401).json({ error: 'Please unlock the Admin Console with your current PIN first.' });
      return;
    }
    if (getPinSource() === 'env') {
      res.status(400).json({
        error: 'ADMIN_PIN is currently managed via Settings → Secrets. Update it there to change the PIN.',
      });
      return;
    }
    const { currentPin, newPin } = req.body ?? {};
    if (!isValidFourDigitPin(currentPin) || !isValidFourDigitPin(newPin)) {
      res.status(400).json({ error: 'Both current and new PINs must be exactly 4 digits.' });
      return;
    }
    if (!checkPinMatch(currentPin)) {
      res.status(401).json({ error: 'Current PIN is incorrect.' });
      return;
    }
    try {
      const hash = hashAdminPin(newPin);
      fs.writeFileSync(
        ADMIN_PIN_FILE,
        JSON.stringify({ hash, updatedAt: Date.now() }, null, 2),
        { mode: 0o600 }
      );
      const session = issuePinSessionToken(ownerEmail);
      res.json({ ok: true, ...session, source: 'saved' });
    } catch (err) {
      console.error('Admin PIN change error:', err);
      res.status(500).json({ error: 'Could not update Admin PIN.' });
    }
  });

  // Issue a signed 7-day Admin session token after verifying real owner credentials
  // (existing Firebase/Supabase owner token, OR Supabase Auth password, OR Supabase public.users PBKDF2 password, OR Firebase Auth password).
  app.post('/api/admin/issue-session', async (req: Request, res: Response) => {
    const existingOwner = await verifyOwnerAdminRequest(req);
    if (existingOwner) {
      const session = issuePinSessionToken(existingOwner, ADMIN_LONG_SESSION_TTL_MS);
      res.json({ ok: true, ...session });
      return;
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (email !== OWNER_ADMIN_EMAIL || !password) {
      res.status(403).json({ error: 'Access denied. Only the platform administrator can unlock this session.' });
      return;
    }

    const { url: sbUrl, anonKey: sbAnonKey } = readServerSupabaseEnv();

    // 1. Try Supabase Auth password sign-in (if configured)
    if (sbUrl && sbAnonKey) {
      try {
        const authRes = await fetch(`${sbUrl}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: sbAnonKey,
          },
          body: JSON.stringify({ email, password }),
        });
        if (authRes.ok) {
          const authData = (await authRes.json()) as { user?: { email?: string } };
          if (String(authData.user?.email || '').toLowerCase() === OWNER_ADMIN_EMAIL) {
            const session = issuePinSessionToken(OWNER_ADMIN_EMAIL, ADMIN_LONG_SESSION_TTL_MS);
            res.json({ ok: true, ...session });
            return;
          }
        }
      } catch {
        // continue to PBKDF2 table check
      }

      // 2. Try Supabase public.users PBKDF2 password check
      try {
        const qRes = await fetch(
          `${sbUrl}/rest/v1/users?select=email,password_hash&email=ilike.${encodeURIComponent(email)}&limit=1`,
          {
            headers: {
              apikey: sbAnonKey,
              Authorization: `Bearer ${sbAnonKey}`,
            },
          }
        );
        if (qRes.ok) {
          const rows = (await qRes.json()) as Array<{ email?: string; password_hash?: string }>;
          const row = rows?.[0];
          if (
            row &&
            String(row.email || '').toLowerCase() === OWNER_ADMIN_EMAIL &&
            row.password_hash &&
            verifyPbkdf2HashNode(password, row.password_hash)
          ) {
            const session = issuePinSessionToken(OWNER_ADMIN_EMAIL, ADMIN_LONG_SESSION_TTL_MS);
            res.json({ ok: true, ...session });
            return;
          }
        }
      } catch {
        // continue to Firebase check
      }
    }

    // 3. Try Firebase Auth email/password check
    if (firebaseWebApiKey) {
      try {
        const fbRes = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(firebaseWebApiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password, returnSecureToken: true }),
          }
        );
        if (fbRes.ok) {
          const fbData = (await fbRes.json()) as { email?: string };
          if (String(fbData.email || '').toLowerCase() === OWNER_ADMIN_EMAIL) {
            const session = issuePinSessionToken(OWNER_ADMIN_EMAIL, ADMIN_LONG_SESSION_TTL_MS);
            res.json({ ok: true, ...session });
            return;
          }
        }
      } catch {
        // fall through
      }
    }

    res.status(401).json({
      error: 'Incorrect administrator password. Please check your password and try again.',
    });
  });

  // Extract readable text & structured questions from an uploaded PDF, image photo, or text sheet
  // Uses fast unpdf text extraction for digital PDFs, then automatically uses Gemini AI
  // multimodal reading for scanned/image-based PDFs and uploaded JPG/PNG/WebP/GIF/BMP photos.
  app.post('/api/admin/parse-pdf', async (req: Request, res: Response) => {
    const ownerEmail = await verifyOwnerAdminRequest(req);
    if (!ownerEmail) {
      res.status(403).json({ error: 'Access denied. Please sign in as the Admin first.' });
      return;
    }
    const {
      dataUrl,
      fileName,
      mimeType: reqMimeType,
      subjectId,
      subjectName,
      forceAi,
      topics: reqTopics,
      mode: reqMode,
      textChunk: reqTextChunk,
      skipNumbers: reqSkipNumbers,
      afterCount: reqAfterCount,
      knownExpected: reqKnownExpected,
      skipStems: reqSkipStems,
    } = req.body ?? {};

    const safeSubjectName = String(subjectName || subjectId || 'Science').trim().slice(0, 60);
    const topicList: string[] = Array.isArray(reqTopics)
      ? reqTopics
          .slice(0, 60)
          .map((t: unknown) => {
            if (typeof t === 'string') return t.trim().slice(0, 120);
            if (t && typeof t === 'object' && 'name' in t) {
              return String((t as { name?: unknown }).name || '').trim().slice(0, 120);
            }
            return '';
          })
          .filter(Boolean)
      : [];

    const startedAt = Date.now();
    const FAST_PARSE_MODEL = 'gemini-3.5-flash-lite';
    const FALLBACK_PARSE_MODEL = 'gemini-helium';
    const CALL_TIMEOUT_MS = 22_000;
    const HARD_REQUEST_BUDGET_MS = 32_000;

    type RawParsedQuestion = {
      n?: string | number;
      questionNumber?: string | number;
      q?: string;
      question?: string;
      question_text?: string;
      a?: string;
      b?: string;
      c?: string;
      d?: string;
      optionA?: string;
      optionB?: string;
      optionC?: string;
      optionD?: string;
      option_a?: string;
      option_b?: string;
      option_c?: string;
      option_d?: string;
      ans?: string;
      correctAnswer?: string;
      correct_answer?: string;
      exp?: string;
      explanation?: string;
      year?: string;
      topic?: string;
    };

    const parseJsonWithRecovery = (
      raw: string
    ): {
      totalPages?: number;
      totalQuestionsInFile?: number;
      hasMoreInDocument?: boolean;
      questions: RawParsedQuestion[];
    } => {
      const stripped = raw
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      try {
        const direct = JSON.parse(stripped) as {
          totalPages?: number;
          totalQuestionsInFile?: number;
          hasMoreInDocument?: boolean;
          questions?: RawParsedQuestion[];
        };
        if (direct && typeof direct === 'object') {
          return {
            totalPages: Number(direct.totalPages) || undefined,
            totalQuestionsInFile: Number(direct.totalQuestionsInFile) || undefined,
            hasMoreInDocument:
              typeof direct.hasMoreInDocument === 'boolean'
                ? direct.hasMoreInDocument
                : undefined,
            questions: Array.isArray(direct.questions) ? direct.questions : [],
          };
        }
      } catch {
        // Recover complete question objects if output was truncated mid-stream on a huge PDF
      }

      const recovered: RawParsedQuestion[] = [];
      const arrStart = stripped.indexOf('"questions"');
      const scanFrom = arrStart >= 0 ? stripped.indexOf('[', arrStart) : stripped.indexOf('[');
      if (scanFrom >= 0) {
        let depth = 0;
        let objStart = -1;
        let inStr = false;
        let escaped = false;
        for (let i = scanFrom; i < stripped.length; i++) {
          const ch = stripped[i];
          if (escaped) {
            escaped = false;
            continue;
          }
          if (ch === '\\' && inStr) {
            escaped = true;
            continue;
          }
          if (ch === '"') {
            inStr = !inStr;
            continue;
          }
          if (inStr) continue;
          if (ch === '{') {
            if (depth === 0) objStart = i;
            depth++;
          } else if (ch === '}' && depth > 0) {
            depth--;
            if (depth === 0 && objStart >= 0) {
              const slice = stripped.slice(objStart, i + 1);
              try {
                const obj = JSON.parse(slice) as RawParsedQuestion;
                if (obj && (obj.q || obj.question || obj.question_text)) {
                  recovered.push(obj);
                }
              } catch {
                // Skip malformed fragment
              }
              objStart = -1;
            }
          }
        }
      }
      const pagesMatch = stripped.match(/"totalPages"\s*:\s*(\d+)/i);
      const countMatch = stripped.match(/"totalQuestionsInFile"\s*:\s*(\d+)/i);
      const moreMatch = stripped.match(/"hasMoreInDocument"\s*:\s*(true|false)/i);
      return {
        totalPages: pagesMatch ? Number(pagesMatch[1]) : undefined,
        totalQuestionsInFile: countMatch ? Number(countMatch[1]) : undefined,
        hasMoreInDocument: moreMatch ? moreMatch[1].toLowerCase() === 'true' : undefined,
        questions: recovered,
      };
    };

    const normalizeQuestionItem = (q: RawParsedQuestion, fallbackIdx: number) => {
      const stem = String(q.q || q.question || q.question_text || '').trim();
      const optA = String(q.a || q.optionA || q.option_a || '').trim();
      const optB = String(q.b || q.optionB || q.option_b || '').trim();
      const optC = String(q.c || q.optionC || q.option_c || '').trim();
      const optD = String(q.d || q.optionD || q.option_d || '').trim();
      const ansRaw = String(q.ans || q.correctAnswer || q.correct_answer || '').trim().toUpperCase();
      const ansMatch = ansRaw.match(/[ABCD]/);
      const ans = ansMatch ? ansMatch[0] : '';
      const rawNum = String(q.n ?? q.questionNumber ?? '').replace(/[^0-9]/g, '');
      const qNum = rawNum ? Number(rawNum) : fallbackIdx;
      return {
        questionNumber: Number.isFinite(qNum) && qNum > 0 ? qNum : fallbackIdx,
        question: stem,
        option_a: optA,
        option_b: optB,
        option_c: optC,
        option_d: optD,
        correct_answer: ans || 'A',
        answerMissing: !ans,
        explanation:
          String(q.exp || q.explanation || '').trim() ||
          `Correct answer is ${ans || 'A'}. Review or edit this explanation anytime.`,
        year: String(q.year || '').replace(/[^0-9]/g, '').slice(0, 4),
        topic: String(q.topic || '').trim(),
      };
    };

    const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
        promise.then(
          (v) => {
            clearTimeout(t);
            resolve(v);
          },
          (e) => {
            clearTimeout(t);
            reject(e);
          }
        );
      });

    const responseSchema = {
      type: 'text' as const,
      mime_type: 'application/json' as const,
      schema: {
        type: 'object' as const,
        properties: {
          totalQuestionsInFile: { type: 'integer' as const },
          hasMoreInDocument: { type: 'boolean' as const },
          questions: {
            type: 'array' as const,
            items: {
              type: 'object' as const,
              properties: {
                n: { type: 'integer' as const },
                q: { type: 'string' as const },
                a: { type: 'string' as const },
                b: { type: 'string' as const },
                c: { type: 'string' as const },
                d: { type: 'string' as const },
                ans: { type: 'string' as const },
                year: { type: 'string' as const },
                topic: { type: 'string' as const },
              },
              required: ['q', 'a', 'b', 'c', 'd'],
            },
          },
        },
        required: ['questions'],
      },
    };

    const baseInstructions = [
      `Extract ALL Nigerian JAMB UTME ${safeSubjectName} multiple-choice questions accurately from start to finish of the provided content.`,
      'Do NOT stop early at 15 or 20 — extract EVERY complete question shown in this batch.',
      'Set totalQuestionsInFile to the total number of questions you estimate are in the FULL document.',
      'Set hasMoreInDocument to true if there are still unextracted questions after the ones you returned, else false.',
      'Fields per question: n (question number as printed), q (full question stem), a/b/c/d (exact option text without letter prefix), ans ("A"|"B"|"C"|"D" from key if shown, else correct JAMB answer), year (4-digit year if shown, else ""), ' +
        (topicList.length > 0
          ? `topic (exact match from: ${topicList.join(' | ')}).`
          : 'topic ("").'),
      'Do NOT invent questions or write explanations.',
    ];

    // Fast lightweight chunk endpoint used by the client for 200-500+ question PDFs
    if (reqMode === 'text-chunk') {
      const chunkText = String(reqTextChunk || '').trim();
      if (chunkText.length < 15) {
        res.json({ questions: [], usedAi: false, elapsedMs: Date.now() - startedAt });
        return;
      }
      if (chunkText.length > 18_000) {
        res.status(400).json({ error: 'Chunk too large for single extraction request.' });
        return;
      }

      const localFallback = parsePlainQuestionsFast(chunkText);
      if (!aiClient) {
        res.json({
          questions: localFallback,
          expectedTotal: localFallback.length,
          usedAi: false,
          elapsedMs: Date.now() - startedAt,
        });
        return;
      }

      try {
        const inputParts = [
          { type: 'text' as const, text: `DOCUMENT SECTION:\n---\n${chunkText}\n---` },
          { type: 'text' as const, text: baseInstructions.join('\n') },
        ];
        const callWithModel = (model: string) =>
          aiClient!.interactions.create({
            model,
            store: false,
            system_instruction:
              'Fast JAMB UTME MCQ extractor. Return ONLY compact valid JSON with EVERY question in the provided section.',
            generation_config: { thinking_level: 'minimal' },
            input: inputParts,
            response_format: responseSchema,
          });
        let interaction;
        try {
          interaction = await withTimeout(callWithModel(FAST_PARSE_MODEL), CALL_TIMEOUT_MS, FAST_PARSE_MODEL);
        } catch (primaryErr) {
          const remainingMs = HARD_REQUEST_BUDGET_MS - (Date.now() - startedAt);
          if (remainingMs < 5_000) throw primaryErr;
          interaction = await withTimeout(
            callWithModel(FALLBACK_PARSE_MODEL),
            Math.min(remainingMs, 12_000),
            FALLBACK_PARSE_MODEL
          );
        }
        const parsedChunk = parseJsonWithRecovery((interaction.output_text || '{}').trim());
        const normalized = parsedChunk.questions
          .map((item, idx) => normalizeQuestionItem(item, idx + 1))
          .filter((item) => item.question.length > 3 && item.option_a && item.option_b && item.option_c && item.option_d);

        // Merge any extra questions found by the local parser if AI missed a few
        const seen = new Set(normalized.map((q) => buildQuestionDedupeKey(q.question, q.option_a, q.option_b)));
        for (const lf of localFallback) {
          const k = buildQuestionDedupeKey(lf.question, lf.option_a, lf.option_b);
          if (!seen.has(k)) {
            seen.add(k);
            normalized.push(lf);
          }
        }

        res.json({
          questions: normalized,
          expectedTotal: Number(parsedChunk.totalQuestionsInFile) || normalized.length,
          usedAi: true,
          elapsedMs: Date.now() - startedAt,
        });
      } catch (chunkErr) {
        if (localFallback.length > 0) {
          res.json({
            questions: localFallback,
            expectedTotal: localFallback.length,
            usedAi: false,
            fallbackRecovered: true,
            elapsedMs: Date.now() - startedAt,
          });
          return;
        }
        const msg = chunkErr instanceof Error ? chunkErr.message : '';
        res.status(/timed out/i.test(msg) ? 504 : 502).json({
          error: `Could not read this section (${msg.slice(0, 120) || 'AI timeout'}).`,
        });
      }
      return;
    }

    if (typeof dataUrl !== 'string' || !dataUrl.includes('base64,')) {
      res.status(400).json({ error: 'Please upload a valid PDF, image, or text file.' });
      return;
    }
    const metaMatch = dataUrl.match(/^data:([^;]+);base64,/i);
    const dataUrlMime = (metaMatch?.[1] || '').trim().toLowerCase();
    const rawMime = String(reqMimeType || dataUrlMime || '').trim().toLowerCase();
    const lowerName = String(fileName || '').trim().toLowerCase();

    const base64Part = (dataUrl.split('base64,')[1] || '').replace(/\s+/g, '');
    const buffer = Buffer.from(base64Part, 'base64');
    if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
      res.status(413).json({ error: 'Uploaded file must be 10 MB or smaller.' });
      return;
    }

    // Detect file kind via magic bytes + declared MIME / extension
    const headerAscii = buffer.slice(0, 1024).toString('latin1');
    const isPdf = headerAscii.includes('%PDF-');
    const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    const isGif = headerAscii.startsWith('GIF87a') || headerAscii.startsWith('GIF89a');
    const isWebp =
      buffer.length >= 12 &&
      buffer.slice(0, 4).toString('latin1') === 'RIFF' &&
      buffer.slice(8, 12).toString('latin1') === 'WEBP';
    const isBmp = buffer.length >= 2 && buffer[0] === 0x42 && buffer[1] === 0x4d;

    const detectedImageMime = isJpeg
      ? 'image/jpeg'
      : isPng
      ? 'image/png'
      : isWebp
      ? 'image/webp'
      : isGif
      ? 'image/gif'
      : isBmp
      ? 'image/bmp'
      : rawMime.startsWith('image/')
      ? rawMime
      : '';
    const isImage = Boolean(detectedImageMime) && !isPdf;
    const isTextFile =
      !isPdf &&
      !isImage &&
      (rawMime.startsWith('text/') ||
        lowerName.endsWith('.txt') ||
        lowerName.endsWith('.md') ||
        lowerName.endsWith('.csv'));

    if (!isPdf && !isImage && !isTextFile) {
      res.status(400).json({
        error: 'Unsupported file type. Please upload a PDF, image (JPG, PNG, WebP, GIF, BMP), or TXT file.',
      });
      return;
    }

    const isContinuationMode = reqMode === 'continue-media';
    let extractedText = '';
    let totalPages = 1;
    let rawMaxQuestionNumber = 0;

    if (!isContinuationMode) {
      if (isTextFile) {
        extractedText = buffer.toString('utf8');
        rawMaxQuestionNumber = detectHighestQuestionNumber(extractedText);
      } else if (isPdf) {
        try {
          // Keep page boundaries cleanly separated so last line of page N never glues to page N+1
          const result = await extractText(new Uint8Array(buffer), { mergePages: false });
          const pages = Array.isArray(result.text)
            ? result.text.map((p) => String(p || '').trim()).filter(Boolean)
            : [String(result.text || '').trim()].filter(Boolean);
          extractedText = pages.join('\n\n');
          totalPages = Number(result.totalPages) || Math.max(1, pages.length);
          rawMaxQuestionNumber = detectHighestQuestionNumber(extractedText);
        } catch (err) {
          console.warn('unpdf parse failed; using Gemini AI PDF reader:', err);
        }
      }
    }

    const fastResult =
      !isContinuationMode && !isImage && extractedText.trim().length >= 30
        ? parsePlainQuestionsFastDetailed(extractedText)
        : { questions: [], expectedTotal: 0, maxQuestionNumber: 0, answerKeyCount: 0 };

    const expectedFromLocal = Math.max(fastResult.expectedTotal, rawMaxQuestionNumber);

    // FAST PATH (< 1s): If digital text cleanly parses >= 85% of expected A–D questions, return all immediately!
    if (!isContinuationMode && !forceAi && !isImage && extractedText.trim().length >= 30) {
      const looksComplete =
        fastResult.questions.length > 0 &&
        (expectedFromLocal === 0 ||
          fastResult.questions.length >= Math.floor(expectedFromLocal * 0.85));
      if (looksComplete) {
        res.json({
          text: extractedText,
          totalPages,
          expectedTotal: Math.max(expectedFromLocal, fastResult.questions.length),
          usedAi: false,
          fastPath: true,
          elapsedMs: Date.now() - startedAt,
          fileKind: isPdf ? 'pdf' : 'text',
          questions: fastResult.questions,
        });
        return;
      }
      if (!aiClient && fastResult.questions.length > 0) {
        res.json({
          text: extractedText,
          totalPages,
          expectedTotal: Math.max(expectedFromLocal, fastResult.questions.length),
          usedAi: false,
          elapsedMs: Date.now() - startedAt,
          fileKind: isPdf ? 'pdf' : 'text',
          questions: fastResult.questions,
        });
        return;
      }
    }

    if (!aiClient) {
      if (!isImage && extractedText.trim().length >= 20) {
        res.json({
          text: extractedText,
          totalPages,
          expectedTotal: expectedFromLocal || undefined,
          usedAi: false,
          elapsedMs: Date.now() - startedAt,
          fileKind: isPdf ? 'pdf' : 'text',
          questions: fastResult.questions.length > 0 ? fastResult.questions : undefined,
        });
        return;
      }
      res.status(503).json({
        error:
          'This file needs AI reading (image/scanned/complex layout), and GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    // Prefer compact extracted plain text when a digital PDF has rich text (3–5x faster, zero output truncation!)
    const useCompactTextForPdf =
      !isContinuationMode && isPdf && extractedText.trim().length >= 120;

    // For LARGE digital/text PDFs (e.g. 150-500 questions), hand question-aligned chunks to the client
    // so EVERY chunk is extracted reliably in parallel without any single HTTP request timing out.
    if (!isContinuationMode && (isTextFile || useCompactTextForPdf)) {
      const textChunks = splitTextIntoQuestionChunks(extractedText, 4_800);
      if (textChunks.length > 4) {
        res.json({
          needsChunkedAi: true,
          pendingChunks: textChunks,
          partialQuestions: fastResult.questions,
          totalPages,
          expectedTotal: Math.max(expectedFromLocal, fastResult.questions.length),
          usedAi: false,
          elapsedMs: Date.now() - startedAt,
          fileKind: isPdf ? 'pdf' : 'text',
        });
        return;
      }
    }

    const buildMediaInputParts = (textChunk?: string) =>
      textChunk !== undefined
        ? [
            {
              type: 'text' as const,
              text: `DOCUMENT CONTENT:\n---\n${textChunk}\n---`,
            },
          ]
        : isImage
        ? [
            {
              type: 'image' as const,
              mime_type: detectedImageMime || 'image/jpeg',
              data: base64Part,
            },
          ]
        : [
            {
              type: 'document' as const,
              mime_type: 'application/pdf' as const,
              data: base64Part,
            },
          ];

    const activeAiClient = aiClient!;
    try {
      const runExtractionPass = async (opts?: {
        extraInstruction?: string;
        textChunk?: string;
        timeoutMs?: number;
      }) => {
        const promptText = opts?.extraInstruction
          ? `${baseInstructions.join('\n')}\n${opts.extraInstruction}`
          : baseInstructions.join('\n');
        const inputParts = [
          ...buildMediaInputParts(opts?.textChunk),
          { type: 'text' as const, text: promptText },
        ];
        const perCallMs = Math.max(6_000, opts?.timeoutMs ?? CALL_TIMEOUT_MS);

        const callWithModel = (model: string) =>
          activeAiClient.interactions.create({
            model,
            store: false,
            system_instruction:
              'Fast JAMB UTME MCQ extractor. Return ONLY compact valid JSON matching the schema with every question.',
            generation_config: {
              thinking_level: 'minimal',
            },
            input: inputParts,
            response_format: responseSchema,
          });

        let interaction;
        try {
          interaction = await withTimeout(callWithModel(FAST_PARSE_MODEL), perCallMs, FAST_PARSE_MODEL);
        } catch (primaryErr) {
          const remainingMs = HARD_REQUEST_BUDGET_MS - (Date.now() - startedAt);
          if (remainingMs < 5_000) throw primaryErr;
          interaction = await withTimeout(
            callWithModel(FALLBACK_PARSE_MODEL),
            Math.min(remainingMs, 12_000),
            FALLBACK_PARSE_MODEL
          );
        }
        const rawJson = (interaction.output_text || '{}').trim();
        return parseJsonWithRecovery(rawJson);
      };

      const seenKeys = new Set<string>();
      const seenNums = new Set<number>();
      const mergedQuestions: Array<ReturnType<typeof normalizeQuestionItem>> = [];

      const mergeRawBatch = (items: RawParsedQuestion[]) => {
        let added = 0;
        for (const rawItem of items) {
          const item = normalizeQuestionItem(rawItem, mergedQuestions.length + 1);
          if (item.question.length <= 3 || !item.option_a || !item.option_b || !item.option_c || !item.option_d) continue;
          const normKey = buildQuestionDedupeKey(item.question, item.option_a, item.option_b);
          if (seenKeys.has(normKey)) continue;
          seenKeys.add(normKey);
          seenNums.add(item.questionNumber);
          mergedQuestions.push(item);
          added++;
        }
        return added;
      };

      let reportedTotal = Number(reqKnownExpected) || 0;
      let reportedPages = totalPages || 1;
      let modelHasMore: boolean | undefined;

      if (!isContinuationMode && (isTextFile || useCompactTextForPdf)) {
        const textChunks = splitTextIntoQuestionChunks(extractedText, 4_800);
        const chunkResults = await Promise.allSettled(
          textChunks.map((chunk) =>
            runExtractionPass({
              textChunk: chunk,
              timeoutMs: CALL_TIMEOUT_MS,
            })
          )
        );
        chunkResults.forEach((r, idx) => {
          if (r.status === 'fulfilled') {
            mergeRawBatch(r.value.questions);
            if (r.value.totalQuestionsInFile && r.value.totalQuestionsInFile > reportedTotal) {
              reportedTotal = r.value.totalQuestionsInFile;
            }
            if (r.value.totalPages) reportedPages = Math.max(reportedPages, r.value.totalPages);
          } else {
            const recoveredLocal = parsePlainQuestionsFast(textChunks[idx]);
            if (recoveredLocal.length > 0) {
              mergeRawBatch(recoveredLocal);
            }
          }
        });
      } else {
        // Media (scanned/image PDF or photo) pass — supports multi-pass continuation from client!
        let extraInstruction = '';
        if (isContinuationMode) {
          const afterCount = Math.max(0, Number(reqAfterCount) || 0);
          const skipNums = Array.isArray(reqSkipNumbers)
            ? reqSkipNumbers.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0).slice(-200)
            : [];
          const skipStems = Array.isArray(reqSkipStems)
            ? reqSkipStems.map((s) => String(s || '').trim().slice(0, 70)).filter(Boolean).slice(-12)
            : [];
          const parts: string[] = [
            `CONTINUATION PASS: We already extracted ${afterCount} question(s) from the earlier part of this document.`,
            'Do NOT repeat any previously extracted question. Continue IMMEDIATELY from the next unread question and extract the next batch (up to ~35–45 questions).',
          ];
          if (skipNums.length > 0) {
            const highest = Math.max(...skipNums);
            parts.push(`The highest question number extracted so far is #${highest}. Start from the question right after it (or any skipped numbers).`);
          }
          if (skipStems.length > 0) {
            parts.push(`Last extracted question snippets (skip these and everything before them): ${skipStems.map((s) => `"${s}"`).join(' | ')}`);
          }
          extraInstruction = parts.join('\n');
        }
        const passRes = await runExtractionPass({
          extraInstruction: extraInstruction || undefined,
          timeoutMs: CALL_TIMEOUT_MS,
        });
        mergeRawBatch(passRes.questions);
        if (passRes.totalQuestionsInFile && passRes.totalQuestionsInFile > reportedTotal) {
          reportedTotal = passRes.totalQuestionsInFile;
        }
        if (passRes.totalPages) reportedPages = Math.max(reportedPages, passRes.totalPages);
        modelHasMore = passRes.hasMoreInDocument;
      }

      // If local fast parser extracted extra questions that AI missed, merge them cleanly
      if (fastResult.questions.length > 0) {
        for (const fp of fastResult.questions) {
          const normKey = buildQuestionDedupeKey(fp.question, fp.option_a, fp.option_b);
          if (seenKeys.has(normKey)) continue;
          seenKeys.add(normKey);
          mergedQuestions.push(fp);
        }
      }

      const expectedTotal = Math.max(reportedTotal, expectedFromLocal, mergedQuestions.length);
      const totalExtractedSoFar = (Number(reqAfterCount) || 0) + mergedQuestions.length;

      // Signal client to continue scanning scanned/multi-page PDFs when more questions likely remain
      const shouldContinueMedia =
        !isImage &&
        !isTextFile &&
        !useCompactTextForPdf &&
        mergedQuestions.length > 0 &&
        (modelHasMore === true ||
          (reportedTotal > 0 && totalExtractedSoFar < reportedTotal) ||
          (modelHasMore !== false && (reportedPages > 1 || mergedQuestions.length >= 12)));

      mergedQuestions.sort((a, b) => a.questionNumber - b.questionNumber);

      const formattedText = mergedQuestions
        .map(
          (q, idx) =>
            `${q.questionNumber || idx + 1}. ${q.question}\nA. ${q.option_a}\nB. ${q.option_b}\nC. ${q.option_c}\nD. ${q.option_d}\nAnswer: ${q.correct_answer}`
        )
        .join('\n\n');

      if (!isContinuationMode && mergedQuestions.length === 0 && extractedText.trim().length < 20) {
        res.status(422).json({
          error: isImage
            ? 'Could not find readable multiple-choice questions in this image. Make sure the photo is sharp, well-lit, and shows options A–D.'
            : 'Could not find readable multiple-choice questions in this file. Make sure it contains clear A–D questions.',
        });
        return;
      }

      res.json({
        text: formattedText || extractedText,
        totalPages: reportedPages,
        expectedTotal,
        hasMore: shouldContinueMedia,
        usedAi: true,
        elapsedMs: Date.now() - startedAt,
        fileKind: isImage ? 'image' : isTextFile ? 'text' : 'pdf',
        questions: mergedQuestions,
      });
    } catch (err) {
      console.error('Gemini file parse error:', err);
      if (fastResult.questions.length > 0) {
        res.json({
          text: extractedText,
          totalPages,
          expectedTotal: Math.max(expectedFromLocal, fastResult.questions.length),
          usedAi: false,
          fastPath: true,
          elapsedMs: Date.now() - startedAt,
          fileKind: isPdf ? 'pdf' : 'text',
          questions: fastResult.questions,
        });
        return;
      }
      const msg = err instanceof Error ? err.message : '';
      const timedOut = /timed out/i.test(msg);
      res.status(timedOut ? 504 : 502).json({
        error: timedOut
          ? 'This file took too long to scan with AI. Try uploading a clearer photo or splitting the PDF into smaller sections.'
          : msg
          ? `AI could not read this file right now (${msg.slice(0, 140)}). Please try again.`
          : 'AI could not read this file right now. Please make sure it is clear and not password-protected.',
      });
    }
  });

  // Server-side AI generation of original Possible JAMB Questions (verified owner admin)
  app.post('/api/ai/generate-questions', async (req: Request, res: Response) => {
    const ownerEmail = await verifyOwnerAdminRequest(req);
    if (!ownerEmail) {
      res.status(403).json({
        error: 'Access denied. Only the verified owner administrator can generate questions.',
      });
      return;
    }
    if (!aiClient) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to generate AI practice questions.',
      });
      return;
    }

    const { subjectId, topicName, subtopicName, difficulty, count } = req.body ?? {};
    const safeSubject = String(subjectId || '').toLowerCase();
    if (!ALLOWED_SUBJECTS.has(safeSubject)) {
      res.status(400).json({ error: 'Invalid subject selected.' });
      return;
    }

    const safeTopic = String(topicName || '').trim().slice(0, 120);
    const safeSubtopic = String(subtopicName || '').trim().slice(0, 120);
    const safeDifficulty = ['easy', 'medium', 'hard'].includes(difficulty)
      ? difficulty
      : 'medium';
    const safeCount = Math.max(1, Math.min(10, Number(count) || 5));

    if (!safeTopic) {
      res.status(400).json({ error: 'Please provide a valid topic name.' });
      return;
    }

    try {
      const subjectLabel =
        safeSubject === 'english'
          ? 'English Language'
          : safeSubject.charAt(0).toUpperCase() + safeSubject.slice(1);

      const prompt = [
        `Generate ${safeCount} original, syllabus-aligned JAMB UTME style multiple-choice practice questions for ${subjectLabel}.`,
        `Topic: ${safeTopic}.`,
        safeSubtopic ? `Subtopic focus: ${safeSubtopic}.` : '',
        `Difficulty: ${safeDifficulty}.`,
        'Requirements:',
        '- Each question MUST be original (NOT copied or fabricated as a historical JAMB past question).',
        '- Provide EXACTLY 4 options (optionA, optionB, optionC, optionD).',
        '- Provide correctAnswer as one of "A", "B", "C", or "D".',
        '- Provide a VERY short, crisp explanation (1–2 sentences max). For Mathematics, Physics, or Chemistry calculations, show the brief step-by-step calculation showing how the answer is obtained.',
        '- For Mathematics/Physics/Chemistry equations, use clean LaTeX wrapped in single $...$ (e.g., $\\frac{x^2 - 1}{x - 1}$ or $\\sqrt{16}$).',
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are a senior Nigerian JAMB UTME curriculum author for science students. Write accurate, clear, original practice questions aligned to the official UTME syllabus.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                questionText: { type: 'string' },
                optionA: { type: 'string' },
                optionB: { type: 'string' },
                optionC: { type: 'string' },
                optionD: { type: 'string' },
                correctAnswer: { type: 'string', enum: ['A', 'B', 'C', 'D'] },
                explanation: { type: 'string' },
                subtopic: { type: 'string' },
              },
              required: [
                'questionText',
                'optionA',
                'optionB',
                'optionC',
                'optionD',
                'correctAnswer',
                'explanation',
                'subtopic',
              ],
            },
          },
        },
      });

      const raw = interaction.output_text?.trim() || '[]';
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        res.status(502).json({ error: 'Unexpected AI response format.' });
        return;
      }

      const items = parsed.slice(0, safeCount).map((q: Record<string, unknown>, idx: number) => ({
        id: `ai-${safeSubject}-${Date.now()}-${idx}`,
        subjectId: safeSubject,
        topicName: safeTopic,
        subtopic: String(q.subtopic || safeSubtopic || safeTopic).slice(0, 120),
        text: String(q.questionText || '').slice(0, 1200),
        options: {
          A: String(q.optionA || '').slice(0, 300),
          B: String(q.optionB || '').slice(0, 300),
          C: String(q.optionC || '').slice(0, 300),
          D: String(q.optionD || '').slice(0, 300),
        },
        correctAnswer: ['A', 'B', 'C', 'D'].includes(String(q.correctAnswer))
          ? String(q.correctAnswer)
          : 'A',
        explanation: String(q.explanation || '').slice(0, 1500),
        difficulty: safeDifficulty,
        sourceType: 'ai_possible',
        sourceReference: 'AI-generated syllabus practice (Pending Admin Review)',
        status: 'draft',
        examYear: null,
        createdAt: Date.now(),
      }));

      res.json({ questions: items });
    } catch (err) {
      console.error('Gemini generation error:', err);
      res.status(502).json({
        error: 'Failed to generate AI practice questions. Verify GEMINI_API_KEY and try again.',
      });
    }
  });

  // Server-side AI verification & answer picking for bulk-uploaded MCQs (verified owner admin)
  app.post('/api/ai/verify-bulk-answers', async (req: Request, res: Response) => {
    const ownerEmail = await verifyOwnerAdminRequest(req);
    if (!ownerEmail) {
      res.status(403).json({
        error: 'Access denied. Only the verified owner administrator can verify bulk answers.',
      });
      return;
    }
    if (!aiClient) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to verify answers with AI.',
      });
      return;
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const safeSubject = String(req.body?.subjectId || '').toLowerCase();
    const subjectLabel = ALLOWED_SUBJECTS.has(safeSubject)
      ? safeSubject === 'english'
        ? 'English Language'
        : safeSubject.charAt(0).toUpperCase() + safeSubject.slice(1)
      : 'JAMB UTME';

    interface VerifyBulkItemInput {
      index: number;
      text: string;
      options: { A: string; B: string; C: string; D: string };
    }

    const items: VerifyBulkItemInput[] = rawItems
      .slice(0, 30)
      .map((x: Record<string, unknown>, fallbackIdx: number) => {
        const opts = (x?.options || {}) as Record<string, unknown>;
        return {
          index: Number.isInteger(x?.index) ? Number(x.index) : fallbackIdx,
          text: String(x?.text || '').trim().slice(0, 1200),
          options: {
            A: String(opts.A || '').trim().slice(0, 400),
            B: String(opts.B || '').trim().slice(0, 400),
            C: String(opts.C || '').trim().slice(0, 400),
            D: String(opts.D || '').trim().slice(0, 400),
          },
        };
      })
      .filter(
        (x: VerifyBulkItemInput) =>
          x.text.length > 0 && x.options.A && x.options.B && x.options.C && x.options.D
      );

    if (items.length === 0) {
      res.json({ results: [] });
      return;
    }

    try {
      const promptLines = items.map(
        (it) =>
          `[${it.index}] ${it.text}\nA) ${it.options.A}\nB) ${it.options.B}\nC) ${it.options.C}\nD) ${it.options.D}`
      );
      const prompt = [
        `Subject: ${subjectLabel}`,
        'Solve every multiple-choice question independently from first principles and select the ONE factually, mathematically, grammatically, or scientifically correct option letter ("A", "B", "C", or "D").',
        'For calculations, double-check arithmetic and units carefully. For English Language, apply standard British/JAMB UTME grammar, vocabulary, stress, and comprehension rules.',
        'Include a crisp 1-sentence explanation proving why the selected option is right (use clean $...$ LaTeX if math/science formulas appear). Refer to the answer concept or value directly rather than mentioning option letters like A, B, C, or D so the explanation stays accurate if options are shuffled.',
        '',
        ...promptLines,
      ].join('\n');

      const runVerifyModel = (modelName: string) =>
        aiClient.interactions.create({
          model: modelName,
          input: prompt,
          system_instruction:
            'You are an expert Nigerian JAMB UTME chief examiner. Your job is to determine the strictly correct answer option (A, B, C, or D) for every submitted question with maximum accuracy and give a brief 1-sentence justification.',
          generation_config: {
            thinking_level: modelName === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
          },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  index: { type: 'integer', description: 'Exact numeric index matching [index] in the prompt.' },
                  correctAnswer: {
                    type: 'string',
                    enum: ['A', 'B', 'C', 'D'],
                    description: 'The single unambiguously correct option letter.',
                  },
                  explanation: {
                    type: 'string',
                    description: 'Concise 1-sentence explanation why this option is correct.',
                  },
                },
                required: ['index', 'correctAnswer', 'explanation'],
              },
            },
          },
        });

      const interaction = await runGeminiWithQuotaGuard({
        primaryModel: 'gemini-3.5-flash-lite',
        fallbackModel: 'gemini-helium',
        label: 'verify-bulk-answers',
        callModel: runVerifyModel,
      });

      const rawText = (interaction.output_text || '[]').trim();
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      const allowedIndices = new Set(items.map((i) => i.index));
      const results = (Array.isArray(parsed) ? parsed : [])
        .map((row: Record<string, unknown>) => {
          const idx = Number(row?.index);
          const ans = String(row?.correctAnswer || '').trim().toUpperCase();
          const exp = String(row?.explanation || '').trim().slice(0, 600);
          if (!Number.isInteger(idx) || !allowedIndices.has(idx)) return null;
          if (!['A', 'B', 'C', 'D'].includes(ans)) return null;
          return { index: idx, correctAnswer: ans as 'A' | 'B' | 'C' | 'D', explanation: exp };
        })
        .filter((r): r is { index: number; correctAnswer: 'A' | 'B' | 'C' | 'D'; explanation: string } => Boolean(r));

      res.json({ results });
    } catch (err) {
      if (isGeminiRateLimitError(err)) {
        const info = buildRateLimitResponse(err, 'AI answer verification');
        console.warn('AI bulk answer verify rate limited:', getGeminiErrorText(err).slice(0, 220));
        res.status(info.status).json({ error: info.error, retryAfterSec: info.retryAfterSec });
        return;
      }
      const msg = err instanceof Error ? err.message : 'AI answer verification failed.';
      console.error('AI bulk answer verify error:', msg);
      res.status(502).json({
        error: `AI answer verification failed: ${msg.slice(0, 200)}`,
      });
    }
  });

  // ---------------------------------------------------------------------------
  // AI Subject Learning Mode — Textbook Chapters with Persistent Shared Cache
  // ---------------------------------------------------------------------------
  const STUDY_LESSONS_FILE = path.resolve(ROOT_DIR, 'data', 'study_lessons.json');

  const readLessonsCache = (): Record<string, Record<string, unknown>> => {
    try {
      if (!fs.existsSync(STUDY_LESSONS_FILE)) return {};
      const raw = fs.readFileSync(STUDY_LESSONS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };

  const writeLessonsCache = (cache: Record<string, Record<string, unknown>>) => {
    fs.mkdirSync(path.dirname(STUDY_LESSONS_FILE), { recursive: true });
    fs.writeFileSync(STUDY_LESSONS_FILE, JSON.stringify(cache, null, 2), { mode: 0o600 });
  };

  // ---------------------------------------------------------------------------
  // Concise Short Explanations & Math Workings — Fast In-Memory + Disk Cache
  // ---------------------------------------------------------------------------
  const QUESTION_EXPLANATIONS_FILE = path.resolve(ROOT_DIR, 'data', 'question_explanations.json');

  const explanationsCacheMap = new Map<string, string>();
  try {
    if (fs.existsSync(QUESTION_EXPLANATIONS_FILE)) {
      const raw = fs.readFileSync(QUESTION_EXPLANATIONS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof v === 'string' && v.trim()) {
            explanationsCacheMap.set(k, v.trim());
          }
        }
      }
    }
  } catch {
    // Start with empty in-memory cache if disk file is missing/corrupt
  }

  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let flushInProgress = false;
  let flushPending = false;

  const flushExplanationsToDisk = async () => {
    if (flushInProgress) {
      flushPending = true;
      return;
    }
    flushInProgress = true;
    try {
      await fs.promises.mkdir(path.dirname(QUESTION_EXPLANATIONS_FILE), { recursive: true });
      const snapshot = Object.fromEntries(explanationsCacheMap.entries());
      await fs.promises.writeFile(
        QUESTION_EXPLANATIONS_FILE,
        JSON.stringify(snapshot, null, 2),
        { mode: 0o600 }
      );
    } catch (err) {
      console.error('Failed to persist explanations cache:', err);
    } finally {
      flushInProgress = false;
      if (flushPending) {
        flushPending = false;
        scheduleExplanationsFlush();
      }
    }
  };

  const scheduleExplanationsFlush = () => {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flushExplanationsToDisk();
    }, 500);
  };

  const inflightExplainMap = new Map<string, Promise<string>>();

  const EXPLAIN_FAST_MODEL = 'gemini-3.5-flash-lite';

  type ExplainInput = {
    id: string;
    subjectId: string;
    text: string;
    options: Record<string, string>;
    correctAnswer: string;
  };

  const formatSubjectName = (subjectId: string) =>
    subjectId === 'english'
      ? 'English Language'
      : subjectId.charAt(0).toUpperCase() + subjectId.slice(1);

  const generateSingleShortExplanation = async (item: ExplainInput): Promise<string> => {
    if (!aiClient) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }
    const subj = formatSubjectName(item.subjectId);
    const opts = ['A', 'B', 'C', 'D']
      .map((k) => `${k}. ${String(item.options?.[k] || '').trim()}`)
      .join(' | ');

    const interaction = await aiClient.interactions.create({
      model: EXPLAIN_FAST_MODEL,
      system_instruction:
        'Write a very short, direct Nigerian UTME answer explanation (1-2 short sentences, ~15-35 words max). No preamble like "The correct answer is...". For calculations/math, show brief steps using inline LaTeX ($...$) and verify arithmetic. Output plain text only.',
      input: `Subject: ${subj}\nQ: ${item.text}\nOptions: ${opts}\nCorrect: ${item.correctAnswer}`,
      generation_config: {
        thinking_level: 'minimal',
        max_output_tokens: 180,
      },
      store: false,
    });

    const cleaned = String(interaction.output_text || '')
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/^["'`]+|["'`]+$/g, '')
      .slice(0, 600);
    return cleaned;
  };

  const generateShortExplanationsBatch = async (
    items: ExplainInput[]
  ): Promise<Array<{ id: string; explanation: string }>> => {
    if (!aiClient) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }

    const formatted = items
      .map((item, i) => {
        const subj = formatSubjectName(item.subjectId);
        const opts = ['A', 'B', 'C', 'D']
          .map((k) => `${k}. ${String(item.options?.[k] || '').trim()}`)
          .join(' | ');
        return `[#${i + 1} | ID: ${item.id} | Subject: ${subj}]\nQuestion: ${item.text}\nOptions: ${opts}\nCorrect Option: ${item.correctAnswer}`;
      })
      .join('\n\n');

    const runBatchModel = async (modelName: string) =>
      aiClient.interactions.create({
        model: modelName,
        system_instruction: [
          'You write crisp, accurate, student-friendly Nigerian UTME CBT summary explanations.',
          'Strict rules:',
          '- Keep EVERY explanation concise: 1 to 2 short sentences max (a clear summary of WHY the correct option is right, with zero fluff and no "The correct answer is..." preamble).',
          '- For conceptual questions (Biology, English, theory Chemistry/Physics): state the core rule, definition, or key fact in ~12–28 words.',
          '- For Mathematics and ANY calculation question in Physics or Chemistry: show the brief step-by-step calculation proving the answer (double-check all arithmetic!). Use clean inline LaTeX wrapped in single $...$ (e.g., Add 3: $2x = 10 \\Rightarrow x = 5$.).',
          '- Keep language simple and direct for secondary school students.',
          '- Return EXACTLY one entry per input question ID.',
        ].join('\n'),
        input: `Write a concise summary explanation (with brief calculation where numerical/math) for each question below:\n\n${formatted}`,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              explanations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    explanation: { type: 'string' },
                  },
                  required: ['id', 'explanation'],
                },
              },
            },
            required: ['explanations'],
          },
        },
      });

    const interaction = await runGeminiWithQuotaGuard({
      primaryModel: EXPLAIN_FAST_MODEL,
      fallbackModel: 'gemini-helium',
      label: 'generateShortExplanationsBatch',
      callModel: runBatchModel,
    });

    const rawText = String(interaction.output_text || '{}').trim();
    const cleanedJson = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    let parsed: { explanations?: Array<{ id?: string; explanation?: string }> } = {};
    try {
      parsed = JSON.parse(cleanedJson);
    } catch {
      const startIdx = cleanedJson.indexOf('{');
      const endIdx = cleanedJson.lastIndexOf('}');
      if (startIdx >= 0 && endIdx > startIdx) {
        parsed = JSON.parse(cleanedJson.slice(startIdx, endIdx + 1));
      }
    }
    const list = Array.isArray(parsed.explanations) ? parsed.explanations : [];
    const allowedIds = new Set(items.map((x) => x.id));
    return list
      .map((entry) => ({
        id: String(entry.id || '').trim(),
        explanation: String(entry.explanation || '').trim().replace(/\s+/g, ' ').slice(0, 600),
      }))
      .filter((entry) => allowedIds.has(entry.id) && entry.explanation.length >= 6);
  };

  app.post('/api/ai/explain-cache', (req: Request, res: Response) => {
    const rawIds = Array.isArray(req.body?.questionIds) ? req.body.questionIds : [];
    const explanations: Record<string, string> = {};
    for (const raw of rawIds.slice(0, 80)) {
      const safeId = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
      if (!safeId) continue;
      const hit = explanationsCacheMap.get(safeId);
      if (hit) explanations[safeId] = hit;
    }
    res.json({ explanations });
  });

  const explainRateMap = new Map<string, { count: number; resetAt: number }>();
  const moderateRateMap = new Map<string, { count: number; resetAt: number }>();

  const checkRateLimit = (
    map: Map<string, { count: number; resetAt: number }>,
    key: string,
    maxPerMin: number
  ): boolean => {
    const now = Date.now();
    const rec = map.get(key);
    if (!rec || now >= rec.resetAt) {
      map.set(key, { count: 1, resetAt: now + 60_000 });
      return true;
    }
    if (rec.count >= maxPerMin) return false;
    rec.count += 1;
    return true;
  };

  // Pure English + Anti-Pidgin + Anti-Shorthand moderation for text AND voice notes
  app.post('/api/chat/moderate', async (req: Request, res: Response) => {
    const caller = await verifySignedInRequest(req);
    if (!caller || !caller.emailVerified) {
      res.status(401).json({
        allowed: false,
        reason: 'Please sign in with a verified email account to send messages.',
      });
      return;
    }
    if (!checkRateLimit(moderateRateMap, caller.uid, 30)) {
      res.status(429).json({
        allowed: false,
        reason: 'You are sending messages too quickly. Please wait a moment and try again.',
      });
      return;
    }

    const { type, text, audioUrl } = req.body ?? {};

    if (type === 'text') {
      const cleanText = String(text || '').trim().slice(0, 1200);
      if (!cleanText) {
        res.status(400).json({ allowed: false, reason: 'Message cannot be empty.' });
        return;
      }
      // 1. Instant deterministic filter (catches u, ur, r, pls, wat, Pidgin, insults)
      const localCheck = checkPureEnglishText(cleanText);
      if (!localCheck.allowed) {
        res.json({
          allowed: false,
          reason: localCheck.reason,
          suggestion: localCheck.suggestion,
        });
        return;
      }
      // 2. AI semantic check for subtle Pidgin English or disguised shorthand
      if (!aiClient) {
        res.json({ allowed: true });
        return;
      }
      try {
        const interaction = await aiClient.interactions.create({
          model: EXPLAIN_FAST_MODEL,
          system_instruction: [
            'You are a strict English-only moderator for a Nigerian JAMB UTME science student study group.',
            'Reject (allowed: false) if the message contains ANY of the following:',
            '1. Nigerian Pidgin English (e.g. "no be small", "you don try", "e go better", "make we", "na him", "wetin", "abeg", "dey", etc.).',
            '2. Text-message shorthand or abbreviated words (e.g. "u" for "you", "ur", "r", "pls", "thx", "wat", "b4", "cuz", "idk", "lol", "gm", "wanna", "gonna", etc.).',
            '3. Insults, harassment, bullying, profanity, or disrespectful speech.',
            'ALLOW standard English, greetings, polite questions, option letters like "option B", and math/science formulas or units (like "x = 5", "10 N", "H2O").',
            'If denied, give a short, polite, clear reason explaining what was denied and how to say it in full standard English.',
          ].join('\n'),
          input: `Check this study group message:\n"${cleanText}"`,
          generation_config: { thinking_level: 'minimal' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                allowed: { type: 'boolean' },
                reason: { type: 'string' },
                suggestion: { type: 'string' },
              },
              required: ['allowed', 'reason'],
            },
          },
        });
        const parsed = JSON.parse((interaction.output_text || '{}').trim()) as {
          allowed?: boolean;
          reason?: string;
          suggestion?: string;
        };
        if (parsed.allowed === false) {
          res.json({
            allowed: false,
            reason:
              String(parsed.reason || '').slice(0, 260) ||
              'Denied: Only pure, standard English is allowed in Study Chat.',
            suggestion: String(parsed.suggestion || '').slice(0, 200) || undefined,
          });
          return;
        }
        res.json({ allowed: true });
      } catch (err) {
        console.warn('Text moderation AI fallback (allowing clean deterministic text):', err);
        res.json({ allowed: true });
      }
      return;
    }

    if (type === 'voice') {
      const dataUrl = String(audioUrl || '');
      const m = dataUrl.match(/^data:(audio\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/);
      if (!m || dataUrl.length > 460000) {
        res.status(400).json({ allowed: false, reason: 'Invalid voice note format.' });
        return;
      }
      if (!aiClient) {
        res.json({ allowed: true });
        return;
      }
      const mimeType = m[1].toLowerCase();
      const base64Audio = m[2];
      try {
        const interaction = await aiClient.interactions.create({
          model: EXPLAIN_FAST_MODEL,
          system_instruction: [
            'You transcribe and moderate voice notes for a Nigerian JAMB UTME science study group.',
            'Listen to the audio and transcribe what is spoken.',
            'Deny (allowed: false) if the speaker uses:',
            '1. Nigerian Pidgin English (even a single phrase like "wetin", "abeg", "no wahala", "i dey", "how far", "make we", "e don", "na so", "comot", etc.).',
            '2. Insults, abuse, shouting, profanity, or disrespectful language.',
            'Allow clear, polite standard English (Nigerian English accent is completely welcome as long as the grammar and words are standard English!).',
            'If audio is mostly silence or unintelligible noise, deny politely asking them to re-record clearly in English.',
          ].join('\n'),
          input: [
            {
              type: 'text',
              text: 'Listen to this study group voice note, transcribe it, and decide if it strictly uses polite standard English (no Pidgin English, no abuse).',
            },
            {
              type: 'audio',
              data: base64Audio,
              mime_type: mimeType,
            },
          ],
          generation_config: { thinking_level: 'minimal' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                allowed: { type: 'boolean' },
                transcript: { type: 'string' },
                reason: { type: 'string' },
              },
              required: ['allowed', 'transcript', 'reason'],
            },
          },
        });
        const parsed = JSON.parse((interaction.output_text || '{}').trim()) as {
          allowed?: boolean;
          transcript?: string;
          reason?: string;
        };
        const transcript = String(parsed.transcript || '').trim();
        // Also run our strict deterministic Pidgin check on the transcript
        if (transcript) {
          const transcriptCheck = checkPureEnglishText(transcript);
          if (!transcriptCheck.allowed) {
            res.json({
              allowed: false,
              reason:
                'Denied: Your voice note contained Pidgin English or disrespectful language. Please re-record in pure standard English.',
              transcript: transcript.slice(0, 200),
            });
            return;
          }
        }
        if (parsed.allowed === false) {
          res.json({
            allowed: false,
            reason:
              String(parsed.reason || '').slice(0, 260) ||
              'Denied: Voice notes must be spoken in clear, polite standard English (no Pidgin English).',
            transcript: transcript.slice(0, 200),
          });
          return;
        }
        res.json({ allowed: true, transcript: transcript.slice(0, 200) });
      } catch (err) {
        console.warn('Voice note moderation check failed:', err);
        res.status(503).json({
          allowed: false,
          reason:
            'Could not verify this voice note for pure English right now. Please try sending again in a moment.',
        });
      }
      return;
    }

    res.status(400).json({ allowed: false, reason: 'Invalid moderation type.' });
  });

  // AI Question Verifier for TopicEdge Competition Q&A tab
  // Ensures students only post genuine academic/UTME questions (text or image) before sending.
  const verifyQRateMap = new Map<string, { count: number; resetAt: number }>();
  app.post('/api/chat/verify-question', async (req: Request, res: Response) => {
    const callerKey =
      (typeof req.ip === 'string' && req.ip) ||
      String(req.headers['x-forwarded-for'] || 'guest').split(',')[0].trim();
    if (!checkRateLimit(verifyQRateMap, callerKey, 25)) {
      res.status(429).json({
        verified: false,
        reason: 'Too many verification checks in a minute. Please wait briefly and try again.',
      });
      return;
    }

    const cleanText = String(req.body?.text || '').trim().slice(0, 1500);
    const imageDataUrl = String(req.body?.imageDataUrl || '').trim();
    let base64Image = '';
    let imageMime = '';
    if (imageDataUrl) {
      const m = imageDataUrl.match(
        /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i
      );
      if (!m || imageDataUrl.length > 4_000_000) {
        res.status(400).json({
          verified: false,
          reason: 'Please upload a valid JPG, PNG, or WEBP image (under 3 MB).',
        });
        return;
      }
      imageMime = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
      base64Image = m[2];
    }

    if (!cleanText && !base64Image) {
      res.status(400).json({
        verified: false,
        reason: 'Type a question or attach a clear photo of a question first.',
      });
      return;
    }

    // Deterministic fallback when GEMINI_API_KEY is not configured
    const runFallbackCheck = () => {
      if (base64Image) {
        return {
          verified: true,
          subject: 'General Science',
          reason: 'Image attached for Q&A (AI service offline — verified via fallback).',
        };
      }
      const lower = cleanText.toLowerCase();
      const hasQuestionPattern =
        cleanText.includes('?') ||
        /\b(calculate|solve|find|define|explain|what|which|who|when|why|how|simplify|factori[sz]e|balance|state|name|list|compute|evaluate|determine|derive|show that|if x|given that)\b/i.test(
          lower
        ) ||
        /[=+\-*/^√]/.test(cleanText);
      const isCasualOnly =
        /^(hi|hey|hello|good morning|good afternoon|good evening|how are you|who won|thanks|thank you|ok|okay|lol|nice|welcome|congrats|congratulations)[!.?\s]*$/i.test(
          lower
        );
      if (isCasualOnly || cleanText.length < 8 || !hasQuestionPattern) {
        return {
          verified: false,
          reason:
            'This does not look like an academic or UTME question. Please post a clear study question, or use TopicEdge Interaction for general chatting.',
        };
      }
      return {
        verified: true,
        subject: 'UTME Question',
        reason: 'Question verified for the Q&A board.',
      };
    };

    if (!aiClient) {
      res.json(runFallbackCheck());
      return;
    }

    try {
      const inputBlocks: Array<Record<string, unknown>> = [
        {
          type: 'text',
          text: [
            'Inspect the submission below and decide if it is a genuine academic / JAMB UTME / secondary-school question (or math/science problem/equation to be solved).',
            cleanText ? `Submitted text:\n"""${cleanText}"""` : 'No text provided — inspect the attached image.',
          ].join('\n\n'),
        },
      ];
      if (base64Image) {
        inputBlocks.push({
          type: 'image',
          data: base64Image,
          mime_type: imageMime,
        });
      }

      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        system_instruction: [
          'You are the strict AI Question Verifier for TopicEdge Competition Q&A (a Nigerian JAMB UTME science prep app: Biology, Chemistry, Physics, English Language, Mathematics).',
          'Return verified: true ONLY if the submitted text and/or image clearly contains a genuine academic question, exam problem, math/physics/chemistry equation to solve, or textbook question screenshot.',
          'Return verified: false if it is casual chatting, greetings ("hi", "hello", "good morning"), congratulations, jokes, memes, selfies, random photos, payment receipts, advertisements, or gibberish.',
          'Keep reason short (1 sentence, plain English). If verified is true, detect subject as one of: Biology, Chemistry, Physics, English Language, Mathematics, or General Science.',
        ].join('\n'),
        input: inputBlocks as never,
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              verified: { type: 'boolean' },
              subject: { type: 'string' },
              reason: { type: 'string' },
            },
            required: ['verified', 'reason'],
          },
        },
      });

      const parsed = JSON.parse((interaction.output_text || '{}').trim()) as {
        verified?: boolean;
        subject?: string;
        reason?: string;
      };
      if (parsed.verified === true) {
        res.json({
          verified: true,
          subject: String(parsed.subject || 'UTME Question').slice(0, 40),
          reason:
            String(parsed.reason || 'Verified academic question.').slice(0, 220),
        });
        return;
      }
      res.json({
        verified: false,
        reason:
          String(
            parsed.reason ||
              'Not a valid academic question. Please submit a real UTME question or use TopicEdge Interaction for general chat.'
          ).slice(0, 260),
      });
    } catch (err) {
      console.warn('AI question verification fallback:', err);
      res.json(runFallbackCheck());
    }
  });

  // =========================================================================
  // AI Question Assistant (replaces generic Group Chat)
  // Connects to real Supabase competition & learning records (anonymized)
  // and uses Google Search grounding for current educational questions.
  // =========================================================================
  const aiAssistantRateMap = new Map<string, { count: number; resetAt: number }>();

  interface CachedAiAnalytics {
    fetchedAt: number;
    summaryJson: string;
    hasScores: boolean;
    latestRoundId: string;
    latestCount: number;
    passedCount: number;
    passedPct: number;
    averageCount: number;
    averagePct: number;
    failedCount: number;
    failedPct: number;
    passedMin: number;
    avgMin: number;
    highest: { name: string; scoreOver400: number; timeUsedSec: number } | null;
    lowest: { name: string; scoreOver400: number } | null;
    mostImproved: Array<{ name: string; delta: number; latest: number; rounds: number }>;
    mostConsistent: Array<{ name: string; avgScore: number; rounds: number }>;
  }

  let aiAnalyticsCache: CachedAiAnalytics | null = null;
  const AI_ANALYTICS_CACHE_TTL_MS = 30_000;

  async function fetchCachedAiAnalytics(): Promise<CachedAiAnalytics> {
    if (aiAnalyticsCache && Date.now() - aiAnalyticsCache.fetchedAt < AI_ANALYTICS_CACHE_TTL_MS) {
      return aiAnalyticsCache;
    }

    const empty: CachedAiAnalytics = {
      fetchedAt: Date.now(),
      summaryJson:
        'Live competition database has no submitted scores yet.',
      hasScores: false,
      latestRoundId: '',
      latestCount: 0,
      passedCount: 0,
      passedPct: 0,
      averageCount: 0,
      averagePct: 0,
      failedCount: 0,
      failedPct: 0,
      passedMin: 60,
      avgMin: 40,
      highest: null,
      lowest: null,
      mostImproved: [],
      mostConsistent: [],
    };

    const { url: sbUrl, anonKey: sbKey } = readServerSupabaseEnv();
    if (!sbUrl || !sbKey) {
      aiAnalyticsCache = empty;
      return empty;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1400);
      const headers = { apikey: sbKey, Authorization: `Bearer ${sbKey}` };
      const [scoresRes, settingsRes, attemptsRes] = await Promise.all([
        fetch(
          `${sbUrl}/rest/v1/competition_scores?select=round_id,user_id,student_name,score_over_400,correct,wrong,unanswered,total,time_used_sec,submitted_at&order=submitted_at.desc&limit=400`,
          { headers, signal: controller.signal }
        ),
        fetch(
          `${sbUrl}/rest/v1/platform_settings?select=competition_passed_min_pct,competition_average_min_pct&id=eq.default&limit=1`,
          { headers, signal: controller.signal }
        ),
        fetch(
          `${sbUrl}/rest/v1/student_attempts?select=student_id,subject_id,percentage,total,correct,created_at&order=created_at.desc&limit=300`,
          { headers, signal: controller.signal }
        ),
      ]).finally(() => clearTimeout(timeout));

      const scores = scoresRes.ok
        ? ((await scoresRes.json()) as Array<{
            round_id: string;
            user_id: string;
            student_name: string;
            score_over_400: number;
            correct: number;
            wrong: number;
            unanswered: number;
            total: number;
            time_used_sec: number;
            submitted_at: string;
          }>)
        : [];
      const settingsRows = settingsRes.ok
        ? ((await settingsRes.json()) as Array<{
            competition_passed_min_pct?: number;
            competition_average_min_pct?: number;
          }>)
        : [];
      const attempts = attemptsRes.ok
        ? ((await attemptsRes.json()) as Array<{
            student_id: string;
          }>)
        : [];

      const passedMin = Number(settingsRows[0]?.competition_passed_min_pct ?? 60);
      const avgMin = Number(settingsRows[0]?.competition_average_min_pct ?? 40);

      if (scores.length === 0) {
        const result: CachedAiAnalytics = {
          ...empty,
          passedMin,
          avgMin,
          summaryJson: JSON.stringify({
            thresholds: { passedMinPct: passedMin, averageMinPct: avgMin },
            totalSubmissionsAllRounds: 0,
            message: 'No students have submitted scores for the Saturday competition yet.',
            recentCbtAttemptsCount: attempts.length,
          }),
        };
        aiAnalyticsCache = result;
        return result;
      }

      const byRound = new Map<string, typeof scores>();
      for (const s of scores) {
        const list = byRound.get(s.round_id) || [];
        list.push(s);
        byRound.set(s.round_id, list);
      }
      const latestRoundId = scores[0].round_id;
      const latest = [...(byRound.get(latestRoundId) || [])].sort(
        (a, b) => b.score_over_400 - a.score_over_400 || a.time_used_sec - b.time_used_sec
      );
      const passedList = latest.filter((r) => (r.score_over_400 / 400) * 100 >= passedMin);
      const avgList = latest.filter((r) => {
        const p = (r.score_over_400 / 400) * 100;
        return p >= avgMin && p < passedMin;
      });
      const failedList = latest.filter((r) => (r.score_over_400 / 400) * 100 < avgMin);
      const passedPct = Math.round((passedList.length / latest.length) * 1000) / 10;
      const averagePct = Math.round((avgList.length / latest.length) * 1000) / 10;
      const failedPct = Math.round((failedList.length / latest.length) * 1000) / 10;

      const byStudent = new Map<
        string,
        { name: string; scores: Array<{ score: number; at: string }> }
      >();
      for (const s of scores) {
        const rec = byStudent.get(s.user_id) || {
          name: s.student_name || 'Student',
          scores: [],
        };
        rec.scores.push({ score: Number(s.score_over_400 || 0), at: s.submitted_at });
        byStudent.set(s.user_id, rec);
      }
      const mostImproved: Array<{ name: string; delta: number; latest: number; rounds: number }> = [];
      const mostConsistent: Array<{ name: string; avgScore: number; rounds: number }> = [];
      for (const rec of byStudent.values()) {
        const sorted = [...rec.scores].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
        const avgScore = Math.round(sorted.reduce((acc, x) => acc + x.score, 0) / sorted.length);
        mostConsistent.push({ name: rec.name, avgScore, rounds: sorted.length });
        if (sorted.length >= 2) {
          mostImproved.push({
            name: rec.name,
            delta: sorted[sorted.length - 1].score - sorted[0].score,
            latest: sorted[sorted.length - 1].score,
            rounds: sorted.length,
          });
        }
      }
      mostImproved.sort((a, b) => b.delta - a.delta);
      mostConsistent.sort((a, b) => b.rounds - a.rounds || b.avgScore - a.avgScore);

      const highest = latest[0]
        ? {
            name: latest[0].student_name,
            scoreOver400: latest[0].score_over_400,
            timeUsedSec: latest[0].time_used_sec,
          }
        : null;
      const lowest = latest[latest.length - 1]
        ? {
            name: latest[latest.length - 1].student_name,
            scoreOver400: latest[latest.length - 1].score_over_400,
          }
        : null;

      const summaryJson = JSON.stringify({
        thresholds: { passedMinPct: passedMin, averageMinPct: avgMin },
        totalHistoricalRounds: byRound.size,
        latestRoundId,
        latestParticipantCount: latest.length,
        passedCount: passedList.length,
        passedPct,
        averageCount: avgList.length,
        averagePct,
        failedCount: failedList.length,
        failedPct,
        highest,
        lowest,
        top10: latest.slice(0, 10).map((r) => ({
          name: r.student_name,
          scoreOver400: r.score_over_400,
        })),
        mostImprovedStudents: mostImproved.slice(0, 5),
        mostConsistentStudents: mostConsistent.slice(0, 5),
        recentCbtAttemptsCount: attempts.length,
      });

      aiAnalyticsCache = {
        fetchedAt: Date.now(),
        summaryJson,
        hasScores: true,
        latestRoundId,
        latestCount: latest.length,
        passedCount: passedList.length,
        passedPct,
        averageCount: avgList.length,
        averagePct,
        failedCount: failedList.length,
        failedPct,
        passedMin,
        avgMin,
        highest,
        lowest,
        mostImproved,
        mostConsistent,
      };
      return aiAnalyticsCache;
    } catch {
      return aiAnalyticsCache || empty;
    }
  }

  function tryInstantCompetitionAnswer(
    question: string,
    stats: CachedAiAnalytics
  ): string | null {
    const q = question.toLowerCase();
    const isHighest =
      /(who|which student).*(highest|winner|won|first|top|best).*(competition|contest|saturday|round|latest)/.test(q) ||
      /highest score.*(competition|latest)/.test(q);
    const isPassPct =
      /(pass|passed|average|fail|failed).*(percent|percentage|rate|how many|overall|pie)/.test(q) ||
      /overall pass/.test(q);
    const isImproved =
      /improved.*(most|competition|round)/.test(q) || /most improved/.test(q);
    const isPrediction =
      /(likely|predict|probability|who will win|perform well next)/.test(q);

    if (!isHighest && !isPassPct && !isImproved && !isPrediction) return null;

    if (!stats.hasScores) {
      return 'There are no submitted Saturday competition scores in the database yet. Once students complete a competition round, I will report the verified rankings, pass percentages, and progress trends directly from those records.';
    }

    if (isHighest && stats.highest) {
      const mins = Math.floor((stats.highest.timeUsedSec || 0) / 60);
      const secs = (stats.highest.timeUsedSec || 0) % 60;
      return `In the latest recorded competition round (${stats.latestRoundId}), the highest scorer was ${stats.highest.name} with ${stats.highest.scoreOver400}/400 (completed in ${mins}m ${secs}s) out of ${stats.latestCount} participant(s).`;
    }

    if (isPassPct) {
      return `For the latest recorded competition round (${stats.latestRoundId}, ${stats.latestCount} participant(s)):\n• Passed (≥ ${stats.passedMin}%): ${stats.passedCount} student(s) (${stats.passedPct}%)\n• Average (${stats.avgMin}%–${(stats.passedMin - 0.1).toFixed(1)}%): ${stats.averageCount} student(s) (${stats.averagePct}%)\n• Failed (< ${stats.avgMin}%): ${stats.failedCount} student(s) (${stats.failedPct}%)`;
    }

    if (isImproved) {
      if (stats.mostImproved.length === 0) {
        return 'No student has completed two or more competition rounds yet, so improvement across rounds cannot be calculated from verified records yet.';
      }
      const top = stats.mostImproved[0];
      const sign = top.delta >= 0 ? '+' : '';
      return `Based on verified multi-round competition records, ${top.name} shows the largest score change (${sign}${top.delta} marks over ${top.rounds} rounds, latest score ${top.latest}/400).`;
    }

    if (isPrediction) {
      const topList = stats.mostConsistent
        .slice(0, 3)
        .map((s) => `• ${s.name} (average ${s.avgScore}/400 across ${s.rounds} round(s))`)
        .join('\n');
      return `This is only an estimate based strictly on past verified competition scores and consistency (not chat activity). Students currently showing the strongest recorded performance include:\n${topList}`;
    }

    return null;
  }

  function questionNeedsWebSearch(question: string): boolean {
    const q = question.toLowerCase();
    return /\b(202[4-9]|203\d|latest|today|current|news|recent|update|date|when will|schedule|registration|cut-?off|cutoff|syllabus change|release|result|official announcement|who is the current|president|minister|google|search|website|link)\b/.test(
      q
    );
  }

  app.post('/api/ai/assistant', async (req: Request, res: Response) => {
    const callerKey =
      (typeof req.ip === 'string' && req.ip) ||
      String(req.headers['x-forwarded-for'] || 'guest').split(',')[0].trim();
    if (!checkRateLimit(aiAssistantRateMap, callerKey, 30)) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment before asking another question.',
      });
      return;
    }

    const question = String(req.body?.question || '').trim().slice(0, 1200);
    if (!question) {
      res.status(400).json({ error: 'Please enter a question to ask the AI assistant.' });
      return;
    }

    const historyInput = Array.isArray(req.body?.history)
      ? (req.body.history as Array<{ question?: string; answer?: string }>).slice(-3)
      : [];

    const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(question)}`;
    const needsCompetitionData =
      /\b(competition|contest|score|winner|won|highest|lowest|passed|pass|failed|average|rank|leaderboard|improved|predict|likely|saturday|round|topicedge)\b/i.test(
        question
      );
    const useWebSearch = questionNeedsWebSearch(question);

    // Fetch cached Supabase stats only when relevant (keeps general Q&A instantaneous!)
    const stats = needsCompetitionData
      ? await fetchCachedAiAnalytics()
      : null;

    // Instant <50ms deterministic answer for direct competition queries
    if (stats) {
      const instant = tryInstantCompetitionAnswer(question, stats);
      if (instant) {
        res.json({
          answer: instant,
          sources: [],
          googleSearchUrl: undefined,
        });
        return;
      }
    }

    if (!aiClient) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets to enable the AI Question Assistant.',
        googleSearchUrl,
      });
      return;
    }

    try {
      const priorContext = historyInput
        .filter((h) => h.question && h.answer)
        .map((h) => `Q: ${String(h.question).slice(0, 220)}\nA: ${String(h.answer).slice(0, 320)}`)
        .join('\n');

      const systemInstruction = [
        'You are the TopicEdge UTME AI Question Assistant.',
        'Respond in clear, direct, formal standard English. Keep answers concise (usually 2 to 5 short sentences or clean bullet points) so students get quick, accurate clarity.',
        'Never invent student names, competition scores, exam dates, or official announcements. Never expose passwords, emails, or phone numbers.',
        'If verified competition data is included, rely strictly on it. Frame predictions as estimates based strictly on academic performance and consistency.',
      ].join('\n');

      const prompt = [
        stats ? `VERIFIED COMPETITION DATA:\n${stats.summaryJson}` : '',
        priorContext ? `PREVIOUS CONTEXT:\n${priorContext}` : '',
        `QUESTION: ${question}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      // Fast path: gemini-3.5-flash-lite without web search for <2s academic answers;
      // Search path: gemini-helium with google_search only when live/current web info is requested.
      const interaction = await aiClient.interactions.create({
        model: useWebSearch ? 'gemini-helium' : 'gemini-3.5-flash-lite',
        system_instruction: systemInstruction,
        input: prompt,
        ...(useWebSearch ? { tools: [{ type: 'google_search' }] } : {}),
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const answer = (interaction.output_text || '').trim();
      const sources: Array<{ url: string; title?: string }> = [];
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url) {
                  sources.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }

      if (!answer) {
        res.status(502).json({
          error: 'The AI assistant did not return a response. Please try asking again.',
          googleSearchUrl,
        });
        return;
      }

      res.json({
        answer,
        sources: sources.slice(0, 5),
        googleSearchUrl: useWebSearch ? googleSearchUrl : undefined,
      });
    } catch (err) {
      console.error('AI assistant error:', err);
      res.status(500).json({
        error: 'Could not reach the AI Question Assistant right now. Please try again in a moment.',
        googleSearchUrl,
      });
    }
  });


  // Safely serve stored AI-converted WAV voice notes
  app.get('/api/chat/voice/:filename', (req: Request, res: Response) => {
    const filename = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.wav$/.test(filename)) {
      res.status(400).json({ error: 'Invalid voice filename.' });
      return;
    }
    const targetPath = path.resolve(VOICE_DIR, filename);
    if (!targetPath.startsWith(VOICE_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Voice note not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(targetPath);
  });

  const estimateWavDurationSec = (wavBuffer: Buffer): number => {
    try {
      if (
        wavBuffer.length >= 44 &&
        wavBuffer.toString('ascii', 0, 4) === 'RIFF' &&
        wavBuffer.toString('ascii', 8, 12) === 'WAVE'
      ) {
        const byteRate = wavBuffer.readUInt32LE(28);
        let offset = 12;
        while (offset + 8 <= wavBuffer.length) {
          const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
          const chunkSize = wavBuffer.readUInt32LE(offset + 4);
          if (chunkId === 'data' && byteRate > 0) {
            return Math.max(1, Math.min(180, Math.round(chunkSize / byteRate)));
          }
          offset += 8 + chunkSize;
        }
        if (byteRate > 0) {
          return Math.max(1, Math.min(180, Math.round((wavBuffer.length - 44) / byteRate)));
        }
      }
    } catch {
      // Fallback below
    }
    // 24kHz mono 16-bit PCM = 48,000 bytes/sec
    return Math.max(1, Math.min(180, Math.round(Math.max(0, wavBuffer.length - 44) / 48000)));
  };

  // Owner-only: convert recorded voice note OR typed script into a clear Nigerian male AI voice
  app.post('/api/chat/ai-voice', async (req: Request, res: Response) => {
    const caller = await verifySignedInRequest(req);
    if (!caller) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    if (!caller.emailVerified || caller.email !== OWNER_ADMIN_EMAIL) {
      res.status(403).json({
        error: 'Access denied. Only the TopicEdge UTME owner can use the AI voice studio.',
      });
      return;
    }
    if (!audioAi) {
      res.status(503).json({
        error: 'AI voice service is not configured on the server right now.',
      });
      return;
    }

    const { mode, audioUrl, text, voice } = req.body ?? {};
    const safeVoice: 'Charon' | 'Fenrir' | 'Puck' =
      voice === 'Fenrir' || voice === 'Puck' ? voice : 'Charon';

    let finalTranscript = '';

    if (mode === 'audio') {
      const dataUrl = String(audioUrl || '');
      const m = dataUrl.match(/^data:(audio\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/);
      if (!m || dataUrl.length > 8_000_000) {
        res.status(400).json({ error: 'Please record a short voice note first (max ~60 seconds).' });
        return;
      }
      const rawMime = m[1].toLowerCase();
      const mimeType =
        rawMime === 'audio/x-m4a' || rawMime === 'audio/mp4'
          ? 'audio/mp4'
          : rawMime === 'audio/ogg'
          ? 'audio/ogg'
          : rawMime === 'audio/wav' || rawMime === 'audio/wave'
          ? 'audio/wav'
          : 'audio/webm';
      const base64Audio = m[2];
      try {
        const tx = await audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: base64Audio,
              mime_type: mimeType,
            },
            {
              type: 'text',
              text: 'Transcribe this audio accurately into clean, natural, standard English. Output only the spoken words with proper punctuation, no commentary.',
            },
          ],
          store: false,
        });
        finalTranscript = String(tx.output_text || '')
          .trim()
          .replace(/^["'`]+|["'`]+$/g, '')
          .slice(0, 1200);
        if (!finalTranscript || finalTranscript.length < 2) {
          res.status(422).json({
            error: 'Could not hear clear speech in that recording. Please speak closer to the microphone and try again.',
          });
          return;
        }
      } catch (err) {
        console.error('AI voice transcription error:', err);
        res.status(502).json({
          error: 'Could not transcribe your recording right now. Please try again or type your message.',
        });
        return;
      }
    } else if (mode === 'text') {
      finalTranscript = String(text || '').trim().slice(0, 1200);
      if (finalTranscript.length < 2) {
        res.status(400).json({ error: 'Type the message you want spoken in Nigerian male AI voice.' });
        return;
      }
    } else {
      res.status(400).json({ error: 'Invalid voice conversion mode.' });
      return;
    }

    const stylePrompt =
      'Speak as a clear, warm, confident, articulate educated Nigerian male educator speaking to JAMB science students. Natural Nigerian English accent, crisp studio clarity, smooth steady pacing, friendly authoritative tone.';

    const synthesizeWithLanguage = async (language: string) =>
      audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: finalTranscript,
            annotations: [
              {
                type: 'speech_metadata',
                style: stylePrompt,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ language, voice: safeVoice }],
        },
        store: false,
      });

    try {
      let tts;
      try {
        tts = await synthesizeWithLanguage('en-NG');
      } catch {
        // Fallback if en-NG BCP-47 tag is not supported on this endpoint version
        tts = await synthesizeWithLanguage('en-GB');
      }

      const base64Wav = String(tts.output_audio?.data || '');
      if (!base64Wav) {
        res.status(502).json({ error: 'AI voice did not return audio. Please try again.' });
        return;
      }
      const wavBuffer = Buffer.from(base64Wav, 'base64');
      if (wavBuffer.length < 100 || wavBuffer.length > 12 * 1024 * 1024) {
        res.status(502).json({ error: 'Generated voice note had an invalid size. Try a shorter message.' });
        return;
      }

      const filename = `ai-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.wav`;
      const targetPath = path.resolve(VOICE_DIR, filename);
      if (!targetPath.startsWith(VOICE_DIR + path.sep)) {
        res.status(500).json({ error: 'Invalid voice file destination.' });
        return;
      }
      fs.writeFileSync(targetPath, wavBuffer);

      res.status(201).json({
        audioUrl: `/api/chat/voice/${filename}`,
        transcript: finalTranscript,
        durationSec: estimateWavDurationSec(wavBuffer),
        voice: safeVoice,
      });
    } catch (err) {
      console.error('AI voice TTS error:', err);
      res.status(502).json({
        error: 'Could not generate the Nigerian male AI voice right now. Please try again.',
      });
    }
  });

  // Owner-only: generate 3 tough original JAMB UTME questions per subject (15 total) for TopicEdge Competition
  app.post('/api/competition/generate-tough-questions', async (req: Request, res: Response) => {
    const caller = await verifySignedInRequest(req);
    if (!caller) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    if (!caller.emailVerified || caller.email !== OWNER_ADMIN_EMAIL) {
      res.status(403).json({
        error: 'Access denied. Only the TopicEdge UTME owner can generate competition rounds.',
      });
      return;
    }
    if (!aiClient) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server right now.',
      });
      return;
    }

    const subjects: Array<'english' | 'biology' | 'chemistry' | 'physics' | 'mathematics'> = [
      'english',
      'biology',
      'chemistry',
      'physics',
      'mathematics',
    ];
    const perSubject = 3;
    const roundSeed = Date.now();

    const prompt = [
      `Generate exactly ${perSubject} CHALLENGING, exam-grade, original JAMB UTME competition questions for EACH of these 5 subjects (15 questions total):`,
      '1. english (English Language)',
      '2. biology (Biology)',
      '3. chemistry (Chemistry)',
      '4. physics (Physics)',
      '5. mathematics (Mathematics)',
      '',
      'Rules:',
      '- Every question MUST be HARD difficulty, tough tie-breaker level, and syllabus-accurate for Nigerian JAMB UTME.',
      '- Must be completely original (NOT copied from historical past questions).',
      '- Use exact lowercase subjectId values: "english", "biology", "chemistry", "physics", or "mathematics".',
      '- Provide EXACTLY 4 options (optionA, optionB, optionC, optionD) with plausible distractors.',
      '- Double-check every calculation and correctAnswer.',
      '- Provide a concise 1–2 sentence explanation (show quick calculation steps using inline $...$ LaTeX for math/science calculations).',
    ].join('\n');

    const callModel = async (model: string) =>
      aiClient.interactions.create({
        model,
        input: prompt,
        system_instruction:
          'You are a senior Nigerian JAMB UTME competition examiner creating challenging, accurate, fair multiple-choice questions for top science students.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                subjectId: {
                  type: 'string',
                  enum: ['english', 'biology', 'chemistry', 'physics', 'mathematics'],
                },
                questionText: { type: 'string' },
                optionA: { type: 'string' },
                optionB: { type: 'string' },
                optionC: { type: 'string' },
                optionD: { type: 'string' },
                correctAnswer: { type: 'string', enum: ['A', 'B', 'C', 'D'] },
                explanation: { type: 'string' },
              },
              required: [
                'subjectId',
                'questionText',
                'optionA',
                'optionB',
                'optionC',
                'optionD',
                'correctAnswer',
                'explanation',
              ],
            },
          },
        },
      });

    try {
      const interaction = await runGeminiWithQuotaGuard({
        primaryModel: 'gemini-3.5-flash-lite',
        fallbackModel: 'gemini-helium',
        label: 'competition-tough-questions',
        callModel,
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '[]');
      if (!Array.isArray(parsed)) {
        res.status(502).json({
          error: 'Unexpected AI response format. Please try again.',
        });
        return;
      }

      const counters: Record<string, number> = {};
      const allowedSet = new Set<string>(subjects);
      const questions = parsed
        .map((q: Record<string, unknown>) => {
          const rawSubj = String(q.subjectId || '').trim().toLowerCase();
          if (!allowedSet.has(rawSubj)) return null;
          const subj = rawSubj as (typeof subjects)[number];
          const count = counters[subj] || 0;
          if (count >= perSubject) return null;
          counters[subj] = count + 1;
          const text = String(q.questionText || '').trim().slice(0, 1200);
          if (text.length < 10) return null;
          return {
            id: `comp-ai-${subj}-${roundSeed}-${count + 1}`,
            subjectId: subj,
            text,
            options: {
              A: String(q.optionA || '').trim().slice(0, 300),
              B: String(q.optionB || '').trim().slice(0, 300),
              C: String(q.optionC || '').trim().slice(0, 300),
              D: String(q.optionD || '').trim().slice(0, 300),
            },
            correctAnswer: ['A', 'B', 'C', 'D'].includes(String(q.correctAnswer).toUpperCase())
              ? String(q.correctAnswer).toUpperCase()
              : 'A',
            explanation: String(q.explanation || '').trim().slice(0, 1000),
            sourceType: 'ai_tough' as const,
            examYear: null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      if (questions.length < 5) {
        res.status(502).json({
          error: 'Could not generate enough tough competition questions. Please try again.',
        });
        return;
      }

      res.json({ questions });
    } catch (err) {
      console.error('Competition tough question generation error:', err);
      if (isGeminiRateLimitError(err)) {
        const info = buildRateLimitResponse(err, 'Competition AI question generator');
        res.status(info.status).json({ error: info.error, retryAfterSec: info.retryAfterSec });
        return;
      }
      res.status(502).json({
        error: 'Could not generate tough AI competition questions right now. Please try again.',
      });
    }
  });

  // Owner-only: synthesize the weekly Saturday champion motivational voice note in Nigerian male AI voice
  app.post('/api/competition/winner-voice', async (req: Request, res: Response) => {
    const caller = await verifySignedInRequest(req);
    if (!caller) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    if (!caller.emailVerified || caller.email !== OWNER_ADMIN_EMAIL) {
      res.status(403).json({
        error: 'Access denied. Only the TopicEdge UTME owner can generate the winner voice note.',
      });
      return;
    }
    if (!audioAi) {
      res.status(503).json({
        error: 'AI voice service is not configured on the server right now.',
      });
      return;
    }

    const { winnerName, weekLabel } = req.body ?? {};
    const safeName = String(winnerName || 'Champion').trim().slice(0, 80) || 'Champion';
    const safeWeek = String(weekLabel || '').trim().slice(0, 80);
    const script = buildWinnerSpeechScript(safeName, safeWeek || undefined);

    const stylePrompt =
      'Speak as a warm, proud, inspiring educated Nigerian male educator congratulating the #1 weekly student champion. Natural Nigerian English accent, clear studio quality, heartfelt encouraging pacing.';

    const synthesizeWinner = async (language: string) =>
      audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: script,
            annotations: [
              {
                type: 'speech_metadata',
                style: stylePrompt,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ language, voice: 'Charon' }],
        },
        store: false,
      });

    try {
      let tts;
      try {
        tts = await synthesizeWinner('en-NG');
      } catch {
        tts = await synthesizeWinner('en-GB');
      }

      const base64Wav = String(tts.output_audio?.data || '');
      if (!base64Wav) {
        res.status(502).json({ error: 'AI voice did not return audio. Please try again.' });
        return;
      }
      const wavBuffer = Buffer.from(base64Wav, 'base64');
      if (wavBuffer.length < 100 || wavBuffer.length > 12 * 1024 * 1024) {
        res.status(502).json({ error: 'Generated winner voice note had an invalid size.' });
        return;
      }

      const filename = `winner-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.wav`;
      const targetPath = path.resolve(VOICE_DIR, filename);
      if (!targetPath.startsWith(VOICE_DIR + path.sep)) {
        res.status(500).json({ error: 'Invalid voice file destination.' });
        return;
      }
      fs.writeFileSync(targetPath, wavBuffer);

      res.status(201).json({
        voiceUrl: `/api/chat/voice/${filename}`,
        voiceTranscript: script,
        voiceDurationSec: estimateWavDurationSec(wavBuffer),
      });
    } catch (err) {
      console.error('Winner voice TTS error:', err);
      res.status(502).json({
        error: 'Could not generate the Nigerian male winner voice note right now. Please try again.',
      });
    }
  });

  app.post('/api/ai/explain-question', async (req: Request, res: Response) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'anon');
    if (!checkRateLimit(explainRateMap, clientIp, 20)) {
      res.status(429).json({ error: 'Too many explanation requests. Please wait a minute.' });
      return;
    }
    const { questionId, subjectId, text, options, correctAnswer } = req.body ?? {};
    const safeId = String(questionId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
    const safeSubject = String(subjectId || '').toLowerCase();
    const safeText = String(text || '').trim().slice(0, 1500);
    const safeAns = String(correctAnswer || '').trim().toUpperCase();

    if (!safeId || !ALLOWED_SUBJECTS.has(safeSubject) || !safeText || !['A', 'B', 'C', 'D'].includes(safeAns)) {
      res.status(400).json({ error: 'Invalid question details.' });
      return;
    }

    const cached = explanationsCacheMap.get(safeId);
    if (cached) {
      res.json({ explanation: cached, cached: true });
      return;
    }

    if (!aiClient) {
      res.status(503).json({
        error: 'Short explanation service is not configured right now.',
      });
      return;
    }

    try {
      let pending = inflightExplainMap.get(safeId);
      if (!pending) {
        const safeOpts = {
          A: String(options?.A || '').trim().slice(0, 400),
          B: String(options?.B || '').trim().slice(0, 400),
          C: String(options?.C || '').trim().slice(0, 400),
          D: String(options?.D || '').trim().slice(0, 400),
        };
        pending = generateSingleShortExplanation({
          id: safeId,
          subjectId: safeSubject,
          text: safeText,
          options: safeOpts,
          correctAnswer: safeAns,
        }).then((explanation) => {
          if (explanation.length >= 6) {
            explanationsCacheMap.set(safeId, explanation);
            scheduleExplanationsFlush();
          }
          return explanation;
        });
        inflightExplainMap.set(safeId, pending);
        pending.finally(() => {
          inflightExplainMap.delete(safeId);
        });
      }

      const explanation = await pending;
      if (!explanation || explanation.length < 6) {
        res.status(502).json({ error: 'Could not generate a short explanation right now.' });
        return;
      }
      res.json({ explanation, cached: false });
    } catch (err) {
      console.error('explain-question error:', err);
      res.status(500).json({ error: 'Could not generate a short explanation right now. Please try again.' });
    }
  });

  app.post('/api/admin/generate-explanations', async (req: Request, res: Response) => {
    const ownerEmail = await verifyOwnerAdminRequest(req);
    if (!ownerEmail) {
      res.status(403).json({
        error: 'Access denied. Only the verified owner administrator can batch-generate explanations.',
      });
      return;
    }
    if (!aiClient) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const rawList = Array.isArray(req.body?.questions) ? req.body.questions : [];
    const items: ExplainInput[] = rawList
      .slice(0, 20)
      .map((q: Record<string, unknown>) => ({
        id: String(q?.id || '').trim().slice(0, 120),
        subjectId: String(q?.subjectId || '').toLowerCase(),
        text: String(q?.text || '').trim().slice(0, 1500),
        options: {
          A: String((q?.options as Record<string, unknown> | undefined)?.A || '').trim().slice(0, 400),
          B: String((q?.options as Record<string, unknown> | undefined)?.B || '').trim().slice(0, 400),
          C: String((q?.options as Record<string, unknown> | undefined)?.C || '').trim().slice(0, 400),
          D: String((q?.options as Record<string, unknown> | undefined)?.D || '').trim().slice(0, 400),
        },
        correctAnswer: String(q?.correctAnswer || '').trim().toUpperCase(),
      }))
      .filter(
        (x: ExplainInput) =>
          Boolean(x.id) &&
          ALLOWED_SUBJECTS.has(x.subjectId) &&
          Boolean(x.text) &&
          ['A', 'B', 'C', 'D'].includes(x.correctAnswer)
      );

    if (items.length === 0) {
      res.status(400).json({ error: 'No valid questions provided.' });
      return;
    }

    try {
      const results = await generateShortExplanationsBatch(items);
      if (results.length > 0) {
        for (const r of results) {
          explanationsCacheMap.set(r.id, r.explanation);
        }
        scheduleExplanationsFlush();
      }
      res.json({ explanations: results });
    } catch (err) {
      console.error('admin generate-explanations error:', err);
      res.status(500).json({ error: 'Could not generate explanations right now. Please try again.' });
    }
  });

  app.post('/api/admin/sort-question-topics', async (req: Request, res: Response) => {
    const ownerEmail = await verifyOwnerAdminRequest(req);
    if (!ownerEmail) {
      res.status(403).json({
        error: 'Access denied. Only the verified owner administrator can use AI topic sorting.',
      });
      return;
    }
    if (!aiClient) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const safeSubject = String(req.body?.subjectId || '').toLowerCase();
    const rawTopics = Array.isArray(req.body?.topics) ? req.body.topics : [];
    const rawQuestions = Array.isArray(req.body?.questions) ? req.body.questions : [];

    if (!ALLOWED_SUBJECTS.has(safeSubject)) {
      res.status(400).json({ error: 'Please select a valid subject.' });
      return;
    }

    const validTopics: Array<{ id: string; name: string; subtopics: string[] }> = rawTopics
      .slice(0, 60)
      .map((t: Record<string, unknown>) => ({
        id: String(t?.id || '').trim().slice(0, 80),
        name: String(t?.name || '').trim().slice(0, 140),
        subtopics: Array.isArray(t?.subtopics)
          ? t.subtopics.slice(0, 8).map((s) => String(s || '').trim().slice(0, 80)).filter(Boolean)
          : [],
      }))
      .filter((t: { id: string; name: string }) => Boolean(t.id) && Boolean(t.name));

    const items: Array<{ index: number; text: string; optionsText: string }> = rawQuestions
      .slice(0, 30)
      .map((q: Record<string, unknown>, i: number) => ({
        index: typeof q?.index === 'number' ? q.index : i,
        text: String(q?.text || '').trim().slice(0, 600),
        optionsText: String(q?.optionsText || '').trim().slice(0, 260),
      }))
      .filter((q: { text: string }) => q.text.length > 0);

    if (validTopics.length === 0 || items.length === 0) {
      res.status(400).json({ error: 'Provide at least one topic and one question to sort.' });
      return;
    }

    const allowedTopicIds = new Set(validTopics.map((t) => t.id));
    const topicCatalog = validTopics
      .map(
        (t) =>
          `- id: "${t.id}" | name: "${t.name}"${
            t.subtopics.length ? ` | subtopics: ${t.subtopics.join(', ')}` : ''
          }`
      )
      .join('\n');

    const questionBlock = items
      .map(
        (q) =>
          `[${q.index}] ${q.text}${q.optionsText ? ` (Options: ${q.optionsText})` : ''}`
      )
      .join('\n');

    try {
      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        system_instruction: [
          `You classify Nigerian JAMB UTME ${formatSubjectName(safeSubject)} exam questions into the SINGLE BEST matching syllabus topic ID from the provided list.`,
          'Rules:',
          '- Return ONLY exact topic IDs from the provided list. Never invent new IDs.',
          '- Classify every single input question index.',
          '- Pick the most specific matching topic based on the question concepts and options.',
        ].join('\n'),
        input: `Available ${formatSubjectName(safeSubject)} Topics:\n${topicCatalog}\n\nQuestions to Sort:\n${questionBlock}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              assignments: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    index: { type: 'integer' },
                    topicId: { type: 'string' },
                  },
                  required: ['index', 'topicId'],
                },
              },
            },
            required: ['assignments'],
          },
        },
      });

      const parsed = JSON.parse((interaction.output_text || '{}').trim()) as {
        assignments?: Array<{ index?: number; topicId?: string }>;
      };
      const assignments = (Array.isArray(parsed.assignments) ? parsed.assignments : [])
        .map((a) => ({
          index: Number(a?.index),
          topicId: String(a?.topicId || '').trim(),
        }))
        .filter((a) => Number.isFinite(a.index) && allowedTopicIds.has(a.topicId));

      res.json({ assignments });
    } catch (err) {
      console.error('admin sort-question-topics error:', err);
      res.status(500).json({ error: 'Could not auto-sort topics right now. Please try again.' });
    }
  });

  app.post('/api/admin/scan-missing-diagrams', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const ownerEmail = await verifyOwnerAdminRequest(req);
    if (!ownerEmail) {
      res.status(403).json({
        error: 'Access denied. Only the verified owner administrator can scan for missing diagrams.',
      });
      return;
    }
    if (!aiClient) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const rawQuestions = Array.isArray(req.body?.questions) ? req.body.questions : [];
    const items: Array<{ id: string; subjectId: string; text: string; optionsText: string }> = rawQuestions
      .slice(0, 80)
      .map((q: Record<string, unknown>) => ({
        id: String(q?.id || '').trim().slice(0, 120),
        subjectId: String(q?.subjectId || '').trim().slice(0, 20),
        text: String(q?.text || '').trim().slice(0, 420),
        optionsText: String(q?.optionsText || '').trim().slice(0, 180),
      }))
      .filter((q: { id: string; text: string }) => Boolean(q.id) && q.text.length > 0);

    if (items.length === 0) {
      res.status(400).json({ error: 'Provide at least one question to scan.' });
      return;
    }

    const questionBlock = items
      .map(
        (q, idx) =>
          `${idx}|${q.subjectId.slice(0, 3)}|${q.text}${q.optionsText ? ` [${q.optionsText}]` : ''}`
      )
      .join('\n');

    const runScanModel = async (modelName: string) =>
      aiClient.interactions.create({
        model: modelName,
        system_instruction: [
          'Inspect Nigerian JAMB UTME questions that have NO attached diagram/image.',
          'Return ONLY the indices of questions that genuinely REQUIRE a missing diagram, figure, graph, chart, histogram, circuit, table, map, geometric drawing, or labelled illustration to answer accurately.',
          'Do NOT flag pure text/calculation questions (e.g. "significant figures", "figure of speech", or fully described problems).',
          'Keep reason r under 8 words (e.g. "Needs plant cell diagram", "Missing velocity-time graph").',
          'If none need a diagram, return {"f":[]}.',
        ].join('\n'),
        input: questionBlock,
        generation_config: {
          thinking_level: 'minimal',
          max_output_tokens: 1024,
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              f: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    i: { type: 'integer' },
                    r: { type: 'string' },
                  },
                  required: ['i', 'r'],
                },
              },
            },
            required: ['f'],
          },
        },
      });

    try {
      const interaction = await runGeminiWithQuotaGuard({
        primaryModel: EXPLAIN_FAST_MODEL,
        fallbackModel: 'gemini-helium',
        label: 'scan-missing-diagrams',
        callModel: runScanModel,
      });

      const rawText = String(interaction.output_text || '{}').trim();
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      let parsed: { f?: Array<{ i?: number; r?: string }> } = {};
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        const startIdx = cleaned.indexOf('{');
        const endIdx = cleaned.lastIndexOf('}');
        if (startIdx >= 0 && endIdx > startIdx) {
          parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
        }
      }

      const flaggedByIndex = new Map<number, string>();
      const rawFlagged = Array.isArray(parsed.f) ? parsed.f : [];
      for (const entry of rawFlagged) {
        const idx = Number(entry?.i);
        if (Number.isInteger(idx) && idx >= 0 && idx < items.length) {
          flaggedByIndex.set(
            idx,
            String(entry?.r || '').trim().slice(0, 120) || 'Needs missing diagram'
          );
        }
      }

      const results = items.map((q, idx) => ({
        id: q.id,
        diagramRequired: flaggedByIndex.has(idx),
        reason: flaggedByIndex.get(idx) || '',
      }));

      res.json({ results, elapsedMs: Date.now() - startedAt });
    } catch (err) {
      if (isGeminiRateLimitError(err)) {
        const info = buildRateLimitResponse(err, 'AI diagram scan');
        console.warn('admin scan-missing-diagrams rate limited:', getGeminiErrorText(err).slice(0, 220));
        res.status(info.status).json({ error: info.error, retryAfterSec: info.retryAfterSec });
        return;
      }
      console.error('admin scan-missing-diagrams error:', getGeminiErrorText(err).slice(0, 260));
      res.status(500).json({ error: 'Could not scan for missing diagrams right now. Please try again.' });
    }
  });

  // ---------------------------------------------------------------------------
  // JAMB RECOMMENDED NOVELS (Chapter-by-chapter library + PDF/photo OCR upload)
  // ---------------------------------------------------------------------------
  type ServerNovelChapterMeta = {
    id: string;
    novelId: string;
    chapterNumber: number;
    title: string;
    summary: string;
    wordCount: number;
    sourceFileName?: string;
    status: 'draft' | 'published';
    createdAt: number;
    updatedAt: number;
  };
  type ServerNovel = {
    id: string;
    title: string;
    author: string;
    examYear: string;
    description: string;
    coverUrl: string;
    status: 'draft' | 'published';
    chapters: ServerNovelChapterMeta[];
    createdAt: number;
    updatedAt: number;
  };

  const sanitizeNovelId = (raw: unknown): string =>
    String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80);

  const readNovelsStore = (): ServerNovel[] => {
    try {
      if (!fs.existsSync(NOVELS_META_FILE)) return [];
      const parsed = JSON.parse(fs.readFileSync(NOVELS_META_FILE, 'utf8'));
      return Array.isArray(parsed) ? (parsed as ServerNovel[]) : [];
    } catch {
      return [];
    }
  };

  const writeNovelsStore = (novels: ServerNovel[]) => {
    fs.mkdirSync(path.dirname(NOVELS_META_FILE), { recursive: true });
    fs.writeFileSync(NOVELS_META_FILE, JSON.stringify(novels, null, 2), { mode: 0o600 });
  };

  const chapterFilePath = (novelId: string, chapterId: string) =>
    path.resolve(NOVEL_CHAPTERS_DIR, `${novelId}__${chapterId}.json`);

  const saveNovelCoverDataUrl = (novelId: string, dataUrl: string): string | null => {
    if (!dataUrl || !dataUrl.includes('base64,')) return null;
    const base64Part = (dataUrl.split('base64,')[1] || '').replace(/\s+/g, '');
    const buffer = Buffer.from(base64Part, 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) return null;

    const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    const isWebp =
      buffer.length >= 12 &&
      buffer.slice(0, 4).toString('latin1') === 'RIFF' &&
      buffer.slice(8, 12).toString('latin1') === 'WEBP';
    const isGif =
      buffer.length >= 6 &&
      (buffer.slice(0, 6).toString('latin1') === 'GIF87a' ||
        buffer.slice(0, 6).toString('latin1') === 'GIF89a');

    const ext = isJpeg ? 'jpg' : isPng ? 'png' : isWebp ? 'webp' : isGif ? 'gif' : '';
    if (!ext) return null;

    // Remove previous cover files for this novel so stale images don't accumulate
    try {
      for (const f of fs.readdirSync(NOVEL_COVERS_DIR)) {
        if (f.startsWith(`${novelId}-`)) {
          fs.unlinkSync(path.resolve(NOVEL_COVERS_DIR, f));
        }
      }
    } catch {
      // ignore cleanup issues
    }

    const fileName = `${novelId}-${Date.now().toString(36)}.${ext}`;
    fs.writeFileSync(path.resolve(NOVEL_COVERS_DIR, fileName), buffer);
    return `/api/novels/cover/${fileName}`;
  };

  app.get('/api/novels/cover/:filename', (req: Request, res: Response) => {
    const safeName = path.basename(String(req.params.filename || ''));
    if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif)$/i.test(safeName)) {
      res.status(400).end();
      return;
    }
    const target = path.resolve(NOVEL_COVERS_DIR, safeName);
    if (!target.startsWith(NOVEL_COVERS_DIR) || !fs.existsSync(target)) {
      res.status(404).end();
      return;
    }
    const ext = path.extname(safeName).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
        ? 'image/webp'
        : ext === '.gif'
        ? 'image/gif'
        : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    fs.createReadStream(target).pipe(res);
  });

  app.get('/api/novels', async (req: Request, res: Response) => {
    const includeDraftsRequested = req.query.includeDrafts === '1';
    const isOwner = includeDraftsRequested ? Boolean(await verifyOwnerAdminRequest(req)) : false;
    const all = readNovelsStore();
    const novels = (isOwner ? all : all.filter((n) => n.status === 'published'))
      .map((n) => ({
        ...n,
        chapters: (isOwner ? n.chapters : n.chapters.filter((c) => c.status === 'published')).sort(
          (a, b) => a.chapterNumber - b.chapterNumber
        ),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ novels });
  });

  app.get('/api/novels/:novelId/chapters/:chapterId', async (req: Request, res: Response) => {
    const novelId = sanitizeNovelId(req.params.novelId);
    const chapterId = sanitizeNovelId(req.params.chapterId);
    if (!novelId || !chapterId) {
      res.status(400).json({ error: 'Invalid novel or chapter ID.' });
      return;
    }
    const novel = readNovelsStore().find((n) => n.id === novelId);
    const meta = novel?.chapters.find((c) => c.id === chapterId);
    if (!novel || !meta) {
      res.status(404).json({ error: 'Chapter not found.' });
      return;
    }
    if (novel.status !== 'published' || meta.status !== 'published') {
      const owner = await verifyOwnerAdminRequest(req);
      if (!owner) {
        res.status(403).json({ error: 'This chapter is not published yet.' });
        return;
      }
    }
    const file = chapterFilePath(novelId, chapterId);
    if (!file.startsWith(NOVEL_CHAPTERS_DIR) || !fs.existsSync(file)) {
      res.status(404).json({ error: 'Chapter content file not found.' });
      return;
    }
    try {
      const stored = JSON.parse(fs.readFileSync(file, 'utf8')) as { content?: string };
      res.json({
        chapter: {
          ...meta,
          content: String(stored.content || ''),
        },
      });
    } catch {
      res.status(500).json({ error: 'Could not read chapter content.' });
    }
  });

  app.post('/api/admin/novels', async (req: Request, res: Response) => {
    const owner = await verifyOwnerAdminRequest(req);
    if (!owner) {
      res.status(403).json({ error: 'Access denied. Only the Admin can manage JAMB Novels.' });
      return;
    }
    const { id, title, author, examYear, description, status, coverDataUrl, clearCover } =
      req.body ?? {};
    const safeTitle = String(title || '').trim().slice(0, 140);
    if (safeTitle.length < 2) {
      res.status(400).json({ error: 'Please enter a novel title.' });
      return;
    }
    const safeAuthor = String(author || '').trim().slice(0, 100);
    const safeYear = String(examYear || '').trim().slice(0, 32);
    const safeDesc = String(description || '').trim().slice(0, 1200);
    const safeStatus: 'draft' | 'published' = status === 'draft' ? 'draft' : 'published';

    const novels = readNovelsStore();
    const requestedId = sanitizeNovelId(id);
    const existingIdx = requestedId ? novels.findIndex((n) => n.id === requestedId) : -1;
    const now = Date.now();
    const novelId =
      existingIdx >= 0
        ? novels[existingIdx].id
        : requestedId ||
          `${safeTitle
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 40) || 'novel'}-${now.toString(36).slice(-4)}`;

    let coverUrl = existingIdx >= 0 ? novels[existingIdx].coverUrl : '';
    if (clearCover === true) {
      try {
        for (const f of fs.readdirSync(NOVEL_COVERS_DIR)) {
          if (f.startsWith(`${novelId}-`)) fs.unlinkSync(path.resolve(NOVEL_COVERS_DIR, f));
        }
      } catch {
        // ignore
      }
      coverUrl = '';
    }
    if (typeof coverDataUrl === 'string' && coverDataUrl.includes('base64,')) {
      const savedUrl = saveNovelCoverDataUrl(novelId, coverDataUrl);
      if (!savedUrl) {
        res.status(400).json({ error: 'Front cover must be a valid JPG, PNG, WebP, or GIF image (5 MB or smaller).' });
        return;
      }
      coverUrl = savedUrl;
    }

    const record: ServerNovel =
      existingIdx >= 0
        ? {
            ...novels[existingIdx],
            title: safeTitle,
            author: safeAuthor,
            examYear: safeYear,
            description: safeDesc,
            coverUrl,
            status: safeStatus,
            updatedAt: now,
          }
        : {
            id: novelId,
            title: safeTitle,
            author: safeAuthor,
            examYear: safeYear,
            description: safeDesc,
            coverUrl,
            status: safeStatus,
            chapters: [],
            createdAt: now,
            updatedAt: now,
          };

    if (existingIdx >= 0) novels[existingIdx] = record;
    else novels.unshift(record);
    writeNovelsStore(novels);
    res.json({ novel: record });
  });

  app.delete('/api/admin/novels/:novelId', async (req: Request, res: Response) => {
    const owner = await verifyOwnerAdminRequest(req);
    if (!owner) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const novelId = sanitizeNovelId(req.params.novelId);
    const novels = readNovelsStore();
    const target = novels.find((n) => n.id === novelId);
    if (!target) {
      res.status(404).json({ error: 'Novel not found.' });
      return;
    }
    for (const ch of target.chapters) {
      try {
        const f = chapterFilePath(novelId, ch.id);
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {
        // ignore
      }
    }
    try {
      for (const f of fs.readdirSync(NOVEL_COVERS_DIR)) {
        if (f.startsWith(`${novelId}-`)) fs.unlinkSync(path.resolve(NOVEL_COVERS_DIR, f));
      }
    } catch {
      // ignore
    }
    writeNovelsStore(novels.filter((n) => n.id !== novelId));
    res.json({ ok: true });
  });

  app.post('/api/admin/novels/:novelId/chapters', async (req: Request, res: Response) => {
    const owner = await verifyOwnerAdminRequest(req);
    if (!owner) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const novelId = sanitizeNovelId(req.params.novelId);
    const novels = readNovelsStore();
    const novelIdx = novels.findIndex((n) => n.id === novelId);
    if (novelIdx < 0) {
      res.status(404).json({ error: 'Novel not found.' });
      return;
    }
    const { id, chapterNumber, title, content, summary, sourceFileName, status } = req.body ?? {};
    const safeContent = String(content || '').trim();
    if (safeContent.length < 10) {
      res.status(400).json({ error: 'Please upload a PDF/photo or paste chapter text before saving.' });
      return;
    }
    if (safeContent.length > 600_000) {
      res.status(413).json({ error: 'Chapter text is too long. Please split it into smaller chapters.' });
      return;
    }
    const safeNum = Math.max(1, Math.min(500, Math.round(Number(chapterNumber) || 1)));
    const safeTitle = String(title || `Chapter ${safeNum}`).trim().slice(0, 140);
    const safeSummary = String(summary || '').trim().slice(0, 800);
    const safeFileName = String(sourceFileName || '').trim().slice(0, 160);
    const safeStatus: 'draft' | 'published' = status === 'draft' ? 'draft' : 'published';
    const wordCount = safeContent.split(/\s+/).filter(Boolean).length;
    const now = Date.now();

    const novel = novels[novelIdx];
    const requestedChId = sanitizeNovelId(id);
    const chIdx = requestedChId ? novel.chapters.findIndex((c) => c.id === requestedChId) : -1;
    const chId =
      chIdx >= 0
        ? novel.chapters[chIdx].id
        : requestedChId || `ch-${safeNum}-${now.toString(36).slice(-4)}`;

    const meta: ServerNovelChapterMeta = {
      id: chId,
      novelId,
      chapterNumber: safeNum,
      title: safeTitle,
      summary: safeSummary,
      wordCount,
      sourceFileName: safeFileName || undefined,
      status: safeStatus,
      createdAt: chIdx >= 0 ? novel.chapters[chIdx].createdAt : now,
      updatedAt: now,
    };

    fs.mkdirSync(NOVEL_CHAPTERS_DIR, { recursive: true });
    fs.writeFileSync(
      chapterFilePath(novelId, chId),
      JSON.stringify({ id: chId, novelId, content: safeContent }),
      { mode: 0o600 }
    );

    if (chIdx >= 0) novel.chapters[chIdx] = meta;
    else novel.chapters.push(meta);
    novel.chapters.sort((a, b) => a.chapterNumber - b.chapterNumber);
    novel.updatedAt = now;
    novels[novelIdx] = novel;
    writeNovelsStore(novels);

    res.json({ chapter: meta, novel });
  });

  app.delete('/api/admin/novels/:novelId/chapters/:chapterId', async (req: Request, res: Response) => {
    const owner = await verifyOwnerAdminRequest(req);
    if (!owner) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const novelId = sanitizeNovelId(req.params.novelId);
    const chapterId = sanitizeNovelId(req.params.chapterId);
    const novels = readNovelsStore();
    const novelIdx = novels.findIndex((n) => n.id === novelId);
    if (novelIdx < 0) {
      res.status(404).json({ error: 'Novel not found.' });
      return;
    }
    const f = chapterFilePath(novelId, chapterId);
    try {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch {
      // ignore
    }
    novels[novelIdx].chapters = novels[novelIdx].chapters.filter((c) => c.id !== chapterId);
    novels[novelIdx].updatedAt = Date.now();
    writeNovelsStore(novels);
    res.json({ ok: true, novel: novels[novelIdx] });
  });

  // Extracts clean readable story/chapter text from typed PDF, scanned PDF, snapped photo, or TXT
  app.post('/api/admin/parse-chapter', async (req: Request, res: Response) => {
    const owner = await verifyOwnerAdminRequest(req);
    if (!owner) {
      res.status(403).json({ error: 'Access denied. Please sign in as Admin first.' });
      return;
    }
    const { dataUrl, fileName, mimeType: reqMimeType } = req.body ?? {};
    if (typeof dataUrl !== 'string' || !dataUrl.includes('base64,')) {
      res.status(400).json({ error: 'Please upload a valid PDF, image, or TXT file.' });
      return;
    }
    const startedAt = Date.now();
    const base64Part = (dataUrl.split('base64,')[1] || '').replace(/\s+/g, '');
    const buffer = Buffer.from(base64Part, 'base64');
    if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
      res.status(413).json({ error: 'Uploaded file must be 10 MB or smaller.' });
      return;
    }

    const rawMime = String(reqMimeType || '').trim().toLowerCase();
    const lowerName = String(fileName || '').trim().toLowerCase();
    const headerAscii = buffer.slice(0, 1024).toString('latin1');
    const isPdf = headerAscii.includes('%PDF-');
    const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    const isWebp =
      buffer.length >= 12 &&
      buffer.slice(0, 4).toString('latin1') === 'RIFF' &&
      buffer.slice(8, 12).toString('latin1') === 'WEBP';
    const isGif = headerAscii.startsWith('GIF87a') || headerAscii.startsWith('GIF89a');
    const detectedImageMime = isJpeg
      ? 'image/jpeg'
      : isPng
      ? 'image/png'
      : isWebp
      ? 'image/webp'
      : isGif
      ? 'image/gif'
      : rawMime.startsWith('image/')
      ? rawMime
      : '';
    const isImage = Boolean(detectedImageMime) && !isPdf;
    const isTextFile =
      !isPdf &&
      !isImage &&
      (rawMime.startsWith('text/') || lowerName.endsWith('.txt') || lowerName.endsWith('.md'));

    if (!isPdf && !isImage && !isTextFile) {
      res.status(400).json({ error: 'Unsupported file. Please upload a PDF, photo (JPG/PNG/WebP/GIF), or TXT file.' });
      return;
    }

    if (isTextFile) {
      const text = buffer.toString('utf8').replace(/\r\n/g, '\n').trim();
      res.json({
        text,
        usedAi: false,
        pageCount: 1,
        wordCount: text.split(/\s+/).filter(Boolean).length,
        elapsedMs: Date.now() - startedAt,
      });
      return;
    }

    let extractedPdfText = '';
    let pageCount = 1;
    if (isPdf) {
      try {
        const result = await extractText(new Uint8Array(buffer), { mergePages: false });
        const pages = Array.isArray(result.text)
          ? result.text.map((p) => String(p || '').trim()).filter(Boolean)
          : [String(result.text || '').trim()].filter(Boolean);
        extractedPdfText = pages.join('\n\n').trim();
        pageCount = Number(result.totalPages) || Math.max(1, pages.length);
      } catch (err) {
        console.warn('unpdf chapter extract failed, using AI OCR:', err);
      }
      if (extractedPdfText.length >= 80) {
        res.json({
          text: extractedPdfText,
          usedAi: false,
          pageCount,
          wordCount: extractedPdfText.split(/\s+/).filter(Boolean).length,
          elapsedMs: Date.now() - startedAt,
        });
        return;
      }
    }

    if (!aiClient) {
      res.status(503).json({
        error: 'Reading a photo or scanned PDF requires GEMINI_API_KEY on the server.',
      });
      return;
    }

    try {
      const mediaPart = isImage
        ? { type: 'image' as const, mime_type: detectedImageMime || 'image/jpeg', data: base64Part }
        : { type: 'document' as const, mime_type: 'application/pdf' as const, data: base64Part };
      const interaction = await aiClient.interactions.create({
        model: 'gemini-3.5-flash-lite',
        store: false,
        system_instruction:
          'Accurate book page OCR transcriber. Output ONLY the clean readable prose text from the page/document, preserving paragraph breaks, chapter heading, and dialogue quotation marks. Omit page numbers, watermarks, headers, or commentary.',
        generation_config: { thinking_level: 'minimal' },
        input: [
          mediaPart,
          {
            type: 'text' as const,
            text: 'Transcribe EVERY word on this novel chapter/page accurately with clean paragraphs. Do not summarize or skip lines.',
          },
        ],
      });
      const text = String(interaction.output_text || '').trim();
      if (!text) {
        res.status(422).json({
          error: 'Could not read clear text from this file. Please try a sharper photo or a typed PDF.',
        });
        return;
      }
      res.json({
        text,
        usedAi: true,
        pageCount,
        wordCount: text.split(/\s+/).filter(Boolean).length,
        elapsedMs: Date.now() - startedAt,
      });
    } catch (err) {
      console.error('Chapter OCR error:', err);
      res.status(502).json({ error: 'Could not read this page right now. Please try again.' });
    }
  });

  // AI Detect Latest Official JAMB UTME Recommended Novel(s) in <12s.
  // Uses live Nigerian news RSS + safe article snippet extraction (fast, zero google_search 429 quota)
  // combined with gemini-3.5-flash-lite structured extraction for complete, verified details.
  const decodeXmlEntities = (raw: string): string =>
    String(raw || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&#([0-9]+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));

  const unwrapBingNewsUrl = (rawUrl: string): string => {
    const clean = decodeXmlEntities(rawUrl).trim();
    try {
      const parsed = new URL(clean);
      const target = parsed.searchParams.get('url');
      if (target && /^https?:\/\//i.test(target)) return target;
      return clean;
    } catch {
      return clean;
    }
  };

  const isPublicHttpsUrl = (rawUrl: string): boolean => {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
      const host = u.hostname.toLowerCase();
      if (
        !host ||
        host === 'localhost' ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
        host.includes(':')
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  const fetchBingNewsRss = async (
    query: string,
    maxItems = 6
  ): Promise<Array<{ title: string; url: string; description: string; pubDate: string }>> => {
    try {
      const rssUrl = `https://www.bing.com/news/search?format=rss&setlang=en&cc=NG&mkt=en-NG&q=${encodeURIComponent(query)}`;
      const resp = await fetch(rssUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept-Language': 'en-NG,en;q=0.9',
        },
        signal: AbortSignal.timeout(4000),
      });
      if (!resp.ok) return [];
      const xml = await resp.text();
      const matches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, maxItems);
      return matches
        .map((m) => {
          const block = m[1];
          const t = block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '';
          const l = block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '';
          const d = block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || '';
          const p = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '';
          return {
            title: decodeXmlEntities(t).replace(/<[^>]+>/g, '').trim(),
            url: unwrapBingNewsUrl(l),
            description: decodeXmlEntities(d).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
            pubDate: decodeXmlEntities(p).trim(),
          };
        })
        .filter((item) => item.title && item.url && isPublicHttpsUrl(item.url));
    } catch {
      return [];
    }
  };

  const fetchArticleSnippet = async (rawUrl: string): Promise<string> => {
    if (!isPublicHttpsUrl(rawUrl)) return '';
    try {
      const resp = await fetch(rawUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept-Language': 'en-NG,en;q=0.9',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(3200),
      });
      if (!resp.ok) return '';
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('text/html')) return '';
      const html = (await resp.text()).slice(0, 180_000);
      const stripped = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
        .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
        .replace(/<header[\s\S]*?<\/header>/gi, ' ')
        .replace(/<[^>]+>/g, ' ');
      return decodeXmlEntities(stripped).replace(/\s+/g, ' ').trim().slice(0, 2400);
    } catch {
      return '';
    }
  };

  app.post('/api/admin/novels/detect-latest', async (req: Request, res: Response) => {
    const owner = await verifyOwnerAdminRequest(req);
    if (!owner) {
      res.status(403).json({ error: 'Access denied. Only the Admin can detect JAMB novels.' });
      return;
    }
    if (!aiClient) {
      res.status(503).json({ error: 'AI service is not configured on the server.' });
      return;
    }
    const startedAt = Date.now();
    const currentYear = new Date().getFullYear();
    const nextYear = currentYear + 1;
    const requestedYear = String(req.body?.year || '').trim().replace(/[^0-9/\- ]/g, '').slice(0, 20);
    const yearLabel = requestedYear || `${currentYear}/${nextYear}`;

    try {
      // Stage 1: Fast parallel live Nigerian news discovery (~0.3–1s total)
      const [rssRecommended, rssNextYear, rssLekki, rssRecent] = await Promise.all([
        fetchBingNewsRss('JAMB UTME recommended novel Use of English', 6),
        fetchBingNewsRss(`JAMB ${nextYear} UTME novel reading text`, 6),
        fetchBingNewsRss('The Lekki Headmaster JAMB novel', 3),
        fetchBingNewsRss(`JAMB ${currentYear} approved novel book`, 4),
      ]);

      const seenUrls = new Set<string>();
      const allItems = [...rssRecommended, ...rssNextYear, ...rssRecent, ...rssLekki].filter(
        (it) => {
          const key = it.url.toLowerCase();
          if (seenUrls.has(key)) return false;
          seenUrls.add(key);
          return true;
        }
      );

      // Prefer articles that specifically mention novel / reading text / book
      const novelRelevant = allItems.filter((it) =>
        /\b(novel|reading text|approved book|recommended text|headmaster|wings|life changer|authored|written by)\b/i.test(
          `${it.title} ${it.description}`
        )
      );
      const rankedItems = (novelRelevant.length > 0 ? novelRelevant : allItems).slice(0, 8);

      // Stage 1b: Automatically extract quoted/discovered novel titles (e.g. 'Wounds to Wings')
      // and run a fast 300ms follow-up RSS query to capture author, publisher, and chapter details.
      const detectedTitleCandidates = new Set<string>();
      for (const it of rankedItems) {
        const text = `${it.title} ${it.description}`;
        for (const m of text.matchAll(/['‘“"]([^'’”"]{4,48})['’”"]/g)) {
          const phrase = m[1].trim();
          if (phrase.split(/\s+/).length >= 2 && phrase.split(/\s+/).length <= 6) {
            detectedTitleCandidates.add(phrase);
          }
        }
      }
      if (detectedTitleCandidates.size > 0) {
        const topPhrase = Array.from(detectedTitleCandidates)[0];
        const followUp = await fetchBingNewsRss(`"${topPhrase}" JAMB`, 6);
        for (const it of followUp) {
          const key = it.url.toLowerCase();
          if (!seenUrls.has(key)) {
            seenUrls.add(key);
            rankedItems.unshift(it);
          }
        }
      }
      const finalItems = rankedItems.slice(0, 8);

      // Stage 2: Extract full snippets from top 4 reputable articles in parallel (~1–3s cap)
      const topToRead = finalItems.slice(0, 4);
      const articleTexts = await Promise.all(topToRead.map((it) => fetchArticleSnippet(it.url)));

      // Extract distinct hostname sources for clean clickable citations
      const sources = finalItems.slice(0, 6).map((it) => {
        let host = it.url;
        try {
          host = new URL(it.url).hostname.replace(/^www\./i, '');
        } catch {
          // ignore
        }
        return { url: it.url, title: `${host} — ${it.title}`.slice(0, 110) };
      });

      const evidenceText = finalItems
        .map((it, idx) => {
          const body = idx < articleTexts.length && articleTexts[idx] ? `\nArticle excerpt: ${articleTexts[idx]}` : '';
          return `[Source ${idx + 1}] ${it.title} (${it.pubDate || 'recent'})\nURL: ${it.url}\nSnippet: ${it.description}${body}`;
        })
        .join('\n\n---\n\n')
        .slice(0, 14_000);

      // Helper: fast deterministic extraction from live verified articles when AI is slow (>11s) or rate-limited
      const buildLiveNewsFallback = () => {
        const combined = finalItems
          .map((it, i) => `${it.title}. ${it.description}. ${articleTexts[i] || ''}`)
          .join(' ');
        const pickedTitle =
          Array.from(detectedTitleCandidates)[0] ||
          (combined.match(/\b(Wounds to Wings|The Lekki Headmaster|The Life Changer)\b/i)?.[1] ?? '');
        const authorMatch =
          combined.match(
            /(?:written by|authored by|book by|author(?:\s+is)?)\s+(?:(?:\d+-year-old\s+)?(?:nurse|teacher|journalist|writer|lecturer|author)\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})/
          );
        const yearMatch =
          combined.match(/\b(202[5-9])\s+(?:UTME|Unified Tertiary|JAMB)/i) ||
          combined.match(/\bJAMB\s+(?:defends\s+)?(202[5-9])\b/i);
        const publisherMatch = combined.match(/published by\s+([A-Z][A-Za-z0-9 &'-]{2,45})/);
        const results: Array<{
          title: string;
          author: string;
          examYear: string;
          publisher: string;
          isCurrent: boolean;
          estimatedChapters: number;
          description: string;
          themes: string[];
          characters: string[];
          chapterTitles: string[];
          statusNote: string;
        }> = [];
        if (pickedTitle) {
          const matchingSnippets = finalItems
            .filter((it) => `${it.title} ${it.description}`.toLowerCase().includes(pickedTitle.toLowerCase()))
            .map((it) => it.description)
            .filter(Boolean)
            .slice(0, 3);
          results.push({
            title: pickedTitle,
            author: authorMatch?.[1]?.trim() || '',
            examYear: yearMatch ? `${yearMatch[1]} UTME` : `${nextYear} UTME`,
            publisher: publisherMatch?.[1]?.trim() || '',
            isCurrent: true,
            estimatedChapters: 0,
            description:
              matchingSnippets.join(' ').slice(0, 900) ||
              finalItems[0]?.description ||
              `Recommended JAMB UTME reading text reported in Nigerian news for ${nextYear}.`,
            themes: [],
            characters: [],
            chapterTitles: [],
            statusNote: `Confirmed live across ${finalItems.length} Nigerian news report(s). Check the verified source links below for full details.`,
          });
        }
        // Also include The Lekki Headmaster if mentioned in live results as the recent prior edition
        if (
          pickedTitle.toLowerCase() !== 'the lekki headmaster' &&
          /lekki headmaster/i.test(combined)
        ) {
          results.push({
            title: 'The Lekki Headmaster',
            author: 'Kabir Alabi Garba',
            examYear: '2025 / 2026 UTME',
            publisher: '',
            isCurrent: false,
            estimatedChapters: 12,
            description:
              'Previously prescribed JAMB UTME Use of English novel centered on Bepo (the principal of Stardom Schools in Lekki) and themes of leadership, integrity, education, and migration.',
            themes: ['Leadership & Integrity', 'Education', 'Migration (Japa)', 'Family & Loyalty'],
            characters: ['Bepo (Mr. Adebepo)', 'Mrs. Ibidun Gloss', 'Chief'],
            chapterTitles: [],
            statusNote: 'Recent previous JAMB UTME reading text (referenced alongside the latest announcement).',
          });
        }
        return results;
      };

      // Stage 3: Fast structured extraction with gemini-3.5-flash-lite (capped at 11.5s so total stays <16s!)
      let novels: Array<{
        title: string;
        author: string;
        examYear: string;
        publisher: string;
        isCurrent: boolean;
        estimatedChapters: number;
        description: string;
        themes: string[];
        characters: string[];
        chapterTitles: string[];
        statusNote: string;
      }> = [];
      let note = '';

      try {
        const interaction = await Promise.race([
          aiClient.interactions.create({
            model: 'gemini-3.5-flash-lite',
            store: false,
            generation_config: { thinking_level: 'minimal' },
            system_instruction: [
              'Extract complete, accurate, verified details about the officially prescribed JAMB UTME Use of English novel(s) in Nigeria strictly from the live search results provided below (plus confirmed basics for earlier classics like The Lekki Headmaster / The Life Changer if mentioned).',
              'Put the NEWEST/LATEST official JAMB UTME novel FIRST with isCurrent: true, then up to 2 recent previous novels (isCurrent: false).',
              'Include ALL details reported in the sources: exact title, author (with background if stated), examYear, publisher if stated, full 4-6 sentence description, themes, characters, estimatedChapters (0 if unknown), chapterTitles (ONLY verified titles; [] if not listed), and statusNote.',
              'Never invent chapter titles or full book prose.',
            ].join('\n'),
            input: [
              `Year context: ${yearLabel}.`,
              evidenceText
                ? `Live Nigerian news search results:\n\n${evidenceText}`
                : 'No live news results returned.',
            ].join('\n\n'),
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  novels: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        title: { type: 'string' },
                        author: { type: 'string' },
                        examYear: { type: 'string' },
                        publisher: { type: 'string' },
                        isCurrent: { type: 'boolean' },
                        estimatedChapters: { type: 'integer' },
                        description: { type: 'string' },
                        themes: { type: 'array', items: { type: 'string' } },
                        characters: { type: 'array', items: { type: 'string' } },
                        chapterTitles: { type: 'array', items: { type: 'string' } },
                        statusNote: { type: 'string' },
                      },
                      required: ['title', 'author', 'examYear', 'isCurrent', 'description'],
                    },
                  },
                  note: { type: 'string' },
                },
                required: ['novels', 'note'],
              },
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('AI_SLOW')), 11_500)
          ),
        ]);

        const rawOutput = String(interaction.output_text || '{}').trim();
        const cleaned = rawOutput
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        const parsed = JSON.parse(cleaned) as {
          novels?: Array<{
            title?: string;
            author?: string;
            examYear?: string;
            publisher?: string;
            isCurrent?: boolean;
            estimatedChapters?: number;
            description?: string;
            themes?: string[];
            characters?: string[];
            chapterTitles?: string[];
            statusNote?: string;
          }>;
          note?: string;
        };

        novels = (Array.isArray(parsed.novels) ? parsed.novels : [])
          .map((n) => ({
            title: String(n.title || '').trim().slice(0, 140),
            author: String(n.author || '').trim().slice(0, 120),
            examYear: String(n.examYear || yearLabel).trim().slice(0, 48),
            publisher: String(n.publisher || '').trim().slice(0, 120),
            isCurrent: Boolean(n.isCurrent),
            estimatedChapters:
              Number.isFinite(Number(n.estimatedChapters)) && Number(n.estimatedChapters) > 0
                ? Math.min(200, Math.round(Number(n.estimatedChapters)))
                : 0,
            description: String(n.description || '').trim().slice(0, 1600),
            themes: Array.isArray(n.themes)
              ? n.themes.map((t) => String(t || '').trim().slice(0, 80)).filter(Boolean).slice(0, 12)
              : [],
            characters: Array.isArray(n.characters)
              ? n.characters.map((c) => String(c || '').trim().slice(0, 80)).filter(Boolean).slice(0, 15)
              : [],
            chapterTitles: Array.isArray(n.chapterTitles)
              ? n.chapterTitles.map((t) => String(t || '').trim().slice(0, 120)).filter(Boolean).slice(0, 60)
              : [],
            statusNote: String(n.statusNote || '').trim().slice(0, 320),
          }))
          .filter((n) => n.title.length >= 2);
        note = String(parsed.note || '').trim().slice(0, 400);
      } catch (aiErr) {
        console.warn(
          'Detect latest JAMB novel AI synthesis slow/unavailable, using instant live-news extraction:',
          aiErr instanceof Error ? aiErr.message : aiErr
        );
        novels = buildLiveNewsFallback();
        note = novels.length > 0
          ? `Found live from ${finalItems.length} Nigerian news report(s) (fast mode). Open any verified source link below for full coverage.`
          : '';
      }

      if (novels.length === 0) {
        res.status(502).json({
          error: 'Could not extract novel details right now. Please try again.',
        });
        return;
      }

      res.json({
        novels,
        note,
        sources,
        elapsedMs: Date.now() - startedAt,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Detect latest JAMB novel error:', msg);
      res.status(502).json({
        error: 'Search had a temporary network issue. Please tap retry.',
      });
    }
  });

  // Upload a COMPLETE novel PDF / TXT (or pasted full book text) and split it strictly verbatim
  // into Chapter 1, Chapter 2, Chapter 3 ... to the end — zero words removed, rewritten, or added.
  app.post('/api/admin/novels/split-complete', async (req: Request, res: Response) => {
    const owner = await verifyOwnerAdminRequest(req);
    if (!owner) {
      res.status(403).json({ error: 'Access denied. Only the Admin can split novels.' });
      return;
    }
    const startedAt = Date.now();
    const { dataUrl, fileName, mimeType: reqMimeType, rawText: directText } = req.body ?? {};
    const safeFileName = String(fileName || '').trim().slice(0, 160);
    let rawBookText = '';
    let pageCount = 1;
    let usedAiOcr = false;
    let usedAiSplit = false;

    if (typeof directText === 'string' && directText.trim().length >= 30) {
      rawBookText = directText.replace(/\r\n/g, '\n');
    } else if (typeof dataUrl === 'string' && dataUrl.includes('base64,')) {
      const base64Part = (dataUrl.split('base64,')[1] || '').replace(/\s+/g, '');
      const buffer = Buffer.from(base64Part, 'base64');
      if (buffer.length === 0 || buffer.length > 14 * 1024 * 1024) {
        res.status(413).json({ error: 'Complete novel file must be 14 MB or smaller.' });
        return;
      }
      const rawMime = String(reqMimeType || '').trim().toLowerCase();
      const lowerName = safeFileName.toLowerCase();
      const headerAscii = buffer.slice(0, 1024).toString('latin1');
      const isPdf = headerAscii.includes('%PDF-');
      const isTextFile =
        !isPdf &&
        (rawMime.startsWith('text/') || lowerName.endsWith('.txt') || lowerName.endsWith('.md'));

      if (!isPdf && !isTextFile) {
        res.status(400).json({
          error: 'For a complete novel upload, please choose a PDF or TXT file (or paste the full text).',
        });
        return;
      }

      if (isTextFile) {
        rawBookText = buffer.toString('utf8').replace(/\r\n/g, '\n');
      } else {
        try {
          const result = await extractText(new Uint8Array(buffer), { mergePages: false });
          const pages = Array.isArray(result.text)
            ? result.text.map((p) => String(p || '')).filter((p) => p.trim().length > 0)
            : [String(result.text || '')].filter((p) => p.trim().length > 0);
          rawBookText = pages.join('\n\n');
          pageCount = Number(result.totalPages) || Math.max(1, pages.length);
        } catch (err) {
          console.warn('unpdf complete novel extract failed, using verbatim AI OCR:', err);
        }

        if (rawBookText.trim().length < 120) {
          if (!aiClient) {
            res.status(503).json({
              error: 'This PDF appears to be scanned images and requires AI OCR on the server.',
            });
            return;
          }
          try {
            const interaction = await aiClient.interactions.create({
              model: 'gemini-3.5-flash-lite',
              store: false,
              generation_config: { thinking_level: 'minimal' },
              system_instruction:
                'Strictly verbatim book transcriber. Transcribe EVERY single word, chapter heading, paragraph, and dialogue mark EXACTLY as written in the PDF. Do NOT remove, summarize, paraphrase, skip, or add ANY words.',
              input: [
                { type: 'document', mime_type: 'application/pdf', data: base64Part },
                {
                  type: 'text',
                  text: 'Transcribe the entire book PDF verbatim, keeping every chapter heading on its own line (e.g. CHAPTER 1: Title) and preserving every paragraph exactly as printed.',
                },
              ],
            });
            rawBookText = String(interaction.output_text || '').trim();
            usedAiOcr = true;
          } catch (err) {
            console.error('Complete novel OCR error:', err);
            res.status(502).json({
              error: 'Could not read this scanned novel PDF. Try uploading a digital PDF or splitting chapter by chapter.',
            });
            return;
          }
        }
      }
    } else {
      res.status(400).json({ error: 'Please upload a complete novel PDF/TXT file or paste its text.' });
      return;
    }

    if (!rawBookText.trim()) {
      res.status(422).json({ error: 'No readable text was found in this file.' });
      return;
    }

    // 1. Fast, 100% verbatim deterministic split
    let chapters = splitNovelIntoChaptersVerbatim(rawBookText);

    // 2. If fewer than 2 chapters matched standard headings, ask AI strictly for exact heading LINES,
    // then slice the original raw text verbatim so ZERO words are changed, removed, or added.
    if (chapters.length < 2 && aiClient && countWords(rawBookText) >= 250) {
      try {
        const candidateLines = rawBookText
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.length > 0 && l.length <= 95);
        // Only send compact short candidate lines (headings are short) so we stay fast & accurate
        const compactList = candidateLines.slice(0, 1200).join('\n');
        const interaction = await aiClient.interactions.create({
          model: 'gemini-3.5-flash-lite',
          store: false,
          generation_config: { thinking_level: 'minimal' },
          system_instruction: [
            'You identify chapter start headings from a list of short lines extracted from a novel.',
            'Do NOT output story text or rewrite anything. Return ONLY the exact heading lines in order where each new chapter (or Prologue/Epilogue) starts.',
            'Ignore table of contents lines, page numbers, headers, and ordinary dialogue.',
          ].join('\n'),
          input: `Find the exact chapter heading lines in order from these short lines:\n\n${compactList}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                markers: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      chapterNumber: { type: 'integer' },
                      title: { type: 'string' },
                      exactHeadingLine: { type: 'string' },
                    },
                    required: ['chapterNumber', 'title', 'exactHeadingLine'],
                  },
                },
              },
              required: ['markers'],
            },
          },
        });
        const parsed = JSON.parse((interaction.output_text || '{}').trim()) as {
          markers?: ChapterMarker[];
        };
        if (Array.isArray(parsed.markers) && parsed.markers.length >= 2) {
          const aiSliced = sliceTextByExactMarkers(rawBookText, parsed.markers);
          if (aiSliced.length >= 2) {
            chapters = aiSliced;
            usedAiSplit = true;
          }
        }
      } catch (err) {
        console.warn('AI chapter boundary fallback skipped:', err);
      }
    }

    const totalWords = chapters.reduce((acc, c) => acc + c.wordCount, 0);
    res.json({
      chapters,
      totalWords,
      pageCount,
      usedAiOcr,
      usedAiSplit,
      sourceFileName: safeFileName || 'Complete Novel',
      elapsedMs: Date.now() - startedAt,
    });
  });

  // Save ALL split chapters of a novel sequentially in a single atomic metadata write.
  // Preserves every single word verbatim (no truncation or alteration).
  app.post('/api/admin/novels/:novelId/chapters/batch', async (req: Request, res: Response) => {
    const owner = await verifyOwnerAdminRequest(req);
    if (!owner) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const novelId = sanitizeNovelId(req.params.novelId);
    const novels = readNovelsStore();
    const novelIdx = novels.findIndex((n) => n.id === novelId);
    if (novelIdx < 0) {
      res.status(404).json({ error: 'Novel not found.' });
      return;
    }
    const { chapters: rawChapters, sourceFileName, replaceAll } = req.body ?? {};
    if (!Array.isArray(rawChapters) || rawChapters.length === 0) {
      res.status(400).json({ error: 'No chapters provided to save.' });
      return;
    }
    if (rawChapters.length > 200) {
      res.status(400).json({ error: 'Maximum 200 chapters per batch upload.' });
      return;
    }
    const safeFileName = String(sourceFileName || '').trim().slice(0, 160);
    const novel = novels[novelIdx];
    const now = Date.now();

    fs.mkdirSync(NOVEL_CHAPTERS_DIR, { recursive: true });

    if (replaceAll === true) {
      for (const oldCh of novel.chapters) {
        try {
          const oldPath = chapterFilePath(novelId, oldCh.id);
          if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        } catch {
          // ignore
        }
      }
      novel.chapters = [];
    }

    let savedCount = 0;
    const baseNum =
      replaceAll === true || novel.chapters.length === 0
        ? 0
        : Math.max(...novel.chapters.map((c) => c.chapterNumber));

    for (let i = 0; i < rawChapters.length; i++) {
      const entry = rawChapters[i] ?? {};
      const safeContent = String(entry.content || '').trim();
      if (safeContent.length < 10) continue;
      if (safeContent.length > 600_000) {
        res.status(413).json({
          error: `Chapter ${i + 1} is larger than 600,000 characters. Please split it into smaller parts.`,
        });
        return;
      }
      const requestedNum = Math.round(Number(entry.chapterNumber) || 0);
      const safeNum =
        replaceAll === true
          ? Math.max(1, Math.min(500, requestedNum > 0 ? requestedNum : i + 1))
          : Math.max(1, Math.min(500, baseNum + savedCount + 1));
      const safeTitle = String(entry.title || `Chapter ${safeNum}`).trim().slice(0, 140);
      const safeSummary = String(entry.summary || '').trim().slice(0, 800);
      const safeStatus: 'draft' | 'published' = entry.status === 'draft' ? 'draft' : 'published';
      const chId = `ch-${safeNum}-${(now + i).toString(36).slice(-5)}`;
      const wordCount = countWords(safeContent);

      const meta: ServerNovelChapterMeta = {
        id: chId,
        novelId,
        chapterNumber: safeNum,
        title: safeTitle,
        summary: safeSummary,
        wordCount,
        sourceFileName: safeFileName || undefined,
        status: safeStatus,
        createdAt: now,
        updatedAt: now,
      };

      fs.writeFileSync(
        chapterFilePath(novelId, chId),
        JSON.stringify({ id: chId, novelId, content: safeContent }),
        { mode: 0o600 }
      );
      novel.chapters.push(meta);
      savedCount += 1;
    }

    if (savedCount === 0) {
      res.status(400).json({ error: 'None of the chapters contained enough text to save.' });
      return;
    }

    novel.chapters.sort((a, b) => a.chapterNumber - b.chapterNumber);
    novel.updatedAt = now;
    novels[novelIdx] = novel;
    writeNovelsStore(novels);

    res.json({ savedCount, novel });
  });

  // AI Generate JAMB-style questions from a single uploaded novel chapter:
  // Mixes story comprehension, character/event recall, literary devices, AND English vocabulary-in-context
  // (synonyms / nearest in meaning, antonyms / opposite in meaning, contextual meaning of challenging words)
  // with clear explanations for every single question.
  app.post(
    '/api/admin/novels/:novelId/chapters/:chapterId/generate-questions',
    async (req: Request, res: Response) => {
      const owner = await verifyOwnerAdminRequest(req);
      if (!owner) {
        res.status(403).json({ error: 'Access denied. Only the Admin can generate novel questions.' });
        return;
      }
      if (!aiClient) {
        res.status(503).json({ error: 'AI service is not configured on the server.' });
        return;
      }
      const novelId = sanitizeNovelId(req.params.novelId);
      const chapterId = sanitizeNovelId(req.params.chapterId);
      const novel = readNovelsStore().find((n) => n.id === novelId);
      const meta = novel?.chapters.find((c) => c.id === chapterId);
      if (!novel || !meta) {
        res.status(404).json({ error: 'Novel chapter not found.' });
        return;
      }
      const file = chapterFilePath(novelId, chapterId);
      if (!file.startsWith(NOVEL_CHAPTERS_DIR) || !fs.existsSync(file)) {
        res.status(404).json({ error: 'Chapter content file not found.' });
        return;
      }
      let content = '';
      try {
        const stored = JSON.parse(fs.readFileSync(file, 'utf8')) as { content?: string };
        content = String(stored.content || '').trim();
      } catch {
        res.status(500).json({ error: 'Could not read chapter text.' });
        return;
      }
      if (content.length < 40) {
        res.status(400).json({ error: 'This chapter does not have enough text to generate questions yet.' });
        return;
      }

      const count = Math.max(5, Math.min(30, Math.round(Number(req.body?.count) || 25)));
      const batchIndex = Math.max(0, Math.round(Number(req.body?.batchIndex) || 0));
      const totalBatches = Math.max(1, Math.round(Number(req.body?.totalBatches) || 1));
      const focusMix =
        req.body?.focusMix === 'vocabulary' || req.body?.focusMix === 'comprehension'
          ? String(req.body.focusMix)
          : 'balanced';
      const autoApprove = req.body?.autoApprove !== false;
      const existingStemsRaw = Array.isArray(req.body?.existingStems) ? req.body.existingStems : [];
      const existingNorms = new Set<string>(
        existingStemsRaw
          .slice(-200)
          .map((s: unknown) =>
            String(s || '')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, ' ')
              .trim()
          )
          .filter(Boolean)
      );

      // Slice long chapters evenly across batches so 50+ questions span the entire chapter end-to-end
      const MAX_SLICE_CHARS = 14_000;
      let chapterSlice = content;
      let sliceNote = 'full chapter';
      if (content.length > MAX_SLICE_CHARS) {
        const windowSize = MAX_SLICE_CHARS;
        const maxStart = content.length - windowSize;
        const start =
          totalBatches > 1 ? Math.round((maxStart * batchIndex) / (totalBatches - 1)) : 0;
        chapterSlice = content.slice(start, start + windowSize);
        const partNum = batchIndex + 1;
        sliceNote = `section ${partNum} of ${totalBatches} of the chapter`;
      }

      const avoidSamples = existingStemsRaw
        .slice(-25)
        .map((s: unknown) => String(s || '').trim().slice(0, 90))
        .filter(Boolean);

      const mixInstruction =
        focusMix === 'vocabulary'
          ? 'Focus 70% on English vocabulary-in-context (synonyms/nearest in meaning, antonyms/nearly opposite in meaning, contextual meaning of challenging words & idioms directly from the chapter) and 30% on comprehension/literary devices.'
          : focusMix === 'comprehension'
          ? 'Focus 75% on story comprehension (events, characters, motives, dialogue/who said what, themes, cause-and-effect, literary devices) and 25% on vocabulary-in-context.'
          : 'Balance evenly: ~50% story comprehension (events, characters, motives, dialogue, who said what, themes, setting, tone, literary devices like metaphor/irony/simile/foreshadowing) AND ~50% English Language & vocabulary-in-context (pick real challenging/big words and expressions directly from the chapter and ask for synonyms / nearest in meaning, antonyms / nearly opposite in meaning, contextual meaning, or sentence interpretation).';

      const startedAt = Date.now();
      try {
        const interaction = await Promise.race([
          aiClient.interactions.create({
            model: 'gemini-3.5-flash-lite',
            store: false,
            generation_config: { thinking_level: 'minimal' },
            system_instruction: [
              'You are an expert Nigerian JAMB UTME Use of English examiner.',
              `Generate EXACTLY ${count} distinct, high-quality multiple-choice questions strictly grounded in the provided chapter excerpt of "${novel.title}" (Chapter ${meta.chapterNumber}: ${meta.title}).`,
              mixInstruction,
              'Strict quality rules:',
              '1. For vocabulary / synonym / antonym questions, quote the exact short sentence or phrase from the chapter and place the tested word in UPPERCASE (e.g., In the sentence "...", the word RELUCTANTLY is nearest in meaning to...).',
              '2. Every question MUST have exactly 4 plausible options (A, B, C, D) and 1 unambiguous correctAnswer ("A", "B", "C", or "D"). Balance correct answers across A, B, C, and D.',
              '3. Every question MUST include a clear, helpful student explanation (1–2 sentences): for vocabulary/synonym/antonym questions, define the tested word clearly and explain why the correct option fits; for story/comprehension questions, state the exact chapter detail proving the answer.',
              '4. Do NOT duplicate any question stem, do NOT invent events not supported by the chapter, and do NOT include numbering prefixes like "1." inside the text field.',
              avoidSamples.length > 0
                ? `5. Avoid repeating or closely paraphrasing these already-created stems:\n- ${avoidSamples.join('\n- ')}`
                : '5. Make every single question test a distinct detail, word, phrase, or literary feature.',
            ].join('\n'),
            input: `Novel: ${novel.title}${novel.author ? ` by ${novel.author}` : ''}\nChapter ${meta.chapterNumber}: ${meta.title} (${sliceNote})\n\nCHAPTER TEXT:\n"""\n${chapterSlice}\n"""`,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  questions: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        text: { type: 'string' },
                        optionA: { type: 'string' },
                        optionB: { type: 'string' },
                        optionC: { type: 'string' },
                        optionD: { type: 'string' },
                        correctAnswer: { type: 'string' },
                        explanation: { type: 'string' },
                        category: { type: 'string' },
                        difficulty: { type: 'string' },
                      },
                      required: [
                        'text',
                        'optionA',
                        'optionB',
                        'optionC',
                        'optionD',
                        'correctAnswer',
                        'explanation',
                      ],
                    },
                  },
                },
                required: ['questions'],
              },
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('GEN_TIMEOUT')), 38_000)
          ),
        ]);

        const rawOutput = String(interaction.output_text || '{}').trim();
        const cleaned = rawOutput
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        const parsed = JSON.parse(cleaned) as {
          questions?: Array<{
            text?: string;
            optionA?: string;
            optionB?: string;
            optionC?: string;
            optionD?: string;
            correctAnswer?: string;
            explanation?: string;
            category?: string;
            difficulty?: string;
          }>;
        };

        const rawList = Array.isArray(parsed.questions) ? parsed.questions : [];
        const now = Date.now();
        const batchSeen = new Set<string>();
        const safeSubtopic = `${novel.title} · Ch. ${meta.chapterNumber}`.slice(0, 80);
        const safeSourceRef = `${novel.title} — Ch. ${meta.chapterNumber}: ${meta.title}`.slice(0, 120);

        const generated = [];
        for (let i = 0; i < rawList.length; i++) {
          const item = rawList[i] ?? {};
          const text = String(item.text || '')
            .replace(/^\s*\d+[.)]\s+/, '')
            .trim()
            .slice(0, 900);
          const optA = String(item.optionA || '').trim().slice(0, 260);
          const optB = String(item.optionB || '').trim().slice(0, 260);
          const optC = String(item.optionC || '').trim().slice(0, 260);
          const optD = String(item.optionD || '').trim().slice(0, 260);
          const ansRaw = String(item.correctAnswer || '').trim().toUpperCase();
          const correctAnswer =
            ansRaw === 'A' || ansRaw === 'B' || ansRaw === 'C' || ansRaw === 'D' ? ansRaw : null;
          const explanation = String(item.explanation || '').trim().slice(0, 500);
          if (!text || !optA || !optB || !optC || !optD || !correctAnswer) continue;
          const norm = text
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
          if (norm.length < 10 || existingNorms.has(norm) || batchSeen.has(norm)) continue;
          batchSeen.add(norm);
          existingNorms.add(norm);

          const diffRaw = String(item.difficulty || '').trim().toLowerCase();
          const difficulty: 'easy' | 'medium' | 'hard' =
            diffRaw === 'easy' || diffRaw === 'hard' ? diffRaw : 'medium';

          generated.push({
            id: `nvlq-${novel.id.slice(0, 14)}-c${meta.chapterNumber}-${(now + i).toString(36)}-${i}`,
            subjectId: 'english' as const,
            topicId: 'eng-novel',
            subtopic: safeSubtopic,
            text,
            options: { A: optA, B: optB, C: optC, D: optD },
            correctAnswer,
            explanation:
              explanation ||
              `Review Chapter ${meta.chapterNumber} (${meta.title}) of ${novel.title} for this answer.`,
            examYear: null,
            sourceType: 'ai_possible' as const,
            sourceReference: safeSourceRef,
            difficulty,
            status: (autoApprove ? 'approved' : 'draft') as 'approved' | 'draft',
            isFree: false,
            createdAt: now + i,
          });
        }

        if (generated.length === 0) {
          res.status(502).json({
            error: 'AI returned no unique valid questions for this batch. Please retry.',
          });
          return;
        }

        res.json({
          questions: generated,
          count: generated.length,
          chapterNumber: meta.chapterNumber,
          elapsedMs: Date.now() - startedAt,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('Novel chapter question generation error:', msg);
        if (msg.includes('429') || msg.toLowerCase().includes('quota')) {
          res.status(429).json({
            error: 'AI rate limit reached momentarily. Wait a few seconds and resume.',
          });
          return;
        }
        res.status(502).json({
          error: 'Could not generate questions for this batch right now. Please retry.',
        });
      }
    }
  );

  // Ultra-fast single-call NDJSON streaming generator:
  // - mode: 'turbo-10s' (default): guarantees 500+ chapter-grounded JAMB questions in <10 seconds
  //   by running instant verbatim vocabulary/synonym/antonym/cloze/spelling extraction (~50ms) IN PARALLEL
  //   with compact-JSON Gemini calls (7.8s wall-clock cap) for AI story comprehension/characters/themes/literary devices.
  // - mode: 'ai-only': fires compact-JSON Gemini calls in parallel across all chapters (up to 6x–10x faster than sequential).
  app.post('/api/admin/novels/:novelId/generate-all-turbo', async (req: Request, res: Response) => {
    const owner = await verifyOwnerAdminRequest(req);
    if (!owner) {
      res.status(403).json({ error: 'Access denied. Only the Admin can generate novel questions.' });
      return;
    }

    const novelId = sanitizeNovelId(req.params.novelId);
    const diskNovel = readNovelsStore().find((n) => n.id === novelId);
    const clientChaptersRaw = Array.isArray(req.body?.chaptersPayload) ? req.body.chaptersPayload : [];
    const fallbackTitle = String(req.body?.novelTitle || '').trim().slice(0, 160);
    if (!diskNovel && clientChaptersRaw.length === 0) {
      res.status(404).json({ error: 'Novel not found.' });
      return;
    }
    const novelTitle = diskNovel?.title || fallbackTitle || 'JAMB Novel';

    const mode: 'turbo-10s' | 'ai-only' = req.body?.mode === 'ai-only' ? 'ai-only' : 'turbo-10s';
    const focusMix: 'balanced' | 'vocabulary' | 'comprehension' =
      req.body?.focusMix === 'vocabulary' || req.body?.focusMix === 'comprehension'
        ? req.body.focusMix
        : 'balanced';
    const autoApprove = req.body?.autoApprove !== false;
    const minTotal = Math.max(50, Math.min(2000, Math.round(Number(req.body?.minTotal) || 500)));
    const perChapterReq = Math.max(20, Math.min(200, Math.round(Number(req.body?.perChapter) || 50)));
    const chapterIdsFilter = Array.isArray(req.body?.chapterIds)
      ? new Set(req.body.chapterIds.map((id: unknown) => sanitizeNovelId(String(id || ''))))
      : null;

    const loadedChapters: Array<InstantChapterInput & { textLen: number }> = [];
    const loadedIds = new Set<string>();

    if (diskNovel) {
      const orderedMeta = [...diskNovel.chapters]
        .filter((c) => !chapterIdsFilter || chapterIdsFilter.has(c.id))
        .sort((a, b) => a.chapterNumber - b.chapterNumber);
      for (const meta of orderedMeta) {
        const file = chapterFilePath(novelId, meta.id);
        if (!file.startsWith(NOVEL_CHAPTERS_DIR) || !fs.existsSync(file)) continue;
        try {
          const stored = JSON.parse(fs.readFileSync(file, 'utf8')) as { content?: string };
          const content = String(stored.content || '').trim();
          if (content.length >= 40) {
            loadedIds.add(meta.id);
            loadedChapters.push({
              chapterId: meta.id,
              chapterNumber: meta.chapterNumber,
              title: meta.title,
              content,
              targetCount: perChapterReq,
              textLen: content.length,
            });
          }
        } catch {
          // skip unreadable chapter
        }
      }
    }

    // Merge chapters sent directly from Firestore / browser cache when missing on server disk
    for (const raw of clientChaptersRaw) {
      const cid = sanitizeNovelId(String(raw?.id || raw?.chapterId || ''));
      if (!cid || loadedIds.has(cid)) continue;
      if (chapterIdsFilter && !chapterIdsFilter.has(cid)) continue;
      const content = String(raw?.content || '').trim();
      if (content.length < 40) continue;
      loadedIds.add(cid);
      loadedChapters.push({
        chapterId: cid,
        chapterNumber: Math.max(1, Math.round(Number(raw?.chapterNumber) || loadedChapters.length + 1)),
        title: String(raw?.title || `Chapter ${loadedChapters.length + 1}`).trim().slice(0, 160),
        content,
        targetCount: perChapterReq,
        textLen: content.length,
      });
    }
    loadedChapters.sort((a, b) => a.chapterNumber - b.chapterNumber);

    const novel = { id: novelId, title: novelTitle };

    if (loadedChapters.length === 0) {
      res.status(400).json({ error: 'No readable chapters found for this novel yet.' });
      return;
    }

    if (mode === 'ai-only' && !aiClient) {
      res.status(503).json({ error: 'AI service is not configured on the server.' });
      return;
    }

    const overallTarget = Math.max(minTotal, loadedChapters.length * perChapterReq);
    const perChapterTarget = Math.max(perChapterReq, Math.ceil(overallTarget / loadedChapters.length));
    for (const ch of loadedChapters) ch.targetCount = perChapterTarget;

    const existingStemsRaw = Array.isArray(req.body?.existingStems) ? req.body.existingStems : [];
    const seenNorms = new Set<string>(
      existingStemsRaw
        .slice(-1000)
        .map((s: unknown) =>
          String(s || '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim()
        )
        .filter(Boolean)
    );

    // Begin NDJSON stream so questions arrive live in the browser within milliseconds
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    const emit = (payload: Record<string, unknown>) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`${JSON.stringify(payload)}\n`);
    };

    const startedAt = Date.now();
    emit({
      type: 'meta',
      mode,
      target: overallTarget,
      chapters: loadedChapters.length,
      perChapter: perChapterTarget,
    });

    let totalSaved = 0;
    let aiCount = 0;
    let vocabCount = 0;
    let rateLimited = false;
    let aiSeq = 0;

    // Compact JSON Gemini helper (~40% fewer output tokens than verbose keys!)
    const runAiSlice = async (
      ch: InstantChapterInput,
      askCount: number,
      sliceIdx: number,
      sliceTotal: number,
      timeoutMs: number
    ): Promise<NovelQuestionItem[]> => {
      if (!aiClient || clientClosed) return [];
      const MAX_SLICE = 9000;
      let excerpt = ch.content;
      if (ch.content.length > MAX_SLICE) {
        const maxStart = ch.content.length - MAX_SLICE;
        const start = sliceTotal > 1 ? Math.round((maxStart * sliceIdx) / (sliceTotal - 1)) : 0;
        excerpt = ch.content.slice(start, start + MAX_SLICE);
      }

      const focusLine =
        focusMix === 'vocabulary'
          ? 'Mix: 70% vocabulary-in-context (synonyms, antonyms, idioms from text) + 30% story comprehension.'
          : focusMix === 'comprehension'
          ? 'Mix: 80% story comprehension (characters, plot, dialogue/who said what, motives, themes, literary devices) + 20% vocabulary.'
          : 'Focus mainly on story comprehension (characters, events, motives, dialogue/who said what, themes, irony, metaphor, foreshadowing) plus key vocabulary-in-context.';

      try {
        const interaction = await Promise.race([
          aiClient.interactions.create({
            model: 'gemini-3.5-flash-lite',
            store: false,
            generation_config: { thinking_level: 'minimal' },
            system_instruction: [
              `JAMB UTME Use of English examiner. Write EXACTLY ${askCount} unique MCQs grounded ONLY in "${novel.title}" Ch.${ch.chapterNumber} (${ch.title}).`,
              focusLine,
              'Keys: t=question stem (no numbering), a/b/c/d=4 concise options, k=correct letter (A|B|C|D balanced), e=1 crisp sentence explanation.',
              'For vocab questions quote the short sentence and put tested word in UPPERCASE.',
            ].join(' '),
            input: `Ch.${ch.chapterNumber}: ${ch.title}\n"""\n${excerpt}\n"""`,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  q: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        t: { type: 'string' },
                        a: { type: 'string' },
                        b: { type: 'string' },
                        c: { type: 'string' },
                        d: { type: 'string' },
                        k: { type: 'string' },
                        e: { type: 'string' },
                      },
                      required: ['t', 'a', 'b', 'c', 'd', 'k', 'e'],
                    },
                  },
                },
                required: ['q'],
              },
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('SLICE_TIMEOUT')), timeoutMs)
          ),
        ]);

        const raw = String(interaction.output_text || '{}')
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        const parsed = JSON.parse(raw) as {
          q?: Array<{ t?: string; a?: string; b?: string; c?: string; d?: string; k?: string; e?: string }>;
        };
        const items = Array.isArray(parsed.q) ? parsed.q : [];
        const now = Date.now();
        const safeSub = `${novel.title} · Ch. ${ch.chapterNumber}`.slice(0, 80);
        const safeRef = `${novel.title} — Ch. ${ch.chapterNumber}: ${ch.title}`.slice(0, 120);
        const out: NovelQuestionItem[] = [];

        for (let i = 0; i < items.length; i++) {
          const it = items[i] ?? {};
          const text = String(it.t || '').replace(/^\s*\d+[.)]\s+/, '').trim().slice(0, 900);
          const optA = String(it.a || '').trim().slice(0, 260);
          const optB = String(it.b || '').trim().slice(0, 260);
          const optC = String(it.c || '').trim().slice(0, 260);
          const optD = String(it.d || '').trim().slice(0, 260);
          const ansRaw = String(it.k || '').trim().toUpperCase();
          const correctAnswer =
            ansRaw === 'A' || ansRaw === 'B' || ansRaw === 'C' || ansRaw === 'D' ? ansRaw : null;
          if (!text || !optA || !optB || !optC || !optD || !correctAnswer) continue;
          const norm = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
          if (norm.length < 12 || seenNorms.has(norm)) continue;
          seenNorms.add(norm);
          aiSeq += 1;
          out.push({
            id: `nvlq-${novel.id.slice(0, 12)}-c${ch.chapterNumber}-${(now + aiSeq).toString(36)}-${aiSeq}`,
            subjectId: 'english',
            topicId: 'eng-novel',
            subtopic: safeSub,
            text,
            options: { A: optA, B: optB, C: optC, D: optD },
            correctAnswer,
            explanation:
              String(it.e || '').trim().slice(0, 500) ||
              `Check Chapter ${ch.chapterNumber} (${ch.title}) of ${novel.title} for this answer.`,
            examYear: null,
            sourceType: 'ai_possible',
            sourceReference: safeRef,
            difficulty: 'medium',
            status: autoApprove ? 'approved' : 'draft',
            isFree: false,
            createdAt: now + aiSeq,
          });
        }
        return out;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('429') || msg.toLowerCase().includes('quota')) {
          rateLimited = true;
        }
        return [];
      }
    };

    const runWithConcurrency = async <T,>(
      tasks: Array<() => Promise<T>>,
      limit: number,
      deadlineAt?: number
    ): Promise<void> => {
      let nextIdx = 0;
      const worker = async () => {
        while (nextIdx < tasks.length && !clientClosed) {
          if (deadlineAt && Date.now() >= deadlineAt) break;
          const current = nextIdx++;
          await tasks[current]();
        }
      };
      await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, () => worker()));
    };

    if (mode === 'turbo-10s') {
      const AI_BUDGET_MS = 7800;
      const deadlineAt = startedAt + AI_BUDGET_MS;

      // 1) Fire parallel AI story-comprehension slices across chapters (up to 6 chapters at once)
      const maxParallelAiSlices = Math.min(loadedChapters.length, 6);
      const aiTasks: Array<() => Promise<void>> = [];
      for (let i = 0; i < maxParallelAiSlices; i++) {
        const ch = loadedChapters[Math.floor((i * loadedChapters.length) / maxParallelAiSlices)];
        aiTasks.push(async () => {
          const remainingMs = deadlineAt - Date.now();
          if (remainingMs < 1500) return;
          const qs = await runAiSlice(ch, 18, 0, 1, Math.min(7200, remainingMs));
          if (qs.length > 0 && !clientClosed) {
            aiCount += qs.length;
            totalSaved += qs.length;
            emit({
              type: 'batch',
              source: 'ai',
              chapterNumber: ch.chapterNumber,
              questions: qs,
              totalSaved,
              aiCount,
              vocabCount,
              elapsedMs: Date.now() - startedAt,
            });
          }
        });
      }
      const aiPromise = aiClient
        ? Promise.race([
            runWithConcurrency(aiTasks, 6, deadlineAt),
            new Promise<void>((resolve) => setTimeout(resolve, AI_BUDGET_MS)),
          ])
        : Promise.resolve();

      // 2) Simultaneously generate instant chapter-grounded vocab/synonym/antonym/cloze/spelling questions (~50ms!)
      const instantAll = generateInstantNovelQuestions({
        novelId: novel.id,
        novelTitle: novel.title,
        chapters: loadedChapters,
        focusMix,
        autoApprove,
        existingStems: Array.from(seenNorms),
        minTotal: overallTarget,
      });

      // Reserve room for fast AI comprehension batches (~100) by holding back top-up until AI finishes
      const immediateCap = aiClient ? Math.max(0, overallTarget - Math.min(90, maxParallelAiSlices * 15)) : overallTarget;
      const immediateBatch: NovelQuestionItem[] = [];
      const reserveBatch: NovelQuestionItem[] = [];

      for (const q of instantAll) {
        const norm = q.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        if (seenNorms.has(norm)) continue;
        seenNorms.add(norm);
        if (immediateBatch.length < immediateCap) {
          immediateBatch.push(q);
        } else {
          reserveBatch.push(q);
        }
      }

      if (immediateBatch.length > 0) {
        vocabCount += immediateBatch.length;
        totalSaved += immediateBatch.length;
        emit({
          type: 'batch',
          source: 'vocab',
          questions: immediateBatch,
          totalSaved,
          aiCount,
          vocabCount,
          elapsedMs: Date.now() - startedAt,
        });
      }

      // 3) Wait up to the 7.8s cap for parallel AI comprehension slices to stream in
      await aiPromise;

      // 4) Top up from reserve batch so totalSaved ALWAYS meets overallTarget (500+!) well under 10s
      if (totalSaved < overallTarget && reserveBatch.length > 0 && !clientClosed) {
        const needed = overallTarget - totalSaved;
        const fill = reserveBatch.slice(0, needed);
        if (fill.length > 0) {
          vocabCount += fill.length;
          totalSaved += fill.length;
          emit({
            type: 'batch',
            source: 'vocab',
            questions: fill,
            totalSaved,
            aiCount,
            vocabCount,
            elapsedMs: Date.now() - startedAt,
          });
        }
      }

      emit({
        type: 'done',
        totalSaved,
        aiCount,
        vocabCount,
        target: overallTarget,
        rateLimited,
        elapsedMs: Date.now() - startedAt,
      });
      res.end();
      return;
    }

    // Pure AI Parallel Streaming mode (no vocabulary fallback, parallelized across chapters)
    const BATCH_SIZE = 25;
    const allTasks: Array<() => Promise<void>> = [];
    for (const ch of loadedChapters) {
      const slices = Math.max(1, Math.ceil(ch.targetCount / BATCH_SIZE));
      for (let s = 0; s < slices; s++) {
        const ask = Math.min(BATCH_SIZE, Math.max(10, ch.targetCount - s * BATCH_SIZE));
        allTasks.push(async () => {
          const qs = await runAiSlice(ch, ask, s, slices, 32_000);
          if (qs.length > 0 && !clientClosed) {
            aiCount += qs.length;
            totalSaved += qs.length;
            emit({
              type: 'batch',
              source: 'ai',
              chapterNumber: ch.chapterNumber,
              questions: qs,
              totalSaved,
              aiCount,
              vocabCount: 0,
              elapsedMs: Date.now() - startedAt,
            });
          }
        });
      }
    }

    await runWithConcurrency(allTasks, 6);
    emit({
      type: 'done',
      totalSaved,
      aiCount,
      vocabCount: 0,
      target: overallTarget,
      rateLimited,
      elapsedMs: Date.now() - startedAt,
    });
    res.end();
  });

  app.get('/api/learning/lessons', (_req: Request, res: Response) => {
    const cache = readLessonsCache();
    res.json({ availableTopicIds: Object.keys(cache) });
  });

  app.get('/api/learning/lessons/:topicId', (req: Request, res: Response) => {
    const topicId = String(req.params.topicId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!topicId) {
      res.status(400).json({ error: 'Invalid topic ID.' });
      return;
    }
    const cache = readLessonsCache();
    const lesson = cache[topicId];
    if (!lesson) {
      res.status(404).json({ error: 'Chapter not generated yet.' });
      return;
    }
    res.json({ lesson });
  });

  const lessonGenTimestamps = new Map<string, number>();

  app.post('/api/learning/generate-lesson', async (req: Request, res: Response) => {
    const { topicId, subjectId, topicName, subtopics, regenerate } = req.body ?? {};
    const safeTopicId = String(topicId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    const safeSubject = String(subjectId || '').toLowerCase();
    const safeTopicName = String(topicName || '').trim().slice(0, 140);
    const safeSubtopics = Array.isArray(subtopics)
      ? subtopics
          .map((s) => String(s || '').trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 12)
      : [];

    if (!safeTopicId || !ALLOWED_SUBJECTS.has(safeSubject) || !safeTopicName) {
      res.status(400).json({ error: 'Please provide a valid subject and topic.' });
      return;
    }

    const cache = readLessonsCache();
    if (!regenerate && cache[safeTopicId]) {
      res.json({ lesson: cache[safeTopicId], cached: true });
      return;
    }

    if (regenerate) {
      const ownerEmail = await verifyOwnerAdminRequest(req);
      if (!ownerEmail) {
        res.status(403).json({ error: 'Only the administrator can regenerate an existing chapter.' });
        return;
      }
    }

    if (!aiClient) {
      res.status(503).json({
        error:
          'AI Learning Mode is not configured yet because GEMINI_API_KEY is not set on the server. Add it in Settings > Secrets to generate full textbook chapters.',
      });
      return;
    }

    // Light per-IP cooldown for fresh generations to protect quota
    const clientKey = req.ip || 'local';
    const lastTs = lessonGenTimestamps.get(clientKey) || 0;
    if (Date.now() - lastTs < 4000) {
      res.status(429).json({ error: 'Please wait a moment before generating another chapter.' });
      return;
    }
    lessonGenTimestamps.set(clientKey, Date.now());

    const subjectLabel =
      safeSubject === 'english'
        ? 'English Language'
        : safeSubject.charAt(0).toUpperCase() + safeSubject.slice(1);

    const prompt = [
      `Write a complete, clear, engaging, original textbook chapter for Nigerian secondary school and JAMB UTME students learning ${subjectLabel}.`,
      `Chapter Topic: ${safeTopicName}.`,
      safeSubtopics.length > 0 ? `Subtopics to cover thoroughly: ${safeSubtopics.join(', ')}.` : '',
      'Important teaching rules:',
      '- This is strictly LEARNING / READING mode (a textbook chapter to understand the topic deeply — do NOT include multiple-choice questions or quiz items).',
      '- Write warmly and clearly so a student reading alone immediately understands every concept from first principles.',
      '- Include an inviting introduction explaining what the topic is all about and why it matters.',
      '- Provide 4 to 6 structured teaching sections covering all subtopics, each with clear explanation paragraphs and 3–5 crisp key bullet points.',
      '- Include 4 to 6 key definitions (glossary terms and plain meanings).',
      '- Include 3 to 4 relatable Nigerian or everyday real-life examples.',
      '- Include 3 to 5 practical memory tips / mnemonics / common mistakes to avoid.',
      '- End with a concise, reassuring chapter summary.',
      '- Use clean LaTeX wrapped in single $...$ only for actual mathematical, physics, or chemical equations/formulas.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are an experienced Nigerian UTME textbook author and master teacher. Produce clear, accurate, original, well-structured textbook chapters designed for deep understanding — never copy copyrighted textbook text and never include practice quiz questions.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              chapterTitle: { type: 'string' },
              subtitle: { type: 'string' },
              estimatedReadMinutes: { type: 'integer' },
              introduction: { type: 'string' },
              sections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    heading: { type: 'string' },
                    content: { type: 'string' },
                    keyPoints: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['heading', 'content', 'keyPoints'],
                },
              },
              keyDefinitions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    term: { type: 'string' },
                    meaning: { type: 'string' },
                  },
                  required: ['term', 'meaning'],
                },
              },
              realWorldExamples: { type: 'array', items: { type: 'string' } },
              memoryTips: { type: 'array', items: { type: 'string' } },
              chapterSummary: { type: 'string' },
            },
            required: [
              'chapterTitle',
              'subtitle',
              'estimatedReadMinutes',
              'introduction',
              'sections',
              'keyDefinitions',
              'realWorldExamples',
              'memoryTips',
              'chapterSummary',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '';
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.sections)) {
        res.status(502).json({ error: 'Received an incomplete chapter format. Please try again.' });
        return;
      }

      const lesson = {
        topicId: safeTopicId,
        subjectId: safeSubject,
        topicName: safeTopicName,
        chapterTitle: String(parsed.chapterTitle || safeTopicName).slice(0, 160),
        subtitle: String(parsed.subtitle || `A complete learning guide to ${safeTopicName}`).slice(0, 260),
        estimatedReadMinutes: Math.max(3, Math.min(25, Number(parsed.estimatedReadMinutes) || 6)),
        introduction: String(parsed.introduction || '').slice(0, 3000),
        sections: parsed.sections.slice(0, 8).map((sec: Record<string, unknown>) => ({
          heading: String(sec.heading || 'Section').slice(0, 160),
          content: String(sec.content || '').slice(0, 4000),
          keyPoints: Array.isArray(sec.keyPoints)
            ? sec.keyPoints.slice(0, 8).map((p) => String(p || '').slice(0, 500))
            : [],
        })),
        keyDefinitions: Array.isArray(parsed.keyDefinitions)
          ? parsed.keyDefinitions.slice(0, 10).map((d: Record<string, unknown>) => ({
              term: String(d.term || '').slice(0, 100),
              meaning: String(d.meaning || '').slice(0, 500),
            }))
          : [],
        realWorldExamples: Array.isArray(parsed.realWorldExamples)
          ? parsed.realWorldExamples.slice(0, 6).map((ex: unknown) => String(ex || '').slice(0, 600))
          : [],
        memoryTips: Array.isArray(parsed.memoryTips)
          ? parsed.memoryTips.slice(0, 8).map((tip: unknown) => String(tip || '').slice(0, 500))
          : [],
        chapterSummary: String(parsed.chapterSummary || '').slice(0, 2000),
        generatedAt: Date.now(),
      };

      cache[safeTopicId] = lesson;
      writeLessonsCache(cache);
      res.json({ lesson, cached: false });
    } catch (err) {
      console.error('Study lesson generation error:', err);
      res.status(502).json({
        error: 'Could not generate this study chapter right now. Please try again in a moment.',
      });
    }
  });

  // Mount Vite middleware in dev or serve static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    if (process.env.DISABLE_HMR === 'true') {
      app.get('/@vite-plugin-pwa/pwa-entry-point-loaded', (_req: Request, res: Response) => {
        res
          .type('application/javascript')
          .send('export default function registerDevSW() {}\n');
      });
      app.get('/@vite/client', async (_req: Request, res: Response, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) {
            next();
            return;
          }
          const patched = transformed.code
            .replace(
              'async connect(handlers) {',
              'async connect() { return; }, async _disabledConnect(handlers) {'
            )
            .replace(
              'ws.send(JSON.stringify(data));',
              'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));'
            )
            .replace(
              'wsTransport.send(data);',
              'try { wsTransport?.send?.(data); } catch {}'
            );
          res.type('application/javascript').send(patched);
        } catch (err) {
          next(err);
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const voiceWss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });

  interface VoiceClientMeta {
    ws: WebSocket;
    roomId: string;
    role: 'host' | 'listener';
    userId: string;
    name: string;
  }

  interface VoiceRoomState {
    host: VoiceClientMeta | null;
    hostMuted: boolean;
    listeners: Map<WebSocket, VoiceClientMeta>;
  }

  const voiceRooms = new Map<string, VoiceRoomState>();
  const MAX_VOICE_LISTENERS = 200;

  const broadcastRoomState = (roomId: string) => {
    const room = voiceRooms.get(roomId);
    if (!room) return;
    const payload = JSON.stringify({
      type: 'room-state',
      roomId,
      hostOnline: Boolean(room.host && room.host.ws.readyState === WebSocket.OPEN),
      hostMuted: room.hostMuted,
      hostName: room.host?.name || '',
      listenerCount: room.listeners.size,
      maxListeners: MAX_VOICE_LISTENERS,
    });
    if (room.host && room.host.ws.readyState === WebSocket.OPEN) {
      room.host.ws.send(payload);
    }
    room.listeners.forEach((client) => {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(payload);
      }
    });
  };

  server.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (reqUrl.pathname !== '/api/voice-ws') {
        return; // Do not touch any other upgrade path
      }
      voiceWss.handleUpgrade(req, socket, head, (ws) => {
        voiceWss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  voiceWss.on('connection', (ws) => {
    let meta: VoiceClientMeta | null = null;

    const leaveCurrentRoom = () => {
      if (!meta) return;
      const room = voiceRooms.get(meta.roomId);
      if (room) {
        if (meta.role === 'host' && room.host?.ws === ws) {
          room.host = null;
          room.hostMuted = false;
        } else {
          room.listeners.delete(ws);
        }
        if (!room.host && room.listeners.size === 0) {
          voiceRooms.delete(meta.roomId);
        } else {
          broadcastRoomState(meta.roomId);
        }
      }
      meta = null;
    };

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        // Relay live audio chunk strictly from the room host to connected listeners
        if (!meta || meta.role !== 'host') return;
        const room = voiceRooms.get(meta.roomId);
        if (!room || room.host?.ws !== ws || room.hostMuted) return;
        room.listeners.forEach((listener) => {
          if (listener.ws.readyState === WebSocket.OPEN) {
            listener.ws.send(data, { binary: true });
          }
        });
        return;
      }

      try {
        const msg = JSON.parse(data.toString('utf8')) as {
          type?: string;
          roomId?: string;
          role?: string;
          idToken?: string;
          userId?: string;
          name?: string;
          muted?: boolean;
          mimeType?: string;
        };
        if (msg.type === 'join') {
          const roomId = String(msg.roomId || '').trim().slice(0, 128);
          const idToken = String(msg.idToken || '').trim();
          if (!/^[a-zA-Z0-9_-]+$/.test(roomId)) {
            ws.send(JSON.stringify({ type: 'error', message: 'Invalid voice room ID.' }));
            return;
          }
          if (!idToken) {
            ws.send(JSON.stringify({ type: 'auth-error', message: 'Sign in required to join live voice lessons.' }));
            return;
          }
          void (async () => {
            const verifiedUser = await verifyFirebaseIdToken(idToken);
            if (!verifiedUser) {
              ws.send(JSON.stringify({ type: 'auth-error', message: 'Sign in required to join live voice lessons.' }));
              return;
            }
            const requestedRole: 'host' | 'listener' = msg.role === 'host' ? 'host' : 'listener';
            if (requestedRole === 'host') {
              const canHost = await verifyGroupHostPermission({
                groupId: roomId,
                idToken,
                user: verifiedUser,
              });
              if (!canHost) {
                ws.send(JSON.stringify({ type: 'auth-error', message: 'Only the group creator or platform admin can host this live lesson.' }));
                return;
              }
            } else {
              const canListen = await verifyGroupAccessPermission({
                groupId: roomId,
                idToken,
                user: verifiedUser,
              });
              if (!canListen) {
                ws.send(JSON.stringify({ type: 'auth-error', message: 'You must be an approved member of this group to join.' }));
                return;
              }
            }
            if (ws.readyState !== WebSocket.OPEN) return;

            leaveCurrentRoom();
            let room = voiceRooms.get(roomId);
            if (!room) {
              room = { host: null, hostMuted: false, listeners: new Map() };
              voiceRooms.set(roomId, room);
            }
            if (requestedRole === 'listener' && room.listeners.size >= MAX_VOICE_LISTENERS) {
              ws.send(
                JSON.stringify({
                  type: 'room-full',
                  message: `This live voice lesson has reached ${MAX_VOICE_LISTENERS} listeners.`,
                })
              );
              return;
            }
            meta = {
              ws,
              roomId,
              role: requestedRole,
              userId: verifiedUser.uid,
              name: String(msg.name || 'Student').slice(0, 80),
            };
            if (requestedRole === 'host') {
              if (room.host && room.host.ws !== ws && room.host.ws.readyState === WebSocket.OPEN) {
                room.host.ws.send(JSON.stringify({ type: 'host-replaced' }));
              }
              room.host = meta;
              room.hostMuted = false;
            } else {
              room.listeners.set(ws, meta);
            }
            broadcastRoomState(roomId);
          })();
        } else if (msg.type === 'host-mute' && meta?.role === 'host') {
          const room = voiceRooms.get(meta.roomId);
          if (room && room.host?.ws === ws) {
            room.hostMuted = Boolean(msg.muted);
            broadcastRoomState(meta.roomId);
          }
        } else if (msg.type === 'host-mime' && meta?.role === 'host') {
          const room = voiceRooms.get(meta.roomId);
          if (room && room.host?.ws === ws) {
            const notice = JSON.stringify({
              type: 'host-mime',
              mimeType: String(msg.mimeType || 'audio/webm').slice(0, 80),
            });
            room.listeners.forEach((l) => {
              if (l.ws.readyState === WebSocket.OPEN) l.ws.send(notice);
            });
          }
        } else if (msg.type === 'host-end' && meta?.role === 'host') {
          const room = voiceRooms.get(meta.roomId);
          if (room && room.host?.ws === ws) {
            const endedPayload = JSON.stringify({ type: 'lesson-ended', roomId: meta.roomId });
            room.listeners.forEach((l) => {
              if (l.ws.readyState === WebSocket.OPEN) l.ws.send(endedPayload);
            });
            room.host = null;
            room.hostMuted = false;
            broadcastRoomState(meta.roomId);
          }
        } else if (msg.type === 'kick-listener' && meta?.role === 'host' && msg.userId) {
          const room = voiceRooms.get(meta.roomId);
          if (room && room.host?.ws === ws) {
            const targetUid = String(msg.userId);
            room.listeners.forEach((l, lws) => {
              if (l.userId === targetUid) {
                if (lws.readyState === WebSocket.OPEN) {
                  lws.send(JSON.stringify({ type: 'kicked', message: 'You were removed from the live lesson by the group host.' }));
                  lws.close();
                }
                room.listeners.delete(lws);
              }
            });
            broadcastRoomState(meta.roomId);
          }
        } else if (msg.type === 'leave') {
          leaveCurrentRoom();
        }
      } catch {
        // Ignore malformed JSON frames
      }
    });

    ws.on('close', leaveCurrentRoom);
    ws.on('error', leaveCurrentRoom);
  });

  server.listen(PORT, HOST, () => {
    console.log(`TopicEdge UTME server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
