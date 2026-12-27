import { useEffect, useState } from 'react';
import { Menu, X, ShieldCheck, LogOut, User, Sun, Eye, Moon } from 'lucide-react';
import { AppPage, UserProfile } from '../types';
import { BANK_DETAILS } from '../utils/topicEdgeLogic';
import {
  THEME_META,
  ThemeMode,
  applyThemeMode,
  nextThemeMode,
  readStoredThemeMode,
} from '../utils/themeMode';
import { Logo } from './Logo';
import { PWAInstallButton } from './PWAInstallButton';
import { WhatsAppButton } from './WhatsAppButton';

interface NavbarProps {
  currentPage: AppPage;
  user: UserProfile | null;
  isAdmin: boolean;
  onNavigate: (page: AppPage) => void;
  onSignOut: () => void;
}

export function Navbar({
  currentPage,
  user,
  isAdmin,
  onNavigate,
  onSignOut,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => readStoredThemeMode());

  useEffect(() => {
    applyThemeMode(themeMode);
  }, [themeMode]);

  const cycleTheme = () => {
    setThemeMode((prev) => nextThemeMode(prev));
  };

  const renderThemeIcon = (mode: ThemeMode, className = 'h-4 w-4') => {
    if (mode === 'eye') return <Eye className={className} />;
    if (mode === 'dark') return <Moon className={className} />;
    return <Sun className={className} />;
  };

  const navItems: Array<{ label: string; page: AppPage }> = [
    { label: 'Subject Learning', page: 'learning' },
    { label: 'Study Q&A', page: 'qa-study' },
    { label: 'CBT & Practice', page: 'subjects' },
    { label: 'Study Chat', page: 'chat' },
    { label: 'Full Mock', page: 'full-mock' },
    { label: 'Possible Qs', page: 'possible' },
    { label: 'Pricing', page: 'payment-instructions' },
    { label: 'Support', page: 'support' },
  ];

  const handleNav = (page: AppPage) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A017] rounded-lg"
          aria-label="Go to TopicEdge UTME home"
        >
          <Logo />
        </button>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1" aria-label="Primary navigation">
          {navItems.map((item) => {
            const active =
              currentPage === item.page ||
              (item.page === 'subjects' &&
                (currentPage === 'subject-detail' ||
                  currentPage === 'topic-detail' ||
                  currentPage === 'practice' ||
                  currentPage === 'cbt'));
            return (
              <button
                key={item.page}
                type="button"
                onClick={() => handleNav(item.page)}
                className={`rounded-lg px-2.5 lg:px-3 py-2 text-xs lg:text-sm font-semibold transition whitespace-nowrap ${
                  active
                    ? 'bg-[#EEF2F7] text-[#0B1F3A]'
                    : 'text-[#475569] hover:bg-[#F6F8FB] hover:text-[#0B1F3A]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition whitespace-nowrap ${
                currentPage === 'admin'
                  ? 'bg-[#0B1F3A] text-[#FDE047]'
                  : 'text-[#0B1F3A] bg-[#FEF9C3] hover:bg-[#FEF08A]'
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              Admin
            </button>
          )}
        </nav>

        {/* Right Actions */}
        <div className="hidden md:flex items-center gap-2">
          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Switch display mode (current: ${THEME_META[themeMode].label})`}
            title={`${THEME_META[themeMode].label} — click to switch (Day / Night Eye / Dark)`}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition whitespace-nowrap ${
              themeMode === 'eye'
                ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100'
                : themeMode === 'dark'
                ? 'border-[#334C70] bg-[#182640] text-[#FDE047] hover:bg-[#1E2F4D]'
                : 'border-[#CBD5E1] bg-white text-[#0B1F3A] hover:bg-[#F6F8FB]'
            }`}
          >
            {renderThemeIcon(themeMode, 'h-3.5 w-3.5')}
            <span className="hidden lg:inline">{THEME_META[themeMode].shortLabel}</span>
          </button>
          <PWAInstallButton compact />
          {user ? (
            <>
              <button
                type="button"
                onClick={() => handleNav('dashboard')}
                className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-sm font-semibold text-[#0B1F3A] transition hover:bg-[#F6F8FB]"
              >
                <User className="h-4 w-4 text-[#D4A017]" />
                <span className="max-w-[130px] truncate">{user.fullName.split(' ')[0]}</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="rounded-lg p-2 text-[#64748B] hover:bg-[#F6F8FB] hover:text-[#0B1F3A]"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleNav('login')}
                className="rounded-lg px-3.5 py-2 text-sm font-semibold text-[#0B1F3A] hover:bg-[#F6F8FB]"
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => handleNav('register')}
                className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#132E54] whitespace-nowrap"
              >
                Start Free
              </button>
            </>
          )}
        </div>

        {/* Mobile Actions */}
        <div className="flex md:hidden items-center gap-1.5">
          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Switch display mode (current: ${THEME_META[themeMode].label})`}
            title={`${THEME_META[themeMode].label} — tap to switch`}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-2 text-[11px] font-bold transition ${
              themeMode === 'eye'
                ? 'border-amber-400 bg-amber-50 text-amber-900'
                : themeMode === 'dark'
                ? 'border-[#334C70] bg-[#182640] text-[#FDE047]'
                : 'border-[#CBD5E1] bg-white text-[#0B1F3A]'
            }`}
          >
            {renderThemeIcon(themeMode, 'h-4 w-4')}
            <span>{THEME_META[themeMode].shortLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="rounded-lg p-2 text-[#0B1F3A] hover:bg-[#F6F8FB]"
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#E2E8F0] bg-white px-4 py-3 space-y-1 shadow-lg">
          {navItems.map((item) => (
            <button
              key={item.page}
              type="button"
              onClick={() => handleNav(item.page)}
              className={`block w-full text-left rounded-lg px-3 py-2.5 text-sm font-semibold ${
                currentPage === item.page
                  ? 'bg-[#EEF2F7] text-[#0B1F3A]'
                  : 'text-[#334155] hover:bg-[#F6F8FB]'
              }`}
            >
              {item.label}
            </button>
          ))}
          {user && (
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-semibold text-[#0B1F3A] hover:bg-[#F6F8FB]"
            >
              Student Dashboard
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-semibold text-[#0B1F3A] bg-[#FEF9C3]"
            >
              Administrator Dashboard
            </button>
          )}
          <div className="pt-2 mt-2 border-t border-[#E2E8F0] space-y-2.5">
            <div>
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Eye Comfort Mode
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['light', 'eye', 'dark'] as ThemeMode[]).map((mode) => {
                  const active = themeMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setThemeMode(mode)}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg border py-2 text-xs font-bold transition ${
                        active
                          ? mode === 'eye'
                            ? 'border-amber-500 bg-amber-100 text-amber-950'
                            : 'border-[#0B1F3A] bg-[#0B1F3A] text-[#FDE047]'
                          : 'border-[#CBD5E1] bg-white text-[#334155]'
                      }`}
                    >
                      {renderThemeIcon(mode, 'h-3.5 w-3.5')}
                      {THEME_META[mode].shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-start">
              <PWAInstallButton />
            </div>
            <div className="flex gap-2">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    setMobileOpen(false);
                  }}
                  className="flex-1 rounded-lg border border-[#CBD5E1] py-2.5 text-sm font-semibold text-[#0B1F3A]"
                >
                  Sign Out
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleNav('login')}
                    className="flex-1 rounded-lg border border-[#CBD5E1] py-2.5 text-sm font-semibold text-[#0B1F3A]"
                  >
                    Log In
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNav('register')}
                    className="flex-1 rounded-lg bg-[#0B1F3A] py-2.5 text-sm font-semibold text-white"
                  >
                    Start Free
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

interface FooterProps {
  onNavigate: (page: AppPage) => void;
  canDeleteAccount?: boolean;
  onRequestDeleteAccount?: () => void;
}

export function Footer({
  onNavigate,
  canDeleteAccount = false,
  onRequestDeleteAccount,
}: FooterProps) {
  return (
    <footer className="mt-20 border-t border-[#E2E8F0] bg-[#0B1F3A] text-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <Logo light />
            <p className="mt-3 max-w-md text-sm leading-relaxed text-[#CBD5E1]">
              Master Every Topic. Practise Every Question. Prepare to Excel. Topic-by-topic JAMB
              UTME preparation built exclusively for Nigerian science students in Biology,
              Chemistry, Physics, English Language, and Mathematics.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <WhatsAppButton
                label={`WhatsApp: ${BANK_DETAILS.whatsappDisplay}`}
                variant="solid"
              />
              <PWAInstallButton darkSurface />
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#FDE047]">
              Platform
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-[#CBD5E1]">
              <li>
                <button type="button" onClick={() => onNavigate('subjects')} className="hover:text-white">
                  All 5 Subjects
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('cbt')} className="hover:text-white">
                  CBT Examination Mode
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('possible')} className="hover:text-white">
                  Possible JAMB Questions
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('payment-instructions')} className="hover:text-white">
                  Bank Transfer Pricing
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('about')} className="hover:text-white">
                  About TopicEdge UTME
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#FDE047]">
              Support & Legal
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-[#CBD5E1]">
              <li>
                <button type="button" onClick={() => onNavigate('support')} className="hover:text-white">
                  WhatsApp Support
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-white">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('terms')} className="hover:text-white">
                  Terms & Conditions
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('admin-login')} className="hover:text-white">
                  Administrator Login
                </button>
              </li>
              {canDeleteAccount && onRequestDeleteAccount && (
                <li className="pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={onRequestDeleteAccount}
                    className="text-xs font-semibold text-red-300 hover:text-red-200 underline underline-offset-2"
                  >
                    Delete Account
                  </button>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-white/10 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#94A3B8]">
          <p>© {new Date().getFullYear()} TopicEdge UTME. All rights reserved.</p>
          <p>
            Official syllabus reference platform. Starter sample questions are clearly labelled
            and distinct from verified JAMB past questions.
          </p>
        </div>
      </div>
    </footer>
  );
}
