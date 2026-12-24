// Theme system: 4 CSS-variable palettes (see [data-theme] blocks in styles.css),
// a CRT overlay toggle and tiny helpers to apply/cycle them on <html>.
// Paper Notebook is the default; Cotton Candy, Berry Velvet and Ocean Pop are
// the three pastel / trending Coolors-based palettes.
import themesRaw from '../content/themes.json';

export type ThemeId = 'candy' | 'berry' | 'ocean' | 'paper';

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  short: string;
  swatch: string[];
}

export const THEMES = themesRaw as ThemeMeta[];

export const DEFAULT_THEME: ThemeId = 'paper';

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && THEMES.some((t) => t.id === value);
}

export function nextTheme(id: ThemeId): ThemeId {
  const i = THEMES.findIndex((t) => t.id === id);
  return THEMES[(i + 1) % THEMES.length].id;
}

export function themeLabel(id: ThemeId): string {
  return THEMES.find((t) => t.id === id)?.label ?? 'Paper Notebook';
}

/** Compact top-bar code for a theme (falls back to the default theme's code). */
export function themeShort(id: ThemeId): string {
  return THEMES.find((t) => t.id === id)?.short ?? 'PAPER';
}

/** Browser chrome colour — the theme's background swatch. */
export function themeColor(id: ThemeId): string {
  return THEMES.find((t) => t.id === id)?.swatch[0] ?? '#efe6cf';
}

/** Applies theme + CRT state to <html> (`data-theme`, `data-crt`). */
export function applyTheme(id: ThemeId, crt: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = id;
  document.documentElement.dataset.crt = crt ? 'on' : 'off';
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', themeColor(id));
}

/**
 * Optional URL override for demos/screenshots: `?theme=candy&crt=off`.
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
  amber: string;
  red: string;
  cyan: string;
  pink: string;
  dim: string;
} {
  // Paper Notebook fallback (the default theme) if called before paint.
  const fallback = {
    bg: '#efe6cf',
    surface: '#fbf5e3',
    ink: '#1b1711',
    lime: '#1f6b3a',
    limeInk: '#fbf5e3',
    orange: '#b0471b',
    amber: '#8a5600',
    red: '#b3261e',
    cyan: '#1a6478',
    pink: '#d94a7c',
    dim: '#5c5140',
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
    amber: pick('--amber', fallback.amber),
    red: pick('--red', fallback.red),
    cyan: pick('--cyan', fallback.cyan),
    pink: pick('--pink', fallback.pink),
    dim: pick('--dim', fallback.dim),
  };
}
