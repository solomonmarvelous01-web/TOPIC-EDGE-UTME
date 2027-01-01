import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  CompetitionEntry,
  Entitlement,
  GroupMember,
  GroupMessage,
  GroupMessageReaction,
  JambNovel,
  JambNovelChapter,
  JambNovelChapterMeta,
  JambNovelStatus,
  OptionKey,
  PaymentRecord,
  Question,
  StudyGroup,
  StudyGroupPostMode,
  StudyGroupStatus,
  StudyGroupSubject,
  SubjectId,
  UserProfile,
} from '../types';
import { normalizePhoneNumber } from '../utils/jambReadiness';
import { maskPhoneNumber } from '../utils/competitionLogic';
import { OFFICIAL_BRAND_NAME, OFFICIAL_GROUP_IDS } from '../utils/groupBadges';
import {
  TtlCache,
  canAttemptAfterBackoff,
  createBackoffState,
  createDebouncedCallback,
  dedupeInFlight,
  recordBackoffFailure,
  recordBackoffSuccess,
} from '../utils/egressCache';
import { idbDelete, idbGet, idbSet } from '../utils/idbCache';
import { createTrackedPostgrestFetch } from '../utils/postgrestDiagnostics';
import { appLogger } from '../utils/appLogger';

// Shared explicit column projections (eliminates select('*') over-fetching)
const QUESTION_COLUMNS =
  'id, subject_id, topic_id, subtopic, text, option_a, option_b, option_c, option_d, correct_answer, explanation, exam_year, source_type, source_reference, difficulty, image_url, diagram_required, diagram_note, passage_id, status, is_free, created_at';
const QUESTION_COLUMNS_WITH_UPDATED =
  'id, subject_id, topic_id, subtopic, text, option_a, option_b, option_c, option_d, correct_answer, explanation, exam_year, source_type, source_reference, difficulty, image_url, diagram_required, diagram_note, passage_id, status, is_free, created_at, updated_at';
const LIVE_SESSION_COLUMNS =
  'id, group_id, group_name, host_uid, host_name, host_photo_url, title, is_live, max_listeners, listener_count, started_at, updated_at';
const COMP_SCORE_COLUMNS =
  'round_id, user_id, student_name, student_photo_url, phone_masked, selected_subjects, score_over_400, correct, wrong, unanswered, total, time_used_sec, subject_scores, submitted_at';
const GROUP_MSG_COLUMNS =
  'id, group_id, sender_uid, sender_name, sender_is_host, sender_is_official, type, text, audio_url, audio_duration_sec, media_url, file_name, file_mime, file_size_bytes, reactions, created_at';
const GROUP_MSG_NO_REACTIONS_COLUMNS =
  'id, group_id, sender_uid, sender_name, sender_is_host, sender_is_official, type, text, audio_url, audio_duration_sec, media_url, file_name, file_mime, file_size_bytes, created_at';
const GROUP_MSG_LEGACY_COLUMNS =
  'id, group_id, sender_uid, sender_name, sender_is_host, sender_is_official, type, text, audio_url, audio_duration_sec, created_at';
const GROUP_MEMBER_COLUMNS =
  'id, group_id, uid, name, email, photo_url, role, status, joined_at';
const PAYMENT_LIST_COLUMNS =
  'id, student_id, student_code, student_name, student_email, student_whatsapp, subject_id, subject_ids, amount, sender_account_name, transaction_ref, narration, proof_file_name, status, rejection_reason, created_at, expires_at, submitted_at, reviewed_at, reviewed_by';
const ENTITLEMENT_COLUMNS =
  'id, student_id, subject_id, payment_id, approved_by, approved_at, expires_at, active';
const STUDY_GROUP_COLUMNS =
  'id, name, subject, description, reason, planned_members, creator_uid, creator_name, status, is_official, post_mode, created_at, updated_at';
const ADMIN_USERS_COLUMNS =
  'id, student_code, full_name, email, whatsapp, role, referred_by_code, created_at';
const ADMIN_COMP_SCORE_COLUMNS =
  'round_id, user_id, student_name, phone_masked, selected_subjects, score_over_400, correct, wrong, unanswered, total, time_used_sec, subject_scores, submitted_at';

/**
 * Strips inline base64 data URLs before writing avatar copies into secondary tables.
 * Only lightweight http(s) Storage URLs are replicated; legacy base64 avatars stay solely on users.
 */
function safePublicPhotoUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  return trimmed;
}

// Egress TTL caches (public curriculum cache is kept strictly separate from per-user data)
const QUESTIONS_CACHE_TTL_MS = 5 * 60 * 1000;
const questionsByIdCache = new Map<string, Question>();
let questionsCacheFetchedAt = 0;
let questionsLastUpdatedIso: string | null = null;
let questionsSupportsUpdatedAt = true;
const questionsBackoff = createBackoffState();

const usersDirectoryCache = new TtlCache<SupabaseDirectoryUser[]>(3 * 60 * 1000);
const adminUsersCache = new TtlCache<UserProfile[]>(60 * 1000);
const activityLogsCache = new TtlCache<SupabaseActivityLog[]>(45 * 1000);
const adminAttemptsCache = new TtlCache<SupabaseAttemptSummary[]>(60 * 1000);
const allCompScoresCache = new TtlCache<Array<SupabaseCompetitionEntry & { roundId: string }>>(60 * 1000);
const compThresholdsCache = new TtlCache<CompetitionThresholdsRow>(10 * 60 * 1000);
const aiHistoryCache = new TtlCache<AiHistoryMessage[]>(2 * 60 * 1000);
const liveSessionsCache = new TtlCache<SupabaseLiveSession[]>(15 * 1000);
const studyGroupsCache = new TtlCache<StudyGroup[]>(45 * 1000);
const paymentProofCache = new TtlCache<string | null>(10 * 60 * 1000);
const questionsSubjectCache = new TtlCache<Question[]>(5 * 60 * 1000);
const QUESTIONS_IDB_KEY = 'questions_snapshot_v1';
let questionsIdbHydrated = false;

let cachedAccessToken: { token: string | null; expiresAt: number } | null = null;

function readEnvValue(
  importMetaVal: unknown,
  processEnvVal: unknown
): string {
  const picked =
    typeof importMetaVal === 'string' && importMetaVal.trim()
      ? importMetaVal
      : typeof processEnvVal === 'string' && processEnvVal.trim()
      ? processEnvVal
      : '';
  return picked.trim().replace(/^["']|["']$/g, '').trim();
}

function normalizeSupabaseUrl(raw: string): string {
  const clean = raw.trim().replace(/\/+$/, '');
  if (!clean || clean.includes('MY_SUPABASE')) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  if (/^[a-z0-9-]+\.supabase\.co/i.test(clean)) return `https://${clean}`;
  return clean;
}

const rawUrl = normalizeSupabaseUrl(
  readEnvValue(
    import.meta.env.VITE_SUPABASE_URL,
    typeof process !== 'undefined' && process.env ? process.env.VITE_SUPABASE_URL : undefined
  )
);
const rawAnonKey = readEnvValue(
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  typeof process !== 'undefined' && process.env ? process.env.VITE_SUPABASE_ANON_KEY : undefined
);
const cleanAnonKey = rawAnonKey && !rawAnonKey.includes('MY_SUPABASE') ? rawAnonKey : '';

export const isSupabaseConfigured = Boolean(
  rawUrl && cleanAnonKey && /^https?:\/\//i.test(rawUrl)
);

export function getSupabaseConfigError(): string {
  const missing: string[] = [];
  if (!rawUrl) missing.push('SUPABASEURL');
  else if (!/^https?:\/\//i.test(rawUrl)) missing.push('SUPABASEURL (must start with https://)');
  if (!cleanAnonKey) missing.push('SUPABASEKEY');
  if (missing.length === 0) return '';
  return `Supabase is not connected yet. Missing: ${missing.join(' and ')}. Add them in Vercel → Settings → Environment Variables (Production), then Redeploy with Build Cache cleared.`;
}

const trackedSupabaseFetch = createTrackedPostgrestFetch(
  globalThis.fetch.bind(globalThis),
  Boolean(import.meta.env.DEV)
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, cleanAnonKey, {
      global: {
        fetch: trackedSupabaseFetch,
      },
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'topicedge-supabase-auth',
      },
    })
  : null;

/**
 * Retrieves a valid, refreshed Supabase Auth access token when a session exists.
 * Never prompts the user to sign in again unnecessarily.
 */
export async function supabaseGetValidAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  if (cachedAccessToken && Date.now() < cachedAccessToken.expiresAt) {
    return cachedAccessToken.token;
  }
  return dedupeInFlight('supabase:auth:token', async () => {
    try {
      const { data: sessionData } = await supabase!.auth.getSession();
      const session = sessionData?.session;
      if (!session) {
        cachedAccessToken = { token: null, expiresAt: Date.now() + 5_000 };
        return null;
      }
      const expiresAtMs = (session.expires_at ?? 0) * 1000;
      if (expiresAtMs > 0 && expiresAtMs - Date.now() < 60_000) {
        const { data: refreshed } = await supabase!.auth.refreshSession();
        const nextToken = refreshed?.session?.access_token ?? session.access_token;
        cachedAccessToken = { token: nextToken, expiresAt: Date.now() + 10_000 };
        return nextToken;
      }
      cachedAccessToken = {
        token: session.access_token,
        expiresAt: Math.min(Date.now() + 15_000, expiresAtMs > 60_000 ? expiresAtMs - 60_000 : Date.now() + 5_000),
      };
      return session.access_token;
    } catch {
      return null;
    }
  });
}

export async function supabaseSignInWithGoogleAdmin(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!supabase) {
    return {
      ok: false,
      error: getSupabaseConfigError(),
    };
  }
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: {
          prompt: 'select_account',
          login_hint: 'solomonmarvelous01@gmail.com',
        },
      },
    });
    if (error) {
      return { ok: false, error: error.message || 'Could not start Google sign-in.' };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not start Google sign-in.',
    };
  }
}

export async function supabaseSignOutOAuth(): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {
    // ignore sign-out errors
  }
}

const PBKDF2_ITERATIONS = 100_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  const buffer = new ArrayBuffer(Math.floor(clean.length / 2));
  const out = new Uint8Array(buffer);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Hashes a password with Web Crypto PBKDF2 + random 16-byte salt.
 * Format: pbkdf2:<saltHex>:<hashHex> (never stores plaintext passwords).
 */
export async function hashPasswordPbkdf2(password: string): Promise<string> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2:${bytesToHex(saltBytes)}:${bytesToHex(new Uint8Array(bits))}`;
}

export async function verifyPasswordPbkdf2(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) return false;
  try {
    const saltBytes = hexToBytes(saltHex);
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    return timingSafeEqualStr(bytesToHex(new Uint8Array(bits)), expectedHex);
  } catch {
    return false;
  }
}

export function buildPhoneLookupCandidates(rawPhone: string): string[] {
  const cleaned = normalizePhoneNumber(rawPhone);
  const digits = cleaned.replace(/\D/g, '');
  const set = new Set<string>();
  if (cleaned) set.add(cleaned);
  if (digits) set.add(digits);
  if (digits.startsWith('234') && digits.length >= 13) {
    set.add(`0${digits.slice(3)}`);
    set.add(`+${digits}`);
  } else if (digits.startsWith('0') && digits.length === 11) {
    set.add(`234${digits.slice(1)}`);
    set.add(`+234${digits.slice(1)}`);
  }
  return Array.from(set).filter((v) => v.length >= 7);
}

function makeSupabaseStudentCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'TE-';
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  for (let i = 0; i < buf.length; i += 1) {
    out += chars[buf[i] % chars.length];
  }
  return out;
}

export interface SupabaseAuthResult {
  ok: boolean;
  user?: UserProfile;
  error?: string;
}

interface SupabaseUserRow {
  id: string;
  student_code: string;
  full_name: string;
  email: string;
  whatsapp: string;
  password_hash: string;
  photo_url?: string | null;
  role?: 'student' | 'admin' | null;
  referred_by_code?: string | null;
  created_at?: string | null;
}

function mapRowToUserProfile(row: SupabaseUserRow): UserProfile {
  return {
    uid: row.id,
    studentCode: row.student_code,
    fullName: row.full_name,
    email: row.email,
    whatsapp: row.whatsapp,
    photoUrl: row.photo_url || undefined,
    referredByCode: row.referred_by_code || undefined,
    role: row.role === 'admin' ? 'admin' : 'student',
    createdAt: row.created_at ? Date.parse(row.created_at) || Date.now() : Date.now(),
  };
}

export async function supabaseRegisterUser(params: {
  fullName: string;
  email: string;
  whatsapp: string;
  password: string;
  referredByCode?: string;
}): Promise<SupabaseAuthResult> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured yet.' };
  }
  const fullName = params.fullName.trim();
  const email = params.email.trim().toLowerCase();
  const whatsapp = normalizePhoneNumber(params.whatsapp);

  if (!fullName || !email || !whatsapp || !params.password) {
    return { ok: false, error: 'Please fill in every required field.' };
  }

  try {
    // Check duplicate email
    const { data: emailDup } = await supabase
      .from('users')
      .select('id')
      .ilike('email', email)
      .limit(1);
    if (emailDup && emailDup.length > 0) {
      return { ok: false, error: 'An account with this email already exists. Please log in.' };
    }

    // Check duplicate phone / WhatsApp
    const candidates = buildPhoneLookupCandidates(whatsapp);
    if (candidates.length > 0) {
      const { data: phoneDup } = await supabase
        .from('users')
        .select('id')
        .in('whatsapp', candidates)
        .limit(1);
      if (phoneDup && phoneDup.length > 0) {
        return {
          ok: false,
          error: 'An account with this WhatsApp/phone number already exists. Please log in.',
        };
      }
    }

    // Register with Supabase Auth (never stores plain-text passwords)
    let authUserId: string | undefined;
    try {
      const { data: authData, error: authErr } = await supabase.auth.signUp({
        email,
        password: params.password,
        options: {
          data: {
            full_name: fullName,
            whatsapp,
            student_code: makeSupabaseStudentCode(),
            referred_by_code: params.referredByCode || null,
          },
        },
      });
      if (authErr) {
        const lowerMsg = String(authErr.message || '').toLowerCase();
        // If auth.users already has this email from an earlier Google OAuth attempt
        // but public.users did not have a row yet (already checked above), continue
        // creating the public.users row so email/password login works right away.
        if (!lowerMsg.includes('already registered') && !lowerMsg.includes('already exists')) {
          // Continue syncing profile row using PBKDF2 hash
        }
      } else if (authData?.user?.id) {
        authUserId = authData.user.id;
      }
      // Sign out immediately after registration so user is redirected cleanly to Log In
      await supabase.auth.signOut().catch(() => {});
    } catch {
      // Continue syncing profile row using PBKDF2 hash when Supabase Auth email rate-limit or disabled
    }

    const passwordHash = await hashPasswordPbkdf2(params.password);
    const studentCode = makeSupabaseStudentCode();
    const insertPayload: Record<string, unknown> = {
      student_code: studentCode,
      full_name: fullName,
      email,
      whatsapp,
      password_hash: passwordHash,
      role: 'student',
      referred_by_code: params.referredByCode || null,
    };
    if (authUserId) {
      insertPayload.id = authUserId;
    }

    const { data, error } = await supabase
      .from('users')
      .insert(insertPayload)
      .select(
        'id, student_code, full_name, email, whatsapp, password_hash, photo_url, role, referred_by_code, created_at'
      )
      .single();

    if (error || !data) {
      const msg = String(error?.message || '');
      if (msg.toLowerCase().includes('duplicate')) {
        return { ok: false, error: 'This email or phone number is already registered. Please log in.' };
      }
      return { ok: false, error: msg || 'Could not create your account. Please try again.' };
    }

    const profile = mapRowToUserProfile(data as SupabaseUserRow);
    // Best-effort sync to public.profiles table (created by complete migration)
    void supabase
      .from('profiles')
      .upsert(
        {
          id: profile.uid,
          student_code: profile.studentCode,
          full_name: profile.fullName,
          email: profile.email,
          whatsapp: profile.whatsapp,
          role: profile.role,
          referred_by_code: params.referredByCode || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      )
      .then(() => {});
    void supabaseLogActivity({
      actorName: profile.fullName,
      actorEmail: profile.email,
      action: 'student_registered',
      targetId: profile.uid,
      note: `${profile.fullName} registered (${profile.email})`,
    });
    void supabaseAutoJoinOfficialGroups(profile, false);
    return { ok: true, user: profile };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error creating account.',
    };
  }
}

export async function supabaseLoginUser(params: {
  identifier: string;
  password: string;
}): Promise<SupabaseAuthResult> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured yet.' };
  }
  const rawId = params.identifier.trim();
  const password = params.password;
  if (!rawId || !password) {
    return { ok: false, error: 'Enter your email or phone number and your password.' };
  }

  try {
    let row: SupabaseUserRow | null = null;
    if (rawId.includes('@')) {
      const { data, error } = await supabase
        .from('users')
        .select(
          'id, student_code, full_name, email, whatsapp, password_hash, photo_url, role, referred_by_code, created_at'
        )
        .ilike('email', rawId.toLowerCase())
        .limit(1)
        .maybeSingle();
      if (error) {
        return { ok: false, error: 'Could not reach the login server. Check your internet and try again.' };
      }
      row = (data as SupabaseUserRow | null) ?? null;
    } else {
      const candidates = buildPhoneLookupCandidates(rawId);
      const { data, error } = await supabase
        .from('users')
        .select(
          'id, student_code, full_name, email, whatsapp, password_hash, photo_url, role, referred_by_code, created_at'
        )
        .in('whatsapp', candidates.length ? candidates : [rawId])
        .limit(1)
        .maybeSingle();
      if (error) {
        return { ok: false, error: 'Could not reach the login server. Check your internet and try again.' };
      }
      row = (data as SupabaseUserRow | null) ?? null;
    }

    if (!row) {
      return { ok: false, error: 'No account found for that email or phone number.' };
    }

    // Try establishing a persistent Supabase Auth session first for email logins
    let authSignedIn = false;
    if (rawId.includes('@')) {
      try {
        const { data: authRes, error: authErr } = await supabase.auth.signInWithPassword({
          email: rawId.toLowerCase(),
          password,
        });
        if (!authErr && authRes?.session) {
          authSignedIn = true;
        }
      } catch {
        // Fallback to legacy PBKDF2 row check below
      }
    }

    if (!authSignedIn) {
      const valid = await verifyPasswordPbkdf2(password, row.password_hash);
      if (!valid) {
        return { ok: false, error: 'Incorrect password. Please check and try again.' };
      }
    }

    const profile = mapRowToUserProfile(row);
    // Reserve activity_logs writes for admin authentication & critical events to avoid routine login log ingestion
    if (profile.role === 'admin') {
      void supabaseLogActivity({
        actorName: profile.fullName,
        actorEmail: profile.email,
        action: 'admin_login',
        targetId: profile.uid,
        note: `${profile.fullName} signed in (admin)`,
      });
    }
    return { ok: true, user: profile };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error during login.',
    };
  }
}

export async function supabaseUpdateUserProfile(params: {
  uid: string;
  fullName: string;
  whatsapp: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured.' };
  const cleanedPhone = normalizePhoneNumber(params.whatsapp);
  try {
    const { error } = await supabase
      .from('users')
      .update({
        full_name: params.fullName.trim(),
        whatsapp: cleanedPhone,
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.uid);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Update failed.' };
  }
}

// ---------------------------------------------------------------------------
// Questions Cloud Sync (Admin upload / image extraction -> Student CBT live)
// ---------------------------------------------------------------------------

interface SupabaseQuestionRow {
  id: string;
  subject_id: SubjectId;
  topic_id: string;
  subtopic: string;
  text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: OptionKey;
  explanation: string;
  exam_year: number | null;
  source_type: string;
  source_reference: string;
  difficulty: string;
  image_url: string | null;
  diagram_required: boolean;
  diagram_note: string | null;
  passage_id: string | null;
  status: string;
  is_free: boolean;
  created_at: string;
}

function questionToRow(q: Question) {
  return {
    id: q.id,
    subject_id: q.subjectId,
    topic_id: q.topicId || '',
    subtopic: q.subtopic || '',
    text: q.text || '',
    option_a: q.options?.A || '',
    option_b: q.options?.B || '',
    option_c: q.options?.C || '',
    option_d: q.options?.D || '',
    correct_answer: q.correctAnswer || 'A',
    explanation: q.explanation || '',
    exam_year: q.examYear ?? null,
    source_type: q.sourceType || 'past_verified',
    source_reference: q.sourceReference || '',
    difficulty: q.difficulty || 'medium',
    image_url: q.imageUrl || null,
    diagram_required: Boolean(q.diagramRequired),
    diagram_note: q.diagramNote || null,
    passage_id: q.passageId || null,
    status: q.status || 'approved',
    is_free: Boolean(q.isFree),
    updated_at: new Date().toISOString(),
  };
}

function rowToQuestion(row: SupabaseQuestionRow): Question {
  return {
    id: row.id,
    subjectId: row.subject_id,
    topicId: row.topic_id || '',
    subtopic: row.subtopic || '',
    text: row.text || '',
    options: {
      A: row.option_a || '',
      B: row.option_b || '',
      C: row.option_c || '',
      D: row.option_d || '',
    },
    correctAnswer: (['A', 'B', 'C', 'D'].includes(row.correct_answer)
      ? row.correct_answer
      : 'A') as OptionKey,
    explanation: row.explanation || '',
    examYear: row.exam_year ?? null,
    sourceType: (row.source_type || 'past_verified') as Question['sourceType'],
    sourceReference: row.source_reference || '',
    difficulty: (row.difficulty || 'medium') as Question['difficulty'],
    imageUrl: row.image_url || undefined,
    diagramRequired: Boolean(row.diagram_required),
    diagramNote: row.diagram_note || undefined,
    passageId: row.passage_id || undefined,
    status: (row.status || 'approved') as Question['status'],
    isFree: Boolean(row.is_free),
    createdAt: row.created_at ? Date.parse(row.created_at) || Date.now() : Date.now(),
  };
}

interface PersistedQuestionsSnapshot {
  fetchedAt: number;
  lastUpdatedIso: string | null;
  items: Question[];
}

async function hydrateQuestionsFromIdb(): Promise<void> {
  if (questionsIdbHydrated) return;
  questionsIdbHydrated = true;
  try {
    const snap = await idbGet<PersistedQuestionsSnapshot>(QUESTIONS_IDB_KEY);
    if (!snap || !Array.isArray(snap.items) || snap.items.length === 0) return;
    if (questionsByIdCache.size > 0) return;
    for (const q of snap.items) {
      if (q?.id) questionsByIdCache.set(q.id, q);
    }
    questionsCacheFetchedAt = snap.fetchedAt || 0;
    questionsLastUpdatedIso = snap.lastUpdatedIso || null;
  } catch {
    // ignore IndexedDB errors in private/restricted browsers
  }
}

function persistQuestionsToIdb(): void {
  const payload: PersistedQuestionsSnapshot = {
    fetchedAt: questionsCacheFetchedAt,
    lastUpdatedIso: questionsLastUpdatedIso,
    items: Array.from(questionsByIdCache.values()),
  };
  void idbSet(QUESTIONS_IDB_KEY, payload);
}

export function invalidateSupabaseQuestionsCache(): void {
  questionsCacheFetchedAt = 0;
  questionsLastUpdatedIso = null;
  questionsSubjectCache.clear();
  void idbDelete(QUESTIONS_IDB_KEY);
}

export async function supabaseFetchQuestionsBySubject(
  subjectId: SubjectId,
  options?: { force?: boolean; status?: Question['status'] }
): Promise<Question[]> {
  if (!supabase || !subjectId) return [];
  const cacheKey = `${subjectId}:${options?.status || 'all'}`;
  if (!options?.force) {
    const cached = questionsSubjectCache.get(cacheKey);
    if (cached) return cached;
  }
  return dedupeInFlight(`supabase:questions:subj:${cacheKey}`, async () => {
    try {
      let q = supabase!
        .from('questions')
        .select(QUESTION_COLUMNS)
        .eq('subject_id', subjectId)
        .order('created_at', { ascending: false })
        .limit(500);
      if (options?.status) q = q.eq('status', options.status);
      const { data, error } = await q;
      if (error || !Array.isArray(data)) return [];
      const mapped = (data as SupabaseQuestionRow[]).map(rowToQuestion);
      questionsSubjectCache.set(cacheKey, mapped);
      for (const item of mapped) questionsByIdCache.set(item.id, item);
      return mapped;
    } catch {
      return [];
    }
  });
}

export async function supabaseFetchQuestionsPage(params: {
  subjectId?: SubjectId;
  topicId?: string;
  status?: Question['status'];
  limit?: number;
  offset?: number;
}): Promise<Question[]> {
  if (!supabase) return [];
  const limit = Math.max(1, Math.min(params.limit ?? 50, 250));
  const offset = Math.max(0, params.offset ?? 0);
  try {
    let q = supabase
      .from('questions')
      .select(QUESTION_COLUMNS)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (params.subjectId) q = q.eq('subject_id', params.subjectId);
    if (params.topicId) q = q.eq('topic_id', params.topicId);
    if (params.status) q = q.eq('status', params.status);
    const { data, error } = await q;
    if (error || !Array.isArray(data)) return [];
    return (data as SupabaseQuestionRow[]).map(rowToQuestion);
  } catch {
    return [];
  }
}

export async function supabaseFetchAllQuestions(options?: {
  force?: boolean;
  deltaOnly?: boolean;
}): Promise<Question[]> {
  if (!supabase) return [];
  await hydrateQuestionsFromIdb();
  const now = Date.now();
  const hasCache = questionsByIdCache.size > 0;
  const cacheFresh = hasCache && now - questionsCacheFetchedAt < QUESTIONS_CACHE_TTL_MS;

  if (!options?.force && !options?.deltaOnly && cacheFresh) {
    return Array.from(questionsByIdCache.values());
  }
  if (!options?.force && !canAttemptAfterBackoff(questionsBackoff)) {
    return Array.from(questionsByIdCache.values());
  }

  const dedupeKey = options?.deltaOnly && hasCache ? 'supabase:questions:delta' : 'supabase:questions:all';
  return dedupeInFlight(dedupeKey, async () => {
    try {
      // Incremental delta sync: fetch ONLY rows changed since the last sync timestamp.
      if (
        !options?.force &&
        hasCache &&
        questionsLastUpdatedIso &&
        questionsSupportsUpdatedAt
      ) {
        const { data: deltaData, error: deltaErr } = await supabase!
          .from('questions')
          .select(QUESTION_COLUMNS_WITH_UPDATED)
          .gt('updated_at', questionsLastUpdatedIso)
          .order('updated_at', { ascending: true })
          .limit(500);
        if (!deltaErr && Array.isArray(deltaData)) {
          let maxUpdated = questionsLastUpdatedIso;
          for (const raw of deltaData as Array<SupabaseQuestionRow & { updated_at?: string }>) {
            const q = rowToQuestion(raw);
            questionsByIdCache.set(q.id, q);
            if (raw.updated_at && raw.updated_at > maxUpdated) {
              maxUpdated = raw.updated_at;
            }
          }
          questionsLastUpdatedIso = maxUpdated;
          questionsCacheFetchedAt = Date.now();
          persistQuestionsToIdb();
          recordBackoffSuccess(questionsBackoff);
          return Array.from(questionsByIdCache.values());
        }
        if (deltaErr && /updated_at/i.test(deltaErr.message || '')) {
          questionsSupportsUpdatedAt = false;
        }
      }

      // Full paginated sync (runs only on cold load or explicit force refresh)
      const pageSize = 500;
      const maxPages = 12; // up to 6,000 total questions
      const collected: Array<SupabaseQuestionRow & { updated_at?: string }> = [];
      let activeSelectCols = questionsSupportsUpdatedAt ? QUESTION_COLUMNS_WITH_UPDATED : QUESTION_COLUMNS;

      for (let page = 0; page < maxPages; page += 1) {
        const from = page * pageSize;
        const to = from + pageSize - 1;
        const firstRes = await supabase!
          .from('questions')
          .select(activeSelectCols)
          .order('created_at', { ascending: false })
          .range(from, to);
        let rowsData: unknown = firstRes.data;
        let error = firstRes.error;
        if (error && questionsSupportsUpdatedAt && /updated_at/i.test(error.message || '')) {
          questionsSupportsUpdatedAt = false;
          activeSelectCols = QUESTION_COLUMNS;
          const retry = await supabase!
            .from('questions')
            .select(QUESTION_COLUMNS)
            .order('created_at', { ascending: false })
            .range(from, to);
          rowsData = retry.data;
          error = retry.error;
        }
        if (error) {
          recordBackoffFailure(questionsBackoff, 10_000, 120_000);
          appLogger.warn('supabase:questions', error.message);
          return Array.from(questionsByIdCache.values());
        }
        if (!Array.isArray(rowsData) || rowsData.length === 0) break;
        collected.push(...(rowsData as Array<SupabaseQuestionRow & { updated_at?: string }>));
        if (rowsData.length < pageSize) break;
      }

      questionsByIdCache.clear();
      let maxUpdated = questionsLastUpdatedIso || '';
      for (const raw of collected) {
        const q = rowToQuestion(raw);
        questionsByIdCache.set(q.id, q);
        if (raw.updated_at && raw.updated_at > maxUpdated) {
          maxUpdated = raw.updated_at;
        }
      }
      if (maxUpdated) questionsLastUpdatedIso = maxUpdated;
      questionsCacheFetchedAt = Date.now();
      persistQuestionsToIdb();
      recordBackoffSuccess(questionsBackoff);
      return Array.from(questionsByIdCache.values());
    } catch (err) {
      recordBackoffFailure(questionsBackoff, 10_000, 120_000);
      appLogger.warn('supabase:questions', err);
      return Array.from(questionsByIdCache.values());
    }
  });
}

export async function supabaseUpsertQuestion(q: Question): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured.' };
  try {
    const { error } = await supabase.from('questions').upsert(questionToRow(q), {
      onConflict: 'id',
    });
    if (error) return { ok: false, error: error.message };
    questionsByIdCache.set(q.id, q);
    invalidateSupabaseQuestionsCache();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Save failed.' };
  }
}

export async function supabaseUpsertQuestionsBatch(
  list: Question[]
): Promise<{ ok: boolean; count: number; error?: string }> {
  if (!supabase || list.length === 0) return { ok: false, count: 0 };
  try {
    const chunkSize = 100;
    let saved = 0;
    for (let i = 0; i < list.length; i += chunkSize) {
      const chunk = list.slice(i, i + chunkSize).map(questionToRow);
      const { error } = await supabase.from('questions').upsert(chunk, { onConflict: 'id' });
      if (error) return { ok: false, count: saved, error: error.message };
      saved += chunk.length;
    }
    for (const q of list) questionsByIdCache.set(q.id, q);
    invalidateSupabaseQuestionsCache();
    return { ok: true, count: saved };
  } catch (err) {
    return { ok: false, count: 0, error: err instanceof Error ? err.message : 'Batch save failed.' };
  }
}

/**
 * Approves any number of questions in chunks of 100 by updating ONLY status='approved'
 * (avoids re-uploading question text/base64 diagrams). Falls back to upsert for rows
 * that exist locally but have not yet been inserted in Supabase.
 */
export async function supabaseApproveQuestionsBatch(
  ids: string[],
  fallbackQuestions: Question[] = []
): Promise<{ ok: boolean; count: number; error?: string }> {
  if (!supabase || ids.length === 0) return { ok: false, count: 0 };
  try {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    const chunkSize = 100;
    const updatedIds = new Set<string>();
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const { data, error } = await supabase
        .from('questions')
        .update({ status: 'approved' })
        .in('id', chunk)
        .select('id');
      if (error) return { ok: false, count: updatedIds.size, error: error.message };
      if (Array.isArray(data)) {
        for (const r of data as Array<{ id?: string }>) {
          if (r?.id) updatedIds.add(r.id);
        }
      }
    }

    const missingRows = fallbackQuestions.filter((q) => !updatedIds.has(q.id));
    if (missingRows.length > 0) {
      const up = await supabaseUpsertQuestionsBatch(
        missingRows.map((q) => ({ ...q, status: 'approved' as const }))
      );
      if (!up.ok) {
        return {
          ok: false,
          count: updatedIds.size + up.count,
          error: up.error || 'Could not insert unsynced questions.',
        };
      }
      for (const q of missingRows) updatedIds.add(q.id);
    }

    for (const id of updatedIds) {
      const cached = questionsByIdCache.get(id);
      if (cached) questionsByIdCache.set(id, { ...cached, status: 'approved' });
    }
    invalidateSupabaseQuestionsCache();
    return { ok: true, count: updatedIds.size || uniqueIds.length };
  } catch (err) {
    return { ok: false, count: 0, error: err instanceof Error ? err.message : 'Approve failed.' };
  }
}

export async function supabaseDeleteQuestion(id: string): Promise<{ ok: boolean }> {
  if (!supabase) return { ok: false };
  try {
    const { error } = await supabase.from('questions').delete().eq('id', id);
    if (!error) {
      questionsByIdCache.delete(id);
      invalidateSupabaseQuestionsCache();
    }
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

export async function supabaseDeleteQuestionsBatch(
  ids: string[]
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || ids.length === 0) return { ok: false };
  try {
    const chunkSize = 100;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const { error } = await supabase.from('questions').delete().in('id', chunk);
      if (error) return { ok: false, error: error.message };
    }
    for (const id of ids) questionsByIdCache.delete(id);
    invalidateSupabaseQuestionsCache();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Batch delete failed.' };
  }
}

export async function supabaseDeleteNonAiQuestions(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase
      .from('questions')
      .delete()
      .neq('source_type', 'ai_possible');
    if (error) return { ok: false, error: error.message };
    for (const [id, q] of questionsByIdCache.entries()) {
      if (q.sourceType !== 'ai_possible') questionsByIdCache.delete(id);
    }
    invalidateSupabaseQuestionsCache();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not clear non-AI questions.',
    };
  }
}

export function subscribeSupabaseQuestions(
  onChange: (questions: Question[]) => void,
  onDelete?: (deletedId: string) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let cancelled = false;
  let isSubscribed = false;

  const pullDelta = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchAllQuestions({ deltaOnly: true }).then((rows) => {
      if (!cancelled && rows.length > 0) onChange(rows);
    });
  };

  // Single cached initial fetch (skips network if already loaded within TTL)
  void supabaseFetchAllQuestions().then((rows) => {
    if (!cancelled && rows.length > 0) onChange(rows);
  });

  // Coalesce bursts of admin bulk imports/approvals into a single delta sync
  const debouncedPull = createDebouncedCallback(pullDelta, 1_500);

  const channel = client
    .channel('topicedge-questions-live')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'questions' },
      () => debouncedPull.schedule()
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'questions' },
      () => debouncedPull.schedule()
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'questions' },
      (payload) => {
        const deletedId = String((payload?.old as { id?: string } | undefined)?.id || '');
        if (deletedId) {
          questionsByIdCache.delete(deletedId);
          onDelete?.(deletedId);
        }
        debouncedPull.schedule();
      }
    )
    .subscribe((status) => {
      isSubscribed = status === 'SUBSCRIBED';
    });

  // Only poll as a gentle fallback when Realtime WebSocket is NOT connected (every 5 min)
  const pollId = window.setInterval(() => {
    if (!isSubscribed && document.visibilityState === 'visible') {
      pullDelta();
    }
  }, 5 * 60_000);

  return () => {
    cancelled = true;
    debouncedPull.cancel();
    window.clearInterval(pollId);
    void client.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------
// Live Study Sessions Sync
// ---------------------------------------------------------------------------

export interface SupabaseLiveSession {
  id: string;
  groupId: string;
  groupName: string;
  hostUid: string;
  hostName: string;
  hostPhotoUrl?: string;
  title: string;
  isLive: boolean;
  maxListeners: number;
  listenerCount: number;
  startedAt: number;
  updatedAt: number;
}

interface SupabaseLiveSessionRow {
  id: string;
  group_id: string;
  group_name: string;
  host_uid: string;
  host_name: string;
  host_photo_url: string | null;
  title: string;
  is_live: boolean;
  max_listeners: number;
  listener_count: number;
  started_at: string;
  updated_at: string;
}

function mapLiveRow(row: SupabaseLiveSessionRow): SupabaseLiveSession {
  return {
    id: row.id,
    groupId: row.group_id,
    groupName: row.group_name,
    hostUid: row.host_uid,
    hostName: row.host_name,
    hostPhotoUrl: row.host_photo_url || undefined,
    title: row.title || 'Live Voice Study Session',
    isLive: Boolean(row.is_live),
    maxListeners: row.max_listeners || 200,
    listenerCount: row.listener_count || 0,
    startedAt: row.started_at ? Date.parse(row.started_at) || Date.now() : Date.now(),
    updatedAt: row.updated_at ? Date.parse(row.updated_at) || Date.now() : Date.now(),
  };
}

export async function supabaseFetchLiveSessions(force = false): Promise<SupabaseLiveSession[]> {
  if (!supabase) return [];
  if (!force) {
    const cached = liveSessionsCache.get('active');
    if (cached) return cached;
  }
  return dedupeInFlight('supabase:live_sessions', async () => {
    try {
      const { data, error } = await supabase!
        .from('live_sessions')
        .select(LIVE_SESSION_COLUMNS)
        .eq('is_live', true)
        .order('updated_at', { ascending: false })
        .limit(50);
      if (error) {
        appLogger.warn('supabase:live_sessions', error.message);
        return [];
      }
      if (!Array.isArray(data)) return [];
      const mapped = (data as SupabaseLiveSessionRow[]).map(mapLiveRow);
      liveSessionsCache.set('active', mapped);
      return mapped;
    } catch (err) {
      appLogger.warn('supabase:live_sessions', err);
      return [];
    }
  });
}

export async function supabaseStartLiveSession(params: {
  groupId: string;
  groupName: string;
  hostUid: string;
  hostName: string;
  hostPhotoUrl?: string;
  title: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const now = new Date().toISOString();
    const { error } = await supabase.from('live_sessions').upsert(
      {
        id: `live-${params.groupId}`,
        group_id: params.groupId,
        group_name: params.groupName,
        host_uid: params.hostUid,
        host_name: params.hostName,
        host_photo_url: safePublicPhotoUrl(params.hostPhotoUrl),
        title: params.title,
        is_live: true,
        max_listeners: 200,
        listener_count: 0,
        started_at: now,
        updated_at: now,
      },
      { onConflict: 'group_id' }
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not save live session.' };
  }
}

export async function supabaseEndLiveSession(groupId: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase
      .from('live_sessions')
      .update({ is_live: false, listener_count: 0, updated_at: new Date().toISOString() })
      .eq('group_id', groupId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not end live session.' };
  }
}

export async function supabaseUpdateLiveListeners(
  groupId: string,
  listenerCount: number
): Promise<void> {
  if (!supabase) return;
  try {
    await supabase
      .from('live_sessions')
      .update({
        listener_count: Math.max(0, Math.floor(listenerCount)),
        updated_at: new Date().toISOString(),
      })
      .eq('group_id', groupId);
  } catch {
    // ignore transient live count sync errors
  }
}

const liveSessionListeners = new Set<(sessions: SupabaseLiveSession[]) => void>();
let liveSessionTeardown: (() => void) | null = null;
let lastLiveSessionsValue: SupabaseLiveSession[] | null = null;

export function subscribeSupabaseLiveSessions(
  onUpdate: (sessions: SupabaseLiveSession[]) => void
): () => void {
  if (!supabase) return () => {};
  liveSessionListeners.add(onUpdate);
  if (lastLiveSessionsValue) {
    onUpdate(lastLiveSessionsValue);
  }
  if (!liveSessionTeardown) {
    const client = supabase;
    let isSubscribed = false;
    const pull = (force = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void supabaseFetchLiveSessions(force).then((rows) => {
        lastLiveSessionsValue = rows;
        for (const fn of liveSessionListeners) fn(rows);
      });
    };
    const debouncedPull = createDebouncedCallback(() => pull(true), 500);
    pull(false);
    const channel = client
      .channel('topicedge-live-sessions-shared')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'live_sessions' },
        () => debouncedPull.schedule()
      )
      .subscribe((status) => {
        isSubscribed = status === 'SUBSCRIBED';
      });
    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !isSubscribed) {
        pull(true);
      }
    }, 30_000);
    const onVis = () => {
      if (document.visibilityState === 'visible' && !isSubscribed) pull(false);
    };
    document.addEventListener('visibilitychange', onVis);
    liveSessionTeardown = () => {
      debouncedPull.cancel();
      window.clearInterval(pollId);
      document.removeEventListener('visibilitychange', onVis);
      void client.removeChannel(channel);
      liveSessionTeardown = null;
    };
  }

  return () => {
    liveSessionListeners.delete(onUpdate);
    if (liveSessionListeners.size === 0 && liveSessionTeardown) {
      liveSessionTeardown();
    }
  };
}

// ---------------------------------------------------------------------------
// Weekly Saturday Competition Scores Sync (Live Leaderboard + Winner Contact)
// ---------------------------------------------------------------------------

interface SupabaseCompScoreRow {
  id: string;
  round_id: string;
  user_id: string;
  student_name: string;
  student_photo_url: string | null;
  whatsapp: string;
  phone_masked: string;
  selected_subjects: string[];
  score_over_400: number;
  correct: number;
  wrong: number;
  unanswered: number;
  total: number;
  time_used_sec: number;
  subject_scores: Record<string, { correct: number; total: number }>;
  submitted_at: string;
}

export interface SupabaseCompetitionEntry extends CompetitionEntry {
  whatsapp?: string;
}

function mapCompScoreRow(row: SupabaseCompScoreRow): SupabaseCompetitionEntry {
  return {
    uid: row.user_id,
    studentName: row.student_name,
    studentPhotoUrl: row.student_photo_url || undefined,
    whatsapp: row.whatsapp || undefined,
    phoneMasked: row.phone_masked || maskPhoneNumber(row.whatsapp || ''),
    selectedSubjects: (row.selected_subjects || []) as SubjectId[],
    scoreOver400: row.score_over_400 || 0,
    correct: row.correct || 0,
    wrong: row.wrong || 0,
    unanswered: row.unanswered || 0,
    total: row.total || 100,
    timeUsedSec: row.time_used_sec || 0,
    subjectScores: (row.subject_scores || {}) as CompetitionEntry['subjectScores'],
    submittedAt: row.submitted_at ? Date.parse(row.submitted_at) || Date.now() : Date.now(),
  };
}

export async function supabaseHasSubmittedCompetitionScore(
  roundId: string,
  userId: string
): Promise<boolean> {
  if (!supabase || !roundId || !userId) return false;
  try {
    const { data, error } = await supabase
      .from('competition_scores')
      .select('id')
      .eq('round_id', roundId)
      .eq('user_id', userId)
      .limit(1);
    if (error || !Array.isArray(data)) return false;
    return data.length > 0;
  } catch {
    return false;
  }
}

export async function supabaseSubmitCompetitionScore(params: {
  roundId: string;
  entry: CompetitionEntry;
  whatsapp?: string;
}): Promise<{ ok: boolean; alreadySubmitted?: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured.' };
  const cleanPhone = normalizePhoneNumber(params.whatsapp || '');
  try {
    // Strictly enforce ONE attempt per round — never overwrite a previous submission
    const alreadyExists = await supabaseHasSubmittedCompetitionScore(
      params.roundId,
      params.entry.uid
    );
    if (alreadyExists) {
      return {
        ok: false,
        alreadySubmitted: true,
        error: 'You have already submitted this weekly competition. Only one attempt is allowed.',
      };
    }
    const { error } = await supabase.from('competition_scores').insert({
      id: `${params.roundId}__${params.entry.uid}`,
      round_id: params.roundId,
      user_id: params.entry.uid,
      student_name: params.entry.studentName,
      student_photo_url: safePublicPhotoUrl(params.entry.studentPhotoUrl),
      whatsapp: cleanPhone,
      phone_masked: params.entry.phoneMasked || maskPhoneNumber(cleanPhone),
      selected_subjects: params.entry.selectedSubjects,
      score_over_400: params.entry.scoreOver400,
      correct: params.entry.correct,
      wrong: params.entry.wrong,
      unanswered: params.entry.unanswered,
      total: params.entry.total,
      time_used_sec: params.entry.timeUsedSec,
      subject_scores: params.entry.subjectScores,
      submitted_at: new Date().toISOString(),
    });
    if (error) {
      if (/duplicate|unique|23505/i.test(error.message || '')) {
        return {
          ok: false,
          alreadySubmitted: true,
          error: 'You have already submitted this weekly competition. Only one attempt is allowed.',
        };
      }
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Score save failed.' };
  }
}

export async function supabaseFetchCompetitionScores(
  roundId: string
): Promise<SupabaseCompetitionEntry[]> {
  if (!supabase || !roundId) return [];
  return dedupeInFlight(`supabase:comp:${roundId}`, async () => {
    try {
      const { data, error } = await supabase!
        .from('competition_scores')
        .select(COMP_SCORE_COLUMNS)
        .eq('round_id', roundId)
        .order('score_over_400', { ascending: false })
        .order('time_used_sec', { ascending: true })
        .order('submitted_at', { ascending: true })
        .limit(300);
      if (error || !Array.isArray(data)) return [];
      return (data as SupabaseCompScoreRow[]).map(mapCompScoreRow);
    } catch {
      return [];
    }
  });
}

export async function supabaseUpdateWinnerPhone(params: {
  roundId: string;
  userId: string;
  whatsapp: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured.' };
  const cleaned = normalizePhoneNumber(params.whatsapp);
  const masked = maskPhoneNumber(cleaned);
  try {
    await supabase
      .from('competition_scores')
      .update({ whatsapp: cleaned, phone_masked: masked })
      .eq('round_id', params.roundId)
      .eq('user_id', params.userId);
    await supabase
      .from('users')
      .update({ whatsapp: cleaned, updated_at: new Date().toISOString() })
      .eq('id', params.userId);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Phone update failed.' };
  }
}

export function subscribeSupabaseCompetitionScores(
  roundId: string,
  onUpdate: (entries: SupabaseCompetitionEntry[]) => void
): () => void {
  if (!supabase || !roundId) return () => {};
  const client = supabase;
  void supabaseFetchCompetitionScores(roundId).then(onUpdate);
  const channel = client
    .channel(`topicedge-comp-${roundId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'competition_scores',
        filter: `round_id=eq.${roundId}`,
      },
      () => {
        void supabaseFetchCompetitionScores(roundId).then(onUpdate);
      }
    )
    .subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------
// Group Chat Messages & Voice Notes Sync (WhatsApp-style on Vercel / Supabase)
// ---------------------------------------------------------------------------

interface SupabaseGroupMessageRow {
  id: string;
  group_id: string;
  sender_uid: string;
  sender_name: string;
  sender_photo_url?: string | null;
  sender_is_host: boolean;
  sender_is_official: boolean;
  type: 'text' | 'voice' | 'image' | 'file';
  text: string;
  audio_url: string | null;
  audio_duration_sec: number | null;
  media_url?: string | null;
  file_name?: string | null;
  file_mime?: string | null;
  file_size_bytes?: number | null;
  reactions?: Record<string, Array<string | Partial<GroupMessageReaction>>> | null;
  created_at: string;
}

export function normalizeMessageReactions(
  raw: unknown
): Record<string, GroupMessageReaction[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, GroupMessageReaction[]> = {};
  for (const [emoji, val] of Object.entries(raw as Record<string, unknown>)) {
    const cleanEmoji = emoji.trim();
    if (!cleanEmoji || cleanEmoji.length > 16 || !Array.isArray(val)) continue;
    const byUid = new Map<string, GroupMessageReaction>();
    for (const item of val) {
      if (typeof item === 'string') {
        const uid = item.trim();
        if (!uid) continue;
        if (!byUid.has(uid)) {
          byUid.set(uid, { uid, name: '' });
        }
      } else if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const uid = typeof rec.uid === 'string' ? rec.uid.trim() : '';
        if (!uid) continue;
        const rawName = typeof rec.name === 'string' ? rec.name.trim().slice(0, 80) : '';
        const safePhoto =
          typeof rec.photoUrl === 'string' ? safePublicPhotoUrl(rec.photoUrl) || undefined : undefined;
        const reactedAt =
          typeof rec.reactedAt === 'number' && Number.isFinite(rec.reactedAt)
            ? rec.reactedAt
            : undefined;
        const prev = byUid.get(uid);
        byUid.set(uid, {
          uid,
          name: rawName || prev?.name || '',
          ...(safePhoto || prev?.photoUrl ? { photoUrl: safePhoto || prev?.photoUrl } : {}),
          ...(reactedAt ?? prev?.reactedAt ? { reactedAt: reactedAt ?? prev?.reactedAt } : {}),
        });
      }
    }
    const list = Array.from(byUid.values());
    if (list.length > 0) {
      result[cleanEmoji] = list;
    }
  }
  return result;
}

function areReactionsEqual(
  a?: Record<string, GroupMessageReaction[]>,
  b?: Record<string, GroupMessageReaction[]>
): boolean {
  const normA = normalizeMessageReactions(a);
  const normB = normalizeMessageReactions(b);
  const keysA = Object.keys(normA).sort();
  const keysB = Object.keys(normB).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    const k = keysA[i];
    if (k !== keysB[i]) return false;
    const listA = normA[k];
    const listB = normB[k];
    if (listA.length !== listB.length) return false;
    for (let j = 0; j < listA.length; j += 1) {
      if (
        listA[j].uid !== listB[j].uid ||
        listA[j].name !== listB[j].name
      ) {
        return false;
      }
    }
  }
  return true;
}

function mapGroupMsgRow(row: SupabaseGroupMessageRow): GroupMessage {
  const safeType: GroupMessage['type'] =
    row.type === 'voice' || row.type === 'image' || row.type === 'file' ? row.type : 'text';
  const reactions = normalizeMessageReactions(row.reactions);
  return {
    id: row.id,
    groupId: row.group_id,
    senderUid: row.sender_uid,
    senderName: row.sender_name,
    senderPhotoUrl: row.sender_photo_url || undefined,
    senderIsHost: Boolean(row.sender_is_host),
    senderIsOfficial: Boolean(row.sender_is_official),
    type: safeType,
    text: row.text || '',
    audioUrl: row.audio_url || undefined,
    audioDurationSec: row.audio_duration_sec ?? undefined,
    mediaUrl: row.media_url || undefined,
    fileName: row.file_name || undefined,
    fileMime: row.file_mime || undefined,
    fileSizeBytes: row.file_size_bytes ?? undefined,
    reactions: Object.keys(reactions).length > 0 ? reactions : undefined,
    createdAt: row.created_at ? Date.parse(row.created_at) || Date.now() : Date.now(),
  };
}

// Zero-SQL permanent fallback inside the existing `public.group_messages` table:
// Each reacted message can store its reactions JSON in a hidden row whose `group_id` is
// `__rxn__<groupId>` (never shown in any chat feed, count, notification, or export!).
const REACTION_GROUP_PREFIX = '__rxn__';
const REACTION_ROW_PREFIX = 'rxn::';
let nativeReactionsColAvailable: boolean | null = null;

function reactionGroupId(groupId: string): string {
  return `${REACTION_GROUP_PREFIX}${groupId}`;
}

function reactionRowId(messageId: string): string {
  return `${REACTION_ROW_PREFIX}${messageId}`;
}

function isMissingReactionsColumnError(err: { message?: string; code?: string } | null): boolean {
  if (!err) return false;
  const msg = err.message || '';
  const code = err.code || '';
  if (code === '42703' || code === 'PGRST204') return true;
  return /could not find the ['"]?reactions['"]? column|column ['"]?(?:group_messages\.)?reactions['"]? does not exist/i.test(
    msg
  );
}

function parseReactionSidecarText(rawText: string | null | undefined): Record<string, GroupMessageReaction[]> {
  if (!rawText) return {};
  try {
    return normalizeMessageReactions(JSON.parse(rawText));
  } catch {
    return {};
  }
}

async function supabaseFetchReactionSidecars(
  groupId: string
): Promise<Map<string, Record<string, GroupMessageReaction[]>>> {
  const out = new Map<string, Record<string, GroupMessageReaction[]>>();
  if (!supabase || !groupId) return out;
  try {
    const { data, error } = await supabase
      .from('group_messages')
      .select('id, text')
      .eq('group_id', reactionGroupId(groupId))
      .limit(500);
    if (error || !Array.isArray(data)) return out;
    for (const row of data as Array<{ id?: string; text?: string | null }>) {
      if (!row?.id || !row.id.startsWith(REACTION_ROW_PREFIX)) continue;
      const msgId = row.id.slice(REACTION_ROW_PREFIX.length);
      if (!msgId) continue;
      const parsed = parseReactionSidecarText(row.text);
      if (Object.keys(parsed).length > 0) {
        out.set(msgId, parsed);
      }
    }
  } catch {
    // ignore transient fetch errors
  }
  return out;
}

export async function supabaseFetchGroupMessages(
  groupId: string,
  sinceIso?: string
): Promise<GroupMessage[]> {
  if (!supabase || !groupId) return [];
  try {
    const sidecarsPromise = supabaseFetchReactionSidecars(groupId);
    const selectCols =
      nativeReactionsColAvailable === false ? GROUP_MSG_NO_REACTIONS_COLUMNS : GROUP_MSG_COLUMNS;
    let q = supabase
      .from('group_messages')
      .select(selectCols)
      .eq('group_id', groupId)
      .order('created_at', { ascending: true })
      .limit(sinceIso ? 50 : 120);
    if (sinceIso) q = q.gt('created_at', sinceIso);
    let { data, error } = await q;
    if (error && isMissingReactionsColumnError(error)) {
      nativeReactionsColAvailable = false;
      let noReactQ = supabase
        .from('group_messages')
        .select(GROUP_MSG_NO_REACTIONS_COLUMNS)
        .eq('group_id', groupId)
        .order('created_at', { ascending: true })
        .limit(sinceIso ? 50 : 120);
      if (sinceIso) noReactQ = noReactQ.gt('created_at', sinceIso);
      const retry = await noReactQ;
      data = retry.data as typeof data;
      error = retry.error;
    } else if (!error && selectCols === GROUP_MSG_COLUMNS) {
      nativeReactionsColAvailable = true;
    }
    if (error && /media_url|file_name|file_mime|file_size_bytes/i.test(error.message || '')) {
      let legacyQ = supabase
        .from('group_messages')
        .select(GROUP_MSG_LEGACY_COLUMNS)
        .eq('group_id', groupId)
        .order('created_at', { ascending: true })
        .limit(sinceIso ? 50 : 120);
      if (sinceIso) legacyQ = legacyQ.gt('created_at', sinceIso);
      const retry = await legacyQ;
      data = retry.data as typeof data;
      error = retry.error;
    }
    const sidecars = await sidecarsPromise;
    if (error || !Array.isArray(data)) return [];
    return (data as unknown as SupabaseGroupMessageRow[]).map((row) => {
      const mapped = mapGroupMsgRow(row);
      if (!mapped.reactions) {
        const sidecar = sidecars.get(mapped.id);
        if (sidecar && Object.keys(sidecar).length > 0) {
          mapped.reactions = sidecar;
        }
      }
      return mapped;
    });
  } catch {
    return [];
  }
}

/**
 * Uploads a voice note (up to 20 minutes), camera photo, gallery image, or PDF/document
 * directly to the public Supabase Storage bucket `group-media` with 1-year browser caching.
 */
export async function supabaseUploadGroupMedia(params: {
  groupId: string;
  blob: Blob;
  fileName: string;
  contentType?: string;
}): Promise<{ ok: boolean; url?: string; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const safeName = (params.fileName || 'file')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80);
    const path = `${params.groupId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safeName}`;
    const { error } = await supabase.storage.from('group-media').upload(path, params.blob, {
      contentType: params.contentType || params.blob.type || 'application/octet-stream',
      cacheControl: '31536000',
      upsert: true,
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    const { data } = supabase.storage.from('group-media').getPublicUrl(path);
    if (!data?.publicUrl) {
      return { ok: false, error: 'Could not get public media URL.' };
    }
    return { ok: true, url: data.publicUrl };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Upload failed.',
    };
  }
}

// Keep active broadcast channels per group so texts, 20-min voice notes, images & files arrive in <1s
const activeGroupMsgChannels = new Map<string, ReturnType<SupabaseClient['channel']>>();

function broadcastGroupEvent(
  groupId: string,
  event: 'new_msg' | 'delete_msg' | 'react_msg',
  payload: Record<string, unknown>
): void {
  const ch = activeGroupMsgChannels.get(groupId);
  if (!ch) return;
  try {
    void ch.send({
      type: 'broadcast',
      event,
      payload,
    });
  } catch {
    // ignore transient broadcast send errors; DB + polling fallback handles delivery
  }
}

export async function supabaseSendGroupMessage(params: {
  id?: string;
  groupId: string;
  sender: UserProfile;
  senderIsHost: boolean;
  senderIsOfficial?: boolean;
  type: 'text' | 'voice' | 'image' | 'file';
  text: string;
  audioUrl?: string;
  audioDurationSec?: number;
  mediaUrl?: string;
  fileName?: string;
  fileMime?: string;
  fileSizeBytes?: number;
}): Promise<{ ok: boolean; message?: GroupMessage; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  const id =
    params.id ||
    `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();
  const row = {
    id,
    group_id: params.groupId,
    sender_uid: params.sender.uid,
    sender_name:
      params.sender.fullName?.trim() ||
      (params.senderIsOfficial ? 'TopicEdge Official' : 'Student'),
    sender_photo_url: safePublicPhotoUrl(params.sender.photoUrl),
    sender_is_host: Boolean(params.senderIsHost),
    sender_is_official: Boolean(params.senderIsOfficial),
    type: params.type,
    text: (params.text || '').trim().slice(0, 1200),
    audio_url: params.audioUrl || null,
    audio_duration_sec: params.audioDurationSec ?? null,
    media_url: params.mediaUrl || null,
    file_name: params.fileName || null,
    file_mime: params.fileMime || null,
    file_size_bytes: params.fileSizeBytes ?? null,
    created_at: nowIso,
  };
  const mapped = mapGroupMsgRow(row as SupabaseGroupMessageRow);
  try {
    let { error } = await supabase.from('group_messages').insert(row);
    // Graceful fallback if the extra media columns haven't been added yet in SQL Editor
    if (error && /media_url|file_name|file_mime|file_size_bytes/i.test(error.message || '')) {
      const legacyRow = {
        id: row.id,
        group_id: row.group_id,
        sender_uid: row.sender_uid,
        sender_name: row.sender_name,
        sender_photo_url: row.sender_photo_url,
        sender_is_host: row.sender_is_host,
        sender_is_official: row.sender_is_official,
        type: row.type === 'image' || row.type === 'file' ? 'text' : row.type,
        text:
          row.type === 'image' || row.type === 'file'
            ? row.text || row.file_name || 'Shared file'
            : row.text,
        audio_url: row.audio_url || row.media_url,
        audio_duration_sec: row.audio_duration_sec,
        created_at: row.created_at,
      };
      const retry = await supabase.from('group_messages').insert(legacyRow);
      error = retry.error;
    }
    if (error) return { ok: false, error: error.message };
    broadcastGroupEvent(params.groupId, 'new_msg', { message: mapped });
    return { ok: true, message: mapped };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not send message.',
    };
  }
}

export async function supabaseDeleteGroupMessage(
  messageId: string,
  groupId?: string
): Promise<{ ok: boolean }> {
  if (!supabase || !messageId) return { ok: false };
  try {
    const { error } = await supabase
      .from('group_messages')
      .delete()
      .in('id', [messageId, reactionRowId(messageId)]);
    if (!error && groupId) {
      broadcastGroupEvent(groupId, 'delete_msg', { messageId });
    }
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

export function toggleReactionMap(
  current: Record<string, GroupMessageReaction[]> | undefined,
  emoji: string,
  user: { uid: string; name?: string; photoUrl?: string }
): Record<string, GroupMessageReaction[]> {
  const next = normalizeMessageReactions(current);
  const cleanEmoji = emoji.trim();
  const cleanUid = (user.uid || '').trim();
  if (!cleanEmoji || !cleanUid) return next;
  const cleanName = (user.name || '').trim().slice(0, 80);
  const safePhoto = safePublicPhotoUrl(user.photoUrl) || undefined;
  const existing = next[cleanEmoji] || [];
  if (existing.some((entry) => entry.uid === cleanUid)) {
    const filtered = existing.filter((entry) => entry.uid !== cleanUid);
    if (filtered.length > 0) next[cleanEmoji] = filtered;
    else delete next[cleanEmoji];
  } else {
    const entry: GroupMessageReaction = {
      uid: cleanUid,
      name: cleanName,
      reactedAt: Date.now(),
      ...(safePhoto ? { photoUrl: safePhoto } : {}),
    };
    next[cleanEmoji] = [...existing, entry];
  }
  return next;
}

/**
 * Permanently toggles an emoji reaction (including the reactor's display name) on a student
 * voice note or message in Supabase Cloud and broadcasts it in real time to all connected clients.
 *
 * Uses `public.group_messages.reactions` automatically when that column exists.
 * If the column has NOT been added yet in Supabase SQL Editor, it seamlessly persists the exact
 * same reaction JSON permanently inside a hidden Supabase Cloud row in `public.group_messages`
 * (`group_id = '__rxn__<groupId>'`, `id = 'rxn::<messageId>'`) so reactions NEVER disappear on
 * server restart and NEVER require running SQL manually.
 */
export async function supabaseToggleGroupMessageReaction(params: {
  groupId: string;
  messageId: string;
  emoji: string;
  userId: string;
  userName?: string;
  userPhotoUrl?: string;
  currentReactions?: Record<string, GroupMessageReaction[]>;
}): Promise<{
  ok: boolean;
  reactions?: Record<string, GroupMessageReaction[]>;
  missingColumn?: boolean;
  notFound?: boolean;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  const { groupId, messageId, emoji, userId, userName, userPhotoUrl } = params;
  if (!groupId || !messageId || !emoji.trim() || !userId.trim()) {
    return { ok: false, error: 'Missing reaction details.' };
  }

  const reactor = { uid: userId, name: userName, photoUrl: userPhotoUrl };

  try {
    // Path 1: Native `public.group_messages.reactions` jsonb column (when present)
    if (nativeReactionsColAvailable !== false) {
      const { data: existingRow, error: readErr } = await supabase
        .from('group_messages')
        .select('id, reactions')
        .eq('id', messageId)
        .maybeSingle();

      if (!readErr) {
        nativeReactionsColAvailable = true;
        if (!existingRow) {
          return {
            ok: false,
            notFound: true,
            error: 'This message was not found in Supabase Cloud.',
          };
        }
        const baseReactions = normalizeMessageReactions(
          (existingRow as { reactions?: unknown }).reactions ?? params.currentReactions
        );
        const nextReactions = toggleReactionMap(baseReactions, emoji, reactor);
        const { error: updateErr } = await supabase
          .from('group_messages')
          .update({ reactions: nextReactions })
          .eq('id', messageId);

        if (!updateErr) {
          broadcastGroupEvent(groupId, 'react_msg', {
            messageId,
            reactions: nextReactions,
          });
          return { ok: true, reactions: nextReactions };
        }
        if (!isMissingReactionsColumnError(updateErr)) {
          return { ok: false, error: updateErr.message || 'Could not save reaction to Supabase Cloud.' };
        }
        nativeReactionsColAvailable = false;
      } else if (isMissingReactionsColumnError(readErr)) {
        nativeReactionsColAvailable = false;
      } else {
        return { ok: false, error: readErr.message || 'Could not load current reactions.' };
      }
    }

    // Path 2: Zero-SQL permanent Supabase Cloud sidecar row inside `public.group_messages`
    const rxnId = reactionRowId(messageId);
    const rxnGroupId = reactionGroupId(groupId);
    const { data: sidecarRow, error: sidecarReadErr } = await supabase
      .from('group_messages')
      .select('id, text')
      .eq('id', rxnId)
      .maybeSingle();

    if (sidecarReadErr) {
      return { ok: false, error: sidecarReadErr.message || 'Could not load reactions from Supabase Cloud.' };
    }

    const baseSidecar = sidecarRow
      ? parseReactionSidecarText((sidecarRow as { text?: string | null }).text)
      : normalizeMessageReactions(params.currentReactions);
    const nextReactions = toggleReactionMap(baseSidecar, emoji, reactor);

    if (Object.keys(nextReactions).length === 0) {
      if (sidecarRow) {
        const { error: delErr } = await supabase
          .from('group_messages')
          .delete()
          .eq('id', rxnId);
        if (delErr) {
          return { ok: false, error: delErr.message || 'Could not remove reaction.' };
        }
      }
    } else {
      const { error: upsertErr } = await supabase
        .from('group_messages')
        .upsert(
          {
            id: rxnId,
            group_id: rxnGroupId,
            sender_uid: '__rxn__',
            sender_name: '__rxn__',
            sender_is_host: false,
            sender_is_official: false,
            type: 'text',
            text: JSON.stringify(nextReactions),
          },
          { onConflict: 'id' }
        );
      if (upsertErr) {
        return {
          ok: false,
          error: upsertErr.message || 'Could not save reaction to Supabase Cloud.',
        };
      }
    }

    broadcastGroupEvent(groupId, 'react_msg', {
      messageId,
      reactions: nextReactions,
    });
    return { ok: true, reactions: nextReactions };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not save reaction.',
    };
  }
}

export function subscribeSupabaseGroupMessages(
  groupId: string,
  onUpdate: (messages: GroupMessage[]) => void
): () => void {
  if (!supabase || !groupId) return () => {};
  const client = supabase;
  let cancelled = false;
  let isSubscribed = false;
  let latestCreatedAtMs = 0;
  let inFlight = false;
  const msgMap = new Map<string, GroupMessage>();
  const deletedIds = new Set<string>();

  const emitSorted = () => {
    if (cancelled) return;
    const sorted = Array.from(msgMap.values()).sort((a, b) => a.createdAt - b.createdAt);
    onUpdate(sorted);
  };

  const pull = (incremental = true) => {
    if (cancelled || inFlight || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    inFlight = true;
    const sinceIso =
      incremental && latestCreatedAtMs > 0
        ? new Date(latestCreatedAtMs - 1000).toISOString()
        : undefined;
    void supabaseFetchGroupMessages(groupId, sinceIso)
      .then((rows) => {
        if (cancelled) return;
        let changed = false;
        if (!sinceIso) {
          msgMap.clear();
          changed = true;
        }
        for (const r of rows) {
          if (deletedIds.has(r.id)) continue;
          const prev = msgMap.get(r.id);
          if (!prev || !areReactionsEqual(prev.reactions, r.reactions)) {
            changed = true;
          }
          msgMap.set(r.id, r);
          if (r.createdAt > latestCreatedAtMs) latestCreatedAtMs = r.createdAt;
        }
        if (changed) emitSorted();
      })
      .finally(() => {
        inFlight = false;
      });
  };

  const debouncedPull = createDebouncedCallback(() => pull(true), 400);
  pull(false);

  const channel = client
    .channel(`topicedge-grp-msg-${groupId}`, {
      config: { broadcast: { self: false, ack: false } },
    })
    .on('broadcast', { event: 'new_msg' }, (ev) => {
      const incoming = (ev?.payload as { message?: GroupMessage } | undefined)?.message;
      if (!incoming || !incoming.id || deletedIds.has(incoming.id)) return;
      msgMap.set(incoming.id, incoming);
      if (incoming.createdAt > latestCreatedAtMs) latestCreatedAtMs = incoming.createdAt;
      emitSorted();
    })
    .on('broadcast', { event: 'react_msg' }, (ev) => {
      const payload = ev?.payload as
        | { messageId?: string; reactions?: unknown }
        | undefined;
      if (!payload?.messageId || deletedIds.has(payload.messageId)) return;
      const existing = msgMap.get(payload.messageId);
      if (!existing) {
        debouncedPull.schedule();
        return;
      }
      const nextReactions = normalizeMessageReactions(payload.reactions);
      msgMap.set(payload.messageId, {
        ...existing,
        reactions: Object.keys(nextReactions).length > 0 ? nextReactions : undefined,
      });
      emitSorted();
    })
    .on('broadcast', { event: 'delete_msg' }, (ev) => {
      const delId = (ev?.payload as { messageId?: string } | undefined)?.messageId;
      if (!delId) return;
      deletedIds.add(delId);
      msgMap.delete(delId);
      emitSorted();
    })
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'group_messages',
        filter: `group_id=eq.${groupId}`,
      },
      () => debouncedPull.schedule()
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'group_messages',
        filter: `group_id=eq.${groupId}`,
      },
      (payload) => {
        const updated = payload?.new as SupabaseGroupMessageRow | undefined;
        if (!updated?.id || deletedIds.has(updated.id)) return;
        const existing = msgMap.get(updated.id);
        if (!existing) {
          debouncedPull.schedule();
          return;
        }
        const nextReactions = normalizeMessageReactions(updated.reactions);
        if (areReactionsEqual(existing.reactions, nextReactions)) return;
        msgMap.set(updated.id, {
          ...existing,
          reactions: Object.keys(nextReactions).length > 0 ? nextReactions : undefined,
        });
        emitSorted();
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'group_messages',
        filter: `group_id=eq.${reactionGroupId(groupId)}`,
      },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = String((payload?.old as { id?: string } | undefined)?.id || '');
          if (!oldId.startsWith(REACTION_ROW_PREFIX)) return;
          const targetMsgId = oldId.slice(REACTION_ROW_PREFIX.length);
          const existing = msgMap.get(targetMsgId);
          if (!existing || !existing.reactions) return;
          msgMap.set(targetMsgId, { ...existing, reactions: undefined });
          emitSorted();
          return;
        }
        const row = payload?.new as { id?: string; text?: string | null } | undefined;
        if (!row?.id || !row.id.startsWith(REACTION_ROW_PREFIX)) return;
        const targetMsgId = row.id.slice(REACTION_ROW_PREFIX.length);
        const existing = msgMap.get(targetMsgId);
        if (!existing) {
          debouncedPull.schedule();
          return;
        }
        const nextReactions = parseReactionSidecarText(row.text);
        if (areReactionsEqual(existing.reactions, nextReactions)) return;
        msgMap.set(targetMsgId, {
          ...existing,
          reactions: Object.keys(nextReactions).length > 0 ? nextReactions : undefined,
        });
        emitSorted();
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'group_messages',
        filter: `group_id=eq.${groupId}`,
      },
      (payload) => {
        const delId = String((payload?.old as { id?: string } | undefined)?.id || '');
        if (delId) {
          deletedIds.add(delId);
          msgMap.delete(delId);
          emitSorted();
        }
      }
    )
    .subscribe((status) => {
      isSubscribed = status === 'SUBSCRIBED';
    });

  activeGroupMsgChannels.set(groupId, channel);

  // Realtime Broadcast + postgres_changes deliver instantly (<1s).
  // Use delta fallback polling ONLY when Realtime WebSocket is down (15s) or gentle safety net (60s).
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible' && !isSubscribed) {
      pull(true);
    }
  }, 15_000);
  const onVis = () => {
    if (document.visibilityState === 'visible') pull(false);
  };
  document.addEventListener('visibilitychange', onVis);

  return () => {
    cancelled = true;
    debouncedPull.cancel();
    window.clearInterval(pollId);
    document.removeEventListener('visibilitychange', onVis);
    if (activeGroupMsgChannels.get(groupId) === channel) {
      activeGroupMsgChannels.delete(groupId);
    }
    void client.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------
// Group Members Management Sync (Admin Add / Approve / Remove / Restore)
// ---------------------------------------------------------------------------

interface SupabaseGroupMemberRow {
  id: string;
  group_id: string;
  uid: string;
  name: string;
  email: string;
  photo_url: string | null;
  role: 'host' | 'member';
  status: 'pending' | 'approved' | 'removed';
  joined_at: string;
}

function mapGroupMemberRow(row: SupabaseGroupMemberRow): GroupMember {
  return {
    uid: row.uid,
    name: row.name || 'Student',
    photoUrl: row.photo_url || undefined,
    role: row.role === 'host' ? 'host' : 'member',
    status:
      row.status === 'removed'
        ? 'removed'
        : row.status === 'pending'
        ? 'pending'
        : 'approved',
    joinedAt: row.joined_at ? Date.parse(row.joined_at) || Date.now() : Date.now(),
    addedByName: row.email || undefined,
  };
}

export async function supabaseFetchGroupMembers(groupId: string): Promise<GroupMember[]> {
  if (!supabase || !groupId) return [];
  return dedupeInFlight(`supabase:grp_mem:${groupId}`, async () => {
    try {
      const { data, error } = await supabase!
        .from('group_members')
        .select(GROUP_MEMBER_COLUMNS)
        .eq('group_id', groupId)
        .order('joined_at', { ascending: true })
        .limit(500);
      if (error || !Array.isArray(data)) return [];
      return (data as SupabaseGroupMemberRow[]).map(mapGroupMemberRow);
    } catch {
      return [];
    }
  });
}

export async function supabaseAddGroupMember(params: {
  groupId: string;
  uid: string;
  name: string;
  email?: string;
  photoUrl?: string;
  role?: 'host' | 'member';
  status?: 'pending' | 'approved' | 'removed';
}): Promise<{ ok: boolean; member?: GroupMember; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  const cleanName = (params.name || '').trim();
  const cleanUid = (params.uid || '').trim();
  if (!params.groupId || !cleanUid || !cleanName) {
    return { ok: false, error: 'Enter a valid member name and identifier.' };
  }
  const nowIso = new Date().toISOString();
  const row = {
    id: `${params.groupId}__${cleanUid}`,
    group_id: params.groupId,
    uid: cleanUid,
    name: cleanName.slice(0, 120),
    email: (params.email || '').trim().toLowerCase().slice(0, 160),
    photo_url: safePublicPhotoUrl(params.photoUrl),
    role: params.role === 'host' ? 'host' : 'member',
    status: params.status || 'approved',
    joined_at: nowIso,
  };
  try {
    const { error } = await supabase
      .from('group_members')
      .upsert(row, { onConflict: 'group_id,uid' });
    if (error) return { ok: false, error: error.message };
    return { ok: true, member: mapGroupMemberRow(row as SupabaseGroupMemberRow) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not add member.',
    };
  }
}

/**
 * Automatically enrolls a user into all 3 official TopicEdge channels:
 * - TopicEdge UTME (official-topicedge-utme) — announcements
 * - TopicEdge Competition (official-topicedge-competition) — weekly Saturday contest
 * - TopicEdge Interaction (official-topicedge-interaction) — open talk for everyone
 * Uses ignoreDuplicates so any Admin-removed member stays removed.
 */
export async function supabaseAutoJoinOfficialGroups(
  user: UserProfile,
  isAdmin = false
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || !user?.uid) return { ok: false };
  const nowIso = new Date().toISOString();
  const displayName = isAdmin
    ? OFFICIAL_BRAND_NAME
    : (user.fullName || 'Student').trim().slice(0, 120) || 'Student';
  const rows = OFFICIAL_GROUP_IDS.map((groupId) => ({
    id: `${groupId}__${user.uid}`,
    group_id: groupId,
    uid: user.uid,
    name: displayName,
    email: (user.email || '').trim().toLowerCase().slice(0, 160),
    photo_url: safePublicPhotoUrl(user.photoUrl),
    role: isAdmin ? 'host' : 'member',
    status: 'approved',
    joined_at: nowIso,
  }));
  try {
    const { error } = await supabase
      .from('group_members')
      .upsert(rows, { onConflict: 'group_id,uid', ignoreDuplicates: true });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Auto-join official groups failed.',
    };
  }
}

export async function supabaseUpdateGroupMemberStatus(
  groupId: string,
  uid: string,
  status: 'pending' | 'approved' | 'removed'
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase
      .from('group_members')
      .update({ status })
      .eq('group_id', groupId)
      .eq('uid', uid);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not update member status.',
    };
  }
}

export async function supabaseRemoveGroupMember(
  groupId: string,
  uid: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase
      .from('group_members')
      .delete()
      .eq('group_id', groupId)
      .eq('uid', uid);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not remove member.',
    };
  }
}

export interface PendingJoinRequest {
  id: string;
  groupId: string;
  uid: string;
  name: string;
  email: string;
  photoUrl?: string;
  joinedAt: number;
}

export async function supabaseFetchAllPendingGroupMembers(): Promise<PendingJoinRequest[]> {
  if (!supabase) return [];
  return dedupeInFlight('supabase:pending_joins', async () => {
    try {
      const { data, error } = await supabase!
        .from('group_members')
        .select(GROUP_MEMBER_COLUMNS)
        .eq('status', 'pending')
        .order('joined_at', { ascending: false })
        .limit(150);
      if (error || !Array.isArray(data)) return [];
      return (data as SupabaseGroupMemberRow[]).map((r) => ({
        id: r.id,
        groupId: r.group_id,
        uid: r.uid,
        name: r.name || 'Student',
        email: r.email || '',
        photoUrl: r.photo_url || undefined,
        joinedAt: r.joined_at ? Date.parse(r.joined_at) || Date.now() : Date.now(),
      }));
    } catch {
      return [];
    }
  });
}

export function subscribeSupabaseAllPendingGroupMembers(
  onUpdate: (pending: PendingJoinRequest[]) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let cancelled = false;
  let isSubscribed = false;
  const pull = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchAllPendingGroupMembers().then((rows) => {
      if (!cancelled) onUpdate(rows);
    });
  };
  const debouncedPull = createDebouncedCallback(pull, 600);
  pull();
  const channel = client
    .channel('topicedge-all-pending-joins')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'group_members' },
      () => debouncedPull.schedule()
    )
    .subscribe((status) => {
      isSubscribed = status === 'SUBSCRIBED';
    });
  // Fallback poll only when Realtime is disconnected
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible' && !isSubscribed) pull();
  }, 30_000);
  return () => {
    cancelled = true;
    debouncedPull.cancel();
    window.clearInterval(pollId);
    void client.removeChannel(channel);
  };
}

export function subscribeSupabaseGroupMembers(
  groupId: string,
  onUpdate: (members: GroupMember[]) => void
): () => void {
  if (!supabase || !groupId) return () => {};
  const client = supabase;
  let cancelled = false;
  let isSubscribed = false;
  const pull = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchGroupMembers(groupId).then((rows) => {
      if (!cancelled) onUpdate(rows);
    });
  };
  const debouncedPull = createDebouncedCallback(pull, 600);
  pull();
  const channel = client
    .channel(`topicedge-grp-mem-${groupId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'group_members',
        filter: `group_id=eq.${groupId}`,
      },
      () => debouncedPull.schedule()
    )
    .subscribe((status) => {
      isSubscribed = status === 'SUBSCRIBED';
    });
  // Fallback poll only when Realtime is disconnected
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible' && !isSubscribed) pull();
  }, 30_000);
  return () => {
    cancelled = true;
    debouncedPull.cancel();
    window.clearInterval(pollId);
    void client.removeChannel(channel);
  };
}

export interface SupabaseDirectoryUser {
  id: string;
  fullName: string;
  email: string;
  photoUrl?: string;
  role: 'student' | 'admin';
}

/**
 * Returns non-sensitive student directory fields for Admin member selection.
 * Never selects password_hash.
 */
export async function supabaseFetchUsersDirectory(force = false): Promise<SupabaseDirectoryUser[]> {
  if (!supabase) return [];
  if (!force) {
    const cached = usersDirectoryCache.get('dir');
    if (cached) return cached;
  }
  return dedupeInFlight('supabase:users_dir', async () => {
    try {
      const { data, error } = await supabase!
        .from('users')
        .select('id, full_name, email, photo_url, role')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error || !Array.isArray(data)) return [];
      const mapped = (
        data as Array<{
          id: string;
          full_name: string;
          email: string;
          photo_url?: string | null;
          role?: string | null;
        }>
      ).map((r) => ({
        id: r.id,
        fullName: r.full_name || 'Student',
        email: r.email || '',
        photoUrl: r.photo_url || undefined,
        role: (r.role === 'admin' ? 'admin' : 'student') as 'admin' | 'student',
      }));
      usersDirectoryCache.set('dir', mapped);
      return mapped;
    } catch {
      return [];
    }
  });
}

/**
 * Fetches registered users from Supabase (never selects password_hash) for Admin KPI counts
 * (Total Registered, Total Paid, Left to Pay).
 */
export async function supabaseFetchAllUsersForAdmin(force = false): Promise<UserProfile[]> {
  if (!supabase) return [];
  if (!force) {
    const cached = adminUsersCache.get('all');
    if (cached) return cached;
  }
  return dedupeInFlight('supabase:admin_users', async () => {
    try {
      const { data, error } = await supabase!
        .from('users')
        .select(ADMIN_USERS_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(1000);
      if (error || !Array.isArray(data)) return [];
      const mapped = (
        data as Array<{
          id: string;
          student_code?: string | null;
          full_name?: string | null;
          email?: string | null;
          whatsapp?: string | null;
          photo_url?: string | null;
          role?: string | null;
          referred_by_code?: string | null;
          created_at?: string | null;
        }>
      ).map((r) => ({
        uid: r.id,
        studentCode: r.student_code || 'TE-USER',
        fullName: r.full_name || 'Student',
        email: r.email || '',
        whatsapp: r.whatsapp || '',
        photoUrl: r.photo_url || undefined,
        role: (r.role === 'admin' ? 'admin' : 'student') as 'admin' | 'student',
        referredByCode: r.referred_by_code || undefined,
        createdAt: r.created_at ? Date.parse(r.created_at) || Date.now() : Date.now(),
      }));
      adminUsersCache.set('all', mapped);
      return mapped;
    } catch {
      return [];
    }
  });
}

/**
 * Deletes a student's own account and related rows from Supabase.
 * Strictly blocks deleting the platform administrator account.
 */
export async function supabaseDeleteAccount(
  uid: string,
  email: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  const cleanEmail = (email || '').trim().toLowerCase();
  if (cleanEmail === 'solomonmarvelous01@gmail.com') {
    return { ok: false, error: 'The administrator account cannot be deleted.' };
  }
  try {
    const { error: rpcErr } = await supabase.rpc('delete_my_account', {
      p_uid: uid,
      p_email: cleanEmail,
    });
    if (!rpcErr) return { ok: true };

    // Fallback when RPC hasn't been created in SQL Editor yet
    await supabase.from('group_members').delete().eq('uid', uid);
    await supabase.from('entitlements').delete().eq('student_id', uid);
    await supabase.from('payments').delete().eq('student_id', uid);
    await supabase.from('competition_scores').delete().eq('user_id', uid);
    const { error: delErr } = await supabase
      .from('users')
      .delete()
      .eq('id', uid)
      .neq('email', 'solomonmarvelous01@gmail.com');
    if (delErr) return { ok: false, error: delErr.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not delete account right now.',
    };
  }
}

// ---------------------------------------------------------------------------
// Payments & Entitlements Cloud Sync (Instant 4-subject unlock on approval)
// ---------------------------------------------------------------------------

interface SupabasePaymentRow {
  id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  student_email: string;
  student_whatsapp: string;
  subject_id: SubjectId;
  subject_ids: SubjectId[] | null;
  amount: number;
  sender_account_name: string;
  transaction_ref: string;
  narration: string;
  proof_url?: string | null;
  proof_file_name: string | null;
  status: PaymentRecord['status'];
  rejection_reason: string | null;
  created_at: string;
  expires_at: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
}

function mapPaymentRow(r: SupabasePaymentRow): PaymentRecord {
  return {
    id: r.id,
    studentId: r.student_id,
    studentCode: r.student_code || '',
    studentName: r.student_name || '',
    studentEmail: r.student_email || '',
    studentWhatsapp: r.student_whatsapp || '',
    subjectId: r.subject_id,
    subjectIds: Array.isArray(r.subject_ids) && r.subject_ids.length > 0 ? r.subject_ids : [r.subject_id],
    amount: r.amount || 0,
    senderAccountName: r.sender_account_name || '',
    transactionRef: r.transaction_ref || '',
    narration: r.narration || '',
    proofUrl: r.proof_url || undefined,
    proofFileName: r.proof_file_name || undefined,
    status: r.status || 'awaiting_payment',
    rejectionReason: r.rejection_reason || undefined,
    createdAt: r.created_at ? Date.parse(r.created_at) || Date.now() : Date.now(),
    expiresAt: r.expires_at ? Date.parse(r.expires_at) || Date.now() : Date.now(),
    submittedAt: r.submitted_at ? Date.parse(r.submitted_at) || undefined : undefined,
    reviewedAt: r.reviewed_at ? Date.parse(r.reviewed_at) || undefined : undefined,
    reviewedBy: r.reviewed_by || undefined,
  };
}

export async function supabaseUpsertPayment(
  p: PaymentRecord
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase.from('payments').upsert(
      {
        id: p.id,
        student_id: p.studentId,
        student_code: p.studentCode || '',
        student_name: p.studentName || '',
        student_email: p.studentEmail || '',
        student_whatsapp: p.studentWhatsapp || '',
        subject_id: p.subjectId,
        subject_ids: p.subjectIds && p.subjectIds.length > 0 ? p.subjectIds : [p.subjectId],
        amount: p.amount || 0,
        sender_account_name: p.senderAccountName || '',
        transaction_ref: p.transactionRef || '',
        narration: p.narration || '',
        proof_url: p.proofUrl || null,
        proof_file_name: p.proofFileName || null,
        status: p.status,
        rejection_reason: p.rejectionReason || null,
        created_at: new Date(p.createdAt || Date.now()).toISOString(),
        expires_at: new Date(p.expiresAt || Date.now() + 3600_000).toISOString(),
        submitted_at: p.submittedAt ? new Date(p.submittedAt).toISOString() : null,
        reviewed_at: p.reviewedAt ? new Date(p.reviewedAt).toISOString() : null,
        reviewed_by: p.reviewedBy || null,
      },
      { onConflict: 'id' }
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Payment sync failed.' };
  }
}

export async function supabaseUpdatePaymentStatus(params: {
  payment: PaymentRecord;
  status: 'approved' | 'rejected';
  rejectionReason?: string;
  reviewedAt: number;
  reviewedBy?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const patch = {
      status: params.status,
      rejection_reason: params.status === 'rejected' ? params.rejectionReason || null : null,
      reviewed_at: new Date(params.reviewedAt).toISOString(),
      reviewed_by: params.reviewedBy || 'admin',
    };
    const { data, error } = await supabase
      .from('payments')
      .update(patch)
      .eq('id', params.payment.id)
      .select('id');
    if (error) return { ok: false, error: error.message };
    if (Array.isArray(data) && data.length > 0) return { ok: true };
    // Row not yet in Supabase — upsert the complete record with the new status
    return supabaseUpsertPayment({
      ...params.payment,
      status: params.status,
      rejectionReason: params.status === 'rejected' ? params.rejectionReason : undefined,
      reviewedAt: params.reviewedAt,
      reviewedBy: params.reviewedBy || 'admin',
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Payment status update failed.' };
  }
}

export async function supabaseDeletePayment(
  paymentId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase.from('payments').delete().eq('id', paymentId);
    if (error) return { ok: false, error: error.message };
    // Best-effort cleanup of linked payment_records ledger row if present
    void supabase.from('payment_records').delete().eq('id', paymentId).then(() => {});
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not delete payment.' };
  }
}

export async function supabaseDeleteAllPayments(
  includeEntitlements: boolean
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase.from('payments').delete().neq('id', '');
    if (error) return { ok: false, error: error.message };
    void supabase.from('payment_records').delete().neq('id', '').then(() => {});
    if (includeEntitlements) {
      const entRes = await supabase.from('entitlements').delete().neq('id', '');
      if (entRes.error) return { ok: false, error: entRes.error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not reset payments.' };
  }
}

export async function supabaseFetchPayments(
  studentId?: string,
  studentEmail?: string
): Promise<PaymentRecord[]> {
  if (!supabase) return [];
  const cleanEmail = (studentEmail || '').trim().toLowerCase().replace(/[,()]/g, '');
  const dedupeKey = `supabase:payments:${studentId || 'admin'}:${cleanEmail}`;
  return dedupeInFlight(dedupeKey, async () => {
    try {
      let q = supabase!
        .from('payments')
        .select(PAYMENT_LIST_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(studentId || cleanEmail ? 50 : 200);
      if (studentId && cleanEmail) {
        q = q.or(`student_id.eq.${studentId},student_email.ilike.${cleanEmail}`);
      } else if (studentId) {
        q = q.eq('student_id', studentId);
      } else if (cleanEmail) {
        q = q.ilike('student_email', cleanEmail);
      }
      const { data, error } = await q;
      if (error || !Array.isArray(data)) return [];
      return (data as SupabasePaymentRow[]).map(mapPaymentRow);
    } catch {
      return [];
    }
  });
}

/**
 * Lazily retrieves a single payment's receipt screenshot (`proof_url`) only when
 * an admin clicks to view or download that specific receipt.
 */
export async function supabaseFetchPaymentProofUrl(paymentId: string): Promise<string | null> {
  if (!supabase || !paymentId) return null;
  const cached = paymentProofCache.get(paymentId);
  if (cached !== undefined) return cached;
  return dedupeInFlight(`supabase:payment_proof:${paymentId}`, async () => {
    try {
      const { data, error } = await supabase!
        .from('payments')
        .select('proof_url')
        .eq('id', paymentId)
        .maybeSingle();
      if (error || !data) return null;
      const url = (data as { proof_url?: string | null }).proof_url || null;
      paymentProofCache.set(paymentId, url);
      return url;
    } catch {
      return null;
    }
  });
}

export function subscribeSupabasePayments(
  onUpdate: (payments: PaymentRecord[]) => void,
  studentId?: string,
  studentEmail?: string
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let cancelled = false;
  let isSubscribed = false;
  const pull = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchPayments(studentId, studentEmail).then((rows) => {
      if (!cancelled) onUpdate(rows);
    });
  };
  const debouncedPull = createDebouncedCallback(pull, 500);
  pull();
  const channel = client
    .channel(`topicedge-payments-${studentId || 'admin'}`)
    .on(
      'postgres_changes',
      studentId
        ? { event: '*', schema: 'public', table: 'payments', filter: `student_id=eq.${studentId}` }
        : { event: '*', schema: 'public', table: 'payments' },
      () => debouncedPull.schedule()
    )
    .subscribe((status) => {
      isSubscribed = status === 'SUBSCRIBED';
    });
  // Fallback poll only when Realtime is disconnected
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible' && !isSubscribed) pull();
  }, 30_000);
  return () => {
    cancelled = true;
    debouncedPull.cancel();
    window.clearInterval(pollId);
    void client.removeChannel(channel);
  };
}

interface SupabaseEntitlementRow {
  id: string;
  student_id: string;
  subject_id: SubjectId;
  payment_id: string;
  approved_by: string;
  approved_at: string;
  expires_at: string;
  active: boolean;
}

function mapEntitlementRow(r: SupabaseEntitlementRow): Entitlement {
  return {
    id: r.id,
    studentId: r.student_id,
    subjectId: r.subject_id,
    paymentId: r.payment_id || '',
    approvedBy: r.approved_by || 'admin',
    approvedAt: r.approved_at ? Date.parse(r.approved_at) || Date.now() : Date.now(),
    expiresAt: r.expires_at ? Date.parse(r.expires_at) || Date.now() : Date.now(),
    active: Boolean(r.active),
  };
}

export async function supabaseUpsertEntitlementsBatch(
  ents: Entitlement[]
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || ents.length === 0) return { ok: false };
  try {
    const rows = ents.map((e) => ({
      id: e.id,
      student_id: e.studentId,
      subject_id: e.subjectId,
      payment_id: e.paymentId || '',
      approved_by: e.approvedBy || 'admin',
      approved_at: new Date(e.approvedAt || Date.now()).toISOString(),
      expires_at: new Date(e.expiresAt || Date.now() + 90 * 86400_000).toISOString(),
      active: Boolean(e.active),
    }));
    const { error } = await supabase.from('entitlements').upsert(rows, { onConflict: 'id' });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Entitlement sync failed.' };
  }
}

export async function supabaseFetchEntitlements(studentId?: string): Promise<Entitlement[]> {
  if (!supabase) return [];
  return dedupeInFlight(`supabase:ents:${studentId || 'admin'}`, async () => {
    try {
      let q = supabase!
        .from('entitlements')
        .select(ENTITLEMENT_COLUMNS)
        .limit(studentId ? 50 : 500);
      if (studentId) q = q.eq('student_id', studentId);
      const { data, error } = await q;
      if (error || !Array.isArray(data)) return [];
      return (data as SupabaseEntitlementRow[]).map(mapEntitlementRow);
    } catch {
      return [];
    }
  });
}

export function subscribeSupabaseEntitlements(
  onUpdate: (entitlements: Entitlement[]) => void,
  studentId?: string
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let cancelled = false;
  let isSubscribed = false;
  const pull = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchEntitlements(studentId).then((rows) => {
      if (!cancelled) onUpdate(rows);
    });
  };
  const debouncedPull = createDebouncedCallback(pull, 500);
  pull();
  const channel = client
    .channel(`topicedge-ents-${studentId || 'admin'}`)
    .on(
      'postgres_changes',
      studentId
        ? { event: '*', schema: 'public', table: 'entitlements', filter: `student_id=eq.${studentId}` }
        : { event: '*', schema: 'public', table: 'entitlements' },
      () => debouncedPull.schedule()
    )
    .subscribe((status) => {
      isSubscribed = status === 'SUBSCRIBED';
    });
  // Fallback poll only when Realtime is disconnected
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible' && !isSubscribed) pull();
  }, 30_000);
  return () => {
    cancelled = true;
    debouncedPull.cancel();
    window.clearInterval(pollId);
    void client.removeChannel(channel);
  };
}

// =========================================================================
// Real-Time Admin Monitoring, Storage Uploads, AI History & Competition Stats
// =========================================================================

export function subscribeSupabaseUsersRealtime(
  onUpdate: (users: UserProfile[]) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let cancelled = false;
  let isSubscribed = false;
  const pull = (force = false) => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchAllUsersForAdmin(force).then((list) => {
      if (!cancelled) onUpdate(list);
    });
  };
  const debouncedPull = createDebouncedCallback(() => pull(true), 1_000);
  pull(false);
  const channel = client
    .channel('topicedge-admin-users-realtime')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'users' },
      () => debouncedPull.schedule()
    )
    .subscribe((status) => {
      isSubscribed = status === 'SUBSCRIBED';
    });
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible' && !isSubscribed) pull(true);
  }, 60_000);
  return () => {
    cancelled = true;
    debouncedPull.cancel();
    window.clearInterval(pollId);
    void client.removeChannel(channel);
  };
}

export async function supabaseUploadStorageFile(params: {
  bucket: 'question-uploads' | 'question-images' | 'payment-proofs' | 'group-media';
  file: Blob;
  fileName: string;
  folder?: string;
  contentType?: string;
}): Promise<{ ok: boolean; url?: string; path?: string; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const safeName = params.fileName
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80);
    const folderClean = (params.folder || 'general').replace(/[^a-zA-Z0-9/_-]/g, '_');
    const storagePath = `${folderClean}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safeName}`;
    const { error } = await supabase.storage
      .from(params.bucket)
      .upload(storagePath, params.file, {
        contentType: params.contentType || 'application/octet-stream',
        cacheControl: '31536000',
        upsert: false,
      });
    if (error) {
      return { ok: false, error: error.message };
    }
    const { data } = supabase.storage.from(params.bucket).getPublicUrl(storagePath);
    return { ok: true, url: data.publicUrl, path: storagePath };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'File upload failed.',
    };
  }
}

export interface SupabaseActivityLog {
  id: string;
  actorName: string;
  actorEmail: string;
  action: string;
  targetId: string;
  note: string;
  severity: 'info' | 'warning' | 'error';
  createdAt: number;
}

let activityLogsTableUnavailable = false;
const activityLogsWriteBackoff = createBackoffState();

export async function supabaseLogActivity(params: {
  actorName?: string;
  actorEmail?: string;
  action: string;
  targetId?: string;
  note: string;
  severity?: 'info' | 'warning' | 'error';
}): Promise<void> {
  if (!supabase || activityLogsTableUnavailable || !canAttemptAfterBackoff(activityLogsWriteBackoff)) {
    return;
  }
  try {
    const { error } = await supabase.from('activity_logs').insert({
      actor_name: (params.actorName || '').slice(0, 120),
      actor_email: (params.actorEmail || '').slice(0, 180),
      action: params.action.slice(0, 80),
      target_id: (params.targetId || '').slice(0, 120),
      note: params.note.slice(0, 600),
      severity: params.severity || 'info',
    });
    if (error) {
      const msg = error.message || '';
      const code = (error as { code?: string }).code || '';
      if (code === '42P01' || code === 'PGRST205' || /does not exist|schema cache/i.test(msg)) {
        activityLogsTableUnavailable = true;
      } else {
        recordBackoffFailure(activityLogsWriteBackoff, 30_000, 300_000);
      }
      return;
    }
    recordBackoffSuccess(activityLogsWriteBackoff);
  } catch {
    recordBackoffFailure(activityLogsWriteBackoff, 30_000, 300_000);
  }
}

export async function supabaseFetchActivityLogs(
  limit = 100,
  force = false
): Promise<SupabaseActivityLog[]> {
  if (!supabase) return [];
  const cacheKey = `logs:${limit}`;
  if (!force) {
    const cached = activityLogsCache.get(cacheKey);
    if (cached) return cached;
  }
  return dedupeInFlight(`supabase:${cacheKey}`, async () => {
    try {
      const { data, error } = await supabase!
        .from('activity_logs')
        .select('id, actor_name, actor_email, action, target_id, note, severity, created_at')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error || !Array.isArray(data)) return [];
      const mapped = data.map((r: Record<string, unknown>) => ({
        id: String(r.id || ''),
        actorName: String(r.actor_name || ''),
        actorEmail: String(r.actor_email || ''),
        action: String(r.action || ''),
        targetId: String(r.target_id || ''),
        note: String(r.note || ''),
        severity: (r.severity === 'error' || r.severity === 'warning' ? r.severity : 'info') as
          | 'info'
          | 'warning'
          | 'error',
        createdAt: r.created_at ? Date.parse(String(r.created_at)) || Date.now() : Date.now(),
      }));
      activityLogsCache.set(cacheKey, mapped);
      return mapped;
    } catch {
      return [];
    }
  });
}

export interface SupabaseAttemptSummary {
  id: string;
  studentId: string;
  subjectId: SubjectId;
  topicId: string;
  mode: string;
  total: number;
  correct: number;
  percentage: number;
  timeUsedSec: number;
  createdAt: number;
}

export async function supabaseSaveStudentAttempt(params: {
  id: string;
  studentId: string;
  subjectId: SubjectId;
  topicId: string;
  mode: string;
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  percentage: number;
  timeUsedSec: number;
  answers?: Record<string, string>;
}): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('student_attempts').upsert(
      {
        id: params.id,
        student_id: params.studentId,
        subject_id: params.subjectId,
        topic_id: params.topicId,
        mode: params.mode,
        total: params.total,
        correct: params.correct,
        incorrect: params.incorrect,
        unanswered: params.unanswered,
        percentage: params.percentage,
        time_used_sec: params.timeUsedSec,
        answers_json: params.answers || {},
      },
      { onConflict: 'id' }
    );
  } catch {
    // Graceful no-op before migration
  }
}

export async function supabaseFetchAllAttemptsForAdmin(
  limit = 500,
  force = false
): Promise<SupabaseAttemptSummary[]> {
  if (!supabase) return [];
  const cacheKey = `att:${limit}`;
  if (!force) {
    const cached = adminAttemptsCache.get(cacheKey);
    if (cached) return cached;
  }
  return dedupeInFlight(`supabase:${cacheKey}`, async () => {
    try {
      const { data, error } = await supabase!
        .from('student_attempts')
        .select('id, student_id, subject_id, topic_id, mode, total, correct, percentage, time_used_sec, created_at')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error || !Array.isArray(data)) return [];
      const mapped = data.map((r: Record<string, unknown>) => ({
        id: String(r.id || ''),
        studentId: String(r.student_id || ''),
        subjectId: String(r.subject_id || 'biology') as SubjectId,
        topicId: String(r.topic_id || ''),
        mode: String(r.mode || 'topic'),
        total: Number(r.total || 0),
        correct: Number(r.correct || 0),
        percentage: Number(r.percentage || 0),
        timeUsedSec: Number(r.time_used_sec || 0),
        createdAt: r.created_at ? Date.parse(String(r.created_at)) || Date.now() : Date.now(),
      }));
      adminAttemptsCache.set(cacheKey, mapped);
      return mapped;
    } catch {
      return [];
    }
  });
}

export async function supabaseFetchAllCompetitionScores(
  limit = 500,
  force = false
): Promise<Array<SupabaseCompetitionEntry & { roundId: string }>> {
  if (!supabase) return [];
  const cacheKey = `compAll:${limit}`;
  if (!force) {
    const cached = allCompScoresCache.get(cacheKey);
    if (cached) return cached;
  }
  return dedupeInFlight(`supabase:${cacheKey}`, async () => {
    try {
      const { data, error } = await supabase!
        .from('competition_scores')
        .select(ADMIN_COMP_SCORE_COLUMNS)
        .order('submitted_at', { ascending: false })
        .limit(limit);
      if (error || !Array.isArray(data)) return [];
      const mapped = data.map((r: Record<string, unknown>) => ({
        roundId: String(r.round_id || ''),
        uid: String(r.user_id || ''),
        studentName: String(r.student_name || 'Student'),
        studentPhotoUrl: r.student_photo_url ? String(r.student_photo_url) : undefined,
        phoneMasked: String(r.phone_masked || 'Hidden'),
        selectedSubjects: Array.isArray(r.selected_subjects)
          ? (r.selected_subjects as SubjectId[])
          : [],
        scoreOver400: Number(r.score_over_400 || 0),
        correct: Number(r.correct || 0),
        wrong: Number(r.wrong || 0),
        unanswered: Number(r.unanswered || 0),
        total: Number(r.total || 100),
        timeUsedSec: Number(r.time_used_sec || 0),
        subjectScores: (r.subject_scores || {}) as Partial<
          Record<SubjectId, { correct: number; total: number }>
        >,
        submittedAt: r.submitted_at ? Date.parse(String(r.submitted_at)) || Date.now() : Date.now(),
      }));
      allCompScoresCache.set(cacheKey, mapped);
      return mapped;
    } catch {
      return [];
    }
  });
}

export interface CompetitionThresholdsRow {
  passedMinPct: number;
  averageMinPct: number;
}

export async function supabaseFetchCompetitionThresholds(
  force = false
): Promise<CompetitionThresholdsRow> {
  const fallback: CompetitionThresholdsRow = { passedMinPct: 60, averageMinPct: 40 };
  if (!supabase) return fallback;
  if (!force) {
    const cached = compThresholdsCache.get('default');
    if (cached) return cached;
  }
  return dedupeInFlight('supabase:comp_thresholds', async () => {
    try {
      const { data, error } = await supabase!
        .from('platform_settings')
        .select('competition_passed_min_pct, competition_average_min_pct')
        .eq('id', 'default')
        .maybeSingle();
      if (error || !data) return fallback;
      const val = {
        passedMinPct: Math.max(10, Math.min(100, Number(data.competition_passed_min_pct ?? 60))),
        averageMinPct: Math.max(0, Math.min(99, Number(data.competition_average_min_pct ?? 40))),
      };
      compThresholdsCache.set('default', val);
      return val;
    } catch {
      return fallback;
    }
  });
}

export async function supabaseSaveCompetitionThresholds(
  thresholds: CompetitionThresholdsRow
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase.from('platform_settings').upsert(
      {
        id: 'default',
        competition_passed_min_pct: thresholds.passedMinPct,
        competition_average_min_pct: thresholds.averageMinPct,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (error) return { ok: false, error: error.message };
    compThresholdsCache.set('default', thresholds);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not save competition thresholds.',
    };
  }
}

export interface AiHistoryMessage {
  id: string;
  userId: string;
  question: string;
  answer: string;
  sources: Array<{ url: string; title?: string }>;
  googleSearchUrl?: string;
  createdAt: number;
}

export async function supabaseFetchAiHistory(userId: string): Promise<AiHistoryMessage[]> {
  if (!supabase || !userId) return [];
  const cached = aiHistoryCache.get(userId);
  if (cached) return cached;
  return dedupeInFlight(`supabase:ai_hist:${userId}`, async () => {
    try {
      const { data, error } = await supabase!
        .from('ai_question_history')
        .select('id, user_id, question, answer, sources_json, google_search_url, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .limit(100);
      if (error || !Array.isArray(data)) return [];
      const mapped = data.map((r: Record<string, unknown>) => ({
        id: String(r.id || ''),
        userId: String(r.user_id || ''),
        question: String(r.question || ''),
        answer: String(r.answer || ''),
        sources: Array.isArray(r.sources_json)
          ? (r.sources_json as Array<{ url: string; title?: string }>)
          : [],
        googleSearchUrl: r.google_search_url ? String(r.google_search_url) : undefined,
        createdAt: r.created_at ? Date.parse(String(r.created_at)) || Date.now() : Date.now(),
      }));
      aiHistoryCache.set(userId, mapped);
      return mapped;
    } catch {
      return [];
    }
  });
}

export async function supabaseSaveAiHistory(msg: AiHistoryMessage): Promise<void> {
  if (!supabase || !msg.userId) return;
  try {
    await supabase.from('ai_question_history').upsert(
      {
        id: msg.id,
        user_id: msg.userId,
        question: msg.question.slice(0, 2000),
        answer: msg.answer.slice(0, 8000),
        sources_json: msg.sources || [],
        google_search_url: msg.googleSearchUrl || null,
      },
      { onConflict: 'id' }
    );
    aiHistoryCache.invalidate(msg.userId);
  } catch {
    // Graceful no-op before migration
  }
}

// ---------------------------------------------------------------------------
// Study Groups (Supabase-backed so students without Firebase Gmail verification
// can request groups, get approved by Admin, and chat across devices!)
// ---------------------------------------------------------------------------

interface SupabaseStudyGroupRow {
  id: string;
  name: string;
  subject: string;
  description: string;
  reason: string;
  planned_members: number;
  creator_uid: string;
  creator_name: string;
  status: string;
  is_official: boolean;
  post_mode: string;
  created_at: string;
  updated_at: string;
}

function mapStudyGroupRow(r: SupabaseStudyGroupRow): StudyGroup {
  const createdMs = r.created_at ? Date.parse(r.created_at) || Date.now() : Date.now();
  const updatedMs = r.updated_at ? Date.parse(r.updated_at) || createdMs : createdMs;
  const statusVal: StudyGroupStatus =
    r.status === 'approved' || r.status === 'rejected' ? r.status : 'pending';
  const postModeVal: StudyGroupPostMode =
    r.post_mode === 'announcements' ? 'announcements' : 'open';
  return {
    id: r.id,
    name: r.name || 'Study Group',
    subject: (r.subject || 'all') as StudyGroupSubject,
    description: r.description || '',
    reason: r.reason || '',
    plannedMembers: Number(r.planned_members) || 50,
    creatorUid: r.creator_uid || 'owner',
    creatorName: r.creator_name || 'Student',
    status: statusVal,
    isOfficial: Boolean(r.is_official || (OFFICIAL_GROUP_IDS as readonly string[]).includes(r.id)),
    postMode: postModeVal,
    isLive: false,
    liveTitle: '',
    liveHostUid: '',
    liveHostName: '',
    maxListeners: 200,
    createdAt: createdMs,
    updatedAt: updatedMs,
  };
}

export async function supabaseCreateStudyGroupRequest(params: {
  id?: string;
  name: string;
  subject: StudyGroupSubject;
  description: string;
  reason: string;
  plannedMembers: number;
  creator: UserProfile;
  autoApproveAsAdmin?: boolean;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  const id = params.id || `grp-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const status: StudyGroupStatus = params.autoApproveAsAdmin ? 'approved' : 'pending';
  const nowIso = new Date().toISOString();
  try {
    const { error } = await supabase.from('study_groups').upsert(
      {
        id,
        name: params.name.trim().slice(0, 80),
        subject: params.subject,
        description: params.description.trim().slice(0, 300),
        reason: params.reason.trim().slice(0, 500),
        planned_members: Math.max(50, Math.min(5000, Math.round(params.plannedMembers || 50))),
        creator_uid: params.creator.uid,
        creator_name: params.autoApproveAsAdmin
          ? OFFICIAL_BRAND_NAME
          : (params.creator.fullName || 'Student').trim().slice(0, 80),
        status,
        is_official: Boolean(params.autoApproveAsAdmin),
        post_mode: 'open',
        created_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'id' }
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true, id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not submit group request.',
    };
  }
}

export async function supabaseFetchStudyGroups(params?: {
  uid?: string;
  isAdmin?: boolean;
  force?: boolean;
}): Promise<StudyGroup[]> {
  if (!supabase) return [];
  const cacheKey = `${params?.isAdmin ? 'admin' : params?.uid || 'public'}`;
  if (!params?.force) {
    const cached = studyGroupsCache.get(cacheKey);
    if (cached) return cached;
  }
  return dedupeInFlight(`supabase:groups:${cacheKey}`, async () => {
    try {
      const { data, error } = await supabase!
        .from('study_groups')
        .select(STUDY_GROUP_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(200);
      if (error || !Array.isArray(data)) return [];
      const mapped = (data as SupabaseStudyGroupRow[]).map(mapStudyGroupRow);
      const filtered = params?.isAdmin
        ? mapped
        : mapped.filter(
            (g) => g.status === 'approved' || (params?.uid && g.creatorUid === params.uid)
          );
      studyGroupsCache.set(cacheKey, filtered);
      return filtered;
    } catch {
      return [];
    }
  });
}

interface SharedGroupSub {
  listeners: Set<(groups: StudyGroup[]) => void>;
  lastValue: StudyGroup[] | null;
  teardown: () => void;
}
const sharedStudyGroupSubs = new Map<string, SharedGroupSub>();

export function subscribeSupabaseStudyGroups(params: {
  uid?: string;
  isAdmin?: boolean;
  onUpdate: (groups: StudyGroup[]) => void;
}): () => void {
  if (!supabase) return () => {};
  const subKey = params.isAdmin ? 'admin' : params.uid || 'public';
  let entry = sharedStudyGroupSubs.get(subKey);
  if (!entry) {
    const client = supabase;
    const listeners = new Set<(groups: StudyGroup[]) => void>();
    let isSubscribed = false;
    const pull = (force = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void supabaseFetchStudyGroups({ uid: params.uid, isAdmin: params.isAdmin, force }).then(
        (rows) => {
          const cur = sharedStudyGroupSubs.get(subKey);
          if (cur) cur.lastValue = rows;
          for (const fn of listeners) fn(rows);
        }
      );
    };
    const debouncedPull = createDebouncedCallback(() => pull(true), 800);
    pull(false);
    const channel = client
      .channel(`topicedge-study-groups-${subKey}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_groups' },
        () => debouncedPull.schedule()
      )
      .subscribe((status) => {
        isSubscribed = status === 'SUBSCRIBED';
      });
    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !isSubscribed) pull(true);
    }, 60_000);
    entry = {
      listeners,
      lastValue: null,
      teardown: () => {
        debouncedPull.cancel();
        window.clearInterval(pollId);
        void client.removeChannel(channel);
      },
    };
    sharedStudyGroupSubs.set(subKey, entry);
  }
  entry.listeners.add(params.onUpdate);
  if (entry.lastValue) params.onUpdate(entry.lastValue);

  return () => {
    const cur = sharedStudyGroupSubs.get(subKey);
    if (!cur) return;
    cur.listeners.delete(params.onUpdate);
    if (cur.listeners.size === 0) {
      cur.teardown();
      sharedStudyGroupSubs.delete(subKey);
    }
  };
}

export async function supabaseReviewStudyGroup(params: {
  groupId: string;
  status: 'approved' | 'rejected';
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase
      .from('study_groups')
      .update({ status: params.status, updated_at: new Date().toISOString() })
      .eq('id', params.groupId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not update study group status.',
    };
  }
}

export async function supabaseDeleteStudyGroup(
  groupId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase.from('study_groups').delete().eq('id', groupId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not delete study group.',
    };
  }
}

export async function supabaseSetStudyGroupPostMode(params: {
  groupId: string;
  postMode: StudyGroupPostMode;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase
      .from('study_groups')
      .update({ post_mode: params.postMode, updated_at: new Date().toISOString() })
      .eq('id', params.groupId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not update group post mode.',
    };
  }
}

// =========================================================================
// JAMB Recommended Novels & Chapters (Supabase Cloud Permanent Storage)
// =========================================================================

interface SupabaseJambNovelRow {
  id: string;
  title: string;
  author?: string | null;
  exam_year?: string | null;
  description?: string | null;
  cover_url?: string | null;
  status?: string | null;
  chapters_json?: unknown;
  created_at?: number | string | null;
  updated_at?: number | string | null;
}

interface SupabaseJambNovelChapterRow {
  id: string;
  novel_id: string;
  chapter_number?: number | null;
  title?: string | null;
  summary?: string | null;
  content?: string | null;
  word_count?: number | null;
  source_file_name?: string | null;
  status?: string | null;
  created_at?: number | string | null;
  updated_at?: number | string | null;
}

function isMissingRelationError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

function normalizeCoverForSupabase(rawCover: string | undefined): string {
  const val = String(rawCover || '').trim();
  if (!val) return '';
  if (val.startsWith('data:image/') && val.length <= 450_000) return val;
  if (val.startsWith('https://') && val.length <= 600) return val;
  return '';
}

function mapSupabaseNovelRow(row: SupabaseJambNovelRow): JambNovel {
  const rawChapters = Array.isArray(row.chapters_json) ? row.chapters_json : [];
  const chapters: JambNovelChapterMeta[] = rawChapters
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c) => ({
      id: String(c.id || ''),
      novelId: String(c.novelId || row.id),
      chapterNumber: Math.max(1, Number(c.chapterNumber) || 1),
      title: String(c.title || `Chapter ${c.chapterNumber || 1}`),
      summary: String(c.summary || ''),
      wordCount: Math.max(0, Number(c.wordCount) || 0),
      sourceFileName: c.sourceFileName ? String(c.sourceFileName) : undefined,
      status: (c.status === 'draft' ? 'draft' : 'published') as JambNovelStatus,
      createdAt: Number(c.createdAt) || Date.now(),
      updatedAt: Number(c.updatedAt) || Date.now(),
    }))
    .filter((c) => c.id.length > 0)
    .sort((a, b) => a.chapterNumber - b.chapterNumber);

  return {
    id: String(row.id),
    title: String(row.title || 'Untitled Novel'),
    author: String(row.author || ''),
    examYear: String(row.exam_year || ''),
    description: String(row.description || ''),
    coverUrl: String(row.cover_url || ''),
    status: (row.status === 'draft' ? 'draft' : 'published') as JambNovelStatus,
    chapters,
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}

function buildSupabaseNovelPayload(novel: JambNovel) {
  const chapters = [...(Array.isArray(novel.chapters) ? novel.chapters : [])]
    .sort((a, b) => a.chapterNumber - b.chapterNumber)
    .slice(0, 200)
    .map((c) => ({
      id: String(c.id),
      novelId: String(novel.id),
      chapterNumber: Math.max(1, Math.min(500, Math.round(Number(c.chapterNumber) || 1))),
      title: String(c.title || `Chapter ${c.chapterNumber || 1}`).trim().slice(0, 200),
      summary: String(c.summary || '').trim().slice(0, 1500),
      wordCount: Math.max(0, Math.round(Number(c.wordCount) || 0)),
      sourceFileName: c.sourceFileName ? String(c.sourceFileName).slice(0, 200) : undefined,
      status: (c.status === 'draft' ? 'draft' : 'published') as JambNovelStatus,
      createdAt: Number(c.createdAt) || Date.now(),
      updatedAt: Number(c.updatedAt) || Date.now(),
    }));

  return {
    id: String(novel.id),
    title: String(novel.title || 'Untitled Novel').trim().slice(0, 160),
    author: String(novel.author || '').trim().slice(0, 120),
    exam_year: String(novel.examYear || '').trim().slice(0, 40),
    description: String(novel.description || '').trim().slice(0, 2000),
    cover_url: normalizeCoverForSupabase(novel.coverUrl),
    status: (novel.status === 'draft' ? 'draft' : 'published') as JambNovelStatus,
    chapters_json: chapters,
    created_at: Number(novel.createdAt) || Date.now(),
    updated_at: Number(novel.updatedAt) || Date.now(),
  };
}

function buildSupabaseChapterPayload(chapter: JambNovelChapter) {
  return {
    id: String(chapter.id),
    novel_id: String(chapter.novelId),
    chapter_number: Math.max(1, Math.min(500, Math.round(Number(chapter.chapterNumber) || 1))),
    title: String(chapter.title || `Chapter ${chapter.chapterNumber || 1}`).trim().slice(0, 200),
    summary: String(chapter.summary || '').trim().slice(0, 1500),
    content: String(chapter.content || ''),
    word_count: Math.max(0, Math.round(Number(chapter.wordCount) || 0)),
    source_file_name: String(chapter.sourceFileName || '').slice(0, 200),
    status: (chapter.status === 'draft' ? 'draft' : 'published') as JambNovelStatus,
    created_at: Number(chapter.createdAt) || Date.now(),
    updated_at: Number(chapter.updatedAt) || Date.now(),
  };
}

export async function supabaseFetchJambNovels(includeDrafts: boolean): Promise<{
  novels: JambNovel[];
  tableMissing: boolean;
  error?: string;
}> {
  if (!supabase) return { novels: [], tableMissing: false };
  try {
    let q = supabase
      .from('jamb_novels')
      .select('id, title, author, exam_year, description, cover_url, status, chapters_json, created_at, updated_at')
      .order('updated_at', { ascending: false })
      .limit(100);
    if (!includeDrafts) {
      q = q.eq('status', 'published');
    }
    const { data, error } = await q;
    if (error) {
      if (isMissingRelationError(error)) {
        return { novels: [], tableMissing: true, error: error.message };
      }
      return { novels: [], tableMissing: false, error: error.message };
    }
    const rows = (data || []) as unknown as SupabaseJambNovelRow[];
    return { novels: rows.map(mapSupabaseNovelRow), tableMissing: false };
  } catch (err) {
    return {
      novels: [],
      tableMissing: false,
      error: err instanceof Error ? err.message : 'Supabase novels fetch failed.',
    };
  }
}

export async function supabaseFetchJambNovelChapter(
  novelId: string,
  chapterId: string
): Promise<JambNovelChapter | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('jamb_novel_chapters')
      .select('id, novel_id, chapter_number, title, summary, content, word_count, source_file_name, status, created_at, updated_at')
      .eq('novel_id', novelId)
      .eq('id', chapterId)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as unknown as SupabaseJambNovelChapterRow;
    if (typeof row.content !== 'string') return null;
    return {
      id: String(row.id),
      novelId: String(row.novel_id),
      chapterNumber: Math.max(1, Number(row.chapter_number) || 1),
      title: String(row.title || `Chapter ${row.chapter_number || 1}`),
      summary: String(row.summary || ''),
      content: row.content,
      wordCount: Math.max(0, Number(row.word_count) || 0),
      sourceFileName: row.source_file_name ? String(row.source_file_name) : undefined,
      status: (row.status === 'draft' ? 'draft' : 'published') as JambNovelStatus,
      createdAt: Number(row.created_at) || Date.now(),
      updatedAt: Number(row.updated_at) || Date.now(),
    };
  } catch {
    return null;
  }
}

export async function supabaseUpsertJambNovel(novel: JambNovel): Promise<{
  ok: boolean;
  tableMissing?: boolean;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase
      .from('jamb_novels')
      .upsert(buildSupabaseNovelPayload(novel), { onConflict: 'id' });
    if (error) {
      return {
        ok: false,
        tableMissing: isMissingRelationError(error),
        error: error.message,
      };
    }
    return { ok: true, tableMissing: false };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Supabase novel save failed.',
    };
  }
}

export async function supabaseUpsertJambNovelChapter(
  chapter: JambNovelChapter,
  updatedNovel: JambNovel
): Promise<{ ok: boolean; tableMissing?: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  const novelRes = await supabaseUpsertJambNovel(updatedNovel);
  if (!novelRes.ok) return novelRes;
  try {
    const { error } = await supabase
      .from('jamb_novel_chapters')
      .upsert(buildSupabaseChapterPayload(chapter), { onConflict: 'id' });
    if (error) {
      return {
        ok: false,
        tableMissing: isMissingRelationError(error),
        error: error.message,
      };
    }
    return { ok: true, tableMissing: false };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Supabase chapter save failed.',
    };
  }
}

export async function supabaseUpsertJambNovelChaptersBatch(
  chapters: JambNovelChapter[],
  updatedNovel: JambNovel
): Promise<{ ok: boolean; tableMissing?: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  const novelRes = await supabaseUpsertJambNovel(updatedNovel);
  if (!novelRes.ok) return novelRes;
  try {
    const CHUNK = 3;
    for (let i = 0; i < chapters.length; i += CHUNK) {
      const slice = chapters.slice(i, i + CHUNK).map(buildSupabaseChapterPayload);
      const { error } = await supabase
        .from('jamb_novel_chapters')
        .upsert(slice, { onConflict: 'id' });
      if (error) {
        return {
          ok: false,
          tableMissing: isMissingRelationError(error),
          error: error.message,
        };
      }
    }
    return { ok: true, tableMissing: false };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Supabase batch chapter save failed.',
    };
  }
}

export async function supabaseDeleteJambNovel(novelId: string): Promise<{
  ok: boolean;
  tableMissing?: boolean;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase.from('jamb_novels').delete().eq('id', novelId);
    if (error) {
      return {
        ok: false,
        tableMissing: isMissingRelationError(error),
        error: error.message,
      };
    }
    return { ok: true, tableMissing: false };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Supabase novel delete failed.',
    };
  }
}

export async function supabaseDeleteJambNovelChapter(
  novelId: string,
  chapterId: string,
  updatedNovel: JambNovel
): Promise<{ ok: boolean; tableMissing?: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: getSupabaseConfigError() };
  try {
    const { error } = await supabase
      .from('jamb_novel_chapters')
      .delete()
      .eq('novel_id', novelId)
      .eq('id', chapterId);
    if (error) {
      return {
        ok: false,
        tableMissing: isMissingRelationError(error),
        error: error.message,
      };
    }
    return supabaseUpsertJambNovel(updatedNovel);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Supabase chapter delete failed.',
    };
  }
}

export function supabaseSubscribeJambNovels(onChange: () => void): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const channel = client
    .channel('jamb-novels-live')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'jamb_novels' },
      () => onChange()
    )
    .subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}





