import { CheckCircle2, Download, ShieldCheck, X } from 'lucide-react';
import { PaymentRecord, SubjectMeta, UserProfile } from '../types';
import { formatNaira } from '../utils/topicEdgeLogic';
import {
  buildReceiptNumber,
  downloadPaymentReceiptPng,
  formatReceiptDateTime,
  getReceiptSubjectNames,
} from '../utils/paymentReceipt';

interface PaymentReceiptModalProps {
  payment: PaymentRecord;
  subjects: SubjectMeta[];
  student?: UserProfile | null;
  onClose: () => void;
}

export function PaymentReceiptModal({
  payment,
  subjects,
  student,
  onClose,
}: PaymentReceiptModalProps) {
  const receiptNo = buildReceiptNumber(payment);
  const subjectNames = getReceiptSubjectNames(payment, subjects);
  const issuedAt = formatReceiptDateTime(
    payment.reviewedAt || payment.submittedAt || payment.createdAt
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Official TopicEdge Payment Receipt"
      onClick={onClose}
    >
      <div
        className="my-auto w-full max-w-lg overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#0B1F3A] px-6 py-5 text-white border-b-4 border-[#D4A017]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-[#FDE047]">
                Official Payment Receipt
              </div>
              <h2 className="mt-1 font-display text-2xl font-extrabold">TopicEdge UTME</h2>
              <p className="text-xs text-slate-300">
                JAMB UTME Science Preparation Platform
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/20 p-1.5 text-white hover:bg-white/10"
              aria-label="Close receipt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Amount & Verified Banner */}
        <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              Amount Paid &amp; Verified
            </div>
            <div className="font-display text-3xl font-extrabold text-[#0B1F3A] tabular-nums">
              {formatNaira(payment.amount || 2000)}
            </div>
          </div>
          <div className="text-right">
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
              <CheckCircle2 className="h-3.5 w-3.5" />
              PAID &amp; VERIFIED
            </span>
            <div className="mt-1 font-mono text-[11px] font-bold text-[#0B1F3A]">
              {receiptNo}
            </div>
          </div>
        </div>

        {/* Receipt Details */}
        <div className="px-6 py-5 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3 border-b border-[#E2E8F0] pb-2.5">
            <span className="font-bold uppercase text-[#64748B]">Student Name</span>
            <span className="text-right font-bold text-[#0B1F3A]">
              {payment.studentName || student?.fullName || 'Student'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 border-b border-[#E2E8F0] pb-2.5">
            <span className="font-bold uppercase text-[#64748B]">Account Email</span>
            <span className="text-right font-semibold text-[#0B1F3A] break-all">
              {payment.studentEmail || student?.email || '—'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 border-b border-[#E2E8F0] pb-2.5">
            <span className="font-bold uppercase text-[#64748B]">Student ID</span>
            <span className="text-right font-mono font-bold text-[#0B1F3A]">
              {payment.studentCode || student?.studentCode || '—'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 border-b border-[#E2E8F0] pb-2.5">
            <span className="font-bold uppercase text-[#64748B]">Sender Account</span>
            <span className="text-right font-semibold text-[#0B1F3A]">
              {payment.senderAccountName || '—'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 border-b border-[#E2E8F0] pb-2.5">
            <span className="font-bold uppercase text-[#64748B]">Reference / Narration</span>
            <span className="text-right font-mono text-[#0B1F3A] break-all">
              {payment.transactionRef || payment.narration || payment.id}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 border-b border-[#E2E8F0] pb-2.5">
            <span className="font-bold uppercase text-[#64748B]">Verified &amp; Issued</span>
            <span className="text-right font-semibold text-[#0B1F3A]">{issuedAt}</span>
          </div>
          <div className="grid grid-cols-2 gap-3 border-b border-[#E2E8F0] pb-2.5">
            <span className="font-bold uppercase text-[#64748B]">Approved By</span>
            <span className="text-right font-semibold text-[#0B1F3A]">
              {payment.reviewedBy || 'TopicEdge UTME Admin'}
            </span>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              Unlocked Subjects ({subjectNames.length})
            </div>
            <div className="mt-1 font-bold text-sm text-emerald-950">
              {subjectNames.join(' · ')}
            </div>
          </div>

          <p className="pt-1 text-[11px] leading-relaxed text-[#64748B]">
            This official receipt confirms your payment was approved and your selected subjects
            have been unlocked on TopicEdge UTME. Save a copy for your personal records.
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#F1F5F9]"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => downloadPaymentReceiptPng(payment, subjects, student)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
          >
            <Download className="h-4 w-4" />
            Download Receipt (PNG)
          </button>
        </div>
      </div>
    </div>
  );
}
