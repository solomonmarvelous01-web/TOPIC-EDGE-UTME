import { MessageCircle } from 'lucide-react';
import { BANK_DETAILS, buildWhatsAppUrl } from '../utils/topicEdgeLogic';

interface WhatsAppButtonProps {
  studentName?: string;
  subjectName?: string;
  reference?: string;
  label?: string;
  variant?: 'inline' | 'solid' | 'floating';
  className?: string;
}

export function WhatsAppButton({
  studentName,
  subjectName,
  reference,
  label = 'Chat on WhatsApp',
  variant = 'solid',
  className = '',
}: WhatsAppButtonProps) {
  const url = buildWhatsAppUrl({ studentName, subjectName, reference });

  if (variant === 'floating') {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title="WhatsApp Support"
        aria-label={`Contact TopicEdge WhatsApp support on ${BANK_DETAILS.whatsappDisplay}`}
        className="fixed bottom-4 right-4 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-[#15803D] text-white shadow-md transition hover:scale-105 hover:bg-[#166534] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15803D]"
      >
        <MessageCircle className="h-5 w-5 shrink-0" />
      </a>
    );
  }

  if (variant === 'inline') {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-1.5 font-semibold text-[#15803D] hover:underline ${className}`}
      >
        <MessageCircle className="h-4 w-4 shrink-0" />
        <span>{label}</span>
      </a>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center justify-center gap-2 rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#166534] ${className}`}
    >
      <MessageCircle className="h-4 w-4 shrink-0" />
      <span>{label}</span>
    </a>
  );
}
