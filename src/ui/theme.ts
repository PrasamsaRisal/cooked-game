// Theme system: 4 CSS-variable palettes (see [data-theme] blocks in styles.css),
// a CRT overlay toggle and tiny helpers to apply/cycle them on <html>.
import themesRaw from '../content/themes.json';

export type ThemeId = 'neon' | 'gameboy' | 'synthwave' | 'paper';

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  short: string;
  swatch: string[];
}

export const THEMES = themesRaw as ThemeMeta[];

export const DEFAULT_THEME: ThemeId = 'neon';

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && THEMES.some((t) => t.id === value);
}

export function nextTheme(id: ThemeId): ThemeId {
  const i = THEMES.findIndex((t) => t.id === id);
  return THEMES[(i + 1) % THEMES.length].id;
}

export function themeLabel(id: ThemeId): string {
  return THEMES.find((t) => t.id === id)?.label ?? 'Terminal Neon';
}

/** Applies theme + CRT state to <html> (`data-theme`, `data-crt`). */
export function applyTheme(id: ThemeId, crt: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = id;
  document.documentElement.dataset.crt = crt ? 'on' : 'off';
}

/**
 * Optional URL override for demos/screenshots: `?theme=gameboy&crt=off`.
 * Only used as the initial value; the saved setting still wins afterwards.
 */
export function urlThemeOverride(): { theme?: ThemeId; crt?: boolean } {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  const theme = params.get('theme');
  const crt = params.get('crt');
  return {
    theme: isThemeId(theme) ? theme : undefined,
    crt: crt === 'off' ? false : crt === 'on' ? true : undefined,
  };
}

/** Reads the accent/background colours currently applied (for the share card canvas). */
export function readThemeColors(): {
  bg: string;
  surface: string;
  ink: string;
  lime: string;
  limeInk: string;
  orange: string;
  red: string;
  dim: string;
} {
  const fallback = {
    bg: '#070b09',
    surface: '#0f1513',
    ink: '#eef4ee',
    lime: '#c8ff3d',
    limeInk: '#08110c',
    orange: '#ff7a1a',
    red: '#ff4433',
    dim: '#8fa096',
  };
  if (typeof document === 'undefined') return fallback;
  const cs = getComputedStyle(document.documentElement);
  const pick = (name: string, fb: string): string => cs.getPropertyValue(name).trim() || fb;
  return {
    bg: pick('--bg', fallback.bg),
    surface: pick('--surface', fallback.surface),
    ink: pick('--cream', fallback.ink),
    lime: pick('--lime', fallback.lime),
    limeInk: pick('--lime-ink', fallback.limeInk),
    orange: pick('--orange', fallback.orange),
    red: pick('--red', fallback.red),
    dim: pick('--dim', fallback.dim),
  };
}
