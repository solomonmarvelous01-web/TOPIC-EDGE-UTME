export type ThemeMode = 'light' | 'eye' | 'dark';

export const THEME_STORAGE_KEY = 'topicedge_theme_mode_v1';

export const THEME_META: Record<
  ThemeMode,
  { label: string; shortLabel: string; description: string; themeColor: string }
> = {
  light: {
    label: 'Day Mode',
    shortLabel: 'Day',
    description: 'Bright standard daylight view',
    themeColor: '#0B1F3A',
  },
  eye: {
    label: 'Night Eye Mode',
    shortLabel: 'Eye',
    description: 'Warm low-blue-light comfort view for long study',
    themeColor: '#3B2F22',
  },
  dark: {
    label: 'Dark Mode',
    shortLabel: 'Dark',
    description: 'Low-glare dark view for night reading',
    themeColor: '#0B1220',
  },
};

export function readStoredThemeMode(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'eye' || raw === 'dark' || raw === 'light') return raw;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export function applyThemeMode(mode: ThemeMode): void {
  try {
    document.documentElement.setAttribute('data-theme', mode);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', THEME_META[mode].themeColor);
    }
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // ignore DOM/storage errors
  }
}

export function nextThemeMode(current: ThemeMode): ThemeMode {
  if (current === 'light') return 'eye';
  if (current === 'eye') return 'dark';
  return 'light';
}
