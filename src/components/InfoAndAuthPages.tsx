import { useState } from 'react';
import { ShieldCheck, CheckCircle2, Mail, Phone, Lock, WifiOff, Eye, EyeOff, Circle } from 'lucide-react';
import { AppPage, UserProfile } from '../types';
import { BANK_DETAILS, formatNaira } from '../utils/topicEdgeLogic';
import {
  checkPasswordStrength,
  isValidPhoneNumber,
  normalizePhoneNumber,
} from '../utils/jambReadiness';
import { ADMIN_EMAIL } from '../lib/firebase';
import { useOnlineStatus } from '../hooks/usePWA';
import { WhatsAppButton } from './WhatsAppButton';

interface AuthPageProps {
  mode: 'register' | 'login' | 'admin-login';
  referralCode?: string;
  onGoogleSignIn: () => Promise<void>;
  onEmailRegister: (data: {
    fullName: string;
    email: string;
    whatsapp: string;
    password: string;
  }) => Promise<void>;
  onEmailLogin: (data: { email: string; password: string }) => Promise<void>;
  onAdminLogin?: (data: { email: string; password: string }) => Promise<void>;
  onNavigate: (page: AppPage) => void;
  errorMsg?: string | null;
  successMsg?: string | null;
}

const ADMIN_DENIED_MESSAGE = 'Access Denied: Reserved for platform administrator only.';

export function AuthPage({
  mode,
  referralCode,
  onGoogleSignIn,
  onEmailRegister,
  onEmailLogin,
  onAdminLogin,
  onNavigate,
  errorMsg,
  successMsg,
}: AuthPageProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const isOnline = useOnlineStatus();

  const strength = checkPasswordStrength(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  const handleGoogle = async () => {
    setFormError('');
    setBusy(true);
    try {
      await onGoogleSignIn();
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const rawIdentifier = email.trim();

    if (mode === 'register') {
      const cleanedEmail = rawIdentifier.toLowerCase();
      if (!cleanedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
        setFormError('Please enter a valid Gmail or email address.');
        return;
      }
      if (!fullName.trim()) {
        setFormError('Please enter your full name.');
        return;
      }
      const cleanedPhone = normalizePhoneNumber(whatsapp);
      if (!isValidPhoneNumber(cleanedPhone)) {
        setFormError('Please enter a valid WhatsApp or phone number (10–15 digits).');
        return;
      }
      if (!strength.valid) {
        setFormError(
          'Use a strong password: at least 8 characters with an uppercase letter, a lowercase letter, and a number.'
        );
        return;
      }
      if (password !== confirmPassword) {
        setFormError('Your password and confirm password do not match.');
        return;
      }
      setBusy(true);
      try {
        await onEmailRegister({
          fullName: fullName.trim(),
          email: cleanedEmail,
          whatsapp: cleanedPhone,
          password,
        });
      } finally {
        setBusy(false);
      }
      return;
    }

    // Login: accept EITHER Gmail/Email OR WhatsApp/Phone Number
    if (!rawIdentifier) {
      setFormError('Please enter your email address or WhatsApp/phone number.');
      return;
    }
    if (rawIdentifier.includes('@')) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawIdentifier.toLowerCase())) {
        setFormError('Please enter a valid email address.');
        return;
      }
    } else {
      const cleanedPhone = normalizePhoneNumber(rawIdentifier);
      if (!isValidPhoneNumber(cleanedPhone)) {
        setFormError('Enter a valid email address or phone/WhatsApp number (10–15 digits).');
        return;
      }
    }

    if (!password) {
      setFormError('Please enter your password.');
      return;
    }
    setBusy(true);
    try {
      await onEmailLogin({
        email: rawIdentifier.includes('@')
          ? rawIdentifier.toLowerCase()
          : normalizePhoneNumber(rawIdentifier),
        password,
      });
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'admin-login') {
    const adminDisplayedError = formError || errorMsg;

    const handleAdminSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setFormError('');
      const cleanedEmail = email.trim().toLowerCase();
      if (!cleanedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
        setFormError('Please enter a valid administrator email address.');
        return;
      }
      if (cleanedEmail !== ADMIN_EMAIL.toLowerCase()) {
        setFormError(ADMIN_DENIED_MESSAGE);
        return;
      }
      if (!password) {
        setFormError('Please enter your administrator password.');
        return;
      }
      setBusy(true);
      try {
        if (onAdminLogin) {
          await onAdminLogin({ email: cleanedEmail, password });
        } else {
          await onEmailLogin({ email: cleanedEmail, password });
        }
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6 sm:p-7 shadow-sm">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B1F3A] text-[#FDE047]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#0B1F3A]">
            Administrator Login
          </h1>
          <p className="mt-2 text-sm text-[#475569]">
            Restricted area. Sign in with the verified platform administrator email and password
            to access the Admin Dashboard.
          </p>

          {!isOnline && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
              <span>Connect to mobile data or Wi-Fi to verify your administrator login.</span>
            </div>
          )}

          {adminDisplayedError && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
              {adminDisplayedError}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={handleGoogle}
            className="mt-5 flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#CBD5E1] bg-white py-3 text-sm font-bold text-[#0B1F3A] shadow-sm transition hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            {busy ? 'Redirecting to Google...' : 'Continue with Google'}
          </button>

          <div className="my-5 flex items-center gap-3 text-xs text-[#94A3B8]">
            <div className="h-px flex-1 bg-[#E2E8F0]" />
            <span>or use email &amp; password</span>
            <div className="h-px flex-1 bg-[#E2E8F0]" />
          </div>

          <form onSubmit={handleAdminSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-bold text-[#475569] mb-1"
              >
                Administrator Email <span className="text-red-600">*</span>
              </label>
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder={ADMIN_EMAIL}
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-3 text-sm focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/10"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-bold text-[#475569] mb-1"
              >
                Password <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (formError) setFormError('');
                  }}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-[#CBD5E1] py-3 pl-3.5 pr-11 text-sm focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-[#64748B] hover:text-[#0B1F3A]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B1F3A] py-3 text-sm font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {busy ? 'Verifying...' : 'Sign In to Admin Dashboard'}
            </button>
          </form>

          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setFormError('');
                onNavigate('login');
              }}
              className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] py-2.5 text-xs font-semibold text-[#0B1F3A] hover:bg-[#EEF2F7]"
            >
              Student Login
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError('');
                onNavigate('home');
              }}
              className="rounded-lg border border-[#CBD5E1] bg-white py-2.5 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0B1F3A]"
            >
              Back to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  const displayedError = formError || errorMsg;

  return (
    <div className="mx-auto max-w-md px-4 py-8 sm:py-12 sm:px-6">
      <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6 sm:p-7 shadow-sm">
        <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">
          {mode === 'register' ? 'Create Student Account' : 'Student Login'}
        </h1>
        <p className="mt-1.5 text-sm text-[#475569]">
          {mode === 'register'
            ? 'Save your CBT scores, unlock subjects across devices, and study offline.'
            : 'Sign in to access your unlocked subjects and progress.'}
        </p>

        {!isOnline && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
            <span>
              Turn on mobile data or Wi-Fi to sign in and sync your subjects. Once signed in,
              everything stays ready offline.
            </span>
          </div>
        )}

        {mode === 'register' && referralCode && (
          <div className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-medium text-emerald-950">
            Invited by <strong className="font-mono">{referralCode}</strong> — add your phone
            number below so your friend earns ₦100 airtime when you subscribe.
          </div>
        )}

        {successMsg && !displayedError && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {displayedError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
            {displayedError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-bold text-[#475569] mb-1">
                Full Name <span className="text-red-600">*</span>
              </label>
              <input
                id="auth-name"
                type="text"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Chidinma Okafor"
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-3 text-sm focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/10"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-bold text-[#475569] mb-1">
              {mode === 'register' ? 'Gmail / Email Address' : 'Email or WhatsApp / Phone Number'}{' '}
              <span className="text-red-600">*</span>
            </label>
            <input
              id="auth-email"
              type={mode === 'register' ? 'email' : 'text'}
              required
              autoComplete={mode === 'register' ? 'email' : 'username'}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (formError) setFormError('');
              }}
              placeholder={
                mode === 'register'
                  ? 'student@gmail.com'
                  : 'student@gmail.com or 08031234567'
              }
              className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-3 text-sm focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/10"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label htmlFor="auth-phone" className="block text-xs font-bold text-[#475569] mb-1">
                Phone / WhatsApp Number <span className="text-red-600">*</span>
              </label>
              <input
                id="auth-phone"
                type="tel"
                required
                autoComplete="tel"
                value={whatsapp}
                onChange={(e) => {
                  setWhatsapp(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="e.g. 08137836553"
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-3 text-sm focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/10"
              />
              <p className="mt-1 text-[11px] text-[#64748B]">
                Required for payment support &amp; ₦100 airtime referral bonuses.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="auth-password" className="block text-xs font-bold text-[#475569] mb-1">
              Password <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder={mode === 'register' ? 'Create a strong password' : 'Enter your password'}
                className="w-full rounded-xl border border-[#CBD5E1] py-3 pl-3.5 pr-11 text-sm focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-[#64748B] hover:text-[#0B1F3A]"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {mode === 'register' && password.length > 0 && (
              <div className="mt-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#475569]">Password strength</span>
                  <span
                    className={`font-bold ${
                      strength.label === 'Strong'
                        ? 'text-emerald-700'
                        : strength.label === 'Fair'
                        ? 'text-amber-700'
                        : 'text-red-600'
                    }`}
                  >
                    {strength.label}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[1, 2, 3, 4].map((step) => (
                    <div
                      key={step}
                      className={`h-1.5 rounded-full transition ${
                        strength.score >= step
                          ? strength.label === 'Strong'
                            ? 'bg-emerald-500'
                            : strength.label === 'Fair'
                            ? 'bg-amber-500'
                            : 'bg-red-500'
                          : 'bg-[#E2E8F0]'
                      }`}
                    />
                  ))}
                </div>
                <ul className="grid grid-cols-2 gap-1 text-[11px]">
                  {[
                    { ok: strength.minLength, label: '8+ characters' },
                    { ok: strength.hasUpper, label: 'Uppercase (A-Z)' },
                    { ok: strength.hasLower, label: 'Lowercase (a-z)' },
                    { ok: strength.hasNumber, label: 'Number (0-9)' },
                  ].map((rule) => (
                    <li
                      key={rule.label}
                      className={`flex items-center gap-1 ${
                        rule.ok ? 'font-semibold text-emerald-700' : 'text-[#64748B]'
                      }`}
                    >
                      {rule.ok ? (
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                      ) : (
                        <Circle className="h-3 w-3 shrink-0" />
                      )}
                      {rule.label}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {mode === 'register' && (
            <div>
              <label htmlFor="auth-confirm" className="block text-xs font-bold text-[#475569] mb-1">
                Confirm Password <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="auth-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (formError) setFormError('');
                  }}
                  placeholder="Re-enter your password"
                  className={`w-full rounded-xl border py-3 pl-3.5 pr-11 text-sm focus:outline-none focus:ring-2 ${
                    confirmPassword.length > 0 && !passwordsMatch
                      ? 'border-red-400 focus:border-red-600 focus:ring-red-100'
                      : passwordsMatch
                      ? 'border-emerald-400 focus:border-emerald-600 focus:ring-emerald-100'
                      : 'border-[#CBD5E1] focus:border-[#0B1F3A] focus:ring-[#0B1F3A]/10'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-[#64748B] hover:text-[#0B1F3A]"
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {confirmPassword.length > 0 && (
                <p
                  className={`mt-1 text-[11px] font-semibold ${
                    passwordsMatch ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {passwordsMatch ? 'Passwords match' : 'Passwords do not match yet'}
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#D4A017] py-3 text-sm font-bold text-[#0B1F3A] transition hover:bg-[#EAB308] disabled:opacity-50"
          >
            {busy
              ? mode === 'register'
                ? 'Creating Account...'
                : 'Signing In...'
              : mode === 'register'
              ? 'Create Account'
              : 'Log In'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#64748B]">
          {mode === 'register' ? 'Already have an account?' : 'New to TopicEdge UTME?'}{' '}
          <button
            type="button"
            onClick={() => {
              setFormError('');
              onNavigate(mode === 'register' ? 'login' : 'register');
            }}
            className="font-bold text-[#0B1F3A] hover:underline"
          >
            {mode === 'register' ? 'Log In' : 'Create Free Account'}
          </button>
        </p>
      </div>
    </div>
  );
}

interface ProfileSettingsProps {
  user: UserProfile | null;
  onUpdateProfile: (fullName: string, whatsapp: string) => void;
  onNavigate: (page: AppPage) => void;
}

export function ProfileSettingsPage({ user, onUpdateProfile, onNavigate }: ProfileSettingsProps) {
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [whatsapp, setWhatsapp] = useState(user?.whatsapp || '');
  const [saved, setSaved] = useState(false);

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 text-center">
        <p className="text-sm text-[#475569]">Please sign in to manage your profile settings.</p>
        <button
          type="button"
          onClick={() => onNavigate('login')}
          className="mt-4 rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-bold text-white"
        >
          Go to Login
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:px-6">
      <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">Profile Settings</h1>
        <p className="mt-1 text-xs font-mono text-[#64748B]">Student ID: {user.studentCode}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onUpdateProfile(fullName.trim(), whatsapp.trim());
            setSaved(true);
            window.setTimeout(() => setSaved(false), 2000);
          }}
          className="mt-6 space-y-4"
        >
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">Email</label>
            <input
              type="email"
              value={user.email}
              disabled
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#64748B]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
              WhatsApp Number
            </label>
            <input
              type="tel"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-bold text-[#FDE047]"
          >
            Save Changes
          </button>
          {saved && (
            <span className="ml-3 inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> Saved
            </span>
          )}
        </form>
      </div>
    </div>
  );
}

export function StaticInfoPage({ page }: { page: 'about' | 'support' | 'privacy' | 'terms' }) {
  if (page === 'support') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-7">
          <h1 className="font-display text-3xl font-bold text-[#0B1F3A]">WhatsApp Support</h1>
          <p className="mt-2 text-sm text-[#475569]">
            Need help verifying your bank transfer, locating your Student ID, or reporting a
            question issue? Reach our administrator directly.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F6F8FB] p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#64748B]">
                <Phone className="h-4 w-4 text-[#15803D]" /> WhatsApp Number
              </div>
              <div className="mt-1 font-mono text-lg font-extrabold text-[#0B1F3A]">
                {BANK_DETAILS.whatsappDisplay}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F6F8FB] p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#64748B]">
                <Mail className="h-4 w-4 text-[#0B1F3A]" /> Admin Contact
              </div>
              <div className="mt-1 text-sm font-bold text-[#0B1F3A] break-all">
                {ADMIN_EMAIL}
              </div>
            </div>
          </div>
          <WhatsAppButton
            label={`Start WhatsApp Chat (${BANK_DETAILS.whatsappDisplay})`}
            className="mt-6"
          />
        </div>
      </div>
    );
  }

  if (page === 'about') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-7 space-y-4">
          <h1 className="font-display text-3xl font-bold text-[#0B1F3A]">About TopicEdge UTME</h1>
          <p className="text-sm leading-relaxed text-[#334155]">
            TopicEdge UTME is a Nigerian science-focused examination preparation platform built
            around a single principle: <strong>Master Every Topic. Practise Every Question. Prepare to Excel.</strong>
          </p>
          <p className="text-sm leading-relaxed text-[#334155]">
            Rather than organizing preparation solely by examination years, TopicEdge UTME maps
            every question across the five core science subjects—Biology, Chemistry, Physics,
            English Language, and Mathematics—directly into official JAMB syllabus topics and
            subtopics.
          </p>
          <div className="rounded-xl bg-[#F6F8FB] border border-[#E2E8F0] p-4 text-sm text-[#334155]">
            <strong>Transparency Commitment:</strong> Each subject targets 2,000 authentic verified
            past questions. Starter demo questions are explicitly labelled as{' '}
            <em>Sample Demo Question</em>, and AI-predicted practice items are kept in a separate
            section with clear disclaimers.
          </div>
        </div>
      </div>
    );
  }

  if (page === 'privacy') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-7 space-y-4 text-sm leading-relaxed text-[#334155]">
          <h1 className="font-display text-3xl font-bold text-[#0B1F3A]">Privacy Policy</h1>
          <p>
            TopicEdge UTME collects only the details needed to operate your learning workspace and
            verify bank transfers: your name, email address, optional WhatsApp number, practice
            attempt scores, and uploaded bank transfer receipt screenshots.
          </p>
          <p>
            Payment proofs are stored strictly for manual verification by the platform
            administrator and are never displayed publicly to other students. Access control rules
            ensure each student can view only their own payment records and entitlements.
          </p>
          <p>
            For data removal or correction requests, contact us via WhatsApp on{' '}
            <strong>{BANK_DETAILS.whatsappDisplay}</strong> or email <strong>{ADMIN_EMAIL}</strong>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-[#CBD5E1] bg-white p-7 space-y-4 text-sm leading-relaxed text-[#334155]">
        <h1 className="font-display text-3xl font-bold text-[#0B1F3A]">Terms and Conditions</h1>
        <p>
          Each subject offers 20 free starter questions across two syllabus topics. Full access to
          any <strong>4 JAMB subjects</strong> of your choice costs a single flat payment of{' '}
          <strong>{formatNaira(BANK_DETAILS.defaultPriceNaira)}</strong> for{' '}
          <strong>{BANK_DETAILS.defaultAccessDays} days</strong> from the moment an administrator
          approves your verified bank transfer.
        </p>
        <p>
          Payments are never automatically unlocked by screenshot upload or timer expiration. You
          must enter the exact account name used for the bank transfer and include the requested
          narration.
        </p>
        <p>
          AI-generated or predicted questions inside the Possible JAMB Questions section are study
          aids only and are not guaranteed or confirmed future JAMB examination questions.
        </p>
      </div>
    </div>
  );
}
