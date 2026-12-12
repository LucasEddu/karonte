export const THEME_KEY = 'finance_theme';
export const THEME_OPTIONS = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
  { value: 'system', label: 'Sistema' },
];
const BACKGROUND = { light: '#f1f4f8', dark: '#081b3a' };

export const normalizeThemePref = (stored) => (stored === 'light' || stored === 'dark' ? stored : 'system');
export const resolveTheme = (pref, systemDark) => (pref === 'system' ? (systemDark ? 'dark' : 'light') : pref);

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', BACKGROUND[theme]));
}
