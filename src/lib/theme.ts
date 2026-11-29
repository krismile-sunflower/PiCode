import type { ThemeId } from './types';
import { isDesktop } from './desktop';

export const themes: Record<ThemeId, { name: string; dark: boolean; colors: string[] }> = {
  dark: {
    name: '深色',
    dark: true,
    // Swatches mirror the Obsidian Studio / Porcelain Studio tokens in tokens.css.
    colors: ['#0e1017', '#090a0f', '#6366f1', '#38bdf8'],
  },
  light: {
    name: '浅色',
    dark: false,
    colors: ['#fafbfe', '#f1f3f8', '#4f46e5', '#0284c7'],
  },
};

const legacyThemeMap: Record<string, ThemeId> = {
  night: 'dark',
  dawn: 'dark',
  midnight: 'dark',
  clean: 'light',
  terracotta: 'light',
  sage: 'light',
};

function normalizeTheme(value: string | null): ThemeId | null {
  if (!value) return null;
  if (value === 'dark' || value === 'light') return value;
  return legacyThemeMap[value] || null;
}

export function getCurrentTheme(): ThemeId {
  const saved = localStorage.getItem('tau-theme');
  const normalized = normalizeTheme(saved);
  if (normalized) return normalized;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function syncNativeTheme(theme: ThemeId): void {
  if (!isDesktop) return;
  // Keep Windows title bar / menu bar in sync with the app chrome.
  void import('@tauri-apps/api/app')
    .then(({ setTheme }) => setTheme(theme))
    .catch(() => undefined);
  void import('@tauri-apps/api/window')
    .then(({ getCurrentWindow }) => getCurrentWindow().setTheme(theme))
    .catch(() => undefined);
}

export function applyTheme(theme: ThemeId, persist = true): ThemeId {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute(
    'content',
    theme === 'light' ? '#f1f3f8' : '#090a0f',
  );
  if (persist) localStorage.setItem('tau-theme', theme);
  syncNativeTheme(theme);
  return theme;
}
