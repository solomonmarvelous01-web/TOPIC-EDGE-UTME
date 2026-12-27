import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Download,
  FileUp,
  History,
  Info,
  Lock,
  Receipt,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { PaymentRecord, SubjectId, SubjectMeta, UserProfile } from '../types';
import {
  BANK_DETAILS,
  BUNDLE_PRICE_NAIRA,
  PAYMENT_WARNING_TEXT,
  REQUIRED_BUNDLE_SUBJECTS,
  buildBundleNarration,
  formatAccessDetail,
  formatAccessLabel,
  formatNaira,
  getPaymentSubjectIds,
  getRemainingCountdown,
} from '../utils/topicEdgeLogic';
import { getAuthIdToken } from '../lib/firebase';
import {
  isSupabaseConfigured,
  supabaseGetValidAccessToken,
  supabaseLogActivity,
  supabaseUploadStorageFile,
} from '../lib/supabase';
import { WhatsAppButton } from './WhatsAppButton';
import { PaymentReceiptModal } from './PaymentReceiptModal';
import { downloadPaymentReceiptPng } from '../utils/paymentReceipt';

interface PaymentFlowProps {
  mode: 'instructions' | 'submit-proof' | 'history';
  subjects: SubjectMeta[];
  selectedSubjectId: SubjectId;
  unlockedSubjectIds?: SubjectId[];
  onSelectSubject: (id: SubjectId) => void;
  user: UserProfile | null;
  payments: PaymentRecord[];
  onCreatePaymentIntent: (subjectIds: SubjectId | SubjectId[]) => Promise<PaymentRecord>;
  onSubmitProof: (params: {
    paymentId: string;
    senderAccountName: string;
    studentEmail: string;
    transactionRef: string;
    narration: string;
    studentWhatsapp: string;
    proofUrl: string;
    proofFileName: string;
  }) => Promise<void>;
  onNavigateMode: (mode: 'instructions' | 'submit-proof' | 'history') => void;
  onRequireLogin: () => void;
  onOpenSubject?: (id: SubjectId) => void;
  onGoToDashboard?: () => void;
  isCloudSignedIn?: boolean;
}

export function PaymentFlow({
  mode,
  subjects,
  selectedSubjectId,
  unlockedSubjectIds = [],
  onSelectSubject,
  user,
  payments,
  onCreatePaymentIntent,
  onSubmitProof,
  onNavigateMode,
  onRequireLogin,
  onOpenSubject,
  onGoToDashboard,
  isCloudSignedIn = true,
}: PaymentFlowProps) {
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());
  const [previewExpiresAtMs, setPreviewExpiresAtMs] = useState<number>(
    () => Date.now() + BANK_DETAILS.paymentWindowMinutes * 60 * 1000
  );
  const buildDefaultFour = (preferred: SubjectId): SubjectId[] => {
    const bioCombo: SubjectId[] = ['biology', 'chemistry', 'physics', 'english'];
    const mathCombo: SubjectId[] = ['mathematics', 'chemistry', 'physics', 'english'];
    return preferred === 'mathematics' ? mathCombo : bioCombo;
  };
  const [bundleSubjectIds, setBundleSubjectIds] = useState<SubjectId[]>(() =>
    buildDefaultFour(selectedSubjectId)
  );
  const [bundleLimitMsg, setBundleLimitMsg] = useState('');
  const [activePayment, setActivePayment] = useState<PaymentRecord | null>(null);
  const [showTransferDetails, setShowTransferDetails] = useState(false);
  const [startingPayment, setStartingPayment] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [senderName, setSenderName] = useState(user?.fullName || '');
  const [accountEmail, setAccountEmail] = useState(user?.email || '');
  const [txRef, setTxRef] = useState('');
  const [whatsapp, setWhatsapp] = useState(user?.whatsapp || '');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [receiptModal, setReceiptModal] = useState<PaymentRecord | null>(null);

  const latestApprovedPayment =
    payments
      .filter((p) => p.status === 'approved')
      .sort((a, b) => (b.reviewedAt || b.createdAt) - (a.reviewedAt || a.createdAt))[0] || null;

  useEffect(() => {
    setAccountEmail(user?.email || '');
    setSenderName(user?.fullName || '');
    setWhatsapp(user?.whatsapp || '');
  }, [user?.uid, user?.email, user?.fullName, user?.whatsapp]);

  useEffect(() => {
    setBundleSubjectIds((prev) => {
      if (prev.length === REQUIRED_BUNDLE_SUBJECTS && prev.includes(selectedSubjectId)) {
        return prev;
      }
      return buildDefaultFour(selectedSubjectId);
    });
    setBundleLimitMsg('');
  }, [selectedSubjectId]);

  const effectiveIds = activePayment && showTransferDetails
    ? getPaymentSubjectIds(activePayment)
    : bundleSubjectIds.length > 0
    ? bundleSubjectIds
    : buildDefaultFour(selectedSubjectId);

  const selectedSubjectsMeta = effectiveIds
    .map((id) => subjects.find((s) => s.id === id))
    .filter(Boolean) as SubjectMeta[];
  const subject = selectedSubjectsMeta[0] || subjects[0];
  const combinedLabel = selectedSubjectsMeta.map((s) => s.name).join(', ');
  const combinedTotal = BUNDLE_PRICE_NAIRA;
  const hasExactFour = bundleSubjectIds.length === REQUIRED_BUNDLE_SUBJECTS;
  const unlockedCountInSelection = bundleSubjectIds.filter((id) =>
    unlockedSubjectIds.includes(id)
  ).length;
  const allSelectedUnlocked =
    hasExactFour && unlockedCountInSelection === REQUIRED_BUNDLE_SUBJECTS;
  const allUnlockedSubjects = subjects.filter((s) => unlockedSubjectIds.includes(s.id));
  const narration = activePayment
    ? activePayment.narration
    : buildBundleNarration(
        selectedSubjectsMeta.map((s) => s.shortName),
        user?.studentCode || 'GUEST-ID'
      );

  const toggleBundleSubject = (id: SubjectId) => {
    setBundleLimitMsg('');
    setBundleSubjectIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= REQUIRED_BUNDLE_SUBJECTS) {
        setBundleLimitMsg(
          `You can only pick ${REQUIRED_BUNDLE_SUBJECTS} subjects for the ${formatNaira(
            BUNDLE_PRICE_NAIRA
          )} JAMB pack. Uncheck one subject to swap it.`
        );
        return prev;
      }
      return [...prev, id];
    });
  };

  const applyPreset = (ids: SubjectId[]) => {
    setBundleLimitMsg('');
    setBundleSubjectIds(ids.slice(0, REQUIRED_BUNDLE_SUBJECTS));
  };

  // Sync authoritative server timestamp for 30-minute countdown
  useEffect(() => {
    fetch('/api/server-time')
      .then((r) => r.json())
      .then((d) => {
        if (typeof d.serverTimeMs === 'number') {
          const offset = d.serverTimeMs - Date.now();
          setServerOffsetMs(offset);
          setNowMs(d.serverTimeMs);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now() + serverOffsetMs), 1000);
    return () => window.clearInterval(id);
  }, [serverOffsetMs]);

  useEffect(() => {
    const targetKey = [...bundleSubjectIds].sort().join(',');
    const existing = payments.find((p) => {
      if (p.status !== 'awaiting_payment' || p.expiresAt <= Date.now()) return false;
      const pKey = [...getPaymentSubjectIds(p)].sort().join(',');
      return pKey === targetKey;
    });
    if (existing) {
      setActivePayment(existing);
    } else {
      setActivePayment(null);
      setPreviewExpiresAtMs(Date.now() + serverOffsetMs + BANK_DETAILS.paymentWindowMinutes * 60 * 1000);
    }
  }, [payments, bundleSubjectIds, serverOffsetMs]);

  const copyText = (value: string, key: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedField(key);
    window.setTimeout(() => setCopiedField(null), 1800);
  };

  const handleFileChange = (file: File | null) => {
    setFeedback(null);
    if (!file) {
      setProofFile(null);
      setProofPreview('');
      return;
    }
    const lowerName = (file.name || '').toLowerCase();
    const mimeOk = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'].includes(
      (file.type || '').toLowerCase()
    );
    const extOk = /\.(jpe?g|png|webp)$/i.test(lowerName);
    if (!mimeOk && !extOk) {
      setFeedback({ type: 'err', msg: 'Only JPG, JPEG, PNG, or WebP screenshots are accepted.' });
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setFeedback({ type: 'err', msg: 'Screenshot must be 12 MB or smaller.' });
      return;
    }
    setProofFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl) return;
      // Auto-compress large screenshots in the browser so uploads always succeed on mobile networks
      if (rawDataUrl.length <= 900_000) {
        setProofPreview(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1400;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setProofPreview(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const compressed = canvas.toDataURL('image/jpeg', 0.78);
          setProofPreview(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
        } catch {
          setProofPreview(rawDataUrl);
        }
      };
      img.onerror = () => setProofPreview(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleMakePayment = async () => {
    if (bundleSubjectIds.length !== REQUIRED_BUNDLE_SUBJECTS) {
      setBundleLimitMsg(
        `Please select exactly ${REQUIRED_BUNDLE_SUBJECTS} subjects to unlock for ${formatNaira(
          BUNDLE_PRICE_NAIRA
        )}.`
      );
      return;
    }
    setFeedback(null);
    setStartingPayment(true);
    try {
      const targetKey = [...bundleSubjectIds].sort().join(',');
      const existing = payments.find((p) => {
        if (p.status !== 'awaiting_payment' || p.expiresAt <= Date.now()) return false;
        return [...getPaymentSubjectIds(p)].sort().join(',') === targetKey;
      });
      if (existing) {
        setActivePayment(existing);
      } else {
        const created = await onCreatePaymentIntent(bundleSubjectIds);
        setActivePayment(created);
        setPreviewExpiresAtMs(created.expiresAt);
      }
      setShowTransferDetails(true);
    } finally {
      setStartingPayment(false);
    }
  };

  const handleProceedToProof = () => {
    onNavigateMode('submit-proof');
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!senderName.trim()) {
      setFeedback({ type: 'err', msg: 'Please enter the exact bank account name used for the transfer.' });
      return;
    }
    const cleanedEmail = accountEmail.trim().toLowerCase();
    if (!cleanedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setFeedback({
        type: 'err',
        msg: 'Please enter the exact valid email address you used to open your TopicEdge account.',
      });
      return;
    }
    if (!proofPreview || !proofFile) {
      setFeedback({ type: 'err', msg: 'Please attach a JPG or PNG screenshot of your bank transfer receipt.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      let target = activePayment;
      if (!target) {
        target = await onCreatePaymentIntent(bundleSubjectIds);
        setActivePayment(target);
      }

      let uploadedProofUrl = '';
      let uploadedFileName = proofFile.name || `receipt-${target.id}.jpg`;

      // Prefer Supabase Storage when configured (works seamlessly for Supabase-authenticated students)
      if (isSupabaseConfigured) {
        await supabaseGetValidAccessToken();
        const sbUpload = await supabaseUploadStorageFile({
          bucket: 'payment-proofs',
          file: proofFile,
          fileName: uploadedFileName,
          folder: user?.uid || cleanedEmail.replace(/[^a-z0-9]/g, '_') || 'guest',
          contentType: proofFile.type || 'image/jpeg',
        });
        if (sbUpload.ok && sbUpload.url) {
          uploadedProofUrl = sbUpload.url;
          uploadedFileName = sbUpload.path || uploadedFileName;
        }
      }

      // Fallback to server upload endpoint using whichever active token is available
      if (!uploadedProofUrl) {
        const fbToken = await getAuthIdToken();
        const sbToken = isSupabaseConfigured ? await supabaseGetValidAccessToken() : null;
        const activeToken = fbToken || sbToken;
        if (activeToken) {
          const uploadRes = await fetch('/api/payments/proof', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeToken}`,
            },
            body: JSON.stringify({ paymentId: target.id, dataUrl: proofPreview }),
          });
          if (uploadRes.ok) {
            const uploadJson = await uploadRes.json();
            uploadedProofUrl = uploadJson.proofUrl || '';
            uploadedFileName = uploadJson.fileName || uploadedFileName;
          }
        }
      }

      // Final reliable fallback: keep compressed data URL attached to the student's payment record
      if (!uploadedProofUrl) {
        if (proofPreview.length <= 2_200_000) {
          uploadedProofUrl = proofPreview;
        } else {
          throw new Error(
            'Could not upload receipt screenshot. Please try taking a smaller screenshot and uploading again.'
          );
        }
      }

      await onSubmitProof({
        paymentId: target.id,
        senderAccountName: senderName.trim(),
        studentEmail: cleanedEmail,
        transactionRef: txRef.trim(),
        narration: target.narration || narration,
        studentWhatsapp: whatsapp.trim(),
        proofUrl: uploadedProofUrl,
        proofFileName: uploadedFileName,
      });

      if (isSupabaseConfigured) {
        void supabaseLogActivity({
          actorName: user?.fullName || senderName.trim(),
          actorEmail: cleanedEmail,
          action: 'payment_proof_submitted',
          targetId: target.id,
          note: `Submitted payment proof for ${combinedLabel} (${formatNaira(target.amount)})`,
        });
      }

      setProofFile(null);
      setProofPreview('');
      setTxRef('');
      setFeedback({
        type: 'ok',
        msg: 'Payment proof submitted successfully! Your selected subjects will unlock automatically as soon as the administrator approves your payment.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Submission failed. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const countdown = activePayment
    ? getRemainingCountdown(activePayment.expiresAt, nowMs)
    : getRemainingCountdown(previewExpiresAtMs, nowMs);

  const badgeStyle = (status: PaymentRecord['status']) => {
    switch (status) {
      case 'approved':
        return 'bg-emerald-50 border-emerald-200 text-emerald-700';
      case 'rejected':
        return 'bg-red-50 border-red-200 text-red-700';
      case 'proof_submitted':
      case 'under_review':
        return 'bg-sky-50 border-sky-200 text-sky-800';
      case 'expired':
        return 'bg-amber-50 border-amber-200 text-amber-800';
      default:
        return 'bg-slate-100 border-slate-200 text-slate-700';
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
            Subject Unlock & Manual Verification
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-[#0B1F3A]">
            Unlock Full Subject Access
          </h1>
          <p className="mt-1.5 text-sm text-[#475569]">
            Pick exactly {REQUIRED_BUNDLE_SUBJECTS} subjects for {formatNaira(BUNDLE_PRICE_NAIRA)} flat — {formatAccessDetail(subject.accessDays)} after verification.
          </p>
        </div>
        <div className="flex gap-2">
          {[
            { id: 'instructions', label: 'Instructions', icon: Info },
            { id: 'submit-proof', label: 'Submit Proof', icon: FileUp },
            { id: 'history', label: 'History', icon: History },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onNavigateMode(t.id as 'instructions' | 'submit-proof' | 'history')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition ${
                mode === t.id
                  ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white'
                  : 'border-[#CBD5E1] bg-white text-[#0B1F3A] hover:bg-[#F6F8FB]'
              }`}
            >
              <t.icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mandatory Warning Notice — shown once payment details are revealed or uploading proof */}
      {(mode === 'submit-proof' || (mode === 'instructions' && showTransferDetails)) && (
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
          <div>
            <div className="font-bold">Important Payment Identification Warning</div>
            <p className="mt-1 leading-relaxed">{PAYMENT_WARNING_TEXT}</p>
          </div>
        </div>
      )}

      {mode === 'instructions' && !showTransferDetails && (
        <div className="mt-6 max-w-2xl rounded-2xl border border-[#CBD5E1] bg-white p-6 sm:p-8 space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-[#475569]">
                Pick Exactly {REQUIRED_BUNDLE_SUBJECTS} JAMB Subjects ({formatNaira(BUNDLE_PRICE_NAIRA)} Flat)
              </label>
              <span
                className={`rounded px-2.5 py-0.5 text-[11px] font-bold ${
                  hasExactFour
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                Selected: {bundleSubjectIds.length} / {REQUIRED_BUNDLE_SUBJECTS}
              </span>
            </div>

            {/* Quick 4-Subject JAMB Combo Buttons */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyPreset(['biology', 'chemistry', 'physics', 'english'])}
                className="rounded-lg border border-[#0B1F3A]/20 bg-[#FEF9C3] px-3 py-1.5 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#FDE047]"
              >
                Bio + Chem + Phy + Eng ({formatNaira(BUNDLE_PRICE_NAIRA)})
              </button>
              <button
                type="button"
                onClick={() => applyPreset(['mathematics', 'chemistry', 'physics', 'english'])}
                className="rounded-lg border border-[#0B1F3A]/20 bg-[#FEF9C3] px-3 py-1.5 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#FDE047]"
              >
                Math + Chem + Phy + Eng ({formatNaira(BUNDLE_PRICE_NAIRA)})
              </button>
            </div>

            {/* Subject Checkboxes */}
            <div className="grid gap-2 sm:grid-cols-2">
              {subjects.map((s) => {
                const checked = bundleSubjectIds.includes(s.id);
                const alreadyUnlocked = unlockedSubjectIds.includes(s.id);
                return (
                  <label
                    key={s.id}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-sm transition ${
                      alreadyUnlocked
                        ? 'border-emerald-300 bg-emerald-50/70'
                        : checked
                        ? 'border-[#0B1F3A] bg-[#0B1F3A]/5 ring-1 ring-[#0B1F3A]'
                        : 'border-[#CBD5E1] bg-white hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleBundleSubject(s.id)}
                        className="h-4 w-4 accent-[#0B1F3A]"
                      />
                      <span className="truncate font-bold text-[#0B1F3A]">{s.name}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      {alreadyUnlocked ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <Unlock className="h-3 w-3" /> Open
                        </span>
                      ) : checked ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#0B1F3A] px-2 py-0.5 text-[10px] font-bold text-[#FDE047]">
                          <Lock className="h-3 w-3" /> Locked
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                          <Lock className="h-3 w-3" /> Locked
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>

            {bundleLimitMsg && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                {bundleLimitMsg}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#0B1F3A]/15 bg-[#F6F8FB] p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                  Complete 4-Subject JAMB Pack
                </div>
                <div className="font-display text-lg sm:text-xl font-extrabold text-[#0B1F3A]">
                  {combinedLabel}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-display text-3xl font-extrabold text-[#0B1F3A] tabular-nums">
                  {formatNaira(BUNDLE_PRICE_NAIRA)}
                </div>
                <div className="text-xs font-semibold text-[#475569]">
                  {formatAccessLabel(subject.accessDays)} · all 4 subjects
                </div>
              </div>
            </div>
            <ul className="space-y-1.5 border-t border-[#E2E8F0] pt-3 text-sm text-[#334155]">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                One flat payment of <strong>{formatNaira(BUNDLE_PRICE_NAIRA)}</strong> unlocks all <strong>4 selected subjects</strong>
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                Unlocks full topics, <strong>Study Q&amp;A</strong>, <strong>AI Possible Questions</strong> &amp; timed CBT
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                Instant live unlock the moment administrator verifies your transfer
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                30-minute transfer window starts <strong>only after</strong> you click Make Payment
              </li>
            </ul>
          </div>

          {allSelectedUnlocked ? (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-5 space-y-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <Unlock className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-extrabold text-emerald-950">
                    Already Purchased &amp; Open
                  </h2>
                  <p className="mt-0.5 text-xs sm:text-sm text-emerald-900">
                    You already have full access to{' '}
                    <strong>{combinedLabel}</strong>. You do not need to pay again.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {onOpenSubject && (
                  <button
                    type="button"
                    onClick={() => onOpenSubject(selectedSubjectId)}
                    className="rounded-lg bg-emerald-700 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-emerald-800"
                  >
                    Open {subject.name} Now
                  </button>
                )}
                {onGoToDashboard && (
                  <button
                    type="button"
                    onClick={onGoToDashboard}
                    className="rounded-lg border border-emerald-400 bg-white px-4 py-2.5 text-xs sm:text-sm font-bold text-emerald-900 hover:bg-emerald-100"
                  >
                    Go to Dashboard
                  </button>
                )}
                {latestApprovedPayment && (
                  <button
                    type="button"
                    onClick={() => setReceiptModal(latestApprovedPayment)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#FDE047] hover:bg-[#132E54]"
                  >
                    <Receipt className="h-4 w-4" />
                    View / Download Receipt ({formatNaira(latestApprovedPayment.amount || BUNDLE_PRICE_NAIRA)})
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {unlockedCountInSelection > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
                  <strong>{unlockedCountInSelection}</strong> of your selected subjects ({' '}
                  {allUnlockedSubjects
                    .filter((s) => bundleSubjectIds.includes(s.id))
                    .map((s) => s.name)
                    .join(', ')}
                  ) {unlockedCountInSelection === 1 ? 'is' : 'are'} already{' '}
                  <strong>Open</strong>. Swap checkboxes above if you want to unlock a different
                  subject.
                </div>
              )}
              <button
                type="button"
                disabled={startingPayment || !hasExactFour}
                onClick={handleMakePayment}
                className="w-full rounded-xl bg-[#0B1F3A] py-3.5 text-sm font-bold text-[#FDE047] transition hover:bg-[#132E54] disabled:opacity-50"
              >
                {startingPayment
                  ? 'Generating Transfer Details...'
                  : hasExactFour
                  ? `Make Payment — ${formatNaira(BUNDLE_PRICE_NAIRA)} (4 Subjects)`
                  : `Select ${REQUIRED_BUNDLE_SUBJECTS - bundleSubjectIds.length} More Subject${
                      REQUIRED_BUNDLE_SUBJECTS - bundleSubjectIds.length === 1 ? '' : 's'
                    } to Unlock (${formatNaira(BUNDLE_PRICE_NAIRA)})`}
              </button>

              <p className="text-center text-xs text-[#64748B]">
                Every student picks exactly <strong>4 JAMB subjects</strong> for a single{' '}
                <strong>{formatNaira(BUNDLE_PRICE_NAIRA)}</strong> payment. Uncheck one subject above to swap it.
              </p>
            </>
          )}
        </div>
      )}

      {mode === 'instructions' && showTransferDetails && (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-2xl border border-[#CBD5E1] bg-white p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                  Paying for {effectiveIds.length > 1 ? `${effectiveIds.length}-Subject Bundle` : '1 Subject'}
                </div>
                <div className="font-display text-lg font-bold text-[#0B1F3A]">
                  {combinedLabel} — {formatNaira(activePayment?.amount ?? combinedTotal)} ({formatAccessLabel(subject.accessDays)})
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTransferDetails(false)}
                className="text-xs font-bold text-[#475569] underline hover:text-[#0B1F3A]"
              >
                Change Subjects
              </button>
            </div>

            <div className="rounded-xl border border-[#0B1F3A]/15 bg-[#F6F8FB] p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A]">
                  Official Bank Transfer Details
                </span>
                <span className="font-display text-lg font-extrabold text-[#0B1F3A] tabular-nums">
                  {formatNaira(activePayment?.amount ?? combinedTotal)}
                </span>
              </div>

              <div className="grid gap-3 text-sm">
                <div className="flex items-center justify-between rounded-lg bg-white border border-[#E2E8F0] px-3.5 py-2.5">
                  <div>
                    <div className="text-[11px] uppercase text-[#64748B] font-semibold">Bank Name</div>
                    <div className="font-bold text-[#0B1F3A]">{BANK_DETAILS.bankName}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg bg-white border border-[#E2E8F0] px-3.5 py-2.5">
                  <div>
                    <div className="text-[11px] uppercase text-[#64748B] font-semibold">Account Name</div>
                    <div className="font-bold text-[#0B1F3A]">{BANK_DETAILS.accountName}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg bg-white border border-[#E2E8F0] px-3.5 py-2.5">
                  <div>
                    <div className="text-[11px] uppercase text-[#64748B] font-semibold">Account Number</div>
                    <div className="font-mono text-lg font-extrabold tracking-wider text-[#0B1F3A] tabular-nums">
                      {BANK_DETAILS.accountNumber}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(BANK_DETAILS.accountNumber, 'acct')}
                    className="inline-flex items-center gap-1 rounded-md bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
                  >
                    {copiedField === 'acct' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedField === 'acct' ? 'Copied' : 'Copy'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-[#E2E8F0] px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase text-[#64748B] font-semibold">
                      Required Payment Narration
                    </div>
                    <div className="font-mono text-xs sm:text-sm font-bold text-[#0B1F3A] truncate">
                      {narration}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(narration, 'narr')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#CBD5E1] bg-[#F6F8FB] px-3 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#E2E8F0]"
                  >
                    {copiedField === 'narr' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedField === 'narr' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleProceedToProof}
              className="w-full rounded-lg bg-[#0B1F3A] py-3.5 text-sm font-bold text-[#FDE047] transition hover:bg-[#132E54]"
            >
              I Have Transferred — Proceed to Upload Proof
            </button>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#64748B]">
                <Clock className="h-4 w-4 text-[#D4A017]" />
                Payment Window (Server-Synced)
              </div>
              <div
                className={`mt-2 font-mono text-4xl font-extrabold tabular-nums ${
                  countdown.expired ? 'text-red-600' : 'text-[#0B1F3A]'
                }`}
                data-testid="payment-countdown"
              >
                {countdown.minutes}:{countdown.seconds}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#475569]">
                {countdown.expired
                  ? 'This 30-minute window has expired. If you already transferred, you may still upload your proof below for administrator review.'
                  : 'Complete your transfer within 30 minutes and upload the receipt screenshot. Access is NEVER unlocked automatically.'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1F3A]">
                <ShieldCheck className="h-4 w-4 text-[#15803D]" />
                Need Payment Verification Help?
              </div>
              <p className="mt-1.5 text-xs text-[#475569]">
                Message our administrator on WhatsApp ({BANK_DETAILS.whatsappDisplay}) with your
                payment reference and subject name.
              </p>
              <WhatsAppButton
                studentName={user?.fullName}
                subjectName={subject.name}
                reference={activePayment?.id || narration}
                label="Message Support on WhatsApp"
                className="mt-4 w-full"
              />
            </div>
          </div>
        </div>
      )}

      {mode === 'submit-proof' && (
        <div className="mt-6 rounded-2xl border border-[#CBD5E1] bg-white p-6 sm:p-8 max-w-2xl">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#0B1F3A]">
                Submit Bank Transfer Proof
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {combinedLabel} · {formatNaira(activePayment?.amount ?? combinedTotal)} · Narration:{' '}
                <span className="font-mono">{narration}</span>
              </p>
            </div>
            <div className="font-mono text-sm font-bold text-[#0B1F3A] bg-[#F6F8FB] border border-[#CBD5E1] rounded-lg px-2.5 py-1 tabular-nums">
              {countdown.minutes}:{countdown.seconds}
            </div>
          </div>

          {feedback && (
            <div
              className={`mt-4 rounded-xl border p-3.5 text-sm font-medium ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              {feedback.msg}
            </div>
          )}

          <form onSubmit={handleUploadSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
                Exact Sender Bank Account Name *
              </label>
              <input
                type="text"
                required
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Enter the exact name registered on the bank account used"
                className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
                Exact Email Used on Your TopicEdge Account *
              </label>
              <input
                type="email"
                required
                value={accountEmail}
                onChange={(e) => setAccountEmail(e.target.value)}
                placeholder="e.g. yourname@gmail.com"
                className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[#64748B]">
                Enter the exact email address you used to open this TopicEdge account so the
                administrator can identify your account and unlock your subject quickly.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
                  Transaction Reference (Optional)
                </label>
                <input
                  type="text"
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="e.g. 000014251220..."
                  className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
                  WhatsApp Number
                </label>
                <input
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="e.g. 0813..."
                  className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
                Transfer Receipt Screenshot (JPG, JPEG, PNG — max 5MB) *
              </label>
              <input
                type="file"
                accept="image/jpeg,image/jpg,image/png"
                onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                className="w-full rounded-lg border border-dashed border-[#94A3B8] bg-[#F8FAFC] p-3 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-[#0B1F3A] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
              />
              {proofPreview && (
                <img
                  src={proofPreview}
                  alt="Transfer receipt preview"
                  loading="lazy"
                  decoding="async"
                  className="mt-3 max-h-52 rounded-lg border border-[#E2E8F0] object-contain"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-[#0B1F3A] py-3 text-sm font-bold text-[#FDE047] transition hover:bg-[#132E54] disabled:opacity-50"
            >
              {submitting ? 'Uploading Proof...' : 'Submit Payment Proof for Admin Review'}
            </button>
          </form>
        </div>
      )}

      {mode === 'history' && (
        <div className="mt-6 rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden">
          {payments.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              You have not submitted any bank transfer payment requests yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F6F8FB] text-xs uppercase text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Sender Account</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {payments.map((p) => {
                    const pIds = getPaymentSubjectIds(p);
                    const pNames = pIds
                      .map((id) => subjects.find((s) => s.id === id)?.name || id)
                      .join(', ');
                    return (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-semibold text-[#0B1F3A]">
                          {pNames}
                          {pIds.length > 1 && (
                            <span className="ml-1.5 rounded bg-[#FEF9C3] px-1.5 py-0.5 text-[10px] font-bold text-[#0B1F3A]">
                              {pIds.length}-Subject Bundle
                            </span>
                          )}
                          <div className="font-mono text-[11px] font-normal text-[#64748B]">
                            {p.narration}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">{formatNaira(p.amount)}</td>
                        <td className="px-4 py-3 text-[#334155]">{p.senderAccountName || '—'}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-block rounded-md border px-2 py-0.5 text-xs font-bold capitalize ${badgeStyle(p.status)}`}>
                            {p.status.replace(/_/g, ' ')}
                          </span>
                          {p.rejectionReason && (
                            <div className="mt-1 text-xs text-red-700">
                              Reason: {p.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#64748B] whitespace-nowrap">
                          {new Date(p.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {p.status === 'approved' ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setReceiptModal(p)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0B1F3A] hover:bg-[#F8FAFC]"
                              >
                                <Receipt className="h-3.5 w-3.5" />
                                View
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadPaymentReceiptPng(p, subjects, user)}
                                className="inline-flex items-center gap-1 rounded-md bg-[#0B1F3A] px-2.5 py-1.5 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Download
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-[#94A3B8]">Pending approval</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {receiptModal && (
        <PaymentReceiptModal
          payment={receiptModal}
          subjects={subjects}
          student={user}
          onClose={() => setReceiptModal(null)}
        />
      )}
    </div>
  );
}
