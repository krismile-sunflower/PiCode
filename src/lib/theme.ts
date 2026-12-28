import type { ThemeId } from './types';
import { isDesktop } from './desktop';

export interface ThemeMeta {
  name: string;
  description: string;
  dark: boolean;
  colors: string[];
}

export const themes: Record<ThemeId, ThemeMeta> = {
  dark: {
    name: '石墨暖墨',
    description: '温润碳墨底色配赤陶琥珀',
    dark: true,
    // Swatches mirror the Graphite Warm tokens in tokens.css.
    colors: ['#161614', '#111110', '#d97757', '#f0ede6'],
  },
  light: {
    name: '温润暖瓷',
    description: '象牙纸感画布配暖陶焦点',
    dark: false,
    colors: ['#f8f6f1', '#efece4', '#c25d3c', '#1c1b18'],
  },
  mono: {
    name: '极简冷墨',
    description: '高对比中性纯灰与冷蓝焦点',
    dark: true,
    colors: ['#111113', '#0a0a0b', '#3b82f6', '#f4f4f5'],
  },
  pine: {
    name: '暗夜松石',
    description: '深炭青底配合克制松石绿',
    dark: true,
    colors: ['#12181c', '#0d1114', '#2dd4bf', '#e8f1f2'],
  },
};

const legacyThemeMap: Record<string, ThemeId> = {
  night: 'dark',
  dawn: 'dark',
  midnight: 'pine',
  clean: 'light',
  terracotta: 'light',
  sage: 'pine',
};

function normalizeTheme(value: string | null): ThemeId | null {
  if (!value) return null;
  if (value === 'dark' || value === 'light' || value === 'mono' || value === 'pine') {
    return value;
  }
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
  const nativeTheme = themes[theme].dark ? 'dark' : 'light';
  // Keep Windows title bar / menu bar in sync with the app chrome.
  void import('@tauri-apps/api/app')
    .then(({ setTheme }) => setTheme(nativeTheme))
    .catch(() => undefined);
  void import('@tauri-apps/api/window')
    .then(({ getCurrentWindow }) => getCurrentWindow().setTheme(nativeTheme))
    .catch(() => undefined);
}

export function applyTheme(theme: ThemeId, persist = true): ThemeId {
  const resolved = normalizeTheme(theme) || 'dark';
  const meta = themes[resolved];
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = meta.dark ? 'dark' : 'light';
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute(
    'content',
    meta.colors[1],
  );
  if (persist) localStorage.setItem('tau-theme', resolved);
  syncNativeTheme(resolved);
  return resolved;
}
