import { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWA';

interface PWAInstallButtonProps {
  compact?: boolean;
  darkSurface?: boolean;
}

export function PWAInstallButton({
  compact = false,
  darkSurface = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Already running as the installed standalone app — hide install prompt cleanly.
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const buttonClass = darkSurface
    ? 'inline-flex items-center gap-1.5 rounded-lg border border-[#D4A017]/50 bg-[#D4A017]/15 px-3 py-2 text-xs font-bold text-[#FDE047] transition hover:bg-[#D4A017]/25 whitespace-nowrap'
    : 'inline-flex items-center gap-1.5 rounded-lg border border-[#D4A017]/70 bg-[#FEFCE8] px-3 py-2 text-xs font-bold text-[#0B1F3A] transition hover:bg-[#FEF08A] whitespace-nowrap';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={buttonClass}
        title="Install TopicEdge UTME app for offline textbooks, voice reading, and saved CBT"
      >
        <Download className="h-3.5 w-3.5 text-[#D4A017]" />
        {compact ? 'App' : 'Install App'}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#1E3A5F] bg-[#0B1F3A] p-6 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4A017]/20 text-[#FDE047]">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="install-guide-title" className="font-display text-lg font-bold text-white">
                    Install TopicEdge Offline App
                  </h3>
                  <p className="text-xs text-[#CBD5E1]">Use with or without mobile data</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#132B4F] hover:text-white"
                aria-label="Close install guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-[#1E3A5F] bg-[#132B4F] p-4 text-xs leading-relaxed text-[#E2E8F0] space-y-2">
              <div className="flex items-center gap-2 font-bold text-[#FDE047]">
                <WifiOff className="h-4 w-4" />
                What works offline inside the installed app:
              </div>
              <ul className="list-disc list-inside space-y-1 text-[#CBD5E1]">
                <li>All 70 textbook chapters across all 5 subjects</li>
                <li>Voice Learning Mode (uses your phone&apos;s built-in voice)</li>
                <li>Saved CBT questions, topics, and short explanations</li>
              </ul>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2 text-sm text-[#E2E8F0]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#FDE047] mt-0.5">1.</span>
                  <span>
                    Tap the <strong className="inline-flex items-center gap-1 text-white"><Share className="h-3.5 w-3.5" /> Share</strong> button in Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#FDE047] mt-0.5">2.</span>
                  <span>
                    Scroll down and tap <strong className="text-white">Add to Home Screen</strong>, then tap <strong className="text-white">Add</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2 text-sm text-[#E2E8F0]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#FDE047] mt-0.5">1.</span>
                  <span>
                    Open your browser menu (<strong className="text-white">⋮</strong> on Android Chrome or <strong className="text-white">Install</strong> icon in desktop address bar).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#FDE047] mt-0.5">2.</span>
                  <span>
                    Tap <strong className="text-white">Install app</strong> or <strong className="text-white">Add to Home screen</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full rounded-lg bg-[#D4A017] py-2.5 text-sm font-bold text-[#071529] transition hover:bg-[#EAB308]"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
