import { PaymentRecord, SubjectMeta, UserProfile } from '../types';
import { formatNaira, getPaymentSubjectIds } from './topicEdgeLogic';

export function buildReceiptNumber(payment: PaymentRecord): string {
  const clean = (payment.id || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = clean.slice(-8) || '00000001';
  const year = new Date(payment.reviewedAt || payment.createdAt || Date.now()).getFullYear();
  return `TE-${year}-${suffix}`;
}

export function getReceiptSubjectNames(
  payment: PaymentRecord,
  subjects: SubjectMeta[]
): string[] {
  const ids = getPaymentSubjectIds(payment);
  return ids.map((id) => subjects.find((s) => s.id === id)?.name || id);
}

export function formatReceiptDateTime(ts?: number): string {
  const d = new Date(ts || Date.now());
  return d.toLocaleString('en-NG', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Generates a crisp high-resolution official TopicEdge UTME PNG receipt
 * and triggers an immediate file download (works safely inside iframes & mobile).
 */
export function downloadPaymentReceiptPng(
  payment: PaymentRecord,
  subjects: SubjectMeta[],
  student?: UserProfile | null
): void {
  const width = 1200;
  const height = 1520;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const receiptNo = buildReceiptNumber(payment);
  const subjectNames = getReceiptSubjectNames(payment, subjects);
  const amountText = formatNaira(payment.amount || 2000);
  const studentName = payment.studentName || student?.fullName || 'Student';
  const studentEmail = payment.studentEmail || student?.email || '—';
  const studentCode = payment.studentCode || student?.studentCode || '—';
  const whatsapp = payment.studentWhatsapp || student?.whatsapp || '—';
  const senderAccount = payment.senderAccountName || '—';
  const txRef = payment.transactionRef || payment.narration || payment.id;
  const issuedAt = formatReceiptDateTime(payment.reviewedAt || payment.submittedAt || payment.createdAt);

  // Outer background
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(0, 0, width, height);

  // Main receipt card
  const cardX = 64;
  const cardY = 56;
  const cardW = width - 128;
  const cardH = height - 112;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.fillRect(cardX, cardY, cardW, cardH);
  ctx.strokeRect(cardX, cardY, cardW, cardH);

  // Header band (Navy + Gold bar)
  ctx.fillStyle = '#0B1F3A';
  ctx.fillRect(cardX, cardY, cardW, 210);
  ctx.fillStyle = '#D4A017';
  ctx.fillRect(cardX, cardY + 210, cardW, 12);

  // Brand Title
  ctx.fillStyle = '#FDE047';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('OFFICIAL PAYMENT RECEIPT', cardX + 64, cardY + 76);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText('TopicEdge UTME', cardX + 64, cardY + 138);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '24px sans-serif';
  ctx.fillText('Nigerian JAMB UTME Science Preparation Platform', cardX + 64, cardY + 178);

  // PAID & VERIFIED badge
  const badgeX = cardX + cardW - 290;
  const badgeY = cardY + 72;
  ctx.fillStyle = '#059669';
  ctx.fillRect(badgeX, badgeY, 230, 68);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAID & VERIFIED', badgeX + 115, badgeY + 43);
  ctx.textAlign = 'left';

  // Amount highlight panel
  const amtY = cardY + 266;
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.fillRect(cardX + 64, amtY, cardW - 128, 168);
  ctx.strokeRect(cardX + 64, amtY, cardW - 128, 168);

  ctx.fillStyle = '#64748B';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('AMOUNT RECEIVED', cardX + 104, amtY + 52);

  ctx.fillStyle = '#0B1F3A';
  ctx.font = 'bold 74px sans-serif';
  ctx.fillText(amountText, cardX + 104, amtY + 128);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748B';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('RECEIPT NUMBER', cardX + cardW - 104, amtY + 52);
  ctx.fillStyle = '#0B1F3A';
  ctx.font = 'bold 30px monospace';
  ctx.fillText(receiptNo, cardX + cardW - 104, amtY + 102);
  ctx.fillStyle = '#059669';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('ACCESS UNLOCKED', cardX + cardW - 104, amtY + 138);
  ctx.textAlign = 'left';

  // Details rows
  const rows: Array<[string, string]> = [
    ['Student Full Name', studentName],
    ['Account Email', studentEmail],
    ['Student ID Code', studentCode],
    ['WhatsApp Number', whatsapp],
    ['Sender Account Name', senderAccount],
    ['Transaction / Ref', txRef],
    ['Payment Narration', payment.narration || '—'],
    ['Verified & Issued', issuedAt],
    ['Approved By', payment.reviewedBy || 'TopicEdge UTME Admin'],
  ];

  let y = amtY + 230;
  for (const [label, value] of rows) {
    ctx.fillStyle = '#64748B';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(label.toUpperCase(), cardX + 64, y);

    ctx.fillStyle = '#0B1F3A';
    ctx.font = 'bold 25px sans-serif';
    const wrapped = wrapCanvasText(ctx, value, cardW - 440);
    wrapped.slice(0, 2).forEach((ln, idx) => {
      ctx.fillText(ln, cardX + 380, y + idx * 32);
    });

    const rowBottom = y + Math.max(1, Math.min(2, wrapped.length)) * 32 + 12;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cardX + 64, rowBottom - 6);
    ctx.lineTo(cardX + cardW - 64, rowBottom - 6);
    ctx.stroke();

    y = rowBottom + 28;
  }

  // Unlocked Subjects section
  y += 14;
  ctx.fillStyle = '#0B1F3A';
  ctx.font = 'bold 23px sans-serif';
  ctx.fillText(`UNLOCKED SUBJECTS (${subjectNames.length})`, cardX + 64, y);
  y += 22;

  ctx.fillStyle = '#ECFDF5';
  ctx.strokeStyle = '#6EE7B7';
  ctx.lineWidth = 2;
  ctx.fillRect(cardX + 64, y, cardW - 128, 86);
  ctx.strokeRect(cardX + 64, y, cardW - 128, 86);

  ctx.fillStyle = '#065F46';
  ctx.font = 'bold 26px sans-serif';
  const subjWrapped = wrapCanvasText(ctx, subjectNames.join('  •  '), cardW - 176);
  ctx.fillText(subjWrapped[0] || 'Full Access', cardX + 92, y + 52);

  // Footer verification note
  const footerY = cardY + cardH - 128;
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX + 64, footerY - 24);
  ctx.lineTo(cardX + cardW - 64, footerY - 24);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '21px sans-serif';
  ctx.fillText(
    'This computer-generated receipt confirms that your payment was verified and your selected',
    cardX + 64,
    footerY + 12
  );
  ctx.fillText(
    'TopicEdge UTME subjects have been unlocked. Please keep this receipt for your records.',
    cardX + 64,
    footerY + 42
  );

  ctx.fillStyle = '#0B1F3A';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('TopicEdge UTME  •  Official Digital Receipt  •  Status: PAID', cardX + 64, footerY + 88);

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `TopicEdge-Receipt-${receiptNo}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
