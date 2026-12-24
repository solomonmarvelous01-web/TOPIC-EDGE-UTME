import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  CompetitionEntry,
  Entitlement,
  GroupMember,
  GroupMessage,
  OptionKey,
  PaymentRecord,
  Question,
  SubjectId,
  UserProfile,
} from '../types';
import { normalizePhoneNumber } from '../utils/jambReadiness';
import { maskPhoneNumber } from '../utils/competitionLogic';
import { OFFICIAL_BRAND_NAME, OFFICIAL_GROUP_IDS } from '../utils/groupBadges';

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

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, cleanAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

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

    const passwordHash = await hashPasswordPbkdf2(params.password);
    const studentCode = makeSupabaseStudentCode();
    const { data, error } = await supabase
      .from('users')
      .insert({
        student_code: studentCode,
        full_name: fullName,
        email,
        whatsapp,
        password_hash: passwordHash,
        role: 'student',
        referred_by_code: params.referredByCode || null,
      })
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

    const valid = await verifyPasswordPbkdf2(password, row.password_hash);
    if (!valid) {
      return { ok: false, error: 'Incorrect password. Please check and try again.' };
    }

    return { ok: true, user: mapRowToUserProfile(row) };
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

export async function supabaseFetchAllQuestions(): Promise<Question[]> {
  if (!supabase) return [];
  try {
    const pageSize = 1000;
    const maxPages = 10; // up to 10,000 total questions
    const collected: SupabaseQuestionRow[] = [];
    for (let page = 0; page < maxPages; page += 1) {
      const from = page * pageSize;
      const to = from + pageSize - 1;
      const { data, error } = await supabase
        .from('questions')
        .select('*')
        .order('created_at', { ascending: false })
        .range(from, to);
      if (error) {
        console.warn('Supabase questions fetch warning:', error.message);
        break;
      }
      if (!Array.isArray(data) || data.length === 0) break;
      collected.push(...(data as SupabaseQuestionRow[]));
      if (data.length < pageSize) break;
    }
    return collected.map(rowToQuestion);
  } catch (err) {
    console.warn('Supabase questions fetch error:', err);
    return [];
  }
}

export async function supabaseUpsertQuestion(q: Question): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured.' };
  try {
    const { error } = await supabase.from('questions').upsert(questionToRow(q), {
      onConflict: 'id',
    });
    if (error) return { ok: false, error: error.message };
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
    return { ok: true, count: saved };
  } catch (err) {
    return { ok: false, count: 0, error: err instanceof Error ? err.message : 'Batch save failed.' };
  }
}

export async function supabaseDeleteQuestion(id: string): Promise<{ ok: boolean }> {
  if (!supabase) return { ok: false };
  try {
    const { error } = await supabase.from('questions').delete().eq('id', id);
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

export async function supabaseDeleteQuestionsBatch(ids: string[]): Promise<{ ok: boolean }> {
  if (!supabase || ids.length === 0) return { ok: false };
  try {
    const { error } = await supabase.from('questions').delete().in('id', ids);
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

export function subscribeSupabaseQuestions(onChange: (questions: Question[]) => void): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let cancelled = false;
  const pull = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchAllQuestions().then((rows) => {
      if (!cancelled && rows.length > 0) onChange(rows);
    });
  };
  pull();
  const channel = client
    .channel('topicedge-questions-live')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'questions' },
      () => {
        pull();
      }
    )
    .subscribe();
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible') pull();
  }, 20_000);
  const onVis = () => {
    if (document.visibilityState === 'visible') pull();
  };
  document.addEventListener('visibilitychange', onVis);

  return () => {
    cancelled = true;
    window.clearInterval(pollId);
    document.removeEventListener('visibilitychange', onVis);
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

export async function supabaseFetchLiveSessions(): Promise<SupabaseLiveSession[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from('live_sessions')
      .select('*')
      .eq('is_live', true)
      .order('updated_at', { ascending: false });
    if (error) {
      console.warn('Supabase live_sessions fetch warning:', error.message);
      return [];
    }
    if (!Array.isArray(data)) return [];
    return (data as SupabaseLiveSessionRow[]).map(mapLiveRow);
  } catch (err) {
    console.warn('Supabase live_sessions fetch error:', err);
    return [];
  }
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
        host_photo_url: params.hostPhotoUrl || null,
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

export function subscribeSupabaseLiveSessions(
  onUpdate: (sessions: SupabaseLiveSession[]) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let cancelled = false;
  const pull = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchLiveSessions().then((rows) => {
      if (!cancelled) onUpdate(rows);
    });
  };
  pull();
  const channel = client
    .channel('topicedge-live-sessions')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'live_sessions' },
      () => {
        pull();
      }
    )
    .subscribe();
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible') pull();
  }, 6_000);
  const onVis = () => {
    if (document.visibilityState === 'visible') pull();
  };
  document.addEventListener('visibilitychange', onVis);

  return () => {
    cancelled = true;
    window.clearInterval(pollId);
    document.removeEventListener('visibilitychange', onVis);
    void client.removeChannel(channel);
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

export async function supabaseSubmitCompetitionScore(params: {
  roundId: string;
  entry: CompetitionEntry;
  whatsapp?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured.' };
  const cleanPhone = normalizePhoneNumber(params.whatsapp || '');
  try {
    const { error } = await supabase.from('competition_scores').upsert(
      {
        id: `${params.roundId}__${params.entry.uid}`,
        round_id: params.roundId,
        user_id: params.entry.uid,
        student_name: params.entry.studentName,
        student_photo_url: params.entry.studentPhotoUrl || null,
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
      },
      { onConflict: 'round_id,user_id' }
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Score save failed.' };
  }
}

export async function supabaseFetchCompetitionScores(
  roundId: string
): Promise<SupabaseCompetitionEntry[]> {
  if (!supabase || !roundId) return [];
  try {
    const { data, error } = await supabase
      .from('competition_scores')
      .select('*')
      .eq('round_id', roundId)
      .order('score_over_400', { ascending: false })
      .order('time_used_sec', { ascending: true })
      .order('submitted_at', { ascending: true });
    if (error || !Array.isArray(data)) return [];
    return (data as SupabaseCompScoreRow[]).map(mapCompScoreRow);
  } catch {
    return [];
  }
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
  sender_photo_url: string | null;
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
  created_at: string;
}

function mapGroupMsgRow(row: SupabaseGroupMessageRow): GroupMessage {
  const safeType: GroupMessage['type'] =
    row.type === 'voice' || row.type === 'image' || row.type === 'file' ? row.type : 'text';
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
    createdAt: row.created_at ? Date.parse(row.created_at) || Date.now() : Date.now(),
  };
}

export async function supabaseFetchGroupMessages(groupId: string): Promise<GroupMessage[]> {
  if (!supabase || !groupId) return [];
  try {
    const { data, error } = await supabase
      .from('group_messages')
      .select('*')
      .eq('group_id', groupId)
      .order('created_at', { ascending: true })
      .limit(200);
    if (error || !Array.isArray(data)) return [];
    return (data as SupabaseGroupMessageRow[]).map(mapGroupMsgRow);
  } catch {
    return [];
  }
}

/**
 * Uploads a voice note (up to 20 minutes), camera photo, gallery image, or PDF/document
 * directly to the public Supabase Storage bucket `group-media`.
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
  event: 'new_msg' | 'delete_msg',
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
    sender_name: params.senderIsOfficial ? 'TopicEdge UTME' : params.sender.fullName || 'Student',
    sender_photo_url: params.sender.photoUrl || null,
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
    const { error } = await supabase.from('group_messages').delete().eq('id', messageId);
    if (!error && groupId) {
      broadcastGroupEvent(groupId, 'delete_msg', { messageId });
    }
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

export function subscribeSupabaseGroupMessages(
  groupId: string,
  onUpdate: (messages: GroupMessage[]) => void
): () => void {
  if (!supabase || !groupId) return () => {};
  const client = supabase;
  let cancelled = false;
  const msgMap = new Map<string, GroupMessage>();
  const deletedIds = new Set<string>();

  const emitSorted = () => {
    if (cancelled) return;
    const sorted = Array.from(msgMap.values()).sort((a, b) => a.createdAt - b.createdAt);
    onUpdate(sorted);
  };

  const pull = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchGroupMessages(groupId).then((rows) => {
      if (cancelled) return;
      msgMap.clear();
      for (const r of rows) {
        if (!deletedIds.has(r.id)) msgMap.set(r.id, r);
      }
      emitSorted();
    });
  };

  pull();
  const channel = client
    .channel(`topicedge-grp-msg-${groupId}`, {
      config: { broadcast: { self: false, ack: false } },
    })
    .on('broadcast', { event: 'new_msg' }, (ev) => {
      const incoming = (ev?.payload as { message?: GroupMessage } | undefined)?.message;
      if (!incoming || !incoming.id || deletedIds.has(incoming.id)) return;
      msgMap.set(incoming.id, incoming);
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
        event: '*',
        schema: 'public',
        table: 'group_messages',
        filter: `group_id=eq.${groupId}`,
      },
      () => {
        pull();
      }
    )
    .subscribe();

  activeGroupMsgChannels.set(groupId, channel);

  // Fast 2-second polling fallback so messages & 1:30 voice notes stay snappy on weak mobile networks
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible') pull();
  }, 2_000);
  const onVis = () => {
    if (document.visibilityState === 'visible') pull();
  };
  document.addEventListener('visibilitychange', onVis);

  return () => {
    cancelled = true;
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
  try {
    const { data, error } = await supabase
      .from('group_members')
      .select('*')
      .eq('group_id', groupId)
      .order('joined_at', { ascending: true });
    if (error || !Array.isArray(data)) return [];
    return (data as SupabaseGroupMemberRow[]).map(mapGroupMemberRow);
  } catch {
    return [];
  }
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
    photo_url: params.photoUrl || null,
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
    photo_url: user.photoUrl || null,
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
  try {
    const { data, error } = await supabase
      .from('group_members')
      .select('*')
      .eq('status', 'pending')
      .order('joined_at', { ascending: false })
      .limit(200);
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
}

export function subscribeSupabaseAllPendingGroupMembers(
  onUpdate: (pending: PendingJoinRequest[]) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let cancelled = false;
  const pull = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchAllPendingGroupMembers().then((rows) => {
      if (!cancelled) onUpdate(rows);
    });
  };
  pull();
  const channel = client
    .channel('topicedge-all-pending-joins')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'group_members' },
      () => pull()
    )
    .subscribe();
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible') pull();
  }, 2_000);
  return () => {
    cancelled = true;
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
  const pull = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchGroupMembers(groupId).then((rows) => {
      if (!cancelled) onUpdate(rows);
    });
  };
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
      () => {
        pull();
      }
    )
    .subscribe();
  // Fast 2-second poll so Admin sees join requests & removals immediately everywhere
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible') pull();
  }, 2_000);
  return () => {
    cancelled = true;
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
export async function supabaseFetchUsersDirectory(): Promise<SupabaseDirectoryUser[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, full_name, email, photo_url, role')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error || !Array.isArray(data)) return [];
    return (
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
      role: r.role === 'admin' ? 'admin' : 'student',
    }));
  } catch {
    return [];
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
  proof_url: string | null;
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

export async function supabaseFetchPayments(studentId?: string): Promise<PaymentRecord[]> {
  if (!supabase) return [];
  try {
    let q = supabase.from('payments').select('*').order('created_at', { ascending: false }).limit(200);
    if (studentId) q = q.eq('student_id', studentId);
    const { data, error } = await q;
    if (error || !Array.isArray(data)) return [];
    return (data as SupabasePaymentRow[]).map(mapPaymentRow);
  } catch {
    return [];
  }
}

export function subscribeSupabasePayments(
  onUpdate: (payments: PaymentRecord[]) => void,
  studentId?: string
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let cancelled = false;
  const pull = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchPayments(studentId).then((rows) => {
      if (!cancelled) onUpdate(rows);
    });
  };
  pull();
  const channel = client
    .channel(`topicedge-payments-${studentId || 'admin'}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'payments' },
      () => pull()
    )
    .subscribe();
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible') pull();
  }, 3_000);
  return () => {
    cancelled = true;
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
  try {
    let q = supabase.from('entitlements').select('*').limit(500);
    if (studentId) q = q.eq('student_id', studentId);
    const { data, error } = await q;
    if (error || !Array.isArray(data)) return [];
    return (data as SupabaseEntitlementRow[]).map(mapEntitlementRow);
  } catch {
    return [];
  }
}

export function subscribeSupabaseEntitlements(
  onUpdate: (entitlements: Entitlement[]) => void,
  studentId?: string
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let cancelled = false;
  const pull = () => {
    if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void supabaseFetchEntitlements(studentId).then((rows) => {
      if (!cancelled) onUpdate(rows);
    });
  };
  pull();
  const channel = client
    .channel(`topicedge-ents-${studentId || 'admin'}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'entitlements' },
      () => pull()
    )
    .subscribe();
  const pollId = window.setInterval(() => {
    if (document.visibilityState === 'visible') pull();
  }, 2_500);
  return () => {
    cancelled = true;
    window.clearInterval(pollId);
    void client.removeChannel(channel);
  };
}


