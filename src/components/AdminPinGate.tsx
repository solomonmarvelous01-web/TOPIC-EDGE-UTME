import { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { getAuthIdToken } from '../lib/firebase';

interface AdminPinGateProps {
  onUnlocked: (token: string, pinSource: 'env' | 'saved') => void;
  onSignOut: () => void;
  onGoHome: () => void;
}

interface PinStatus {
  configured: boolean;
  source: 'env' | 'saved' | 'none';
  lockedOut: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
}

export function AdminPinGate({ onUnlocked, onSignOut, onGoHome }: AdminPinGateProps) {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<PinStatus | null>(null);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showDigits, setShowDigits] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadStatus = async () => {
    setLoading(true);
    setError('');
    try {
      const idToken = await getAuthIdToken();
      if (!idToken) {
        setError('Please sign in again to verify your owner account.');
        setLoading(false);
        return;
      }
      const res = await fetch('/api/admin/pin/status', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await res.json()) as PinStatus & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Could not check Admin PIN status.');
      }
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const sanitizePinInput = (val: string) => val.replace(/\D/g, '').slice(0, 4);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\d{4}$/.test(pin)) {
      setError('Enter exactly 4 numbers (0–9) for your Admin PIN.');
      return;
    }
    if (pin !== confirmPin) {
      setError('Both PIN entries must match.');
      return;
    }
    setBusy(true);
    try {
      const idToken = await getAuthIdToken();
      const res = await fetch('/api/admin/pin/setup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ pin }),
      });
      const data = (await res.json()) as {
        token?: string;
        source?: 'env' | 'saved';
        error?: string;
      };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Could not save Admin PIN.');
      }
      setPin('');
      setConfirmPin('');
      onUnlocked(data.token, data.source || 'saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\d{4}$/.test(pin)) {
      setError('Enter your 4-digit Admin PIN.');
      return;
    }
    setBusy(true);
    try {
      const idToken = await getAuthIdToken();
      const res = await fetch('/api/admin/pin/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ pin }),
      });
      const data = (await res.json()) as {
        token?: string;
        source?: 'env' | 'saved';
        lockedOut?: boolean;
        retryAfterSeconds?: number;
        remainingAttempts?: number;
        error?: string;
      };
      if (!res.ok || !data.token) {
        if (typeof data.remainingAttempts === 'number') {
          setStatus((prev) =>
            prev
              ? {
                  ...prev,
                  lockedOut: Boolean(data.lockedOut),
                  retryAfterSeconds: data.retryAfterSeconds ?? 0,
                  remainingAttempts: data.remainingAttempts ?? prev.remainingAttempts,
                }
              : prev
          );
        }
        setPin('');
        throw new Error(data.error || 'Incorrect Admin PIN.');
      }
      setPin('');
      onUnlocked(data.token, data.source || 'saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-8 shadow-sm">
          <Lock className="mx-auto h-7 w-7 text-[#0B1F3A] animate-pulse" />
          <p className="mt-3 text-sm font-medium text-[#475569]">Checking admin security lock...</p>
        </div>
      </div>
    );
  }

  const isSetup = status && !status.configured;

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="rounded-2xl border border-[#CBD5E1] bg-white p-7 shadow-sm">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B1F3A] text-[#FDE047]">
          {isSetup ? <KeyRound className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
        </div>

        <h1 className="mt-4 font-display text-2xl font-bold text-[#0B1F3A]">
          {isSetup ? 'Set Your 4-Digit Admin PIN' : 'Enter 4-Digit Admin PIN'}
        </h1>
        <p className="mt-2 text-sm text-[#475569]">
          {isSetup
            ? 'Choose a private 4-digit PIN. Only you know this code — every time you open the Admin Console, it will be required alongside your Google account.'
            : 'Even with your verified Google account signed in, the Admin Console stays locked until you enter your 4-digit PIN.'}
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        {status?.lockedOut && !isSetup ? (
          <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs font-medium text-amber-900">
            Admin unlock is temporarily paused after too many wrong attempts. Please wait{' '}
            <strong>{Math.max(1, Math.ceil(status.retryAfterSeconds / 60))} minute(s)</strong> and
            try again.
          </div>
        ) : (
          <form onSubmit={isSetup ? handleSetup : handleVerify} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-[#475569]">
                {isSetup ? 'New 4-Digit PIN' : '4-Digit PIN'}
              </label>
              <div className="relative mt-1.5">
                <input
                  type={showDigits ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete={isSetup ? 'new-password' : 'off'}
                  pattern="\d{4}"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(sanitizePinInput(e.target.value))}
                  placeholder="••••"
                  autoFocus
                  className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 pr-11 text-center font-mono text-2xl font-bold tracking-[0.55em] text-[#0B1F3A] focus:border-[#0B1F3A] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowDigits((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B1F3A]"
                  aria-label={showDigits ? 'Hide PIN' : 'Show PIN'}
                >
                  {showDigits ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {isSetup && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-[#475569]">
                  Confirm 4-Digit PIN
                </label>
                <input
                  type={showDigits ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="new-password"
                  pattern="\d{4}"
                  maxLength={4}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(sanitizePinInput(e.target.value))}
                  placeholder="••••"
                  className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.55em] text-[#0B1F3A] focus:border-[#0B1F3A] focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy || pin.length !== 4 || (Boolean(isSetup) && confirmPin.length !== 4)}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B1F3A] py-3 text-sm font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {busy
                ? 'Verifying...'
                : isSetup
                ? 'Save PIN & Open Admin Console'
                : 'Unlock Admin Console'}
            </button>
          </form>
        )}

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onGoHome}
            className="rounded-lg border border-[#CBD5E1] bg-white py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0B1F3A]"
          >
            Back to Home
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-[#EEF2F7]"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
