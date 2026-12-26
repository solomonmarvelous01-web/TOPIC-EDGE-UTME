import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  OFFICIAL_BRAND_NAME,
  OFFICIAL_COMPETITION_GROUP_ID,
  OFFICIAL_COMPETITION_GROUP_NAME,
  OFFICIAL_GROUP_ID,
  OFFICIAL_GROUP_IDS,
  OFFICIAL_INTERACTION_GROUP_ID,
  OFFICIAL_INTERACTION_GROUP_NAME,
  isOfficialStudyGroupId,
} from '../utils/groupBadges';
import {
  AttemptRecord,
  AuditLogEntry,
  CompetitionEntry,
  CompetitionQuestion,
  CompetitionRound,
  CompetitionStatus,
  CompetitionWinner,
  Entitlement,
  GroupMember,
  GroupMessage,
  GroupReadState,
  PaymentRecord,
  PaymentStatus,
  Question,
  ReferralRecord,
  StudyGroup,
  StudyGroupPostMode,
  StudyGroupStatus,
  StudyGroupSubject,
  SubjectId,
  UserProfile,
  VoiceParticipant,
} from '../types';

export const ADMIN_EMAIL = 'solomonmarvelous01@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      return false;
    }
    return true;
  }
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email & password sign-in is not turned on yet in Firebase Console. Please ask the admin to enable Email/Password under Authentication → Sign-in method, or use Continue with Google.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Log In or continue with Google.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Double-check your details and try again.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 8 characters with uppercase, lowercase, and a number).';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/network-request-failed':
      return 'No internet connection detected. Turn on mobile data or Wi-Fi and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site or sign in with your email and password above.';
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled. Please try again or use your email and password above.';
    case 'auth/unauthorized-domain':
      return 'This web address is not yet authorized for Google sign-in in Firebase Console. Sign in with your email and password above or add this domain under Authentication → Settings → Authorized domains.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export async function registerWithEmailPassword(params: {
  fullName: string;
  email: string;
  password: string;
}) {
  const cred = await createUserWithEmailAndPassword(
    auth,
    params.email.trim().toLowerCase(),
    params.password
  );
  if (params.fullName.trim()) {
    await updateProfile(cred.user, { displayName: params.fullName.trim().slice(0, 80) }).catch(() => {});
  }
  return cred;
}

export async function signInWithEmailPassword(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
}

export async function resendVerificationEmail(): Promise<{ ok: boolean; error?: string }> {
  const current = auth.currentUser;
  if (!current) return { ok: false, error: 'Please sign in first.' };
  try {
    await sendEmailVerification(current);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatFirebaseAuthError(err) };
  }
}

export async function refreshCurrentAuthUser() {
  const current = auth.currentUser;
  if (!current) return null;
  await current.reload();
  await current.getIdToken(true);
  return auth.currentUser;
}

export async function signOutUser() {
  return signOut(auth);
}

export function makeStudentCode(uid: string): string {
  const cleaned = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  return `TE-${cleaned.padEnd(6, '0')}`;
}

export function isBootstrappedAdminEmail(email?: string | null, emailVerified?: boolean): boolean {
  if (!email || !emailVerified) return false;
  return email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

export async function getAuthIdToken(): Promise<string | null> {
  if (!auth.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

export async function checkIsAdminCloud(_uid: string, email?: string | null, emailVerified?: boolean): Promise<boolean> {
  return isBootstrappedAdminEmail(email, emailVerified);
}

export async function ensureCloudUserProfile(params: {
  uid: string;
  email: string;
  fullName: string;
  whatsapp?: string;
  referredByCode?: string;
  emailVerified?: boolean;
}): Promise<UserProfile> {
  const userRef = doc(db, 'users', params.uid);
  const studentCode = makeStudentCode(params.uid);
  const adminFlag = await checkIsAdminCloud(params.uid, params.email, params.emailVerified);
  const cleanRef = (params.referredByCode || '').trim().toUpperCase().slice(0, 24);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const fullName = (params.fullName || 'TopicEdge Student').trim().slice(0, 80);
      const whatsapp = (params.whatsapp || '').trim().slice(0, 20);
      const payload: Record<string, unknown> = {
        ownerId: params.uid,
        studentCode,
        fullName,
        email: params.email.slice(0, 200),
        whatsapp,
        role: 'student',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanRef && cleanRef !== studentCode) {
        payload.referredByCode = cleanRef;
      }
      await setDoc(userRef, payload);
      return {
        uid: params.uid,
        studentCode,
        fullName,
        email: params.email,
        whatsapp,
        referredByCode: cleanRef && cleanRef !== studentCode ? cleanRef : undefined,
        role: adminFlag ? 'admin' : 'student',
        createdAt: Date.now(),
      };
    }
    const d = snap.data();
    const existingRef = String(d.referredByCode || '');
    return {
      uid: params.uid,
      studentCode: String(d.studentCode || studentCode),
      fullName: String(d.fullName || params.fullName || 'TopicEdge Student'),
      email: String(d.email || params.email),
      whatsapp: String(d.whatsapp || params.whatsapp || ''),
      photoUrl: d.photoUrl ? String(d.photoUrl) : undefined,
      referredByCode: existingRef || undefined,
      role: adminFlag ? 'admin' : 'student',
      createdAt: d.createdAt?.toMillis?.() ?? Date.now(),
    };
  } catch (error) {
    console.warn('Cloud profile sync skipped:', error);
    return {
      uid: params.uid,
      studentCode,
      fullName: params.fullName || 'TopicEdge Student',
      email: params.email,
      whatsapp: params.whatsapp || '',
      referredByCode: cleanRef || undefined,
      role: adminFlag ? 'admin' : 'student',
      createdAt: Date.now(),
    };
  }
}

export async function updateCloudUserProfile(
  uid: string,
  fullName: string,
  whatsapp: string,
  referredByCode?: string,
  photoUrl?: string
): Promise<void> {
  try {
    const updateData: Record<string, unknown> = {
      fullName: fullName.trim().slice(0, 80),
      whatsapp: whatsapp.trim().slice(0, 20),
      updatedAt: serverTimestamp(),
    };
    const cleanRef = (referredByCode || '').trim().toUpperCase().slice(0, 24);
    if (cleanRef) {
      updateData.referredByCode = cleanRef;
    }
    if (photoUrl !== undefined) {
      updateData.photoUrl = photoUrl.slice(0, 150000);
    }
    await updateDoc(doc(db, 'users', uid), updateData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateCloudUserPhoto(uid: string, photoUrl: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      photoUrl: photoUrl.slice(0, 150000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function saveCloudReferral(params: {
  referrerCode: string;
  referredUid: string;
  referredName: string;
  referredEmail: string;
  referredPhone: string;
}): Promise<void> {
  const cleanCode = params.referrerCode.trim().toUpperCase().slice(0, 24);
  const cleanPhone = params.referredPhone.trim().slice(0, 20);
  if (!cleanCode || !params.referredUid || cleanPhone.replace(/\D/g, '').length < 10) return;
  try {
    const refDoc = doc(db, 'referrals', params.referredUid);
    const snap = await getDoc(refDoc);
    if (snap.exists()) return; // Do not overwrite an already-recorded referral
    await setDoc(refDoc, {
      referrerUid: '',
      referrerCode: cleanCode,
      referrerName: '',
      referrerPhone: '',
      referredUid: params.referredUid,
      referredName: params.referredName.trim().slice(0, 80) || 'TopicEdge Student',
      referredEmail: params.referredEmail.trim().toLowerCase().slice(0, 200),
      referredPhone: cleanPhone,
      subscribed: false,
      airtimeAmountNaira: 100,
      airtimeStatus: 'waiting',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Referral save skipped:', err);
  }
}

export async function fetchCloudReferrals(
  uid: string,
  studentCode: string,
  isAdmin: boolean
): Promise<ReferralRecord[]> {
  const list: ReferralRecord[] = [];
  const mapRow = (id: string, x: Record<string, unknown>): ReferralRecord => {
    const ts = (v: unknown) =>
      typeof (v as { toMillis?: () => number } | undefined)?.toMillis === 'function'
        ? (v as { toMillis: () => number }).toMillis()
        : undefined;
    return {
      id,
      referrerUid: x.referrerUid ? String(x.referrerUid) : undefined,
      referrerCode: String(x.referrerCode || ''),
      referrerName: String(x.referrerName || ''),
      referrerPhone: String(x.referrerPhone || ''),
      referredUid: String(x.referredUid || id),
      referredName: String(x.referredName || ''),
      referredEmail: String(x.referredEmail || ''),
      referredPhone: String(x.referredPhone || ''),
      subscribed: Boolean(x.subscribed),
      airtimeAmountNaira: Number(x.airtimeAmountNaira || 100),
      airtimeStatus: (x.airtimeStatus || 'waiting') as ReferralRecord['airtimeStatus'],
      createdAt: ts(x.createdAt) ?? Date.now(),
      subscribedAt: ts(x.subscribedAt),
      paidAt: ts(x.paidAt),
    };
  };

  try {
    if (isAdmin) {
      const snap = await getDocs(query(collection(db, 'referrals'), limit(300)));
      snap.forEach((d) => list.push(mapRow(d.id, d.data() as Record<string, unknown>)));
    } else {
      const snap = await getDocs(
        query(collection(db, 'referrals'), where('referrerUid', '==', uid), limit(100))
      );
      snap.forEach((d) => list.push(mapRow(d.id, d.data() as Record<string, unknown>)));
      if (studentCode) {
        // Also ignore duplicates if needed; note referrerUid is backfilled by admin when viewing
      }
    }
    list.sort((a, b) => b.createdAt - a.createdAt);
  } catch (err) {
    console.warn('Referrals fetch skipped:', err);
  }
  return list;
}

export async function adminMarkReferralSubscribed(params: {
  referredUid: string;
  referrerUid?: string;
  referrerName?: string;
  referrerPhone?: string;
}): Promise<void> {
  try {
    const refDoc = doc(db, 'referrals', params.referredUid);
    const snap = await getDoc(refDoc);
    if (!snap.exists()) return;
    const current = snap.data();
    if (current.airtimeStatus === 'paid') return;
    const patch: Record<string, unknown> = {
      subscribed: true,
      airtimeStatus: 'eligible',
      subscribedAt: serverTimestamp(),
    };
    if (params.referrerUid) patch.referrerUid = params.referrerUid;
    if (params.referrerName) patch.referrerName = params.referrerName;
    if (params.referrerPhone) patch.referrerPhone = params.referrerPhone;
    await updateDoc(refDoc, patch);
  } catch (err) {
    console.warn('Referral subscription update skipped:', err);
  }
}

export async function adminMarkReferralPaid(params: {
  referralId: string;
  actorEmail: string;
  referrerUid?: string;
  referrerName?: string;
  referrerPhone?: string;
  note?: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const patch: Record<string, unknown> = {
      subscribed: true,
      airtimeStatus: 'paid',
      paidAt: serverTimestamp(),
    };
    if (params.referrerUid) patch.referrerUid = params.referrerUid;
    if (params.referrerName) patch.referrerName = params.referrerName;
    if (params.referrerPhone) patch.referrerPhone = params.referrerPhone;
    await updateDoc(doc(db, 'referrals', params.referralId), patch);
    const logId = `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    await setDoc(doc(db, 'audit_logs', logId), {
      actorEmail: params.actorEmail,
      action: 'referral_airtime_paid',
      targetId: params.referralId,
      note: params.note || `Marked ₦100 airtime bonus sent (${params.referrerName || params.referralId})`,
      createdAt: serverTimestamp(),
    }).catch(() => {});
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not update airtime payout status.',
    };
  }
}

export async function saveCloudPayment(payment: PaymentRecord): Promise<void> {
  const path = `payments/${payment.id}`;
  const rawProof = payment.proofUrl || '';
  const safeProofUrl =
    rawProof.startsWith('https://') || rawProof.startsWith('/api/payments/proof/')
      ? rawProof.slice(0, 500)
      : '';
  const safeStudentName = (payment.studentName || 'Student').trim().slice(0, 80);
  try {
    await setDoc(
      doc(db, 'payments', payment.id),
      {
        studentId: payment.studentId,
        studentCode: (payment.studentCode || 'TE-STUDENT').slice(0, 24),
        studentName: safeStudentName.length >= 2 ? safeStudentName : 'Student',
        studentEmail: (payment.studentEmail || '').slice(0, 200),
        studentWhatsapp: (payment.studentWhatsapp || '').slice(0, 24),
        subjectId: payment.subjectId,
        subjectIds: payment.subjectIds?.length ? payment.subjectIds.slice(0, 5) : [payment.subjectId],
        amount: payment.amount,
        senderAccountName: (payment.senderAccountName || '').slice(0, 100),
        transactionRef: (payment.transactionRef || '').slice(0, 80),
        narration: (payment.narration || '').slice(0, 120),
        proofUrl: safeProofUrl,
        proofFileName: (payment.proofFileName || '').slice(0, 160),
        status: payment.status,
        rejectionReason: (payment.rejectionReason || '').slice(0, 300),
        createdAt: serverTimestamp(),
        expiresAt: Timestamp.fromMillis(payment.expiresAt),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudPaymentProof(params: {
  paymentId: string;
  payment?: PaymentRecord;
  senderAccountName: string;
  studentEmail: string;
  studentWhatsapp: string;
  transactionRef: string;
  narration: string;
  proofUrl: string;
  proofFileName: string;
}): Promise<void> {
  const path = `payments/${params.paymentId}`;
  const payRef = doc(db, 'payments', params.paymentId);
  const safeEmail = params.studentEmail.trim().toLowerCase().slice(0, 200);
  const rawProof = params.proofUrl || '';
  const safeProofUrl =
    rawProof.startsWith('https://') || rawProof.startsWith('/api/payments/proof/')
      ? rawProof.slice(0, 500)
      : '';
  const safeProofFileName = (params.proofFileName || '').slice(0, 160);
  try {
    await updateDoc(payRef, {
      senderAccountName: params.senderAccountName.slice(0, 100),
      studentEmail: safeEmail,
      studentWhatsapp: params.studentWhatsapp.slice(0, 24),
      transactionRef: params.transactionRef.slice(0, 80),
      narration: params.narration.slice(0, 120),
      proofUrl: safeProofUrl,
      proofFileName: safeProofFileName,
      status: 'proof_submitted',
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (firstErr) {
    // If the initial awaiting_payment write didn't finish or failed on slow data,
    // create the complete proof_submitted document immediately so Admin sees it!
    if (params.payment) {
      const p = params.payment;
      const safeStudentName = (p.studentName || 'TopicEdge Student').trim().slice(0, 80);
      try {
        await setDoc(payRef, {
          studentId: p.studentId,
          studentCode: (p.studentCode || 'TE-STUDENT').slice(0, 24),
          studentName: safeStudentName.length >= 2 ? safeStudentName : 'TopicEdge Student',
          studentEmail: safeEmail,
          studentWhatsapp: params.studentWhatsapp.slice(0, 24),
          subjectId: p.subjectId,
          subjectIds: p.subjectIds?.length ? p.subjectIds.slice(0, 5) : [p.subjectId],
          amount: p.amount,
          senderAccountName: params.senderAccountName.slice(0, 100),
          transactionRef: params.transactionRef.slice(0, 80),
          narration: params.narration.slice(0, 120),
          proofUrl: safeProofUrl,
          proofFileName: safeProofFileName,
          status: 'proof_submitted',
          rejectionReason: '',
          createdAt: serverTimestamp(),
          expiresAt: Timestamp.fromMillis(p.expiresAt || Date.now() + 30 * 60 * 1000),
          submittedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(firstErr, OperationType.UPDATE, path);
  }
}

function mapCloudPayment(id: string, x: Record<string, unknown>): PaymentRecord {
  const ts = (v: unknown) =>
    typeof (v as { toMillis?: () => number } | undefined)?.toMillis === 'function'
      ? (v as { toMillis: () => number }).toMillis()
      : undefined;
  return {
    id,
    studentId: String(x.studentId || ''),
    studentCode: String(x.studentCode || ''),
    studentName: String(x.studentName || ''),
    studentEmail: String(x.studentEmail || ''),
    studentWhatsapp: String(x.studentWhatsapp || ''),
    subjectId: x.subjectId as SubjectId,
    subjectIds:
      Array.isArray(x.subjectIds) && x.subjectIds.length > 0
        ? (x.subjectIds as SubjectId[]).slice(0, 5)
        : [x.subjectId as SubjectId],
    amount: Number(x.amount || 2000),
    senderAccountName: String(x.senderAccountName || ''),
    transactionRef: String(x.transactionRef || ''),
    narration: String(x.narration || ''),
    proofUrl: x.proofUrl ? String(x.proofUrl) : undefined,
    proofFileName: x.proofFileName ? String(x.proofFileName) : undefined,
    status: (x.status || 'awaiting_payment') as PaymentStatus,
    rejectionReason: x.rejectionReason ? String(x.rejectionReason) : undefined,
    createdAt: ts(x.createdAt) ?? Date.now(),
    expiresAt: ts(x.expiresAt) ?? Date.now() + 30 * 60 * 1000,
    submittedAt: ts(x.submittedAt),
    reviewedAt: ts(x.reviewedAt),
    reviewedBy: x.reviewedBy ? String(x.reviewedBy) : undefined,
  };
}

/**
 * Direct Firestore lookup so Admin always finds a student's verified Google UID by email,
 * even when hundreds or thousands of students have registered.
 */
export async function findCloudUserIdsByEmail(email: string): Promise<string[]> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.length < 3) return [];
  const ids = new Set<string>();
  try {
    const snap = await getDocs(
      query(collection(db, 'users'), where('email', '==', normalized), limit(10))
    );
    snap.forEach((d) => ids.add(d.id));
  } catch (err) {
    console.warn('Email lookup skipped:', err);
  }
  return Array.from(ids);
}

/**
 * Commits payment status + ALL subject entitlements + audit log in ONE atomic Firestore writeBatch
 * so approving a 1-to-5 subject bundle unlocks the student's account instantaneously.
 */
export async function adminUpdateCloudPaymentStatus(params: {
  payment: PaymentRecord;
  status: PaymentStatus;
  rejectionReason?: string;
  actorEmail: string;
  accessDays: number;
  targetStudentIds?: string[];
}): Promise<{ entitlementsCreated: number; paymentUpdated: boolean; error?: string }> {
  const payRef = doc(db, 'payments', params.payment.id);
  const rawIds: SubjectId[] =
    params.payment.subjectIds && params.payment.subjectIds.length > 0
      ? Array.from(new Set(params.payment.subjectIds)).slice(0, 5)
      : [params.payment.subjectId];

  const now = Date.now();
  const expiresAt = now + params.accessDays * 24 * 60 * 60 * 1000;
  const studentIds = Array.from(
    new Set(
      (params.targetStudentIds && params.targetStudentIds.length > 0
        ? params.targetStudentIds
        : [params.payment.studentId]
      )
        .map((id) => String(id || '').trim())
        .filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id))
    )
  );
  const safeEmail =
    params.payment.studentEmail && params.payment.studentEmail.trim().length >= 3
      ? params.payment.studentEmail.trim().toLowerCase().slice(0, 200)
      : 'pending@topicedge.local';
  const safeName =
    params.payment.studentName && params.payment.studentName.trim().length >= 2
      ? params.payment.studentName.trim().slice(0, 80)
      : 'TopicEdge Student';

  const logId = `log-${now}-${Math.floor(Math.random() * 1000)}`;

  // Fast path: ONE single atomic batch round trip for payment + all subject entitlements + audit log!
  try {
    const batch = writeBatch(db);
    batch.set(
      payRef,
      {
        studentId: params.payment.studentId,
        studentCode: params.payment.studentCode || 'TE-STUDENT',
        studentName: safeName,
        studentEmail: safeEmail,
        studentWhatsapp: (params.payment.studentWhatsapp || '').slice(0, 24),
        subjectId: params.payment.subjectId,
        subjectIds: rawIds,
        amount: params.payment.amount || 2000,
        senderAccountName: (params.payment.senderAccountName || '').slice(0, 100),
        transactionRef: (params.payment.transactionRef || '').slice(0, 80),
        narration: (params.payment.narration || `TopicEdge - ${params.payment.id}`).slice(0, 120),
        proofUrl: params.payment.proofUrl || '',
        proofFileName: params.payment.proofFileName || '',
        status: params.status,
        rejectionReason: params.rejectionReason || '',
        reviewedBy: params.actorEmail,
        reviewedAt: serverTimestamp(),
        createdAt: Timestamp.fromMillis(params.payment.createdAt || now),
        expiresAt: Timestamp.fromMillis(params.payment.expiresAt || now + 30 * 60 * 1000),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    let plannedEnts = 0;
    if (params.status === 'approved') {
      for (const targetUid of studentIds) {
        for (const sid of rawIds) {
          const entId = `${targetUid}_${sid}`;
          batch.set(
            doc(db, 'entitlements', entId),
            {
              studentId: targetUid,
              subjectId: sid,
              paymentId: params.payment.id,
              approvedBy: params.actorEmail,
              approvedAt: serverTimestamp(),
              expiresAt: Timestamp.fromMillis(expiresAt),
              active: true,
            },
            { merge: true }
          );
          plannedEnts += 1;
        }
      }
    }

    batch.set(doc(db, 'audit_logs', logId), {
      actorEmail: params.actorEmail,
      action: `payment_${params.status}`,
      targetId: params.payment.id,
      note: params.rejectionReason || `${rawIds.join(', ')} (${params.payment.studentName})`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { entitlementsCreated: plannedEnts, paymentUpdated: true };
  } catch (batchErr) {
    console.warn('Atomic batch approval fell back to parallel writes:', batchErr);
  }

  // Fallback path: write entitlements in PARALLEL so a legacy payment doc NEVER blocks unlocking
  let paymentUpdated = false;
  let firstError: string | undefined;
  let entitlementsCreated = 0;

  const payTask = updateDoc(payRef, {
    status: params.status,
    rejectionReason: params.rejectionReason || '',
    reviewedBy: params.actorEmail,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
    .then(() => {
      paymentUpdated = true;
    })
    .catch((err) => {
      firstError = err instanceof Error ? err.message : 'Could not update payment status in cloud.';
    });

  const entTasks: Promise<void>[] = [];
  if (params.status === 'approved') {
    for (const targetUid of studentIds) {
      for (const sid of rawIds) {
        const entId = `${targetUid}_${sid}`;
        entTasks.push(
          setDoc(
            doc(db, 'entitlements', entId),
            {
              studentId: targetUid,
              subjectId: sid,
              paymentId: params.payment.id,
              approvedBy: params.actorEmail,
              approvedAt: serverTimestamp(),
              expiresAt: Timestamp.fromMillis(expiresAt),
              active: true,
            },
            { merge: true }
          )
            .then(() => {
              entitlementsCreated += 1;
            })
            .catch((err) => {
              if (!firstError) {
                firstError = err instanceof Error ? err.message : `Could not unlock ${sid}.`;
              }
            })
        );
      }
    }
  }

  await Promise.allSettled([payTask, ...entTasks]);
  return { entitlementsCreated, paymentUpdated, error: firstError };
}

/**
 * Deletes a single payment record from Firestore (Owner Admin only, per firestore.rules).
 */
export async function adminDeleteCloudPayment(params: {
  paymentId: string;
  actorEmail: string;
  note?: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    await deleteDoc(doc(db, 'payments', params.paymentId));
    const logId = `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    await setDoc(doc(db, 'audit_logs', logId), {
      actorEmail: params.actorEmail,
      action: 'payment_deleted',
      targetId: params.paymentId,
      note: params.note || `Deleted test/rejected payment ${params.paymentId}`,
      createdAt: serverTimestamp(),
    }).catch(() => {});
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not delete payment record from cloud.',
    };
  }
}

/**
 * Clears all fake/test payments (and optionally all test unlocks) from Firestore in chunks
 * so the Owner Admin can start completely fresh at ₦0 revenue.
 */
export async function adminResetAllPaymentsAndUnlocks(params: {
  actorEmail: string;
  includeEntitlements: boolean;
}): Promise<{
  paymentsDeleted: number;
  entitlementsDeleted: number;
  error?: string;
}> {
  let paymentsDeleted = 0;
  let entitlementsDeleted = 0;

  const deleteCollectionInBatches = async (colName: 'payments' | 'entitlements'): Promise<number> => {
    let deleted = 0;
    while (true) {
      const snap = await getDocs(query(collection(db, colName), limit(350)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      deleted += snap.size;
      if (snap.size < 350) break;
    }
    return deleted;
  };

  try {
    paymentsDeleted = await deleteCollectionInBatches('payments');
    if (params.includeEntitlements) {
      entitlementsDeleted = await deleteCollectionInBatches('entitlements');
    }
    const logId = `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    await setDoc(doc(db, 'audit_logs', logId), {
      actorEmail: params.actorEmail,
      action: params.includeEntitlements ? 'payments_and_unlocks_reset' : 'payments_reset',
      targetId: 'all',
      note: `Cleared ${paymentsDeleted} payment record${paymentsDeleted === 1 ? '' : 's'}${
        params.includeEntitlements
          ? ` and ${entitlementsDeleted} unlock record${entitlementsDeleted === 1 ? '' : 's'}`
          : ''
      } to start fresh.`,
      createdAt: serverTimestamp(),
    }).catch(() => {});
    return { paymentsDeleted, entitlementsDeleted };
  } catch (err) {
    return {
      paymentsDeleted,
      entitlementsDeleted,
      error: err instanceof Error ? err.message : 'Could not finish resetting cloud records.',
    };
  }
}

/**
 * Live listener so the student's phone/browser unlocks purchased subjects immediately
 * the moment Admin approves them — no refresh or logout required.
 */
export function subscribeStudentEntitlements(
  uid: string,
  onUpdate: (entitlements: Entitlement[]) => void
): () => void {
  const q = query(collection(db, 'entitlements'), where('studentId', '==', uid), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const list: Entitlement[] = [];
      snap.forEach((d) => {
        const x = d.data();
        list.push({
          id: d.id,
          studentId: String(x.studentId || ''),
          subjectId: x.subjectId as SubjectId,
          paymentId: String(x.paymentId || ''),
          approvedBy: String(x.approvedBy || ''),
          approvedAt: x.approvedAt?.toMillis?.() ?? Date.now(),
          expiresAt: x.expiresAt?.toMillis?.() ?? Date.now(),
          active: Boolean(x.active),
        });
      });
      onUpdate(list);
    },
    (err) => {
      console.warn('Entitlements live sync paused:', err);
    }
  );
}

/**
 * Live listener so the student's Payment History status turns "Approved" immediately.
 */
export function subscribeStudentPayments(
  uid: string,
  onUpdate: (payments: PaymentRecord[]) => void
): () => void {
  const q = query(collection(db, 'payments'), where('studentId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list: PaymentRecord[] = [];
      snap.forEach((d) => {
        list.push(mapCloudPayment(d.id, d.data() as Record<string, unknown>));
      });
      list.sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    (err) => {
      console.warn('Student payments live sync paused:', err);
    }
  );
}

/**
 * Live listener for Admin so newly submitted student payment proofs appear immediately
 * without refreshing the browser.
 */
export function subscribeAdminPayments(
  onUpdate: (payments: PaymentRecord[]) => void
): () => void {
  const q = query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list: PaymentRecord[] = [];
      snap.forEach((d) => {
        list.push(mapCloudPayment(d.id, d.data() as Record<string, unknown>));
      });
      onUpdate(list);
    },
    (err) => {
      console.warn('Admin payments live sync paused:', err);
    }
  );
}

export async function adminGrantManualEntitlementCloud(params: {
  studentId: string;
  studentName?: string;
  subjectId: SubjectId;
  actorEmail: string;
  accessDays: number;
  note?: string;
}): Promise<Entitlement> {
  const now = Date.now();
  const expiresAt = now + params.accessDays * 24 * 60 * 60 * 1000;
  const entId = `${params.studentId}_${params.subjectId}`;
  const entitlement: Entitlement = {
    id: entId,
    studentId: params.studentId,
    subjectId: params.subjectId,
    paymentId: 'manual-admin-grant',
    approvedBy: params.actorEmail,
    approvedAt: now,
    expiresAt,
    active: true,
  };
  try {
    await setDoc(doc(db, 'entitlements', entId), {
      studentId: params.studentId,
      subjectId: params.subjectId,
      paymentId: 'manual-admin-grant',
      approvedBy: params.actorEmail,
      approvedAt: serverTimestamp(),
      expiresAt: Timestamp.fromMillis(expiresAt),
      active: true,
    });
    const logId = `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    await setDoc(doc(db, 'audit_logs', logId), {
      actorEmail: params.actorEmail,
      action: 'manual_subject_unlock',
      targetId: entId,
      note: params.note || `Manual unlock: ${params.subjectId} for ${params.studentName || params.studentId} (${params.accessDays} days)`,
      createdAt: serverTimestamp(),
    });
    return entitlement;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `entitlements/${entId}`);
  }
}

export async function saveCloudAttempt(attempt: AttemptRecord): Promise<void> {
  try {
    await setDoc(doc(db, 'attempts', attempt.id), {
      studentId: attempt.studentId,
      subjectId: attempt.subjectId,
      topicId: attempt.topicId.slice(0, 80),
      mode: attempt.mode,
      total: attempt.total,
      correct: attempt.correct,
      incorrect: attempt.incorrect,
      unanswered: attempt.unanswered,
      percentage: attempt.percentage,
      timeUsedSec: Math.max(0, Math.min(36000, Math.round(attempt.timeUsedSec))),
      wrongQuestionIds: attempt.wrongQuestionIds.slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Could not save attempt to cloud:', error);
  }
}

export async function saveCloudQuestion(q: Question): Promise<void> {
  try {
    const cleaned = Object.fromEntries(
      Object.entries(q).filter(([, value]) => value !== undefined)
    );
    await setDoc(doc(db, 'questions', q.id), {
      ...cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `questions/${q.id}`);
  }
}

export async function batchSaveCloudQuestions(list: Question[]): Promise<void> {
  if (list.length === 0) return;
  const CHUNK_SIZE = 450;
  for (let i = 0; i < list.length; i += CHUNK_SIZE) {
    const chunk = list.slice(i, i + CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      chunk.forEach((q) => {
        const cleaned = Object.fromEntries(
          Object.entries(q).filter(([, value]) => value !== undefined)
        );
        batch.set(
          doc(db, 'questions', q.id),
          {
            ...cleaned,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `questions/batch(${chunk.length})`);
    }
  }
}

export async function deleteCloudQuestion(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'questions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `questions/${id}`);
  }
}

export async function batchDeleteCloudQuestions(ids: string[]): Promise<number> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;
  const CHUNK_SIZE = 450;
  let deleted = 0;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.delete(doc(db, 'questions', id));
      });
      await batch.commit();
      deleted += chunk.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `questions/batchDelete(${chunk.length})`);
    }
  }
  return deleted;
}

export async function fetchCloudStudentData(uid: string, isAdmin: boolean): Promise<{
  payments: PaymentRecord[];
  entitlements: Entitlement[];
  auditLogs: AuditLogEntry[];
  users: UserProfile[];
}> {
  const payments: PaymentRecord[] = [];
  const entitlements: Entitlement[] = [];
  const auditLogs: AuditLogEntry[] = [];
  const users: UserProfile[] = [];

  try {
    const payQuery = isAdmin
      ? query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(300))
      : query(collection(db, 'payments'), where('studentId', '==', uid), limit(50));
    const paySnap = await getDocs(payQuery);
    paySnap.forEach((d) => {
      const x = d.data();
      payments.push({
        id: d.id,
        studentId: String(x.studentId || ''),
        studentCode: String(x.studentCode || ''),
        studentName: String(x.studentName || ''),
        studentEmail: String(x.studentEmail || ''),
        studentWhatsapp: String(x.studentWhatsapp || ''),
        subjectId: x.subjectId as SubjectId,
        subjectIds: Array.isArray(x.subjectIds) && x.subjectIds.length > 0
          ? (x.subjectIds as SubjectId[]).slice(0, 5)
          : [x.subjectId as SubjectId],
        amount: Number(x.amount || 2000),
        senderAccountName: String(x.senderAccountName || ''),
        transactionRef: String(x.transactionRef || ''),
        narration: String(x.narration || ''),
        proofUrl: x.proofUrl ? String(x.proofUrl) : undefined,
        proofFileName: x.proofFileName ? String(x.proofFileName) : undefined,
        status: (x.status || 'awaiting_payment') as PaymentStatus,
        rejectionReason: x.rejectionReason ? String(x.rejectionReason) : undefined,
        createdAt: x.createdAt?.toMillis?.() ?? Date.now(),
        expiresAt: x.expiresAt?.toMillis?.() ?? Date.now() + 30 * 60 * 1000,
        submittedAt: x.submittedAt?.toMillis?.(),
        reviewedAt: x.reviewedAt?.toMillis?.(),
        reviewedBy: x.reviewedBy ? String(x.reviewedBy) : undefined,
      });
    });
  } catch (err) {
    console.warn('Cloud payments fetch skipped:', err);
  }

  try {
    const entQuery = isAdmin
      ? query(collection(db, 'entitlements'), limit(500))
      : query(collection(db, 'entitlements'), where('studentId', '==', uid), limit(25));
    const entSnap = await getDocs(entQuery);
    entSnap.forEach((d) => {
      const x = d.data();
      entitlements.push({
        id: d.id,
        studentId: String(x.studentId || ''),
        subjectId: x.subjectId as SubjectId,
        paymentId: String(x.paymentId || ''),
        approvedBy: String(x.approvedBy || ''),
        approvedAt: x.approvedAt?.toMillis?.() ?? Date.now(),
        expiresAt: x.expiresAt?.toMillis?.() ?? Date.now(),
        active: Boolean(x.active),
      });
    });
  } catch (err) {
    console.warn('Cloud entitlements fetch skipped:', err);
  }

  if (isAdmin) {
    try {
      const logSnap = await getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(50)));
      logSnap.forEach((d) => {
        const x = d.data();
        auditLogs.push({
          id: d.id,
          actorEmail: String(x.actorEmail || ''),
          action: String(x.action || ''),
          targetId: String(x.targetId || ''),
          note: String(x.note || ''),
          createdAt: x.createdAt?.toMillis?.() ?? Date.now(),
        });
      });
    } catch (err) {
      console.warn('Audit logs fetch skipped:', err);
    }

    try {
      const uSnap = await getDocs(query(collection(db, 'users'), limit(500)));
      uSnap.forEach((d) => {
        const x = d.data();
        users.push({
          uid: d.id,
          studentCode: String(x.studentCode || ''),
          fullName: String(x.fullName || ''),
          email: String(x.email || ''),
          whatsapp: String(x.whatsapp || ''),
          referredByCode: x.referredByCode ? String(x.referredByCode) : undefined,
          role:
            String(x.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()
              ? 'admin'
              : 'student',
          createdAt: x.createdAt?.toMillis?.() ?? Date.now(),
        });
      });
    } catch (err) {
      console.warn('Users fetch skipped:', err);
    }
  }

  return { payments, entitlements, auditLogs, users };
}

function mapCloudQuestion(id: string, x: Record<string, unknown>): Question | null {
  const opts = (x.options || {}) as Record<string, unknown>;
  const subjectId = String(x.subjectId || '') as SubjectId;
  if (!['biology', 'chemistry', 'physics', 'english', 'mathematics'].includes(subjectId)) {
    return null;
  }
  return {
    id,
    subjectId,
    topicId: String(x.topicId || ''),
    subtopic: String(x.subtopic || ''),
    text: String(x.text || ''),
    options: {
      A: String(opts.A || ''),
      B: String(opts.B || ''),
      C: String(opts.C || ''),
      D: String(opts.D || ''),
    },
    correctAnswer: (String(x.correctAnswer || 'A').toUpperCase() as Question['correctAnswer']),
    explanation: String(x.explanation || ''),
    examYear: typeof x.examYear === 'number' ? x.examYear : null,
    sourceType: (String(x.sourceType || 'past_verified') as Question['sourceType']),
    sourceReference: String(x.sourceReference || ''),
    difficulty: (String(x.difficulty || 'medium') as Question['difficulty']),
    imageUrl: x.imageUrl ? String(x.imageUrl) : undefined,
    diagramAddedAt:
      typeof (x.diagramAddedAt as { toMillis?: () => number } | undefined)?.toMillis === 'function'
        ? (x.diagramAddedAt as { toMillis: () => number }).toMillis()
        : typeof x.diagramAddedAt === 'number'
        ? x.diagramAddedAt
        : undefined,
    diagramRequired: typeof x.diagramRequired === 'boolean' ? x.diagramRequired : undefined,
    diagramNote: x.diagramNote ? String(x.diagramNote) : undefined,
    passageId: x.passageId ? String(x.passageId) : undefined,
    status: (String(x.status || 'approved') as Question['status']),
    isFree: Boolean(x.isFree),
    createdAt:
      typeof (x.createdAt as { toMillis?: () => number } | undefined)?.toMillis === 'function'
        ? (x.createdAt as { toMillis: () => number }).toMillis()
        : typeof x.createdAt === 'number'
        ? x.createdAt
        : Date.now(),
  };
}

/**
 * Downloads ALL approved CBT questions and short explanations from Firestore
 * using pagination (no silent 500-doc truncation), scoped to what the user is
 * authorized to read (admin: all, student: free + purchased subjects).
 */
async function fetchPaginatedQuestions(
  constraints: QueryConstraint[],
  maxPages = 10
): Promise<Question[]> {
  const results: Question[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  const PAGE_SIZE = 450;

  for (let page = 0; page < maxPages; page += 1) {
    const q: Query<DocumentData> = cursor
      ? query(collection(db, 'questions'), ...constraints, startAfter(cursor), limit(PAGE_SIZE))
      : query(collection(db, 'questions'), ...constraints, limit(PAGE_SIZE));
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    snap.forEach((d: QueryDocumentSnapshot<DocumentData>) => {
      const mapped = mapCloudQuestion(d.id, d.data() as Record<string, unknown>);
      if (mapped) results.push(mapped);
    });
    if (snap.size < PAGE_SIZE) break;
    cursor = snap.docs[snap.docs.length - 1] || null;
    if (!cursor) break;
  }
  return results;
}

export async function fetchCloudQuestionsForSync(
  activeSubjectIds: SubjectId[],
  isAdmin: boolean
): Promise<Question[]> {
  const merged = new Map<string, Question>();
  const addList = (list: Question[]) => {
    for (const q of list) merged.set(q.id, q);
  };

  if (isAdmin) {
    try {
      addList(await fetchPaginatedQuestions([], 12));
    } catch (err) {
      console.warn('Admin questions sync skipped:', err);
    }
    return Array.from(merged.values());
  }

  // Always pull latest approved free preview questions
  try {
    addList(
      await fetchPaginatedQuestions(
        [where('status', '==', 'approved'), where('isFree', '==', true)],
        3
      )
    );
  } catch (err) {
    console.warn('Free preview questions sync skipped:', err);
  }

  // Pull ALL approved questions for every active purchased subject (no 500 cap!)
  const uniqueSubs = Array.from(new Set(activeSubjectIds));
  await Promise.all(
    uniqueSubs.map(async (sid) => {
      try {
        addList(
          await fetchPaginatedQuestions(
            [where('status', '==', 'approved'), where('subjectId', '==', sid)],
            10
          )
        );
      } catch (err) {
        console.warn(`Purchased ${sid} questions sync skipped:`, err);
      }
    })
  );

  return Array.from(merged.values());
}

// ---------- STUDY GROUPS, VOICE NOTES & LIVE VOICE LESSONS ----------

function toMillis(v: unknown, fallback = Date.now()): number {
  if (typeof (v as { toMillis?: () => number } | undefined)?.toMillis === 'function') {
    return (v as { toMillis: () => number }).toMillis();
  }
  return typeof v === 'number' ? v : fallback;
}

export {
  OFFICIAL_GROUP_ID,
  OFFICIAL_COMPETITION_GROUP_ID,
  OFFICIAL_INTERACTION_GROUP_ID,
  OFFICIAL_GROUP_IDS,
};

function mapStudyGroup(id: string, x: Record<string, unknown>): StudyGroup {
  const isOfficial = Boolean(x.isOfficial || isOfficialStudyGroupId(id));
  const rawCreatorName = String(x.creatorName || 'Student');
  const rawLiveHostName = String(x.liveHostName || '');
  return {
    id,
    name: String(x.name || 'Study Group'),
    subject: (String(x.subject || 'all') as StudyGroupSubject),
    description: String(x.description || ''),
    reason: String(x.reason || ''),
    plannedMembers: Number(x.plannedMembers || 50),
    creatorUid: String(x.creatorUid || ''),
    creatorName: isOfficial ? OFFICIAL_BRAND_NAME : rawCreatorName,
    creatorPhotoUrl: x.creatorPhotoUrl ? String(x.creatorPhotoUrl) : undefined,
    status: (String(x.status || 'pending') as StudyGroupStatus),
    rejectionReason: x.rejectionReason ? String(x.rejectionReason) : undefined,
    isOfficial,
    postMode: (x.postMode === 'announcements' ? 'announcements' : 'open') as StudyGroupPostMode,
    isLive: Boolean(x.isLive),
    liveTitle: String(x.liveTitle || ''),
    liveHostUid: String(x.liveHostUid || ''),
    liveHostName: isOfficial && rawLiveHostName ? OFFICIAL_BRAND_NAME : rawLiveHostName,
    liveHostPhotoUrl: x.liveHostPhotoUrl ? String(x.liveHostPhotoUrl) : undefined,
    maxListeners: Number(x.maxListeners || 200),
    liveStartedAt: typeof x.liveStartedAt === 'number' ? x.liveStartedAt : undefined,
    createdAt: toMillis(x.createdAt),
    updatedAt: toMillis(x.updatedAt),
  };
}

export function subscribeStudyGroups(params: {
  uid?: string | null;
  isAdmin: boolean;
  onUpdate: (groups: StudyGroup[]) => void;
}): () => void {
  const byId = new Map<string, StudyGroup>();
  const emit = () => {
    const list = Array.from(byId.values()).sort((a, b) => {
      if (Boolean(a.isOfficial) !== Boolean(b.isOfficial)) return a.isOfficial ? -1 : 1;
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      if (a.status !== b.status) {
        if (a.status === 'pending') return -1;
        if (b.status === 'pending') return 1;
        if (a.status === 'approved') return -1;
      }
      return b.updatedAt - a.updatedAt;
    });
    params.onUpdate(list);
  };

  if (params.isAdmin) {
    return onSnapshot(
      query(collection(db, 'study_groups'), limit(150)),
      (snap) => {
        byId.clear();
        snap.forEach((d) => byId.set(d.id, mapStudyGroup(d.id, d.data() as Record<string, unknown>)));
        emit();
      },
      (err) => console.warn('Admin study groups listener paused:', err)
    );
  }

  const unsubApproved = onSnapshot(
    query(collection(db, 'study_groups'), where('status', '==', 'approved'), limit(100)),
    (snap) => {
      for (const [k, v] of byId.entries()) {
        if (v.status === 'approved') byId.delete(k);
      }
      snap.forEach((d) => byId.set(d.id, mapStudyGroup(d.id, d.data() as Record<string, unknown>)));
      emit();
    },
    (err) => console.warn('Study groups listener paused:', err)
  );

  let unsubMine = () => {};
  if (params.uid) {
    unsubMine = onSnapshot(
      query(collection(db, 'study_groups'), where('creatorUid', '==', params.uid), limit(25)),
      (snap) => {
        snap.forEach((d) => byId.set(d.id, mapStudyGroup(d.id, d.data() as Record<string, unknown>)));
        emit();
      },
      (err) => console.warn('My study group requests listener paused:', err)
    );
  }

  return () => {
    unsubApproved();
    unsubMine();
  };
}

export async function createStudyGroupRequest(params: {
  id?: string;
  name: string;
  subject: StudyGroupSubject;
  description: string;
  reason: string;
  plannedMembers: number;
  creator: UserProfile;
  autoApproveAsAdmin?: boolean;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const id = params.id || `grp-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const status: StudyGroupStatus = params.autoApproveAsAdmin ? 'approved' : 'pending';
  const payload: Record<string, unknown> = {
    id,
    name: params.name.trim().slice(0, 80),
    subject: params.subject,
    description: params.description.trim().slice(0, 300),
    reason: params.reason.trim().slice(0, 500),
    plannedMembers: Math.max(50, Math.min(5000, Math.round(params.plannedMembers || 50))),
    creatorUid: params.creator.uid,
    creatorName:
      params.autoApproveAsAdmin ||
      params.creator.role === 'admin' ||
      isBootstrappedAdminEmail(params.creator.email, true)
        ? OFFICIAL_BRAND_NAME
        : params.creator.fullName.trim().slice(0, 80) || 'Student',
    status,
    isLive: false,
    liveTitle: '',
    liveHostUid: '',
    liveHostName: '',
    maxListeners: 200,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.creator.photoUrl) {
    payload.creatorPhotoUrl = params.creator.photoUrl.slice(0, 150000);
  }
  try {
    await setDoc(doc(db, 'study_groups', id), payload);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not submit group request.' };
  }
}

export async function adminReviewStudyGroup(params: {
  groupId: string;
  status: 'approved' | 'rejected';
  rejectionReason?: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const patch: Record<string, unknown> = {
      status: params.status,
      updatedAt: serverTimestamp(),
    };
    if (params.status === 'rejected') {
      patch.rejectionReason = (params.rejectionReason || 'Needs more details').trim().slice(0, 300);
      patch.isLive = false;
    } else {
      patch.rejectionReason = '';
    }
    await updateDoc(doc(db, 'study_groups', params.groupId), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not update group status.' };
  }
}

export async function adminDeleteStudyGroup(groupId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await deleteDoc(doc(db, 'study_groups', groupId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not delete group.' };
  }
}

export async function createOfficialStudyGroup(params: {
  owner: UserProfile;
  postMode?: StudyGroupPostMode;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const id = OFFICIAL_GROUP_ID;
  const mode: StudyGroupPostMode = params.postMode || 'announcements';
  const payload: Record<string, unknown> = {
    id,
    name: 'TopicEdge UTME',
    subject: 'all',
    description:
      'Official TopicEdge UTME updates, new past question alerts, mock exam schedules, referral bonus announcements, and student support notices.',
    reason:
      'Official verified community hub operated by the TopicEdge UTME owner for platform announcements, exam tips, and student updates.',
    plannedMembers: 5000,
    creatorUid: params.owner.uid,
    creatorName: OFFICIAL_BRAND_NAME,
    status: 'approved',
    isOfficial: true,
    postMode: mode,
    isLive: false,
    liveTitle: '',
    liveHostUid: '',
    liveHostName: '',
    maxListeners: 200,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.owner.photoUrl) {
    payload.creatorPhotoUrl = params.owner.photoUrl.slice(0, 150000);
  }
  try {
    await setDoc(doc(db, 'study_groups', id), payload);
    await setDoc(doc(db, 'study_groups', id, 'members', params.owner.uid), {
      uid: params.owner.uid,
      name: OFFICIAL_BRAND_NAME,
      role: 'host',
      status: 'approved',
      ...(params.owner.photoUrl ? { photoUrl: params.owner.photoUrl.slice(0, 150000) } : {}),
      joinedAt: serverTimestamp(),
    });
    return { ok: true, id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not create official TopicEdge UTME group.',
    };
  }
}

export async function setStudyGroupPostMode(params: {
  groupId: string;
  postMode: StudyGroupPostMode;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    await updateDoc(doc(db, 'study_groups', params.groupId), {
      postMode: params.postMode,
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not update group posting mode.',
    };
  }
}

export async function setStudyGroupLiveState(params: {
  groupId: string;
  isLive: boolean;
  liveTitle: string;
  host: UserProfile;
  isOfficialHost?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const showOfficialName =
    Boolean(params.isOfficialHost) ||
    params.host.role === 'admin' ||
    isBootstrappedAdminEmail(params.host.email, true);
  try {
    const patch: Record<string, unknown> = {
      isLive: params.isLive,
      liveTitle: params.isLive ? (params.liveTitle.trim().slice(0, 120) || 'Live JAMB Voice Lesson') : '',
      liveHostUid: params.isLive ? params.host.uid : '',
      liveHostName: params.isLive
        ? showOfficialName
          ? OFFICIAL_BRAND_NAME
          : params.host.fullName.trim().slice(0, 80)
        : '',
      updatedAt: serverTimestamp(),
    };
    if (params.isLive) {
      patch.liveStartedAt = Date.now();
      if (params.host.photoUrl) {
        patch.liveHostPhotoUrl = params.host.photoUrl.slice(0, 150000);
      }
    }
    await updateDoc(doc(db, 'study_groups', params.groupId), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not update live room.' };
  }
}

export async function fetchApprovedMemberCount(groupId: string): Promise<number> {
  try {
    const q = query(
      collection(db, 'study_groups', groupId, 'members'),
      where('status', '==', 'approved')
    );
    const snap = await getCountFromServer(q);
    return Number(snap.data().count || 0);
  } catch {
    return 0;
  }
}

export function subscribeGroupMembers(
  groupId: string,
  onUpdate: (members: GroupMember[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'study_groups', groupId, 'members'), limit(350)),
    (snap) => {
      const list: GroupMember[] = [];
      snap.forEach((d) => {
        const x = d.data();
        const rawStatus = String(x.status || 'approved');
        const status: GroupMember['status'] =
          rawStatus === 'pending' || rawStatus === 'removed' ? rawStatus : 'approved';
        list.push({
          uid: String(x.uid || d.id),
          name: String(x.name || 'Student'),
          photoUrl: x.photoUrl ? String(x.photoUrl) : undefined,
          role: x.role === 'host' ? 'host' : 'member',
          status,
          addedByUid: x.addedByUid ? String(x.addedByUid) : undefined,
          addedByName: x.addedByName ? String(x.addedByName) : undefined,
          joinedAt: toMillis(x.joinedAt),
        });
      });
      list.sort((a, b) => {
        const order = { host: 0, member: 1 };
        if (a.role !== b.role) return order[a.role] - order[b.role];
        return a.joinedAt - b.joinedAt;
      });
      onUpdate(list);
    },
    (err) => console.warn('Group members listener paused:', err)
  );
}

export async function joinStudyGroup(params: {
  groupId: string;
  user: UserProfile;
  asHost?: boolean;
  approveDirectly?: boolean;
  asOfficial?: boolean;
  invitedBy?: { uid: string; name: string };
}): Promise<{ ok: boolean; status?: GroupMember['status']; error?: string }> {
  const showOfficialName =
    Boolean(params.asOfficial) ||
    params.user.role === 'admin' ||
    isBootstrappedAdminEmail(params.user.email, true);
  try {
    const memberStatus: GroupMember['status'] =
      params.asHost || params.approveDirectly ? 'approved' : 'pending';
    const payload: Record<string, unknown> = {
      uid: params.user.uid,
      name: showOfficialName
        ? OFFICIAL_BRAND_NAME
        : params.user.fullName.trim().slice(0, 80) || 'Student',
      role: params.asHost ? 'host' : 'member',
      status: memberStatus,
      joinedAt: serverTimestamp(),
    };
    if (params.user.photoUrl) {
      payload.photoUrl = params.user.photoUrl.slice(0, 150000);
    }
    if (params.invitedBy) {
      payload.addedByUid = params.invitedBy.uid.slice(0, 128);
      payload.addedByName = params.invitedBy.name.trim().slice(0, 80);
    }
    await setDoc(doc(db, 'study_groups', params.groupId, 'members', params.user.uid), payload);
    return { ok: true, status: memberStatus };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not join group.' };
  }
}

export async function updateGroupMemberStatus(params: {
  groupId: string;
  memberUid: string;
  status: GroupMember['status'];
}): Promise<{ ok: boolean; error?: string }> {
  try {
    await updateDoc(doc(db, 'study_groups', params.groupId, 'members', params.memberUid), {
      status: params.status,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not update member status.' };
  }
}

export async function leaveStudyGroup(groupId: string, uid: string): Promise<void> {
  await deleteDoc(doc(db, 'study_groups', groupId, 'members', uid)).catch(() => {});
}

export function subscribeGroupMessages(
  groupId: string,
  onUpdate: (messages: GroupMessage[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'study_groups', groupId, 'messages'), orderBy('createdAt', 'desc'), limit(80)),
    (snap) => {
      const list: GroupMessage[] = [];
      snap.forEach((d) => {
        const x = d.data();
        list.push({
          id: String(x.id || d.id),
          groupId: String(x.groupId || groupId),
          senderUid: String(x.senderUid || ''),
          senderName: x.senderIsOfficial ? OFFICIAL_BRAND_NAME : String(x.senderName || 'Student'),
          senderPhotoUrl: x.senderPhotoUrl ? String(x.senderPhotoUrl) : undefined,
          senderIsHost: Boolean(x.senderIsHost),
          senderIsOfficial: Boolean(x.senderIsOfficial),
          type: x.type === 'voice' ? 'voice' : 'text',
          text: String(x.text || ''),
          audioUrl: x.audioUrl ? String(x.audioUrl) : undefined,
          audioDurationSec: typeof x.audioDurationSec === 'number' ? x.audioDurationSec : undefined,
          createdAt: toMillis(x.createdAt),
        });
      });
      list.reverse();
      onUpdate(list);
    },
    (err) => console.warn('Group messages listener paused:', err)
  );
}

export async function sendGroupMessage(params: {
  groupId: string;
  sender: UserProfile;
  senderIsHost: boolean;
  senderIsOfficial?: boolean;
  type: 'text' | 'voice';
  text: string;
  audioUrl?: string;
  audioDurationSec?: number;
}): Promise<{ ok: boolean; error?: string }> {
  const id = `msg-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const isOfficial = Boolean(params.senderIsOfficial);
  const payload: Record<string, unknown> = {
    id,
    groupId: params.groupId,
    senderUid: params.sender.uid,
    senderName: isOfficial
      ? OFFICIAL_BRAND_NAME
      : params.sender.fullName.trim().slice(0, 80) || 'Student',
    senderIsHost: params.senderIsHost,
    senderIsOfficial: isOfficial,
    type: params.type,
    text: params.text.trim().slice(0, 1200),
    createdAt: serverTimestamp(),
  };
  if (params.sender.photoUrl) {
    payload.senderPhotoUrl = params.sender.photoUrl.slice(0, 150000);
  }
  if (params.type === 'voice' && params.audioUrl) {
    payload.audioUrl = params.audioUrl.slice(0, 450000);
    payload.audioDurationSec = Math.max(0, Math.min(180, Math.round(params.audioDurationSec || 0)));
  }
  try {
    await setDoc(doc(db, 'study_groups', params.groupId, 'messages', id), payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Message could not be sent.' };
  }
}

export async function deleteGroupMessage(groupId: string, messageId: string): Promise<void> {
  await deleteDoc(doc(db, 'study_groups', groupId, 'messages', messageId)).catch(() => {});
}

export function subscribeVoiceParticipants(
  groupId: string,
  onUpdate: (participants: VoiceParticipant[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'study_groups', groupId, 'voice_participants'), limit(205)),
    (snap) => {
      const list: VoiceParticipant[] = [];
      snap.forEach((d) => {
        const x = d.data();
        list.push({
          uid: String(x.uid || d.id),
          name: String(x.name || 'Student'),
          photoUrl: x.photoUrl ? String(x.photoUrl) : undefined,
          isHost: Boolean(x.isHost),
          joinedAt: toMillis(x.joinedAt),
        });
      });
      list.sort((a, b) => (a.isHost === b.isHost ? a.joinedAt - b.joinedAt : a.isHost ? -1 : 1));
      onUpdate(list);
    },
    (err) => console.warn('Voice participants listener paused:', err)
  );
}

export async function joinVoiceParticipant(params: {
  groupId: string;
  user: UserProfile;
  isHost: boolean;
  isOfficial?: boolean;
}): Promise<void> {
  const showOfficialName =
    Boolean(params.isOfficial) ||
    params.user.role === 'admin' ||
    isBootstrappedAdminEmail(params.user.email, true);
  const payload: Record<string, unknown> = {
    uid: params.user.uid,
    name: showOfficialName
      ? OFFICIAL_BRAND_NAME
      : params.user.fullName.trim().slice(0, 80) || 'Student',
    isHost: params.isHost,
    joinedAt: serverTimestamp(),
  };
  if (params.user.photoUrl) {
    payload.photoUrl = params.user.photoUrl.slice(0, 150000);
  }
  await setDoc(doc(db, 'study_groups', params.groupId, 'voice_participants', params.user.uid), payload).catch(
    () => {}
  );
}

export async function leaveVoiceParticipant(groupId: string, uid: string): Promise<void> {
  await deleteDoc(doc(db, 'study_groups', groupId, 'voice_participants', uid)).catch(() => {});
}

// ---------- WHATSAPP-STYLE READ RECEIPTS (seen ticks + viewers list) ----------

export function subscribeGroupReadStates(
  groupId: string,
  onUpdate: (states: GroupReadState[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'study_groups', groupId, 'read_state'), limit(250)),
    (snap) => {
      const list: GroupReadState[] = [];
      snap.forEach((d) => {
        const x = d.data();
        const isOff = Boolean(x.isOfficial);
        list.push({
          uid: String(x.uid || d.id),
          name: isOff ? OFFICIAL_BRAND_NAME : String(x.name || 'Student'),
          photoUrl: x.photoUrl ? String(x.photoUrl) : undefined,
          isOfficial: isOff,
          lastSeenAt: toMillis(x.lastSeenAt, 0),
        });
      });
      list.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
      onUpdate(list);
    },
    (err) => console.warn('Group read state listener paused:', err)
  );
}

export async function markGroupMessagesSeen(params: {
  groupId: string;
  user: UserProfile;
  isOfficial?: boolean;
}): Promise<void> {
  const showOfficial = Boolean(params.isOfficial);
  const payload: Record<string, unknown> = {
    uid: params.user.uid,
    name: showOfficial
      ? OFFICIAL_BRAND_NAME
      : params.user.fullName.trim().slice(0, 80) || 'Student',
    isOfficial: showOfficial,
    lastSeenAt: serverTimestamp(),
  };
  if (params.user.photoUrl) {
    payload.photoUrl = params.user.photoUrl.slice(0, 150000);
  }
  await setDoc(
    doc(db, 'study_groups', params.groupId, 'read_state', params.user.uid),
    payload
  ).catch(() => {});
}

// ---------- OFFICIAL TOPICEDGE COMPETITION GROUP & WEEKLY ROUNDS ----------

export async function createOfficialCompetitionGroup(params: {
  owner: UserProfile;
  postMode?: StudyGroupPostMode;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const id = OFFICIAL_COMPETITION_GROUP_ID;
  const mode: StudyGroupPostMode = params.postMode || 'open';
  const payload: Record<string, unknown> = {
    id,
    name: OFFICIAL_COMPETITION_GROUP_NAME,
    subject: 'all',
    description:
      'Official weekly Saturday UTME competition hub! 100 questions in 66m 40s (English 40 + 3×20, 40s per question, scored /400), live leaderboard, and ₦200 airtime for the weekly #1 champion.',
    reason:
      'Official verified national-style UTME competition community operated by TopicEdge UTME for weekly Saturday contests, leaderboards, and winner rewards.',
    plannedMembers: 5000,
    creatorUid: params.owner.uid,
    creatorName: OFFICIAL_BRAND_NAME,
    status: 'approved',
    isOfficial: true,
    postMode: mode,
    isLive: false,
    liveTitle: '',
    liveHostUid: '',
    liveHostName: '',
    maxListeners: 200,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.owner.photoUrl) {
    payload.creatorPhotoUrl = params.owner.photoUrl.slice(0, 150000);
  }
  try {
    await setDoc(doc(db, 'study_groups', id), payload, { merge: true });
    await setDoc(doc(db, 'study_groups', id, 'members', params.owner.uid), {
      uid: params.owner.uid,
      name: OFFICIAL_BRAND_NAME,
      role: 'host',
      status: 'approved',
      ...(params.owner.photoUrl ? { photoUrl: params.owner.photoUrl.slice(0, 150000) } : {}),
      joinedAt: serverTimestamp(),
    });
    return { ok: true, id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not create TopicEdge Competition group.',
    };
  }
}

export async function createOfficialInteractionGroup(params: {
  owner: UserProfile;
  postMode?: StudyGroupPostMode;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const id = OFFICIAL_INTERACTION_GROUP_ID;
  const mode: StudyGroupPostMode = params.postMode || 'open';
  const payload: Record<string, unknown> = {
    id,
    name: OFFICIAL_INTERACTION_GROUP_NAME,
    subject: 'all',
    description:
      'Open community lounge for EVERY TopicEdge student from different schools! Meet fellow candidates, talk together, ask questions, and share study tips, voice notes, photos, and PDF books.',
    reason:
      'Official open interaction lounge operated by TopicEdge UTME so students from different schools can connect, talk, and help each other prepare for UTME.',
    plannedMembers: 5000,
    creatorUid: params.owner.uid,
    creatorName: OFFICIAL_BRAND_NAME,
    status: 'approved',
    isOfficial: true,
    postMode: mode,
    isLive: false,
    liveTitle: '',
    liveHostUid: '',
    liveHostName: '',
    maxListeners: 200,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.owner.photoUrl) {
    payload.creatorPhotoUrl = params.owner.photoUrl.slice(0, 150000);
  }
  try {
    await setDoc(doc(db, 'study_groups', id), payload, { merge: true });
    await setDoc(doc(db, 'study_groups', id, 'members', params.owner.uid), {
      uid: params.owner.uid,
      name: OFFICIAL_BRAND_NAME,
      role: 'host',
      status: 'approved',
      ...(params.owner.photoUrl ? { photoUrl: params.owner.photoUrl.slice(0, 150000) } : {}),
      joinedAt: serverTimestamp(),
    });
    return { ok: true, id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not create TopicEdge Interaction group.',
    };
  }
}

/**
 * Auto-joins a registered/signed-in student into all 3 official TopicEdge hubs
 * (TopicEdge UTME, TopicEdge Competition, TopicEdge Interaction) with approved status,
 * without overwriting an existing ban/removed record.
 */
export async function autoJoinOfficialGroupsCloud(
  user: UserProfile,
  isAdmin = false
): Promise<void> {
  if (!user?.uid) return;
  const displayName = isAdmin
    ? OFFICIAL_BRAND_NAME
    : user.fullName.trim().slice(0, 80) || 'Student';
  for (const groupId of OFFICIAL_GROUP_IDS) {
    try {
      const gSnap = await getDoc(doc(db, 'study_groups', groupId));
      if (!gSnap.exists() || gSnap.data()?.status !== 'approved') continue;
      const mRef = doc(db, 'study_groups', groupId, 'members', user.uid);
      const mSnap = await getDoc(mRef);
      if (mSnap.exists()) continue;
      const payload: Record<string, unknown> = {
        uid: user.uid,
        name: displayName,
        role: isAdmin ? 'host' : 'member',
        status: 'approved',
        joinedAt: serverTimestamp(),
      };
      if (user.photoUrl) {
        payload.photoUrl = user.photoUrl.slice(0, 150000);
      }
      await setDoc(mRef, payload);
    } catch {
      // Non-blocking: rules or offline state may skip individual auto-join
    }
  }
}

function mapCompetitionRound(id: string, x: Record<string, unknown>): CompetitionRound {
  const rawPool = Array.isArray(x.subjectPool) ? x.subjectPool : [];
  const subjectPool: CompetitionQuestion[] = rawPool
    .map((item) => {
      const q = item as Record<string, unknown>;
      const opts = (q.options || {}) as Record<string, unknown>;
      const subj = String(q.subjectId || '') as SubjectId;
      if (!['biology', 'chemistry', 'physics', 'english', 'mathematics'].includes(subj)) {
        return null;
      }
      return {
        id: String(q.id || ''),
        subjectId: subj,
        text: String(q.text || ''),
        options: {
          A: String(opts.A || ''),
          B: String(opts.B || ''),
          C: String(opts.C || ''),
          D: String(opts.D || ''),
        },
        correctAnswer: (String(q.correctAnswer || 'A').toUpperCase() as CompetitionQuestion['correctAnswer']),
        explanation: String(q.explanation || ''),
        sourceType: (q.sourceType === 'ai_tough' ? 'ai_tough' : 'past_verified') as CompetitionQuestion['sourceType'],
        examYear: typeof q.examYear === 'number' ? q.examYear : null,
      };
    })
    .filter((q): q is CompetitionQuestion => Boolean(q && q.id && q.text));

  let winner: CompetitionWinner | null = null;
  if (x.winner && typeof x.winner === 'object') {
    const w = x.winner as Record<string, unknown>;
    if (w.uid && w.name) {
      winner = {
        uid: String(w.uid),
        name: String(w.name),
        photoUrl: w.photoUrl ? String(w.photoUrl) : undefined,
        phoneMasked: String(w.phoneMasked || 'Hidden'),
        scoreOver400: Number(w.scoreOver400 || 0),
        correct: Number(w.correct || 0),
        total: Number(w.total || 100),
        timeUsedSec: Number(w.timeUsedSec || 0),
        voiceUrl: w.voiceUrl ? String(w.voiceUrl) : undefined,
        voiceTranscript: w.voiceTranscript ? String(w.voiceTranscript) : undefined,
        voiceDurationSec: typeof w.voiceDurationSec === 'number' ? w.voiceDurationSec : undefined,
        airtimeStatus: w.airtimeStatus === 'paid' ? 'paid' : 'pending',
        crownedAt: toMillis(w.crownedAt),
        paidAt: typeof w.paidAt === 'number' ? w.paidAt : undefined,
      };
    }
  }

  return {
    id,
    title: String(x.title || 'Saturday UTME Competition'),
    weekLabel: String(x.weekLabel || ''),
    status: (['scheduled', 'active', 'closed'].includes(String(x.status))
      ? String(x.status)
      : 'active') as CompetitionStatus,
    durationMinutes: Number(x.durationMinutes || 67),
    totalQuestions: Number(x.totalQuestions || 100),
    englishCount: Number(x.englishCount || 40),
    prizeNaira: Number(x.prizeNaira || 200),
    startsAt: typeof x.startsAt === 'number' ? x.startsAt : Date.now(),
    endsAt: typeof x.endsAt === 'number' ? x.endsAt : Date.now() + 24 * 60 * 60 * 1000,
    subjectPool,
    winner,
    createdAt: toMillis(x.createdAt),
    updatedAt: toMillis(x.updatedAt),
  };
}

export function subscribeCompetitionRounds(
  onUpdate: (rounds: CompetitionRound[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'weekly_competitions'), orderBy('createdAt', 'desc'), limit(10)),
    (snap) => {
      const list: CompetitionRound[] = [];
      snap.forEach((d) =>
        list.push(mapCompetitionRound(d.id, d.data() as Record<string, unknown>))
      );
      onUpdate(list);
    },
    (err) => console.warn('Competition rounds listener paused:', err)
  );
}

export async function saveCompetitionRound(round: {
  id: string;
  title: string;
  weekLabel: string;
  status: CompetitionStatus;
  durationMinutes: number;
  totalQuestions: number;
  englishCount: number;
  prizeNaira: number;
  startsAt: number;
  endsAt: number;
  subjectPool: CompetitionQuestion[];
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const cleanPool = round.subjectPool.map((q) => ({
      id: q.id,
      subjectId: q.subjectId,
      text: q.text.slice(0, 1200),
      options: {
        A: q.options.A.slice(0, 300),
        B: q.options.B.slice(0, 300),
        C: q.options.C.slice(0, 300),
        D: q.options.D.slice(0, 300),
      },
      correctAnswer: q.correctAnswer,
      explanation: q.explanation.slice(0, 800),
      sourceType: q.sourceType,
      examYear: q.examYear,
    }));
    await setDoc(doc(db, 'weekly_competitions', round.id), {
      id: round.id,
      title: round.title.slice(0, 100),
      weekLabel: round.weekLabel.slice(0, 80),
      status: round.status,
      durationMinutes: round.durationMinutes,
      totalQuestions: round.totalQuestions,
      englishCount: round.englishCount,
      prizeNaira: round.prizeNaira,
      startsAt: round.startsAt,
      endsAt: round.endsAt,
      subjectPool: cleanPool,
      winner: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not publish weekly competition round.',
    };
  }
}

export async function updateCompetitionStatus(
  roundId: string,
  status: CompetitionStatus
): Promise<{ ok: boolean; error?: string }> {
  try {
    await updateDoc(doc(db, 'weekly_competitions', roundId), {
      status,
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not update competition status.',
    };
  }
}

export async function updateCompetitionWinner(
  roundId: string,
  winner: CompetitionWinner,
  closeRound = true
): Promise<{ ok: boolean; error?: string }> {
  try {
    const cleanWinner = Object.fromEntries(
      Object.entries(winner).filter(([, v]) => v !== undefined)
    );
    await updateDoc(doc(db, 'weekly_competitions', roundId), {
      winner: cleanWinner,
      ...(closeRound ? { status: 'closed' } : {}),
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not save competition winner.',
    };
  }
}

export async function markCompetitionPrizePaid(
  roundId: string,
  currentWinner: CompetitionWinner
): Promise<{ ok: boolean; error?: string }> {
  return updateCompetitionWinner(
    roundId,
    { ...currentWinner, airtimeStatus: 'paid', paidAt: Date.now() },
    false
  );
}

export function subscribeCompetitionEntries(
  roundId: string,
  onUpdate: (entries: CompetitionEntry[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'weekly_competitions', roundId, 'entries'), limit(200)),
    (snap) => {
      const list: CompetitionEntry[] = [];
      snap.forEach((d) => {
        const x = d.data() as Record<string, unknown>;
        list.push({
          uid: String(x.uid || d.id),
          studentName: String(x.studentName || 'Student'),
          studentPhotoUrl: x.studentPhotoUrl ? String(x.studentPhotoUrl) : undefined,
          phoneMasked: String(x.phoneMasked || 'Hidden'),
          selectedSubjects: Array.isArray(x.selectedSubjects)
            ? (x.selectedSubjects as SubjectId[]).slice(0, 4)
            : [],
          scoreOver400: Number(x.scoreOver400 || 0),
          correct: Number(x.correct || 0),
          wrong: Number(x.wrong || 0),
          unanswered: Number(x.unanswered || 0),
          total: Number(x.total || 100),
          timeUsedSec: Number(x.timeUsedSec || 0),
          subjectScores: (x.subjectScores || {}) as CompetitionEntry['subjectScores'],
          submittedAt: toMillis(x.submittedAt),
        });
      });
      list.sort((a, b) => {
        if (b.scoreOver400 !== a.scoreOver400) return b.scoreOver400 - a.scoreOver400;
        if (a.timeUsedSec !== b.timeUsedSec) return a.timeUsedSec - b.timeUsedSec;
        return a.submittedAt - b.submittedAt;
      });
      onUpdate(list);
    },
    (err) => console.warn('Competition leaderboard listener paused:', err)
  );
}

export async function submitCompetitionEntry(
  roundId: string,
  entry: Omit<CompetitionEntry, 'submittedAt'>
): Promise<{ ok: boolean; error?: string }> {
  const payload: Record<string, unknown> = {
    uid: entry.uid,
    studentName: entry.studentName.trim().slice(0, 80) || 'Student',
    phoneMasked: entry.phoneMasked.slice(0, 32),
    selectedSubjects: entry.selectedSubjects.slice(0, 4),
    scoreOver400: Math.max(0, Math.min(400, Math.round(entry.scoreOver400))),
    correct: Math.max(0, Math.round(entry.correct)),
    wrong: Math.max(0, Math.round(entry.wrong)),
    unanswered: Math.max(0, Math.round(entry.unanswered)),
    total: Math.max(1, Math.min(100, Math.round(entry.total))),
    timeUsedSec: Math.max(0, Math.min(4200, Math.round(entry.timeUsedSec))),
    subjectScores: entry.subjectScores,
    submittedAt: serverTimestamp(),
  };
  if (entry.studentPhotoUrl) {
    payload.studentPhotoUrl = entry.studentPhotoUrl.slice(0, 150000);
  }
  try {
    await setDoc(doc(db, 'weekly_competitions', roundId, 'entries', entry.uid), payload);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not submit your competition score.',
    };
  }
}


