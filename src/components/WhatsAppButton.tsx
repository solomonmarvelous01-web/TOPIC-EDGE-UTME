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
        aria-label={`Contact TopicEdge WhatsApp support on ${BANK_DETAILS.whatsappDisplay}`}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#15803D] px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-[#166534] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15803D]"
      >
        <MessageCircle className="h-4 w-4 shrink-0" />
        <span className="hidden sm:inline">WhatsApp Support</span>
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
