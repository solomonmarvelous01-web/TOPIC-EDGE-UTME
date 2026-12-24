import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWA';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-xl border border-[#D4A017]/50 bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-[#F8FAFC] shadow-xl"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#FDE047]" />
      <span>Offline Mode — Textbooks, voice &amp; saved CBT active</span>
    </div>
  );
}
